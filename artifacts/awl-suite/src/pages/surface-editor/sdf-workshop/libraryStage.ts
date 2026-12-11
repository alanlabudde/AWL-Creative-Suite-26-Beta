import type { PolyhedronRenderData } from '../polyhedronAdapter';
import type { SurfaceRenderSettings } from '../SurfaceRenderer';
import type { WorkshopMesh, WorkshopTopology } from './types';
import { getFaceColorGroups } from '../faceColorGroups';
import { workshopMeshToRenderData } from './stageAdapter';

export interface LibraryStageItem { id: string; name: string; mesh: WorkshopMesh }
export interface LibraryStageGroup {
  base: WorkshopMesh | null;
  restore: Pick<SurfaceRenderSettings, 'geometryMode' | 'polyhedronRecipe' | 'stretchX' | 'stretchY' | 'stretchZ' | 'tilingEnabled' | 'netView'>;
  items: LibraryStageItem[];
}
export function currentStageMesh(data: PolyhedronRenderData, stretch: number[]): WorkshopMesh {
  const positions = data.fillPositions.slice();
  if (!data.stretchBaked) for (let i = 0; i < positions.length; i++) positions[i] *= stretch[i % 3];
  const groups = getFaceColorGroups(data);
  const faceColorGroups = Uint32Array.from({ length: positions.length / 9 },
    (_, triangle) => groups[data.fillFaceIndices[triangle * 3]]);
  const vertices = data.vertices.slice();
  if (!data.stretchBaked) for (let i = 0; i < vertices.length; i++) vertices[i] *= stretch[i % 3];
  const topology: WorkshopTopology = {
    vertices, faces: data.faces.map(face => [...face]),
    triangleFaces: Uint32Array.from({ length: positions.length / 9 }, (_, i) => data.fillFaceIndices[i * 3]),
    faceBirthStages: data.faceBirthStages.slice(), conwayStageLabels: [...data.conwayStageLabels],
    faceColorGroups: groups.slice(),
    source: data.topologySource ?? (data.conwayStageLabels[0] === 'SDF blend' ? 'legacy-triangles' : 'logical-polygons'),
  };
  return { positions, triangleCount: positions.length / 9, resolution: 0, sourceNames: [data.name], faceColorGroups, topology };
}
/** Static side-by-side additions; original geometry is copied, never overwritten or decimated. */
export function composeLibraryStage(group: LibraryStageGroup): WorkshopMesh {
  const total = (group.base?.positions.length ?? 0) + group.items.reduce((sum, item) => sum + item.mesh.positions.length, 0);
  if (total > 900_000) throw new Error('The Stage would exceed 100,000 triangles. Remove an addition or lower its triangle cap.');
  const positions = new Float32Array(total);
  const faceColorGroups = new Uint32Array(total / 9);
  const renderCache = new Map<WorkshopMesh, PolyhedronRenderData>();
  const renderData = (mesh: WorkshopMesh) => {
    if (!renderCache.has(mesh)) renderCache.set(mesh, workshopMeshToRenderData(mesh, 'sdf:stage-source'));
    return renderCache.get(mesh)!;
  };
  const logicalVertices: number[] = [], logicalFaces: number[][] = [], birthStages: number[] = [];
  const triangleFaces = new Uint32Array(total / 9), logicalGroups: number[] = [], labels: string[] = [];
  const labelMap = new Map<string, number>();
  let topologySource: WorkshopTopology['source'] = 'logical-polygons';
  const appendTopology = (mesh: WorkshopMesh, positionOffset: number, xOffset: number) => {
    const normalized = mesh.topology ? mesh : currentStageMesh(renderData(mesh), [1, 1, 1]);
    const topology = normalized.topology!;
    if (topology.source === 'legacy-triangles') topologySource = 'legacy-triangles';
    else if (topology.source === 'surface-triangles' && topologySource !== 'legacy-triangles') topologySource = 'surface-triangles';
    const vertexOffset = logicalVertices.length / 3, faceOffset = logicalFaces.length;
    for (let i = 0; i < topology.vertices.length; i++) logicalVertices.push(topology.vertices[i] + (i % 3 === 0 ? xOffset : 0));
    topology.faces.forEach(face => logicalFaces.push(face.map(vertex => vertex + vertexOffset)));
    const stageMap = topology.conwayStageLabels.map((label, depth) => {
      const key = `${depth}:${label}`;
      if (!labelMap.has(key)) {
        if (labels.length >= 256) throw new Error('The combined Stage has too many distinct face-history stages.');
        labelMap.set(key, labels.length); labels.push(label);
      }
      return labelMap.get(key)!;
    });
    topology.faceBirthStages.forEach(stage => birthStages.push(stageMap[stage] ?? 0));
    topology.triangleFaces.forEach((face, triangle) => { triangleFaces[positionOffset / 9 + triangle] = faceOffset + face; });
    const groupOffset = logicalGroups.reduce((max, value) => Math.max(max, value + 1), 0);
    topology.faces.forEach((_, face) => logicalGroups.push(groupOffset + (topology.faceColorGroups?.[face] ?? face)));
  };
  const groupCache = new Map<WorkshopMesh, Uint32Array>();
  let groupOffset = 0;
  const appendGroups = (mesh: WorkshopMesh, positionOffset: number) => {
    let groups = groupCache.get(mesh);
    if (!groups) {
      if (mesh.faceColorGroups) groups = mesh.faceColorGroups;
      else {
        const data = renderData(mesh), panels = getFaceColorGroups(data);
        groups = Uint32Array.from({ length: mesh.positions.length / 9 }, (_, triangle) => panels[data.fillFaceIndices[triangle * 3]]);
      }
      if (groups.length !== mesh.positions.length / 9) throw new Error('Stage face groups do not match its triangles.');
      groupCache.set(mesh, groups);
    }
    let count = 0;
    groups.forEach((group, triangle) => {
      faceColorGroups[positionOffset / 9 + triangle] = groupOffset + group;
      count = Math.max(count, group + 1);
    });
    groupOffset += count;
  };
  let cursor = 0, right = -Infinity;
  if (group.base) {
    appendTopology(group.base, 0, 0);
    appendGroups(group.base, 0);
    positions.set(group.base.positions); cursor = group.base.positions.length;
    for (let i = 0; i < cursor; i += 3) right = Math.max(right, positions[i]);
  }
  for (const item of group.items) {
    appendGroups(item.mesh, cursor);
    let min = Infinity, max = -Infinity;
    for (let i = 0; i < item.mesh.positions.length; i += 3) {
      min = Math.min(min, item.mesh.positions[i]); max = Math.max(max, item.mesh.positions[i]);
    }
    const offset = Number.isFinite(right) ? right + 0.3 - min : 0;
    appendTopology(item.mesh, cursor, offset);
    for (let i = 0; i < item.mesh.positions.length; i++) positions[cursor + i] = item.mesh.positions[i] + (i % 3 === 0 ? offset : 0);
    cursor += item.mesh.positions.length; right = max + offset;
  }
  return { positions, triangleCount: total / 9, resolution: 0,
    faceColorGroups,
    topology: { vertices: Float32Array.from(logicalVertices), faces: logicalFaces, triangleFaces,
      faceBirthStages: Uint8Array.from(birthStages), conwayStageLabels: labels,
      faceColorGroups: Uint32Array.from(logicalGroups), source: topologySource },
    sourceNames: [...(group.base?.sourceNames ?? []), ...group.items.map(item => item.name)] };
}
