import assert from "node:assert/strict";
import test from "node:test";
import { DEFAULT_VOICE_PARAMETERS } from "./types";
import { VOICE_PRESETS } from "./presets";

test("default SAMMY has minimum Speed and low-near-minimum Pitch", () => {
  assert.equal(DEFAULT_VOICE_PARAMETERS.speed, 0.55);
  assert.equal(VOICE_PRESETS.find(preset => preset.id === "sammy")?.parameters.speed, 0.55);
  assert.equal(DEFAULT_VOICE_PARAMETERS.pitch, 72);
  assert.equal(VOICE_PRESETS.find(preset => preset.id === "sammy")?.parameters.pitch, 72);
});
