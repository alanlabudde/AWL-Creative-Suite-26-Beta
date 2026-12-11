import type { OpticalTextureConfig } from "./opticalTexture";

/** A new request terminates old work, rather than queueing obsolete frames. */
export class OpticalRenderer {
  private worker: Worker | null = null;
  private reject: ((reason: unknown) => void) | null = null;
  private generation = 0;

  cancel() {
    this.generation++;
    this.worker?.terminate();
    this.worker = null;
    this.reject?.(new DOMException("Rendering cancelled", "AbortError"));
    this.reject = null;
  }

  async render(
    canvas: HTMLCanvasElement,
    config: OpticalTextureConfig,
    fullEdge: number,
    onProgress: (progress: number) => void,
    output?: { width: number; height: number },
  ): Promise<ImageBitmap> {
    this.cancel();
    const generation = this.generation;
    if (typeof OffscreenCanvas === "undefined" || typeof createImageBitmap === "undefined") {
      throw new Error("Background texture rendering is unavailable in this browser. Update Safari/iPadOS to use it.");
    }
    const source = await createImageBitmap(canvas);
    if (generation !== this.generation) {
      source.close();
      throw new DOMException("Rendering cancelled", "AbortError");
    }
    return new Promise((resolve, reject) => {
      this.reject = reject;
      const worker = new Worker(new URL("./opticalTexture.worker.ts", import.meta.url), { type: "module" });
      this.worker = worker;
      const finish = () => {
        worker.terminate();
        if (this.worker === worker) { this.worker = null; this.reject = null; }
      };
      worker.onmessage = (event) => {
        if (generation !== this.generation) {
          event.data.bitmap?.close();
          return;
        }
        if (event.data.type === "progress") onProgress(event.data.progress);
        else if (event.data.type === "complete") { finish(); resolve(event.data.bitmap); }
        else if (event.data.type === "error") { finish(); reject(new Error(event.data.message)); }
      };
      worker.onerror = (event) => {
        finish();
        reject(new Error(event.message || "The texture worker stopped unexpectedly."));
      };
      worker.postMessage({ source, config, fullEdge, output }, [source]);
    });
  }
}
