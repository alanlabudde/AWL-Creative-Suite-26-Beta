import { Vertex, Placement } from './types';
import { getAdjacentPlacements } from './adjacencyBridge';

function isVertexMatch(v1: Vertex, v2: Vertex): boolean {
  if (v1.coords.length !== v2.coords.length) return false;
  for (let i = 0; i < v1.coords.length; i++) {
    if (v1.coords[i] !== v2.coords[i]) return false;
  }
  return true;
}

function rotateTriangularAxial(v: Vertex): Vertex {
  const q = v.coords[0] || 0;
  const r = v.coords[1] || 0;
  const s = v.coords[2] || 0;
  return { coords: [-s, -q, -r] };
}

function reflectTriangularAxial(v: Vertex): Vertex {
  const q = v.coords[0] || 0;
  const r = v.coords[1] || 0;
  const s = v.coords[2] || 0;
  return { coords: [r, q, s] };
}

function getTriangularSymmetries(shape: Vertex[]): Vertex[][] {
  const orientations: Vertex[][] = [];
  let current = shape.map(v => ({ coords: [...v.coords] }));
  for (let r = 0; r < 6; r++) {
    orientations.push(current);
    orientations.push(current.map(reflectTriangularAxial));
    current = current.map(rotateTriangularAxial);
  }
  return orientations;
}

function getSquareSymmetries(shape: Vertex[]): Vertex[][] {
  const orientations: Vertex[][] = [];
  const rotateSq = (v: Vertex, step: number): Vertex => {
    const x = v.coords[0] || 0;
    const y = v.coords[1] || 0;
    if (step === 1) return { coords: [-y, x] };
    if (step === 2) return { coords: [-x, -y] };
    if (step === 3) return { coords: [y, -x] };
    return { coords: [x, y] };
  };
  const reflectSq = (v: Vertex): Vertex => ({ coords: [-(v.coords[0] || 0), v.coords[1] || 0] });
  for (let r = 0; r < 4; r++) {
    const turned = shape.map(v => rotateSq(v, r));
    orientations.push(turned);
    orientations.push(turned.map(reflectSq));
  }
  return orientations;
}

/**
 * THE COMPANION MULTI-ORIENTATION BRIDGE:
 * Rotates and reflects a prototype shape across its native lattice symmetry groups,
 * runs the edge-to-edge snapping engine on every orientation, and merges the results
 * into a single unified array with zero duplicate placements.
 */
export function getSymmetryAwarePlacements(prototile: Vertex[], latticeId: string): Placement[] {
  const finalPlacements: Placement[] = [];
  const globalUniqueFingerprints = new Set<string>();

  let symmetricOrientations: Vertex[][] = [];
  const idLower = latticeId.toLowerCase();

  if (idLower === 'triangular' || idLower === 'hexagonal') {
    symmetricOrientations = getTriangularSymmetries(prototile);
  } else if (idLower === 'square' || idLower === 'orthogonal') {
    symmetricOrientations = getSquareSymmetries(prototile);
  } else {
    return getAdjacentPlacements(prototile, latticeId);
  }

  for (const orientedShape of symmetricOrientations) {
    const rawNeighbors = getAdjacentPlacements(orientedShape, latticeId);
    for (const neighbor of rawNeighbors) {
      const fingerprint = neighbor.vertices
        .map(v => v.coords.join(','))
        .sort()
        .join('|');
      if (!globalUniqueFingerprints.has(fingerprint)) {
        globalUniqueFingerprints.add(fingerprint);
        finalPlacements.push(neighbor);
      }
    }
  }

  return finalPlacements;
}
