// ============================================================
// PHASE 1/2 ENGINE — Exact rep-tile backtracking (D=4, ×2 inflation)
// Supports Gaussian (square), Eisenstein (hex), and Triangle lattices.
// ============================================================

import { SearchEngine, SearchOptions, SearchResult, Cell, LatticeType } from './types';
import { computeTarget, getUniqueOrientations } from './lattice';

const cellKey = (c: Cell) => `${c.u},${c.v}`;

// Triangle lattice: translating by odd du flips every cell's ▲/▼ parity,
// producing geometrically incoherent shapes with the right cell count but
// wrong connectivity. Only even du preserves the shape's topology.
// smallestEvenGe(n): smallest even integer ≥ n.
function smallestEvenGe(n: number): number {
  return n + (((n % 2) + 2) % 2 === 0 ? 0 : 1);
}

function generatePlacements(orientations: Cell[][], targetSet: Set<string>, lattice: LatticeType): Cell[][] {
  const result: Cell[][] = [];
  const cells = [...targetSet].map(k => { const [u,v]=k.split(',').map(Number); return{u,v}; });
  if (cells.length === 0) return result;

  const tUMin = Math.min(...cells.map(c=>c.u));
  const tUMax = Math.max(...cells.map(c=>c.u));
  const tVMin = Math.min(...cells.map(c=>c.v));
  const tVMax = Math.max(...cells.map(c=>c.v));

  // Triangle: step du by 2 to keep ▲/▼ parity intact.
  const duStep = lattice === 'triangle' ? 2 : 1;

  for (const oriented of orientations) {
    const oUMin = Math.min(...oriented.map(c=>c.u));
    const oUMax = Math.max(...oriented.map(c=>c.u));
    const oVMin = Math.min(...oriented.map(c=>c.v));
    const oVMax = Math.max(...oriented.map(c=>c.v));

    const duRaw = tUMin - oUMin;
    const duStart = lattice === 'triangle' ? smallestEvenGe(duRaw) : duRaw;

    for (let du = duStart; du <= tUMax - oUMax; du += duStep) {
      for (let dv = tVMin - oVMin; dv <= tVMax - oVMax; dv++) {
        const placed = oriented.map(c => ({ u: c.u + du, v: c.v + dv }));
        if (placed.every(c => targetSet.has(cellKey(c)))) {
          result.push(placed);
        }
      }
    }
  }
  return result;
}

function dfs(
  remaining: Set<string>,
  placements: Cell[][],
  byCell: Map<string, number[]>,
  copiesLeft: number,
  chosen: Cell[][],
  deadline: number,
  visited: { n: number },
): Cell[][] | null {
  visited.n++;
  if (Date.now() > deadline) return null;
  if (remaining.size === 0 && copiesLeft === 0) return chosen;
  if (copiesLeft === 0 || remaining.size === 0) return null;

  // MRV: pick the remaining cell with the fewest placements (most constrained first).
  let anchorKey = remaining.values().next().value as string;
  let minCov = (byCell.get(anchorKey) ?? []).length;
  for (const k of remaining) {
    const cnt = (byCell.get(k) ?? []).length;
    if (cnt < minCov) { minCov = cnt; anchorKey = k; }
  }
  if (minCov === 0) return null; // no placement covers this cell — instant dead-end
  const candidates = byCell.get(anchorKey) ?? [];

  for (const idx of candidates) {
    const pl = placements[idx];
    if (!pl.every(c => remaining.has(cellKey(c)))) continue;

    const next = new Set(remaining);
    for (const c of pl) next.delete(cellKey(c));

    const result = dfs(next, placements, byCell, copiesLeft - 1, [...chosen, pl], deadline, visited);
    if (result !== null) return result;
  }
  return null;
}

export const repTileEngine: SearchEngine = {
  id: 'reptile-x2',
  name: 'Rep-Tile (×2)',
  description: 'Exact backtracking: finds 4 congruent copies that tile the ×2 inflated shape.',
  phase: 1,

  search({ shape, divConfig, maxTimeMs }: SearchOptions): SearchResult {
    const t0 = Date.now();
    const visited = { n: 0 };

    if (shape.length < 2) {
      return { found: false, placements: [], timeMs: 0, nodesVisited: 0, message: 'Draw at least 2 cells.' };
    }

    const target = computeTarget(shape, divConfig.lattice);
    const targetSet = new Set(target.map(cellKey));

    const orientations = getUniqueOrientations(shape, divConfig.lattice);
    const placements = generatePlacements(orientations, targetSet, divConfig.lattice);

    if (placements.length === 0) {
      return { found: false, placements: [], timeMs: Date.now()-t0, nodesVisited: 0, message: 'No valid placements found.' };
    }

    const byCell = new Map<string, number[]>();
    for (let i = 0; i < placements.length; i++) {
      for (const c of placements[i]) {
        const k = cellKey(c);
        if (!byCell.has(k)) byCell.set(k, []);
        byCell.get(k)!.push(i);
      }
    }

    const deadline = t0 + (maxTimeMs ?? 8000);
    const result = dfs(targetSet, placements, byCell, divConfig.D, [], deadline, visited);

    if (result !== null) {
      return {
        found: true,
        placements: result,
        timeMs: Date.now() - t0,
        nodesVisited: visited.n,
        message: `Found! ${visited.n} nodes visited.`,
      };
    }

    const timedOut = Date.now() > deadline;

    // DFS failed — attempt a greedy partial tiling so the user can still
    // visualise and save whatever sub-copies fit without overlap.
    const partialPlacements: Cell[][] = [];
    if (!timedOut) {
      const remaining = new Set(targetSet);
      for (const pl of placements) {
        if (partialPlacements.length >= divConfig.D) break;
        if (pl.every(c => remaining.has(cellKey(c)))) {
          partialPlacements.push(pl);
          for (const c of pl) remaining.delete(cellKey(c));
        }
      }
    }

    return {
      found: false,
      placements: partialPlacements,
      timeMs: Date.now() - t0,
      nodesVisited: visited.n,
      message: timedOut
        ? 'Timed out — try a smaller shape.'
        : partialPlacements.length > 0
          ? `Not a rep-tile — ${partialPlacements.length}/${divConfig.D} partial copies found.`
          : 'Not a rep-tile at D=4.',
    };
  },
};
