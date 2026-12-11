import assert from "node:assert/strict";
import { buildTriangleArcGuides } from "./triangle-arc-guides";

const triangle = buildTriangleArcGuides([
  { x: 0, y: 0 },
  { x: 200, y: 0 },
  { x: 0, y: 200 },
]);
assert.equal(triangle.length, 3, "one triangle provides one shared midpoint guide per edge");
for (const expected of [
  { x: 100, y: 0, edgeLength: 200 },
  { x: 0, y: 100, edgeLength: 200 },
  { x: 100, y: 100, edgeLength: Math.hypot(200, 200) },
]) {
  assert.ok(triangle.some(guide => Math.hypot(guide.x - expected.x, guide.y - expected.y) < 1e-7
    && Math.abs(guide.edgeLength - expected.edgeLength) < 1e-7), "triangle midpoint retains its edge scale");
}

const collinear = buildTriangleArcGuides([
  { x: 0, y: 0 },
  { x: 100, y: 0 },
  { x: 250, y: 0 },
]);
assert.ok(collinear.length >= 2, "collinear point sets still receive pair-midpoint guides");
assert.ok(collinear.every(guide => Number.isFinite(guide.edgeLength) && guide.edgeLength > 0));

const toroidal = buildTriangleArcGuides(triangle.map(guide => ({ x: guide.x / 200, y: guide.y / 200 })), true, 1, 1);
assert.ok(toroidal.length >= triangle.length, "periodic copies still provide triangle midpoint guides");
console.log("Triangle midpoint arc-guide tests passed", { guides: triangle.length, toroidalGuides: toroidal.length });
