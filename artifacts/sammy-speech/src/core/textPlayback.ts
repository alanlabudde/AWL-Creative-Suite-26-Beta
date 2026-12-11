import type { RenderedAudio, TextWordSpan } from "./types";

export interface TextSelection {
  start: number;
  end: number;
}

export interface TextPlaybackRange {
  start: number;
  end: number;
  selectedRange: TextSelection | null;
}

export interface TextPlaybackSession {
  sourceBaseOffset: number;
  sourceEndOffset: number;
  selectedRange: TextSelection | null;
  wordSpans: TextWordSpan[];
}

export interface TextPlaybackVisual {
  cursor: number;
  activeWord: { start: number; end: number } | null;
  selection: TextSelection | null;
}

export function getFullSheetRestart(session: TextPlaybackSession | null, textLength: number) {
  return {
    selection: { start: 0, end: 0 },
    currentSample: 0,
    discardBuffer: Boolean(session
      && (session.sourceBaseOffset !== 0 || session.sourceEndOffset !== textLength)),
  };
}

export function shiftWordSpans(spans: TextWordSpan[] | undefined, offset: number): TextWordSpan[] {
  return (spans ?? []).map((span) => ({
    ...span,
    start: span.start + offset,
    end: span.end + offset,
  }));
}

/** Map a performed word's local playhead onto its word range in the full-take timeline. */
export function mapPerformedSampleToSourceSample(
  performedSample: number,
  performedEndSample: number,
  sourceStartSample: number,
  sourceEndSample: number,
): number {
  const start = Math.max(0, Math.round(sourceStartSample));
  const end = Math.max(start, Math.round(sourceEndSample));
  const progress = Math.max(0, Math.min(1, performedSample / Math.max(1, performedEndSample)));
  return Math.round(start + (end - start) * progress);
}

export function resolveTextPlaybackRange(
  text: string,
  selection: TextSelection,
  wordSpans: TextWordSpan[],
): TextPlaybackRange | null {
  const start = Math.max(0, Math.min(text.length, selection.start));
  const end = Math.max(start, Math.min(text.length, selection.end));
  if (end > start) return { start, end, selectedRange: { start, end } };

  const currentWord = wordSpans.find((span) => start >= span.start && start < span.end);
  const nextWord = wordSpans.find((span) => span.start >= start);
  const word = currentWord ?? nextWord;
  if (!word) return null;
  return { start: word.start, end: text.length, selectedRange: null };
}

export function getTextPlaybackVisual(
  session: TextPlaybackSession | null,
  audio: RenderedAudio | null,
  currentSample: number,
): TextPlaybackVisual | null {
  if (!session) return null;
  const totalSamples = audio?.samples.length ?? 0;
  const sample = Math.max(0, Math.min(totalSamples, Math.round(currentSample)));
  const timings = audio?.wordTimings ?? [];
  if (!timings.length || !session.wordSpans.length) {
    return {
      cursor: sample >= totalSamples ? session.sourceEndOffset : session.sourceBaseOffset,
      activeWord: null,
      selection: session.selectedRange,
    };
  }

  const spanByIndex = new Map(session.wordSpans.map((span) => [span.wordIndex, span]));
  const current = timings.find((timing) => sample >= timing.startSample && sample < timing.endSample);
  if (current) {
    const span = spanByIndex.get(current.wordIndex);
    if (span) {
      return {
        cursor: span.start,
        activeWord: { start: span.start, end: span.end },
        selection: session.selectedRange,
      };
    }
  }

  const previous = [...timings].reverse().find((timing) => sample >= timing.endSample);
  const next = timings.find((timing) => sample < timing.startSample);
  const previousSpan = previous ? spanByIndex.get(previous.wordIndex) : undefined;
  const nextSpan = next ? spanByIndex.get(next.wordIndex) : undefined;
  return {
    cursor: sample >= totalSamples
      ? session.sourceEndOffset
      : nextSpan?.start ?? previousSpan?.end ?? session.sourceBaseOffset,
    activeWord: null,
    selection: session.selectedRange,
  };
}

/** Locate a text caret at a word boundary, never an invented per-letter time. */
export function getTextCaretSample(
  session: TextPlaybackSession | null,
  audio: RenderedAudio | null,
  caret: number,
): number | null {
  if (!session || !audio?.samples.length) return null;
  if (caret < session.sourceBaseOffset || caret > session.sourceEndOffset) return null;
  if (caret === session.sourceEndOffset) return audio.samples.length;
  const span = session.wordSpans.find((word) => caret >= word.start && caret < word.end)
    ?? session.wordSpans.find((word) => word.start >= caret);
  const timing = audio.wordTimings?.find((word) => word.wordIndex === span?.wordIndex);
  return timing ? Math.max(0, Math.min(audio.samples.length, timing.startSample)) : null;
}
