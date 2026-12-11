import assert from "node:assert/strict";
import test from "node:test";
import {
  clampTheaterObjectScale,
  theaterScaleFromSliderValue,
  theaterScaleToSliderValue,
  THEATER_OBJECT_SCALE_MAX_PERCENT,
  THEATER_OBJECT_SCALE_MIN_PERCENT,
  THEATER_OBJECT_SCALE_SLIDER_STEPS,
} from "./theaterObjectScale";

test("the theater size scale is bounded from 10% to 5000%", () => {
  assert.equal(clampTheaterObjectScale(-20), THEATER_OBJECT_SCALE_MIN_PERCENT);
  assert.equal(clampTheaterObjectScale(9000), THEATER_OBJECT_SCALE_MAX_PERCENT);
  assert.equal(clampTheaterObjectScale(Number.NaN), THEATER_OBJECT_SCALE_MIN_PERCENT);
});

test("the logarithmic slider reaches both limits and keeps fine control at the low end", () => {
  assert.equal(theaterScaleToSliderValue(THEATER_OBJECT_SCALE_MIN_PERCENT), 0);
  assert.equal(theaterScaleToSliderValue(THEATER_OBJECT_SCALE_MAX_PERCENT), THEATER_OBJECT_SCALE_SLIDER_STEPS);
  assert.equal(theaterScaleFromSliderValue(0), THEATER_OBJECT_SCALE_MIN_PERCENT);
  assert.equal(theaterScaleFromSliderValue(THEATER_OBJECT_SCALE_SLIDER_STEPS), THEATER_OBJECT_SCALE_MAX_PERCENT);
  assert.ok(theaterScaleFromSliderValue(500) > 200);
  assert.ok(theaterScaleFromSliderValue(500) < 250);
  assert.ok(theaterScaleFromSliderValue(1) < 11, "The first slider step should remain very fine");
});

test("the logarithmic slider round-trips representative theater sizes", () => {
  for (const size of [10, 25, 100, 800, 2000, 5000]) {
    const restored = theaterScaleFromSliderValue(theaterScaleToSliderValue(size));
    assert.ok(Math.abs(restored - size) <= Math.max(2, size * 0.01));
  }
});
