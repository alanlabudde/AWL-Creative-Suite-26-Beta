import { createSegmentedTake, type SegmentedTake } from "./segmentedTake";
import type { RenderedAudio, TextWordSpan } from "./types";

const clamp01 = (value: number) => Math.max(0, Math.min(1, value));
function spansFor(take: SegmentedTake): TextWordSpan[] {
  return take.words.flatMap(word => word.textStart === undefined || word.textEnd === undefined ? [] : [{
    wordIndex: word.wordIndex, start: word.textStart, end: word.textEnd, word: word.label,
  }]);
}

/**
 * The display contains the SAME buffers and 4ms envelopes as UnitPerformance.
 * Capacity stays fixed on release so the zoom/played history does not jump.
 * This is audio storage, not a dense per-sample SDF.
 */
export function heldPerformanceWaveform(original: SegmentedTake, vowel: RenderedAudio | null): SegmentedTake {
  if (!vowel) return original;
  const unit = original.words[0], rate = original.audio.sampleRate;
  if (!unit?.vowelCoreRange || unit.nucleusPhone === null) return original;
  const join = unit.vowelCoreRange.endSample;
  const blend = Math.round(rate * 0.004), fadeEnd = join + Math.round(rate * 0.001);
  const start = join - blend, steadyOffset = Math.round(vowel.sampleRate * 0.08);
  const heldEnd = Math.min(start + vowel.samples.length - steadyOffset, join + Math.round(rate * 3.8));
  const samples = new Float32Array(Math.max(original.audio.samples.length + Math.ceil(rate * 4.3), heldEnd));
  for (let i = 0; i < Math.min(fadeEnd, original.audio.samples.length); i++) {
    const envelope = clamp01(i / blend) * clamp01((fadeEnd - i) / (fadeEnd - start));
    samples[i] = original.audio.samples[i] * envelope;
  }
  for (let i = 0; i < heldEnd - start; i++) {
    const index = steadyOffset + Math.floor(i * vowel.sampleRate / rate);
    samples[start + i] += (vowel.samples[index] ?? 0) * clamp01(i / blend);
  }
  const tokens = original.tokens.slice(0, unit.nucleusPhone + 1);
  const phoneTimings = original.phones.filter(p => p.phoneIndex <= unit.nucleusPhone!).map(p => ({
    ...p, endSample: p.phoneIndex === unit.nucleusPhone ? heldEnd : p.endSample,
  }));
  return createSegmentedTake({ samples, sampleRate: rate, phoneTimings }, tokens, spansFor(original));
}

export function retunedHeldPerformanceWaveform(
  previous: SegmentedTake,
  original: SegmentedTake,
  vowel: RenderedAudio,
  replaceFromSample: number,
): SegmentedTake {
  const replacement = heldPerformanceWaveform(original, vowel);
  const samples = new Float32Array(replacement.audio.samples.length);
  const cut = Math.max(0, Math.min(samples.length, Math.floor(replaceFromSample)));
  samples.set(previous.audio.samples.subarray(0, Math.min(cut, previous.audio.samples.length)));
  samples.set(replacement.audio.samples.subarray(cut), cut);
  const phoneTimings = replacement.audio.phoneTimings ?? [];
  return createSegmentedTake({ samples, sampleRate: original.audio.sampleRate, phoneTimings }, replacement.tokens, spansFor(original));
}

export function releasedPerformanceWaveform(
  preview: SegmentedTake, original: SegmentedTake, remaining: RenderedAudio | null,
  firstPhone: number, cutSample: number,
): SegmentedTake {
  const rate = original.audio.sampleRate, fade = Math.round(rate * 0.004);
  const remainingEnd = remaining?.phoneTimings?.at(-1)?.endSample ?? remaining?.samples.length ?? 0;
  const endSample = cutSample + Math.ceil(remainingEnd / (remaining?.sampleRate ?? rate) * rate);
  const samples = new Float32Array(endSample + fade);
  samples.set(preview.audio.samples.subarray(0, Math.min(samples.length, cutSample + fade)));
  for (let i = cutSample; i < Math.min(samples.length, cutSample + fade); i++) samples[i] *= clamp01(1 - (i - cutSample) / fade);
  if (remaining) {
    for (let i = 0; i < remainingEnd + fade; i++) {
      const at = cutSample + Math.floor(i * rate / remaining.sampleRate);
      if (at >= samples.length) break;
      const out = clamp01((remainingEnd + remaining.sampleRate * 0.001 - i) / (remaining.sampleRate * 0.004));
      samples[at] += (remaining.samples[i] ?? 0) * clamp01(i / (remaining.sampleRate * 0.004)) * out;
    }
  }
  const phoneTimings = original.phones.map(phone => {
    const suffix = remaining?.phoneTimings?.find(p => p.phoneIndex + firstPhone === phone.phoneIndex && p.phoneIndex >= 0);
    if (!suffix) return { ...phone, endSample: Math.min(phone.endSample, cutSample) };
    return {
      ...phone,
      startSample: phone.phoneIndex === firstPhone ? Math.min(phone.startSample, cutSample) : cutSample + Math.floor(suffix.startSample * rate / remaining!.sampleRate),
      endSample: cutSample + Math.floor(suffix.endSample * rate / remaining!.sampleRate),
      burstStartSample: suffix.burstStartSample === undefined ? undefined : cutSample + Math.floor(suffix.burstStartSample * rate / remaining!.sampleRate),
    };
  });
  return createSegmentedTake({ samples, sampleRate: rate, phoneTimings }, original.tokens, spansFor(original));
}
