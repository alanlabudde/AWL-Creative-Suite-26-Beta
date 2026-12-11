import assert from "node:assert/strict";
import { scaleRecursiveStrokeWidth } from "./recursiveEnsoBatchRender";
import type { EnsoStroke } from "./ensoBrush";

const stroke = {
  width: 10, velocityWidthMin: 7, velocityWidthMax: 47, bristleDiameter: 2,
  points: [{ x: 1, y: 2, velocityWidth: 7 }, { x: 4, y: 8, velocityWidth: 47 }],
} as EnsoStroke;
const saved = JSON.stringify(stroke);
assert.equal(scaleRecursiveStrokeWidth(stroke, 100), stroke);
const wide = scaleRecursiveStrokeWidth(stroke, 400);
assert.equal(wide.width, 40);
assert.equal(wide.velocityWidthMin, 28);
assert.equal(wide.velocityWidthMax, 188);
assert.equal(wide.bristleDiameter, 8);
assert.deepEqual(wide.points.map(p => p.velocityWidth), [28, 188]);
assert.deepEqual(wide.points.map(p => [p.x, p.y]), [[1, 2], [4, 8]]);
assert.equal(scaleRecursiveStrokeWidth(stroke, 50).width, 5);
assert.equal(scaleRecursiveStrokeWidth(stroke, 0).width, 0);
assert.equal(scaleRecursiveStrokeWidth(stroke, 900).width, 40);
assert.equal(scaleRecursiveStrokeWidth(stroke, NaN), stroke);
assert.equal(JSON.stringify(stroke), saved);
console.log("Recursive width gain: defaults, 0–400%, local speed widths, bristles and immutable source passed.");
