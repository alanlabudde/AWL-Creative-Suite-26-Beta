import assert from "node:assert/strict";
import test from "node:test";
import { compileString, FormantSynth } from "klattsch";
import { buildKlattschInput, renderWithKlattsch, wordTimingsFromCompiledSchedule } from "./klattschRenderer";
import { mapEnglishText, parsePhonemeText } from "../phonemes/lexicon";
import { DEFAULT_VOICE_PARAMETERS } from "./types";
import { getTextPlaybackVisual, shiftWordSpans } from "./textPlayback";

test("Klattsch word boundaries use compiled phone times and the renderer's floor-to-sample rule", () => {
  const tokens = [
    { ...parsePhonemeText("P").tokens[0], durationMs: 71.34, wordIndex: 0, wordStart: true },
    { ...parsePhonemeText("AA").tokens[0], durationMs: 127.333, stress: 1, wordIndex: 0 },
    { ...parsePhonemeText("T").tokens[0], durationMs: 61.337, wordIndex: 1, wordStart: true },
    { ...parsePhonemeText("IY").tokens[0], durationMs: 177.333, wordIndex: 1 },
  ];
  const parameters = { ...DEFAULT_VOICE_PARAMETERS, speed: 1.13 };
  const { input } = buildKlattschInput(tokens, parameters);
  const compiled = compileString(input);
  const audio = renderWithKlattsch(tokens, parameters);
  const phones = compiled.phrases.filter((phrase) => phrase.kind === "phoneme");
  const toSample = (ms: number) => Math.floor(ms * audio.sampleRate / 1000);
  assert.deepEqual(audio.wordTimings, [
    { wordIndex: 0, startSample: toSample(phones[0].tStartMs), endSample: toSample(phones[1].tEndMs) },
    { wordIndex: 1, startSample: toSample(phones[2].tStartMs), endSample: toSample(compiled.schedule.at(-1)!.atMs) },
  ]);
  const requestedEnd = Math.round(((tokens[0].durationMs + tokens[1].durationMs) / parameters.speed) * audio.sampleRate / 1000);
  assert.notEqual(audio.wordTimings![0].endSample, requestedEnd);
  assert.ok(audio.wordTimings![0].endSample < audio.wordTimings![1].startSample);
  assert.ok(audio.wordTimings![1].endSample < audio.samples.length);
  const synth = new FormantSynth({ sampleRate: audio.sampleRate, schedule: compiled.schedule });
  const actualEvents = (synth as unknown as { schedule: { atSample: number }[] }).schedule;
  assert.ok(actualEvents.some((event) => event.atSample === audio.wordTimings![1].startSample));
});

test("pat / top / kick / stop highlight at their compiled sample boundaries, including a middle excerpt", () => {
  const text = "pat ... top ... kick ... stop";
  const mapping = mapEnglishText(text);
  const audio = renderWithKlattsch(mapping.tokens, DEFAULT_VOICE_PARAMETERS);
  const session = {
    sourceBaseOffset: 15,
    sourceEndOffset: 15 + text.length,
    selectedRange: null,
    wordSpans: shiftWordSpans(mapping.wordSpans, 15),
  };
  assert.equal(audio.wordTimings!.length, 4);
  audio.wordTimings!.forEach((timing, index) => {
    const span = session.wordSpans.find((word) => word.wordIndex === timing.wordIndex)!;
    assert.deepEqual(getTextPlaybackVisual(session, audio, timing.startSample)?.activeWord, {
      start: span.start,
      end: span.end,
    });
    assert.equal(getTextPlaybackVisual(session, audio, timing.endSample)?.activeWord, null);
    assert.ok(timing.startSample >= 0 && timing.endSample > timing.startSample);
    assert.ok(timing.endSample <= audio.samples.length);
    if (index) assert.ok(audio.wordTimings![index - 1].endSample <= timing.startSample);
  });
});

test("musical pitch changes alter the rendered voice without moving compiled phrase timing", () => {
  const tokens = mapEnglishText("pat ... top").tokens;
  const lower = renderWithKlattsch(tokens, { ...DEFAULT_VOICE_PARAMETERS, pitch: 110 }, { musicalPitch: true });
  const higher = renderWithKlattsch(tokens, { ...DEFAULT_VOICE_PARAMETERS, pitch: 220 }, { musicalPitch: true });
  const glide = renderWithKlattsch(tokens, { ...DEFAULT_VOICE_PARAMETERS, pitch: 220 }, {
    musicalPitch: true,
    pitchRamp: { fromHz: 110, toHz: 220, durationMs: 120 },
  });
  assert.equal(higher.samples.length, lower.samples.length);
  assert.deepEqual(higher.wordTimings, lower.wordTimings);
  assert.equal(glide.samples.length, lower.samples.length);
  assert.deepEqual(glide.wordTimings, lower.wordTimings);
  const vowel = lower.phoneTimings!.find((phone) => phone.id === "AE")!;
  const voicedStart = vowel.startSample + Math.round(lower.sampleRate * 0.01);
  assert.notDeepEqual(
    higher.samples.slice(voicedStart, voicedStart + 256),
    lower.samples.slice(voicedStart, voicedStart + 256),
  );
  assert.notDeepEqual(
    glide.samples.slice(voicedStart, voicedStart + 256),
    higher.samples.slice(voicedStart, voicedStart + 256),
  );
});

test("a changed compiler phone sequence fails explicitly instead of silently misaligning lyrics", () => {
  assert.throws(() => wordTimingsFromCompiledSchedule(
    [0], ["P"], [{ kind: "phoneme", phoneme: "T", tStartMs: 0, tEndMs: 100 }],
    [{ atMs: 100 }], 44_100, 10_000,
  ), /phone order changed/);
});
