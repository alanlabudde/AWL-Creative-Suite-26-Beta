/**
 * ZzFXM music renderer adapted from upstream v2.0.3.
 * Upstream: https://github.com/keithclark/ZzFXM
 * Copyright (c) 2020 Keith Clark. MIT; see ../vendor/LICENSE-ZZFXM.
 *
 * The renderer is kept pure: it receives the sample generator and sample rate,
 * and does not create an AudioContext or start playback itself.
 */

import type { ZzfxParams } from "../types";
import { generateZzfxSamples } from "./zzfxCore";

export type ZzfxmSongData = [
  instruments: number[][],
  patterns: number[][][],
  sequence: number[],
  bpm?: number,
  semitoneOffsets?: number[][],
];

export function renderZzfxmSong(
  song: ZzfxmSongData,
  sampleRate = 44100,
): [Float32Array, Float32Array] {
  const [instruments, patterns, sequence, bpm = 125, semitoneOffsets = []] = song;
  if (!patterns.length || !sequence.length) return [new Float32Array(), new Float32Array()];

  const beatLength = Math.max(1, Math.floor(sampleRate / Math.max(30, Math.min(240, bpm)) * 60 / 4));
  const left: number[] = [];
  const right: number[] = [];
  const sampleCache = new Map<string, Float32Array>();

  for (let channelIndex = 0, hasMore = true; hasMore; channelIndex += 1) {
    let sampleBuffer: Float32Array<ArrayBufferLike> = new Float32Array();
    let sampleOffset = 0;
    let outSampleOffset = 0;
    let panning = 0;
    let attenuation = 1;
    let previousInstrument = -1;
    let notFirstBeat = false;
    hasMore = false;

    for (let sequenceIndex = 0; sequenceIndex < sequence.length; sequenceIndex += 1) {
      const pattern = patterns[sequence[sequenceIndex]];
      if (!pattern?.length) continue;
      const patternChannel = pattern[channelIndex] ?? [0, 0, 0];
      if (pattern[channelIndex]) hasMore = true;
      const firstChannelLength = pattern[0]?.length ?? patternChannel.length;
      const nextSampleOffset = outSampleOffset + (firstChannelLength - 2 - (notFirstBeat ? 0 : 1)) * beatLength;
      const isSequenceEnd = sequenceIndex === sequence.length - 1;
      const lastNoteIndex = patternChannel.length + (isSequenceEnd ? 1 : 0) - 1;
      let writeOffset = outSampleOffset;

      for (let i = 2; i <= lastNoteIndex; i += 1) {
        const note = patternChannel[i] ?? 0;
        const instrumentIndex = patternChannel[0] || 0;
        const stop = (i === lastNoteIndex && isSequenceEnd)
          || (previousInstrument !== instrumentIndex)
          || note !== 0;

        if (notFirstBeat) {
          for (let j = 0; j < beatLength; j += 1) {
            if (stop && j > beatLength - 100 && attenuation < 1) {
              attenuation += (1 - attenuation) / 99;
            }
            const value = (1 - attenuation) * (sampleBuffer[sampleOffset++] ?? 0) / 2;
            left[writeOffset] = (left[writeOffset] ?? 0) + value * (1 - panning);
            right[writeOffset] = (right[writeOffset] ?? 0) + value * (1 + panning);
            writeOffset += 1;
          }
        }

        if (note) {
          attenuation = note % 1;
          panning = patternChannel[1] || 0;
          if (note > 0) {
            const midi = Math.floor(note);
            const cacheKey = `${instrumentIndex}:${midi}`;
            let generated = sampleCache.get(cacheKey);
            if (!generated) {
              const params = [...(instruments[instrumentIndex] ?? [])] as ZzfxParams;
              const semitoneOffset = semitoneOffsets[channelIndex]?.[i - 2] ?? 0;
              params[2] = (params[2] ?? 220) * 2 ** ((midi - 12 + semitoneOffset) / 12);
              generated = generateZzfxSamples(params, sampleRate);
              sampleCache.set(cacheKey, generated);
            }
            sampleBuffer = generated;
            sampleOffset = 0;
            previousInstrument = instrumentIndex;
          } else {
            sampleBuffer = new Float32Array();
            sampleOffset = 0;
          }
        }
        notFirstBeat = true;
      }
      outSampleOffset = Math.max(outSampleOffset, nextSampleOffset);
    }
  }

  const length = Math.max(left.length, right.length);
  return [
    Float32Array.from({ length }, (_, i) => left[i] ?? 0),
    Float32Array.from({ length }, (_, i) => right[i] ?? 0),
  ];
}

