// MIT License — independently written Smart GLB support for AWL Graham Bell.
// Standard glTF 2.0 geometry plus versioned AWL data in glTF extras.
import * as THREE from 'three';
import { GLTFExporter } from 'three/addons/exporters/GLTFExporter.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import type { LibraryStageGroup } from './libraryStage';
import { newObjectId, type SavedObjectRecord } from './objectSetStore';

export const SMART_GLB_SCHEMA = 'awl.smart-glb.v1';
const MAX_COORDINATES = 900_000;
const MAX_GLB_BYTES = 50 * 1024 * 1024;

export interface SmartGlbMetadata {
  schema: typeof SMART_GLB_SCHEMA;
  kind: 'object' | 'stage-assembly';
  id?: string;
  name: string;
  createdAt: number;
  recipe?: Record<string, unknown>;
  restore?: LibraryStageGroup['restore'];
}

export interface ImportedSmartGlb {
  record: SavedObjectRecord;
  hadAwlMetadata: boolean;
  meshCount: number;
}

function validateGeometry(positions: Float32Array, indices?: Uint32Array): void {
  if (!positions.length || positions.length % 3 || positions.length > MAX_COORDINATES
      || !positions.every(Number.isFinite)) {
    throw new Error('GLB geometry has invalid or oversized vertex coordinates.');
  }
  if (indices && (!indices.length || indices.length % 3
      || indices.length > MAX_COORDINATES
      || !indices.every(index => index < positions.length / 3))) {
    throw new Error('GLB geometry has invalid or oversized triangle indices.');
  }
}

function buildMeshFromArrays(
  positions: Float32Array,
  indices: Uint32Array | undefined,
  name: string,
): THREE.Mesh {
  validateGeometry(positions, indices);
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.BufferAttribute(positions.slice(), 3));
  if (indices?.length) geometry.setIndex(new THREE.BufferAttribute(indices.slice(), 1));
  geometry.computeVertexNormals();
  const mesh = new THREE.Mesh(geometry, new THREE.MeshStandardMaterial({
    color: 0xcbd3dc,
    roughness: 0.62,
    metalness: 0.12,
  }));
  mesh.name = name.slice(0, 120) || 'AWL_Object';
  return mesh;
}

function disposeObject3D(root: THREE.Object3D): void {
  root.traverse(node => {
    if (!(node instanceof THREE.Mesh)) return;
    node.geometry.dispose();
    const materials = Array.isArray(node.material) ? node.material : [node.material];
    for (const material of materials) {
      for (const value of Object.values(material)) {
        if (value instanceof THREE.Texture) value.dispose();
      }
      material.dispose();
    }
  });
}

async function sceneToGlb(scene: THREE.Scene): Promise<ArrayBuffer> {
  try {
    const result = await new GLTFExporter().parseAsync(scene, { binary: true });
    if (!(result instanceof ArrayBuffer)) throw new Error('GLTFExporter did not return binary .glb data.');
    if (result.byteLength > MAX_GLB_BYTES) throw new Error('Exported .glb exceeds the 50 MB limit.');
    return result;
  } finally {
    disposeObject3D(scene);
  }
}

export async function exportObjectToSmartGlb(record: SavedObjectRecord): Promise<ArrayBuffer> {
  if (!record.positions?.length || !record.indices?.length) {
    throw new Error('This object has no geometry to export as .glb.');
  }
  const scene = new THREE.Scene();
  scene.name = 'AWL_SmartGLB_Scene';
  const mesh = buildMeshFromArrays(record.positions, record.indices, record.name);
  const metadata: SmartGlbMetadata = {
    schema: SMART_GLB_SCHEMA,
    kind: 'object',
    id: record.id,
    name: record.name,
    createdAt: record.createdAt,
    recipe: structuredClone(record.recipe),
  };
  mesh.userData = { awl: metadata };
  scene.userData = { awl: metadata };
  scene.add(mesh);
  return sceneToGlb(scene);
}

export async function exportStageAssemblyToSmartGlb(
  group: LibraryStageGroup,
  assemblyName = 'Graham Bell Stage',
): Promise<ArrayBuffer> {
  const scene = new THREE.Scene();
  scene.name = assemblyName.slice(0, 120);
  scene.userData = { awl: {
    schema: SMART_GLB_SCHEMA,
    kind: 'stage-assembly',
    name: scene.name,
    createdAt: Date.now(),
    restore: structuredClone(group.restore),
  } satisfies SmartGlbMetadata };

  let right = -Infinity;
  if (group.base) {
    const base = buildMeshFromArrays(group.base.positions, undefined, group.base.sourceNames[0] ?? 'Stage_Base');
    base.userData = { awlRole: 'base', sourceNames: group.base.sourceNames };
    for (let i = 0; i < group.base.positions.length; i += 3) right = Math.max(right, group.base.positions[i]);
    scene.add(base);
  }
  for (const item of group.items) {
    let min = Infinity, max = -Infinity;
    for (let i = 0; i < item.mesh.positions.length; i += 3) {
      min = Math.min(min, item.mesh.positions[i]);
      max = Math.max(max, item.mesh.positions[i]);
    }
    const offset = Number.isFinite(right) ? right + 0.3 - min : 0;
    const child = buildMeshFromArrays(item.mesh.positions, undefined, item.name);
    child.position.set(offset, 0, 0);
    child.userData = { awlRole: 'addition', itemId: item.id, name: item.name };
    scene.add(child);
    right = max + offset;
  }
  if (!scene.children.length) {
    disposeObject3D(scene);
    throw new Error('Nothing on Stage to export.');
  }
  return sceneToGlb(scene);
}

/** Reject malformed GLB containers and external resource URLs before invoking the loader. */
function validateSelfContainedGlb(buffer: ArrayBuffer): void {
  if (buffer.byteLength < 20 || buffer.byteLength > MAX_GLB_BYTES) {
    throw new Error('GLB file must be between 20 bytes and 50 MB.');
  }
  const view = new DataView(buffer);
  if (view.getUint32(0, true) !== 0x46546c67 || view.getUint32(4, true) !== 2
      || view.getUint32(8, true) !== buffer.byteLength) {
    throw new Error('This is not a valid glTF 2.0 binary (.glb) file.');
  }
  const jsonLength = view.getUint32(12, true);
  if (view.getUint32(16, true) !== 0x4e4f534a || jsonLength < 2 || 20 + jsonLength > buffer.byteLength) {
    throw new Error('The .glb file has no valid JSON header.');
  }
  let document: { buffers?: { uri?: unknown }[]; images?: { uri?: unknown }[] };
  try {
    document = JSON.parse(new TextDecoder().decode(new Uint8Array(buffer, 20, jsonLength)).trim()) as typeof document;
  } catch {
    throw new Error('The .glb file has malformed JSON.');
  }
  for (const resource of [...(document.buffers ?? []), ...(document.images ?? [])]) {
    if (resource.uri !== undefined && (typeof resource.uri !== 'string' || !resource.uri.startsWith('data:'))) {
      throw new Error('This importer accepts self-contained .glb files only; external file or web resources are not loaded.');
    }
  }
}

export async function importSmartGlb(
  buffer: ArrayBuffer,
  fallbackName = 'Imported GLB',
): Promise<ImportedSmartGlb> {
  validateSelfContainedGlb(buffer);
  const gltf = await new GLTFLoader().parseAsync(buffer, '');
  const root = gltf.scene;
  root.updateMatrixWorld(true);

  const positionChunks: Float32Array[] = [];
  const indexChunks: Uint32Array[] = [];
  let vertexOffset = 0;
  let totalPositionFloats = 0;
  let totalIndices = 0;
  let meshCount = 0;
  let awlMetadata: Partial<SmartGlbMetadata> | undefined =
    root.userData?.awl as Partial<SmartGlbMetadata> | undefined;

  try {
    root.traverse(node => {
      if (!(node instanceof THREE.Mesh)) return;
      if (!awlMetadata && node.userData?.awl) awlMetadata = node.userData.awl as Partial<SmartGlbMetadata>;
      const position = node.geometry.getAttribute('position');
      if (!position || position.itemSize < 3 || position.count < 3) return;

      totalPositionFloats += position.count * 3;
      if (totalPositionFloats > MAX_COORDINATES) {
        throw new Error('GLB geometry exceeds the 300,000-vertex safety limit.');
      }
      const worldPositions = new Float32Array(position.count * 3);
      const point = new THREE.Vector3();
      for (let i = 0; i < position.count; i++) {
        point.fromBufferAttribute(position, i).applyMatrix4(node.matrixWorld);
        if (!Number.isFinite(point.x) || !Number.isFinite(point.y) || !Number.isFinite(point.z)) {
          throw new Error('GLB contains non-finite vertex coordinates.');
        }
        worldPositions.set([point.x, point.y, point.z], i * 3);
      }

      const index = node.geometry.getIndex();
      const localIndices = index
        ? Uint32Array.from({ length: index.count }, (_, i) => index.getX(i) + vertexOffset)
        : Uint32Array.from({ length: position.count }, (_, i) => i + vertexOffset);
      if (localIndices.some(value => value >= vertexOffset + position.count)) {
        throw new Error('GLB contains an out-of-range triangle index.');
      }
      totalIndices += localIndices.length;
      if (totalIndices > MAX_COORDINATES) throw new Error('GLB geometry exceeds the 300,000-triangle safety limit.');
      positionChunks.push(worldPositions);
      indexChunks.push(localIndices);
      vertexOffset += position.count;
      meshCount++;
    });

    if (!meshCount || totalIndices < 3 || totalIndices % 3 !== 0) {
      throw new Error('No valid triangle meshes were found in this .glb file.');
    }
    const positions = new Float32Array(totalPositionFloats);
    const indices = new Uint32Array(totalIndices);
    let cursor = 0;
    for (const chunk of positionChunks) { positions.set(chunk, cursor); cursor += chunk.length; }
    cursor = 0;
    for (const chunk of indexChunks) { indices.set(chunk, cursor); cursor += chunk.length; }
    validateGeometry(positions, indices);

    const hasAwlMetadata = awlMetadata?.schema === SMART_GLB_SCHEMA;
    const name = (
      (typeof awlMetadata?.name === 'string' && awlMetadata.name.trim())
      || fallbackName.replace(/\.glb$/i, '').trim()
      || 'Imported GLB'
    ).slice(0, 120);
    const recipe = hasAwlMetadata && awlMetadata?.recipe
      && typeof awlMetadata.recipe === 'object' && !Array.isArray(awlMetadata.recipe)
      ? structuredClone(awlMetadata.recipe)
      : { kind: 'mesh', sourceRecipe: 'glb-import', importedAt: Date.now() };
    return {
      record: { id: newObjectId(), name, createdAt: Date.now(), recipe, positions, indices, triangleCount: indices.length / 3 },
      hadAwlMetadata: hasAwlMetadata,
      meshCount,
    };
  } finally {
    disposeObject3D(root);
  }
}

export function downloadBinaryFile(
  buffer: ArrayBuffer,
  filename: string,
  mimeType = 'model/gltf-binary',
): void {
  const url = URL.createObjectURL(new Blob([buffer], { type: mimeType }));
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = filename;
  document.body.appendChild(anchor);
  anchor.click();
  anchor.remove();
  setTimeout(() => URL.revokeObjectURL(url), 30_000);
}
