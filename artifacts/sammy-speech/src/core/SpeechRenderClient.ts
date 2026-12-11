import type { PhonemeToken, RenderedAudio, VoiceParameters } from "./types";

/** Audio rendering only; no AudioContext or Suite/browser-window dependency. */
export class SpeechRenderClient {
  private worker: Worker | null = null;
  private nextId = 0;
  private pending = new Map<number, { key: string; resolve: (audio: RenderedAudio) => void; reject: (error: Error) => void }>();
  private cache = new Map<string, RenderedAudio>();
  private inflight = new Map<string, Promise<RenderedAudio>>();

  warm(): void {
    if (this.worker || typeof Worker === "undefined") return;
    const worker = new Worker(new URL("./speechRender.worker.ts", import.meta.url), { type: "module" });
    worker.onmessage = (event: MessageEvent<{ id: number; audio?: RenderedAudio; error?: string }>) => {
      const request = this.pending.get(event.data.id);
      if (!request) return;
      this.pending.delete(event.data.id);
      this.inflight.delete(request.key);
      if (event.data.error || !event.data.audio) {
        request.reject(new Error(event.data.error ?? "The renderer returned no audio."));
        return;
      }
      const audio = event.data.audio;
      // Bound memory on older devices; long takes remain playable, not cached.
      if (audio.samples.length / audio.sampleRate <= 30) {
        this.cache.set(request.key, audio);
        while (this.cache.size > 2) this.cache.delete(this.cache.keys().next().value!);
      }
      request.resolve(audio);
    };
    worker.onerror = (event) => {
      event.preventDefault();
      this.cancel(new Error(event.message || "The speech worker could not start."));
      worker.terminate();
      if (this.worker === worker) this.worker = null;
    };
    this.worker = worker;
  }

  async render(
    engine: "klattsch" | "sammy",
    tokens: PhonemeToken[],
    parameters: VoiceParameters,
    options: { musicalPitch?: boolean } = {},
  ): Promise<RenderedAudio> {
    const key = JSON.stringify([engine, tokens, parameters, options.musicalPitch ?? false]);
    const cached = this.cache.get(key);
    if (cached) return cached;
    const pending = this.inflight.get(key);
    if (pending) return pending;
    this.warm();
    if (!this.worker) throw new Error("This browser cannot start the speech rendering worker.");
    const id = ++this.nextId;
    const promise = new Promise<RenderedAudio>((resolve, reject) => {
      this.pending.set(id, { key, resolve, reject });
      this.worker!.postMessage({ id, engine, tokens, parameters, musicalPitch: options.musicalPitch ?? false });
    });
    this.inflight.set(key, promise);
    return promise;
  }

  cancel(error?: Error): void {
    if (!this.pending.size) return;
    const reason = error ?? new Error("Speech preparation was cancelled.");
    if (!error) reason.name = "AbortError";
    this.worker?.terminate();
    this.worker = null;
    for (const request of this.pending.values()) request.reject(reason);
    this.pending.clear();
    this.inflight.clear();
  }

  dispose(): void {
    this.cancel();
    this.worker?.terminate();
    this.worker = null;
    this.cache.clear();
  }
}
