import type { DrawingDocument, DrawingSettings, PreparedDrawing } from './types';

export function prepareDrawingAsync(document: DrawingDocument, settings: DrawingSettings,
  options: { heavy?: boolean; onProgress?: (text: string) => void } = {},
): { promise: Promise<PreparedDrawing>; cancel: () => void } {
  const worker = new Worker(new URL('./prepare.worker.ts', import.meta.url), { type: 'module' });
  let settled = false, rejectJob: (error: Error) => void = () => {};
  const promise = new Promise<PreparedDrawing>((resolve, reject) => {
    rejectJob = reject;
    worker.onmessage = event => {
      if (settled) return;
      if (event.data.type === 'progress') { options.onProgress?.(event.data.text); return; }
      settled = true; worker.terminate();
      if (event.data.type === 'result') resolve(event.data.result);
      else reject(Object.assign(new Error(event.data.message), { retryable: event.data.retryable }));
    };
    worker.onerror = event => {
      if (settled) return;
      settled = true; worker.terminate(); reject(new Error(event.message || 'Drawing worker failed. Previous artwork was kept.'));
    };
    worker.postMessage({ document, settings, heavy: !!options.heavy });
  });
  return { promise, cancel: () => {
    if (settled) return;
    settled = true; worker.terminate(); rejectJob(new DOMException('Drawing preparation cancelled; previous artwork kept.', 'AbortError'));
  } };
}
