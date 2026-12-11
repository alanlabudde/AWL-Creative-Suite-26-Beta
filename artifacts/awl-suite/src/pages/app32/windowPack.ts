// ============================================================================
// FULL-WINDOW FUZZY PACKING ENGINE — INTERLEAVED MULTI-SCALE
//
// Algorithm:
//   For each scale level k = 0 … scaleDepth:
//     Pass 1 (primary)  — place tiles at current scale with maxFuzzyOverlap
//     Pass 2 (force)    — re-visit unfilled positions with a much higher
//                         overlap tolerance to squeeze tiles into remaining gaps
//   Smaller scale levels use a finer grid (cellSize / 2^k) so they can fit
//   into the cracks left by the previous level.
//
// Correctness rules (from Gemini mathematical review):
// [1] No floating-point rounding mid-transform — all orientation transforms
//     use exact integer matrices from canonicals.ts.
// [2] Viewport bounds are derived from canvas geometry before packing begins.
// [3] Triangle lattice: u column stride MUST be even (du=2) to preserve ▲/▼
//     cell parity across the whole mesh.
// ============================================================================

import { Cell, LatticeType } from "./types";
import { transformCell, transformCellGaussian, transformCellTriangle } from "./canonicals";

export interface WindowPackInstance {
  cells: Cell[];
  colorIndex: number;
  scaleShift: number; // 0 = full size, 1 = half, 2 = quarter, …
}

const DRAW_BASE_SIZE = 58; // must match app-32.tsx

function cellKey(u: number, v: number): string {
  return `${u},${v}`;
}

/** Seeded LCG shuffle — same seed → same order every time. */
function seededShuffle<T>(arr: T[], seed: number): T[] {
  const out = [...arr];
  let s = (seed ^ 0xdeadbeef) >>> 0;
  for (let i = out.length - 1; i > 0; i--) {
    s = (Math.imul(s, 1664525) + 1013904223) >>> 0;
    const j = s % (i + 1);
    const tmp = out[i]; out[i] = out[j]; out[j] = tmp;
  }
  return out;
}

/**
 * All geometrically-distinct orientations of baseShape under the lattice's
 * full symmetry group (8 for Gaussian, 12 for Eisenstein / Triangle).
 * Each is stored normalised so min-u = min-v = 0; translated to position at pack time.
 */
function getOrientedShapes(baseShape: Cell[], lattice: LatticeType): Cell[][] {
  const maxOr = lattice === "gaussian" ? 8 : 12;
  const seen = new Set<string>();
  const result: Cell[][] = [];

  for (let o = 0; o < maxOr; o++) {
    let oriented: Cell[];
    if (lattice === "gaussian") {
      oriented = baseShape.map(c => transformCellGaussian(c, o));
    } else if (lattice === "eisenstein") {
      oriented = baseShape.map(c => transformCell(c, o));
    } else {
      oriented = baseShape.map(c => transformCellTriangle(c, o));
    }

    const minU = Math.min(...oriented.map(c => c.u));
    const minV = Math.min(...oriented.map(c => c.v));
    const normed = oriented.map(c => ({ u: c.u - minU, v: c.v - minV }));
    const fp = normed.map(c => `${c.u},${c.v}`).sort().join("|");
    if (!seen.has(fp)) {
      seen.add(fp);
      result.push(normed);
    }
  }
  return result;
}

/** Compute viewport bounds in lattice space for a given cell size cs (Footnote [2]). */
function computeBounds(
  lattice: LatticeType,
  halfW: number, halfH: number,
  cs: number,
  panX: number, panY: number,
  pad: number,
): { uMin: number; uMax: number; vMin: number; vMax: number } {
  if (lattice === "gaussian") {
    return {
      uMin: Math.floor((-halfW - panX) / cs) - pad,
      uMax: Math.ceil((halfW - panX) / cs) + pad,
      vMin: Math.floor((-halfH - panY) / cs) - pad,
      vMax: Math.ceil((halfH - panY) / cs) + pad,
    };
  }
  // Eisenstein & Triangle: row height ≈ cs * √3/2
  const rowH = cs * 0.8660254;
  const vMin = Math.floor((-halfH - panY) / rowH) - pad;
  const vMax = Math.ceil((halfH - panY) / rowH) + pad;
  const vSpan = Math.abs(vMax - vMin);
  // u axis has skew/coupling — add generous padding proportional to v-span
  let uMin = Math.floor((-halfW - panX) / cs) - Math.ceil(vSpan / 2) - pad;
  const uMax = Math.ceil((halfW - panX) / cs) + Math.ceil(vSpan / 2) + pad;
  // Snap triangle uMin to even column to preserve ▲/▼ parity (Footnote [3])
  if (lattice === "triangle" && ((uMin % 2) + 2) % 2 !== 0) uMin--;
  return { uMin, uMax, vMin, vMax };
}

/** Generate all candidate anchor positions in the given bounds. */
function generatePositions(
  lattice: LatticeType,
  bounds: { uMin: number; uMax: number; vMin: number; vMax: number },
): { u: number; v: number }[] {
  const { uMin, uMax, vMin, vMax } = bounds;
  const duStep = lattice === "triangle" ? 2 : 1; // Footnote [3]
  const positions: { u: number; v: number }[] = [];
  for (let v = vMin; v <= vMax; v++) {
    for (let u = uMin; u <= uMax; u += duStep) {
      positions.push({ u, v });
    }
  }
  return positions;
}

/** Try placing oriented (normalised) shape at pos; returns translated cells or null. */
function tryPlace(
  oriented: Cell[],
  pos: { u: number; v: number },
  occupancy: Map<string, number>,
  maxOverlap: number,
): Cell[] | null {
  const translated = oriented.map(c => ({ u: c.u + pos.u, v: c.v + pos.v }));
  let overlap = 0;
  for (const c of translated) {
    overlap += occupancy.get(cellKey(c.u, c.v)) ?? 0;
    if (overlap > maxOverlap) return null;
  }
  return translated;
}

function commitPlace(cells: Cell[], occupancy: Map<string, number>): void {
  for (const c of cells) {
    const k = cellKey(c.u, c.v);
    occupancy.set(k, (occupancy.get(k) ?? 0) + 1);
  }
}

/**
 * Pack the visible viewport with copies of baseShape using an interleaved
 * multi-scale strategy.
 *
 * @param maxFuzzyOverlap  0 = no overlap; higher = more bleed
 * @param seed             Shuffle seed — different values → different layouts
 * @param scaleDepth       Number of additional half-size passes (0 = single scale)
 * @param forcePass        If true, run a second high-overlap sweep at each scale
 *                         to squeeze tiles into remaining gaps
 */
export function packVisibleViewport(
  baseShape: Cell[],
  lattice: LatticeType,
  canvasW: number,
  canvasH: number,
  zoom: number,
  panX: number,
  panY: number,
  maxFuzzyOverlap: number,
  seed: number,
  scaleDepth = 0,
  forcePass = false,
): WindowPackInstance[] {
  if (baseShape.length === 0 || canvasW === 0 || canvasH === 0) return [];

  const halfW = canvasW / 2;
  const halfH = canvasH / 2;
  const pad = 5;

  const orientations = getOrientedShapes(baseShape, lattice);
  if (orientations.length === 0) return [];

  // Force overlap: at least 3× primary, or primary + half the shape size, min +3
  const forceOverlap = Math.max(
    maxFuzzyOverlap * 3,
    maxFuzzyOverlap + Math.max(3, Math.ceil(baseShape.length / 2)),
  );

  const instances: WindowPackInstance[] = [];
  let colorIdx = 0;

  for (let k = 0; k <= scaleDepth; k++) {
    const cs_k = (DRAW_BASE_SIZE * zoom) / Math.pow(2, k);
    const bounds = computeBounds(lattice, halfW, halfH, cs_k, panX, panY, pad);
    const positions = generatePositions(lattice, bounds);

    // Different shuffle per scale level so patterns don't repeat identically
    const shuffledPos = seededShuffle(positions, seed + k * 7919);
    const shuffledOrs = seededShuffle(orientations, (seed ^ 0xface1337) + k * 3571);

    const occupancy_k = new Map<string, number>();
    const placedAt = new Set<string>();

    // ── Pass 1: primary sweep ──────────────────────────────────────────────
    for (const pos of shuffledPos) {
      for (const oriented of shuffledOrs) {
        const cells = tryPlace(oriented, pos, occupancy_k, maxFuzzyOverlap);
        if (cells) {
          commitPlace(cells, occupancy_k);
          instances.push({ cells, colorIndex: colorIdx++, scaleShift: k });
          placedAt.add(`${pos.u},${pos.v}`);
          break;
        }
      }
    }

    // ── Pass 2: force sweep — revisit unfilled positions with higher tolerance
    if (forcePass) {
      for (const pos of shuffledPos) {
        if (placedAt.has(`${pos.u},${pos.v}`)) continue; // already placed
        for (const oriented of shuffledOrs) {
          const cells = tryPlace(oriented, pos, occupancy_k, forceOverlap);
          if (cells) {
            commitPlace(cells, occupancy_k);
            instances.push({ cells, colorIndex: colorIdx++, scaleShift: k });
            break;
          }
        }
      }
    }
  }

  return instances;
}

/**
 * Pack a constrained set of target lattice-cells with copies of baseShape.
 * Unlike packVisibleViewport (rectangular viewport), valid placements must
 * keep cells inside the targetCells set — up to maxFuzzyOverlap cells are
 * allowed to fall outside (or overlap already-placed copies).
 *
 * Returns WindowPackInstance[] — same format as packVisibleViewport so the
 * existing rendering path works unchanged.  Each call is one deterministic
 * attempt; call repeatedly with different seeds for Monte-Carlo improvement.
 */
export function packShapeTarget(
  baseShape: Cell[],
  targetCells: Cell[],
  lattice: LatticeType,
  maxFuzzyOverlap: number,
  seed: number,
  scaleDepth = 0,
  forcePass = false,
): WindowPackInstance[] {
  if (baseShape.length === 0 || targetCells.length === 0) return [];

  const targetSet = new Set(targetCells.map(c => cellKey(c.u, c.v)));
  const orientations = getOrientedShapes(baseShape, lattice);
  if (orientations.length === 0) return [];

  const forceOverlap = Math.max(
    maxFuzzyOverlap * 3,
    maxFuzzyOverlap + Math.max(3, Math.ceil(baseShape.length / 2)),
  );

  // Anchor positions = every target cell (not a viewport grid — exact coverage)
  const duStep = lattice === "triangle" ? 2 : 1;
  const positions: { u: number; v: number }[] = [];
  for (const c of targetCells) {
    if (lattice !== "triangle" || ((c.u % 2) + 2) % 2 === 0) {
      positions.push({ u: c.u, v: c.v });
    }
  }
  if (positions.length === 0) return [];

  const instances: WindowPackInstance[] = [];
  let colorIdx = 0;

  for (let k = 0; k <= scaleDepth; k++) {
    const shuffledPos = seededShuffle(positions, seed + k * 7919);
    const shuffledOrs = seededShuffle(orientations, (seed ^ 0xface1337) + k * 3571);

    const occupancy_k = new Map<string, number>();
    const placedAt = new Set<string>();

    function tryPlaceInTarget(
      oriented: Cell[],
      pos: { u: number; v: number },
      maxOvlp: number,
    ): Cell[] | null {
      const translated = oriented.map(c => ({ u: c.u + pos.u, v: c.v + pos.v }));
      let violations = 0;
      for (const c of translated) {
        const ck = cellKey(c.u, c.v);
        if (!targetSet.has(ck)) violations++;
        violations += occupancy_k.get(ck) ?? 0;
        if (violations > maxOvlp) return null;
      }
      return translated;
    }

    // Pass 1: primary sweep
    for (const pos of shuffledPos) {
      for (const oriented of shuffledOrs) {
        const cells = tryPlaceInTarget(oriented, pos, maxFuzzyOverlap);
        if (cells) {
          commitPlace(cells, occupancy_k);
          instances.push({ cells, colorIndex: colorIdx++, scaleShift: k });
          placedAt.add(cellKey(pos.u, pos.v));
          break;
        }
      }
    }

    // Pass 2: force sweep — revisit unfilled positions with higher tolerance
    if (forcePass) {
      for (const pos of shuffledPos) {
        if (placedAt.has(cellKey(pos.u, pos.v))) continue;
        for (const oriented of shuffledOrs) {
          const cells = tryPlaceInTarget(oriented, pos, forceOverlap);
          if (cells) {
            commitPlace(cells, occupancy_k);
            instances.push({ cells, colorIndex: colorIdx++, scaleShift: k });
            break;
          }
        }
      }
    }
  }

  return instances;
}
