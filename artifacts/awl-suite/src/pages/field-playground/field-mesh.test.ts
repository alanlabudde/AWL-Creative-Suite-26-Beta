import assert from "node:assert/strict";
import { gridLinePositions, meshDisplacement } from "./field-mesh";
import { sampleGradient } from "./field-model";

const gradient = { x: 3, y: 4 };
assert.deepEqual(meshDisplacement(gradient, "square", 0), { x: -0, y: -0 });
const normal = meshDisplacement(gradient, "square", 100);
const defaultAmount = meshDisplacement(gradient, "square", 400);
const extreme = meshDisplacement(gradient, "square", 3000);
assert.ok(Math.abs(Math.hypot(normal.x, normal.y) - .06) < 1e-10);
assert.ok(Math.abs(Math.hypot(defaultAmount.x, defaultAmount.y) - .24) < 1e-10);
assert.ok(Math.abs(extreme.x - normal.x * 30) < 1e-10);
assert.ok(Math.abs(extreme.y - normal.y * 30) < 1e-10);
assert.deepEqual(meshDisplacement(gradient, "square", 4000), extreme, "values are clamped to the 3000% slider maximum");
const wide = meshDisplacement(gradient, "widescreen", 100);
assert.ok(Math.abs(wide.x * 16 / 9 - normal.x) < 1e-10);
assert.equal(wide.y, normal.y);
const sources = [
  { id: 1, x: .2, y: .4, strength: .7, radius: .24 },
  { id: 2, x: .8, y: .6, strength: -.7, radius: .24 },
];
const left = meshDisplacement(sampleGradient(0, .35, sources), "square", 3000);
const right = meshDisplacement(sampleGradient(1, .35, sources), "square", 3000);
assert.ok(Math.hypot(left.x - right.x, left.y - right.y) < 1e-9, "opposite edges use identical periodic displacement");
assert.notDeepEqual(meshDisplacement(sampleGradient(.5, .5, sources.slice(0, 1)), "square", 100),
  meshDisplacement(sampleGradient(.5, .5, sources), "square", 100), "both source types influence the mesh");
assert.deepEqual(gridLinePositions(100, 25, false), [0, .25, .5, .75, 1]);
assert.deepEqual(gridLinePositions(100, 25, true), [0, .25, .5, .75], "toroidal lines omit the duplicate seam");
assert.deepEqual(gridLinePositions(100, 30, false), [0, .3, .6, .9], "displaced lines preserve the shared pixel spacing");
console.log("Grid displacement range, shared spacing, aspect correction, all-source influence and seam continuity passed.");
