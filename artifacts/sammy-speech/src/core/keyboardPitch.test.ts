import assert from "node:assert/strict";
import test from "node:test";
import {
  clampPitchBendSemitones,
  interpolatePitchHz,
  midiToFrequencyHz,
  resolveKeyboardPitch,
  snapPitchBendSemitones,
} from "./keyboardPitch";

test("the spring-return wheel preserves continuous fractional bends within its range", () => {
  assert.equal(clampPitchBendSemitones(1.37), 1.37);
  assert.equal(clampPitchBendSemitones(-8.625), -8.625);
  assert.equal(clampPitchBendSemitones(14), 12);
  assert.equal(clampPitchBendSemitones(-14), -12);
  assert.equal(clampPitchBendSemitones(Number.NaN), 0);
});

test("pitch bend clamps to one octave and snaps near named bands", () => {
  assert.equal(snapPitchBendSemitones(14), 12);
  assert.equal(snapPitchBendSemitones(-14), -12);
  assert.equal(snapPitchBendSemitones(0.1), 0);
  assert.equal(snapPitchBendSemitones(1.2), 1);
  assert.equal(snapPitchBendSemitones(1.2, 12, false), 1.2);
  assert.equal(snapPitchBendSemitones(-6.9), -7);
  assert.equal(snapPitchBendSemitones(0.5), 0.5);
});

test("MIDI pitch conversion supports fractional semitones", () => {
  assert.equal(midiToFrequencyHz(69), 440);
  assert.ok(Math.abs(midiToFrequencyHz(69.5) - 452.892984) < 0.001);
});

test("Portamento preserves fractional pitch while Glissando rounds to semitones", () => {
  const base = { baseMidi: 60, bendSemitones: 1.4, glideMs: 180, snapBands: false };
  assert.deepEqual(resolveKeyboardPitch({ ...base, mode: "portamento" }), {
    targetMidi: 61.4,
    frequencyHz: midiToFrequencyHz(61.4),
    glideSeconds: 0.18,
  });
  assert.deepEqual(resolveKeyboardPitch({ ...base, mode: "glissando" }), {
    targetMidi: 61,
    frequencyHz: midiToFrequencyHz(61),
    glideSeconds: 0,
  });
});

test("pitch ramp is logarithmic and reaches the exact target without duration changes", () => {
  const ramp = { fromHz: 110, toHz: 220, durationMs: 200 };
  assert.equal(interpolatePitchHz(ramp, 0), 110);
  assert.ok(Math.abs(interpolatePitchHz(ramp, 100) - 155.563492) < 0.001);
  assert.equal(interpolatePitchHz(ramp, 200), 220);
  assert.equal(interpolatePitchHz(ramp, 800), 220);
  const delayed = { ...ramp, delayMs: 80 };
  assert.equal(interpolatePitchHz(delayed, 80), 110);
  assert.ok(Math.abs(interpolatePitchHz(delayed, 180) - 155.563492) < 0.001);
  assert.equal(interpolatePitchHz(delayed, 280), 220);
});
