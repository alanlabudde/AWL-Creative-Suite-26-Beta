import assert from "node:assert/strict";
import test from "node:test";
import { sammyEngine } from "./engine";
import { renderWithKlattsch } from "./klattschRenderer";
import { DEFAULT_VOICE_PARAMETERS } from "./types";
import { createSegmentedTake } from "./segmentedTake";
import {
  heldPerformanceWaveform,
  releasedPerformanceWaveform,
  retunedHeldPerformanceWaveform,
} from "./performedWaveform";
import { remainingPhonePlan } from "./performanceTiming";

test("performed waveform extends the actual vowel and replaces unplayed audio without resizing the zoom/history", () => {
  const mapping = sammyEngine.mapText("pat");
  const original = createSegmentedTake(renderWithKlattsch(mapping.tokens, DEFAULT_VOICE_PARAMETERS), mapping.tokens, mapping.wordSpans);
  const nucleus = original.tokens[original.words[0].nucleusPhone!];
  const vowel = renderWithKlattsch([{ ...nucleus, wordStart: false, durationMs: 4100 }], DEFAULT_VOICE_PARAMETERS);
  const held = heldPerformanceWaveform(original, vowel);
  assert.ok(held.audio.samples.length > original.audio.samples.length);
  assert.ok(held.words[0].vowelCoreRange!.endSample > original.words[0].endSample);
  const cut = Math.round(original.audio.sampleRate * 0.4);
  const plan = remainingPhonePlan(original, original.words[0].vowelCoreRange!.startSample + 5, 0.06, DEFAULT_VOICE_PARAMETERS, true);
  const suffix = renderWithKlattsch(plan.tokens, DEFAULT_VOICE_PARAMETERS);
  const released = releasedPerformanceWaveform(held, original, suffix, plan.firstPhone, cut);
  assert.ok(released.audio.samples.length < held.audio.samples.length);
  assert.deepEqual(released.audio.samples.slice(0, cut), held.audio.samples.slice(0, cut));
  assert.ok(released.words[0].endSample < held.words[0].endSample);
  for (const phone of suffix.phoneTimings!.filter(p => p.phoneIndex >= 0)) {
    const displayed = released.phones.find(p => p.phoneIndex === phone.phoneIndex + plan.firstPhone)!;
    assert.equal(displayed.endSample, cut + phone.endSample);
    if (phone.phoneIndex > 0) assert.equal(displayed.startSample, cut + phone.startSample);
  }
  // Outside its de-click envelopes, the displayed suffix is the exact audio
  // buffer scheduled on release, rather than a stretched source illustration.
  const inside = Math.round(original.audio.sampleRate * 0.02);
  assert.equal(released.audio.samples[cut + inside], suffix.samples[inside]);
});

test("pitch retuning preserves performed audio history and shows the new rendered vowel suffix", () => {
  const mapping = sammyEngine.mapText("pat");
  const original = createSegmentedTake(renderWithKlattsch(mapping.tokens, DEFAULT_VOICE_PARAMETERS), mapping.tokens, mapping.wordSpans);
  const nucleus = original.tokens[original.words[0].nucleusPhone!];
  const heldVowel = renderWithKlattsch(
    [{ ...nucleus, wordStart: false, durationMs: 4100 }],
    { ...DEFAULT_VOICE_PARAMETERS, pitch: 110 },
    { musicalPitch: true },
  );
  const newVowel = renderWithKlattsch(
    [{ ...nucleus, wordStart: false, durationMs: 4100 }],
    { ...DEFAULT_VOICE_PARAMETERS, pitch: 220 },
    { musicalPitch: true },
  );
  const held = heldPerformanceWaveform(original, heldVowel);
  const cut = original.words[0].vowelCoreRange!.endSample + Math.round(original.audio.sampleRate * 0.1);
  const retuned = retunedHeldPerformanceWaveform(held, original, newVowel, cut);
  assert.deepEqual(retuned.audio.samples.slice(0, cut), held.audio.samples.slice(0, cut));
  assert.notDeepEqual(
    retuned.audio.samples.slice(cut + 512, cut + 768),
    held.audio.samples.slice(cut + 512, cut + 768),
  );
  assert.deepEqual(retuned.phones.map(phone => [phone.phoneIndex, phone.startSample, phone.endSample]),
    held.phones.map(phone => [phone.phoneIndex, phone.startSample, phone.endSample]));
});
