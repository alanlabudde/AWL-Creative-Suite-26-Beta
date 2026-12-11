/**
 * lattice.ts — Toroidal Voronoi lattice generation with golden-ratio angle bias.
 *
 * Architecture:
 *   LatticeStrategy (interface) ← VoronoiStrategy (only implementation)
 *   buildToroidalVoronoi()      ← uses 3×3 tiling trick + Sutherland–Hodgman clip
 *   buildRecursiveVoronoi()     ← recursively subdivides each cell level-by-level
 *
 * Seamlessness guarantee:
 *   Depth-1 tiling is seamless by the toroidal Voronoi construction.
 *   Depth ≥ 2 remains seamless because:
 *     (a) Recursion operates on UNCLIPPED polygons (raw Voronoi cells that may
 *         extend outside [0,w]×[0,h], preserving the full torus geometry).
 *     (b) After reaching leaf depth, each leaf polygon is replicated in all
 *         9 torus offsets {dx,dy ∈ {−1,0,1}²} and then clipped to [0,w]×[0,h].
 *     This means a leaf polygon that straddles x=0 supplies both the piece at the
 *     right side of the canvas (from the dx=−1 copy) and the piece at the left
 *     side (from the dx=0 copy).  Since both pieces come from the SAME polygon,
 *     the cut at x=0 is perfectly consistent — no seam.
 *
 * Adding a new lattice type (e.g. Ammann–Beenker) only requires implementing
 * LatticeStrategy.generateSeeds(); all recursive and rendering machinery reuses
 * the same pipeline unchanged.
 */

import { Delaunay } from 'd3-delaunay';

// ─── Public types ─────────────────────────────────────────────────────────────
export type Point    = [number, number];
export type VoroPoly = Point[];

/**
 * Snap angles are stored as a number[] of unique values in [0..180).
 * The snap engine automatically adds the 180° complement of each angle so
 * every line direction is covered symmetrically.
 *
 * Presets:
 *   Square     → [0, 90]
 *   Triangular → [0, 60, 120]
 *   None       → []
 */

export interface BuildResult {
  polys:         VoroPoly[];
  seeds:         Point[];        // level-1 generator seeds (for optional node display)
  polyDepths:    number[];       // 1-based recursion depth for each poly (parallel to polys)
  allDepthPolys: VoroPoly[][];   // [d] = polys at depth d+1 (0-indexed); length === depth
                                 // Clipped to domain in buildRecursiveVoronoi;
                                 // unclipped in buildRecursiveVoronoiUnclipped.
}

// ─── LatticeStrategy interface ────────────────────────────────────────────────
/**
 * Defines the contract for seed-point generation.
 *
 * Future strategy example:
 *   class AmmannBeenkerStrategy implements LatticeStrategy { … }
 * would generate seeds on an octagonally-symmetric aperiodic grid, then
 * pass them through the same buildToroidalVoronoi() / buildRecursiveVoronoi()
 * pipeline without any other code changes.
 */
export interface LatticeStrategy {
  /**
   * @param w,h           Domain dimensions.
   * @param n             Number of seeds to generate.
   * @param rng           Seeded PRNG — keeps results deterministic.
   * @param biasStrength  0 = pure random; 1 = fully snapped to active angle grids.
   * @param angles        Active bias angles in degrees. Each seed is nudged toward the
   *                      nearest grid point across all active grids. Empty → no bias.
   */
  generateSeeds(
    w: number, h: number, n: number,
    rng: () => number,
    biasStrength: number,
    angles?: number[],
  ): Point[];
}

// ─── Seeded PRNG (Mulberry32) ─────────────────────────────────────────────────
export function makePrng(seed: number): () => number {
  let s = seed >>> 0;
  return () => {
    s = (s + 0x6D2B79F5) >>> 0;
    let t = Math.imul(s ^ (s >>> 15), 1 | s);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

// ─── VoronoiStrategy ─────────────────────────────────────────────────────────
export class VoronoiStrategy implements LatticeStrategy {
  generateSeeds(
    w: number, h: number, n: number,
    rng: () => number,
    biasStrength: number,
    angles: number[] = [31.72],
  ): Point[] {
    // Step 1: uniform random placement.
    const seeds: Point[] = Array.from({ length: n }, () => [rng() * w, rng() * h]);

    if (biasStrength <= 0 || n === 0 || angles.length === 0) return seeds;

    // Step 2: multi-angle grid bias.
    // For each active angle, define a rotated grid whose spacing matches the
    // average Voronoi cell size. Each seed is nudged toward the nearest grid
    // point across ALL active grids (whichever is closest wins).
    const step = Math.sqrt((w * h) / Math.max(1, n)) * 0.85;
    const grids = angles.map(deg => {
      const rad = (deg * Math.PI) / 180;
      return { cosA: Math.cos(rad), sinA: Math.sin(rad) };
    });

    for (let i = 0; i < seeds.length; i++) {
      const [x, y] = seeds[i];
      let bestDist = Infinity;
      let bestTx = x, bestTy = y;

      for (const { cosA, sinA } of grids) {
        // Project onto rotated axes.
        const u = (x * cosA + y * sinA) / step;
        const v = (-x * sinA + y * cosA) / step;
        // Nearest grid point in rotated space.
        const uSnap = Math.round(u);
        const vSnap = Math.round(v);
        // Back-project to canvas space.
        const gx = (uSnap * cosA - vSnap * sinA) * step;
        const gy = (uSnap * sinA + vSnap * cosA) * step;
        // Wrap inside domain toroidally.
        const tx = ((gx % w) + w) % w;
        const ty = ((gy % h) + h) % h;
        const dx = tx - x, dy = ty - y;
        const dist = dx * dx + dy * dy;
        if (dist < bestDist) { bestDist = dist; bestTx = tx; bestTy = ty; }
      }

      seeds[i] = [
        x + (bestTx - x) * biasStrength,
        y + (bestTy - y) * biasStrength,
      ];
    }
    return seeds;
  }
}

// ─── Sutherland–Hodgman clipper ───────────────────────────────────────────────

function shInside(p: Point, a: Point, b: Point): boolean {
  return (b[0] - a[0]) * (p[1] - a[1]) - (b[1] - a[1]) * (p[0] - a[0]) >= 0;
}

function shIntersect(p1: Point, p2: Point, a: Point, b: Point): Point {
  const A1 = p2[1] - p1[1], B1 = p1[0] - p2[0];
  const C1 = A1 * p1[0] + B1 * p1[1];
  const A2 = b[1] - a[1],   B2 = a[0] - b[0];
  const C2 = A2 * a[0] + B2 * a[1];
  const det = A1 * B2 - A2 * B1;
  if (Math.abs(det) < 1e-12) return p1;
  return [(B2 * C1 - B1 * C2) / det, (A1 * C2 - A2 * C1) / det];
}

function clipEdge(poly: Point[], a: Point, b: Point): Point[] {
  if (poly.length === 0) return [];
  const out: Point[] = [];
  for (let i = 0; i < poly.length; i++) {
    const curr = poly[i];
    const next = poly[(i + 1) % poly.length];
    const cIn = shInside(curr, a, b);
    const nIn = shInside(next, a, b);
    if (cIn) out.push(curr);
    if (cIn !== nIn) out.push(shIntersect(curr, next, a, b));
  }
  return out;
}

/**
 * Clip polygon to axis-aligned rectangle [x0,y0]×[x1,y1].
 * Uses CCW-wound edges so "inside" is the left half-plane.
 */
export function clipPolyToRect(
  poly: Point[], x0: number, y0: number, x1: number, y1: number,
): Point[] {
  let p = clipEdge(poly, [x0, y0], [x1, y0]);
  p     = clipEdge(p,   [x1, y0], [x1, y1]);
  p     = clipEdge(p,   [x1, y1], [x0, y1]);
  p     = clipEdge(p,   [x0, y1], [x0, y0]);
  return p;
}

/** Clip `subject` polygon against each edge of the `clip` polygon. */
function clipPolyToPoly(subject: Point[], clip: Point[]): Point[] {
  let out = [...subject];
  const n = clip.length;
  for (let i = 0; i < n && out.length > 0; i++) {
    out = clipEdge(out, clip[i], clip[(i + 1) % n]);
  }
  return out;
}

// ─── Toroidal Voronoi (UNCLIPPED) ────────────────────────────────────────────
/**
 * Build a toroidal Voronoi diagram using the 3×3 tiling trick:
 *   1. Replicate seeds in a 3×3 grid (9n total points).
 *   2. Run Delaunay / Voronoi on all 9n points.
 *   3. Return only the n cells from the centre tile (indices 4n…5n-1).
 *
 * IMPORTANT: the returned polygons are NOT clipped to [0,w]×[0,h] — they are
 * raw Voronoi cells that may extend slightly outside the domain.  Keeping them
 * unclipped is essential for seamless recursive subdivision (see module doc).
 */
function buildToroidalVoronoiUnclipped(seeds: Point[], w: number, h: number): VoroPoly[] {
  const n = seeds.length;
  if (n < 1) return [];
  if (n === 1) return [[[0, 0], [w, 0], [w, h], [0, h]]];

  // Build 3×3 tiled coordinate array.
  // Iteration: dx ∈ {−1,0,1}, dy ∈ {−1,0,1} → 9 blocks of n each.
  // Block (dx=0, dy=0) is the 5th block → center offset = 4n.
  const tiled: Point[] = [];
  for (let dx = -1; dx <= 1; dx++) {
    for (let dy = -1; dy <= 1; dy++) {
      for (const [x, y] of seeds) {
        tiled.push([x + dx * w, y + dy * h]);
      }
    }
  }

  const delaunay = Delaunay.from(tiled);
  const voronoi  = delaunay.voronoi([-w * 1.5, -h * 1.5, w * 2.5, h * 2.5]);

  const centerOffset = 4 * n;
  const result: VoroPoly[] = [];

  for (let i = 0; i < n; i++) {
    const raw = voronoi.cellPolygon(centerOffset + i) as [number, number][] | null;
    if (!raw || raw.length < 4) { result.push([]); continue; }
    // d3-delaunay returns a closed polygon (first === last) — drop the last duplicate.
    result.push(raw.slice(0, -1).map(p => [p[0], p[1]] as Point));
  }
  return result;
}

// ─── Point-in-polygon (ray casting) ──────────────────────────────────────────
function pointInPoly(p: Point, poly: Point[]): boolean {
  let inside = false;
  const [px, py] = p;
  for (let i = 0, j = poly.length - 1; i < poly.length; j = i++) {
    const [xi, yi] = poly[i], [xj, yj] = poly[j];
    if ((yi > py) !== (yj > py) &&
        px < ((xj - xi) * (py - yi)) / (yj - yi) + xi) {
      inside = !inside;
    }
  }
  return inside;
}

// ─── Rejection sampling inside a polygon ─────────────────────────────────────
function sampleInPoly(poly: Point[], n: number, rng: () => number): Point[] {
  if (poly.length < 3) return [];
  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const [x, y] of poly) {
    if (x < x0) x0 = x; if (x > x1) x1 = x;
    if (y < y0) y0 = y; if (y > y1) y1 = y;
  }
  const bw = Math.max(x1 - x0, 1e-6);
  const bh = Math.max(y1 - y0, 1e-6);
  const result: Point[] = [];
  let tries = 0;
  while (result.length < n && tries < n * 60) {
    tries++;
    const p: Point = [x0 + rng() * bw, y0 + rng() * bh];
    if (pointInPoly(p, poly)) result.push(p);
  }
  // Fallback: centroid scatter if rejection sampling stalls.
  const cx = (x0 + x1) / 2, cy = (y0 + y1) / 2;
  while (result.length < n) {
    result.push([cx + (rng() - 0.5) * bw * 0.08, cy + (rng() - 0.5) * bh * 0.08]);
  }
  return result;
}

// ─── Local Voronoi inside a parent polygon ────────────────────────────────────
/**
 * Run a small Voronoi on `subSeeds` confined to `parentPoly`.
 * No toroidal wrapping — just a plain Delaunay with generous bounds,
 * clipped to the parent polygon via Sutherland–Hodgman.
 */
function buildLocalVoronoi(parentPoly: Point[], subSeeds: Point[]): VoroPoly[] {
  const m = subSeeds.length;
  if (m < 1) return [];
  if (m === 1) return [parentPoly];

  let x0 = Infinity, y0 = Infinity, x1 = -Infinity, y1 = -Infinity;
  for (const [x, y] of parentPoly) {
    if (x < x0) x0 = x; if (x > x1) x1 = x;
    if (y < y0) y0 = y; if (y > y1) y1 = y;
  }
  const bw = Math.max(x1 - x0, 1e-6);
  const bh = Math.max(y1 - y0, 1e-6);
  if (bw < 0.5 || bh < 0.5) return [parentPoly];

  const delaunay = Delaunay.from(subSeeds);
  const voronoi  = delaunay.voronoi([x0 - bw, y0 - bh, x1 + bw, y1 + bh]);

  const result: VoroPoly[] = [];
  for (let i = 0; i < m; i++) {
    const raw = voronoi.cellPolygon(i) as [number, number][] | null;
    if (!raw || raw.length < 4) { result.push([]); continue; }
    const poly: Point[] = raw.slice(0, -1).map(p => [p[0], p[1]] as Point);
    const clipped = clipPolyToPoly(poly, parentPoly);
    result.push(clipped);
  }
  return result;
}

// ─── Lattice snap — vertex post-processing ────────────────────────────────────
/**
 * For each vertex in `polys`, snap it toward the position that minimises the
 * sum of squared distances to the nearest-allowed-angle versions of all its
 * incident edges.  `rigidity` in [0,1] lerps between original and fully snapped.
 *
 * Square    → allowed angles 0°, 90°, 180°, 270°
 * Triangular → allowed angles 0°, 60°, 120°, 180°, 240°, 300°
 *
 * Vertices are identified by a rounded key (0.1 px precision) so that adjacent
 * polygons sharing an edge converge to the same snapped position — preserving
 * gap-free tiling after snapping.
 */

const _DEG = Math.PI / 180;

/**
 * Expand a user-facing angle list (values in [0..180)) to a full 360° candidate
 * set by adding the 180° complement of each angle, then append 360 as a sentinel
 * for wrap-around. Returns the array sorted ascending.
 */
function _expandAngles(angles: number[]): number[] {
  const full: number[] = [];
  for (const a of angles) {
    const n = ((a % 180) + 180) % 180;
    if (!full.includes(n))       full.push(n);
    if (!full.includes(n + 180)) full.push(n + 180);
  }
  full.sort((x, y) => x - y);
  // Sentinel: wrap-around duplicate of first element
  if (full.length > 0) full.push(full[0] + 360);
  return full;
}

function _nearestAllowedDeg(deg: number, angles: number[]): number {
  if (angles.length === 0) return deg;
  const norm = ((deg % 360) + 360) % 360;
  const candidates = _expandAngles(angles);
  let best = candidates[0], bestD = Math.abs(norm - candidates[0]);
  for (const c of candidates) {
    const d = Math.abs(norm - c);
    if (d < bestD) { bestD = d; best = c; }
  }
  return best % 360;
}

function _solve2x2(
  a00: number, a01: number,
  a10: number, a11: number,
  b0: number,  b1: number,
): [number, number] | null {
  const det = a00 * a11 - a01 * a10;
  if (Math.abs(det) < 1e-12) return null;
  return [(b0 * a11 - b1 * a01) / det, (a00 * b1 - a10 * b0) / det];
}

// Single relaxation pass — used by snapPolygons for both initial and convergence passes.
function _snapOnce(
  polys: VoroPoly[],
  angles: number[],
  rigidity: number,
): VoroPoly[] {
  const PREC = 10;
  const vKey = (x: number, y: number) =>
    `${Math.round(x * PREC)},${Math.round(y * PREC)}`;

  const keyToPos       = new Map<string, Point>();
  const keyToNeighbors = new Map<string, Point[]>();

  for (const poly of polys) {
    const n = poly.length;
    for (let i = 0; i < n; i++) {
      const [vx, vy] = poly[i];
      const k = vKey(vx, vy);
      if (!keyToPos.has(k)) {
        keyToPos.set(k, [vx, vy]);
        keyToNeighbors.set(k, []);
      }
      keyToNeighbors.get(k)!.push(poly[(i + n - 1) % n], poly[(i + 1) % n]);
    }
  }

  const keyToSnapped = new Map<string, Point>();
  keyToPos.forEach((pos, k) => {
    const [vx, vy] = pos;
    const neighbors = keyToNeighbors.get(k)!;
    let a00 = 0, a01 = 0, a11 = 0, b0 = 0, b1 = 0;
    for (const [qx, qy] of neighbors) {
      const dx = qx - vx, dy = qy - vy;
      if (Math.abs(dx) < 1e-9 && Math.abs(dy) < 1e-9) continue;
      const snappedDeg = _nearestAllowedDeg(Math.atan2(dy, dx) / _DEG, angles);
      const rad = snappedDeg * _DEG;
      const nx = -Math.sin(rad), ny = Math.cos(rad);
      const c  =  nx * qx + ny * qy;
      a00 += nx * nx; a01 += nx * ny; a11 += ny * ny;
      b0  += c  * nx; b1  += c  * ny;
    }
    const solved = _solve2x2(a00, a01, a01, a11, b0, b1);
    const [sx, sy] = solved ?? [vx, vy];
    keyToSnapped.set(k, [
      vx + (sx - vx) * rigidity,
      vy + (sy - vy) * rigidity,
    ]);
  });

  return polys.map(poly =>
    poly.map(([vx, vy]) => keyToSnapped.get(vKey(vx, vy)) ?? ([vx, vy] as Point)),
  );
}

/**
 * Snap polygon vertices toward a lattice constraint.
 *
 * @param passes  Total relaxation passes.  1 = single nudge (original
 *                behaviour, controlled by the per-level rigidity sliders).
 *                Values > 1 add convergence iterations at full rigidity on top
 *                of the initial partial nudge, progressively flattening
 *                remaining odd angles while topological conflicts stay glitchy.
 */
export function snapPolygons(
  polys: VoroPoly[],
  angles: number[],
  rigidity: number,
  passes = 1,
): VoroPoly[] {
  if (angles.length === 0 || passes <= 0 || polys.length === 0) return polys;
  let result = rigidity > 0 ? _snapOnce(polys, angles, rigidity) : polys;
  for (let p = 1; p < passes; p++) {
    result = _snapOnce(result, angles, 1.0);
  }
  return result;
}

/**
 * Snap every polygon edge to the nearest pair of allowed angles by inserting
 * a single bend vertex on each remaining diagonal edge.
 *
 * Algorithm: for each edge A→B that is not yet aligned to one of the allowed
 * angles, compute a canonical bend vertex C such that A→C lies along θ1
 * (nearest allowed angle to the actual edge direction) and C→B lies along θ2
 * (the next bracketing allowed angle).  C is derived by intersecting two rays:
 *   • ray from P (lex-smaller endpoint) at angle θ1
 *   • ray from Q (lex-larger  endpoint) at angle θ2 (going back toward C)
 * This is the general solution to t·d1 + s·d2 = Q − P via Cramer's rule,
 * where d1 = (cos θ1, sin θ1), d2 = (cos θ2, sin θ2).
 *
 * The canonical ordering of endpoints ensures BOTH polygons that share an
 * edge compute the SAME C, keeping the tiling perfectly gap-free.
 *
 * Works for any angle set (square [0,90], triangular [0,60,120], mixed, etc.).
 *
 * @param angles    Snap angles in [0..180) — same array as used by snapPolygons.
 * @param eps       Min edge-length to bother bending (px). Short edges skipped.
 * @param angleTol  Degrees — edge within this of an allowed angle is already aligned.
 */
export function orthogonalizePolygons(
  polys: VoroPoly[],
  angles: number[],
  eps = 0.5,
  angleTol = 0.5,
): VoroPoly[] {
  if (angles.length < 2) return polys;

  const PREC = 1_000;
  const vKey  = (p: Point) => `${Math.round(p[0] * PREC)},${Math.round(p[1] * PREC)}`;
  const eKey  = (a: Point, b: Point) => { const ka = vKey(a), kb = vKey(b); return ka < kb ? `${ka}|${kb}` : `${kb}|${ka}`; };
  const isPLex = (a: Point, b: Point) => vKey(a) < vKey(b); // lex-smaller = P

  // Full 360° sorted candidate list (with sentinel).
  const full = _expandAngles(angles);

  // True if edge (dx,dy) is already at an allowed angle.
  const isAligned = (dx: number, dy: number): boolean => {
    const len = Math.hypot(dx, dy);
    if (len < eps) return true;
    const theta = ((Math.atan2(dy, dx) / _DEG) + 360) % 360;
    for (const f of full) {
      if (Math.abs(theta - f) < angleTol || Math.abs(theta - f) > 360 - angleTol) return true;
    }
    return false;
  };

  // Compute canonical bend vertex C for the oriented edge P→Q.
  // Returns null if no valid (non-degenerate, forward) bend can be found.
  const computeBend = (P: Point, Q: Point): Point | null => {
    const dx = Q[0] - P[0], dy = Q[1] - P[1];
    const thetaPQ = ((Math.atan2(dy, dx) / _DEG) + 360) % 360;

    // Find the two consecutive full[] angles that bracket thetaPQ.
    let lo = full[full.length - 2], hi = full[0] + 360; // default: wrap case
    for (let i = 0; i < full.length - 1; i++) {
      if (full[i] <= thetaPQ + 1e-9 && full[i + 1] > thetaPQ - 1e-9) {
        lo = full[i]; hi = full[i + 1]; break;
      }
    }

    // Try both bracket orderings — pick the one with both t ≥ 0 and s ≥ 0.
    for (const [t1deg, t2deg] of [[lo, hi], [hi, lo + 360]] as [number, number][]) {
      const r1 = t1deg * _DEG, r2 = t2deg * _DEG;
      const c1x = Math.cos(r1), c1y = Math.sin(r1);
      const c2x = Math.cos(r2), c2y = Math.sin(r2);
      // det = sin(θ2 − θ1); nonzero means non-parallel directions.
      const det = c1x * c2y - c1y * c2x;
      if (Math.abs(det) < 1e-9) continue;
      const t = (dx * c2y - dy * c2x) / det;
      const s = (c1x * dy - c1y * dx) / det; // s·d2 = Q − C, so s ≥ 0 means C between P and Q
      if (t >= -1e-6 && s >= -1e-6) {
        return [P[0] + t * c1x, P[1] + t * c1y];
      }
    }
    return null;
  };

  // Pass 1: collect bend vertices for all non-aligned edges.
  const bendMap = new Map<string, Point>();
  for (const poly of polys) {
    const n = poly.length;
    for (let i = 0; i < n; i++) {
      const a = poly[i], b = poly[(i + 1) % n];
      const dx = b[0] - a[0], dy = b[1] - a[1];
      if (isAligned(dx, dy)) continue;
      const key = eKey(a, b);
      if (bendMap.has(key)) continue;
      const [P, Q] = isPLex(a, b) ? [a, b] : [b, a];
      const C = computeBend(P, Q);
      if (C) bendMap.set(key, C);
    }
  }

  if (bendMap.size === 0) return polys;

  // Pass 2: insert bend vertices.
  return polys.map(poly => {
    const n = poly.length;
    const out: Point[] = [];
    for (let i = 0; i < n; i++) {
      const a = poly[i], b = poly[(i + 1) % n];
      out.push(a);
      const dx = b[0] - a[0], dy = b[1] - a[1];
      if (!isAligned(dx, dy)) {
        const c = bendMap.get(eKey(a, b));
        if (c) out.push(c);
      }
    }
    return out;
  });
}

// ─── Recursive Voronoi builder (seamless at every depth) ─────────────────────
/**
 * Recursion scheme:
 *   depth 1 : flat toroidal Voronoi — n seeds → n unclipped cells.
 *   depth k : each unclipped cell from level k−1 is subdivided by a local
 *             Voronoi with `subSeeds` seeds sampled inside it.  Sub-cells
 *             are clipped to the parent polygon boundary but NOT to the
 *             domain boundary [0,w]×[0,h].
 *
 * After all recursion levels, every leaf polygon is replicated across all
 * 9 torus offsets (dx, dy ∈ {−1, 0, 1}²) and each copy is clipped to
 * [0,w]×[0,h].  This ensures seamless tiling:
 *   – A leaf polygon that straddles x=0 contributes the right-edge piece via
 *     the dx=−1 copy and the left-edge piece via the dx=0 copy.
 *   – Both pieces come from the SAME polygon, so the cut at x=0 is exact.
 *
 * Cell count grows as:  nSeeds × subSeeds^(depth−1)
 * (e.g. nSeeds=20, subSeeds=3, depth=4 → 540 leaf cells)
 */
export function buildRecursiveVoronoi(
  strategy:     LatticeStrategy,
  w: number,
  h: number,
  nSeeds:       number,
  depth:        number,
  subSeeds:     number,
  rng:          () => number,
  biasStrength: number,
  biasAngles:   number[],
  snapAngles:   number[]  = [],
  snapRigidity: number[]  = [],
  /** Optional: when provided, use these exact seed positions instead of generating them. */
  overrideSeeds?: Point[],
): BuildResult {
  // Level 1 — toroidal Voronoi; keep polygons UNCLIPPED.
  const seeds = (overrideSeeds && overrideSeeds.length >= 2)
    ? overrideSeeds
    : strategy.generateSeeds(w, h, nSeeds, rng, biasStrength, biasAngles);
  let polys  = buildToroidalVoronoiUnclipped(seeds, w, h).filter(p => p.length >= 3);
  // Apply level-1 snap before recursing so children inherit snapped boundaries.
  polys = snapPolygons(polys, snapAngles, snapRigidity[0] ?? 0);
  let depths = new Array<number>(polys.length).fill(1);

  // Helper: apply 9-copy torus clip to an array of unclipped polys.
  const clipLevel = (ps: VoroPoly[]): VoroPoly[] => {
    const out: VoroPoly[] = [];
    for (const p of ps) {
      for (let dx = -1; dx <= 1; dx++) {
        for (let dy = -1; dy <= 1; dy++) {
          const shifted: Point[] = (dx === 0 && dy === 0)
            ? p : p.map(([x, y]) => [x + dx * w, y + dy * h] as Point);
          const clipped = clipPolyToRect(shifted, 0, 0, w, h);
          if (clipped.length >= 3) out.push(clipped);
        }
      }
    }
    return out;
  };

  // allDepthPolys[d] = clipped polys at depth d+1 (0-indexed).
  const allDepthPolys: VoroPoly[][] = [];
  allDepthPolys.push(clipLevel(polys)); // depth 0 = level 1

  // Levels 2…depth — recursive subdivision on unclipped polygons.
  for (let d = 2; d <= depth; d++) {
    const next: VoroPoly[] = [];
    const nextDepths: number[] = [];
    for (let i = 0; i < polys.length; i++) {
      const parent = polys[i];
      if (parent.length < 3) { next.push(parent); nextDepths.push(depths[i]); continue; }
      const childSeeds = sampleInPoly(parent, subSeeds, rng);
      const children   = buildLocalVoronoi(parent, childSeeds);
      for (const child of children) {
        if (child.length >= 3) { next.push(child); nextDepths.push(d); }
      }
    }
    // Snap this level's polygons before clipping and before next recursion.
    const snapped = snapPolygons(next, snapAngles, snapRigidity[d - 1] ?? 0);
    allDepthPolys.push(clipLevel(snapped)); // depth d-1 = level d
    polys  = snapped;
    depths = nextDepths;
  }

  // Final step: replicate each leaf polygon across all 9 torus offsets and
  // clip to [0,w]×[0,h].  Polygons that don't intersect the domain are dropped.
  const finalPolys:  VoroPoly[] = [];
  const finalDepths: number[]   = [];
  for (let i = 0; i < polys.length; i++) {
    for (let dx = -1; dx <= 1; dx++) {
      for (let dy = -1; dy <= 1; dy++) {
        const shifted: Point[] = (dx === 0 && dy === 0)
          ? polys[i]
          : polys[i].map(([x, y]) => [x + dx * w, y + dy * h] as Point);
        const clipped = clipPolyToRect(shifted, 0, 0, w, h);
        if (clipped.length >= 3) { finalPolys.push(clipped); finalDepths.push(depths[i]); }
      }
    }
  }

  return { polys: finalPolys, seeds, polyDepths: finalDepths, allDepthPolys };
}

// ─── Recursive Voronoi builder — UNCLIPPED output ─────────────────────────────
/**
 * Identical pipeline to buildRecursiveVoronoi but skips the final 9-copy-clip
 * step.  Returns the raw unclipped leaf polygons in domain coordinates
 * [~−0.5w, ~1.5w] × [~−0.5h, ~1.5h].
 *
 * Use this when you want to draw the polygons yourself at 9 torus offsets and
 * let the canvas clip naturally — which avoids the straight boundary edges that
 * buildRecursiveVoronoi inserts during clipping (the cause of visible seams in
 * "toroid wrap" rendering mode).
 */
export function buildRecursiveVoronoiUnclipped(
  strategy:       LatticeStrategy,
  w: number,
  h: number,
  nSeeds:         number,
  depth:          number,
  subSeeds:       number,
  rng:            () => number,
  biasStrength:   number,
  biasAngles:     number[],
  snapAngles:   number[]  = [],
  snapRigidity: number[]  = [],
  overrideSeeds?: Point[],
): BuildResult {
  const seeds = (overrideSeeds && overrideSeeds.length >= 2)
    ? overrideSeeds
    : strategy.generateSeeds(w, h, nSeeds, rng, biasStrength, biasAngles);
  let polys  = buildToroidalVoronoiUnclipped(seeds, w, h).filter(p => p.length >= 3);
  // Apply level-1 snap before recursing so children inherit snapped boundaries.
  polys = snapPolygons(polys, snapAngles, snapRigidity[0] ?? 0);
  let depths = new Array<number>(polys.length).fill(1);

  // allDepthPolys[d] = unclipped polys at depth d+1 (0-indexed).
  const allDepthPolys: VoroPoly[][] = [];
  allDepthPolys.push([...polys]); // depth 0 = level 1

  for (let d = 2; d <= depth; d++) {
    const next: VoroPoly[] = [];
    const nextDepths: number[] = [];
    for (let i = 0; i < polys.length; i++) {
      const parent = polys[i];
      if (parent.length < 3) { next.push(parent); nextDepths.push(depths[i]); continue; }
      const childSeeds = sampleInPoly(parent, subSeeds, rng);
      const children   = buildLocalVoronoi(parent, childSeeds);
      for (const child of children) {
        if (child.length >= 3) { next.push(child); nextDepths.push(d); }
      }
    }
    // Snap this level's polygons before next recursion inherits them.
    const snapped = snapPolygons(next, snapAngles, snapRigidity[d - 1] ?? 0);
    allDepthPolys.push([...snapped]); // depth d-1 = level d
    polys  = snapped;
    depths = nextDepths;
  }

  return { polys, seeds, polyDepths: depths, allDepthPolys };
}
