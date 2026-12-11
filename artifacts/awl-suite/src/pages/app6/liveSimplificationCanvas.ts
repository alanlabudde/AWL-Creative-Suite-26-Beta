import type { DrawingDocument, RecordedStroke } from '../../lib/conway-way/drawing/types';
import { drawTorusLine as drawTorusLinePure } from './torusDrawing';

export type LivePointerSample = {
  x: number; y: number; time?: number; speed?: number;
  color?: string; width?: number; opacity?: number;
};

/** Sources whose visible linework can be redrawn from retained vector samples. */
export function isLiveSimplificationSource(source: string): boolean {
  return source === 'live-pointer-master' ||
    /^(?:pendulum-|gravity(?:-|$)|sun(?:-|$)|moon(?:-|$))/.test(source);
}

/**
 * Sources shown as vector lines with editable vertices. This adds hand strokes
 * whose full pointer path was saved while an effect kept them on the painting.
 * Those stay painted normally; only their vector view appears in the overlay.
 */
export function isVectorOverlaySource(source: string): boolean {
  return source === 'pointer-master' || isLiveSimplificationSource(source);
}

/** Runs one preview calculation at a time and keeps only the newest queued request. */
export class LatestOnlyTaskQueue {
  private pending: (() => Promise<void>) | null = null;
  private running = false;
  private timer: ReturnType<typeof setTimeout> | null = null;
  private lastStartedAt = 0;

  constructor(private readonly minimumIntervalMs = 800) {}

  enqueue(task: () => Promise<void>): void {
    this.pending = task;
    void this.drain();
  }

  clear(): void {
    this.pending = null;
    if (this.timer) clearTimeout(this.timer);
    this.timer = null;
  }

  private async drain(): Promise<void> {
    if (this.running || this.timer || !this.pending) return;
    const delay = Math.max(0, this.minimumIntervalMs - (Date.now() - this.lastStartedAt));
    if (delay > 0) {
      this.timer = setTimeout(() => {
        this.timer = null;
        void this.drain();
      }, delay);
      return;
    }

    const task = this.pending;
    this.pending = null;
    this.running = true;
    this.lastStartedAt = Date.now();
    try {
      try {
        await task();
      } catch {
        // Each submitted preview owns its user-visible error handling.
      }
    } finally {
      this.running = false;
      if (this.pending) void this.drain();
    }
  }
}

/** Keep strokes on the main canvas unless they will be redrawn from a retained master. */
export function resolveLiveSimplificationTarget<T>(
  mainCanvas: T,
  simplificationCanvas: T | null,
  eligible: boolean,
  simplifying: boolean,
): T {
  return eligible && simplifying && simplificationCanvas ? simplificationCanvas : mainCanvas;
}

export function createLiveSimplificationDocument(
  document: DrawingDocument,
  activePoints: readonly LivePointerSample[],
  activeStyle: Pick<RecordedStroke, 'color' | 'width' | 'opacity' | 'blendMode'>,
  includeVectorOverlaySources = false,
): DrawingDocument {
  const keep = includeVectorOverlaySources ? isVectorOverlaySource : isLiveSimplificationSource;
  const retained = document.strokes
    .filter(stroke => keep(stroke.source))
    .map(stroke => {
      const points = (stroke.masterPoints ?? stroke.points).map(point => ({ ...point }));
      return { ...stroke, points, masterPoints: points };
    });
  const active: RecordedStroke[] = activePoints.length > 1 ? (() => {
    const points = activePoints.map(point => ({ ...point }));
    return [{
      id: 'active-pointer-master',
      source: 'live-pointer-master',
      seed: 0,
      ...activeStyle,
      points,
      masterPoints: points,
    }];
  })() : [];
  return { ...document, strokes: [...retained, ...active] };
}

export function paintLiveSimplificationLayer(
  ctx: CanvasRenderingContext2D,
  document: DrawingDocument,
  canvasWidth: number,
  canvasHeight: number,
  torusWidth: number,
  torusHeight: number,
  offsetX: number,
  offsetY: number,
  antiAliasing: boolean,
): void {
  const canvas = ctx.canvas;
  if (canvas.width !== canvasWidth) canvas.width = canvasWidth;
  if (canvas.height !== canvasHeight) canvas.height = canvasHeight;
  ctx.setTransform(1, 0, 0, 1, 0, 0);
  ctx.clearRect(0, 0, canvasWidth, canvasHeight);

  for (const stroke of document.strokes) {
    // Painted-only strokes keep their original pixels; never paint them twice.
    if (!isLiveSimplificationSource(stroke.source)) continue;
    ctx.save();
    ctx.globalCompositeOperation = stroke.blendMode === 'invert'
      ? 'difference'
      : stroke.blendMode ?? 'source-over';
    ctx.lineCap = 'round';
    ctx.lineJoin = 'round';
    for (let index = 1; index < stroke.points.length; index++) {
      const from = stroke.points[index - 1];
      const to = stroke.points[index];
      if (Math.hypot(to.x - from.x, to.y - from.y) < 1e-9) continue;
      ctx.strokeStyle = to.color ?? from.color ?? stroke.color;
      ctx.globalAlpha = to.opacity ?? from.opacity ?? stroke.opacity;
      ctx.lineWidth = to.width ?? from.width ?? stroke.width;
      drawTorusLinePure(
        ctx, from.x, from.y, to.x, to.y, offsetX, offsetY,
        torusWidth, antiAliasing, null, torusHeight,
      );
    }
    ctx.restore();
  }
}
