import { BufferAttribute, BufferGeometry, EdgesGeometry } from 'three';
import type { PolyhedronRenderData } from '../polyhedronAdapter';
import type { WorkshopMesh } from './types';
import { getFaceColorGroups } from '../faceColorGroups';
import { validateStageTopology } from './stageTopology';

/** Convert extracted triangles into the renderer's actual geometry contract, not a foreign Mesh. */
export function workshopMeshToRenderData(mesh: WorkshopMesh, recipe: string): PolyhedronRenderData {
  const fillPositions = mesh.positions.slice();
  if (!fillPositions.length || fillPositions.length % 9 || !fillPositions.every(Number.isFinite)) {
    throw new Error('The workshop produced invalid triangles.');
  }
  const vertices: number[] = [];
  const faces: number[][] = [];
  const vertexByKey = new Map<string, number>();
  const fillUvs = new Float32Array(fillPositions.length / 3 * 2);
  for (let offset = 0; offset < fillPositions.length; offset += 9) {
    const face: number[] = [];
    for (let j = 0; j < 9; j += 3) {
      const i = offset + j;
      const key = [fillPositions[i], fillPositions[i + 1], fillPositions[i + 2]]
        .map(value => Math.round(value * 1e6)).join(',');
      let index = vertexByKey.get(key);
      if (index === undefined) {
        index = vertices.length / 3;
        vertices.push(fillPositions[i], fillPositions[i + 1], fillPositions[i + 2]);
        vertexByKey.set(key, index);
      }
      face.push(index);
      fillUvs[i / 3 * 2] = fillPositions[i] / 2.8 + 0.5;
      fillUvs[i / 3 * 2 + 1] = fillPositions[i + 2] / 2.8 + 0.5;
    }
    faces.push(face);
  }
  const topology = mesh.topology;
  if (topology) validateStageTopology(topology, fillPositions);
  const logicalFaces = topology?.faces.map(face => [...face]) ?? faces;
  const logicalVertices = topology?.vertices.slice() ?? Float32Array.from(vertices);
  const topologySource = topology?.source ?? (mesh.resolution > 0 ? 'surface-triangles' : 'legacy-triangles');
  const geometry = new BufferGeometry().setAttribute('position', new BufferAttribute(fillPositions, 3));
  const edges = new EdgesGeometry(geometry, 8);
  let edgePositions = Float32Array.from(edges.getAttribute('position').array);
  edges.dispose();
  geometry.dispose();
  if (topologySource === 'logical-polygons') {
    const seen = new Set<string>(), lines: number[] = [];
    logicalFaces.forEach(face => face.forEach((a, index) => {
      const b = face[(index + 1) % face.length], key = a < b ? `${a}:${b}` : `${b}:${a}`;
      if (seen.has(key)) return;
      seen.add(key);
      for (const vertex of [a, b]) for (let axis = 0; axis < 3; axis++) lines.push(logicalVertices[vertex * 3 + axis]);
    }));
    edgePositions = Float32Array.from(lines);
  }
  const result: PolyhedronRenderData = {
    recipe,
    name: `SDF Jellybean · ${[...new Set(mesh.sourceNames)].join(' + ')}`,
    vertexCount: logicalVertices.length / 3,
    faceCount: logicalFaces.length,
    edgeCount: edgePositions.length / 6,
    stretchBaked: true,
    vertices: logicalVertices,
    faces: logicalFaces,
    fillPositions,
    fillUvs,
    fillFaceIndices: Uint32Array.from({ length: fillPositions.length / 3 }, (_, i) => topology?.triangleFaces[Math.floor(i / 3)] ?? Math.floor(i / 3)),
    faceBirthStages: topology?.faceBirthStages.slice() ?? new Uint8Array(faces.length),
    conwayStageLabels: topology ? [...topology.conwayStageLabels] : ['SDF blend'],
    topologySource,
    edgePositions,
    ...(topology?.faceColorGroups ? { faceColorGroups: topology.faceColorGroups.slice() }
      : !topology && mesh.faceColorGroups ? { faceColorGroups: mesh.faceColorGroups.slice() } : {}),
  };
  result.faceColorGroups = getFaceColorGroups(result);
  return result;
}
