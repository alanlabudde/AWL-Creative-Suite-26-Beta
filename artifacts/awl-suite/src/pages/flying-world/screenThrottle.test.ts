import assert from "node:assert/strict";
import test from "node:test";
import {
  getScreenThrottlePercentAtY,
  getUltraNuclearAccelerationMultiplier,
  getUltraNuclearSpeedCap,
  isAirspeedControlTap,
  MAX_ULTRA_NUCLEAR_LEVEL,
  nextUltraNuclearLevel,
  nextScreenThrottleStep,
} from "./screenThrottle.ts";

test("the upper-left airspeed control hotspot works without HUD graphics", () => {
  assert.equal(isAirspeedControlTap(30, 55, 390), true);
  assert.equal(isAirspeedControlTap(220, 55, 390), true);
  assert.equal(isAirspeedControlTap(250, 55, 390), false);
  assert.equal(isAirspeedControlTap(30, 90, 390), false);
});

test("left-screen throttle uses fixed screen height, clamped from full to idle", () => {
  assert.equal(getScreenThrottlePercentAtY(0, 800), 100);
  assert.equal(getScreenThrottlePercentAtY(200, 800), 75);
  assert.equal(getScreenThrottlePercentAtY(400, 800), 50);
  assert.equal(getScreenThrottlePercentAtY(800, 800), 0);
  assert.equal(getScreenThrottlePercentAtY(900, 800), 0);
  assert.equal(getScreenThrottlePercentAtY(-50, 800), 100);
});

test("airspeed taps increase throttle by ten points and stop at maximum", () => {
  assert.equal(nextScreenThrottleStep(0), 10);
  assert.equal(nextScreenThrottleStep(10), 20);
  assert.equal(nextScreenThrottleStep(53), 60);
  assert.equal(nextScreenThrottleStep(99), 100);
  assert.equal(nextScreenThrottleStep(100), 100);
});

test("ultra-nuclear taps climb through bounded speed stages past Mach 1", () => {
  assert.equal(MAX_ULTRA_NUCLEAR_LEVEL, 6);
  assert.equal(nextUltraNuclearLevel(0), 1);
  assert.equal(nextUltraNuclearLevel(5), 6);
  assert.equal(nextUltraNuclearLevel(6), 6);
  assert.equal(getUltraNuclearSpeedCap(0), null);
  assert.equal(getUltraNuclearSpeedCap(1), 180);
  assert.equal(getUltraNuclearSpeedCap(5), 343);
  assert.equal(getUltraNuclearSpeedCap(6), 400);
  assert.equal(getUltraNuclearSpeedCap(99), 400);
  assert.equal(getUltraNuclearAccelerationMultiplier(0), 1);
  assert.equal(getUltraNuclearAccelerationMultiplier(3), 1.6);
  assert.equal(getUltraNuclearAccelerationMultiplier(6), 2.2);
});
