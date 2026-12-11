import type { Vertex } from '../app26/engine/types';
import { centroid } from '../app26/engine/polyMath';

export function findDefectCells(
  ringData: Vertex[][][],
  allPlaced: Vertex[][],
  tol = 4,
): Vertex[] {
  const defects: Vertex[] = [];
  const placedCentroids = allPlaced.map(s => centroid(s));

  for (const ring of ringData) {
    for (const tile of ring) {
      const c = centroid(tile);
      const neighborCount = placedCentroids.filter(
        nc => Math.hypot(nc.x - c.x, nc.y - c.y) < tol * 25,
      ).length;
      if (neighborCount < 3) {
        defects.push(c);
      }
    }
  }
  return defects;
}

export function detectPhasonStrains(defects: Vertex[], tol = 6): Vertex[][] {
  const strains: Vertex[][] = [];
  if (defects.length < 3) return strains;

  const used = new Set<number>();

  for (let i = 0; i < defects.length; i++) {
    if (used.has(i)) continue;
    for (let j = i + 1; j < defects.length; j++) {
      if (used.has(j)) continue;
      const dx = defects[j].x - defects[i].x;
      const dy = defects[j].y - defects[i].y;
      const lenSq = dx * dx + dy * dy;
      if (lenSq < 1) continue;

      const group: Vertex[] = [defects[i], defects[j]];
      const groupIdx: number[] = [i, j];

      for (let k = 0; k < defects.length; k++) {
        if (k === i || k === j) continue;
        const dx2 = defects[k].x - defects[i].x;
        const dy2 = defects[k].y - defects[i].y;
        const perpDist = Math.abs(dx * dy2 - dy * dx2) / Math.sqrt(lenSq);
        if (perpDist < tol) {
          group.push(defects[k]);
          groupIdx.push(k);
        }
      }

      if (group.length >= 3) {
        strains.push(group);
        groupIdx.forEach(idx => used.add(idx));
        break;
      }
    }
  }
  return strains;
}
