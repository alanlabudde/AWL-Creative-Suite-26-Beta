import assert from "node:assert/strict";
import { sampleQuadraticSmoothMinDistance, sampleSoftMinDistance, softMinContourLevels } from "./soft-min";
import { ARC_COMMAND_STRIDE, fitContourSegmentsToArcSpline } from "./arc-spline";

const one = [{ x: 0.5, y: 0.5 }];
const base = { blendRadius: 22, boundary: "walls" as const, aspect: "square" as const };
assert.ok(Math.abs(sampleSoftMinDistance(0.6, 0.5, one, base) - 70) < 1e-8,
  "one source produces ordinary radial distance in logical pixels");

const exactPair = [{ x: 0.5, y: 0.5 }, { x: 0.5, y: 0.5 }];
assert.ok(Math.abs(sampleSoftMinDistance(0.6, 0.5, exactPair, base) - (70 - 22 * Math.log(2))) < 1e-8,
  "coincident sources make the expected smooth-min offset");

const nearPair = [{ x: 0.48, y: 0.5 }, { x: 0.52, y: 0.5 }];
const broadBlend = sampleSoftMinDistance(0.5, 0.5, nearPair, { ...base, blendRadius: 40 });
const tightBlend = sampleSoftMinDistance(0.5, 0.5, nearPair, { ...base, blendRadius: 8 });
assert.ok(broadBlend < tightBlend, "a wider blend radius merges nearby sources more strongly");

const quadraticPair = [{ x: .4, y: .5 }, { x: .6, y: .5 }];
const quadraticAtMidpoint = sampleQuadraticSmoothMinDistance(.5, .5, quadraticPair, base);
assert.ok(Math.abs(quadraticAtMidpoint - (70 - 22 * .25)) < 1e-8,
  "two equally near vertices receive the specified quadratic smooth-min offset");
assert.equal(
  sampleQuadraticSmoothMinDistance(.5, .5, quadraticPair.slice().reverse(), base),
  quadraticAtMidpoint,
  "quadratic blending is independent of vertex order",
);
assert.equal(
  sampleQuadraticSmoothMinDistance(.3, .5, [{ x: .3, y: .5 }, { x: .9, y: .5 }], base),
  0,
  "vertices beyond finite support do not affect an isolated circular ring",
);

const torusDistance = sampleSoftMinDistance(0.99, 0.5, [{ x: 0.01, y: 0.5 }], {
  ...base, boundary: "toroidal",
});
assert.ok(Math.abs(torusDistance - 14) < 1e-8, "toroidal distance takes the short path across the seam");

assert.deepEqual(softMinContourLevels(Float32Array.of(-2, 5, 27, 46), 14), [0, 14, 28, 42]);
assert.deepEqual(softMinContourLevels(Float32Array.of(3, 3, 3), 14), []);

const circleSegments: number[] = [];
const circleSteps = 64;
for (let index = 0; index < circleSteps; index++) {
  const angle1 = index / circleSteps * Math.PI * 2;
  const angle2 = (index + 1) / circleSteps * Math.PI * 2;
  const point1 = { x: .5 + Math.cos(angle1) * .2, y: .5 + Math.sin(angle1) * .2 };
  const point2 = index === circleSteps - 1
    ? { x: .7, y: .5 }
    : { x: .5 + Math.cos(angle2) * .2, y: .5 + Math.sin(angle2) * .2 };
  circleSegments.push(point1.x, point1.y, point2.x, point2.y, 0);
}
const arcCommands = fitContourSegmentsToArcSpline(Float32Array.from(circleSegments), 1, "square", false);
assert.equal(arcCommands.length % ARC_COMMAND_STRIDE, 0, "arc spline commands use complete records");
const arcOperations = Array.from({ length: arcCommands.length / ARC_COMMAND_STRIDE }, (_, index) =>
  Math.round(arcCommands[index * ARC_COMMAND_STRIDE + 1]));
assert.ok(arcOperations.includes(1), "a sampled circle is represented by circular-arc commands");
assert.ok(arcOperations.includes(2), "closed source contours preserve their closed path");

const straightSegments: number[] = [];
for (let index = 0; index < 12; index++) {
  straightSegments.push(.2 + index * .02, .3, .22 + index * .02, .3, 0);
}
const straightCommands = fitContourSegmentsToArcSpline(Float32Array.from(straightSegments), 1, "square", false);
assert.ok(Array.from({ length: straightCommands.length / ARC_COMMAND_STRIDE }, (_, index) =>
  Math.round(straightCommands[index * ARC_COMMAND_STRIDE + 1])).includes(0),
"near-straight contours remain stable instead of producing huge-radius circles");

console.log("Contour Helper soft-min distance tests passed");
