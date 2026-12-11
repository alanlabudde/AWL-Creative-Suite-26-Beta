import { getPhoneme } from "../phonemes/registry";
import { isVowelPhone, syllabifyPhones } from "./syllabifier";
import type { PhonemeToken, PhoneAudioTiming, RenderedAudio, TextWordSpan } from "./types";

export interface SampleRegion { startSample: number; endSample: number }
interface TimelineTimes { startMs: number; endMs: number; startFrame: number; endFrame: number }
export interface TakePhone extends PhoneAudioTiming, TimelineTimes {
  category: string;
  stress: number;
}
export interface TakeUnit extends SampleRegion, TimelineTimes {
  unitIndex: number;
  wordIndex: number;
  startPhone: number;
  endPhone: number;
  nucleusPhone: number | null;
  vowelCoreRange: SampleRegion | null;
  textStart?: number;
  textEnd?: number;
  label: string;
  source: "rules" | "word";
}
export interface SegmentedTake {
  schemaVersion: 1;
  takeId: number;
  audio: RenderedAudio;
  tokens: PhonemeToken[];
  phones: TakePhone[];
  words: TakeUnit[];
  syllables: TakeUnit[];
  releaseRegion: SampleRegion | null;
}

let nextTakeId = 0;
export function createSegmentedTake(audio: RenderedAudio, tokens: PhonemeToken[], spans: TextWordSpan[] = []): SegmentedTake {
  if (tokens.length && !audio.phoneTimings?.length) throw new Error("The renderer did not supply compiled phone timings.");
  const timing = (startSample: number, endSample: number): TimelineTimes => ({
    startMs: startSample / audio.sampleRate * 1000,
    endMs: endSample / audio.sampleRate * 1000,
    startFrame: Math.floor(startSample / audio.sampleRate / 0.005),
    endFrame: Math.ceil(endSample / audio.sampleRate / 0.005),
  });
  const phones: TakePhone[] = (audio.phoneTimings ?? []).map(phone => ({
    ...phone,
    ...timing(phone.startSample, phone.endSample),
    category: getPhoneme(phone.id)?.category ?? "pause",
    stress: tokens[phone.phoneIndex]?.stress ?? 0,
  }));
  const byPhone = new Map(phones.filter(p => p.phoneIndex >= 0).map(p => [p.phoneIndex, p]));
  const groups = syllabifyPhones(tokens);
  const makeUnit = (startPhone: number, endPhone: number, nucleusPhone: number | null, wordIndex: number, source: "rules" | "word", unitIndex: number): TakeUnit => {
    const first = byPhone.get(startPhone);
    const last = byPhone.get(endPhone - 1);
    if (!first || !last) throw new Error("A speech segment has no matching compiled phone boundary.");
    const nucleus = nucleusPhone === null ? null : byPhone.get(nucleusPhone);
    const margin = nucleus ? Math.min((nucleus.endSample - nucleus.startSample) * 0.2, audio.sampleRate * 0.012) : 0;
    const span = spans.find(s => s.wordIndex === wordIndex);
    return {
      unitIndex, wordIndex, startPhone, endPhone, nucleusPhone, source,
      startSample: first.startSample, endSample: last.endSample,
      ...timing(first.startSample, last.endSample),
      vowelCoreRange: nucleus ? { startSample: Math.ceil(nucleus.startSample + margin), endSample: Math.floor(nucleus.endSample - margin) } : null,
      textStart: span?.start, textEnd: span?.end,
      label: span?.word ?? tokens[startPhone]?.word ?? tokens.slice(startPhone, endPhone).map(t => t.id).join(" "),
    };
  };
  const syllables = groups.map((s, i) => makeUnit(s.startPhone, s.endPhone, s.nucleusPhone, s.wordIndex, "rules", i));
  const words: TakeUnit[] = [];
  for (let i = 0; i < groups.length;) {
    let end = i + 1;
    while (end < groups.length && groups[end].wordIndex === groups[i].wordIndex
      && groups[end].startPhone === groups[end - 1].endPhone) end++;
    const beginPhone = groups[i].startPhone, endPhone = groups[end - 1].endPhone;
    let nucleus: number | null = null;
    for (let p = beginPhone; p < endPhone; p++) {
      if (isVowelPhone(tokens[p].id) && (nucleus === null || (tokens[p].stress ?? 0) > (tokens[nucleus].stress ?? 0))) nucleus = p;
    }
    words.push(makeUnit(beginPhone, endPhone, nucleus, groups[i].wordIndex, "word", words.length));
    i = end;
  }
  const phoneEnd = words.at(-1)?.endSample ?? 0;
  let audibleEnd = audio.samples.length;
  while (audibleEnd > phoneEnd && Math.abs(audio.samples[audibleEnd - 1]) < 0.00001) audibleEnd--;
  const releaseRegion = audibleEnd > phoneEnd ? { startSample: phoneEnd, endSample: audibleEnd } : null;
  return { schemaVersion: 1, takeId: ++nextTakeId, audio, tokens: tokens.map(t => ({ ...t })), phones, words, syllables, releaseRegion };
}

/** Exact signed distance to an interval: negative inside, positive outside. */
export function intervalDistance(sample: number, region: SampleRegion): number {
  return Math.max(region.startSample - sample, sample - region.endSample);
}
export function regionWeight(sample: number, region: SampleRegion, featherSamples: number): number {
  const x = Math.max(0, Math.min(1, -intervalDistance(sample, region) / Math.max(1, featherSamples)));
  return x * x * (3 - 2 * x);
}

/** Shared temporal model for drawing and AudioParam instrument automation. */
export function articulationAt(take: SegmentedTake, unit: TakeUnit, sample: number): number {
  const feather = take.audio.sampleRate * 0.004;
  // End-of-unit termination is a separate release channel. Do not zero the
  // exciter before Note Tail/damping gets a chance to sound.
  const body = regionWeight(sample, { ...unit, endSample: unit.endSample + feather }, feather);
  let level = 0.62;
  for (const syllable of take.syllables) {
    if (syllable.wordIndex !== unit.wordIndex || !syllable.vowelCoreRange) continue;
    level = Math.max(level, 0.62 + 0.38 * regionWeight(sample, syllable.vowelCoreRange, take.audio.sampleRate * 0.009));
  }
  for (const phone of take.phones) {
    if (phone.category !== "stop" || phone.endSample <= unit.startSample || phone.startSample >= unit.endSample) continue;
    const closure = { startSample: phone.startSample, endSample: phone.burstStartSample ?? phone.startSample + (phone.endSample - phone.startSample) * 0.7 };
    level *= 1 - 0.88 * regionWeight(sample, closure, take.audio.sampleRate * 0.002);
  }
  return body * level;
}

export function articulationCurve(take: SegmentedTake, unit: TakeUnit, startSample = unit.startSample, endSample = unit.endSample) {
  const step = Math.max(1, Math.round(take.audio.sampleRate * 0.005));
  const points: { timeSeconds: number; level: number }[] = [];
  for (let sample = startSample; sample < endSample; sample += step) {
    points.push({ timeSeconds: (sample - startSample) / take.audio.sampleRate, level: articulationAt(take, unit, sample) });
  }
  points.push({ timeSeconds: Math.max(0, (endSample - startSample) / take.audio.sampleRate), level: articulationAt(take, unit, endSample) });
  return points;
}
