import { isVowelPhone } from "./syllabifier";
import type { SegmentedTake } from "./segmentedTake";
import type { PhonemeToken, VoiceParameters } from "./types";

export function shortHoldAcceleration(holdSeconds: number, naturalSeconds: number): number {
  if (naturalSeconds <= 0 || holdSeconds >= naturalSeconds * 0.9) return 1;
  return Math.max(1.1, Math.min(1.6, 1 + 0.6 * (1 - Math.max(0, holdSeconds) / naturalSeconds)));
}

/** Re-render only unplayed phones; duration scaling never uses playbackRate. */
export function remainingPhonePlan(
  take: SegmentedTake, sourceSample: number, holdSeconds: number,
  values: VoiceParameters, accelerate: boolean,
) {
  const timed = take.phones.filter(p => p.phoneIndex >= 0 && p.id !== "PAU");
  let phone = timed.find(p => p.endSample > sourceSample);
  const naturalEnd = timed.at(-1)?.endSample ?? take.audio.samples.length;
  const acceleration = accelerate ? shortHoldAcceleration(holdSeconds, naturalEnd / take.audio.sampleRate) : 1;
  let waitSeconds = 0;
  // Never cut/restart a stop in its closure or burst.
  if (phone?.category === "stop") {
    waitSeconds = Math.max(0, (phone.endSample - sourceSample) / take.audio.sampleRate);
    sourceSample = phone.endSample;
    phone = timed.find(p => p.startSample >= sourceSample);
  }
  if (!phone) return { tokens: [] as PhonemeToken[], firstPhone: take.tokens.length, sourceSample, waitSeconds, acceleration };
  const firstPhone = phone.phoneIndex;
  const tokens = take.tokens.slice(firstPhone).map((token, offset) => {
    const timing = timed.find(p => p.phoneIndex === firstPhone + offset);
    if (!timing) return { ...token, wordStart: false };
    const remainingSamples = timing.endSample - (offset === 0 ? Math.max(timing.startSample, sourceSample) : timing.startSample);
    const rate = isVowelPhone(token.id) ? acceleration : timing.category === "stop" ? 1 : Math.min(1.15, Math.sqrt(acceleration));
    return { ...token, wordStart: false, durationMs: Math.max(18, remainingSamples / take.audio.sampleRate * 1000 * values.speed / rate) };
  });
  return { tokens, firstPhone, sourceSample, waitSeconds, acceleration };
}
