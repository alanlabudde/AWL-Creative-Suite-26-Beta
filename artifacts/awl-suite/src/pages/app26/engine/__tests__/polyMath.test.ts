// Geometry regression tests for polygonsOverlap.
// Run with: npx tsx client/src/pages/app26/engine/__tests__/polyMath.test.ts
//
// These tests lock in the Sutherland-Hodgman intersection-area behaviour for
// the exact cases that the old heuristic missed.

import { polygonsOverlap, polyArea } from '../polyMath';
import type { Vertex } from '../types';

let passed = 0;
let failed = 0;

function assert(label: string, condition: boolean) {
  if (condition) {
    console.log(`  PASS  ${label}`);
    passed++;
  } else {
    console.error(`  FAIL  ${label}`);
    failed++;
  }
}

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------
function rect(x: number, y: number, w: number, h: number): Vertex[] {
  return [{ x, y }, { x: x + w, y }, { x: x + w, y: y + h }, { x, y: y + h }];
}

function tri(ax: number, ay: number, bx: number, by: number, cx: number, cy: number): Vertex[] {
  return [{ x: ax, y: ay }, { x: bx, y: by }, { x: cx, y: cy }];
}

// L-shaped hexomino (concave, 6 vertices, CCW winding in screen coords where y↓)
// Units of 50px
function lShape(ox: number, oy: number, u: number): Vertex[] {
  return [
    { x: ox,       y: oy       },
    { x: ox + 2*u, y: oy       },
    { x: ox + 2*u, y: oy + u   },
    { x: ox + u,   y: oy + u   },
    { x: ox + u,   y: oy + 2*u },
    { x: ox,       y: oy + 2*u },
  ];
}

// ---------------------------------------------------------------------------
// Test group 1: Convex shapes (sanity)
// ---------------------------------------------------------------------------
console.log('\n=== Convex shapes ===');

{
  // Two identical squares — completely overlapping → should be true
  const a = rect(0, 0, 100, 100);
  const b = rect(0, 0, 100, 100);
  assert('identical squares overlap', polygonsOverlap(a, b));
}

{
  // Two squares that don't touch at all
  const a = rect(0, 0, 100, 100);
  const b = rect(200, 0, 100, 100);
  assert('non-touching squares do not overlap', !polygonsOverlap(a, b));
}

{
  // Two squares sharing exactly one edge — zero interior overlap
  const a = rect(0, 0, 100, 100);
  const b = rect(100, 0, 100, 100);
  assert('edge-adjacent squares do not overlap', !polygonsOverlap(a, b));
}

{
  // Two squares with partial overlap (50px wide strip)
  const a = rect(0, 0, 100, 100);
  const b = rect(50, 0, 100, 100);
  assert('half-overlapping squares overlap', polygonsOverlap(a, b));
}

{
  // Equilateral triangle rep-tile: 4 children sharing edges, zero interior overlap
  // Child 1: top triangle, Child 2: bottom-left, Child 3: bottom-right, Child 4: central (inverted)
  // Using simple integer coords for a 2×2 equilateral triangle
  const h = Math.sqrt(3);
  const c1 = tri(0, 2*h, 2, 2*h, 1, h);       // bottom-left
  const c2 = tri(2, 2*h, 4, 2*h, 3, h);       // bottom-right
  const c3 = tri(1, h,   3, h,   2, 0);       // top
  const c4 = tri(1, h,   3, h,   2, 2*h);     // central inverted

  assert('triangle rep-tile c1 vs c2 (edge-adjacent)', !polygonsOverlap(c1, c2));
  assert('triangle rep-tile c1 vs c3 (edge-adjacent)', !polygonsOverlap(c1, c3));
  assert('triangle rep-tile c1 vs c4 (edge-adjacent)', !polygonsOverlap(c1, c4));
  assert('triangle rep-tile c2 vs c3 (edge-adjacent)', !polygonsOverlap(c2, c3));
  assert('triangle rep-tile c2 vs c4 (edge-adjacent)', !polygonsOverlap(c2, c4));
  assert('triangle rep-tile c3 vs c4 (edge-adjacent)', !polygonsOverlap(c3, c4));
}

// ---------------------------------------------------------------------------
// Test group 2: Concave shapes — the cases the old heuristic missed
// ---------------------------------------------------------------------------
console.log('\n=== Concave shapes ===');

{
  // Two L-shapes placed edge-adjacent (share one edge) — zero interior overlap
  const a = lShape(0, 0, 50);
  const b = lShape(100, 0, 50); // placed to the right, not touching
  assert('non-touching L-shapes do not overlap', !polygonsOverlap(a, b));
}

{
  // Two identical L-shapes (fully coincident) — large interior overlap
  const a = lShape(0, 0, 50);
  const b = lShape(0, 0, 50);
  assert('identical L-shapes overlap', polygonsOverlap(a, b));
}

{
  // Two L-shapes with 25px horizontal overlap
  const a = lShape(0, 0, 50);
  const b = lShape(75, 0, 50); // overlaps by 25px in x
  assert('partially-overlapping L-shapes overlap', polygonsOverlap(a, b));
}

{
  // L-shape placed exactly adjacent along full right edge — zero interior overlap
  const a = lShape(0, 0, 50);
  // b's left edge aligns with a's right edge (x = 100)
  const b = lShape(100, 0, 50);
  assert('edge-adjacent L-shapes do not overlap', !polygonsOverlap(a, b));
}

{
  // Concave L-shapes placed so children share a collinear edge.
  // c1 spans x:[0,50], c2 placed at x=50 so they meet exactly along x=50 edge.
  // They touch along a 1D edge — zero interior overlap.
  const u = 25;
  const c1 = lShape(0,    0, u);   // spans x:[0,50],  y:[0,50]
  const c2 = lShape(2*u,  0, u);   // spans x:[50,100], y:[0,50] — left edge of c2 = right edge of c1
  assert('collinear-edge L-children (touching right/left) do not overlap', !polygonsOverlap(c1, c2));
}

{
  // Same but shifted by 1px — should now overlap
  const u = 25;
  const c1 = lShape(0, 0, u);
  const c2 = lShape(u - 1, 0, u);      // 1px overlap
  assert('1px-overlapping L-children overlap', polygonsOverlap(c1, c2));
}

// ---------------------------------------------------------------------------
// Test group 3: area consistency
// ---------------------------------------------------------------------------
console.log('\n=== Area consistency ===');

{
  // Intersection area of two overlapping squares = 50×100 = 5000
  const a = rect(0, 0, 100, 100);
  const b = rect(50, 0, 100, 100);
  // We can't call intersectionArea directly (it's private), but polygonsOverlap
  // uses it internally; just verify it returns true for known-overlap case.
  assert('50%-overlapping squares — polygonsOverlap true', polygonsOverlap(a, b));
}

{
  // A square entirely inside a larger square — should overlap
  const outer = rect(0, 0, 200, 200);
  const inner = rect(50, 50, 100, 100);
  assert('inner square inside outer square overlaps', polygonsOverlap(inner, outer));
  assert('outer square contains inner square overlaps', polygonsOverlap(outer, inner));
}

// ---------------------------------------------------------------------------
// Summary
// ---------------------------------------------------------------------------
console.log(`\n=== Results: ${passed} passed, ${failed} failed ===`);
if (failed > 0) process.exit(1);
