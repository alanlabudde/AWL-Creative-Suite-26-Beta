import type { KrinkleBounds, KrinkleChunk, KrinkleInfo, KrinkleOptions } from './krinkle-tiling-core';

export type LoadedKrinkleChunk = KrinkleChunk & { i: number; j: number };

type PendingRequest = {
  resolve: (value: any) => void;
  reject: (error: Error) => void;
};

type WorkerReply = {
  id: number;
  type: 'ready' | 'chunk' | 'error';
  info?: KrinkleInfo;
  i?: number;
  j?: number;
  count?: number;
  origin?: [number, number];
  buffer?: ArrayBuffer;
  message?: string;
};

const MAX_VISIBLE_CHUNKS = 16;
const MAX_CACHED_CHUNKS = 48;

/**
 * One worker belongs to one exact Krinkle rule set. Chunk responses are cached
 * by integer chunk address, so small camera moves reuse the same tile buffers.
 */
export class KrinkleWorkerClient {
  private readonly worker: Worker;
  private nextId = 1;
  private readonly pending = new Map<number, PendingRequest>();
  private readonly chunkCache = new Map<string, Promise<LoadedKrinkleChunk>>();
  private disposed = false;
  readonly ready: Promise<KrinkleInfo>;

  constructor(options: KrinkleOptions) {
    this.worker = new Worker(new URL('./krinkle.worker.ts', import.meta.url), { type: 'module' });
    this.worker.addEventListener('message', event => {
      const reply = event.data as WorkerReply;
      const pending = this.pending.get(reply.id);
      if (!pending) return;
      this.pending.delete(reply.id);
      if (reply.type === 'error') {
        pending.reject(new Error(reply.message || 'Krinkle worker error.'));
      } else if (reply.type === 'ready' && reply.info) {
        pending.resolve(reply.info);
      } else if (reply.type === 'chunk' && reply.buffer && reply.origin) {
        pending.resolve({
          i: reply.i ?? 0,
          j: reply.j ?? 0,
          count: reply.count ?? 0,
          origin: reply.origin,
          buffer: reply.buffer,
        });
      } else {
        pending.reject(new Error('Krinkle worker returned an incomplete response.'));
      }
    });
    this.worker.addEventListener('error', event => {
      const error = new Error(event.message || 'The Krinkle worker stopped unexpectedly.');
      this.pending.forEach(request => request.reject(error));
      this.pending.clear();
    });
    this.ready = this.send({ type: 'init', options });
  }

  private send<T>(message: Record<string, unknown>): Promise<T> {
    if (this.disposed) return Promise.reject(new Error('Krinkle worker is closed.'));
    const id = this.nextId++;
    return new Promise<T>((resolve, reject) => {
      this.pending.set(id, { resolve, reject });
      this.worker.postMessage({ ...message, id });
    });
  }

  async chunksForBounds(bounds: KrinkleBounds, chunkSize: number): Promise<LoadedKrinkleChunk[]> {
    await this.ready;
    const minI = Math.floor(bounds.minX / chunkSize);
    const maxI = Math.floor((bounds.maxX - 1e-9) / chunkSize);
    const minJ = Math.floor(bounds.minY / chunkSize);
    const maxJ = Math.floor((bounds.maxY - 1e-9) / chunkSize);
    const required = (maxI - minI + 1) * (maxJ - minJ + 1);
    if (!Number.isFinite(required) || required < 1) return [];
    if (required > MAX_VISIBLE_CHUNKS) {
      throw new Error(`This view crosses ${required} tile chunks. Zoom in to render this dense region (limit: ${MAX_VISIBLE_CHUNKS}).`);
    }

    const requests: Promise<LoadedKrinkleChunk>[] = [];
    for (let i = minI; i <= maxI; i += 1) for (let j = minJ; j <= maxJ; j += 1) {
      const key = `${i},${j}`;
      let cached = this.chunkCache.get(key);
      if (!cached) {
        cached = this.send<LoadedKrinkleChunk>({ type: 'chunk', i, j, size: chunkSize });
        this.chunkCache.set(key, cached);
        while (this.chunkCache.size > MAX_CACHED_CHUNKS) {
          const oldest = this.chunkCache.keys().next().value;
          if (oldest === undefined) break;
          this.chunkCache.delete(oldest);
        }
      } else {
        // Refresh insertion order for a small least-recently-used cache.
        this.chunkCache.delete(key);
        this.chunkCache.set(key, cached);
      }
      requests.push(cached);
    }
    return Promise.all(requests);
  }

  dispose() {
    this.disposed = true;
    this.worker.terminate();
    this.pending.forEach(request => request.reject(new Error('Krinkle worker was closed.')));
    this.pending.clear();
    this.chunkCache.clear();
  }
}
