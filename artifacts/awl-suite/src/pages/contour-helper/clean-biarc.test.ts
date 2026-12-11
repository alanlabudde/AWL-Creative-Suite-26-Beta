import assert from "node:assert/strict";
import { arcPoint, arcTangent, fitCleanContours, makeBiarc } from "./clean-biarc";
import { ARC_COMMAND_STRIDE } from "./arc-spline";

const quarter = makeBiarc({ x: 100, y: 0 }, { x: 0, y: 100 }, { x: 0, y: 1 }, { x: -1, y: 0 })!;
assert.ok(quarter && quarter.length === 2);
assert.ok(Math.hypot(arcPoint(quarter[0], 1).x - quarter[1].a.x, arcPoint(quarter[0], 1).y - quarter[1].a.y) < 1e-8);
const t0 = arcTangent(quarter[0], 1), t1 = arcTangent(quarter[1], 0);
assert.ok(t0.x * t1.x + t0.y * t1.y > .99999999, "biarc joins must share a tangent");
assert.ok(quarter.every(arc => arc.sweep > 0 && arc.sweep < Math.PI), "positive quarter-circle sweep must not become the long arc");
assert.ok(quarter.every(arc => Math.abs(arc.radius - 100) < 1e-7), "true circles retain their compass radius");
const reverse = makeBiarc({ x: 0, y: 100 }, { x: 100, y: 0 }, { x: 1, y: 0 }, { x: 0, y: -1 })!;
assert.ok(reverse.every(arc => arc.sweep < 0), "reversed direction must use decreasing angles");

function sampledCircle(radius: number, noise = 0, level = 0): number[] {
  const points = Array.from({ length: 161 }, (_, i) => {
    const angle = (i % 160) / 160 * Math.PI * 2;
    const r = radius + noise * Math.sin(angle * 20);
    return { x: .5 + r * Math.cos(angle), y: .5 + r * Math.sin(angle) };
  });
  return points.slice(1).flatMap((b, i) => [points[i].x, points[i].y, b.x, b.y, level]);
}

const clean = fitCleanContours(Float32Array.from(sampledCircle(.2)), 1, "square", false, { tolerance: 3, minimumRadius: 10 });
assert.ok(clean.fittedPaths > 0, "a simple circular contour should fit");
assert.equal(clean.arcCount, 2, "a whole circle is serialized as two semicircles with one shared center, not six independent arcs");
assert.ok(Math.abs(clean.commands[4] - clean.commands[ARC_COMMAND_STRIDE + 4]) < 1e-7);
assert.ok(Math.abs(clean.commands[5] - clean.commands[ARC_COMMAND_STRIDE + 5]) < 1e-7);
const circleArcs: Array<{ a: { x: number; y: number }; b: { x: number; y: number } }> = [];
for (let i = 0; i < clean.commands.length; i += ARC_COMMAND_STRIDE) {
  const c = clean.commands;
  if (c[i + 1] === 1) {
    assert.ok(c[i + 6] * 700 >= 10 - .001);
    const delta = c[i + 8] - c[i + 7];
    assert.equal(c[i + 9] > .5, delta < 0, "serialized Canvas direction matches the directed sweep");
    assert.ok(Math.abs(delta) <= Math.PI + 1e-5);
    circleArcs.push({
      a: { x: c[i + 2], y: c[i + 3] },
      b: { x: c[i + 10], y: c[i + 11] },
    });
  }
}
assert.ok(circleArcs.length === 2
  && Math.hypot(circleArcs[0].a.x - circleArcs[1].b.x, circleArcs[0].a.y - circleArcs[1].b.y) < 1e-5,
"whole-circle arc records close exactly");

const noisy = fitCleanContours(Float32Array.from(sampledCircle(.2, .0015)), 1, "square", false, { tolerance: 4, minimumRadius: 15 });
assert.ok(noisy.arcCount > 0 && noisy.arcCount < 80, "remove small wiggles without generating many tiny arcs");
const tooSmall = fitCleanContours(Float32Array.from(sampledCircle(.01)), 1, "square", false, { tolerance: .5, minimumRadius: 100 });
assert.equal(tooSmall.fittedPaths, 0, "an impossible radius must not output non-arc substitutes");
assert.equal(tooSmall.omittedPaths, 1);
assert.equal(tooSmall.commands.length, 0, "a failed fit must never return original polyline commands");

const neighbours = fitCleanContours(Float32Array.from([...sampledCircle(.2, 0, 0), ...sampledCircle(.23, 0, 1)]), 2, "square", false, { tolerance: 3, minimumRadius: 10 });
assert.equal(neighbours.fittedPaths, 2, "concentric neighbours remain separate");
const peanutPoints = Array.from({ length: 201 }, (_, index) => {
  const angle = (index % 200) / 200 * Math.PI * 2;
  const a = 70, b = 80;
  const radius = Math.sqrt(a * a * Math.cos(2 * angle)
    + Math.sqrt(b ** 4 - a ** 4 * Math.sin(2 * angle) ** 2));
  return { x: .5 + radius * Math.cos(angle) / 700, y: .5 + radius * Math.sin(angle) / 700 };
});
const peanutSegments = peanutPoints.slice(1).flatMap((b, index) => [peanutPoints[index].x, peanutPoints[index].y, b.x, b.y, 0]);
const peanut = fitCleanContours(Float32Array.from(peanutSegments), 1, "square", false, { tolerance: 4, minimumRadius: 10 });
assert.equal(peanut.fittedPaths, 1, "a simple peanut must produce a connected compass-arc contour");
assert.ok(peanut.arcCount > 2 && peanut.arcCount <= 24, "the peanut uses a small number of broad arcs");
let previousTangent: { x: number; y: number } | undefined;
let firstTangent: { x: number; y: number } | undefined;
for (let i = 0; i < peanut.commands.length; i += ARC_COMMAND_STRIDE) {
  const c = peanut.commands;
  if (c[i + 1] !== 1) continue;
  const sign = c[i + 9] > .5 ? -1 : 1;
  const start = { x: -Math.sin(c[i + 7]) * sign, y: Math.cos(c[i + 7]) * sign };
  const end = { x: -Math.sin(c[i + 8]) * sign, y: Math.cos(c[i + 8]) * sign };
  if (previousTangent) assert.ok(start.x * previousTangent.x + start.y * previousTangent.y > .99999, "all peanut arc joins are tangent-matched");
  firstTangent ??= start;
  previousTangent = end;
  assert.ok(c[i + 6] * 700 >= 10 - .001, "peanut arcs obey the minimum compass radius");
}
assert.ok(firstTangent && previousTangent && firstTangent.x * previousTangent.x + firstTangent.y * previousTangent.y > .99999, "peanut closure also has a smooth tangent");
const straightBiarc = makeBiarc({ x: 0, y: 0 }, { x: 100, y: 0 }, { x: 1, y: 0 }, { x: 1, y: 0 })!;
assert.ok(straightBiarc && straightBiarc.length === 4, "a flat run is approximated with finite, shallow compass arcs, never a line");
assert.ok(straightBiarc.every(arc => arc.center && Number.isFinite(arc.radius) && Math.abs(arc.sweep) > 0));
for (let i = 1; i < straightBiarc.length; i++) {
  const before = arcTangent(straightBiarc[i - 1], 1), after = arcTangent(straightBiarc[i], 0);
  assert.ok(before.x * after.x + before.y * after.y > .999999, "shallow replacement arcs remain tangent-connected");
}
for (const result of [clean, noisy, peanut, neighbours]) {
  for (let i = 0; i < result.commands.length; i += ARC_COMMAND_STRIDE) {
    assert.equal(result.commands[i + 1], 1, "every output command must be a circular arc, not lineTo or closePath");
    for (let j = 0; j < ARC_COMMAND_STRIDE; j++) assert.ok(Number.isFinite(result.commands[i + j]));
  }
}
const flatProfile = Float32Array.from([.1, .5, .3, .5, 0, .3, .5, .6, .5, 0, .6, .5, .9, .5, 0]);
const flatFit = fitCleanContours(flatProfile, 1, "square", false, { tolerance: 3, minimumRadius: .01 });
assert.equal(flatFit.fittedPaths, 1, "flat contours still produce finite circular arcs");
assert.equal(flatFit.omittedPaths, 0);
assert.ok(flatFit.arcCount > 0);
for (let i = 0; i < flatFit.commands.length; i += ARC_COMMAND_STRIDE) assert.equal(flatFit.commands[i + 1], 1);

const triangleGuidedCircle = fitCleanContours(
  Float32Array.from(sampledCircle(.05)),
  1,
  "square",
  false,
  {
    tolerance: 3,
    minimumRadius: .01,
    triangleGuides: [{ x: 350, y: 350, edgeLength: 100 }],
    maximumRadiusScale: .5,
  },
);
assert.equal(triangleGuidedCircle.fittedPaths, 1, "triangle midpoint-guided mode retains a simple circle");
assert.equal(triangleGuidedCircle.triangleGuideCount, 1);
for (let i = 0; i < triangleGuidedCircle.commands.length; i += ARC_COMMAND_STRIDE) {
  assert.equal(triangleGuidedCircle.commands[i + 1], 1, "the triangle-guided method emits circles only");
  assert.ok(triangleGuidedCircle.commands[i + 6] * 700 <= 50 + .001, "triangle guides cap oversized arcs");
}
console.log("Clean compass-biarc geometry tests passed", {
  cleanArcs: clean.arcCount, noisyArcs: noisy.arcCount, peanutArcs: peanut.arcCount,
  triangleGuidedArcs: triangleGuidedCircle.arcCount,
});
