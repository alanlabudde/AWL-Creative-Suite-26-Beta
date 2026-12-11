import assert from "node:assert/strict";
import type { EnsoStroke } from "./ensoBrush";
import { regularLineRuns, regularLineWidths } from "./ensoLine";
import { createEnsoPaint, prepareEnsoStroke } from "./ensoStyle";

const stroke: EnsoStroke = {
  points: [{ x: 0, y: 0, t: 0, speed: 0, velocityWidth: 7 },
    { x: 50, y: 0, t: 0.5, speed: 1, velocityWidth: 47 },
    { x: 100, y: 0, t: 1, speed: 0, velocityWidth: 7 }],
  color: "#ff0000", width: 12, opacity: 0.5, dryBrush: 1,
  velocitySensitive: true, velocityResponse: 200, seed: 1, velocityWidth: false,
  velocityWidthMin: 7, velocityWidthMax: 47, velocityWidthReverse: false, renderMode: "line",
  bristleCount: 46, bristleSpread: 10, inkDepletion: true,
};
assert.deepEqual(regularLineWidths(stroke), [12, 12, 12], "plain lines have no native Enso fan or endpoint taper");
assert.deepEqual(regularLineWidths({ ...stroke, velocityWidth: true }), [7, 47, 7],
  "regular lines keep the shared per-point Speed → Width values");
const basic = regularLineRuns(stroke, createEnsoPaint(stroke), regularLineWidths(stroke));
assert.equal(basic.length, 1, "a plain translucent path is one ribbon, not overlapping per-sample marks");
assert.equal(basic[0].points.length, 3);
assert.equal(basic[0].color, "#ff0000");
const styled = prepareEnsoStroke({ ...stroke, paintStyle: {
  alternatingColors: true, alternatePixels: 10, dashEnabled: true, dashOnLength: 5, dashOffLength: 5,
}, colorTint: { color: "#0000ff", mix: 1 } });
const paint = createEnsoPaint(styled);
const runs = regularLineRuns(styled, paint, regularLineWidths(styled));
assert.equal(runs.length, 10, "exact 5px on/off dash windows split plain lines");
for (const run of runs) {
  assert.equal(run.color, "#0000ff", "depth tint is honored in plain-line rendering");
  assert.ok(run.points[run.points.length - 1].x - run.points[0].x <= 5.00001);
}
console.log("Regular recursive line width, tint, dash and continuous ribbon checks passed.");
