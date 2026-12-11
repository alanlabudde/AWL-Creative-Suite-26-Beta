// CRAM Worker — two packing modes.
//
// Mode 'best':
//   Tries each scale independently.  Picks whichever single scale gives
//   the highest piece count.
//
// Mode 'hier' (hierarchical):
//   Cascading passes from largest scale down to smallest.  Pieces placed
//   in earlier (larger) passes become obstacles for all later passes, so
//   every gap left by big pieces gets filled by progressively smaller ones.
//
// Protocol
// --------
// Main → Worker:
//   { type: 'cram', parent, latticeId, bounds, parentScale, mode, existingObstacles? }
//
// Worker → Main:
//   { type: 'progress', scale: number, count: number, total: number }
//   { type: 'cramResult', count: number, topScale: number, mode: string,
//                         childrenVerts: Vertex[][], placements: Placement[] }
//   { type: 'error', message: string }

import { getSystem } from './engine/index';
import { polygonsOverlap } from './engine/polyMath';
import type { CanvasBounds, Vertex, Placement } from './engine/types';

// Scales tried in descending order (largest pieces first).
const CRAM_SCALES = [0.65, 0.55, 0.50, 0.45, 0.40, 0.35, 0.30, 0.26, 0.22, 0.18, 0.15, 0.12];

interface CramMsg {
  type: 'cram';
  parent: Vertex[];
  latticeId: string;
  bounds: CanvasBounds;
  parentScale: number;
  mode: 'best' | 'hier';
  existingObstacles?: Vertex[][];
  shuffle?: boolean;
}

function fisherYates<T>(arr: T[]): T[] {
  const a = arr.slice();
  for (let i = a.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [a[i], a[j]] = [a[j], a[i]];
  }
  return a;
}

/** Greedily place as many non-overlapping children as possible at one scale.
 *  `obstacles` is a list of already-placed polygons (from earlier passes)
 *  that must not be overlapped — pass [] for a fresh single-scale pack.
 *  `shuffle` randomises candidate order so each run can yield a different packing. */
function greedyPass(
  parent: Vertex[],
  system: NonNullable<ReturnType<typeof getSystem>>,
  childScale: number,
  parentScale: number,
  bounds: CanvasBounds,
  obstacles: Vertex[][],
  shuffle = false,
): { placements: Placement[]; childrenVerts: Vertex[][] } {
  const fineNodes = system.generateFineNodes(bounds, parentScale, childScale);
  let placements = system.findValidPlacements(parent, childScale, fineNodes);
  if (shuffle) placements = fisherYates(placements);
  const allVerts: Vertex[][] = placements.map(p => system.applyPlacement(parent, childScale, p));

  const chosen: Placement[] = [];
  const chosenVerts: Vertex[][] = [];

  for (let i = 0; i < placements.length; i++) {
    const cv = allVerts[i];
    let overlaps = false;
    // Check against both this-pass pieces and any frozen obstacles
    for (const placed of chosenVerts) {
      if (polygonsOverlap(cv, placed)) { overlaps = true; break; }
    }
    if (!overlaps) {
      for (const obs of obstacles) {
        if (polygonsOverlap(cv, obs)) { overlaps = true; break; }
      }
    }
    if (!overlaps) {
      chosen.push(placements[i]);
      chosenVerts.push(cv);
    }
  }

  return { placements: chosen, childrenVerts: chosenVerts };
}

self.addEventListener('message', (e: MessageEvent<CramMsg>) => {
  const msg = e.data;
  if (msg.type !== 'cram') return;

  const { parent, latticeId, bounds, parentScale, mode, existingObstacles, shuffle = false } = msg;

  const system = getSystem(latticeId);
  if (!system) {
    self.postMessage({
      type: 'error',
      message: `No engine for lattice "${latticeId}". Try Triangular (△) or Square (□).`,
    });
    return;
  }

  try {
    if (mode === 'hier') {
      // -----------------------------------------------------------------------
      // Hierarchical: each pass adds to a shared obstacle pool so subsequent
      // smaller scales fill the gaps left by the larger ones.
      // Seed with any pre-existing pieces so we only fill actual gaps.
      // -----------------------------------------------------------------------
      const obstacles: Vertex[][] = existingObstacles ? [...existingObstacles] : [];
      const allChildrenVerts: Vertex[][] = [];
      const allPlacements: Placement[] = [];

      for (const scale of CRAM_SCALES) {
        const result = greedyPass(parent, system, scale, parentScale, bounds, obstacles, shuffle);
        obstacles.push(...result.childrenVerts);
        allChildrenVerts.push(...result.childrenVerts);
        allPlacements.push(...result.placements);
        self.postMessage({
          type: 'progress',
          scale,
          count: result.childrenVerts.length,
          total: allChildrenVerts.length,
        });
      }

      self.postMessage({
        type: 'cramResult',
        count: allChildrenVerts.length,
        topScale: CRAM_SCALES[0],
        mode: 'hier',
        childrenVerts: allChildrenVerts,
        placements: allPlacements,
      });
    } else {
      // -----------------------------------------------------------------------
      // Best: each scale is independent — pick whichever gives the most pieces.
      // -----------------------------------------------------------------------
      let bestCount = 0;
      let bestScale = CRAM_SCALES[0];
      let bestChildrenVerts: Vertex[][] = [];
      let bestPlacements: Placement[] = [];

      for (const scale of CRAM_SCALES) {
        const result = greedyPass(parent, system, scale, parentScale, bounds, [], shuffle);
        self.postMessage({ type: 'progress', scale, count: result.childrenVerts.length, total: result.childrenVerts.length });

        if (result.childrenVerts.length > bestCount) {
          bestCount = result.childrenVerts.length;
          bestScale = scale;
          bestChildrenVerts = result.childrenVerts;
          bestPlacements = result.placements;
        }
      }

      self.postMessage({
        type: 'cramResult',
        count: bestCount,
        topScale: bestScale,
        mode: 'best',
        childrenVerts: bestChildrenVerts,
        placements: bestPlacements,
      });
    }
  } catch (err) {
    self.postMessage({ type: 'error', message: String(err) });
  }
});
