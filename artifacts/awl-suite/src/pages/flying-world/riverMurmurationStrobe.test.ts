import assert from "node:assert/strict";
import test from "node:test";
import {
  getMurmurationStrobeState,
  MURMURATION_STROBE_PERIOD_SECONDS,
} from "./riverMurmurationStrobe.ts";

test("parent strobe follows the tail cadence: black, white, then base color", () => {
  assert.equal(getMurmurationStrobeState(0.03), "black");
  assert.equal(getMurmurationStrobeState(0.1), "base");
  assert.equal(getMurmurationStrobeState(0.2), "white");
  assert.equal(getMurmurationStrobeState(0.5), "base");
});

test("parent strobe repeats on the tail's 1.2 second cycle", () => {
  assert.equal(getMurmurationStrobeState(MURMURATION_STROBE_PERIOD_SECONDS + 0.03), "black");
  assert.equal(getMurmurationStrobeState(MURMURATION_STROBE_PERIOD_SECONDS + 0.2), "white");
  assert.equal(getMurmurationStrobeState(Number.NaN), "black");
});
