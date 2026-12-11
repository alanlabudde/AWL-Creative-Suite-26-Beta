import assert from "node:assert/strict";
import {
  createEnsoStrokePoints,
  createEnsoSpeedDots,
  createEnsoBristles,
  drawEnsoBrush,
  drawEnsoGuide,
  ENSO_BRISTLE_COUNT,
  getEnsoBrushWidths,
  getEnsoEndpointFactor,
  getEnsoBristleWidth,
  getEnsoWidthForSpeed,
  getVelocityWidthForSegment,
  getEnsoTileOffsets,
  mergeEnsoPointerSamples,
  resampleEnsoStroke,
  ENSO_SPEED_REFERENCE_MAX,
  ENSO_SPEED_REFERENCE_MIN,
  type EnsoStroke,
} from "./ensoBrush";

const makeStroke = (points: EnsoStroke["points"], overrides: Partial<EnsoStroke> = {}): EnsoStroke => ({
  points,
  color: "#141414",
  width: 40,
  opacity: 0.9,
  dryBrush: 0.5,
  velocitySensitive: true,
  velocityResponse: 100,
  seed: 7,
  velocityWidth: false,
  velocityWidthMin: 1,
  velocityWidthMax: 10,
  velocityWidthReverse: false,
  bristleSpread: 1,
  bristleOpacityVariation: 0,
  ...overrides,
});

const fixturePoints = Array.from({ length: 81 }, (_, i) => ({
  x: i * 1.25, y: 0, t: i / 80, speed: 0.5, pointerSpeed: 0.5,
}));
const fixture = createEnsoBristles(makeStroke(fixturePoints));
assert.equal(fixture.length, ENSO_BRISTLE_COUNT);
assert.deepEqual(
  [fixture[0].load, fixture[0].edgeDry, fixture[0].thickness, fixture[0].usedInk[80]],
  [1.0741737397147098, 1.4021138921697753, 0.868904595687856, 1.9014464148373924],
  "same points and seed preserve upstream RNG/load/depletion equations",
);
assert.ok(fixture[0].visible.slice(0, 77).every(Boolean),
  "native speed-sensitive bristles keep connected geometry until the final 5% lift");
assert.notEqual(fixture[0].load, fixture[1].load, "each bristle has an independent ink load");
assert.notEqual(fixture[0].usedInk[80], fixture[1].usedInk[80], "edge position and noise change depletion");
assert.ok(fixture.every(bristle => bristle.opacity === 1),
  "zero opacity variation preserves equal bristle opacity");
const variedOpacity = createEnsoBristles(makeStroke(fixturePoints, {
  bristleOpacityVariation: 1,
}));
assert.ok(variedOpacity.every(bristle => bristle.opacity >= 0.35 && bristle.opacity <= 1),
  "maximum bristle opacity variation never hides a bristle");
assert.ok(new Set(variedOpacity.map(bristle => bristle.opacity)).size > 1,
  "opacity variation assigns distinct stable opacity to individual bristles");
assert.deepEqual(
  variedOpacity.map(bristle => bristle.opacity),
  createEnsoBristles(makeStroke(fixturePoints, { bristleOpacityVariation: 1 }))
    .map(bristle => bristle.opacity),
  "per-bristle opacity variation is deterministic for replay and export",
);
const paletteReady = createEnsoBristles(makeStroke(fixturePoints), index => index % 2 ? "#223344" : "#112233");
assert.deepEqual(
  paletteReady.map(bristle => [bristle.load, bristle.usedInk, bristle.visible]),
  fixture.map(bristle => [bristle.load, bristle.usedInk, bristle.visible]),
  "bristle pigment assignment remains separate from ink loading and depletion",
);
assert.notEqual(paletteReady[0].color, paletteReady[1].color, "the existing per-bristle color hook remains usable");
for (const count of [1, 8, 24, 46]) {
  const settings = makeStroke(fixturePoints, {
    width: 2, velocityWidth: true, velocityWidthMin: 7, velocityWidthMax: 47,
    bristleDiameter: 4, bristleCount: count, bristleSpread: 1.5,
  });
  const hairs = createEnsoBristles(settings);
  const widths = getEnsoBrushWidths(settings);
  assert.equal(hairs.length, count);
  for (const hair of hairs) {
    assert.ok(hair.thickness <= 4.4, "diameter does not amplify against the uniform Line Width");
    for (const point of hair.runs.flat()) {
      const index = Math.round(point.t * (fixturePoints.length - 1));
      const halfStrand = getEnsoBristleWidth(settings, hair.thickness, widths[index]) / 2;
      assert.ok(Math.abs(point.y) + halfStrand <= widths[index] * 1.5 / 2 + 1e-8,
        "the full main hair, not just its center, stays inside the overall brush envelope");
    }
  }
  if (count === 1) assert.equal(hairs[0].offset, 0, "one-bristle mode has a finite centered hair");
}
const sparseDiameter = createEnsoBristles(makeStroke(fixturePoints, {
  bristleCount: 8, bristleDiameter: 1,
}));
const denseDiameter = createEnsoBristles(makeStroke(fixturePoints, {
  bristleCount: 46, bristleDiameter: 1,
}));
assert.equal(sparseDiameter[0].thickness, denseDiameter[0].thickness,
  "fewer hairs do not automatically become thicker");
const narrowSpacingSettings = makeStroke(fixturePoints, { bristleSpread: 0.5, bristleDiameter: 2 });
const wideSpacingSettings = makeStroke(fixturePoints, { bristleSpread: 3, bristleDiameter: 2 });
assert.equal(narrowSpacingSettings.bristleDiameter, wideSpacingSettings.bristleDiameter,
  "changing spacing never mutates the separately stored diameter");
assert.equal(createEnsoBristles(narrowSpacingSettings)[0].thickness, createEnsoBristles(wideSpacingSettings)[0].thickness,
  "bristle spacing changes lateral placement only, never strand thickness");
assert.notEqual(createEnsoBristles(narrowSpacingSettings)[1].runs[0][0].y,
  createEnsoBristles(wideSpacingSettings)[1].runs[0][0].y,
  "bristle spacing still independently changes lateral spread");
assert.equal(createEnsoBristles(makeStroke(fixturePoints, { bristleCount: 100 })).length, 46);
assert.equal(createEnsoBristles(makeStroke(fixturePoints, { bristleCount: 0 })).length, 1);
const thinHair = createEnsoBristles(makeStroke(fixturePoints, { bristleDiameter: 0.2 }))[0];
const thickHair = createEnsoBristles(makeStroke(fixturePoints, { bristleDiameter: 4 }))[0];
assert.ok(Math.abs(thickHair.thickness / thinHair.thickness - 20) < 1e-8,
  "diameter slider independently scales strand thickness");
const largeSettings = makeStroke(fixturePoints, {
  width: 2, velocityWidth: true, velocityWidthMin: 7, velocityWidthMax: 47,
  bristleDiameter: 111, bristleCount: 1,
});
const largeHair = createEnsoBristles(largeSettings)[0];
assert.ok(largeHair.thickness > 70, "111px diameter is not silently capped at the old 6px maximum");
assert.equal(getEnsoBristleWidth(largeSettings, largeHair.thickness, 47), largeHair.thickness,
  "a large strand can exceed the brush spacing instead of being silently clipped");
assert.deepEqual(getEnsoBrushWidths(makeStroke(fixturePoints, { bristleCount: 8, bristleDiameter: 4 })),
  getEnsoBrushWidths(makeStroke(fixturePoints, { bristleCount: 46, bristleDiameter: 0.2 })),
  "diameter/count never change the velocity envelope or endpoint tapers");

const depletionPoints = Array.from({ length: 101 }, (_, i) => ({
  x: i, y: 0, t: i / 100, speed: 0.5, pointerSpeed: 0.5,
}));
const depletion = createEnsoBristles(makeStroke(depletionPoints, { velocitySensitive: false }));
const lateVisibilityRate = (bristles: typeof depletion) => {
  const cells = bristles.flatMap(bristle => bristle.visible.slice(65, 86));
  return cells.filter(Boolean).length / cells.length;
};
assert.ok(
  lateVisibilityRate(depletion.slice(0, 4)) < lateVisibilityRate(depletion.slice(21, 25)),
  "edge bristles dry and lose visibility before center bristles",
);

const rawAtSpeed = (speed: number) => Array.from({ length: 121 }, (_, i) => ({
  x: i * 2, y: 0, speed,
}));
const slowPoints = createEnsoStrokePoints(rawAtSpeed(0.2), true);
const fastPoints = createEnsoStrokePoints(rawAtSpeed(1.2), true);
const smoothedShortStroke = [
  { x: 0, y: 0, speed: 0.2, visible: true },
  { x: 4, y: 0, speed: 0.2, visible: true },
];
assert.deepEqual(createEnsoStrokePoints(smoothedShortStroke, true), [],
  "ordinary Enso strokes retain the existing minimum-length filter");
assert.ok(createEnsoStrokePoints(smoothedShortStroke, true, 0.01).length > 1,
  "recursive capture can retain a valid short path after user smoothing");
assert.equal(slowPoints.length, fastPoints.length, "speed changes width, never centerline point spacing");
assert.deepEqual(
  createEnsoStrokePoints(rawAtSpeed(0.2), true),
  createEnsoStrokePoints(rawAtSpeed(0.2), true),
  "continuous centerline replay is deterministic",
);
assert.deepEqual(createEnsoStrokePoints(rawAtSpeed(0.2), true), resampleEnsoStroke(rawAtSpeed(0.2), true),
  "the shared point builder returns the connected, resampled stroke");
const widthStepRaw = Array.from({ length: 101 }, (_, i) => ({
  x: i * 2, y: 0, speed: 0.4,
  velocityWidth: i === 0 ? 7.5 : i === 100 ? 4.5 : i < 50 ? 9 : 3,
}));
const smoothedWidthStep = resampleEnsoStroke(widthStepRaw, true);
assert.equal(smoothedWidthStep[0].velocityWidth, 7.5);
assert.equal(smoothedWidthStep.at(-1)!.velocityWidth, 4.5,
  "velocity-width smoothing preserves both endpoint widths");
assert.ok(smoothedWidthStep.slice(1).every((point, index) =>
  Math.abs(point.velocityWidth! - smoothedWidthStep[index].velocityWidth!) < 6),
  "two-pass neighbor averaging softens abrupt resampled width flares");
assert.equal(ENSO_SPEED_REFERENCE_MIN, 0.1);
assert.equal(ENSO_SPEED_REFERENCE_MAX, 1.5);
assert.ok(
  slowPoints[20].pointerSpeed! < fastPoints[20].pointerSpeed!,
  "separate constant-speed strokes retain actual absolute pointer speed",
);

const coreWidthMean = (points: EnsoStroke["points"], response: number, extra: Partial<EnsoStroke> = {}) => {
  const widths = getEnsoBrushWidths(makeStroke(points, {
    width: 20, velocityResponse: response, ...extra,
  }));
  return widths.slice(10, -10).reduce((sum, width) => sum + width, 0) / (widths.length - 20);
};
assert.ok(coreWidthMean(slowPoints, 100) > coreWidthMean(fastPoints, 100),
  "separate slow strokes remain wider than fast strokes");
const slowWidth0 = coreWidthMean(slowPoints, 0);
const fastWidth0 = coreWidthMean(fastPoints, 0);
assert.ok(Math.abs(slowWidth0 - fastWidth0) < 1e-8, "zero response removes native speed-to-width sensitivity");
const slowWidth100 = coreWidthMean(slowPoints, 100);
const fastWidth100 = coreWidthMean(fastPoints, 100);
const slowWidth200 = coreWidthMean(slowPoints, 200);
const fastWidth200 = coreWidthMean(fastPoints, 200);
assert.ok(slowWidth200 - fastWidth200 > slowWidth100 - fastWidth100,
  "200% response strengthens the continuous native width ramp");
assert.ok(slowWidth100 > fastWidth100, "100% response retains slow-wide / fast-thin direction");
const unchecked = createEnsoStrokePoints(rawAtSpeed(1.2), false);
assert.ok(unchecked.every(point => point.speed === 0.35), "Velocity Sensitive off disables native speed width input");
assert.ok(Math.abs(
  coreWidthMean(unchecked, 200, { velocitySensitive: false }) -
    coreWidthMean(unchecked, 0, { velocitySensitive: false }),
) < 1e-8,
  "checkbox-off widths are invariant across the stroke");
const skipDisabledPoints = createEnsoStrokePoints(rawAtSpeed(1.2), false);
const speedSensitiveVisible = createEnsoBristles(makeStroke(createEnsoStrokePoints(rawAtSpeed(1.2), true), {
  dryBrush: 1,
}));
const checkboxOffBristles = createEnsoBristles(makeStroke(skipDisabledPoints, {
  dryBrush: 1, velocitySensitive: false,
}));
assert.ok(speedSensitiveVisible.every(bristle =>
  bristle.visible.every((visible, index) => visible || createEnsoStrokePoints(rawAtSpeed(1.2), true)[index].t > 0.95)),
  "native speed-sensitive geometry stays connected before the final 5% lift");
assert.ok(speedSensitiveVisible.some(bristle => bristle.visible.some(visible => !visible)),
  "dry lift produces independent bristle skips");
assert.ok(speedSensitiveVisible.some(bristle => bristle.sideRuns.some(run => run.length > 2)),
  "fast dry input restores connected side-bristle streaks, not just dots");
assert.ok(createEnsoBristles(makeStroke(slowPoints, { dryBrush: 1 }))
  .every(bristle => bristle.sideRuns.length === 0),
  "slow strokes do not generate the fast side-hair effect");
assert.ok(createEnsoBristles(makeStroke(fastPoints, { dryBrush: 0 }))
  .every(bristle => bristle.sideRuns.length === 0),
  "Dry Brush zero disables detached dry hairs");
const curvedPoints = Array.from({ length: 161 }, (_, index) => ({
  x: 100 + index * 2, y: 100 + 20 * Math.sin(index / 15),
  t: index / 160, speed: 0.95, pointerSpeed: 1.4,
}));
const curvedStroke = makeStroke(curvedPoints, { dryBrush: 1 });
const curvedBristles = createEnsoBristles(curvedStroke);
assert.deepEqual(curvedBristles.map(bristle => bristle.sideRuns),
  createEnsoBristles(curvedStroke).map(bristle => bristle.sideRuns),
  "side-bristle streak geometry is deterministic for replay/export");
const curvedSidePoints = curvedBristles.flatMap(bristle => bristle.sideRuns.flat());
assert.ok(curvedSidePoints.length > 10, "curved fast paths retain visible dry side streaks");
for (const point of curvedSidePoints) {
  const index = Math.round(point.t * 160);
  const center = curvedPoints[index];
  const before = curvedPoints[Math.max(0, index - 1)];
  const after = curvedPoints[Math.min(160, index + 1)];
  const tx = after.x - before.x;
  const ty = after.y - before.y;
  assert.ok(Math.abs((point.x - center.x) * tx + (point.y - center.y) * ty) < 1e-7,
    "side hairs follow actual curved-path normals rather than perpendicular stamped marks");
}
assert.ok(checkboxOffBristles.some(bristle => bristle.visible.some(visible => !visible)),
  "nonresponsive native mode retains its ordinary depletion dropout");

const mixedSpeedRaw = Array.from({ length: 181 }, (_, i) => ({
  x: i * 2, y: 0, speed: i < 54 || i >= 126 ? 0.2 : 1.4,
}));
const mixedPoints = createEnsoStrokePoints(mixedSpeedRaw, true);
const mixedWidths = getEnsoBrushWidths(makeStroke(mixedPoints, { width: 20 }));
const mean = (values: number[], start: number, end: number) =>
  values.slice(start, end).reduce((sum, value) => sum + value, 0) / (end - start);
assert.ok(mean(mixedWidths, 8, 18) > mean(mixedWidths, 31, 42),
  "mixed slow/fast sections produce a continuous width change");
assert.ok(mean(mixedWidths, 53, 58) > mean(mixedWidths, 31, 42),
  "mixed stroke returns to its slow-width profile");

const makeRepeatedSpeedProfile = (pattern: readonly ("slow" | "fast")[], reverse = false) => {
  let timeStamp = 0;
  const raw = Array.from({ length: 201 }, (_, index) => {
    const phase = Math.min(pattern.length - 1, Math.floor(index / 40));
    const intendedSpeed = pattern[phase] === "slow" ? 0.2 : 1.4;
    const distance = 2;
    const elapsedMs = distance / intendedSpeed;
    if (index > 0) timeStamp += elapsedMs;
    const speed = index === 0 ? 0 : distance / elapsedMs;
    return {
      x: index * distance,
      y: 0,
      speed,
      timeStamp,
      velocityWidth: getEnsoWidthForSpeed(speed, 3, 9, reverse),
    };
  });
  raw[0].speed = raw[1].speed;
  raw[0].velocityWidth = raw[1].velocityWidth;
  return raw;
};
const repeatedPatterns: Array<{
  name: string;
  pattern: readonly ("slow" | "fast")[];
}> = [
  { name: "fast-slow-fast-slow-fast", pattern: ["fast", "slow", "fast", "slow", "fast"] },
  { name: "slow-fast-slow-fast-slow", pattern: ["slow", "fast", "slow", "fast", "slow"] },
];
const bandMean = (points: EnsoStroke["points"], widths: number[], from: number, to: number) => {
  const band = points.flatMap((point, index) =>
    point.x >= from && point.x < to ? [widths[index]] : []);
  return band.reduce((sum, value) => sum + value, 0) / band.length;
};
const phaseBands = [[20, 60], [100, 140], [180, 220], [260, 300], [340, 380]] as const;
const timedSpeedFixture = makeRepeatedSpeedProfile(["fast", "slow", "fast", "slow", "fast"]);
assert.equal(timedSpeedFixture[1].x - timedSpeedFixture[0].x,
  timedSpeedFixture[41].x - timedSpeedFixture[40].x);
assert.ok(timedSpeedFixture[40].timeStamp - timedSpeedFixture[39].timeStamp >
  timedSpeedFixture[1].timeStamp - timedSpeedFixture[0].timeStamp,
  "fixed spatial increments with longer elapsed times derive slower pointer speeds");
for (const { name, pattern } of repeatedPatterns) {
  const raw = makeRepeatedSpeedProfile(pattern);
  const points = createEnsoStrokePoints(raw, true);
  const nativeBase = makeStroke(points, { width: 20, velocityWidth: false });
  for (const dryBrush of [0, 1]) {
    const nativeStroke = { ...nativeBase, dryBrush };
    const nativeWidths = getEnsoBrushWidths(nativeStroke);
    const nativeMeans = phaseBands.map(([from, to]) => bandMean(points, nativeWidths, from, to));
    const slowBands = nativeMeans.filter((_, index) => pattern[index] === "slow");
    const fastBands = nativeMeans.filter((_, index) => pattern[index] === "fast");
    assert.ok(Math.min(...slowBands) > Math.max(...fastBands) * 2,
      `native ${name} has visibly distinct local widths, not just subtle modulation`);
    for (let phase = 1; phase < pattern.length; phase++) {
      assert.ok(
        pattern[phase - 1] === "slow"
          ? nativeMeans[phase - 1] > nativeMeans[phase]
          : nativeMeans[phase - 1] < nativeMeans[phase],
        `native ${name} follows every speed reversal (Dry Brush ${dryBrush * 100})`,
      );
    }
    assert.ok(Math.abs(nativeWidths[0] / 0.3 - nativeWidths.at(-1)! / 0.06) < 1e-8,
      `native ${name} applies only the requested endpoint factors to the local speed widths`);

    const mappedStroke = makeStroke(createEnsoStrokePoints(raw, true), {
      width: 20,
      dryBrush,
      velocityWidth: true,
      velocityWidthMin: 3,
      velocityWidthMax: 9,
    });
    const mappedWidths = getEnsoBrushWidths(mappedStroke);
    const mappedMeans = phaseBands.map(([from, to]) =>
      bandMean(mappedStroke.points, mappedWidths, from, to));
    for (let phase = 1; phase < pattern.length; phase++) {
      assert.ok(
        pattern[phase - 1] === "slow"
          ? mappedMeans[phase - 1] > mappedMeans[phase]
          : mappedMeans[phase - 1] < mappedMeans[phase],
        `shared Speed → Width ${name} follows every reversal (Dry Brush ${dryBrush * 100})`,
      );
    }
    assert.ok(Math.abs(mappedWidths[0] - raw[0].velocityWidth * 0.3) < 1e-8,
      `shared ${name} starts at 30% of the local speed width`);
    assert.ok(Math.abs(mappedWidths.at(-1)! - raw.at(-1)!.velocityWidth * 0.06) < 1e-8,
      `shared ${name} lifts to 6% of the local speed width`);
  }
}
assert.equal(getEnsoWidthForSpeed(ENSO_SPEED_REFERENCE_MIN, 3, 9, false), 9);
assert.equal(getEnsoWidthForSpeed(ENSO_SPEED_REFERENCE_MAX, 3, 9, false), 3);
assert.equal(getEnsoWidthForSpeed(ENSO_SPEED_REFERENCE_MIN, 3, 9, true), 3);
assert.equal(getEnsoWidthForSpeed(ENSO_SPEED_REFERENCE_MAX, 3, 9, true), 9);
const queuedPointerSamples = mergeEnsoPointerSamples([
  { timeStamp: 3, speed: 1.4 },
], [
  { timeStamp: 1, speed: 0.2 },
  { timeStamp: 2, speed: 1.4 },
]);
assert.deepEqual(queuedPointerSamples.map(sample => sample.speed), [0.2, 1.4, 1.4],
  "multiple coalesced batches retain every sample and are processed chronologically");
const outOfOrderSamples = mergeEnsoPointerSamples([], [
  { timeStamp: 3, speed: 1.4 },
  { timeStamp: 1, speed: 0.2 },
  { timeStamp: 2, speed: 1.4 },
]);
assert.deepEqual(outOfOrderSamples.map(sample => sample.timeStamp), [1, 2, 3]);

const makeMappedSlowFastSlowStroke = (reverse = false) => {
  const raw = Array.from({ length: 181 }, (_, i) => {
    const speed = i <= 60 || i > 120 ? 0.2 : 1.4;
    return {
      x: i * (780 / 180),
      y: 0,
      speed,
      velocityWidth: getEnsoWidthForSpeed(speed, 3, 9, reverse),
    };
  });
  // Simulate the app seeding down-position speed and width from the first move.
  raw[0].speed = raw[1].speed;
  raw[0].velocityWidth = raw[1].velocityWidth;
  const points = createEnsoStrokePoints(raw, true);
  const stroke = makeStroke(points, {
    width: 20,
    dryBrush: 0,
    velocityWidth: true,
    velocityWidthMin: 3,
    velocityWidthMax: 9,
    velocityWidthReverse: reverse,
  });
  return { raw, points, stroke, widths: getEnsoBrushWidths(stroke) };
};
const mappedSlowFastSlow = makeMappedSlowFastSlowStroke();
const meanByX = (from: number, to: number) => {
  const selected = mappedSlowFastSlow.points.flatMap((point, index) =>
    point.x >= from && point.x < to ? [mappedSlowFastSlow.widths[index]] : []);
  return selected.reduce((sum, value) => sum + value, 0) / selected.length;
};
const mappedSlowWidth = meanByX(25, 50);
const mappedFastWidth = meanByX(320, 460);
const mappedReturningSlowWidth = meanByX(550, 590);
assert.ok(mappedSlowWidth > mappedFastWidth,
  "captured ordinary Speed → Width samples make connected bristles thin at the fast position");
assert.ok(mappedReturningSlowWidth > mappedFastWidth,
  "the same connected bristles widen again at the returning slow position");
assert.ok(mappedReturningSlowWidth > mappedFastWidth * 1.5,
  "the slow return restores broad bristle widths after the fast narrow section");
assert.ok(Math.abs(mappedSlowFastSlow.widths[0] - mappedSlowFastSlow.raw[1].velocityWidth * 0.3) < 1e-8,
  "the starting taper multiplies the first movement width instead of forcing a fixed minimum");
assert.ok(mappedSlowFastSlow.widths[0] < mappedSlowWidth,
  "the first 5% starts narrower than the following slow body");
assert.ok(mappedSlowFastSlow.widths.at(-1)! < mappedFastWidth,
  "the final 5% narrows the tip even after a slow wide body");
assert.ok(Math.abs(mappedSlowFastSlow.widths.at(-1)! -
  mappedSlowFastSlow.raw.at(-1)!.velocityWidth * 0.06) < 1e-8,
  "the endpoint taper scales the captured Speed → Width value");
const reversedSlowFastSlow = makeMappedSlowFastSlowStroke(true);
const reverseWidthsAt = (fixture: typeof reversedSlowFastSlow, from: number, to: number) => {
  const selected = fixture.points.flatMap((point, index) =>
    point.x >= from && point.x < to ? [fixture.widths[index]] : []);
  return selected.reduce((sum, value) => sum + value, 0) / selected.length;
};
assert.ok(reverseWidthsAt(reversedSlowFastSlow, 320, 460) >
  reverseWidthsAt(reversedSlowFastSlow, 25, 50),
  "reverse Fast=Thick uses the identical shared range mapping in a connected Enso stroke");
const variableBristle = createEnsoBristles(mappedSlowFastSlow.stroke)[22];
const variableBristlePointFor = (targetX: number) => {
  const index = mappedSlowFastSlow.points.reduce((best, point, current) =>
    Math.abs(point.x - targetX) < Math.abs(mappedSlowFastSlow.points[best].x - targetX) ? current : best, 0);
  const bristlePoint = variableBristle.runs.flat().find(point => point.t === mappedSlowFastSlow.points[index].t);
  assert.ok(bristlePoint, "test sample remains connected and visible");
  return { index, bristlePoint: bristlePoint! };
};
for (const targetX of [35, 250, 570]) {
  const { index, bristlePoint } = variableBristlePointFor(targetX);
  const halfStrand = getEnsoBristleWidth(mappedSlowFastSlow.stroke,
    variableBristle.thickness, mappedSlowFastSlow.widths[index]) / 2;
  assert.ok(Math.abs(bristlePoint.y - variableBristle.offset *
    (mappedSlowFastSlow.widths[index] / 2 - halfStrand)) < 1e-5,
    `bristle fan offset uses local centerline width at x=${targetX}`);
}
const widerBristle = createEnsoBristles(makeStroke(mappedSlowFastSlow.points, {
  ...mappedSlowFastSlow.stroke,
  bristleSpread: 2,
}))[22];
const middleIndex = mappedSlowFastSlow.points.findIndex(point => point.x >= 250);
const normalSpreadPoint = variableBristle.runs.flat()
  .find(point => point.t === mappedSlowFastSlow.points[middleIndex].t)!;
const doubleSpreadPoint = widerBristle.runs.flat()
  .find(point => point.t === mappedSlowFastSlow.points[middleIndex].t)!;
const spreadHalfStrand = getEnsoBristleWidth(mappedSlowFastSlow.stroke,
  variableBristle.thickness, mappedSlowFastSlow.widths[middleIndex]) / 2;
assert.ok(Math.abs(doubleSpreadPoint.y -
  (normalSpreadPoint.y * 2 + variableBristle.offset * spreadHalfStrand)) < 1e-5,
  "Bristle Spread separates bristles without replacing the local speed-width profile");
const depletedMappedStroke = makeStroke(mappedSlowFastSlow.points, {
  ...mappedSlowFastSlow.stroke,
  dryBrush: 1,
});
const depletedMappedEdge = createEnsoBristles(depletedMappedStroke)[0];
assert.ok(depletedMappedEdge.inkRemaining.at(-1)! < depletedMappedEdge.inkRemaining[0],
  "mapped-width bristles still track independent ink depletion");
assert.ok(depletedMappedEdge.visible.every((visible, index) =>
  visible || depletedMappedStroke.points[index].t > 0.95),
  "mapped-width bristles only break apart within the requested last 5%");

const widthPoints = Array.from({ length: 101 }, (_, i) => ({
  x: i, y: 0, t: i / 100, speed: 0.35 + 0.65 * i / 100,
  pointerSpeed: ENSO_SPEED_REFERENCE_MIN +
    (ENSO_SPEED_REFERENCE_MAX - ENSO_SPEED_REFERENCE_MIN) * i / 100,
}));
const appWidth = (response: number, reverse = false, enabled = true, sensitive = true) =>
  getEnsoBrushWidths(makeStroke(widthPoints, {
    width: 20, velocitySensitive: sensitive, velocityResponse: response,
    velocityWidth: enabled, velocityWidthMin: 3, velocityWidthMax: 9,
    velocityWidthReverse: reverse,
  }));
const widths100 = appWidth(100);
assert.ok(Math.abs(widths100[50] - 6) < 1e-8,
  "Speed → Width maps the captured shared bounds directly without Enso tapering");
assert.ok(widths100[10] > widths100[60], "default Speed → Width direction is fast-thin");
const reversedWidths = appWidth(100, true);
assert.ok(reversedWidths[10] < reversedWidths[60], "reverse direction is fast-thick");
assert.deepEqual(appWidth(0), widths100, "Speed → Width takes precedence over native response");
assert.deepEqual(appWidth(200), widths100, "response does not double-ramp shared Speed → Width");
const appWidthsUnchecked = appWidth(100, false, true, false);
assert.ok(appWidthsUnchecked[0] > appWidthsUnchecked.at(-1)!,
  "shared Speed → Width remains speed-responsive when native Enso sensitivity is off");
assert.ok(appWidth(100, false, false)[60] < appWidth(100, false, false)[10],
  "when Speed → Width is off, native Enso width remains active");
const nativeWidths = getEnsoBrushWidths(makeStroke(fixturePoints, { width: 20, velocityWidth: false }));
assert.ok(nativeWidths.every((width, index) =>
  Math.abs(width / getEnsoEndpointFactor(fixturePoints[index].t) - nativeWidths[40]) < 1e-8),
  "constant native speed only changes width within the first/last 5%");
assert.equal(getEnsoEndpointFactor(0), 0.3);
assert.ok(Math.abs(getEnsoEndpointFactor(1) - 0.06) < 1e-8);
for (const t of [0.05, 0.1, 0.2, 0.5, 0.8, 0.9, 0.95]) {
  assert.equal(getEnsoEndpointFactor(t), 1, "the middle 90% has no progress-based taper");
}
const uncheckedNativeWidths = getEnsoBrushWidths(makeStroke(widthPoints, {
  width: 20, velocityWidth: false, velocitySensitive: false,
}));
assert.ok(uncheckedNativeWidths[0] < uncheckedNativeWidths[50] &&
  uncheckedNativeWidths.at(-1)! < uncheckedNativeWidths[50],
  "native nonresponsive mode also gets the short endpoint tapers");

const straightBristle = createEnsoBristles(makeStroke(fixturePoints, {
  dryBrush: 0, velocityResponse: 0, velocitySensitive: false,
}))[22];
const longestRun = straightBristle.runs.reduce((a, b) => a.length > b.length ? a : b);
assert.ok(longestRun.every(point => {
  const localWidth = 40 * getEnsoEndpointFactor(point.t) * 1.045;
  const expectedY = straightBristle.offset *
    (localWidth - straightBristle.thickness * localWidth / 40) / 2;
  return Math.abs(point.y - expectedY) < 1e-6;
}), "bristles follow the connected stroke width profile without artificial wandering");
for (let i = 1; i < longestRun.length; i++) {
  assert.ok(Math.hypot(longestRun[i].x - longestRun[i - 1].x, longestRun[i].y - longestRun[i - 1].y) < 2,
    "each bristle is a continuous connected path");
}

const seamCopies = getEnsoTileOffsets(96, 20, 104, 20, 5, 100);
assert.ok(seamCopies.some(tile => tile.x === 0));
assert.ok(seamCopies.some(tile => tile.x === -100), "brush copies through a torus seam");

function recordingContext() {
  const coordinates: number[][] = [];
  const lineWidths: number[] = [];
  const lineAlphas: number[] = [];
  const fillAlphas: number[] = [];
  let strokes = 0;
  let fills = 0;
  let ellipses = 0;
  let currentLineWidth = 1;
  let currentAlpha = 1;
  const ctx = {
    get globalAlpha() { return currentAlpha; },
    set globalAlpha(value: number) { currentAlpha = value; },
    lineCap: "round" as CanvasLineCap,
    lineJoin: "round" as CanvasLineJoin,
    get lineWidth() { return currentLineWidth; },
    set lineWidth(value: number) { currentLineWidth = value; },
    strokeStyle: "#000",
    fillStyle: "#000",
    save() {}, restore() {}, beginPath() {}, closePath() {}, rect() {}, clip() {},
    stroke() { strokes++; lineWidths.push(currentLineWidth); lineAlphas.push(currentAlpha); },
    fill() { fills++; fillAlphas.push(currentAlpha); },
    moveTo(x: number, y: number) { coordinates.push([x, y]); },
    lineTo(x: number, y: number) { coordinates.push([x, y]); },
    translate(x: number, y: number) { coordinates.push([x, y]); },
    rotate() {},
    ellipse(x: number, y: number, rx: number, ry: number) {
      ellipses++;
      coordinates.push([x, y, rx, ry]);
    },
    arc(x: number, y: number, radius: number) { coordinates.push([x, y, radius]); },
  } as unknown as CanvasRenderingContext2D;
  return {
    ctx, coordinates, lineWidths, lineAlphas, fillAlphas,
    get strokes() { return strokes; },
    get fills() { return fills; },
    get ellipses() { return ellipses; },
  };
}
const guide = recordingContext();
const preview = recordingContext();
const export2x = recordingContext();
const guidePoints = createEnsoStrokePoints(mixedSpeedRaw, true);
const speedDots = createEnsoSpeedDots(guidePoints);
drawEnsoGuide(guide.ctx, guidePoints, null, 1000, 100, 100);
assert.equal(guide.strokes, 0, "speed-dot preview does not draw a continuous line underneath the markers");
assert.ok(guide.fills >= speedDots.length, "live preview draws sparse centerline speed dots (including torus-seam copies)");
assert.ok(guide.coordinates.filter(coordinate => coordinate.length === 3)
  .every(([, , radius]) => Math.abs(radius - 1.4) < 1e-8),
  "speed markers are small centerline dots, never perpendicular bristle bars");
const meanDotSpacing = (fromX: number, toX: number) => {
  const distances = speedDots.slice(1).flatMap((point, index) => {
    const previous = speedDots[index];
    const midpointX = (previous.x + point.x) / 2;
    return midpointX >= fromX && midpointX < toX
      ? [Math.hypot(point.x - previous.x, point.y - previous.y)]
      : [];
  });
  return distances.reduce((sum, distance) => sum + distance, 0) / distances.length;
};
assert.ok(meanDotSpacing(25, 85) < meanDotSpacing(140, 220),
  "slow preview dots are close together and fast preview dots leave visible gaps");
const noSpeedDots = recordingContext();
drawEnsoGuide(noSpeedDots.ctx, guidePoints, null, 1000, 0, 0, false);
assert.equal(noSpeedDots.fills, 0, "Velocity Sensitive off removes live speed dots");
assert.ok(noSpeedDots.strokes > 0, "Velocity Sensitive off keeps a continuous centerline guide");
const uncheckedMappedWidths = getEnsoBrushWidths(makeStroke(mappedSlowFastSlow.points, {
  ...mappedSlowFastSlow.stroke,
  velocitySensitive: false,
}));
assert.deepEqual(uncheckedMappedWidths, mappedSlowFastSlow.widths,
  "shared Speed → Width uses captured widths regardless of Enso's native velocity checkbox");
const scaleStroke = makeStroke(fixturePoints.map(point => ({ ...point, x: point.x + 96 })));
drawEnsoBrush(preview.ctx, scaleStroke, 100, 1);
drawEnsoBrush(export2x.ctx, scaleStroke, 100, 2);
assert.ok(preview.fills >= ENSO_BRISTLE_COUNT, "final render fills continuous bristle ribbons");
assert.equal(preview.ellipses, 0, "native rendering never paints a starting ellipse");
assert.ok(preview.coordinates.some(([x]) => x < 0),
  "connected final rendering includes translated torus-seam copies");
assert.equal(preview.coordinates.length, export2x.coordinates.length);
for (let i = 0; i < preview.coordinates.length; i++) {
  assert.deepEqual(
    export2x.coordinates[i].map(value => Number((value / 2).toFixed(8))),
    preview.coordinates[i].map(value => Number(value.toFixed(8))),
    "high-resolution export replays identical continuous geometry at a scale factor",
  );
}

const widthRender = recordingContext();
drawEnsoBrush(widthRender.ctx, mappedSlowFastSlow.stroke, 1000, 1);
assert.ok(widthRender.fills >= ENSO_BRISTLE_COUNT &&
  widthRender.fills <= ENSO_BRISTLE_COUNT * 8,
  "Dry Brush 0 fills a bounded number of whole ribbons, not one fill per sample");
assert.equal(widthRender.ellipses, 0, "mapped rendering never paints a starting ellipse");
assert.equal(widthRender.strokes, 0,
  "main bristles have no repeated translucent line caps that can form crosswise bands");
const spreadRender = recordingContext();
drawEnsoBrush(spreadRender.ctx, makeStroke(mappedSlowFastSlow.points, {
  ...mappedSlowFastSlow.stroke,
  bristleSpread: 2,
}), 1000, 1);
assert.deepEqual(spreadRender.fillAlphas, widthRender.fillAlphas,
  "Bristle Spread changes centerline spacing without changing ink density");
const replay = recordingContext();
drawEnsoBrush(replay.ctx, mappedSlowFastSlow.stroke, 1000, 1);
assert.deepEqual(replay.coordinates, widthRender.coordinates,
  "undo/redo artwork replay redraws the identical continuous connected-bristle stroke");
assert.deepEqual(replay.fillAlphas, widthRender.fillAlphas,
  "undo/redo replay preserves continuous body/core ink density");
const nativeRender = recordingContext();
drawEnsoBrush(nativeRender.ctx, makeStroke(fixturePoints), 1000, 1);
assert.equal(nativeRender.ellipses, 0, "native Enso mode has no separate solid starting ellipse");
assert.ok(nativeRender.fills > 0, "Dry Brush flecks remain available without the starting ellipse");
const uncheckedNativeRender = recordingContext();
drawEnsoBrush(uncheckedNativeRender.ctx, makeStroke(fixturePoints, {
  velocitySensitive: false,
}), 1000, 1);
assert.equal(uncheckedNativeRender.ellipses, 0,
  "native nonresponsive mode also has no separate starting ellipse");
const depletedNativeRender = recordingContext();
drawEnsoBrush(depletedNativeRender.ctx, makeStroke(fixturePoints, {
  dryBrush: 1,
}), 1000, 1);
assert.ok(Math.min(...depletedNativeRender.fillAlphas) > 0,
  "native continuous bristles retain their low-ink body");
assert.ok(Math.min(...depletedNativeRender.fillAlphas) < Math.max(...depletedNativeRender.fillAlphas),
  "native continuous body/ink cores preserve density differences without segment overlaps");
const depletedRender = recordingContext();
drawEnsoBrush(depletedRender.ctx, depletedMappedStroke, 1000, 1);
assert.ok(Math.min(...depletedRender.fillAlphas) > 0,
  "depleted mapped-width ribbons retain their low-ink body");
assert.ok(Math.min(...depletedRender.fillAlphas) < Math.max(...depletedRender.fillAlphas),
  "per-bristle density remains distinct in the continuous ribbon pass");
assert.ok(depletedRender.coordinates.some(coordinate => coordinate.length === 3),
  "Dry Brush 100 restores sparse side dots without full-fan stamps");

const defaultRampRange = { min: Infinity, max: 0, decay: 0.995, totalDistance: 0 };
const noRampRange = { min: Infinity, max: 0, decay: 0.995, totalDistance: 0 };
assert.equal(getVelocityWidthForSegment(1, defaultRampRange, 3, 9, false), 3,
  "ordinary freehand keeps its default 20px forced-minimum ramp");
assert.ok(Math.abs(getVelocityWidthForSegment(1, noRampRange, 3, 9, false, 0) - 8.946) < 1e-8,
  "Enso can disable the forced-minimum ramp to preserve a slow wide start");

console.log("Enso continuous width, depletion, guide, torus, and high-resolution replay checks passed.");
