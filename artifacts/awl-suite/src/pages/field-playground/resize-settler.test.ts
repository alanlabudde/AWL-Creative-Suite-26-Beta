import assert from "node:assert/strict";
import { settleSizeToFit } from "./resize-settler";

for (const threshold of [2.1, 4.75, 9]) {
  let size = 12;
  const sizes: number[] = [];
  const result = await settleSizeToFit({
    startingSize: 12, requestedSize: 12, minimumSize: .1,
    countOverlaps: () => size > threshold ? 3 : 0,
    setSize: next => { size = next; sizes.push(next); },
    settle: async () => {},
  });
  assert.equal(result.outcome, "stalled", "a locally clear but smaller fit is reported as not reaching the requested size");
  assert.equal(result.overlapPairs, 0, "last retained size is overlap-free");
  assert.ok(result.size <= threshold && Math.abs(result.size - threshold) < .05);
  assert.ok(sizes.some(value => value < 12), "the method visibly shrinks first");
  assert.ok(sizes.some((value, index) => index > 0 && value > sizes[index - 1]), "after clearing, it attempts gradual regrowth");
}

let cancelled = false;
let scale = 8;
const interrupted = await settleSizeToFit({
  startingSize: 8, requestedSize: 8,
  countOverlaps: () => 1,
  setSize: next => { scale = next; },
  settle: async () => { cancelled = true; },
  cancelled: () => cancelled,
});
assert.equal(interrupted.outcome, "cancelled");
assert.ok(scale < 8 && scale > .1, "cancel keeps current work; it does not reset or delete objects");

const impossible = await settleSizeToFit({
  startingSize: 1, requestedSize: 1, minimumSize: .1, maximumChecks: 4,
  countOverlaps: () => 2, setSize: () => {}, settle: async () => {},
});
assert.equal(impossible.outcome, "stalled");
assert.equal(impossible.overlapPairs, 2);
console.log("Shrink/settle/regrow preserves the last clear size, bounds work, and supports interruption.");
