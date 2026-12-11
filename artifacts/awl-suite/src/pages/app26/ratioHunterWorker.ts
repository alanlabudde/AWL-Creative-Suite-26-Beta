// Ratio Hunter — Web Worker: discrete cell-packing verifier.
// Replaces the old simulated-annealing loop with a one-shot backtracking
// check.  The main thread sends a single 'verify' message; the worker
// streams throttled live partial placements during search, then one final
// 'verifyResult'.
//
// Protocol
// --------
// Main → Worker:
//   { type: 'verify', parent, latticeId, childN, childScale, bounds, parentScale }
//
// Worker → Main:
//   { type: 'progress',     candidateCount: number }
//   { type: 'liveAttempt',  childrenVerts, attemptCount }
//   { type: 'verifyResult', found: boolean, childrenVerts?: Vertex[][] }
//   { type: 'error',        message: string }

import { findPacking, getSystem } from './engine/index';
import type { CanvasBounds, GridResolution, Placement, Vertex } from './engine/types';

interface VerifyMsg {
  type: 'verify';
  parent: Vertex[];
  latticeId: string;
  childN: number;
  childScale: number;
  bounds: CanvasBounds;
  parentScale: number;
  allowMirroring?: boolean;
  gridResolution?: GridResolution;
}

self.addEventListener('message', (e: MessageEvent<VerifyMsg>) => {
  const msg = e.data;
  if (msg.type !== 'verify') return;

  const {
    parent,
    latticeId,
    childN,
    childScale,
    bounds,
    parentScale,
    allowMirroring = false,
    gridResolution = 'medium',
  } = msg;

  const system = getSystem(latticeId);
  if (!system) {
    self.postMessage({ type: 'error', message: `Unknown latticeId: ${latticeId}` });
    return;
  }

  try {
    let lastLiveUpdate = 0;
    const result = findPacking(parent, system, {
      childN,
      childScale,
      parentScale,
      bounds,
      allowMirroring,
      gridResolution,
      onProgress: (count: number) => {
        self.postMessage({ type: 'progress', candidateCount: count });
      },
      onAttempt: (placedVerts, candidateVerts, placements, candidatePlacement, attemptCount) => {
        const now = performance.now();
        if (now - lastLiveUpdate < 16) return;
        lastLiveUpdate = now;
        self.postMessage({
          type: 'liveAttempt',
          attemptCount,
          childrenVerts: [...placedVerts, candidateVerts].map(vertices => vertices.map(vertex => ({ ...vertex }))),
          placements: [...placements, candidatePlacement].map((placement: Placement) => ({ ...placement })),
        });
      },
    });

    self.postMessage({
      type: 'verifyResult',
      found: result.found,
      childrenVerts: result.found ? result.childrenVerts : undefined,
      placements: result.found ? result.placements : undefined,
      bestPartial: !result.found ? result.bestPartial : undefined,
      bestPartialPlacements: !result.found ? result.bestPartialPlacements : undefined,
    });
  } catch (err) {
    self.postMessage({ type: 'error', message: String(err) });
  }
});
