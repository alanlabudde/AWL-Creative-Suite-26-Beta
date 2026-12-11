import assert from "node:assert/strict";
import test from "node:test";
import { mapEnglishText } from "../phonemes/lexicon";
import {
  getTextPlaybackVisual,
  getTextCaretSample,
  getFullSheetRestart,
  mapPerformedSampleToSourceSample,
  resolveTextPlaybackRange,
  shiftWordSpans,
} from "./textPlayback";

test("a caret starts at its word or the next word and continues to the end", () => {
  const text = "One  two\nthree.";
  const spans = mapEnglishText(text).wordSpans ?? [];

  assert.deepEqual(resolveTextPlaybackRange(text, { start: 1, end: 1 }, spans), {
    start: 0,
    end: text.length,
    selectedRange: null,
  });
  assert.deepEqual(resolveTextPlaybackRange(text, { start: 3, end: 3 }, spans), {
    start: 5,
    end: text.length,
    selectedRange: null,
  });
});

test("a selected range is preserved exactly instead of expanding to word boundaries", () => {
  const text = "light through sound";
  const spans = mapEnglishText(text).wordSpans ?? [];
  const range = resolveTextPlaybackRange(text, { start: 2, end: 12 }, spans);

  assert.deepEqual(range, { start: 2, end: 12, selectedRange: { start: 2, end: 12 } });
  assert.equal(text.slice(range!.start, range!.end), "ght throug");
});

test("word spans shift from a playback excerpt back to their source-text positions", () => {
  const spans = shiftWordSpans(mapEnglishText("through sound").wordSpans, 20);
  assert.equal(spans[0].start, 20);
  assert.equal(spans[1].start, 28);
});

test("keyboard word progress maps onto the existing full-take sample range", () => {
  assert.equal(mapPerformedSampleToSourceSample(0, 1000, 350, 700), 350);
  assert.equal(mapPerformedSampleToSourceSample(500, 1000, 350, 700), 525);
  assert.equal(mapPerformedSampleToSourceSample(1200, 1000, 350, 700), 700);
  assert.equal(mapPerformedSampleToSourceSample(-10, 1000, 350, 700), 350);
});

test("playback cursor follows word timing and reaches the end of the chosen range", () => {
  const spans = mapEnglishText("hello people").wordSpans ?? [];
  const session = {
    sourceBaseOffset: 0,
    sourceEndOffset: 12,
    selectedRange: null,
    wordSpans: spans,
  };
  const audio = {
    sampleRate: 1000,
    samples: new Float32Array(1000),
    wordTimings: [
      { wordIndex: 0, startSample: 0, endSample: 300 },
      { wordIndex: 1, startSample: 350, endSample: 700 },
    ],
  };

  const active = getTextPlaybackVisual(session, audio, 150);
  assert.deepEqual(active?.activeWord, { start: 0, end: 5 });
  assert.equal(active?.cursor, 0);
  assert.equal(getTextPlaybackVisual(session, audio, 299)?.cursor, 0);
  assert.equal(getTextPlaybackVisual(session, audio, 1000)?.cursor, 12);
  assert.equal(getTextCaretSample(session, audio, 7), 350);
  assert.equal(getTextCaretSample(session, audio, 12), 1000);
  assert.equal(getTextCaretSample({ ...session, sourceBaseOffset: 6 }, audio, 0), null);
});

test("selection and caret excerpts keep sample zero separate from document offsets", () => {
  const sourceBaseOffset = 20;
  const spans = shiftWordSpans(mapEnglishText("hello people").wordSpans, sourceBaseOffset);
  const session = {
    sourceBaseOffset,
    sourceEndOffset: 32,
    selectedRange: { start: 20, end: 32 },
    wordSpans: spans,
  };
  const audio = {
    sampleRate: 1000,
    samples: new Float32Array(1000),
    wordTimings: [
      { wordIndex: 0, startSample: 0, endSample: 300 },
      { wordIndex: 1, startSample: 350, endSample: 700 },
    ],
  };
  assert.deepEqual(getTextPlaybackVisual(session, audio, 0), {
    cursor: 20,
    activeWord: { start: 20, end: 25 },
    selection: { start: 20, end: 32 },
  });
  assert.equal(getTextCaretSample(session, audio, 28), 350);
  assert.equal(getTextPlaybackVisual(session, audio, 350)?.cursor, 26);
  assert.equal(getTextPlaybackVisual({ ...session, selectedRange: null }, audio, 1000)?.cursor, 32);
});

test("Back to start clears a partial take and resets to the whole lyric sheet", () => {
  const partial = {
    sourceBaseOffset: 20,
    sourceEndOffset: 32,
    selectedRange: { start: 20, end: 32 },
    wordSpans: [],
  };
  assert.deepEqual(getFullSheetRestart(partial, 60), {
    selection: { start: 0, end: 0 },
    currentSample: 0,
    discardBuffer: true,
  });
  assert.equal(getFullSheetRestart({ ...partial, sourceBaseOffset: 0, sourceEndOffset: 32 }, 60).discardBuffer, true);
  assert.equal(getFullSheetRestart({ ...partial, sourceBaseOffset: 0, sourceEndOffset: 60 }, 60).discardBuffer, false);
});
