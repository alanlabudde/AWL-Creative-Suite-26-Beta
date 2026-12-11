import assert from "node:assert/strict";
import { resolveDrawingWidth, simplifyLivePath } from "./drawingControls";
import { resolveSimplificationTolerance, simplifyRdpIndices } from "../../lib/ltcc/drawing-simplification";

const source = [
  { x: 0, y: 0, sample: "start" },
  { x: 5, y: 1, sample: "near-line" },
  { x: 10, y: 0, sample: "end" },
];
const master = JSON.stringify(source);
const reduced = simplifyLivePath(source, 4);
assert.deepEqual(reduced.map(point => point.sample), ["start", "end"]);
assert.deepEqual(simplifyLivePath(source, 0), source);
assert.deepEqual(simplifyLivePath(source, 0.5).map(point => point.sample), ["start", "near-line", "end"]);
assert.equal(JSON.stringify(source), master, "live simplification must not mutate the recoverable raw samples");

const jitter = Array.from({ length: 101 }, (_, i) => ({ x: i * 3, y: i % 2 ? 3 : -3 }));
assert.ok(simplifyLivePath(jitter, 10).length < jitter.length / 3,
  "live Line drawing must reduce dense high-frequency pointer jitter");
const detailedCurve = Array.from({ length: 101 }, (_, i) => ({ x: i * 3, y: 60 * Math.sin(i * 0.22) }));
assert.ok(simplifyLivePath(detailedCurve, 10).length > 2,
  "the middle setting should preserve visible bends in a larger path");
assert.ok(simplifyLivePath(detailedCurve, 20).length >= 2,
  "the top live setting should simplify without inventing points");
const liveMasterJson = JSON.stringify(detailedCurve);
const liveHigh = simplifyLivePath(detailedCurve, 20);
assert.ok(liveHigh.length >= 2 && liveHigh.length < detailedCurve.length,
  "the strongest setting should reduce points without an arbitrary five-point cap");
let liveSweep = liveHigh;
for (const setting of [15, 8, 1, 0, 20, 0]) {
  liveSweep = simplifyLivePath(liveSweep, setting);
  const view = liveSweep;
  assert.ok(view.length <= detailedCurve.length, "a live view cannot add pointer samples");
  if (setting === 0) assert.deepEqual(view, detailedCurve,
    "the live slider's minimum must restore every sample from the retained pointer master");
}
assert.ok(liveHigh.length < detailedCurve.length, "the high setting must visibly reduce a curved path");
assert.equal(JSON.stringify(detailedCurve), liveMasterJson,
  "repeated live-slider sweeps must always leave the retained pointer master intact");
assert.deepEqual(
  simplifyLivePath(detailedCurve, 20).map(({ x, y }) => [x, y]),
  simplifyRdpIndices(detailedCurve, resolveSimplificationTolerance(20))
    .map(index => [detailedCurve[index].x, detailedCurve[index].y]),
  "the active pen and completed/Workbench/LTCC simplifier must select the same source points",
);

assert.equal(resolveDrawingWidth(8, false, 23), 8, "base width wins by default");
assert.equal(resolveDrawingWidth(8, true, 23), 23, "enabled speed width overrides base width");
assert.equal(resolveSimplificationTolerance(10), 12.6,
  "the middle slider position follows Substitute Teacher's quadratic tolerance curve");
console.log("Live simplify preserves recoverable samples; base and speed width precedence passed.");
