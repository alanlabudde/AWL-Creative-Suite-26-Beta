import assert from "node:assert/strict";
import test from "node:test";
import { AudioPlayback } from "./AudioPlayback";

test("sample clock follows AudioContext time on every frame, survives pause/resume, and rejects stale frames", async () => {
  const frames: FrameRequestCallback[] = [];
  const reported: number[] = [];
  const starts: number[] = [];
  class FakeSource {
    buffer: AudioBuffer | null = null;
    onended: (() => void) | null = null;
    connect() {}
    disconnect() {}
    start(_when: number, offset: number) { starts.push(offset); }
    stop() { this.onended?.(); }
  }
  const context = {
    currentTime: 0,
    state: "running",
    destination: {},
    createBuffer: (_channels: number, length: number, sampleRate: number) => ({
      length, sampleRate, duration: length / sampleRate, copyToChannel() {},
    }),
    createBufferSource: () => new FakeSource(),
    createGain: () => ({
      gain: { setValueAtTime() {}, cancelScheduledValues() {} },
      connect() {}, disconnect() {},
    }),
  };
  const previousWindow = Object.getOwnPropertyDescriptor(globalThis, "window");
  Object.defineProperty(globalThis, "window", {
    configurable: true,
    value: {
      requestAnimationFrame: (callback: FrameRequestCallback) => frames.push(callback),
      cancelAnimationFrame() {},
    },
  });
  try {
    const player = new AudioPlayback(undefined, undefined, {
      audioContext: context as unknown as AudioContext,
      onSamplePosition: (sample) => reported.push(sample),
    });
    await player.play({ samples: new Float32Array(1000), sampleRate: 1000 });
    context.currentTime = 0.016;
    frames.at(-1)!(16);
    assert.equal(reported.at(-1), 16);
    context.currentTime = 0.032;
    frames.at(-1)!(32);
    assert.equal(reported.at(-1), 32); // No former 32ms throttle.
    context.currentTime = 0.25;
    player.pause();
    assert.equal(reported.at(-1), 250);
    const staleFrame = frames.at(-1)!;
    context.currentTime = 5;
    await player.resume();
    assert.deepEqual(starts, [0, 0.25]);
    staleFrame(5000);
    assert.equal(reported.at(-1), 250);
    context.currentTime = 5.016;
    frames.at(-1)!(5016);
    assert.equal(reported.at(-1), 266);
    player.rewind();
    assert.equal(reported.at(-1), 0);
    const oldFrame = frames.at(-1)!;
    await player.play({ samples: new Float32Array(2000), sampleRate: 1000 });
    oldFrame(6000);
    assert.equal(reported.at(-1), 0);
    player.stop();
  } finally {
    if (previousWindow) Object.defineProperty(globalThis, "window", previousWindow);
    else Reflect.deleteProperty(globalThis, "window");
  }
});

test("speech attack ramps the playback gain without changing the rendered samples", async () => {
  const ramps: number[] = [];
  class FakeSource {
    buffer: AudioBuffer | null = null;
    onended: (() => void) | null = null;
    connect() {}
    disconnect() {}
    start() {}
    stop() { this.onended?.(); }
  }
  const context = {
    currentTime: 1,
    state: "running",
    destination: {},
    createBuffer: (_channels: number, length: number, sampleRate: number) => ({
      length, sampleRate, duration: length / sampleRate, copyToChannel() {},
    }),
    createBufferSource: () => new FakeSource(),
    createGain: () => ({
      gain: {
        setValueAtTime() {},
        linearRampToValueAtTime: (_value: number, endTime: number) => ramps.push(endTime),
        cancelScheduledValues() {},
      },
      connect() {}, disconnect() {},
    }),
  };
  const samples = new Float32Array(1000);
  samples.set([0.2, -0.3, 0.4]);
  const player = new AudioPlayback(undefined, undefined, {
    audioContext: context as unknown as AudioContext,
  });
  player.setAttackMs(40);
  await player.play({ samples, sampleRate: 1000 });

  assert.deepEqual(ramps, [1.04]);
  assert.deepEqual(samples.slice(0, 3), new Float32Array([0.2, -0.3, 0.4]));
  player.stop();
});

test("shared note tail fades speech at take end without changing compiled phone timings", async () => {
  const events: Array<{ type: string; value: number; at: number }> = [];
  const context = {
    currentTime: 1,
    state: "running",
    destination: {},
    createBuffer: (_channels: number, length: number, sampleRate: number) => ({
      length, sampleRate, duration: length / sampleRate, copyToChannel() {},
    }),
    createBufferSource: () => ({
      buffer: null,
      onended: null,
      connect() {},
      disconnect() {},
      start() {},
      stop() {},
    }),
    createGain: () => ({
      gain: {
        setValueAtTime: (value: number, at: number) => events.push({ type: "set", value, at }),
        linearRampToValueAtTime: (value: number, at: number) => events.push({ type: "ramp", value, at }),
        cancelScheduledValues() {},
      },
      connect() {}, disconnect() {},
    }),
  };
  const player = new AudioPlayback(undefined, undefined, {
    audioContext: context as unknown as AudioContext,
  });
  player.setNoteTailMs(20);
  await player.play({
    samples: new Float32Array(100),
    sampleRate: 1000,
    phoneTimings: [{ phoneIndex: 0, id: "T", startSample: 0, endSample: 60 }],
  });

  assert.deepEqual(events, [
    { type: "set", value: 1, at: 1 },
    { type: "set", value: 1, at: 1.08 },
    { type: "ramp", value: 0, at: 1.1 },
  ]);
  assert.equal(player.getPlaybackPositionSeconds(), 0);
  player.stop();
});

test("a long tail request cannot fade away a short spoken take early", async () => {
  const events: Array<{ type: string; value: number; at: number }> = [];
  const context = {
    currentTime: 1,
    state: "running",
    destination: {},
    createBuffer: (_channels: number, length: number, sampleRate: number) => ({
      length, sampleRate, duration: length / sampleRate, copyToChannel() {},
    }),
    createBufferSource: () => ({
      buffer: null,
      onended: null,
      connect() {},
      disconnect() {},
      start() {},
      stop() {},
    }),
    createGain: () => ({
      gain: {
        setValueAtTime: (value: number, at: number) => events.push({ type: "set", value, at }),
        linearRampToValueAtTime: (value: number, at: number) => events.push({ type: "ramp", value, at }),
        cancelScheduledValues() {},
      },
      connect() {}, disconnect() {},
    }),
  };
  const player = new AudioPlayback(undefined, undefined, {
    audioContext: context as unknown as AudioContext,
  });
  player.setNoteTailMs(2000);
  await player.play({ samples: new Float32Array(100), sampleRate: 1000 });

  assert.deepEqual(events, [
    { type: "set", value: 1, at: 1 },
    { type: "set", value: 1, at: 1.065 },
    { type: "ramp", value: 0, at: 1.1 },
  ]);
  player.stop();
});

test("scheduled speech playback shares a future origin and keeps its cursor nonnegative", async () => {
  let sourceStart = -1;
  const context = {
    currentTime: 1,
    state: "running",
    destination: {},
    createBuffer: (_channels: number, length: number, sampleRate: number) => ({
      length, sampleRate, duration: length / sampleRate, copyToChannel() {},
    }),
    createBufferSource: () => ({
      buffer: null,
      onended: null,
      connect() {},
      disconnect() {},
      start(when: number) { sourceStart = when; },
      stop() {},
    }),
    createGain: () => ({
      gain: {
        setValueAtTime() {},
        linearRampToValueAtTime() {},
        cancelScheduledValues() {},
      },
      connect() {}, disconnect() {},
    }),
  };
  const player = new AudioPlayback(undefined, undefined, {
    audioContext: context as unknown as AudioContext,
  });
  await player.play({ samples: new Float32Array(1000), sampleRate: 1000 }, undefined, 2);

  assert.equal(sourceStart, 2);
  assert.equal(player.getPlaybackPositionSeconds(), 0);
  assert.equal(player.getPlaybackTimelineOrigin(), 2);
  context.currentTime = 2.25;
  assert.equal(player.getPlaybackPositionSeconds(), 0.25);
  player.stop();
});
