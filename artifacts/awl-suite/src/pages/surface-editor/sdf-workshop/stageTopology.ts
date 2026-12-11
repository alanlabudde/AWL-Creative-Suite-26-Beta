import type { WorkshopTopology } from './types';

/** Validate both index domains before publishing a polygon-aware Stage mesh. */
export function validateStageTopology(topology: WorkshopTopology, positions: Float32Array): void {
  const { vertices, faces, triangleFaces } = topology;
  if (!vertices.length || vertices.length % 3 || !vertices.every(Number.isFinite)
    || triangleFaces.length !== positions.length / 9 || topology.faceBirthStages.length !== faces.length
    || (topology.faceColorGroups && topology.faceColorGroups.length !== faces.length)
    || !['logical-polygons', 'surface-triangles', 'legacy-triangles'].includes(topology.source)) {
    throw new Error('Stage polygon metadata is invalid or does not match its drawing triangles.');
  }
  const key = (array: Float32Array, i: number) => `${array[i]},${array[i + 1]},${array[i + 2]}`;
  const corners = faces.map(face => {
    if (face.length < 3 || new Set(face).size !== face.length
      || !face.every(index => Number.isSafeInteger(index) && index >= 0 && index < vertices.length / 3)) {
      throw new Error('Stage contains an invalid polygon boundary.');
    }
    return new Set(face.map(index => key(vertices, index * 3)));
  });
  triangleFaces.forEach((face, triangle) => {
    if (face >= faces.length) throw new Error('A Stage drawing triangle points to a missing polygon.');
    for (let corner = 0; corner < 3; corner++) {
      if (!corners[face].has(key(positions, triangle * 9 + corner * 3))) {
        throw new Error('Stage polygon vertices and drawing triangles are not aligned.');
      }
    }
  });
}
