import { useEffect, useLayoutEffect, useRef, useState } from "react";
import type { RenderedAudio } from "../core/types";
import type { SegmentedTake } from "../core/segmentedTake";
import { drawTakeRegions } from "./drawTakeRegions";
import { waveformBinPixel, waveformTrackWidth } from "./waveformGeometry";

interface SpeechWaveformProps {
  audio: RenderedAudio | null;
  currentSample: number;
  totalSamples: number;
  playing: boolean;
  zoom: number;
  onZoomChange: (zoom: number) => void;
  emptyMessage?: string;
  take?: SegmentedTake | null;
  onTakeReady?: (takeId: number) => void;
  sustaining?: boolean;
  performanceMode?: boolean;
  referenceDurationSeconds?: number;
}

const ZOOM_LEVELS = [1, 2, 4, 8];

function drawTake(canvas: HTMLCanvasElement, audio: RenderedAudio | null, take: SegmentedTake | null, zoom: number) {
  const context = canvas.getContext("2d");
  if (!context) return;

  const bounds = canvas.getBoundingClientRect();
  const ratio = Math.min(window.devicePixelRatio || 1, 2);
  const width = Math.max(1, Math.floor(bounds.width * ratio));
  const height = Math.max(1, Math.floor(bounds.height * ratio));
  if (canvas.width !== width || canvas.height !== height) {
    canvas.width = width;
    canvas.height = height;
  }
  context.setTransform(ratio, 0, 0, ratio, 0, 0);
  context.clearRect(0, 0, bounds.width, bounds.height);
  if (take && take.audio === audio) drawTakeRegions(context, bounds.width, bounds.height, take, zoom);

  const middle = bounds.height / 2;
  context.strokeStyle = "rgba(24, 52, 73, 0.20)";
  context.lineWidth = 1;
  context.setLineDash([3, 4]);
  context.beginPath();
  context.moveTo(0, middle);
  context.lineTo(bounds.width, middle);
  context.stroke();
  context.setLineDash([]);

  if (!audio?.samples.length) return;

  const bins = Math.max(1, Math.floor(bounds.width * ratio));
  let peak = 0;
  for (let index = 0; index < audio.samples.length; index++) {
    peak = Math.max(peak, Math.abs(audio.samples[index]));
  }
  const scale = peak > 1e-7 ? (height * 0.43) / peak : 0;
  context.strokeStyle = "#168cff";
  context.lineWidth = Math.max(1, ratio);
  context.beginPath();

  for (let bin = 0; bin < bins; bin++) {
    const start = Math.floor((bin / bins) * audio.samples.length);
    const end = Math.max(start + 1, Math.floor(((bin + 1) / bins) * audio.samples.length));
    let minimum = 0;
    let maximum = 0;
    for (let sampleIndex = start; sampleIndex < Math.min(end, audio.samples.length); sampleIndex++) {
      const value = audio.samples[sampleIndex];
      minimum = Math.min(minimum, value);
      maximum = Math.max(maximum, value);
    }
    const x = waveformBinPixel(bin, bins, bounds.width);
    context.moveTo(x, middle - maximum * scale / ratio);
    context.lineTo(x, middle - minimum * scale / ratio);
  }
  context.stroke();
}

export function SpeechWaveform({
  audio,
  currentSample,
  totalSamples,
  playing,
  zoom,
  onZoomChange,
  emptyMessage = "Render to see your waveform",
  take = null,
  onTakeReady,
  sustaining = false,
  performanceMode = false,
  referenceDurationSeconds = 0,
}: SpeechWaveformProps) {
  const progress = totalSamples > 0 ? Math.max(0, Math.min(totalSamples, currentSample)) / totalSamples : 0;
  const viewportRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [viewportWidth, setViewportWidth] = useState(0);
  const durationSeconds = audio ? audio.samples.length / audio.sampleRate : 0;
  const trackWidth = waveformTrackWidth(
    viewportWidth,
    zoom,
    durationSeconds,
    performanceMode && referenceDurationSeconds > 0 ? referenceDurationSeconds : durationSeconds,
  );

  useEffect(() => {
    const viewport = viewportRef.current;
    if (!viewport) return;
    const update = () => setViewportWidth(viewport.clientWidth);
    update();
    if (typeof ResizeObserver === "undefined") {
      window.addEventListener("resize", update);
      return () => window.removeEventListener("resize", update);
    }
    const observer = new ResizeObserver(update);
    observer.observe(viewport);
    return () => observer.disconnect();
  }, []);

  useLayoutEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    let drawnWidth = -1, drawnHeight = -1;
    const draw = () => {
      const bounds = canvas.getBoundingClientRect();
      if (bounds.width === drawnWidth && bounds.height === drawnHeight) return;
      drawnWidth = bounds.width;
      drawnHeight = bounds.height;
      drawTake(canvas, audio, take, zoom);
    };
    draw();
    const firstFrame = requestAnimationFrame(() => {
      const ready = () => { if (take && audio === take.audio) onTakeReady?.(take.takeId); };
      ready();
    });

    if (typeof ResizeObserver === "undefined") {
      window.addEventListener("resize", draw);
      return () => { cancelAnimationFrame(firstFrame); window.removeEventListener("resize", draw); };
    }
    const observer = new ResizeObserver(draw);
    observer.observe(canvas);
    return () => { cancelAnimationFrame(firstFrame); observer.disconnect(); };
  }, [audio, trackWidth, take, zoom, onTakeReady]);

  useEffect(() => {
    const viewport = viewportRef.current;
    if (!viewport || viewportWidth <= 0) return;
    if (!audio) {
      viewport.scrollLeft = 0;
      return;
    }
    const playheadX = Math.max(0, Math.min(1, progress)) * trackWidth;
    const maxScroll = Math.max(0, viewport.scrollWidth - viewport.clientWidth);
    const leftEdge = viewport.scrollLeft + viewportWidth * 0.12;
    const rightEdge = viewport.scrollLeft + viewportWidth * 0.85;
    if (currentSample === 0) viewport.scrollLeft = 0;
    else if (playheadX < leftEdge || playheadX > rightEdge) {
      viewport.scrollLeft = Math.max(0, Math.min(maxScroll, playheadX - viewportWidth * 0.2));
    }
  }, [audio, progress, playing, trackWidth, viewportWidth]);

  return (
    <div
      className="speech-waveform-shell"
      data-testid="waveform-zoom-shell"
      data-current-sample={currentSample}
      data-total-samples={totalSamples}
      data-take-id={take?.takeId}
      data-sustaining={sustaining}
      data-zoom={zoom}
      data-duration-seconds={durationSeconds}
      data-track-width={trackWidth}
    >
      <div className="speech-waveform-toolbar">
        <span className="mono">{sustaining ? "Holding vowel core" : "Waveform zoom"}</span>
        <div className="speech-waveform-zoom-controls" role="group" aria-label="Waveform zoom">
          {ZOOM_LEVELS.map((level) => (
            <button
              key={level}
              type="button"
              className={`waveform-zoom-button${zoom === level ? " is-active" : ""}`}
              aria-pressed={zoom === level}
              data-testid={`button-waveform-zoom-${level}`}
              onClick={() => onZoomChange(level)}
            >
              {level === 1 ? "Fit" : `${level}×`}
            </button>
          ))}
        </div>
        <span className="mono waveform-scroll-hint">{zoom === 1 ? "Whole take" : "Scroll to inspect"}</span>
      </div>
      <div
        ref={viewportRef}
        className="speech-waveform-viewport"
        role="group"
        aria-label="Scrollable speech waveform"
        data-testid="display-waveform-viewport"
      >
        <div
          className="speech-waveform-track"
          style={{ width: `${Math.max(1, trackWidth)}px` }}
          role="img"
          aria-label={audio ? `Speech recording waveform at ${Math.round(progress * 100)} percent` : "Speech waveform preview"}
          data-testid="display-waveform"
        >
          <canvas ref={canvasRef} className="speech-waveform-canvas" aria-hidden="true" />
          {audio && (
            <div
              className={`speech-waveform-playhead${playing ? " is-playing" : ""}`}
              style={{ left: `${Math.max(0, Math.min(1, progress)) * 100}%` }}
              aria-hidden="true"
              data-testid="waveform-playhead"
            />
          )}
        </div>
        {!audio && (
          <span className="speech-waveform-empty mono">
            {emptyMessage}
          </span>
        )}
      </div>
      <div className="mono speech-waveform-scale" aria-hidden="true">
        <span>{take ? `Words · ${take.syllables.length} rule syllables · green vowel cores · orange SDF contour` : zoom === 1 ? "Full take" : `Detail view · ${zoom}×`}</span>
        <span>44.1 kHz</span>
      </div>
    </div>
  );
}
