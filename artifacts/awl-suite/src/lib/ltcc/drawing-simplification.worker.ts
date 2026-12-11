import type { DrawingDocument, DrawingSettings, PreparedDrawing } from '../conway-way/drawing/types';
import { simplifyDrawingDocument } from './drawing-simplification';
import { preparePeriodicDrawing } from './periodicDrawing';

type Request = {
  id: number;
  task?: 'prepare' | 'simplify-only';
  document: DrawingDocument;
  settings: DrawingSettings;
  tolerance?: number;
  heavy: boolean;
};

type Response =
  | { id: number; type: 'progress'; text: string }
  | { id: number; type: 'result'; value: PreparedDrawing }
  | { id: number; type: 'simplified-result'; value: DrawingDocument }
  | { id: number; type: 'error'; message: string };

self.addEventListener('message', (event: MessageEvent<Request>) => {
  const { id, task = 'prepare', document, settings, tolerance, heavy } = event.data;
  const report = (message: Response) => self.postMessage(message);
  try {
    if (task === 'simplify-only') {
      const simplified = simplifyDrawingDocument(document, tolerance ?? settings.tolerance);
      report({ id, type: 'simplified-result', value: simplified.document });
      return;
    }
    report({ id, type: 'progress', text: 'Simplifying retained paths across tile seams…' });
    const simplified = simplifyDrawingDocument(document, settings.tolerance, { continuous: true });
    report({ id, type: 'progress', text: `Preparing ${simplified.workingPoints.toLocaleString()} of ${simplified.sourcePoints.toLocaleString()} points…` });

    const prepared = preparePeriodicDrawing(
      simplified.document,
      { ...settings, tolerance: 0 },
      heavy,
      text => report({ id, type: 'progress', text }),
    );
    prepared.sourcePoints = simplified.sourcePoints;
    prepared.workingPoints = simplified.workingPoints;
    prepared.previewPaths = simplified.document.strokes;
    if (simplified.topologyLimited) prepared.warnings = [...prepared.warnings,
      'This drawing crosses itself too many times to pin every crossing, so crossings may shift as it simplifies. Lower simplification keeps more of them.'];
    prepared.packet = {
      ...prepared.packet,
      drawing: {
        ...prepared.packet.drawing!,
        sourcePoints: simplified.sourcePoints,
        workingPoints: simplified.workingPoints,
      },
    };
    report({ id, type: 'result', value: prepared });
  } catch (error) {
    report({ id, type: 'error', message: error instanceof Error ? error.message : String(error) });
  }
});
