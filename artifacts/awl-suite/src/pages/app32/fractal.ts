import { Cell, LatticeType } from './types';
import { computeTarget, getUniqueOrientations, childrenX2, inflateD4Triangle } from './lattice';

const cellKey = (c: Cell) => `${c.u},${c.v}`;

function shuffleInPlace<T>(arr: T[]): void {
  for (let i = arr.length - 1; i > 0; i--) {
    const j = Math.floor(Math.random() * (i + 1));
    [arr[i], arr[j]] = [arr[j], arr[i]];
  }
}

function smallestEvenGe(n: number): number {
  return n + (((n % 2) + 2) % 2 === 0 ? 0 : 1);
}

// ── Lattice-aware cell expansion helpers ──────────────────────────────────────

/** Expand one cell into its 4 children using the correct lattice subdivision. */
function expandCell(c: Cell, lattice: LatticeType): Cell[] {
  return lattice === 'triangle'
    ? inflateD4Triangle(c.u, c.v)
    : childrenX2(c.u, c.v);
}

/**
 * Expand a collection of cells one level with deduplication.
 * Using a Set so adjacent cells don't produce duplicate children.
 */
function expandCellSet(cells: Cell[], lattice: LatticeType): Cell[] {
  const seen = new Set<string>();
  const result: Cell[] = [];
  for (const c of cells) {
    for (const child of expandCell(c, lattice)) {
      const k = cellKey(child);
      if (!seen.has(k)) { seen.add(k); result.push(child); }
    }
  }
  return result;
}

/** Expand cells n times using the correct lattice subdivision. */
function expandCellsN(cells: Cell[], n: number, lattice: LatticeType): Cell[] {
  let current = cells;
  for (let i = 0; i < n; i++) current = expandCellSet(current, lattice);
  return current;
}

// ── Placement engine ──────────────────────────────────────────────────────────

function generatePlacements(
  orientations: Cell[][],
  targetSet: Set<string>,
  lattice: LatticeType,
): Cell[][] {
  const result: Cell[][] = [];
  const cells = [...targetSet].map(k => {
    const [u, v] = k.split(',').map(Number);
    return { u, v };
  });
  if (cells.length === 0) return result;
  const tUMin = Math.min(...cells.map(c => c.u));
  const tUMax = Math.max(...cells.map(c => c.u));
  const tVMin = Math.min(...cells.map(c => c.v));
  const tVMax = Math.max(...cells.map(c => c.v));
  const duStep = lattice === 'triangle' ? 2 : 1;
  for (const oriented of orientations) {
    const oUMin = Math.min(...oriented.map(c => c.u));
    const oUMax = Math.max(...oriented.map(c => c.u));
    const oVMin = Math.min(...oriented.map(c => c.v));
    const oVMax = Math.max(...oriented.map(c => c.v));
    const duRaw = tUMin - oUMin;
    const duStart = lattice === 'triangle' ? smallestEvenGe(duRaw) : duRaw;
    for (let du = duStart; du <= tUMax - oUMax; du += duStep) {
      for (let dv = tVMin - oVMin; dv <= tVMax - oVMax; dv++) {
        const placed = oriented.map(c => ({ u: c.u + du, v: c.v + dv }));
        if (placed.every(c => targetSet.has(cellKey(c)))) result.push(placed);
      }
    }
  }
  return result;
}

/** Full DFS — only succeeds if ALL D sub-copies are placed. */
function tilePiece(piece: Cell[], lattice: LatticeType, D: number): Cell[][] | null {
  const target = computeTarget(piece, lattice);
  const targetSet = new Set(target.map(cellKey));
  const orientations = getUniqueOrientations(piece, lattice);
  const placements = generatePlacements(orientations, targetSet, lattice);

  const byCell = new Map<string, number[]>();
  for (let i = 0; i < placements.length; i++) {
    for (const c of placements[i]) {
      const k = cellKey(c);
      if (!byCell.has(k)) byCell.set(k, []);
      byCell.get(k)!.push(i);
    }
  }

  function dfs(remaining: Set<string>, chosen: Cell[][]): Cell[][] | null {
    if (chosen.length === D) return chosen;
    let anchor: string | undefined;
    let minCands = Infinity;
    for (const k of remaining) {
      const cands = (byCell.get(k) ?? []).filter(idx =>
        placements[idx].every(c => remaining.has(cellKey(c))),
      );
      if (cands.length === 0) return null;
      if (cands.length < minCands) { minCands = cands.length; anchor = k; }
    }
    if (anchor === undefined) return null;
    const candidates = (byCell.get(anchor) ?? []).filter(idx =>
      placements[idx].every(c => remaining.has(cellKey(c))),
    );
    for (const idx of candidates) {
      const pl = placements[idx];
      const next = new Set(remaining);
      for (const c of pl) next.delete(cellKey(c));
      const res = dfs(next, [...chosen, pl]);
      if (res) return res;
    }
    return null;
  }

  return dfs(targetSet, []);
}

/**
 * Greedy partial tiler.
 *
 * fuzzyOverlap — how many cells of a new placement may already be occupied
 * by a previously-placed copy (0 = strict, 1-3 = fuzzy bleed).
 */
function tilePiecePartial(
  piece: Cell[],
  lattice: LatticeType,
  D: number,
  shuffle = false,
  fuzzyOverlap = 0,
): Cell[][] {
  const target = computeTarget(piece, lattice);
  const targetSet = new Set(target.map(cellKey));
  const orientations = getUniqueOrientations(piece, lattice);
  let placements = generatePlacements(orientations, targetSet, lattice);

  if (shuffle) shuffleInPlace(placements);

  // Track which cells are already claimed (may overlap up to fuzzyOverlap).
  const occupiedKeys = new Set<string>();
  const chosen: Cell[][] = [];

  for (const pl of placements) {
    if (chosen.length >= D) break;
    const overlapCount = pl.filter(c => occupiedKeys.has(cellKey(c))).length;
    if (overlapCount <= fuzzyOverlap) {
      chosen.push(pl);
      for (const c of pl) occupiedKeys.add(cellKey(c));
    }
  }

  return chosen;
}

export interface FractalGroup {
  topColor: number;
  leafColor: number;
  pathXor: number;
  cells: Cell[];
  /**
   * scaleShift > 0: gap-fill group drawn at 1/2^scaleShift the normal cell
   * size. Cells are in a coordinate grid 2^scaleShift times finer than the
   * main (scaleShift=0) grid:
   *   pixel_x = cx + cell.u * (cellSize / 2^scaleShift)
   */
  scaleShift?: number;
}

export interface FractalResult {
  groups: FractalGroup[];
  ghosts: Cell[][];
}

/**
 * Build recursive subdivision groups.
 *
 * depth=1 → D groups; depth=N → up to D^N groups.
 *
 * partial     — greedy partial tiler instead of full DFS.
 * trueD       — actual rep-factor from engine config (D=4 for ×2 mode).
 * shuffle     — randomise greedy placement order at every level.
 * scaleDepth  — number of extra gap-fill scale levels (0 = disabled).
 * superMC     — unified multi-scale gap fill (organic asymmetric mix).
 * fuzzyOverlap — cells allowed to overlap between consecutive placements
 *                (0 = strict; 1-3 = fuzzy bleed into neighbours).
 *
 * ── Gap-fill coordinate invariant ──────────────────────────────────────────
 * Main leaf cells (scaleShift=0) are always in the coordinate space produced
 * by (depth-1) successive inflations from the level-1 placements.  Call this
 * the "main space."
 *
 * Gap cells arise at recursion depth d (passed to expandGroup).  They come
 * from computeTarget(group) where group is (d-1) inflations above the
 * leaves, so gap cells are (d-1) steps coarser than main space.
 *
 * For scaleShift=k gap-fill cells to be drawn correctly they must be in
 * main-space × 2^k coordinates.  fillGap/fillGapSuperMC therefore
 * pre-expand gap cells by (d-1) steps (bringing them to main space) before
 * doing the k-step gap-fill expansion, giving cells in main-space × 2^k.
 * This fixes the depth≥3 visual offset that appeared on all lattice types.
 *
 * Additionally, the expansion now routes through expandCell() which uses
 * inflateD4Triangle for the triangle lattice and childrenX2 for
 * square/hex — fixing the parity-dependent offset on the triangle lattice.
 */
export function buildFractal(
  lattice: LatticeType,
  level1Placements: Cell[][],
  depth: number,
  partial = false,
  trueD?: number,
  shuffle = false,
  scaleDepth = 0,
  superMC = false,
  fuzzyOverlap = 0,
): FractalResult {
  const D = trueD ?? level1Placements.length;
  const ghosts: Cell[][] = [];

  /**
   * Gap-fill across up to scaleDepth finer coordinate levels.
   *
   * dLevel — the current recursion depth d passed from expandGroup.
   *   Gap cells are in main-space / 2^(d-1), so we pre-expand by (d-1)
   *   steps before the per-level expansion loop.
   */
  function fillGap(
    shape: Cell[],
    gapCells: Cell[],
    topColor: number,
    pathXor: number,
    colorOffset: number,
    dLevel: number,
  ): FractalGroup[] {
    const result: FractalGroup[] = [];
    const orientations = getUniqueOrientations(shape, lattice);

    // Bring gap cells up to main-space by pre-expanding (dLevel-1) times.
    let currentCells = expandCellsN(gapCells, dLevel - 1, lattice);

    for (let level = 1; level <= scaleDepth; level++) {
      if (currentCells.length === 0) break;

      // One more expansion → cells are now main-space × 2^level (= scaleShift level).
      const fineCells = expandCellSet(currentCells, lattice);
      const fineSet = new Set(fineCells.map(cellKey));

      let levelPlacements = generatePlacements(orientations, fineSet, lattice);
      if (shuffle) shuffleInPlace(levelPlacements);

      const fineRemaining = new Set(fineSet);
      for (const pl of levelPlacements) {
        if (pl.every(c => fineRemaining.has(cellKey(c)))) {
          for (const c of pl) fineRemaining.delete(cellKey(c));
          result.push({
            topColor,
            leafColor: (colorOffset + result.length) % D,
            pathXor: pathXor ^ (colorOffset + result.length),
            cells: pl,
            scaleShift: level,
          });
        }
      }

      // Uncovered fine cells become the next level's gap input.
      currentCells = [...fineRemaining].map(k => {
        const [u, v] = k.split(',').map(Number);
        return { u, v };
      });
    }

    return result;
  }

  /**
   * Super MC: unified candidate pool across all scale levels, shuffled,
   * greedy selection with cross-level collision detection via finest grid.
   *
   * dLevel — same meaning as in fillGap.
   */
  function fillGapSuperMC(
    shape: Cell[],
    gapCells: Cell[],
    topColor: number,
    pathXor: number,
    colorOffset: number,
    dLevel: number,
  ): FractalGroup[] {
    if (gapCells.length === 0 || scaleDepth === 0) return [];

    const orientations = getUniqueOrientations(shape, lattice);

    // Pre-expand gap cells to main-space (dLevel-1 steps).
    const baseGapCells = expandCellsN(gapCells, dLevel - 1, lattice);

    interface Candidate {
      level: number;
      cells: Cell[];
      finestKeys: string[];
    }
    const pool: Candidate[] = [];

    for (let level = 1; level <= scaleDepth; level++) {
      // Expand baseGapCells 'level' more times → main-space × 2^level.
      const fineCells = expandCellsN(baseGapCells, level, lattice);
      const fineSet = new Set(fineCells.map(cellKey));
      const levelPlacements = generatePlacements(orientations, fineSet, lattice);

      for (const pl of levelPlacements) {
        // Project placement to the finest grid (main-space × 2^scaleDepth)
        // for cross-level collision detection.
        const projected = expandCellsN(pl, scaleDepth - level, lattice);
        pool.push({ level, cells: pl, finestKeys: projected.map(cellKey) });
      }
    }

    shuffleInPlace(pool);

    const claimed = new Set<string>();
    const result: FractalGroup[] = [];

    for (const candidate of pool) {
      if (candidate.finestKeys.some(k => claimed.has(k))) continue;
      for (const k of candidate.finestKeys) claimed.add(k);
      result.push({
        topColor,
        leafColor: (colorOffset + result.length) % D,
        pathXor: pathXor ^ (colorOffset + result.length),
        cells: candidate.cells,
        scaleShift: candidate.level,
      });
    }

    return result;
  }

  function expandGroup(
    group: Cell[],
    topColor: number,
    leafColor: number,
    pathXor: number,
    d: number,
  ): FractalGroup[] {
    if (d <= 0) return [{ topColor, leafColor, pathXor, cells: group }];

    if (partial) {
      const sub = tilePiecePartial(group, lattice, D, shuffle, fuzzyOverlap);
      if (sub.length === 0) {
        return [{ topColor, leafColor, pathXor, cells: group }];
      }

      let gapFillGroups: FractalGroup[] = [];

      if (sub.length < D) {
        const target = computeTarget(group, lattice);
        ghosts.push(target);

        if (scaleDepth > 0) {
          const coveredKeys = new Set(sub.flat().map(cellKey));
          const gapCells = target.filter(c => !coveredKeys.has(cellKey(c)));
          gapFillGroups = superMC
            ? fillGapSuperMC(group, gapCells, topColor, pathXor, sub.length, d)
            : fillGap(group, gapCells, topColor, pathXor, sub.length, d);
        }
      }

      return [
        ...sub.flatMap((subGroup, j) =>
          expandGroup(subGroup, topColor, j % D, pathXor ^ j, d - 1),
        ),
        ...gapFillGroups,
      ];
    } else {
      const sub = tilePiece(group, lattice, D);
      if (!sub) return [{ topColor, leafColor, pathXor, cells: group }];
      return sub.flatMap((subGroup, j) =>
        expandGroup(subGroup, topColor, j, pathXor ^ j, d - 1),
      );
    }
  }

  const groups = level1Placements.flatMap((group, i) =>
    expandGroup(group, i % D, i % D, i, depth - 1),
  );

  return { groups, ghosts };
}
