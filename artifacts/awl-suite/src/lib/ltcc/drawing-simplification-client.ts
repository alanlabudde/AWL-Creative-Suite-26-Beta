import type { DrawingDocument, DrawingSettings, PreparedDrawing, PreparationProgress } from '../conway-way/drawing/types';
import { cloneDrawingWithFullMasters } from './drawing-simplification';

export interface SimplificationJob {
  promise: Promise<PreparedDrawing>;
  cancel: () => void;
}

let nextRequestId = 1;

export function prepareLtccDrawingAsync(
  document: DrawingDocument,
  settings: DrawingSettings,
  options: { heavy?: boolean; onProgress?: PreparationProgress } = {},
): SimplificationJob {
  const id = nextRequestId++;
  const worker = new Worker(new URL('./drawing-simplification.worker.ts', import.meta.url), { type: 'module' });
  let settled = false;
  let rejectPromise: (error: Error) => void = () => {};

  const promise = new Promise<PreparedDrawing>((resolve, reject) => {
    rejectPromise = reject;
    worker.addEventListener('message', (event: MessageEvent<{
      id: number; type: 'progress' | 'result' | 'error'; text?: string;
      value?: PreparedDrawing; message?: string;
    }>) => {
      if (event.data.id !== id || settled) return;
      if (event.data.type === 'progress') {
        options.onProgress?.(event.data.text ?? 'Preparing LTCC preview…');
        return;
      }
      settled = true;
      worker.terminate();
      if (event.data.type === 'result' && event.data.value) resolve(event.data.value);
      else reject(new Error(event.data.message ?? 'LTCC drawing preparation failed.'));
    });
    worker.addEventListener('error', event => {
      if (settled) return;
      settled = true;
      worker.terminate();
      reject(new Error(event.message || 'LTCC preparation worker failed.'));
    });
    worker.postMessage({ id, document: cloneDrawingWithFullMasters(document), settings, heavy: !!options.heavy });
  });

  return {
    promise,
    cancel: () => {
      if (settled) return;
      settled = true;
      worker.terminate();
      rejectPromise(new Error('LTCC preparation cancelled.'));
    },
  };
}

export interface DrawingSimplificationJob {
  promise: Promise<DrawingDocument>;
  cancel: () => void;
}

/** Simplifies retained source paths in a worker without preparing a Conway packet. */
export function simplifyDrawingDocumentAsync(
  document: DrawingDocument,
  tolerance: number,
): DrawingSimplificationJob {
  const id = nextRequestId++;
  const worker = new Worker(new URL('./drawing-simplification.worker.ts', import.meta.url), { type: 'module' });
  let settled = false;
  let rejectPromise: (error: Error) => void = () => {};
  const promise = new Promise<DrawingDocument>((resolve, reject) => {
    rejectPromise = reject;
    worker.addEventListener('message', (event: MessageEvent<{
      id: number; type: 'simplified-result' | 'error'; value?: DrawingDocument; message?: string;
    }>) => {
      if (event.data.id !== id || settled) return;
      settled = true;
      worker.terminate();
      if (event.data.type === 'simplified-result' && event.data.value) resolve(event.data.value);
      else reject(new Error(event.data.message ?? 'Live drawing simplification failed.'));
    });
    worker.addEventListener('error', event => {
      if (settled) return;
      settled = true;
      worker.terminate();
      reject(new Error(event.message || 'Live drawing simplification worker failed.'));
    });
    worker.postMessage({
      id, task: 'simplify-only', document: cloneDrawingWithFullMasters(document), tolerance, heavy: false,
      settings: { tolerance } as DrawingSettings,
    });
  });
  return {
    promise,
    cancel: () => {
      if (settled) return;
      settled = true;
      worker.terminate();
      rejectPromise(new Error('Live drawing simplification cancelled.'));
    },
  };
}
