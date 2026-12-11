import { articulationCurve, regionWeight, type SegmentedTake } from "../core/segmentedTake";
import { sampleToPixel } from "./waveformGeometry";

/** Overlay and sound automation evaluate the same interval-distance model. */
export function drawTakeRegions(
  context: CanvasRenderingContext2D, width: number, height: number,
  take: SegmentedTake, zoom: number,
): void {
  const length = Math.max(1, take.audio.samples.length);
  const x = (sample: number) => sampleToPixel(sample, length, width);
  if (take.releaseRegion) {
    const left = x(take.releaseRegion.startSample), right = x(take.releaseRegion.endSample);
    context.fillStyle = "rgba(74,102,155,.14)";
    context.fillRect(left, 20, right - left, height - 20);
    if (right - left > 35) {
      context.font = "10px monospace"; context.fillStyle = "#465b80";
      context.fillText("release", left + 2, height - 4, right - left - 3);
    }
  }
  for (const syllable of take.syllables) {
    const left = x(syllable.startSample), right = x(syllable.endSample);
    for (let pixel = Math.floor(left); pixel < right; pixel += 2) {
      const sample = (pixel + 1) / width * length;
      const edge = regionWeight(sample, syllable, take.audio.sampleRate * 0.008);
      const core = syllable.vowelCoreRange ? regionWeight(sample, syllable.vowelCoreRange, take.audio.sampleRate * 0.009) : 0;
      context.fillStyle = core > 0.05 ? `rgba(30,155,83,${0.09 + core * 0.15})` : `rgba(232,146,38,${edge * 0.13})`;
      context.fillRect(pixel, 20, 2, height - 20);
    }
    if (zoom >= 2) {
      context.strokeStyle = "rgba(181,102,18,.6)";
      context.beginPath(); context.moveTo(left, 23); context.lineTo(left, height); context.stroke();
    }
  }
  context.font = "bold 11px monospace";
  context.textBaseline = "top";
  for (const word of take.words) {
    const left = x(word.startSample), right = x(word.endSample);
    context.save();
    context.beginPath(); context.rect(left + 2, 0, Math.max(0, right - left - 4), 18); context.clip();
    context.fillStyle = "#172b3b"; context.fillText(word.label, left + 3, 2);
    context.restore();
    context.strokeStyle = "rgba(12,36,58,.4)";
    context.beginPath(); context.moveTo(left, 0); context.lineTo(left, height); context.stroke();
    // SDF articulation trace, also supplied to the instrument's AudioParam.
    context.strokeStyle = "rgba(175,71,10,.7)";
    context.lineWidth = 1;
    context.beginPath();
    articulationCurve(take, word).forEach((point, index) => {
      const px = x(word.startSample + point.timeSeconds * take.audio.sampleRate);
      const py = height - 7 - point.level * (height - 32);
      if (index === 0) context.moveTo(px, py); else context.lineTo(px, py);
    });
    context.stroke();
  }
  if (zoom >= 4) {
    context.font = "10px monospace";
    for (const phone of take.phones) {
      const left = x(phone.startSample), span = x(phone.endSample) - left;
      if (span < 20) continue;
      context.fillStyle = phone.category === "stop" ? "#a12b19" : "#263c35";
      context.fillText(phone.id, left + 2, height - 12, span - 3);
    }
  }
}
