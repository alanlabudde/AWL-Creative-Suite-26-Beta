import assert from "node:assert/strict";
import test from "node:test";
import { getNuclearSmokeSize, shouldIgniteTailSmoke } from "./tailSmokeControl.ts";
import { MURMURATION_MAX_TRAIL_DOT_SIZE } from "./riverMurmuration.ts";

test("entering Nuclear or a vertical boost ignites smoke, not every active frame", () => {
  assert.equal(shouldIgniteTailSmoke(false, true, false, false), true);
  assert.equal(shouldIgniteTailSmoke(false, false, false, true), true);
  assert.equal(shouldIgniteTailSmoke(true, true, false, true), true);
  // Manual extinguishing must remain off during an unchanged Nuclear/vertical state.
  assert.equal(shouldIgniteTailSmoke(true, true, false, false), false);
  assert.equal(shouldIgniteTailSmoke(true, true, true, true), false);
  assert.equal(shouldIgniteTailSmoke(true, false, true, false), false);
  assert.equal(shouldIgniteTailSmoke(false, false, false, false), false);
});

test("Nuclear smoke reaches maximum size climbing straight up, not level or diving", () => {
  const selectedSize = 0.85;
  assert.equal(getNuclearSmokeSize(selectedSize, 1, true), MURMURATION_MAX_TRAIL_DOT_SIZE);
  assert.equal(getNuclearSmokeSize(selectedSize, 0.98, true), MURMURATION_MAX_TRAIL_DOT_SIZE);
  assert.equal(getNuclearSmokeSize(selectedSize, 0, true), selectedSize);
  assert.equal(getNuclearSmokeSize(selectedSize, -1, true), selectedSize);
  assert.equal(getNuclearSmokeSize(selectedSize, 1, false), selectedSize);
  const gradual = [0, .2, .4, .6, .8, 1].map(y => getNuclearSmokeSize(selectedSize, y, true));
  assert.deepEqual([...gradual].sort((a, b) => a - b), gradual);
  assert.equal(selectedSize, 0.85);
});

test("smoke sizing stays finite and bounded for invalid or extreme inputs", () => {
  assert.equal(getNuclearSmokeSize(NaN, NaN, true), .85);
  assert.equal(getNuclearSmokeSize(100, 1, true), MURMURATION_MAX_TRAIL_DOT_SIZE);
  assert.equal(getNuclearSmokeSize(.2, NaN, true), .2);
});
