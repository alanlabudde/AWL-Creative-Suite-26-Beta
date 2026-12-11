import assert from "node:assert/strict";
import test from "node:test";
import {
  clampMurmurationSmokeOpacity,
  evaluateMurmurationSmokePuff,
  fillMurmurationSmokeDistancesBehind,
  getMurmurationSmokeVariation,
  getMurmurationSmokeSpacingOffset,
  MURMURATION_MAX_SMOKE_OPACITY,
  MURMURATION_SMOKE_GROWTH_DISTANCE,
} from "./riverMurmurationSmoke.ts";

test("a smoke puff keeps the same seeded size, opacity, and motion variation", () => {
  const sample = { x: 2.25, y: 8, z: -4.5, time: 12.75 };
  assert.deepEqual(getMurmurationSmokeVariation(sample), getMurmurationSmokeVariation(sample));
  assert.notDeepEqual(
    getMurmurationSmokeVariation(sample),
    getMurmurationSmokeVariation({ ...sample, time: sample.time + 0.25 }),
  );
});

test("smoke grows across two ship lengths, drifts smoothly, and fades with age", () => {
  const sample = { x: 0, y: 8, z: 0, time: 1 };
  const newborn = evaluateMurmurationSmokePuff(sample, 0, 0, 30, 1);
  const grown = evaluateMurmurationSmokePuff(sample, MURMURATION_SMOKE_GROWTH_DISTANCE, 2.4, 30, 1);
  const older = evaluateMurmurationSmokePuff(sample, MURMURATION_SMOKE_GROWTH_DISTANCE, 12, 30, 1);

  assert.ok(newborn.size < grown.size);
  assert.ok(Math.abs(newborn.offsetX) < 1e-9);
  assert.ok(Math.abs(newborn.offsetY) < 1e-9);
  assert.ok(Math.abs(newborn.offsetZ) < 1e-9);
  assert.ok(Math.abs(grown.offsetX) + Math.abs(grown.offsetY) + Math.abs(grown.offsetZ) > 0);
  assert.ok(older.opacity < grown.opacity);
});

test("trail distance is measured along the remembered path, not straight to the ship", () => {
  const samples = [
    { x: 0, y: 0, z: 0, time: 0 },
    { x: 3, y: 0, z: 0, time: 1 },
    { x: 3, y: 4, z: 0, time: 2 },
  ];
  const distances = new Float32Array(samples.length);
  fillMurmurationSmokeDistancesBehind(samples, distances);
  assert.deepEqual([...distances], [7, 4, 0]);
});

test("smoke opacity remains between zero and the established trail ceiling", () => {
  assert.equal(clampMurmurationSmokeOpacity(-1), 0);
  assert.equal(clampMurmurationSmokeOpacity(31.6), 32);
  assert.equal(clampMurmurationSmokeOpacity(120), MURMURATION_MAX_SMOKE_OPACITY);
  assert.equal(clampMurmurationSmokeOpacity(Number.NaN), MURMURATION_MAX_SMOKE_OPACITY);
});

test("size and position jitter sliders control stable variation ranges", () => {
  const sampleA = { x: 1, y: 2, z: 3, time: 5 };
  const sampleB = { x: 4, y: 2, z: 3, time: 5.25 };
  const noJitterA = evaluateMurmurationSmokePuff(sampleA, 12, 2.4, 30, 1, 0, 0);
  const noJitterB = evaluateMurmurationSmokePuff(sampleB, 12, 2.4, 30, 1, 0, 0);
  assert.equal(noJitterA.size, noJitterB.size);
  assert.equal(noJitterA.offsetX, 0);
  assert.equal(noJitterA.offsetY, 0);
  assert.equal(noJitterA.offsetZ, 0);
  const jittered = evaluateMurmurationSmokePuff(sampleA, 12, 2.4, 30, 1, 100, 100);
  assert.notEqual(jittered.size, noJitterA.size);
  assert.ok(Math.abs(jittered.offsetX) + Math.abs(jittered.offsetY) + Math.abs(jittered.offsetZ) > 0);
});

test("spacing jitter stays seeded and bounded while the strip remains connected", () => {
  const sample = { x: 0, y: 0, z: 0, time: 2 };
  const variation = getMurmurationSmokeVariation(sample);
  const firstOffset = getMurmurationSmokeSpacingOffset(sample, 10, 100, variation);
  const secondOffset = getMurmurationSmokeSpacingOffset(sample, 10, 100, variation);
  assert.equal(firstOffset, secondOffset);
  assert.ok(Math.abs(firstOffset) <= 1.8);
  assert.equal(getMurmurationSmokeSpacingOffset(sample, 10, 0, variation), 0);
});
