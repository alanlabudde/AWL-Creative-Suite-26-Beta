import assert from "node:assert/strict";
import test from "node:test";
import { getInstrumentPreset, INSTRUMENT_PRESETS } from "./presets";

test("ships ten unique musical presets with bounded synthesis controls", () => {
  assert.equal(INSTRUMENT_PRESETS.length, 10);
  assert.equal(new Set(INSTRUMENT_PRESETS.map((preset) => preset.id)).size, 10);
  assert.deepEqual(
    INSTRUMENT_PRESETS.map((preset) => preset.name),
    [
      "Airy Flute",
      "Hollow Clarinet",
      "Oboe",
      "Trombone",
      "Tuba",
      "Standup Bass",
      "Crystal Bowl",
      "Bassoon",
      "Muted Trumpet",
      "Theremin / Sine Vox",
    ],
  );
  for (const preset of INSTRUMENT_PRESETS) {
    assert.ok(preset.defaultFrequency > 20 && preset.defaultFrequency < 20000);
    assert.ok(preset.envelope.attackSeconds > 0);
    assert.ok(preset.envelope.releaseSeconds > 0);
    assert.ok(preset.filter.cutoffHz > 0);
    assert.ok(preset.partials.every((partial) => partial.ratio > 0 && partial.gain >= 0));
  }
  assert.equal(getInstrumentPreset("crystal-bowl")?.partials[0]?.ratio, 2.71);
});
