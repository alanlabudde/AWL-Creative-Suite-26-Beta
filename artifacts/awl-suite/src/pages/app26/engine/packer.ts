// Backtracking rep-tile packer.
//
// Algorithm:
//   1. Generate all valid single-child placements (findValidPlacements).
//   2. Try to select N non-overlapping placements that together tile the parent.
//   3. Use backtracking: place children one by one; prune on first overlap.
//   4. Exact-fit check: children stay inside the parent, do not overlap, and
//      their combined area equals the parent area within numeric precision.
//
// The small area tolerance absorbs floating-point rounding only; it is not a
// near-fit allowance. Near fits are returned separately as bestPartial.

import type { LatticeSystem, Vertex, Placement, PackingResult, CanvasBounds, GridResolution } from './types';
import { GRID_RESOLUTION_FACTORS } from './types';
import { intersectionArea, polyArea, polygonsOverlap } from './polyMath';

const AREA_RELATIVE_TOL = 1e-8;
// No hard cap on placements — all valid single-child fits are considered.
// The backtracking itself is fast enough (typically < 100ms for known rep-tiles).

export interface PackerOptions {
  childN: number;
  childScale: number;
  parentScale: number;
  bounds: CanvasBounds;
  allowMirroring?: boolean;
  gridResolution?: GridResolution;
  onProgress?: (candidateCount: number) => void;
  onAttempt?: (
    placedVerts: readonly Vertex[][],
    candidateVerts: Vertex[],
    placedPlacements: readonly Placement[],
    candidatePlacement: Placement,
    attemptCount: number,
  ) => void;
}

export function findPacking(
  parent: Vertex[],
  system: LatticeSystem,
  opts: PackerOptions,
): PackingResult {
  const {
    childN,
    childScale,
    parentScale,
    bounds,
    allowMirroring = true,
    gridResolution = 'medium',
    onProgress,
    onAttempt,
  } = opts;

  // Phase 1: enumerate valid single-child placements
  const fineNodes = system.generateFineNodes(
    bounds,
    parentScale,
    childScale,
    GRID_RESOLUTION_FACTORS[gridResolution],
  );
  const placements = system.findValidPlacements(parent, childScale, fineNodes, allowMirroring);

  onProgress?.(placements.length);

  if (placements.length < childN) {
    return { found: false, placements: [], childrenVerts: [], bestPartial: [], bestPartialPlacements: [] };
  }

  const parentArea = polyArea(parent);

  // Pre-materialise all child polygons once
  const allChildVerts: Vertex[][] = placements.map(p =>
    system.applyPlacement(parent, childScale, p),
  );

  // Backtracking search
  const chosen: number[] = [];
  const chosenVerts: Vertex[][] = [];

  // Track deepest partial solution for failure feedback
  let bestDepth = 0;
  let bestPartial: Vertex[][] = [];
  let bestPartialPlacements: Placement[] = [];
  let attemptCount = 0;

  function backtrack(start: number): boolean {
    // Record deepest point reached so we can show it on failure
    if (chosen.length > bestDepth) {
      bestDepth = chosen.length;
      bestPartial = chosenVerts.map(v => [...v]);
      bestPartialPlacements = chosen.map(i => placements[i]);
    }

    if (chosen.length === childN) {
      // Prove a partition numerically: every child lies inside the parent,
      // child interiors do not overlap, and their total area equals the parent.
      const areaTol = Math.max(0.001, parentArea * AREA_RELATIVE_TOL);
      let total = 0;
      for (let i = 0; i < chosenVerts.length; i++) {
        const child = chosenVerts[i];
        const childArea = polyArea(child);
        if (Math.abs(intersectionArea(child, parent) - childArea) > areaTol) return false;
        total += childArea;
        for (let j = 0; j < i; j++) {
          if (intersectionArea(child, chosenVerts[j]) > areaTol) return false;
        }
      }
      return Math.abs(total - parentArea) <= areaTol;
    }

    for (let i = start; i < placements.length; i++) {
      attemptCount += 1;
      const cv = allChildVerts[i];
      onAttempt?.(
        chosenVerts,
        cv,
        chosen.map(index => placements[index]),
        placements[i],
        attemptCount,
      );

      // Overlap check against already-placed children
      let overlaps = false;
      for (const placed of chosenVerts) {
        if (polygonsOverlap(cv, placed)) { overlaps = true; break; }
      }
      if (overlaps) continue;

      chosen.push(i);
      chosenVerts.push(cv);

      if (backtrack(i + 1)) return true;

      chosen.pop();
      chosenVerts.pop();
    }

    return false;
  }

  const found = backtrack(0);

  if (found) {
    return {
      found: true,
      placements: chosen.map(i => placements[i]),
      childrenVerts: chosenVerts.map(v => [...v]),
      bestPartial: [],
      bestPartialPlacements: [],
    };
  }

  return { found: false, placements: [], childrenVerts: [], bestPartial, bestPartialPlacements };
}
