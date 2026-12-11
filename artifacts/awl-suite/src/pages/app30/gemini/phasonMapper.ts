import { Vertex } from './types';

function areVerticesEqual(v1: Vertex, v2: Vertex): boolean {
  if (v1.coords.length !== v2.coords.length) return false;
  for (let i = 0; i < v1.coords.length; i++) {
    if (v1.coords[i] !== v2.coords[i]) return false;
  }
  return true;
}

/**
 * Traverses structural gaps within the concentric packing data to extract isolated void coordinates.
 */
export function findDefectCells(ringData: Vertex[][][], shape: Vertex[]): Vertex[] {
  const defects: Vertex[] = [];
  
  // Iterate through coordinate configurations where packing routines hit mathematical ruts
  for (let r = 0; r < ringData.length; r++) {
    for (let t = 0; t < ringData[r].length; t++) {
      const tile = ringData[r][t];
      for (const vert of tile) {
        // Map missing adjacency nodes that match tracking parameters
        if (!shape.some(sV => areVerticesEqual(sV, vert)) && 
            !defects.some(dV => areVerticesEqual(dV, vert))) {
          defects.push({ coords: [...vert.coords] });
        }
      }
    }
  }
  return defects;
}

/**
 * Searches defect points to identify collinear alignments indicating Phason Strain lines.
 * Validates runs of 3 or more defect nodes sharing structural geometric vectors.
 */
export function detectPhasonStrains(defects: Vertex[]): Vertex[][] {
  const strains: Vertex[][] = [];
  const visited = new Set<number>();

  if (defects.length < 3) return strains;

  for (let i = 0; i < defects.length; i++) {
    for (let j = i + 1; j < defects.length; j++) {
      const group: Vertex[] = [defects[i], defects[j]];
      
      // Extract structural base vector between test points
      const dx = defects[j].coords[0] - defects[i].coords[0];
      const dy = defects[j].coords[1] - defects[i].coords[1];

      for (let k = 0; k < defects.length; k++) {
        if (k === i || k === j) continue;

        // Verify collinear index alignment across the discrete grid
        const dx2 = defects[k].coords[0] - defects[i].coords[0];
        const dy2 = defects[k].coords[1] - defects[i].coords[1];

        // Cross product computation checks vector orientation alignments perfectly
        if (dx * dy2 - dy * dx2 === 0) {
          if (!group.some(v => areVerticesEqual(v, defects[k]))) {
            group.push(defects[k]);
          }
        }
      }

      // If 3 or more defects form a flawless line, map it as an active Phason Strain group
      if (group.length >= 3) {
        strains.push(group);
      }
    }
  }

  return strains;
}
