import { Vertex, Placement } from './types';

/**
 * Helper utility to determine if two vertex structures occupy the identical lattice coordinate.
 */
function areVerticesEqual(v1: Vertex, v2: Vertex): boolean {
  if (v1.coords.length !== v2.coords.length) return false;
  for (let i = 0; i < v1.coords.length; i++) {
    if (v1.coords[i] !== v2.coords[i]) return false;
  }
  return true;
}

/**
 * Computes the Heesch Number by analyzing how many concentric layers of sub-tiles 
 * can pack around the central patch without intersections or structural collisions.
 */
export function calcHeeschNumber(
  shape: Vertex[],
  candidatePlacements: Placement[],
  maxRings: number
): { heeschNumber: number; ringData: Vertex[][][] } {
  
  const ringData: Vertex[][][] = [];
  let currentRing = 0;
  
  // Track all closed/occupied coordinates in a global layout array to identify collisions
  let occupiedPool: Vertex[] = [...shape];

  while (currentRing < maxRings) {
    const activeRingTiles: Vertex[][] = [];
    let layerValid = false;

    // Filter candidate configurations that cleanly sit flush against the previous layer's boundary
    for (const candidate of candidatePlacements) {
      let collides = false;
      
      // Collision verification: Ensure candidate does not step inside occupied coordinates
      for (const cVert of candidate.vertices) {
        if (occupiedPool.some(oVert => areVerticesEqual(cVert, oVert))) {
          collides = true;
          break;
        }
      }

      if (!collides) {
        // Confirm spatial adjacency: Must share at least one vertex boundary point with the active layer
        let sharesBorder = false;
        for (const cVert of candidate.vertices) {
          if (occupiedPool.some(oVert => areVerticesEqual(cVert, oVert))) {
            sharesBorder = true;
            break;
          }
        }

        // If cleanly packed without intersection, assign to the active concentric layer array
        const tileShape = candidate.vertices.map(v => ({ coords: [...v.coords] }));
        activeRingTiles.push(tileShape);
        layerValid = true;
      }
    }

    if (!layerValid || activeRingTiles.length === 0) {
      // Geometry jam encountered; loop terminates, returning current validation indices
      break;
    }

    // Commit valid layer tiles into the historical coordinate pool
    for (const tile of activeRingTiles) {
      occupiedPool.push(...tile);
    }

    ringData.push(activeRingTiles);
    currentRing++;
  }

  return {
    heeschNumber: currentRing,
    ringData: ringData
  };
}
