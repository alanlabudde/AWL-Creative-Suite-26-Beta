import assert from "node:assert/strict";
import { countVisibleOutlineOverlaps, findVisibleClearSize, type VisibleOutlineShape } from "./visible-outline-overlap";

const square = (id: number, x: number, y: number, radius: number, strokeWidth = 0): VisibleOutlineShape => {
  const polygon = [
    { x: x - radius, y: y - radius }, { x: x + radius, y: y - radius },
    { x: x + radius, y: y + radius }, { x: x - radius, y: y + radius },
  ];
  return {
    id, fillParts: [polygon], strokeWidth,
    outlineEdges: polygon.map((point, index) => ({ a: point, b: polygon[(index + 1) % polygon.length] })),
  };
};

assert.equal(countVisibleOutlineOverlaps([square(1, 10, 10, 5), square(2, 18, 10, 5)], 100, 100, false), 1,
  "positive-area fill overlap is detected");
assert.equal(countVisibleOutlineOverlaps([square(1, 10, 10, 5), square(2, 20, 10, 5)], 100, 100, false), 0,
  "edge contact without positive overlap is accepted");
assert.equal(countVisibleOutlineOverlaps([square(1, 10, 10, 5, 2), square(2, 20.8, 10, 5, 2)], 100, 100, false), 1,
  "overlapping rendered outline strokes are detected even when fills are separate");
assert.equal(countVisibleOutlineOverlaps([square(1, 3, 50, 5), square(2, 97, 50, 5)], 100, 100, true), 1,
  "overlaps across the toroidal seam are detected");
assert.equal(countVisibleOutlineOverlaps([square(1, 50, 50, 61)], 100, 100, true), 1,
  "an outline overlapping its own periodic image is detected");

const thresholdResult = await findVisibleClearSize({
  startingSize: 1,
  minimumSize: .1,
  countOverlapsAt: size => size > .65 ? 1 : 0,
});
assert.equal(thresholdResult.outcome, "clear");
assert.ok(thresholdResult.size > .64 && thresholdResult.size <= .65,
  "fit search stops just below the no-overlap threshold instead of shrinking to the minimum");

console.log("Visible outline checks catch fill overlap, stroke overlap, and toroidal seam copies.");
