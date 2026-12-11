import { prepareDrawing } from './prepare';
import type { DrawingDocument, DrawingSettings } from './types';

self.onmessage = (event: MessageEvent<{ document: DrawingDocument; settings: DrawingSettings; heavy: boolean }>) => {
  try {
    const { document, settings, heavy } = event.data;
    const result = prepareDrawing(document, settings, heavy, text => self.postMessage({ type: 'progress', text }));
    self.postMessage({ type: 'result', result });
  } catch (error) {
    self.postMessage({ type: 'error', message: error instanceof Error ? error.message : String(error),
      retryable: !!(error && typeof error === 'object' && 'retryable' in error && error.retryable) });
  }
};
