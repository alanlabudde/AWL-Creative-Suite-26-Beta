import { useCallback, useEffect, useRef, useState } from 'react';
import type { DrawingRecorder } from '@/lib/conway-way/drawing/document';
import type { RibbonSettings } from '@/lib/conway-way/drawing/types';
import { paintRailroadArtwork, type RailroadArtwork } from '@/lib/conway-way/drawing/railroad';
import { buildRailroadArtworkAsync } from '@/lib/conway-way/drawing/railroad-client';

/**
 * Live Railroad view. Rails are built from the retained structural paths in a
 * background worker and painted into their own canvas layer covering the frame.
 * The original painting canvas is never touched.
 *
 * Scheduling: one coalesced worker job at a time. Revisions arriving while a job
 * runs only mark the view dirty; when the job finishes its (possibly stale)
 * result is shown and, after a ~200ms throttle, one job for the newest state
 * starts. In-flight jobs are never cancelled while drawing, so output keeps
 * appearing during long strokes.
 */
const THROTTLE_MS = 200;

type Job = { key: string; promise: Promise<RailroadArtwork>; cancel: () => void };

export interface RailroadViewOptions {
  recorder: DrawingRecorder | null;
  enabled: boolean;
  ribbon: RibbonSettings;
  lineWidth: number;
  background: string;
  canvasRef: React.RefObject<HTMLCanvasElement | null>;
  torusOffsetRef: React.MutableRefObject<{ x: number; y: number }>;
  frameWidth: number;
  frameHeight: number;
  /** Changes whenever the layer canvas is resized so the last result is re-painted. */
  viewportKey: string;
}

export function useRailroadView(o: RailroadViewOptions) {
  const { recorder, enabled, ribbon, lineWidth, background, canvasRef, torusOffsetRef, frameWidth, frameHeight, viewportKey } = o;
  const [status, setStatus] = useState('');
  const [isStale, setIsStale] = useState(false);
  const jobRef = useRef<Job | null>(null);
  const resultRef = useRef<{ key: string; artwork: RailroadArtwork } | null>(null);
  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const ribbonRef = useRef(ribbon); ribbonRef.current = ribbon;
  const lineWidthRef = useRef(lineWidth); lineWidthRef.current = lineWidth;
  const backgroundRef = useRef(background); backgroundRef.current = background;
  const enabledRef = useRef(enabled); enabledRef.current = enabled;
  const frameRef = useRef({ w: frameWidth, h: frameHeight }); frameRef.current = { w: frameWidth, h: frameHeight };

  const currentKey = useCallback(() =>
    `${recorder?.revision ?? 0}|${JSON.stringify(ribbonRef.current)}`, [recorder]);

  const paint = useCallback(() => {
    const canvas = canvasRef.current;
    const ctx = canvas?.getContext('2d');
    if (!canvas || !ctx) return;
    ctx.setTransform(1, 0, 0, 1, 0, 0);
    ctx.clearRect(0, 0, canvas.width, canvas.height);
    if (!enabledRef.current) return;
    const ox = Math.round(torusOffsetRef.current.x), oy = Math.round(torusOffsetRef.current.y);
    const { w, h } = frameRef.current;
    ctx.save();
    ctx.beginPath(); ctx.rect(ox, oy, w, h); ctx.clip();
    ctx.translate(ox, oy);
    // Opaque frame fill so the centre paths on the painting canvas are hidden.
    ctx.fillStyle = backgroundRef.current;
    ctx.fillRect(0, 0, w, h);
    const art = resultRef.current?.artwork;
    if (art) paintRailroadArtwork(ctx, art, { lineWidth: lineWidthRef.current });
    ctx.restore();
  }, [canvasRef, torusOffsetRef]);

  const startJob = useCallback((): Job | null => {
    if (!recorder) return null;
    const key = currentKey();
    const job = buildRailroadArtworkAsync(recorder.document, ribbonRef.current);
    const tracked: Job = { key, promise: job.promise, cancel: job.cancel };
    jobRef.current = tracked;
    setStatus('Laying track...');
    job.promise.then(artwork => {
      if (jobRef.current !== tracked) return;
      jobRef.current = null;
      resultRef.current = { key, artwork };
      const stale = key !== currentKey();
      setIsStale(stale);
      setStatus(artwork.warnings.length ? artwork.warnings.join(' ') : stale ? 'Refining rails...' : '');
      paint();
      if (stale && enabledRef.current) scheduleRef.current();
    }, (err: unknown) => {
      if (jobRef.current !== tracked) return;
      jobRef.current = null;
      const text = err instanceof Error ? err.message : String(err);
      if (!/cancel/i.test(text)) setStatus(`${text} The last completed rails stay visible.`);
    });
    return tracked;
  }, [recorder, currentKey, paint]);

  const schedule = useCallback(() => {
    if (!enabledRef.current || timerRef.current || jobRef.current) return;
    if (resultRef.current?.key === currentKey()) return;
    timerRef.current = setTimeout(() => {
      timerRef.current = null;
      if (!enabledRef.current || jobRef.current) return;
      if (resultRef.current?.key === currentKey()) { setIsStale(false); return; }
      setIsStale(true);
      startJob();
    }, THROTTLE_MS);
  }, [currentKey, startJob]);
  const scheduleRef = useRef(schedule); scheduleRef.current = schedule;

  useEffect(() => {
    if (!recorder || !enabled) return;
    const off = recorder.subscribe(() => scheduleRef.current());
    scheduleRef.current();
    return () => { off(); };
  }, [recorder, enabled]);

  // Settings or styling changed: re-paint the last result now, rebuild if the key changed.
  const ribbonKey = JSON.stringify(ribbon);
  useEffect(() => { paint(); schedule(); }, [enabled, ribbonKey, lineWidth, background, frameWidth, frameHeight, viewportKey, paint, schedule]);

  useEffect(() => () => {
    if (timerRef.current) clearTimeout(timerRef.current);
    jobRef.current?.cancel(); jobRef.current = null;
  }, []);

  /** For saving: resolves with rails built from the full current record, never a stale result. */
  const getFreshArtwork = useCallback(async (): Promise<RailroadArtwork> => {
    for (let attempt = 0; attempt < 8; attempt++) {
      const key = currentKey();
      if (resultRef.current?.key === key) return resultRef.current.artwork;
      const running = jobRef.current;
      if (running) {
        try { await running.promise; } catch { /* rebuild below */ }
        continue;
      }
      if (timerRef.current) { clearTimeout(timerRef.current); timerRef.current = null; }
      const job = startJob();
      if (!job) throw new Error('No drawing record is available.');
      await job.promise;
    }
    throw new Error('The drawing kept changing while saving. Pause drawing and save again.');
  }, [currentKey, startJob]);

  return { status, isStale, getFreshArtwork };
}
