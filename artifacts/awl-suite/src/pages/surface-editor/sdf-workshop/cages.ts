import type { CageKind } from './types';

export function getCagePositions(kind: CageKind, ringCount = 6): [number, number, number][] {
  if (kind === 'line') return [[-1, 0, 0], [1, 0, 0]];
  if (kind === 'triangle' || kind === 'ring') {
    const count = kind === 'triangle' ? 3 : Math.max(2, Math.min(8, Math.round(ringCount)));
    return Array.from({ length: count }, (_, i) => [
      Math.cos(i * Math.PI * 2 / count - Math.PI / 2),
      Math.sin(i * Math.PI * 2 / count - Math.PI / 2),
      0,
    ]);
  }
  if (kind === 'tetrahedron') return [[1, 1, 1], [1, -1, -1], [-1, 1, -1], [-1, -1, 1]]
    .map(p => p.map(v => v / Math.sqrt(3)) as [number, number, number]);
  const corners: [number, number, number][] = [];
  for (const x of [-1, 1]) for (const y of [-1, 1]) for (const z of [-1, 1]) {
    corners.push([x / Math.sqrt(3), y / Math.sqrt(3), z / Math.sqrt(3)]);
  }
  if (kind === 'cube') return corners;
  // The 14 vertices of a rhombic dodecahedron: eight cube corners and six axial tips.
  const s = Math.sqrt(3) / 2;
  return [...corners.map(p => p.map(v => v * s) as [number, number, number]),
    [1, 0, 0], [-1, 0, 0], [0, 1, 0], [0, -1, 0], [0, 0, 1], [0, 0, -1]];
}
