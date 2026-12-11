// Fractal (IFS) subdivision for rep-tiles.
//
// Given a parent polygon and its N found Placement objects, this module
// generates all N^depth polygons at any depth level by composing 2D affine
// transforms.  No packer or DOM required — pure math.
//
// Math summary
// -----------
// Each Placement defines an affine transform T(v):
//   1. Scale from parent centroid by childScale
//   2. Optionally reflect (x → −x)
//   3. Rotate by angleDeg
//   4. Translate so resulting centroid lands at (dx, dy)
//
// Encoded as: T(v) = M * (v − c) + d
//   where M is the 2×2 scale+reflect+rotate matrix, c = parent centroid, d = (dx,dy).
//
// Composition: (T_outer ∘ T_inner)(v) = M_outer*M_inner*(v−c) + M_outer*(d_inner−c) + d_outer
//
// Level k polygons: apply every sequence of k transforms to the parent vertices.

import type { Vertex } from './types';
import type { Placement } from './types';
import { centroid } from './polyMath';

// ---------------------------------------------------------------------------
// PlacementTransform — compact affine matrix
// ---------------------------------------------------------------------------

/** Compact 2×2 affine matrix + translation relative to a fixed parent centroid c.
 *  Applies as: result = M * (v − c) + (tx, ty)  */
export interface PlacementTransform {
  m00: number; m01: number;
  m10: number; m11: number;
  tx: number;  ty: number;
}

/** Convert a Placement into a PlacementTransform relative to parent centroid c. */
export function placementToTransform(
  p: Placement,
  c: Vertex,
  s: number,
): PlacementTransform {
  const rad = p.angleDeg * Math.PI / 180;
  const cos = Math.cos(rad);
  const sin = Math.sin(rad);
  const flip = p.reflected ? -1 : 1;
  return {
    m00: flip * cos * s,
    m01: -sin * s,
    m10: flip * sin * s,
    m11: cos * s,
    tx: p.dx,
    ty: p.dy,
  };
}

/** Compose T_outer ∘ T_inner (outer applied second), both relative to parent centroid c.
 *  Result: (T_outer ∘ T_inner)(v) = M_outer*M_inner*(v−c) + M_outer*(d_inner−c) + d_outer */
export function composeTransforms(
  outer: PlacementTransform,
  inner: PlacementTransform,
  c: Vertex,
): PlacementTransform {
  const dx = inner.tx - c.x;
  const dy = inner.ty - c.y;
  return {
    m00: outer.m00 * inner.m00 + outer.m01 * inner.m10,
    m01: outer.m00 * inner.m01 + outer.m01 * inner.m11,
    m10: outer.m10 * inner.m00 + outer.m11 * inner.m10,
    m11: outer.m10 * inner.m01 + outer.m11 * inner.m11,
    tx:  outer.m00 * dx + outer.m01 * dy + outer.tx,
    ty:  outer.m10 * dx + outer.m11 * dy + outer.ty,
  };
}

// ---------------------------------------------------------------------------
// buildFractalLevel
// ---------------------------------------------------------------------------

export const MAX_FRACTAL_POLYS = 10000;
export const MAX_FRACTAL_DEPTH = 5;

/** Apply a single PlacementTransform to a polygon. */
function applyT(t: PlacementTransform, poly: Vertex[], c: Vertex): Vertex[] {
  return poly.map(v => {
    const dx = v.x - c.x;
    const dy = v.y - c.y;
    return {
      x: t.m00 * dx + t.m01 * dy + t.tx,
      y: t.m10 * dx + t.m11 * dy + t.ty,
    };
  });
}

/**
 * Return all N^depth polygons at the given fractal depth.
 *
 * depth=0 → [parent]
 * depth=1 → N children  (same result as applyPlacement for each placement)
 * depth=2 → N² grandchildren
 * …
 *
 * Caps at MAX_FRACTAL_POLYS polygons or MAX_FRACTAL_DEPTH, whichever is first.
 */
export function buildFractalLevel(
  parent: Vertex[],
  placements: Placement[],
  childScale: number,
  depth: number,
): Vertex[][] {
  if (depth <= 0) return [parent];
  if (placements.length === 0) return [parent];

  const clampedDepth = Math.min(depth, MAX_FRACTAL_DEPTH);
  const c = centroid(parent);

  // Build the N base transforms (level 1)
  const baseT: PlacementTransform[] = placements.map(p =>
    placementToTransform(p, c, childScale),
  );

  // currentT holds the composed transforms for the current depth level.
  // At level d, each entry is a composition of d base transforms.
  let currentT: PlacementTransform[] = baseT;

  for (let d = 1; d < clampedDepth; d++) {
    if (currentT.length >= MAX_FRACTAL_POLYS) break;
    const next: PlacementTransform[] = [];
    for (const outer of baseT) {
      for (const inner of currentT) {
        if (next.length >= MAX_FRACTAL_POLYS) break;
        next.push(composeTransforms(outer, inner, c));
      }
      if (next.length >= MAX_FRACTAL_POLYS) break;
    }
    currentT = next;
  }

  return currentT.map(t => applyT(t, parent, c));
}

// ---------------------------------------------------------------------------
// computeFillTransform
// ---------------------------------------------------------------------------

/** Compute a uniform scale + translate that maps a bounding box of polygons
 *  to fill the canvas with `marginFrac` fraction of padding on each side. */
export function computeFillTransform(
  polys: Vertex[][],
  canvasW: number,
  canvasH: number,
  marginFrac = 0.05,
): { scale: number; tx: number; ty: number } {
  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
  for (const poly of polys) {
    for (const v of poly) {
      if (v.x < minX) minX = v.x;
      if (v.y < minY) minY = v.y;
      if (v.x > maxX) maxX = v.x;
      if (v.y > maxY) maxY = v.y;
    }
  }
  if (!isFinite(minX)) return { scale: 1, tx: 0, ty: 0 };

  const bboxW = maxX - minX || 1;
  const bboxH = maxY - minY || 1;
  const margin = 1 - 2 * marginFrac;
  const scale = Math.min(canvasW / bboxW, canvasH / bboxH) * margin;
  const cx_bbox = (minX + maxX) / 2;
  const cy_bbox = (minY + maxY) / 2;
  return {
    scale,
    tx: canvasW / 2 - cx_bbox * scale,
    ty: canvasH / 2 - cy_bbox * scale,
  };
}
