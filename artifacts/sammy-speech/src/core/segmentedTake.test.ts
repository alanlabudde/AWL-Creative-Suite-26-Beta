import assert from "node:assert/strict";
import test from "node:test";
import { sammyEngine } from "./engine";
import { renderWithKlattsch } from "./klattschRenderer";
import { DEFAULT_VOICE_PARAMETERS, type PhonemeToken } from "./types";
import { legalOnset, syllabifyPhones } from "./syllabifier";
import { articulationAt, articulationCurve, createSegmentedTake, intervalDistance, regionWeight } from "./segmentedTake";
import { remainingPhonePlan, shortHoldAcceleration } from "./performanceTiming";
import { TakeReadiness } from "./takeReadiness";

const values = { ...DEFAULT_VOICE_PARAMETERS };
const phones = (...ids: string[]): PhonemeToken[] => ids.map(id => ({ id, durationMs: 100, sustainable: ["AA", "IY", "AY"].includes(id), wordIndex: 0 }));

test("maximal onset keeps TR, SPL and single diphthongs intact", () => {
  assert.equal(legalOnset(["S", "P", "L"]), true);
  assert.equal(legalOnset(["NG"]), false);
  assert.equal(legalOnset(["R", "T"]), false);
  const input = phones("AA", "T", "R", "IY", "T", "S");
  const result = syllabifyPhones(input);
  assert.deepEqual(result.map(s => [s.startPhone, s.endPhone, s.nucleusPhone]), [[0, 1, 0], [1, 6, 3]]);
  assert.equal(syllabifyPhones(phones("L", "AY", "T")).length, 1);
  assert.deepEqual(input.map(p => p.id), ["AA", "T", "R", "IY", "T", "S"]);
});

test("syllabification respects adjacent vowel hiatus, word boundaries, pauses and consonant-only units", () => {
  assert.equal(syllabifyPhones(phones("IY", "AA")).length, 2);
  const input = [...phones("AA", "S"), ...phones("T", "R", "IY").map(p => ({ ...p, wordIndex: 1 }))];
  assert.deepEqual(syllabifyPhones(input).map(s => [s.startPhone, s.endPhone]), [[0, 2], [2, 5]]);
  const paused = phones("S", "T", "PAU", "L", "AY", "T");
  const groups = syllabifyPhones(paused);
  assert.equal(groups[0].nucleusPhone, null);
  assert.deepEqual(groups.map(s => [s.startPhone, s.endPhone]), [[0, 2], [3, 6]]);
});

for (const engine of ["klattsch", "sammy"] as const) {
  test(`${engine}: take uses exact phone samples, document offsets and syllable boundaries without altering pronunciation`, () => {
    const mapping = sammyEngine.mapText("pat ... top ... kick ... stop automaton");
    const before = JSON.stringify(mapping.tokens);
    const audio = engine === "klattsch" ? renderWithKlattsch(mapping.tokens, values) : sammyEngine.render(mapping.tokens, values);
    const spans = mapping.wordSpans!.map(s => ({ ...s, start: s.start + 37, end: s.end + 37 }));
    const take = createSegmentedTake(audio, mapping.tokens, spans);
    assert.equal(take.words.length, 5);
    assert.ok(take.syllables.length > take.words.length);
    assert.equal(take.words[0].textStart, 37);
    assert.equal(JSON.stringify(mapping.tokens), before);
    for (const word of take.words) {
      const first = take.phones.find(p => p.phoneIndex === word.startPhone)!;
      const last = take.phones.find(p => p.phoneIndex === word.endPhone - 1)!;
      assert.equal(word.startSample, first.startSample);
      assert.equal(word.endSample, last.endSample);
      assert.ok(word.endSample <= audio.samples.length);
      assert.ok(word.vowelCoreRange && word.vowelCoreRange.endSample > word.vowelCoreRange.startSample);
      assert.ok(take.syllables.filter(s => s.wordIndex === word.wordIndex).every(s => s.startPhone >= word.startPhone && s.endPhone <= word.endPhone));
    }
  });
}

test("signed distance is exact and its smooth region weights are bounded", () => {
  const region = { startSample: 20, endSample: 60 };
  assert.equal(intervalDistance(10, region), 10);
  assert.equal(intervalDistance(40, region), -20);
  assert.equal(intervalDistance(75, region), 15);
  assert.equal(regionWeight(20, region, 5), 0);
  assert.equal(regionWeight(40, region, 5), 1);
  assert.equal(regionWeight(19, region, 5), 0);
});

test("SDF articulation actually suppresses stop closures, emphasizes vowel cores, and leaves release to a separate channel", () => {
  const mapping = sammyEngine.mapText("pat");
  const take = createSegmentedTake(renderWithKlattsch(mapping.tokens, values), mapping.tokens, mapping.wordSpans);
  const unit = take.words[0], stop = take.phones[0], core = unit.vowelCoreRange!;
  const closure = stop.startSample + Math.round((stop.endSample - stop.startSample) * 0.3);
  assert.ok(articulationAt(take, unit, closure) < 0.4);
  assert.ok(articulationAt(take, unit, (core.startSample + core.endSample) / 2) > 0.95);
  assert.ok(articulationAt(take, unit, unit.endSample) > 0);
  const curve = articulationCurve(take, unit);
  assert.ok(curve.every(p => p.level >= 0 && p.level <= 1));
  assert.equal(curve.at(-1)?.timeSeconds, (unit.endSample - unit.startSample) / take.audio.sampleRate);
  assert.ok(curve.length <= Math.ceil((unit.endSample - unit.startSample) / take.audio.sampleRate / 0.005) + 2);
});

test("60/250/900 ms holds produce bounded acceleration from hold length, not inter-key gap", () => {
  assert.ok(shortHoldAcceleration(0.06, 0.65) > shortHoldAcceleration(0.25, 0.65));
  assert.equal(shortHoldAcceleration(0.9, 0.65), 1);
  assert.equal(shortHoldAcceleration(-1, 0.65), 1.6);
  assert.equal(shortHoldAcceleration(0.65, 0.65), 1);
  assert.equal(shortHoldAcceleration(0, 0), 1);
});

test("remaining-phone plans preserve pitch, speed vowels up, and finish stops before switching audio", () => {
  const input = phones("P", "AA", "T");
  const take = createSegmentedTake(renderWithKlattsch(input, values), input);
  const stop = take.phones[0], vowel = take.phones[1];
  const insideStop = stop.startSample + 10;
  const fromStop = remainingPhonePlan(take, insideStop, 0.06, values, true);
  assert.ok(fromStop.waitSeconds > 0);
  assert.equal(fromStop.tokens[0].id, "AA");
  const sample = (vowel.startSample + vowel.endSample) / 2;
  const slow = remainingPhonePlan(take, sample, 0.9, values, true);
  const fast = remainingPhonePlan(take, sample, 0.06, values, true);
  assert.ok(fast.tokens[0].durationMs < slow.tokens[0].durationMs);
  assert.equal(fast.tokens.at(-1)?.durationMs, slow.tokens.at(-1)?.durationMs);
  assert.equal(values.pitch, DEFAULT_VOICE_PARAMETERS.pitch);
});

test("waveform readiness cancels replaced takes and ignores stale ready callbacks", async () => {
  const gate = new TakeReadiness();
  const old = gate.wait(7);
  const current = gate.wait(8);
  assert.equal(await old, false);
  gate.ready(7);
  gate.ready(8);
  assert.equal(await current, true);
  const cancelled = gate.wait(9);
  gate.cancel();
  assert.equal(await cancelled, false);
});
