import type { WorkshopInput, WorkshopMesh } from './types';
const abortError = () => Object.assign(new Error('Calculation superseded.'), { name: 'AbortError' });

export function createWorkshopClient() {
  const worker = new Worker(new URL('./workshop.worker.ts', import.meta.url), { type: 'module' });
  let sequence = 0;
  let pending: {
    id: number;
    resolve: (mesh: WorkshopMesh) => void;
    reject: (error: Error) => void;
    progress?: (message: string) => void;
  } | null = null;
  worker.onmessage = event => {
    const response = event.data;
    if (!pending || pending.id !== response.id) return;
    if (response.type === 'progress') pending.progress?.(response.message);
    else {
      const request = pending;
      pending = null;
      if (response.type === 'result') request.resolve(response.mesh);
      else request.reject(new Error(response.message));
    }
  };
  worker.onerror = event => {
    event.preventDefault();
    pending?.reject(new Error(event.message || 'The SDF worker could not start.'));
    pending = null;
  };
  const cancel = () => {
    if (pending) {
      worker.postMessage({ type: 'cancel', id: pending.id });
      pending.reject(abortError());
      pending = null;
    }
  };
  return {
    generate(input: WorkshopInput, progress?: (message: string) => void): Promise<WorkshopMesh> {
      cancel();
      const id = ++sequence;
      return new Promise((resolve, reject) => {
        pending = { id, resolve, reject, progress };
        worker.postMessage({ type: 'generate', id, input });
      });
    },
    cancel,
    dispose() { cancel(); worker.terminate(); },
  };
}
