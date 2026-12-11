import type { DrawingDocument, RibbonSettings } from './types';
import type { RailroadArtwork } from './railroad';

export function buildRailroadArtworkAsync(document: DrawingDocument, ribbon: RibbonSettings):
  { promise: Promise<RailroadArtwork>; cancel: () => void } {
  const worker = new Worker(new URL('./railroad.worker.ts', import.meta.url), { type: 'module' });
  let settled = false, rejectJob: (error: Error) => void = () => {};
  const promise = new Promise<RailroadArtwork>((resolve, reject) => {
    rejectJob = reject;
    worker.onmessage = event => {
      if (settled) return;
      settled = true; worker.terminate();
      if (event.data.error) reject(new Error(event.data.error));
      else resolve(event.data.result);
    };
    worker.onerror = event => {
      if (settled) return;
      settled = true; worker.terminate();
      reject(new Error(event.message || 'Railroad drawing failed. Original artwork is kept.'));
    };
    try { worker.postMessage({ document, ribbon }); }
    catch (error) {
      settled = true; worker.terminate();
      reject(error instanceof Error ? error : new Error(String(error)));
    }
  });
  return { promise, cancel: () => {
    if (settled) return;
    settled = true; worker.terminate();
    rejectJob(new DOMException('Railroad refinement cancelled. Original artwork is kept.', 'AbortError'));
  } };
}
