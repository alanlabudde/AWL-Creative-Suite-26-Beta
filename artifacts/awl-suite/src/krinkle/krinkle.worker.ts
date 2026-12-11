import {
  buildKrinkleTiling,
  type KrinkleOptions,
} from './krinkle-tiling-core';

type WorkerRequest =
  | { id: number; type: 'init'; options: KrinkleOptions }
  | { id: number; type: 'chunk'; i: number; j: number; size?: number };

const worker = self as unknown as {
  addEventListener: (type: 'message', listener: (event: MessageEvent<WorkerRequest>) => void) => void;
  postMessage: (message: unknown, transfer?: Transferable[]) => void;
};
let tiling: ReturnType<typeof buildKrinkleTiling> | null = null;

worker.addEventListener('message', event => {
  const request = event.data as WorkerRequest;
  try {
    if (request.type === 'init') {
      tiling = buildKrinkleTiling(request.options);
      worker.postMessage({ id: request.id, type: 'ready', info: tiling.info });
      return;
    }
    if (!tiling) throw new Error('Krinkle worker has not been initialized.');
    const chunk = tiling.makeChunk(request.i, request.j, request.size);
    worker.postMessage(
      {
        id: request.id,
        type: 'chunk',
        i: request.i,
        j: request.j,
        count: chunk.count,
        origin: chunk.origin,
        buffer: chunk.buffer,
      },
      [chunk.buffer],
    );
  } catch (error) {
    worker.postMessage({
      id: request.id,
      type: 'error',
      message: error instanceof Error ? error.message : 'Krinkle tiling failed.',
    });
  }
});
