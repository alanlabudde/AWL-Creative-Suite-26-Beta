export const HELD_NOTE_LOOP_SECONDS = 0.8;
export const HELD_NOTE_LOOP_CROSSFADE_SECONDS = 0.03;
export const MIN_HELD_NOTE_LOOP_SECONDS = 0.3;
export const MAX_HELD_NOTE_LOOP_SECONDS = 0.88;
export const MAX_HELD_NOTE_LOOP_CROSSFADE_SECONDS = 0.06;

export interface SustainLoopWindow {
  loopStartSample: number;
  loopEndSample: number;
  fadeSamples: number;
  startSample: number;
}

/**
 * Searches nearby loop lengths in the actual sustain PCM, then crossfades
 * the best-matching tail into its head. This avoids relying on nominal pitch
 * when the generated waveform contains modulation, noise, or pitch movement.
 */
export function prepareSustainLoop(
  samples: Float32Array,
  sampleRate: number,
  requestedStartSeconds: number,
  targetLoopSeconds = HELD_NOTE_LOOP_SECONDS,
  requestedCrossfadeSeconds = HELD_NOTE_LOOP_CROSSFADE_SECONDS,
  applyCrossfade = true,
): SustainLoopWindow {
  if (samples.length < 3 || sampleRate <= 0) {
    return { loopStartSample: 0, loopEndSample: samples.length, fadeSamples: 0, startSample: 0 };
  }

  const requestedStart = Math.max(0, Math.floor(requestedStartSeconds * sampleRate));
  const startSample = Math.min(samples.length - 2, requestedStart);
  const availableSamples = samples.length - startSample - 1;
  const targetSeconds = Math.max(MIN_HELD_NOTE_LOOP_SECONDS, Math.min(MAX_HELD_NOTE_LOOP_SECONDS, targetLoopSeconds));
  const fadeSeconds = Math.max(0, Math.min(MAX_HELD_NOTE_LOOP_CROSSFADE_SECONDS, requestedCrossfadeSeconds));
  const fadeSamples = Math.min(
    Math.floor(sampleRate * fadeSeconds),
    Math.floor(availableSamples / 4),
  );
  const desiredSegmentLength = Math.min(
    availableSamples,
    Math.max(1, Math.round(targetSeconds * sampleRate) + fadeSamples),
  );
  const searchRadius = Math.min(
    Math.floor(sampleRate * 0.025),
    Math.floor(desiredSegmentLength * 0.08),
  );
  const minimumSegmentLength = Math.max(1, desiredSegmentLength - searchRadius);
  const maximumSegmentLength = Math.min(availableSamples, desiredSegmentLength + searchRadius);
  const compareSamples = Math.min(
    Math.max(fadeSamples, Math.floor(sampleRate * 0.01)),
    Math.floor(desiredSegmentLength / 3),
  );
  const candidateStep = Math.max(1, Math.floor(sampleRate / 11025));
  const headStart = Math.max(0, startSample + fadeSamples - compareSamples);
  let loopLength = desiredSegmentLength;
  let bestScore = Number.POSITIVE_INFINITY;

  for (let candidateLength = minimumSegmentLength; candidateLength <= maximumSegmentLength; candidateLength += candidateStep) {
    const endSample = startSample + candidateLength;
    const tailStart = endSample - compareSamples;
    let squaredError = 0;
    let signalEnergy = 0;

    for (let index = 0; index < compareSamples; index += 1) {
      const head = samples[headStart + index];
      const tail = samples[tailStart + index];
      const difference = tail - head;
      squaredError += difference * difference;
      signalEnergy += head * head + tail * tail;
      if (index > 0) {
        const headSlope = head - samples[headStart + index - 1];
        const tailSlope = tail - samples[tailStart + index - 1];
        const slopeDifference = tailSlope - headSlope;
        squaredError += slopeDifference * slopeDifference * 0.5;
      }
    }

    const normalizedMismatch = squaredError / Math.max(signalEnergy, 1e-9);
    const targetPenalty = Math.abs(candidateLength - desiredSegmentLength) / Math.max(searchRadius, 1);
    const score = normalizedMismatch + targetPenalty * 0.002;
    if (score < bestScore) {
      bestScore = score;
      loopLength = candidateLength;
    }
  }

  const loopEndSample = startSample + loopLength;
  const effectiveFadeSamples = Math.min(fadeSamples, Math.floor(loopLength / 4));

  if (applyCrossfade && effectiveFadeSamples > 0) {
    for (let index = 0; index < effectiveFadeSamples; index += 1) {
      const blend = 0.5 - 0.5 * Math.cos(Math.PI * (index + 1) / effectiveFadeSamples);
      const tailIndex = loopEndSample - effectiveFadeSamples + index;
      const headSample = samples[startSample + index];
      samples[tailIndex] = samples[tailIndex] * (1 - blend) + headSample * blend;
    }
  }

  return {
    loopStartSample: startSample + effectiveFadeSamples,
    loopEndSample,
    fadeSamples: effectiveFadeSamples,
    startSample,
  };
}
