import assert from "node:assert/strict";
import test from "node:test";
import { sampleToPixel, waveformBinPixel, waveformTrackWidth } from "../components/waveformGeometry";
import { createSegmentedTake } from "./segmentedTake";

test("short clips stretch waveform bins to the same width as sample annotations", () => {
  const sampleCount = 20, width = 8000, bins = sampleCount;
  assert.equal(sampleToPixel(sampleCount, sampleCount, width), width);
  assert.equal(waveformBinPixel(bins - 1, bins, width), 7800);
  assert.equal(waveformBinPixel(0, bins, width), 200);
  assert.equal(sampleToPixel(10, sampleCount, width), 4000);
  assert.equal(sampleToPixel(999, sampleCount, width), width);
});

test("8× keeps the same pixels per second when keyboard notes replace a sentence", () => {
  assert.equal(waveformTrackWidth(800, 8, 6), 6400);
  assert.equal(waveformTrackWidth(800, 8, 0.75, 6), 800);
  assert.equal(waveformTrackWidth(800, 8, 3, 6), 3200);
  assert.equal(waveformTrackWidth(800, 8, 12, 6), 12800);
  assert.equal(waveformTrackWidth(800, 8, 0.25, 6), 800 * 8 * 0.25 / 6);
});

test("compiled phone ending stays exact while audible decay is a separate region", () => {
  const samples = new Float32Array(100);
  samples.fill(0.25, 0, 90);
  const take = createSegmentedTake({
    samples, sampleRate: 1000,
    phoneTimings: [{ phoneIndex: 0, id: "AA", wordIndex: 0, startSample: 0, endSample: 70 }],
  }, [{ id: "AA", wordIndex: 0, durationMs: 70, sustainable: true }]);
  assert.equal(take.words[0].endSample, 70);
  assert.deepEqual(take.releaseRegion, { startSample: 70, endSample: 90 });
});
