import assert from "node:assert/strict";
import test from "node:test";
import { mapEnglishText, parsePhonemeText } from "../phonemes/lexicon";
import { DEFAULT_SAMPLE_RATE, diphthongGlideProgress, renderTokens } from "../dsp/formantSynth";
import { renderWithKlattsch } from "./klattschRenderer";
import { DEFAULT_VOICE_PARAMETERS } from "./types";

test("maps the built-in sample phrase into editable ARPABET tokens", () => {
  const result = mapEnglishText("Hello, people!");

  assert.equal(result.phoneticText, "HH AH L OW PAU P IY P AH L");
  assert.deepEqual(result.warnings, []);
  assert.ok(result.tokens.length > 0);
});

test("SAMMY pitch ramp changes a vowel without changing output length or phone boundaries", () => {
  const tokens = mapEnglishText("pat").tokens;
  const lower = renderTokens(tokens, { ...DEFAULT_VOICE_PARAMETERS, pitch: 110 });
  const ramped = renderTokens(
    tokens,
    { ...DEFAULT_VOICE_PARAMETERS, pitch: 220 },
    DEFAULT_SAMPLE_RATE,
    { fromHz: 110, toHz: 220, durationMs: 120 },
  );
  assert.equal(ramped.samples.length, lower.samples.length);
  assert.deepEqual(ramped.phoneTimings, lower.phoneTimings);
  const vowel = lower.phoneTimings!.find((phone) => phone.id === "AE")!;
  const voicedStart = vowel.startSample + Math.round(lower.sampleRate * 0.01);
  assert.notDeepEqual(
    ramped.samples.slice(voicedStart, voicedStart + 256),
    lower.samples.slice(voicedStart, voicedStart + 256),
  );
});

test("maps the default listening pairs to distinct target phonemes", () => {
  const result = mapEnglishText(
    "Years, ears.\nPat, bat.\nSip, ship.\nFan, van.\nRight, light.",
  );

  assert.deepEqual(result.warnings, []);
  assert.equal(
    result.phoneticText,
    "Y IH R Z PAU IH R Z PAU P AE T PAU B AE T PAU S IH P PAU SH IH P PAU F AE N PAU V AE N PAU R AY T PAU L AY T",
  );
});

test("preserves word starts and lightly stresses content words", () => {
  const result = mapEnglishText("the people");
  const functionWord = result.tokens.filter((token) => token.wordIndex === 0);
  const contentWord = result.tokens.filter((token) => token.wordIndex === 1);
  const theVowel = functionWord.find((token) => token.id === "AH");
  const contentVowel = contentWord.find((token) => token.id === "IY");

  assert.equal(functionWord[0]?.wordStart, true);
  assert.equal(contentWord[0]?.wordStart, true);
  assert.ok(theVowel);
  assert.ok(contentVowel);
  assert.ok(theVowel.durationMs < contentVowel.durationMs);
  assert.ok((theVowel.stress ?? 0) < (contentVowel.stress ?? 0));
});

test("uses the known spoken stress in the built-in word hello", () => {
  const result = mapEnglishText("hello");
  const firstVowel = result.tokens.find((token) => token.id === "AH");
  const stressedVowel = result.tokens.find((token) => token.id === "OW");

  assert.ok(firstVowel);
  assert.ok(stressedVowel);
  assert.ok((stressedVowel.stress ?? 0) > (firstVowel.stress ?? 0));
});

test("adds a short audible gap between text-mapped words only", () => {
  const mapped = mapEnglishText("hello people");
  const withoutWordMarkers = mapped.tokens.map(({ wordStart: _wordStart, ...token }) => token);
  const withGap = renderTokens(mapped.tokens).samples.length;
  const noGap = renderTokens(withoutWordMarkers).samples.length;

  assert.equal(withGap - noGap, Math.round(44_100 * 0.022 / DEFAULT_VOICE_PARAMETERS.speed));
});

test("maps source text spans and SAMMY audio timings onto the same word indices", () => {
  const mapped = mapEnglishText("hello people");
  const audio = renderTokens(mapped.tokens);

  assert.deepEqual(mapped.wordSpans?.map(({ wordIndex, start, end }) => ({ wordIndex, start, end })), [
    { wordIndex: 0, start: 0, end: 5 },
    { wordIndex: 1, start: 6, end: 12 },
  ]);
  assert.equal(audio.wordTimings?.length, 2);
  assert.ok(audio.wordTimings![0].endSample <= audio.wordTimings![1].startSample);
  assert.ok(audio.wordTimings!.every((timing) => timing.endSample <= audio.samples.length));
  assert.equal(audio.phoneTimings?.length, mapped.tokens.length);
  assert.ok(audio.phoneTimings!.every((timing) =>
    timing.startSample >= 0
      && timing.endSample > timing.startSample
      && timing.endSample <= audio.samples.length,
  ));
});

test("reports unknown phonemes instead of silently accepting them", () => {
  const result = parsePhonemeText("HH ZZZ AH");

  assert.equal(result.phoneticText, "HH AH");
  assert.deepEqual(result.warnings, ['Unknown phoneme “ZZZ”.']);
});

test("renders deterministic, finite audio with energy", () => {
  const tokens = parsePhonemeText("HH AH L OW").tokens;
  const first = renderTokens(tokens, { seed: 21 });
  const second = renderTokens(tokens, { seed: 21 });

  assert.equal(first.sampleRate, 44_100);
  assert.equal(first.samples.length, second.samples.length);
  assert.deepEqual(first.samples, second.samples);
  assert.ok(first.samples.some((sample) => sample !== 0));
  assert.ok(first.samples.every(Number.isFinite));
});

test("renders SAMMY phonemes through Klattsch into the shared audio format", () => {
  const tokens = mapEnglishText("Hello, people!").tokens;
  const rendered = renderWithKlattsch(tokens, {
    pitch: 115,
    speed: 1,
    mouth: 1,
    throat: 1,
    rasp: 0.08,
    crush: 0,
    seed: 1984,
  });

  assert.equal(rendered.sampleRate, 44_100);
  assert.ok(rendered.samples.length > 0);
  assert.ok(rendered.samples.every(Number.isFinite));
  assert.ok(rendered.samples.some((sample) => Math.abs(sample) > 0.001));
  assert.equal(rendered.wordTimings?.length, 2);
  assert.ok(rendered.wordTimings!.every((timing) => timing.endSample <= rendered.samples.length));
});

test("trims only Klattsch segment tail silence for held-word playback", () => {
  const tokens = mapEnglishText("light").tokens;
  const parameters = {
    pitch: 196,
    speed: 1,
    mouth: 1,
    throat: 1,
    rasp: 0.08,
    crush: 0,
    seed: 1984,
  };
  const full = renderWithKlattsch(tokens, parameters);
  const segment = renderWithKlattsch(tokens, parameters, { trimTrailingSilence: true });

  assert.ok(segment.samples.length < full.samples.length);
  assert.ok(segment.samples.some((sample) => Math.abs(sample) > 0.001));
});

test("keeps stop closure quiet and places a crisp burst at release", () => {
  const samples = renderTokens(parsePhonemeText("P").tokens).samples;
  const closure = samples.subarray(0, Math.floor(samples.length * 0.75));
  const burst = samples.subarray(Math.floor(samples.length * 0.92));
  const rms = (values: Float32Array) =>
    Math.sqrt(values.reduce((sum, value) => sum + value * value, 0) / Math.max(1, values.length));

  assert.equal(rms(closure), 0);
  assert.ok(rms(burst) > 0.001);
});

test("gives sibilants more high-frequency energy than soft fricatives", () => {
  const render = (id: string) => renderTokens(parsePhonemeText(id).tokens, { seed: 42 }).samples;
  const highFrequencyRatio = (samples: Float32Array) => {
    let totalEnergy = 0;
    let differenceEnergy = 0;
    for (let index = 1; index < samples.length; index++) {
      totalEnergy += samples[index] * samples[index];
      const difference = samples[index] - samples[index - 1];
      differenceEnergy += difference * difference;
    }
    return differenceEnergy / Math.max(totalEnergy, 1e-12);
  };

  assert.ok(highFrequencyRatio(render("S")) > highFrequencyRatio(render("F")));
});

test("holds a diphthong start, then smoothly reaches its ending target", () => {
  assert.equal(diphthongGlideProgress(0.1), 0);
  assert.equal(diphthongGlideProgress(0.18), 0);
  assert.ok(diphthongGlideProgress(0.6) > 0);
  assert.ok(diphthongGlideProgress(0.6) < 1);
  assert.equal(diphthongGlideProgress(1), 1);
});

test("renders all five moving vowels as finite, bounded audio", () => {
  for (const id of ["AY", "AW", "EY", "OW", "OY"]) {
    const samples = renderTokens(parsePhonemeText(id).tokens, { seed: 42 }).samples;
    assert.ok(samples.every((sample) => Number.isFinite(sample) && Math.abs(sample) <= 1), id);
    assert.ok(samples.some((sample) => Math.abs(sample) > 0.001), `${id} should be audible`);
  }
});

test("renders the supported English fricatives with finite, audible output", () => {
  for (const id of ["F", "V", "TH", "DH", "S", "Z", "SH", "ZH", "HH"]) {
    const samples = renderTokens(parsePhonemeText(id).tokens, { seed: 19 }).samples;
    assert.ok(samples.some((sample) => Math.abs(sample) > 1e-6), `${id} should produce sound`);
    assert.ok(samples.every(Number.isFinite), `${id} should remain finite`);
  }
});

test("speed changes the requested render duration", () => {
  const tokens = parsePhonemeText("AH").tokens;
  const slow = renderTokens(tokens, { speed: 0.5 });
  const fast = renderTokens(tokens, { speed: 2 });

  assert.ok(slow.samples.length > fast.samples.length * 3);
});

test("rejects an invalid sample rate", () => {
  assert.throws(() => renderTokens([], {}, 7_999), RangeError);
});
