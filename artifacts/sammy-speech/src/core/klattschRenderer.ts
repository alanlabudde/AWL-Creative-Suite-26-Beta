import { compileString, FormantSynth, PHONEME_KEYS } from "klattsch";
import { interpolatePitchHz, type PitchRamp } from "./keyboardPitch";
import type {
  PhonemeToken,
  RenderedAudio,
  VoiceParameters,
  WordAudioTiming,
  PhoneAudioTiming,
} from "./types";

const SAMPLE_RATE = 44_100;
const KLATTSCH_PHONEMES = new Set(PHONEME_KEYS);

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

export function buildKlattschInput(
  tokens: PhonemeToken[],
  parameters: VoiceParameters,
): { input: string; phoneWordIndexes: Array<number | undefined>; phoneIds: string[]; phraseTokenIndices: Array<number | null> } {
  const parts: string[] = [];
  const phoneWordIndexes: Array<number | undefined> = [];
  const phoneIds: string[] = [];
  const phraseTokenIndices: Array<number | null> = [];

  for (let index = 0; index < tokens.length; index++) {
    const token = tokens[index];
    const durationMs = Math.max(18, token.durationMs / parameters.speed);
    if (token.wordStart && index > 0 && tokens[index - 1].id !== "PAU") {
      const wordGapMs = 22 / parameters.speed;
      parts.push(`p=${wordGapMs.toFixed(2)}`);
      phraseTokenIndices.push(null);
    }

    if (token.id === "PAU") {
      parts.push(`p=${Math.round(durationMs)}`);
      phraseTokenIndices.push(index);
      continue;
    }

    const phoneme = token.id.toUpperCase();
    if (!KLATTSCH_PHONEMES.has(phoneme)) {
      throw new Error(`Klattsch does not support the SAMᵉ phoneme “${phoneme}”.`);
    }

    const stressed = (token.stress ?? 0) >= 1;
    const rateMs = durationMs / (stressed ? 1.5 : 1);
    parts.push(`r=${rateMs.toFixed(2)}`, `${phoneme}${stressed ? "!" : ""}`);
    phoneWordIndexes.push(token.wordIndex);
    phoneIds.push(phoneme);
    phraseTokenIndices.push(index);
  }

  return {
    input: parts.join(" "),
    phoneWordIndexes,
    phoneIds,
    phraseTokenIndices,
  };
}

interface CompiledPhraseTiming {
  kind: string;
  phoneme?: string | null;
  tStartMs: number;
  tEndMs: number;
}

interface CompiledScheduleEvent {
  atMs: number;
}

export function wordTimingsFromCompiledSchedule(
  phoneWordIndexes: Array<number | undefined>,
  phoneIds: string[],
  phrases: CompiledPhraseTiming[],
  schedule: CompiledScheduleEvent[],
  sampleRate: number,
  sampleCount: number,
): WordAudioTiming[] {
  const phonePhrases = phrases.filter((phrase) => phrase.kind === "phoneme");
  if (phonePhrases.length !== phoneWordIndexes.length || phoneIds.length !== phonePhrases.length) {
    throw new Error("Klattsch's compiled phrase list did not preserve the input phone sequence.");
  }

  const wordBounds = new Map<number, { startMs: number; endMs: number }>();
  phonePhrases.forEach((phrase, index) => {
    if (phrase.phoneme?.toUpperCase() !== phoneIds[index]) {
      throw new Error(`Klattsch's compiled phone order changed at phone ${index + 1}.`);
    }
    const wordIndex = phoneWordIndexes[index];
    if (wordIndex === undefined) return;

    // Klattsch extends its final phrase through the fade tail for UI display.
    // The final schedule event is the actual start of that final silence.
    const isFinalCompiledPhrase = phrases.at(-1) === phrase;
    const endMs = isFinalCompiledPhrase
      ? schedule.at(-1)?.atMs ?? phrase.tEndMs
      : phrase.tEndMs;
    const previous = wordBounds.get(wordIndex);
    wordBounds.set(wordIndex, previous
      ? {
        startMs: Math.min(previous.startMs, phrase.tStartMs),
        endMs: Math.max(previous.endMs, endMs),
      }
      : { startMs: phrase.tStartMs, endMs });
  });

  const toSample = (milliseconds: number) => Math.max(
    0,
    Math.min(sampleCount, Math.floor(milliseconds * sampleRate / 1000)),
  );
  return Array.from(wordBounds, ([wordIndex, bounds]) => ({
    wordIndex,
    startSample: toSample(bounds.startMs),
    endSample: toSample(bounds.endMs),
  })).sort((left, right) => left.startSample - right.startSample);
}

export function renderWithKlattsch(
  tokens: PhonemeToken[],
  parameters: VoiceParameters,
  options: { trimTrailingSilence?: boolean; musicalPitch?: boolean; pitchRamp?: PitchRamp } = {},
): RenderedAudio {
  const { input, phoneWordIndexes, phoneIds, phraseTokenIndices } = buildKlattschInput(tokens, parameters);
  if (!input.trim()) return { samples: new Float32Array(), sampleRate: SAMPLE_RATE };

  const compiled = compileString(input, {
    baseF0: clamp(parameters.pitch, options.musicalPitch ? 35 : 60, options.musicalPitch ? 2000 : 260),
    rate: 110,
    aspiration: clamp(parameters.rasp * 0.22, 0, 0.22),
    tilt: clamp(parameters.rasp * 0.16, 0, 0.16),
    effort: clamp(0.5 + parameters.rasp * 0.2, 0, 1),
  });
  if (compiled.warnings.length > 0) {
    throw new Error(`Klattsch could not compile the speech: ${compiled.warnings.join("; ")}`);
  }

  const frequencyScale = Math.pow(parameters.mouth, 1.12) * Math.pow(parameters.throat, 0.18);
  const schedule = compiled.schedule.map((event) => {
    const target = { ...event.target };
    if (options.pitchRamp && target.F0 !== undefined) {
      target.F0 = interpolatePitchHz(options.pitchRamp, event.atMs);
    }
    for (const key of ["F1", "F2", "F3"] as const) {
      if (target[key] !== undefined) target[key] *= frequencyScale;
    }
    for (const key of ["BW1", "BW2", "BW3"] as const) {
      if (target[key] !== undefined) target[key] /= parameters.throat;
    }
    return { ...event, target };
  });
  let renderedSchedule = schedule;
  if (options.pitchRamp && schedule.length) {
    const frames: typeof schedule = [];
    const intervalMs = 5;
    const durationMs = Math.max(0, Math.min(600, options.pitchRamp.durationMs));
    const delayMs = Math.max(0, Math.min(1000, options.pitchRamp.delayMs ?? 0));
    const rampEndMs = delayMs + durationMs;
    const template = schedule[0];
    for (let atMs = 0; atMs < rampEndMs; atMs += intervalMs) {
      frames.push({
        ...template,
        atMs,
        transitionMs: Math.min(intervalMs, rampEndMs - atMs),
        target: { F0: interpolatePitchHz(options.pitchRamp, atMs) },
      });
    }
    frames.push({
      ...template,
      atMs: rampEndMs,
      transitionMs: intervalMs,
      target: { F0: options.pitchRamp.toHz },
    });
    renderedSchedule = [
      ...schedule.map((event, index) => ({ event, index, generated: false })),
      ...frames.map((event, index) => ({ event, index, generated: true })),
    ]
      .sort((left, right) => left.event.atMs - right.event.atMs
        || Number(left.generated) - Number(right.generated)
        || left.index - right.index)
      .map(({ event }) => event);
  }

  const lastEvent = compiled.schedule.at(-1);
  const endMs = options.trimTrailingSilence && lastEvent
    ? Math.min(compiled.totalMs, lastEvent.atMs + (lastEvent.transitionMs ?? 0) + 12)
    : compiled.totalMs;
  const samples = new Float32Array(Math.ceil(endMs * SAMPLE_RATE / 1000));
  const synth = new FormantSynth({ sampleRate: SAMPLE_RATE, schedule: renderedSchedule });
  synth.process(samples);
  const wordTimings = wordTimingsFromCompiledSchedule(
    phoneWordIndexes,
    phoneIds,
    compiled.phrases,
    compiled.schedule,
    SAMPLE_RATE,
    samples.length,
  );
  if (compiled.phrases.length !== phraseTokenIndices.length) throw new Error("Compiled phone/pause boundaries changed unexpectedly.");
  const toSample = (ms: number) => Math.max(0, Math.min(samples.length, Math.floor(ms * SAMPLE_RATE / 1000)));
  let scheduleCursor = 0;
  const phoneTimings: PhoneAudioTiming[] = compiled.phrases.map((phrase, index) => {
    const tokenIndex = phraseTokenIndices[index];
    const token = tokenIndex === null ? null : tokens[tokenIndex];
    const endMs = index === compiled.phrases.length - 1 ? lastEvent?.atMs ?? phrase.tEndMs : phrase.tEndMs;
    while (scheduleCursor < compiled.schedule.length && compiled.schedule[scheduleCursor].atMs < phrase.tStartMs) scheduleCursor++;
    let burstMs: number | undefined;
    for (let eventIndex = scheduleCursor; eventIndex < compiled.schedule.length; eventIndex++) {
      const event = compiled.schedule[eventIndex];
      if (event.atMs >= endMs) break;
      if (event.atMs > phrase.tStartMs + 2 && ((event.target.A1 ?? 0) + (event.target.A2 ?? 0) + (event.target.A3 ?? 0)) > 0) {
        burstMs = event.atMs;
        break;
      }
    }
    return {
      phoneIndex: tokenIndex ?? -1, id: token?.id ?? "PAU", wordIndex: token?.wordIndex,
      startSample: toSample(phrase.tStartMs), endSample: toSample(endMs),
      burstStartSample: burstMs === undefined ? undefined : toSample(burstMs),
    };
  });
  return {
    samples,
    sampleRate: SAMPLE_RATE,
    wordTimings,
    phoneTimings,
  };
}
