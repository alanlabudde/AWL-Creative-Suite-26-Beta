// Numeric polygon geometry helpers — no DOM, safe in Web Workers.

import type { Vertex } from './types';

export function centroid(verts: Vertex[]): Vertex {
  let sx = 0, sy = 0;
  for (const v of verts) { sx += v.x; sy += v.y; }
  return { x: sx / verts.length, y: sy / verts.length };
}

export function polyArea(verts: Vertex[]): number {
  let a = 0;
  const n = verts.length;
  for (let i = 0; i < n; i++) {
    const j = (i + 1) % n;
    a += verts[i].x * verts[j].y - verts[j].x * verts[i].y;
  }
  return Math.abs(a) * 0.5;
}

function signedPolyArea(verts: Vertex[]): number {
  let a = 0;
  const n = verts.length;
  for (let i = 0; i < n; i++) {
    const j = (i + 1) % n;
    a += verts[i].x * verts[j].y - verts[j].x * verts[i].y;
  }
  return a * 0.5; // positive = CCW in standard math coords
}

/** Ray-casting point-in-polygon — strictly interior only. */
export function pointInPolygon(pt: Vertex, poly: Vertex[]): boolean {
  let inside = false;
  const n = poly.length;
  for (let i = 0, j = n - 1; i < n; j = i++) {
    const xi = poly[i].x, yi = poly[i].y;
    const xj = poly[j].x, yj = poly[j].y;
    if (((yi > pt.y) !== (yj > pt.y)) &&
        pt.x < (xj - xi) * (pt.y - yi) / (yj - yi) + xi) {
      inside = !inside;
    }
  }
  return inside;
}

/** Minimum distance from point p to segment a–b. */
export function distToSegment(p: Vertex, a: Vertex, b: Vertex): number {
  const dx = b.x - a.x, dy = b.y - a.y;
  const lenSq = dx * dx + dy * dy;
  if (lenSq < 1e-10) return Math.hypot(p.x - a.x, p.y - a.y);
  const t = Math.max(0, Math.min(1, ((p.x - a.x) * dx + (p.y - a.y) * dy) / lenSq));
  return Math.hypot(p.x - (a.x + t * dx), p.y - (a.y + t * dy));
}

/** True if pt is strictly inside OR within tol pixels of the boundary of poly. */
export function pointInOrOn(pt: Vertex, poly: Vertex[], tol: number): boolean {
  if (pointInPolygon(pt, poly)) return true;
  const n = poly.length;
  for (let i = 0; i < n; i++) {
    if (distToSegment(pt, poly[i], poly[(i + 1) % n]) <= tol) return true;
  }
  return false;
}

// ---------------------------------------------------------------------------
// Ear-clipping triangulation (correct for any simple polygon)
// ---------------------------------------------------------------------------
// This produces triangles that lie ENTIRELY inside the polygon —
// unlike fan triangulation, it never produces "overshoot" triangles for
// concave polygons.  Those overshoot triangles were the root cause of false-
// positive intersection areas when the subject sat in a concave notch.

type Triangle = [Vertex, Vertex, Vertex];

/** Cross product of vectors (b-a) and (c-a).  Positive = CCW turn. */
function cross2(a: Vertex, b: Vertex, c: Vertex): number {
  return (b.x - a.x) * (c.y - a.y) - (b.y - a.y) * (c.x - a.x);
}

/** True if point p is strictly inside triangle (a,b,c).
 *  Uses a small epsilon so that exactly-on-boundary points are excluded. */
function ptInTriStrict(a: Vertex, b: Vertex, c: Vertex, p: Vertex): boolean {
  const d1 = cross2(a, b, p);
  const d2 = cross2(b, c, p);
  const d3 = cross2(c, a, p);
  const hasNeg = d1 < -1e-9 || d2 < -1e-9 || d3 < -1e-9;
  const hasPos = d1 >  1e-9 || d2 >  1e-9 || d3 >  1e-9;
  return !(hasNeg && hasPos);
}

/** Ear-clip a simple polygon into triangles.
 *  Works correctly for both convex and concave polygons. */
function earClipTriangulate(poly: Vertex[]): Triangle[] {
  if (poly.length < 3) return [];
  // Work on indices into a mutable list; ensure CCW winding
  const verts = [...poly];
  if (signedPolyArea(verts) < 0) verts.reverse();

  const idx = verts.map((_, i) => i);
  const result: Triangle[] = [];

  let safety = idx.length * idx.length + 10; // guard against degenerate inputs
  while (idx.length > 3 && safety-- > 0) {
    let found = false;
    for (let i = 0; i < idx.length; i++) {
      const n = idx.length;
      const ia = idx[(i + n - 1) % n];
      const ib = idx[i];
      const ic = idx[(i + 1) % n];
      const a = verts[ia], b = verts[ib], c = verts[ic];

      // Must be a CCW (convex) ear
      if (cross2(a, b, c) <= 1e-9) continue;

      // No other polygon vertex must be strictly inside this ear triangle
      let blocked = false;
      for (let j = 0; j < n; j++) {
        const jj = idx[j];
        if (jj === ia || jj === ib || jj === ic) continue;
        if (ptInTriStrict(a, b, c, verts[jj])) { blocked = true; break; }
      }
      if (blocked) continue;

      result.push([a, b, c]);
      idx.splice(i, 1);
      found = true;
      break;
    }
    if (!found) break; // degenerate polygon
  }
  if (idx.length === 3) {
    result.push([verts[idx[0]], verts[idx[1]], verts[idx[2]]]);
  }
  return result;
}

// ---------------------------------------------------------------------------
// Sutherland-Hodgman clipping (subject can be any polygon; clip must be convex)
// ---------------------------------------------------------------------------

/** Clip poly against the left half-plane of directed edge edgeA→edgeB.
 *  "Left" = positive cross product (inside for a CCW-wound edge). */
function clipByHalfPlane(poly: Vertex[], edgeA: Vertex, edgeB: Vertex): Vertex[] {
  if (poly.length === 0) return [];
  const ex = edgeB.x - edgeA.x, ey = edgeB.y - edgeA.y;
  const out: Vertex[] = [];
  const n = poly.length;
  for (let i = 0; i < n; i++) {
    const curr = poly[i];
    const next = poly[(i + 1) % n];
    const cC = ex * (curr.y - edgeA.y) - ey * (curr.x - edgeA.x);
    const nC = ex * (next.y - edgeA.y) - ey * (next.x - edgeA.x);
    if (cC >= -1e-10) out.push(curr);
    if ((cC > 1e-10 && nC < -1e-10) || (cC < -1e-10 && nC > 1e-10)) {
      const t = cC / (cC - nC);
      out.push({ x: curr.x + t * (next.x - curr.x), y: curr.y + t * (next.y - curr.y) });
    }
  }
  return out;
}

/** Clip subject against a CCW triangle using Sutherland-Hodgman. */
function clipAgainstTriangle(subject: Vertex[], tri: Triangle): Vertex[] {
  let poly = subject;
  for (let j = 0; j < 3 && poly.length > 0; j++) {
    poly = clipByHalfPlane(poly, tri[j], tri[(j + 1) % 3]);
  }
  return poly;
}

// ---------------------------------------------------------------------------
// Exact intersection area for arbitrary simple polygons
// ---------------------------------------------------------------------------
// Algorithm:
//   1. Ear-clip both polygons A and B into triangles (each triangle lies
//      strictly inside its source polygon — no overshoot).
//   2. For every (triA, triB) pair, clip triA against triB (both are convex,
//      so SH is exact) and sum the resulting areas.
//
// Correctness: because every ear-clip triangle is entirely inside its source
// polygon, summing pairwise intersection areas gives the exact intersection
// area of A ∩ B with no sign cancellation required.
//
// This correctly handles concave polygons including the sphinx hexiamond,
// where the old fan-triangulation approach produced false positives when the
// subject sat inside the clip polygon's concave notch.

export function intersectionArea(a: Vertex[], b: Vertex[]): number {
  const trisA = earClipTriangulate(a);
  const trisB = earClipTriangulate(b);
  let total = 0;
  for (const ta of trisA) {
    for (const tb of trisB) {
      // Ensure tb is CCW before using as SH clip
      const tbCCW: Triangle = cross2(tb[0], tb[1], tb[2]) >= 0
        ? tb
        : [tb[0], tb[2], tb[1]];
      const clipped = clipAgainstTriangle([...ta], tbCCW);
      if (clipped.length >= 3) total += polyArea(clipped);
    }
  }
  return total;
}

/** True if polygons a and b share interior area (> OVERLAP_AREA_TOL px²).
 *
 *  Uses exact pairwise ear-clip intersection — works for any simple polygon
 *  including concave shapes like the sphinx hexiamond.  Edge-adjacent
 *  (touching but not overlapping) polygons return false. */
const OVERLAP_AREA_TOL = 0.001; // px² — only tolerates floating-point noise on shared edges
export function polygonsOverlap(a: Vertex[], b: Vertex[]): boolean {
  return intersectionArea(a, b) > OVERLAP_AREA_TOL;
}

/** True if segment (p1,p2) properly crosses (p3,p4) — endpoints don't count. */
function properCross(p1: Vertex, p2: Vertex, p3: Vertex, p4: Vertex): boolean {
  const d1x = p2.x - p1.x, d1y = p2.y - p1.y;
  const d2x = p4.x - p3.x, d2y = p4.y - p3.y;
  const cross = d1x * d2y - d1y * d2x;
  if (Math.abs(cross) < 1e-8) return false;
  const dx = p3.x - p1.x, dy = p3.y - p1.y;
  const t = (dx * d2y - dy * d2x) / cross;
  const u = (dx * d1y - dy * d1x) / cross;
  return t > 1e-6 && t < 1 - 1e-6 && u > 1e-6 && u < 1 - 1e-6;
}

/** True if every vertex of inner is inside or on the boundary of outer (within tol),
 *  and no edge of inner properly crosses an edge of outer. */
export function polyContainedIn(inner: Vertex[], outer: Vertex[], tol: number): boolean {
  for (const v of inner) {
    if (!pointInOrOn(v, outer, tol)) return false;
  }
  const ni = inner.length, no = outer.length;
  for (let i = 0; i < ni; i++) {
    const i1 = inner[i], i2 = inner[(i + 1) % ni];
    for (let j = 0; j < no; j++) {
      if (properCross(i1, i2, outer[j], outer[(j + 1) % no])) return false;
    }
  }
  return true;
}
