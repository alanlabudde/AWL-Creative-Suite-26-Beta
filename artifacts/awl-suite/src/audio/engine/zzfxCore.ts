/**
 * Pure sample generator adapted from ZzFX v1.4.0 by Frank Force.
 * Upstream: https://github.com/KilledByAPixel/ZzFX
 * MIT License, Copyright (c) 2019 - Frank Force; see the upstream notice.
 * This module keeps the upstream sample-generation math without creating an
 * AudioContext or starting playback at import time.
 */

import type { ZzfxParams } from "../types";

const clamp = (value: number, min: number, max: number): number =>
  Math.max(min, Math.min(max, value));

export function generateZzfxSamples(
  params: ZzfxParams,
  sampleRate = 44100,
  velocity = 1,
  frequencyScale?: number,
): Float32Array {
  const value = (index: number, fallback: number) => params[index] ?? fallback;
  const volume = clamp(value(0, 1), 0, 1) * clamp(velocity, 0, 1);
  const randomness = clamp(value(1, 0.05), 0, 1);
  let frequency = clamp(value(2, 220), 20, sampleRate * 0.45);
  let attack = clamp(value(3, 0), 0, 3);
  let sustain = clamp(value(4, 0), 0, 3);
  let release = clamp(value(5, 0.1), 0, 3);
  const shape = clamp(value(6, 0), 0, 5);
  const shapeCurve = clamp(value(7, 1), 0, 8);
  let slide = value(8, 0);
  let deltaSlide = value(9, 0);
  const pitchJump = value(10, 0);
  const pitchJumpTime = Math.max(0, value(11, 0));
  const repeatTime = Math.max(0, value(12, 0));
  const noise = clamp(value(13, 0), 0, 1);
  const modulation = value(14, 0);
  const bitCrush = Math.max(0, value(15, 0));
  let delay = clamp(value(16, 0), 0, 1);
  const sustainVolume = clamp(value(17, 1), 0, 1);
  let decay = clamp(value(18, 0), 0, 1);
  const tremolo = clamp(value(19, 0), 0, 1);
  const pi2 = Math.PI * 2;
  const sign = (sample: number) => sample < 0 ? -1 : 1;
  let startSlide = slide *= 500 * pi2 / sampleRate / sampleRate;
  const variation = Number.isFinite(frequencyScale)
    ? frequencyScale!
    : 1 + randomness * 2 * Math.random() - randomness;
  let startFrequency = frequency *= variation * pi2 / sampleRate;
  let modOffset = 0;
  let repeat = 0;
  let crush = 0;
  let jump = 1;
  let phase = 0;
  let sample = 0;

  attack = attack * sampleRate || 9;
  decay *= sampleRate;
  sustain *= sampleRate;
  release *= sampleRate;
  delay *= sampleRate;
  deltaSlide *= 500 * pi2 / sampleRate ** 3;
  const modulationStep = modulation * pi2 / sampleRate;
  const pitchJumpStep = pitchJump * pi2 / sampleRate;
  const pitchJumpSamples = pitchJumpTime * sampleRate;
  const repeatSamples = repeatTime * sampleRate | 0;
  const length = Math.min(attack + decay + sustain + release + delay | 0, sampleRate * 4);
  const samples = new Float32Array(Math.max(0, length));

  for (let i = 0; i < length; samples[i++] = sample * volume) {
    if (!(++crush % (bitCrush * 100 | 0))) {
      let wave = shape
        ? shape > 1
          ? shape > 2
            ? shape > 3
              ? shape > 4
                ? (phase / pi2 % 1 < shapeCurve / 2 ? 1 : -1)
                  : Math.sin(phase ** 3)
                : clamp(Math.tan(phase), -1, 1)
              : 1 - (2 * phase / pi2 % 2 + 2) % 2
            : 1 - 4 * Math.abs(Math.round(phase / pi2) - phase / pi2)
          : Math.sin(phase);
      wave = (repeatSamples ? 1 - tremolo + tremolo * Math.sin(pi2 * i / repeatSamples) : 1)
        * (shape > 4 ? wave : sign(wave) * Math.abs(wave) ** shapeCurve)
        * (i < attack
          ? i / attack
          : i < attack + decay
            ? 1 - ((i - attack) / decay) * (1 - sustainVolume)
            : i < attack + decay + sustain
              ? sustainVolume
              : i < length - delay
                ? ((length - i - delay) / release) * sustainVolume
                : 0);
      sample = delay
        ? wave / 2 + (delay > i ? 0 : (i < length - delay ? 1 : (length - i) / delay)
          * (samples[i - delay | 0] ?? 0) / (2 * (volume || 1)))
        : wave;
    }

    const pitch = (frequency += slide += deltaSlide) * Math.cos(modulationStep * modOffset++);
    phase += pitch + pitch * noise * (i * i * pi2 % 2 - 1);
    if (jump && ++jump > pitchJumpSamples) {
      frequency += pitchJumpStep;
      startFrequency += pitchJumpStep;
      jump = 0;
    }
    if (repeatSamples && !(++repeat % repeatSamples)) {
      frequency = startFrequency;
      slide = startSlide;
      jump ||= 1;
    }
  }

  return samples;
}

export function applyBitCrush(
  input: Float32Array,
  bitDepth: number,
  sampleHold: number,
): Float32Array {
  const output = new Float32Array(input.length);
  const levels = 2 ** clamp(Math.round(bitDepth), 1, 16);
  const hold = Math.max(1, Math.round(sampleHold));
  let held = 0;
  for (let i = 0; i < input.length; i += 1) {
    if (i % hold === 0) held = Math.round(input[i] * levels) / levels;
    output[i] = held;
  }
  return output;
}

