/** One sample-to-pixel transform for waveform bins and timing annotations. */
export function sampleToPixel(sample: number, sampleCount: number, width: number): number {
  return Math.max(0, Math.min(sampleCount, sample)) / Math.max(1, sampleCount) * width;
}
export function waveformBinPixel(bin: number, bins: number, width: number): number {
  return (bin + 0.5) / Math.max(1, bins) * width;
}

/** Keep px/second fixed when a keyboard note replaces a full-sentence take. */
export function waveformTrackWidth(
  viewportWidth: number,
  zoom: number,
  durationSeconds: number,
  referenceDurationSeconds = durationSeconds,
): number {
  const reference = Math.max(0.001, referenceDurationSeconds);
  return Math.max(1, viewportWidth * zoom * durationSeconds / reference);
}
