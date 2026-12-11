import assert from "node:assert/strict";
import { contourLevels, effectiveContourCount, traceFlowLines } from "./field-lines";
import { samplePotential, type FieldSource } from "./field-model";

const steps = 76;
const sample = (sources: FieldSource[], sensitivity = 0) => {
  const values = new Float32Array((steps + 1) ** 2);
  const sourceCount = sources.filter(source => Math.abs(source.strength) > 1e-6).length;
  for (let y = 0; y <= steps; y++) for (let x = 0; x <= steps; x++) {
    values[y * (steps + 1) + x] = samplePotential(x / steps, y / steps, sources, "toroidal", "square", sensitivity, sourceCount);
  }
  return values;
};
const attractor: FieldSource = { id: 1, x: .5, y: .5, strength: .65, radius: .24 };
const repeller = { ...attractor, strength: -.65 };
for (const source of [attractor, repeller]) {
  const values = sample([source]);
  const levels = contourLevels(values, 20);
  assert.equal(levels.length, 20);
  assert.ok(levels.every(value => source.strength > 0 ? value < 0 : value > 0),
    "all requested contours are inside the measured single-source range");
  const paths = traceFlowLines(values, steps, [source], "toroidal", "square", 16, .2);
  assert.equal(paths.length, 16);
  assert.ok(paths.every(path => path.length <= 101), "integration has a strict work budget");
  let checked = 0;
  for (const path of paths) for (let i = 1; i < path.length; i++) {
    const a = path[i - 1], b = path[i];
    assert.ok(Math.hypot(b.x - a.x, b.y - a.y) < .005, "seam crossings never create long chords");
    const before = samplePotential(a.x, a.y, [source]);
    const after = samplePotential(b.x, b.y, [source]);
    assert.ok(after <= before + .00002, "ordered flow points follow decreasing potential");
    checked++;
  }
  assert.ok(checked > 100);
}
const mixedField = sample([{ ...attractor, x: .25 }, { ...repeller, id: 2, x: .75 }]);
const uniformLevels = contourLevels(mixedField, 24);
const sensitiveLevels = contourLevels(mixedField, 24, 100);
assert.notDeepEqual(sensitiveLevels, uniformLevels, "sensitivity redistributes contours using the measured field");
assert.ok(sensitiveLevels.every((value, index) => index === 0 || value > sensitiveLevels[index - 1]),
  "sensitive levels remain ordered without duplicate contours");
assert.equal(effectiveContourCount(8, 0, 1), 8, "zero sensitivity preserves the manual base ring count");
assert.equal(effectiveContourCount(8, 100, 1), 20, "one source gains dense contours at medium sensitivity");
assert.equal(effectiveContourCount(8, 100, 8), 16, "more sources get a smaller per-source boost");
assert.equal(effectiveContourCount(8, 200, 1), 32, "high sensitivity gradually raises sparse-field contour count");
const singleSourceHighDetail = sample([attractor], 200);
const singleSourceHighLevels = contourLevels(singleSourceHighDetail, effectiveContourCount(8, 200, 1), 100);
assert.ok(singleSourceHighLevels.length > 8,
  "a single source produces more visible potential levels as sensitivity rises");
assert.notDeepEqual(singleSourceHighDetail, sample([attractor], 0),
  "the extra contour levels come from a changed field, not a drawing-only toggle");
assert.deepEqual(contourLevels(new Float32Array(20), 20), []);
assert.deepEqual(traceFlowLines(sample([]), steps, [], "toroidal", "square", 16, .5), []);
const mixed = [{ ...attractor, x: .25 }, { ...repeller, id: 2, x: .75 }];
const first = traceFlowLines(sample(mixed), steps, mixed, "toroidal", "square", 16, .4);
const changed = [...mixed, { ...repeller, id: 3, x: .4, y: .7 }];
assert.notDeepEqual(first, traceFlowLines(sample(changed), steps, changed, "toroidal", "square", 16, .4));
console.log("Source-aware contours, both force signs, flow direction, work limits, seam continuity, and source updates passed.");
