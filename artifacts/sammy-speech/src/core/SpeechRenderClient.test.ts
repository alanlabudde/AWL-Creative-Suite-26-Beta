import assert from "node:assert/strict";
import test from "node:test";
import { SpeechRenderClient } from "./SpeechRenderClient";
import { DEFAULT_VOICE_PARAMETERS, type PhonemeToken } from "./types";

const instances: FakeWorker[] = [];
class FakeWorker {
  onmessage: ((event: MessageEvent) => void) | null = null;
  onerror: ((event: ErrorEvent) => void) | null = null;
  sent = 0;
  autoReply = true;
  terminated = false;
  constructor() { instances.push(this); }
  postMessage(data: { id: number }) {
    this.sent++;
    if (this.autoReply) queueMicrotask(() => this.onmessage?.({
      data: { id: data.id, audio: { samples: new Float32Array(8), sampleRate: 8000 } },
    } as MessageEvent));
  }
  terminate() { this.terminated = true; }
}
const tokens: PhonemeToken[] = [{ id: "AA", durationMs: 100, sustainable: true }];

test("normal speech reuses unchanged audio but invalidates the cache for voice, phone, or engine changes", async () => {
  const previous = Object.getOwnPropertyDescriptor(globalThis, "Worker");
  Object.defineProperty(globalThis, "Worker", { configurable: true, value: FakeWorker });
  const client = new SpeechRenderClient();
  try {
    const [first, simultaneous] = await Promise.all([
      client.render("klattsch", tokens, DEFAULT_VOICE_PARAMETERS),
      client.render("klattsch", tokens, DEFAULT_VOICE_PARAMETERS),
    ]);
    assert.equal(first, simultaneous);
    assert.equal(await client.render("klattsch", tokens, DEFAULT_VOICE_PARAMETERS), first);
    const worker = instances.at(-1)!;
    assert.equal(worker.sent, 1);
    await client.render("sammy", tokens, DEFAULT_VOICE_PARAMETERS);
    await client.render("sammy", tokens, { ...DEFAULT_VOICE_PARAMETERS, pitch: 150 });
    await client.render("sammy", [{ ...tokens[0], durationMs: 200 }], DEFAULT_VOICE_PARAMETERS);
    assert.equal(worker.sent, 4);
  } finally {
    client.dispose();
    if (previous) Object.defineProperty(globalThis, "Worker", previous);
    else Reflect.deleteProperty(globalThis, "Worker");
  }
});

test("cancelling synthesis terminates obsolete CPU work, rejects its wait, and permits a fresh request", async () => {
  const previous = Object.getOwnPropertyDescriptor(globalThis, "Worker");
  Object.defineProperty(globalThis, "Worker", { configurable: true, value: FakeWorker });
  const client = new SpeechRenderClient();
  try {
    client.warm();
    const oldWorker = instances.at(-1)!;
    oldWorker.autoReply = false;
    const request = client.render("klattsch", tokens, DEFAULT_VOICE_PARAMETERS);
    const rejected = assert.rejects(request, /cancelled/);
    client.cancel();
    await rejected;
    assert.equal(oldWorker.terminated, true);
    const audio = await client.render("klattsch", tokens, DEFAULT_VOICE_PARAMETERS);
    assert.equal(audio.samples.length, 8);
    assert.notEqual(instances.at(-1), oldWorker);
  } finally {
    client.dispose();
    if (previous) Object.defineProperty(globalThis, "Worker", previous);
    else Reflect.deleteProperty(globalThis, "Worker");
  }
});
