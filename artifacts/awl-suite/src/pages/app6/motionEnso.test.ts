import assert from "node:assert/strict";
import { createStreamingMotionStroke, normalizeMotionSpeed, unwrapMotionCoordinate } from "./motionEnso";
import { createEnsoPaint } from "./ensoStyle";

const range = { min: Infinity, max: 0, totalDistance: 0 };
const slow = normalizeMotionSpeed(2, range);
const fastStart = normalizeMotionSpeed(12, range);
const slowAgain = normalizeMotionSpeed(2, range);
const fastAgain = normalizeMotionSpeed(12, range);
assert.ok(fastStart > slow && fastStart > slowAgain);
assert.equal(fastAgain, 1.5, "fast motion maps to the high end after a slower sample expands the trail range");

const settings = {
  color: "#d94600", width: 20, opacity: 1, dryBrush: 0.5,
  velocitySensitive: true, velocityResponse: 150, seed: 42,
  velocityWidth: true, velocityWidthMin: 7, velocityWidthMax: 47, velocityWidthReverse: false,
  bristleSpread: 1.5, bristleOpacityVariation: 0.35, bristleDiameter: 1,
  bristleCount: 24, outerBristlesThin: false, palette: "solid" as const,
  secondaryColor: "#fff", inkDepletion: true, opacityFade: 0.2,
};
const streamRange = { min: Infinity, max: 0, totalDistance: 0 };
const stroke = createStreamingMotionStroke(
  { x: 10, y: 10 }, { x: 20, y: 10 }, 10, streamRange, settings,
  { x: 5, y: 8 }, 2, 12,
);
assert.equal(stroke.streaming, true);
assert.equal(stroke.streamingStartIndex, 1);
assert.equal(stroke.points.length, 3, "one prior sample is retained for smooth open-path normals");
assert.equal(stroke.points[0].x, 5);
assert.equal(stroke.points[1].x, 10);
assert.ok(stroke.points[1].velocityWidth! > stroke.points[2].velocityWidth!,
  "local fast-to-slow speed changes are mapped through shared Speed→Width controls");
assert.equal(streamRange.totalDistance, 10, "streaming state retains only cumulative distance, not trajectory samples");

const cumulativeRange = { min: Infinity, max: 0, totalDistance: 0 };
const firstLeg = createStreamingMotionStroke(
  { x: 0, y: 0 }, { x: 10, y: 0 }, 2, cumulativeRange, settings,
);
const secondLeg = createStreamingMotionStroke(
  { x: 10, y: 0 }, { x: 20, y: 0 }, 12, cumulativeRange, settings,
  { x: 0, y: 0 }, 2, 2,
);
assert.equal(secondLeg.points[0].paintDistance, 0);
assert.equal(secondLeg.points[1].paintDistance, 10);
assert.equal(secondLeg.points[2].paintDistance, 20);
assert.equal(secondLeg.points[1].t, firstLeg.points.at(-1)!.t,
  "the shared sample keeps the same cumulative progress across segments");
assert.ok(secondLeg.points[2].t > secondLeg.points[1].t,
  "progress advances continuously instead of restarting at each leg");
const firstPaint = createEnsoPaint({ ...firstLeg, opacityFade: 0.8 });
const secondPaint = createEnsoPaint({ ...secondLeg, opacityFade: 0.8 });
assert.equal(firstPaint.alphaAt(10), secondPaint.alphaAt(10),
  "streaming opacity fade is stable for a cumulative distance across segment ends");
assert.ok(secondPaint.alphaAt(20) < secondPaint.alphaAt(10));

assert.equal(unwrapMotionCoordinate(2, 2405, 600), 2402,
  "repeated positive wraps select the nearest periodic image");
assert.equal(unwrapMotionCoordinate(598, -1802, 600), -1802,
  "repeated negative wraps select the nearest periodic image");

console.log("Motion Enso adapter maps physical speed and keeps bounded streaming geometry.");
