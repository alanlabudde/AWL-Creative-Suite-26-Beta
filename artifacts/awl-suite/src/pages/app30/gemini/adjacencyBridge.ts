import { Vertex, Placement } from './types';
import * as gridFactory from './gridFactory';

function isVertexMatch(v1: Vertex, v2: Vertex): boolean {
  if (v1.coords.length !== v2.coords.length) return false;
  for (let i = 0; i < v1.coords.length; i++) {
    if (v1.coords[i] !== v2.coords[i]) return false;
  }
  return true;
}

function getVectorOffset(fromVert: Vertex, toVert: Vertex): number[] {
  const offset: number[] = [];
  const len = Math.max(fromVert.coords.length, toVert.coords.length);
  for (let i = 0; i < len; i++) {
    const c1 = fromVert.coords[i] || 0;
    const c2 = toVert.coords[i] || 0;
    offset.push(c2 - c1);
  }
  return offset;
}

function translateShape(prototile: Vertex[], offset: number[]): Vertex[] {
  return prototile.map(v => {
    const newCoords: number[] = [];
    const len = Math.max(v.coords.length, offset.length);
    for (let i = 0; i < len; i++) {
      const c = v.coords[i] || 0;
      const o = offset[i] || 0;
      newCoords.push(c + o);
    }
    return { coords: newCoords };
  });
}

/**
 * THE MISSING BRIDGE: Enumerates all valid neighbor positions for a custom shape.
 * Queries underlying lattice symmetry structure, finds local snapping vectors,
 * and maps actual edge-to-edge copies of complex mutant shapes instead of unit grids.
 */
export function getAdjacentPlacements(prototile: Vertex[], latticeId: string): Placement[] {
  const candidatePlacements: Placement[] = [];
  if (prototile.length < 3) return candidatePlacements;

  const dummyCenter: Vertex = { coords: new Array(prototile[0].coords.length).fill(0) };

  let latticeRing: Placement[] = [];
  switch (latticeId.toLowerCase()) {
    case 'triangular':
    case 'hexagonal':
      latticeRing = gridFactory.getTriangularRing(dummyCenter, 1);
      break;
    case 'square':
    case 'orthogonal':
      latticeRing = gridFactory.getSquareRing(dummyCenter, 1);
      break;
    case 'golden':
    case 'phi':
      latticeRing = gridFactory.getGoldenRing(dummyCenter, 1);
      break;
    case 'silver':
    case 'delta_s':
      latticeRing = gridFactory.getSilverRing(dummyCenter, 1);
      break;
    case 'bronze':
    case 'delta_b':
      latticeRing = gridFactory.getBronzeRing(dummyCenter, 1);
      break;
    default:
      return candidatePlacements;
  }

  const mappedFingerprints: string[] = [];
  let placementIdCounter = Date.now();

  for (const originVertex of prototile) {
    for (const templatePlacement of latticeRing) {
      for (const templateVertex of templatePlacement.vertices) {
        const snapOffset = getVectorOffset(templateVertex, originVertex);
        const adjacentCandidateVertices = translateShape(prototile, snapOffset);

        let overlappingPointsCount = 0;
        for (const candidateVertex of adjacentCandidateVertices) {
          if (prototile.some(originalVertex => isVertexMatch(candidateVertex, originalVertex))) {
            overlappingPointsCount++;
          }
        }

        if (overlappingPointsCount > 0 && overlappingPointsCount < adjacentCandidateVertices.length) {
          const fingerprint = adjacentCandidateVertices
            .map(v => v.coords.join(','))
            .sort()
            .join('|');

          if (!mappedFingerprints.includes(fingerprint)) {
            mappedFingerprints.push(fingerprint);
            candidatePlacements.push({
              id: placementIdCounter++,
              vertices: adjacentCandidateVertices,
              scale: templatePlacement.scale,
              rotation: templatePlacement.rotation,
            });
          }
        }
      }
    }
  }

  return candidatePlacements;
}
