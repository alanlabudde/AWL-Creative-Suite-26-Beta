import { getPhoneme } from "../phonemes/registry";
import { interpolatePitchHz, type PitchRamp } from "../core/keyboardPitch";
import {
  DEFAULT_VOICE_PARAMETERS,
  type FormantBand,
  type PhonemeCategory,
  type PhonemeDefinition,
  type PhonemeToken,
  type PhoneAudioTiming,
  type RenderedAudio,
  type VoiceParameters,
  type WordAudioTiming,
} from "../core/types";

export const DEFAULT_SAMPLE_RATE = 44_100;

function mulberry32(seed: number): () => number {
  let state = seed >>> 0;
  return () => {
    state += 0x6d2b79f5;
    let value = state;
    value = Math.imul(value ^ (value >>> 15), value | 1);
    value ^= value + Math.imul(value ^ (value >>> 7), value | 61);
    return ((value ^ (value >>> 14)) >>> 0) / 4_294_967_296;
  };
}

function clamp(value: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, value));
}

function finiteOr(value: number | undefined, fallback: number): number {
  return value !== undefined && Number.isFinite(value) ? value : fallback;
}

const DIPHTHONG_PATHS: Readonly<Record<string, readonly [string, string]>> = {
  AY: ["AA", "IH"],
  AW: ["AA", "UW"],
  EY: ["EH", "IY"],
  OW: ["AO", "UW"],
  OY: ["AO", "IH"],
};

function smoothStep(value: number): number {
  const t = clamp(value, 0, 1);
  return t * t * (3 - 2 * t);
}

export function diphthongGlideProgress(progress: number): number {
  return smoothStep((clamp(progress, 0, 1) - 0.18) / 0.82);
}

function safeParameters(params: Partial<VoiceParameters>): VoiceParameters {
  return {
    pitch: clamp(finiteOr(params.pitch, DEFAULT_VOICE_PARAMETERS.pitch), 45, 800),
    speed: clamp(finiteOr(params.speed, DEFAULT_VOICE_PARAMETERS.speed), 0.5, 2),
    mouth: clamp(finiteOr(params.mouth, DEFAULT_VOICE_PARAMETERS.mouth), 0.5, 1.5),
    throat: clamp(finiteOr(params.throat, DEFAULT_VOICE_PARAMETERS.throat), 0.5, 1.5),
    rasp: clamp(finiteOr(params.rasp, DEFAULT_VOICE_PARAMETERS.rasp), 0, 1),
    crush: clamp(finiteOr(params.crush, DEFAULT_VOICE_PARAMETERS.crush), 0, 1),
    seed: finiteOr(params.seed, DEFAULT_VOICE_PARAMETERS.seed),
  };
}

function renderPhoneme(
  token: PhonemeToken,
  params: VoiceParameters,
  sampleRate: number,
  random: () => number,
  previous?: PhonemeDefinition,
  next?: PhonemeDefinition,
  pitchRamp?: PitchRamp,
  elapsedMs = 0,
): Float32Array {
  const definition = getPhoneme(token.id);
  if (!definition || definition.category === "pause") {
    return new Float32Array(Math.max(1, Math.round((token.durationMs / params.speed / 1000) * sampleRate)));
  }

  const durationMs = Math.max(18, token.durationMs / params.speed);
  const sampleCount = Math.max(1, Math.round((durationMs / 1000) * sampleRate));
  const output = new Float32Array(sampleCount);
  const filterStates = definition.formants.map(() => ({ y1: 0, y2: 0 }));
  const coefficients = definition.formants.map((formant) =>
    makeResonator(formant, params, sampleRate),
  );
  const diphthongPath = DIPHTHONG_PATHS[definition.id];
  const diphthongStart = diphthongPath
    ? getPhoneme(diphthongPath[0])?.formants.map((formant) =>
        makeResonator(formant, params, sampleRate),
      )
    : undefined;
  const diphthongEnd = diphthongPath
    ? getPhoneme(diphthongPath[1])?.formants.map((formant) =>
        makeResonator(formant, params, sampleRate),
      )
    : undefined;
  const isVowel = definition.category === "vowel" || definition.category === "diphthong";
  const isConsonant = (candidate?: PhonemeDefinition): candidate is PhonemeDefinition =>
    Boolean(candidate && candidate.category !== "pause" &&
      candidate.category !== "vowel" && candidate.category !== "diphthong");
  const onsetCoefficients = isVowel && isConsonant(previous)
    ? previous.formants.map((formant) => makeResonator(formant, params, sampleRate))
    : undefined;
  const offsetCoefficients = isVowel && isConsonant(next)
    ? next.formants.map((formant) => makeResonator(formant, params, sampleRate))
    : undefined;
  const glideSamples = Math.max(1, Math.min(
    Math.round(sampleRate * 0.008),
    Math.round(sampleCount * 0.16),
  ));
  const pitch = params.pitch * (1 + (token.stress ?? 0) * 0.035);
  const pulseWidth = 0.38;
  let phase = 0;
  let heldNoise = 0;
  const holdEvery = 1 + Math.round(params.crush * 22);
  let sampleHoldCounter = 0;
  let previousNoise = 0;
  let highPassState = 0;
  let lowPassState = 0;
  const isFricative = definition.category === "fricative";
  const sibilant = ["S", "Z", "SH", "ZH", "CH", "JH"].includes(definition.id);
  const highPassAlpha = sibilant ? 0.74 : 0.91;
  const lowPassAlpha = sibilant ? 0.76 : 0.55;
  const attackMs = definition.category === "stop" ? 0.35
    : isFricative ? 1.8
      : definition.category === "nasal" || definition.category === "liquid" ? 3.5
        : 5;
  const releaseMs = definition.category === "stop" ? 1.5
    : isFricative ? 3.5
      : definition.category === "nasal" || definition.category === "liquid" ? 5
        : 6;
  const attackSamples = Math.max(1, Math.round(sampleRate * attackMs / 1000));
  const releaseSamples = Math.max(1, Math.round(sampleRate * releaseMs / 1000));
  const stopBurstSamples = Math.min(sampleCount, Math.max(1, Math.round(sampleRate * 0.006)));
  const stopClosureEnd = sampleCount - stopBurstSamples;

  for (let i = 0; i < sampleCount; i++) {
    const currentPitch = pitchRamp
      ? interpolatePitchHz(pitchRamp, elapsedMs + i / sampleRate * 1000) * (1 + (token.stress ?? 0) * 0.035)
      : pitch;
    const period = sampleRate / currentPitch;
    phase += 1;
    if (phase >= period) phase -= period;

    const pulse = definition.voiced
      ? phase / period < pulseWidth
        ? 1
        : -pulseWidth / (1 - pulseWidth)
      : 0;

    if (sampleHoldCounter <= 0) {
      heldNoise = random() * 2 - 1;
      sampleHoldCounter = holdEvery;
    }
    sampleHoldCounter--;

    let shapedNoise = heldNoise;
    if (isFricative) {
      // A high-pass followed by a low-pass keeps sibilants bright but bounded;
      // non-sibilants use a lower, softer band so F/TH/HH do not hiss like S.
      const highPassed = highPassAlpha * (highPassState + heldNoise - previousNoise);
      previousNoise = heldNoise;
      highPassState = highPassed;
      lowPassState += lowPassAlpha * (highPassed - lowPassState);
      shapedNoise = lowPassState * (sibilant ? 1.45 : 0.95);
    }
    const noise = shapedNoise * (definition.noiseMix + params.rasp * (definition.voiced ? 0.22 : 0.08));
    const source = pulse * (1 - definition.noiseMix) + noise;
    let articulatedSource = source;
    if (definition.category === "stop") {
      if (i < stopClosureEnd) {
        articulatedSource = definition.voiced ? pulse * 0.055 : 0;
      } else {
        const burstProgress = (i - stopClosureEnd) / stopBurstSamples;
        const burst = heldNoise * (definition.voiced ? 1.05 : 1.65);
        articulatedSource = burst * Math.exp(-burstProgress * 3.5)
          + (definition.voiced ? pulse * 0.13 : 0);
      }
    }

    let onsetMix = 1;
    let offsetMix = 1;
    if (onsetCoefficients && i < glideSamples) onsetMix = (i + 1) / glideSamples;
    if (offsetCoefficients && sampleCount - 1 - i < glideSamples) {
      offsetMix = (sampleCount - 1 - i) / glideSamples;
    }
    let sum = 0;

    for (let bandIndex = 0; bandIndex < coefficients.length; bandIndex++) {
      const base = diphthongStart?.[bandIndex] ?? coefficients[bandIndex];
      const onset = onsetCoefficients?.[bandIndex];
      const offset = offsetCoefficients?.[bandIndex];
      let a1 = base.a1;
      let a2 = base.a2;
      let inputGain = base.inputGain;
      if (diphthongStart?.[bandIndex] && diphthongEnd?.[bandIndex]) {
        const glideProgress = diphthongGlideProgress(i / Math.max(1, sampleCount - 1));
        const end = diphthongEnd[bandIndex];
        a1 += (end.a1 - a1) * glideProgress;
        a2 += (end.a2 - a2) * glideProgress;
        inputGain += (end.inputGain - inputGain) * glideProgress;
      }
      if (onset && onsetMix < 1) {
        a1 = onset.a1 + (a1 - onset.a1) * onsetMix;
        a2 = onset.a2 + (a2 - onset.a2) * onsetMix;
        inputGain = onset.inputGain + (inputGain - onset.inputGain) * onsetMix;
      }
      if (offset && offsetMix < 1) {
        a1 += (offset.a1 - a1) * (1 - offsetMix);
        a2 += (offset.a2 - a2) * (1 - offsetMix);
        inputGain += (offset.inputGain - inputGain) * (1 - offsetMix);
      }
      const state = filterStates[bandIndex];
      const filtered = articulatedSource * inputGain + a1 * state.y1 + a2 * state.y2;
      state.y2 = state.y1;
      state.y1 = filtered;
      sum += filtered;
    }

    const attack = Math.min(1, i / attackSamples);
    const release = Math.min(1, (sampleCount - 1 - i) / releaseSamples);
    const envelope = definition.category === "stop" && i < stopClosureEnd
      ? 1
      : Math.min(attack, release);
    const normalized = sum / Math.max(1, coefficients.length) * envelope * 0.28;
    output[i] = Math.tanh(normalized * 1.6);
  }

  return output;
}

interface ResonatorCoefficients {
  a1: number;
  a2: number;
  inputGain: number;
}

function makeResonator(
  formant: FormantBand,
  params: VoiceParameters,
  sampleRate: number,
): ResonatorCoefficients {
  const shapedFrequency = clamp(
    formant.frequencyHz * Math.pow(params.mouth, 1.12) * Math.pow(params.throat, 0.18),
    80,
    sampleRate * 0.42,
  );
  const bandwidth = clamp(formant.bandwidthHz / params.throat, 45, 1200);
  const radius = Math.exp((-Math.PI * bandwidth) / sampleRate);
  const angle = (2 * Math.PI * shapedFrequency) / sampleRate;
  return {
    a1: 2 * radius * Math.cos(angle),
    a2: -(radius * radius),
    inputGain: (1 - radius) * Math.sqrt(1 - radius) * formant.gain,
  };
}

interface RenderPart {
  samples: Float32Array;
  category: PhonemeCategory;
  phoneIndex?: number;
  phonemeId?: string;
  wordIndex?: number;
}

function crossfadeSamples(
  previous: PhonemeCategory | undefined,
  current: PhonemeCategory,
  sampleRate: number,
): number {
  if (!previous || previous === "stop" || current === "stop" || previous === "pause" || current === "pause") return 0;
  if (previous === "fricative" || current === "fricative") return Math.round(sampleRate * 0.0005);
  return Math.round(sampleRate * 0.0015);
}

function joinWithCrossfade(
  parts: RenderPart[],
  sampleRate: number,
): { samples: Float32Array; wordTimings: WordAudioTiming[]; phoneTimings: PhoneAudioTiming[] } {
  const length = parts.reduce((sum, part, index) => {
    if (index === 0) return part.samples.length;
    const previous = parts[index - 1].samples;
    return sum + part.samples.length - Math.min(
      crossfadeSamples(parts[index - 1].category, part.category, sampleRate),
      previous.length,
      part.samples.length,
    );
  }, 0);
  const output = new Float32Array(Math.max(0, length));
  const wordBounds = new Map<number, { startSample: number; endSample: number }>();
  const phoneTimings: PhoneAudioTiming[] = [];
  let offset = 0;

  parts.forEach((part, index) => {
    let partStart = 0;
    if (index === 0) {
      output.set(part.samples, 0);
      offset = part.samples.length;
      partStart = 0;
    } else {
      const previous = parts[index - 1].samples;
      const blend = Math.min(
        crossfadeSamples(parts[index - 1].category, part.category, sampleRate),
        previous.length,
        part.samples.length,
      );
      const blendStart = offset - blend;
      partStart = blendStart;
      for (let i = 0; i < blend; i++) {
        const t = (i + 1) / (blend + 1);
        output[blendStart + i] = output[blendStart + i] * (1 - t) + part.samples[i] * t;
      }
      const tail = part.samples.subarray(blend);
      output.set(tail, offset);
      offset += tail.length;
    }

    if (part.wordIndex !== undefined) {
      const endSample = partStart + part.samples.length;
      const previous = wordBounds.get(part.wordIndex);
      wordBounds.set(part.wordIndex, previous
        ? {
          startSample: Math.min(previous.startSample, partStart),
          endSample: Math.max(previous.endSample, endSample),
        }
        : { startSample: partStart, endSample });
    }
    if (part.phoneIndex !== undefined && part.phonemeId !== undefined) {
      phoneTimings.push({
        phoneIndex: part.phoneIndex,
        id: part.phonemeId,
        wordIndex: part.wordIndex,
        startSample: Math.max(0, partStart),
        endSample: Math.min(output.length, partStart + part.samples.length),
      });
    }
  });

  const wordTimings = Array.from(wordBounds, ([wordIndex, bounds]) => ({
    wordIndex,
    ...bounds,
  })).sort((left, right) => left.startSample - right.startSample);
  return { samples: output, wordTimings, phoneTimings };
}

export function renderTokens(
  tokens: PhonemeToken[],
  parameters: Partial<VoiceParameters> = {},
  sampleRate = DEFAULT_SAMPLE_RATE,
  pitchRamp?: PitchRamp,
): RenderedAudio {
  if (!Number.isFinite(sampleRate) || sampleRate < 8_000 || sampleRate > 192_000) {
    throw new RangeError("Sample rate must be between 8,000 and 192,000 Hz.");
  }

  const params = safeParameters(parameters);
  const random = mulberry32(params.seed);
  const parts: RenderPart[] = [];
  let renderedOffset = 0;
  const appendPart = (part: RenderPart) => {
    const previous = parts.at(-1);
    const overlap = previous
      ? Math.min(crossfadeSamples(previous.category, part.category, sampleRate), previous.samples.length, part.samples.length)
      : 0;
    const startSample = Math.max(0, renderedOffset - overlap);
    parts.push(part);
    renderedOffset = startSample + part.samples.length;
    return startSample;
  };
  tokens.forEach((token, index) => {
    const previousToken = tokens[index - 1];
    if (token.wordStart && previousToken && previousToken.id !== "PAU") {
      const pausePart = {
        samples: new Float32Array(Math.round(sampleRate * 0.022 / params.speed)),
        category: "pause" as const,
      };
      appendPart(pausePart);
    }
    const previous = previousToken ? getPhoneme(previousToken.id) : undefined;
    const next = tokens[index + 1] ? getPhoneme(tokens[index + 1].id) : undefined;
    const definition = getPhoneme(token.id);
    const category = definition?.category ?? "pause";
    const startSample = Math.max(0, renderedOffset - (parts.at(-1)
      ? Math.min(crossfadeSamples(parts.at(-1)!.category, category, sampleRate), parts.at(-1)!.samples.length)
      : 0));
    const part = {
      samples: renderPhoneme(
        token, params, sampleRate, random, previous, next, pitchRamp, startSample / sampleRate * 1000,
      ),
      category,
      phoneIndex: index,
      phonemeId: token.id,
      wordIndex: token.wordIndex,
    };
    appendPart(part);
  });

  const joined = joinWithCrossfade(parts, sampleRate);
  return { ...joined, sampleRate };
}
