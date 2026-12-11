import assert from "node:assert/strict";
import type { EnsoStroke } from "./ensoBrush";
import { getEnsoSpreadMultiplier } from "./ensoBrush";
import { getCapturedMotifAnchors, getPolylineSegments, getToroidalLineSegments, mapMotifToSegment, substituteEnsoLevel, substituteEnsoSequenceLevel } from "./recursiveEnsoGeometry";
import { parseRecursiveEnsoSequence, type RecursiveEnsoSlots } from "./recursiveEnsoLibrary";

const stroke = (points: Array<{ x: number; y: number }>): EnsoStroke => ({
  points: points.map((point, index) => ({
    ...point, speed: 0.5, t: points.length > 1 ? index / (points.length - 1) : 0,
    pointerSpeed: 0.6, velocityWidth: 4, visible: true,
  })),
  color: "#ffffff", width: 8, opacity: 1, dryBrush: 0.5,
  velocitySensitive: true, velocityResponse: 100, seed: 7,
  velocityWidth: true, velocityWidthMin: 2, velocityWidthMax: 8,
  velocityWidthReverse: false, bristleDiameter: 1, bristleSpread: 1.5,
});

const motif = [
  stroke([{ x: 0, y: 0 }, { x: 10, y: 0 }]),
  stroke([{ x: 5, y: 2 }, { x: 5, y: 4 }]),
];
const mapped = mapMotifToSegment(motif, { x: 0, y: 0 }, { x: 10, y: 0 }, { x: 20, y: 30 }, { x: 20, y: 50 });
assert.deepEqual(mapped[0].points.map(({ x, y }) => ({ x, y })), [{ x: 20, y: 30 }, { x: 20, y: 50 }]);
assert.deepEqual(mapped[1].points.map(({ x, y }) => ({ x, y })), [{ x: 16, y: 40 }, { x: 12, y: 40 }],
  "every stroke maps as one group, retaining disconnected relative placement");
assert.equal(mapped[0].width, 8);
assert.equal(mapped[0].bristleDiameter, 1);
assert.equal(mapped[0].bristleSpread, 1.5);
assert.equal(getEnsoSpreadMultiplier(mapped[0]), 1.5,
  "the renderer retains the dimensionless spread multiplier");
assert.equal(mapped[0].points[0].velocityWidth, 4);
assert.equal(mapped[0].points[1].y, 50, "upscaling still maps motif anchors exactly to the target segment");
assert.equal(mapped[1].points[0].y, 40, "upscaling preserves group placement while capping brush geometry");

const seamMotif = [
  stroke([{ x: 98, y: 98 }, { x: 102, y: 102 }]),
  stroke([{ x: 2, y: 1 }, { x: 3, y: 2 }]),
];
const seamMapped = substituteEnsoLevel(
  seamMotif,
  { a: { x: 98, y: 98 }, b: { x: 102, y: 102 } },
  [[{ x: 10, y: 20 }, { x: 14, y: 24 }]],
  undefined,
  100,
);
assert.deepEqual(
  seamMapped[0].points.map(({ x, y }) => ({ x, y })),
  [{ x: 10, y: 20 }, { x: 14, y: 24 }],
  "an explicit continuous A/B reference maps captured seam geometry correctly",
);
assert.deepEqual(
  seamMapped[1].points.map(({ x, y }) => ({ x, y })),
  [{ x: 14, y: 23 }, { x: 15, y: 24 }],
  "each disconnected stroke is shifted as a whole while retaining its continuous path",
);
assert.deepEqual(
  seamMotif[1].points.map(({ x, y }) => ({ x, y })),
  [{ x: 2, y: 1 }, { x: 3, y: 2 }],
  "seam alignment does not mutate the captured motif",
);

const scaledDown = mapMotifToSegment(motif, { x: 0, y: 0 }, { x: 10, y: 0 },
  { x: 0, y: 0 }, { x: 0, y: 5 });
assert.equal(scaledDown[0].width, 4);
assert.equal(scaledDown[0].bristleDiameter, 0.5);
assert.equal(scaledDown[0].bristleSpread, 0.75);

const selfSource = [stroke([{ x: 0, y: 0 }, { x: 10, y: 0 }, { x: 10, y: 10 }])];
const level1 = substituteEnsoLevel(selfSource, { a: { x: 0, y: 0 }, b: { x: 10, y: 0 } },
  selfSource.map(item => item.points));
assert.equal(level1.length, 2, "self generation substitutes onto each simplified source segment");
const level2 = substituteEnsoLevel(selfSource, { a: { x: 0, y: 0 }, b: { x: 10, y: 0 } },
  level1.map(item => item.points));
assert.equal(level2.length, 4, "level 2 reuses the base motif for both segments of each level-1 host path");
assert.deepEqual(level2[0].points.map(({ x, y }) => ({ x, y })), [{ x: 0, y: 0 }, { x: 10, y: 0 }, { x: 10, y: 10 }],
  "level-2 host mapping still uses the original motif A/B baseline");
const guide = substituteEnsoLevel(motif, { a: { x: 0, y: 0 }, b: { x: 10, y: 0 } },
  [[{ x: 0, y: 0 }, { x: 0, y: 8 }, { x: 8, y: 8 }]]);
assert.equal(guide.length, 4, "two guide segments each receive the full multi-stroke motif");
assert.throws(() => mapMotifToSegment(motif, { x: 1, y: 1 }, { x: 1, y: 1 }, { x: 0, y: 0 }, { x: 1, y: 0 }), /distinct motif anchors/);
assert.throws(() => substituteEnsoLevel(motif, { a: { x: 0, y: 0 }, b: { x: 10, y: 0 } },
  [[{ x: 0, y: 0 }, { x: 0, y: 8 }]], { paths: 1, points: 100 }), /safety budget/);

const secondSlot = {
  strokes: [{ ...stroke([{ x: 100, y: 100 }, { x: 100, y: 110 }]), color: "#ff0000" }],
  anchors: { a: { x: 100, y: 100 }, b: { x: 100, y: 110 } },
};
const sequenceSlots: RecursiveEnsoSlots = [null, ...Array.from({ length: 9 }, () => null)];
sequenceSlots[0] = {
  strokes: [stroke([{ x: 0, y: 0 }, { x: 10, y: 0 }])],
  anchors: { a: { x: 0, y: 0 }, b: { x: 10, y: 0 } },
};
sequenceSlots[1] = secondSlot;
assert.deepEqual(parseRecursiveEnsoSequence("1, 2 1", sequenceSlots), [1, 2, 1],
  "comma/space sequence accepts occupied slot IDs");
assert.throws(() => parseRecursiveEnsoSequence("11", sequenceSlots), /Invalid slot ID/);
assert.throws(() => parseRecursiveEnsoSequence("3", sequenceSlots), /Slot 3 is empty/);

const cycled = substituteEnsoSequenceLevel(sequenceSlots, [1, 2],
  [[{ x: 0, y: 0 }, { x: 10, y: 0 }, { x: 10, y: 10 }, { x: 20, y: 10 }]]);
assert.equal(cycled.length, 3, "one selected motif stroke is generated for each host segment");
assert.deepEqual(cycled.map(item => item.points[0].y), [0, 0, 10]);
assert.deepEqual(cycled[1].points.map(({ x, y }) => ({ x, y })), [{ x: 10, y: 0 }, { x: 10, y: 10 }],
  "the next segment uses slot 2's own A/B anchors and orientation");
assert.equal(cycled[1].color, "#ff0000", "substitution retains the chosen slot's captured brush color");
assert.deepEqual(cycled[2].points.map(({ x, y }) => ({ x, y })), [{ x: 10, y: 10 }, { x: 20, y: 10 }],
  "the sequence repeats cyclically for later segments");
assert.throws(() => substituteEnsoSequenceLevel(sequenceSlots, [3], [[{ x: 0, y: 0 }, { x: 5, y: 0 }]]), /slot 3 is empty/i);
const nextSequenceLevel = substituteEnsoSequenceLevel(sequenceSlots, [1, 2], cycled.map(item => item.points));
assert.equal(nextSequenceLevel.length, 3,
  "later generations substitute onto prior-generation paths and restart the same cyclic slot order");

const torusCycled = substituteEnsoSequenceLevel(sequenceSlots, [1],
  [[{ x: 98, y: 10 }, { x: 2, y: 10 }]], undefined, 100);
assert.equal(torusCycled.length, 1, "a target crossing a torus seam remains a short segment");
assert.deepEqual(torusCycled[0].points.map(({ x, y }) => ({ x, y })), [{ x: 98, y: 10 }, { x: 102, y: 10 }],
  "torus target unwrapping maps the seam segment continuously");
assert.deepEqual(getToroidalLineSegments({ x: 98, y: 10 }, { x: 2, y: 10 }, 100),
  [[{ x: 98, y: 10 }, { x: 100, y: 10 }], [{ x: 0, y: 10 }, { x: 2, y: 10 }]],
  "anchor overlay splits cleanly across the torus seam");

assert.equal(mapped[0].bristleDiameter, 1, "diameter state is preserved independently from spacing");
assert.equal(mapped[0].bristleSpread, 1.5, "spacing remains its separate captured value");

// The previous fixed 3px simplifier collapsed small descendants into a line.
const smallTriangle = stroke([{ x: 0, y: 0 }, { x: 0.05, y: 0.08 }, { x: 0.1, y: 0 }]);
const triangleSlots: RecursiveEnsoSlots = Array.from({ length: 10 }, () => null);
triangleSlots[0] = { strokes: [smallTriangle], anchors: { a: { x: 0, y: 0 }, b: { x: 0.1, y: 0 } } };
let children = [smallTriangle];
for (let depth = 1; depth <= 3; depth++) {
  children = substituteEnsoSequenceLevel(triangleSlots, [1], children.map(item => item.points));
  assert.equal(children.length, 2 ** depth, `recursion ${depth} preserves both sides of each tiny triangle`);
  for (const child of children) {
    const [a, b, c] = child.points;
    assert.ok(Math.abs((b.x-a.x)*(c.y-a.y)-(b.y-a.y)*(c.x-a.x)) > 1e-8,
      "child geometry remains triangular instead of flattening into its A/B baseline");
  }
}
assert.deepEqual(triangleSlots[0].strokes, [smallTriangle], "three generations never rewrite the source motif");

assert.deepEqual(getCapturedMotifAnchors([seamMotif[0]], 100),
  { a: { x: 98, y: 98 }, b: { x: 102, y: 102 } },
  "automatic anchors retain the captured endpoint rather than wrapping B away from its drawing");
assert.deepEqual(getCapturedMotifAnchors(seamMotif, 100),
  { a: { x: 98, y: 98 }, b: { x: 103, y: 102 } },
  "multi-stroke default anchors use the same continuous capture frame as source geometry");

const triangle = [stroke([{ x: 100, y: 100 }, { x: 150, y: 50 }, { x: 200, y: 100 }])];
const xy = (items: EnsoStroke[]) => items[0].points.map(({ x, y }) => ({ x, y }));
const wideBaseline = { a: { x: 50, y: 100 }, b: { x: 550, y: 100 } };
const smallCopy = mapMotifToSegment(triangle, wideBaseline.a, wideBaseline.b,
  { x: 0, y: 0 }, { x: 60, y: 0 }, 600);
assert.deepEqual(xy(smallCopy), [{ x: 6, y: 0 }, { x: 12, y: -6 }, { x: 18, y: 0 }],
  "a 500-unit A/B reference stays 500 units, not the 100-unit shortest torus path");
assert.deepEqual(xy(mapMotifToSegment(triangle, wideBaseline.a, wideBaseline.b,
  wideBaseline.a, wideBaseline.b, 600)), xy(triangle),
  "mapping A/B onto itself is identity even when A/B exceeds half the tile");

let previousWidth = Infinity;
for (const length of [299, 300, 301, 500, 600, 700]) {
  const a = { x: 50, y: 100 }, b = { x: 50 + length, y: 100 };
  const copy = mapMotifToSegment(triangle, a, b, { x: 0, y: 0 }, { x: 60, y: 0 }, 600);
  const width = copy[0].points[2].x - copy[0].points[0].x;
  assert.ok(width > 0 && width < previousWidth,
    "extending A/B always shrinks the motif without flipping at half/full tile distances");
  previousWidth = width;
}
for (const [a, b] of [
  [{ x: 500, y: 100 }, { x: -200, y: 100 }],
  [{ x: -100, y: -100 }, { x: 500, y: 500 }],
  [{ x: 100, y: 50 }, { x: 100, y: 550 }],
]) {
  const targetA = { x: 10, y: 20 }, targetB = { x: 70, y: 30 };
  assert.deepEqual(xy(mapMotifToSegment(triangle, a, b, targetA, targetB, 600)),
    xy(mapMotifToSegment(triangle, a, b, targetA, targetB)),
    "moved, reversed, vertical and diagonal reference handles retain their literal coordinates");
}

const loopGuide = Array.from({ length: 49 }, (_, i) => ({
  x: 300 + 100 * Math.cos(i * Math.PI / 24),
  y: 300 + 100 * Math.sin(i * Math.PI / 24),
}));
const extendedSlots: RecursiveEnsoSlots = Array.from({ length: 10 }, () => null);
extendedSlots[0] = { strokes: triangle, anchors: wideBaseline };
const loopCopies = substituteEnsoSequenceLevel(extendedSlots, [1], [loopGuide], undefined, 600);
assert.ok(loopCopies.length > 10);
const loopSegments = getPolylineSegments([loopGuide]);
assert.equal(loopCopies.length, loopSegments.length);
for (const [index, copy] of loopCopies.entries()) {
  const first = copy.points[0], last = copy.points[2];
  const [hostA, hostB] = loopSegments[index];
  const expectedSpan = Math.hypot(hostB.x - hostA.x, hostB.y - hostA.y) * 100 / 500;
  assert.ok(Math.abs(Math.hypot(last.x - first.x, last.y - first.y) - expectedSpan) < 1e-9,
    "each loop copy uses its host segment length divided by the literal 500-unit A/B reference");
}
assert.deepEqual(extendedSlots[0].anchors, wideBaseline, "substitution leaves saved A/B handles untouched");
console.log("Recursive Enso literal A/B scaling, seam capture, loop and multigeneration checks passed.");
