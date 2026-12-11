import assert from "node:assert/strict";
import test from "node:test";
import {
  canShiftKeyboardOctave,
  keyboardFrequencyRange,
  shiftKeyboardNote,
  PET_HIGH_PITCH_WARNING_HZ,
} from "./keyboardPitch";

test("octave shifts transpose note labels and preserve quarter-tone offsets", () => {
  assert.equal(shiftKeyboardNote("C4", 1), "C5");
  assert.equal(shiftKeyboardNote("C#4+0.5", -2), "C#2+0.5");
});

test("keyboard octave range stops before the engine clamps pitches", () => {
  const sampleRate = 44100;
  assert.equal(canShiftKeyboardOctave(-3, -1, sampleRate), false, "The next lower octave would fall below 20 Hz");
  assert.equal(canShiftKeyboardOctave(-2, -1, sampleRate), true);
  assert.equal(canShiftKeyboardOctave(3, 1, sampleRate), true);
  assert.equal(canShiftKeyboardOctave(4, 1, sampleRate), false, "The next upper octave would exceed the pitch limit");
  assert.equal(canShiftKeyboardOctave(4, -1, sampleRate), true);
  const upperRange = keyboardFrequencyRange(4, sampleRate);
  assert.ok(upperRange.maxHz >= PET_HIGH_PITCH_WARNING_HZ);
  assert.ok(upperRange.maxHz <= upperRange.maxAllowedHz);
});

test("octave limit follows the actual audio sample rate", () => {
  assert.equal(canShiftKeyboardOctave(3, 1, 32000), false);
  assert.equal(canShiftKeyboardOctave(2, 1, 32000), true);
});
