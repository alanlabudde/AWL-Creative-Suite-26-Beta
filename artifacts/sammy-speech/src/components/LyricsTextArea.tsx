import {
  useCallback,
  useEffect,
  useLayoutEffect,
  useRef,
  useState,
  type ChangeEvent,
  type KeyboardEvent,
  type PointerEvent,
  type ReactNode,
} from "react";
import { getTextPlaybackVisual, type TextPlaybackSession } from "../core/textPlayback";
import type { RenderedAudio } from "../core/types";

interface LyricsTextAreaProps {
  id: string;
  value: string;
  placeholder: string;
  describedBy: string;
  playbackCursor: number | null;
  playbackWord: { start: number; end: number } | null;
  playbackSelection: { start: number; end: number } | null;
  audio?: RenderedAudio | null;
  playbackSession?: TextPlaybackSession | null;
  currentSample?: number;
  totalSamples?: number;
  readOnly?: boolean;
  resetCursorKey?: number;
  onChange: (value: string) => void;
  onKeyDown: (event: KeyboardEvent<HTMLTextAreaElement>) => void;
  onSelectionChange: (selection: { start: number; end: number }) => void;
  onPlaybackViewDismiss: () => void;
}

interface ScrollbarMetrics {
  top: number;
  height: number;
  trackHeight: number;
  percentage: number;
  disabled: boolean;
}

const INITIAL_METRICS: ScrollbarMetrics = {
  top: 0,
  height: 1,
  trackHeight: 1,
  percentage: 0,
  disabled: true,
};

function playbackTextNodes(
  value: string,
  cursor: number,
  activeWord: { start: number; end: number } | null,
  selection: { start: number; end: number } | null,
  caretRef: (node: HTMLSpanElement | null) => void,
) {
  const safeCursor = Math.max(0, Math.min(value.length, cursor));
  const boundaries = new Set([0, value.length, safeCursor]);
  if (activeWord) {
    boundaries.add(Math.max(0, Math.min(value.length, activeWord.start)));
    boundaries.add(Math.max(0, Math.min(value.length, activeWord.end)));
  }
  if (selection) {
    boundaries.add(Math.max(0, Math.min(value.length, selection.start)));
    boundaries.add(Math.max(0, Math.min(value.length, selection.end)));
  }

  const points = Array.from(boundaries).sort((left, right) => left - right);
  const nodes: ReactNode[] = [];
  points.forEach((start, index) => {
    if (start === safeCursor) {
      nodes.push(
        <span
          key={`caret-${start}`}
          ref={caretRef}
          className="lyrics-playback-caret"
          aria-hidden="true"
        />,
      );
    }
    const end = points[index + 1];
    if (end === undefined || end <= start) return;
    const selected = Boolean(selection && start < selection.end && end > selection.start);
    const active = Boolean(activeWord && start < activeWord.end && end > activeWord.start);
    const classes = [
      selected ? "is-selected" : "",
      active ? "is-active-word" : "",
    ].filter(Boolean).join(" ");
    nodes.push(
      <span key={`text-${start}-${end}`} className={classes || undefined}>
        {value.slice(start, end)}
      </span>,
    );
  });
  return nodes;
}

export function LyricsTextArea({
  id,
  value,
  placeholder,
  describedBy,
  playbackCursor: keyboardCursor,
  playbackWord: keyboardWord,
  playbackSelection: keyboardSelection,
  audio = null,
  playbackSession = null,
  currentSample = 0,
  totalSamples = 0,
  readOnly = false,
  resetCursorKey = 0,
  onChange,
  onKeyDown,
  onSelectionChange,
  onPlaybackViewDismiss,
}: LyricsTextAreaProps) {
  const sample = Math.max(0, Math.min(totalSamples, currentSample));
  const visual = getTextPlaybackVisual(playbackSession, audio, sample);
  const playbackCursor = visual?.cursor ?? keyboardCursor;
  const playbackWord = visual?.activeWord ?? keyboardWord;
  const playbackSelection = visual?.selection ?? keyboardSelection;
  const textareaRef = useRef<HTMLTextAreaElement>(null);
  const playbackCaretRef = useRef<HTMLSpanElement>(null);
  const trackRef = useRef<HTMLDivElement>(null);
  const dragOffset = useRef(0);
  const activePointer = useRef<number | null>(null);
  const [metrics, setMetrics] = useState(INITIAL_METRICS);
  const [textScrollTop, setTextScrollTop] = useState(0);
  const playbackView = playbackCursor !== null;

  // Apply the native selection after all commit-time selection restoration,
  // including the nested render caused by dismissing the playback overlay.
  useEffect(() => {
    if (!resetCursorKey) return;
    const frame = requestAnimationFrame(() => {
      const textarea = textareaRef.current;
      if (!textarea) return;
      textarea.setSelectionRange(0, 0);
      textarea.scrollTop = 0;
      textarea.scrollLeft = 0;
      setTextScrollTop(0);
    });
    return () => cancelAnimationFrame(frame);
  }, [resetCursorKey]);

  const syncMetrics = useCallback(() => {
    const textarea = textareaRef.current;
    const track = trackRef.current;
    if (!textarea || !track) return;
    const trackHeight = track.clientHeight;
    const maxScroll = Math.max(0, textarea.scrollHeight - textarea.clientHeight);
    setTextScrollTop(textarea.scrollTop);
    const thumbHeight = maxScroll === 0
      ? trackHeight
      : Math.min(trackHeight, Math.max(34, trackHeight * textarea.clientHeight / textarea.scrollHeight));
    const maxThumbTop = Math.max(0, trackHeight - thumbHeight);
    const percentage = maxScroll === 0 ? 0 : textarea.scrollTop / maxScroll;
    setMetrics({
      top: maxThumbTop * percentage,
      height: thumbHeight,
      trackHeight,
      percentage,
      disabled: maxScroll === 0,
    });
  }, []);

  useLayoutEffect(() => {
    syncMetrics();
  }, [syncMetrics, value]);

  useLayoutEffect(() => {
    const textarea = textareaRef.current;
    const caret = playbackCaretRef.current;
    if (!textarea || !caret || playbackCursor === null) return;
    const bounds = textarea.getBoundingClientRect();
    const caretBounds = caret.getBoundingClientRect();
    const margin = Math.min(24, bounds.height * 0.14);
    let nextScrollTop = textarea.scrollTop;
    if (caretBounds.top < bounds.top + margin) {
      nextScrollTop += caretBounds.top - bounds.top - margin;
    } else if (caretBounds.bottom > bounds.bottom - margin) {
      nextScrollTop += caretBounds.bottom - bounds.bottom + margin;
    }
    if (Math.abs(nextScrollTop - textarea.scrollTop) > 1) {
      textarea.scrollTop = Math.max(
        0,
        Math.min(textarea.scrollHeight - textarea.clientHeight, nextScrollTop),
      );
      syncMetrics();
    }
  }, [playbackCursor, syncMetrics]);

  useEffect(() => {
    const textarea = textareaRef.current;
    const track = trackRef.current;
    if (!textarea || !track) return;
    const observer = typeof ResizeObserver === "undefined"
      ? null
      : new ResizeObserver(syncMetrics);
    observer?.observe(textarea);
    observer?.observe(track);
    window.addEventListener("resize", syncMetrics);
    return () => {
      observer?.disconnect();
      window.removeEventListener("resize", syncMetrics);
    };
  }, [syncMetrics]);

  const scrollFromPointer = (clientY: number) => {
    const textarea = textareaRef.current;
    const track = trackRef.current;
    if (!textarea || !track) return;
    const maxScroll = Math.max(0, textarea.scrollHeight - textarea.clientHeight);
    const maxThumbTop = Math.max(0, track.clientHeight - metrics.height);
    if (maxScroll === 0 || maxThumbTop === 0) return;
    const trackTop = track.getBoundingClientRect().top;
    const thumbTop = Math.max(0, Math.min(
      maxThumbTop,
      clientY - trackTop - dragOffset.current,
    ));
    textarea.scrollTop = (thumbTop / maxThumbTop) * maxScroll;
    syncMetrics();
  };

  const onPointerDown = (event: PointerEvent<HTMLDivElement>) => {
    const track = trackRef.current;
    if (!track || metrics.disabled) return;
    event.preventDefault();
    const thumb = track.querySelector<HTMLElement>(".lyrics-scroll-thumb");
    const thumbRect = thumb?.getBoundingClientRect();
    dragOffset.current = thumbRect && event.clientY >= thumbRect.top && event.clientY <= thumbRect.bottom
      ? event.clientY - thumbRect.top
      : metrics.height / 2;
    activePointer.current = event.pointerId;
    track.setPointerCapture(event.pointerId);
    scrollFromPointer(event.clientY);
  };

  const onPointerMove = (event: PointerEvent<HTMLDivElement>) => {
    if (activePointer.current === event.pointerId) scrollFromPointer(event.clientY);
  };

  const finishPointer = (event: PointerEvent<HTMLDivElement>) => {
    if (activePointer.current !== event.pointerId) return;
    activePointer.current = null;
    if (event.currentTarget.hasPointerCapture(event.pointerId)) {
      event.currentTarget.releasePointerCapture(event.pointerId);
    }
  };

  const onScrollbarKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    const textarea = textareaRef.current;
    if (!textarea || metrics.disabled) return;
    const page = Math.max(40, textarea.clientHeight * 0.8);
    const step = 34;
    const maxScroll = Math.max(0, textarea.scrollHeight - textarea.clientHeight);
    const destinations: Record<string, number> = {
      ArrowUp: textarea.scrollTop - step,
      ArrowDown: textarea.scrollTop + step,
      PageUp: textarea.scrollTop - page,
      PageDown: textarea.scrollTop + page,
      Home: 0,
      End: maxScroll,
    };
    const destination = destinations[event.key];
    if (destination === undefined) return;
    event.preventDefault();
    textarea.scrollTop = Math.max(0, Math.min(maxScroll, destination));
    syncMetrics();
  };

  const handleChange = (event: ChangeEvent<HTMLTextAreaElement>) => {
    onChange(event.currentTarget.value);
    onSelectionChange({
      start: event.currentTarget.selectionStart,
      end: event.currentTarget.selectionEnd,
    });
    requestAnimationFrame(syncMetrics);
  };

  return (
    <div className="lyrics-editor" data-current-sample={sample} data-total-samples={totalSamples}>
      {playbackView && (
        <div className="lyrics-playback-overlay" aria-hidden="true" data-testid="display-text-playback-cursor">
          <div
            className="lyrics-playback-content text-[14px] leading-6"
            style={{ transform: `translateY(-${textScrollTop}px)` }}
          >
            {playbackTextNodes(
              value,
              playbackCursor,
              playbackWord,
              playbackSelection,
              (node) => { playbackCaretRef.current = node; },
            )}
          </div>
        </div>
      )}
      <textarea
        ref={textareaRef}
        id={id}
        data-testid="input-speech-text"
        className={`mac-input scanline lyrics-textarea text-[14px] leading-6${playbackView ? " is-playback-view" : ""}`}
        value={value}
        onChange={handleChange}
        onScroll={syncMetrics}
        onKeyDown={onKeyDown}
        onSelect={(event) => onSelectionChange({
          start: event.currentTarget.selectionStart,
          end: event.currentTarget.selectionEnd,
        })}
        onClick={(event) => onSelectionChange({
          start: event.currentTarget.selectionStart,
          end: event.currentTarget.selectionEnd,
        })}
        onKeyUp={(event) => onSelectionChange({
          start: event.currentTarget.selectionStart,
          end: event.currentTarget.selectionEnd,
        })}
        onPointerDown={() => {
          if (!readOnly) onPlaybackViewDismiss();
        }}
        onFocus={() => {
          if (!readOnly) onPlaybackViewDismiss();
        }}
        readOnly={readOnly}
        placeholder={placeholder}
        aria-describedby={describedBy}
      />
      <div
        ref={trackRef}
        className={`lyrics-scroll-track${metrics.disabled ? " is-disabled" : ""}`}
        role="scrollbar"
        aria-label="Lyrics scroll bar"
        aria-controls={id}
        aria-orientation="vertical"
        aria-valuemin={0}
        aria-valuemax={100}
        aria-valuenow={Math.round(metrics.percentage * 100)}
        aria-valuetext={`${Math.round(metrics.percentage * 100)}% scrolled`}
        aria-disabled={metrics.disabled}
        tabIndex={metrics.disabled ? -1 : 0}
        onPointerDown={onPointerDown}
        onPointerMove={onPointerMove}
        onPointerUp={finishPointer}
        onPointerCancel={finishPointer}
        onWheel={(event) => {
          if (!textareaRef.current || metrics.disabled) return;
          event.preventDefault();
          textareaRef.current.scrollTop += event.deltaY;
          syncMetrics();
        }}
        onKeyDown={onScrollbarKeyDown}
      >
        <span
          className="lyrics-scroll-thumb"
          style={{ height: `${metrics.height}px`, transform: `translateY(${metrics.top}px)` }}
        />
      </div>
    </div>
  );
}
