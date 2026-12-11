/**
 * Rendering infrastructure only. Formula/colour code marks the signal dirty;
 * it does not need to know about timers, animation frames, or page visibility.
 */
export type FractalFrameScheduler = ReturnType<typeof createFractalFrameScheduler>;

export function createRenderSignal(wake: (preserveQuality?: boolean) => void) {
  let dirty = true;
  return {
    get current() { return dirty; },
    set current(value: boolean) {
      dirty = value;
      if (value) wake();
    },
    /** Visibility, capture, and viewport maintenance are not parameter edits. */
    invalidate(preserveQuality = false) {
      dirty = true;
      wake(preserveQuality);
    },
  };
}

export function createFractalFrameScheduler(
  draw: FrameRequestCallback,
  requestFrame: typeof requestAnimationFrame = requestAnimationFrame,
  cancelFrame: typeof cancelAnimationFrame = cancelAnimationFrame,
) {
  let frame: number | null = null;
  let drawing = false;
  let suspended = false;
  let disposed = false;
  const scheduler = {
    get active() { return frame !== null || drawing; },
    request() {
      if (disposed || suspended || frame !== null) return;
      frame = requestFrame(time => {
        frame = null;
        drawing = true;
        try { draw(time); } finally { drawing = false; }
      });
    },
    cancel() {
      if (frame !== null) cancelFrame(frame);
      frame = null;
    },
    setSuspended(value: boolean) {
      suspended = value;
      if (value) scheduler.cancel();
    },
    dispose() {
      disposed = true;
      scheduler.cancel();
    },
  };
  return scheduler;
}
