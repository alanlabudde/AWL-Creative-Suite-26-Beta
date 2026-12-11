import assert from "node:assert/strict";
import test from "node:test";
import { AudioPlayback } from "./AudioPlayback";

test("Stop cancels playback while the browser audio context is still resuming", async () => {
  let finishResume: (() => void) | undefined;
  const createdSources: FakeSource[] = [];

  class FakeSource {
    buffer: AudioBuffer | null = null;
    onended: (() => void) | null = null;
    started = false;
    connect() {}
    disconnect() {}
    start() { this.started = true; }
    stop() { this.onended?.(); }
  }

  class FakeGain {
    gain = {
      cancelScheduledValues() {},
      setValueAtTime() {},
    };
    connect() {}
    disconnect() {}
  }

  class FakeAudioContext {
    state: AudioContextState = "suspended";
    destination = {} as AudioDestinationNode;
    currentTime = 0;
    resume() {
      return new Promise<void>((resolve) => {
        finishResume = () => {
          this.state = "running";
          resolve();
        };
      });
    }
    createBuffer() {
      return {
        copyToChannel() {},
      } as unknown as AudioBuffer;
    }
    createBufferSource() {
      const source = new FakeSource();
      createdSources.push(source);
      return source as unknown as AudioBufferSourceNode;
    }
    createGain() {
      return new FakeGain() as unknown as GainNode;
    }
  }

  const priorWindow = Object.getOwnPropertyDescriptor(globalThis, "window");
  Object.defineProperty(globalThis, "window", {
    configurable: true,
    value: { AudioContext: FakeAudioContext },
  });

  try {
    const player = new AudioPlayback();
    assert.equal(player.hasResumableTake(), false);
    const pendingPlay = player.play({
      samples: new Float32Array([0.25]),
      sampleRate: 44_100,
    });

    assert.equal(player.hasResumableTake(), true);
    player.stop();
    assert.equal(player.hasResumableTake(), false);
    finishResume?.();
    await pendingPlay;

    assert.equal(createdSources.length, 0);
  } finally {
    if (priorWindow) Object.defineProperty(globalThis, "window", priorWindow);
    else Reflect.deleteProperty(globalThis, "window");
  }
});

test("a mode transition cancels a pending take and allows a fresh take without Panic", async () => {
  let finishUnlock!: () => void;
  const audioReady = new Promise<void>((resolve) => { finishUnlock = resolve; });
  const sources: Array<{ started: boolean }> = [];
  const states: boolean[] = [];
  const context = {
    state: "running",
    currentTime: 0,
    destination: {},
    createBuffer: (_channels: number, length: number, sampleRate: number) => ({
      duration: length / sampleRate,
      copyToChannel() {},
    }),
    createGain: () => ({
      gain: { cancelScheduledValues() {}, setValueAtTime() {} },
      connect() {},
      disconnect() {},
    }),
    createBufferSource: () => {
      const source = {
        buffer: null,
        onended: null as (() => void) | null,
        started: false,
        connect() {},
        disconnect() {},
        start() { this.started = true; },
        stop() { this.onended?.(); },
      };
      sources.push(source);
      return source;
    },
  };
  const player = new AudioPlayback((playing) => states.push(playing), undefined, {
    audioContext: context as unknown as AudioContext,
  });
  const audio = { samples: new Float32Array(44_100), sampleRate: 44_100 };
  const pendingTake = player.play(audio, audioReady);
  player.stop();
  finishUnlock();
  await pendingTake;
  assert.equal(sources.length, 0, "the canceled take must not start after unlock");
  assert.equal(player.hasResumableTake(), false);

  await player.play(audio);
  assert.equal(sources.length, 1);
  assert.equal(sources[0].started, true);
  assert.equal(states.at(-1), true);
  player.stop();
  assert.equal(states.at(-1), false);
});

test("reports the start and completion positions for the speech waveform playhead", async () => {
  const progress: number[] = [];
  const playbackCallbacks: { finish?: () => void } = {};
  let frameId = 0;

  class FakeSource {
    buffer: AudioBuffer | null = null;
    onended: (() => void) | null = null;
    connect() {}
    disconnect() {}
    start() {}
    stop() { this.onended?.(); }
  }

  class FakeGain {
    gain = { cancelScheduledValues() {}, setValueAtTime() {} };
    connect() {}
    disconnect() {}
  }

  class FakeAudioContext {
    state: AudioContextState = "running";
    destination = {} as AudioDestinationNode;
    currentTime = 0;
    createBuffer(_channels: number, length: number, sampleRate: number) {
      return {
        duration: length / sampleRate,
        copyToChannel() {},
      } as unknown as AudioBuffer;
    }
    createBufferSource() {
      const source = new FakeSource();
      playbackCallbacks.finish = () => source.onended?.();
      return source as unknown as AudioBufferSourceNode;
    }
    createGain() {
      return new FakeGain() as unknown as GainNode;
    }
  }

  const priorWindow = Object.getOwnPropertyDescriptor(globalThis, "window");
  Object.defineProperty(globalThis, "window", {
    configurable: true,
    value: {
      AudioContext: FakeAudioContext,
      requestAnimationFrame: () => ++frameId,
      cancelAnimationFrame: () => undefined,
    },
  });

  try {
    const player = new AudioPlayback(undefined, (value) => progress.push(value));
    await player.play({ samples: new Float32Array(44_100), sampleRate: 44_100 });
    assert.deepEqual(progress, [0]);
    playbackCallbacks.finish?.();
    assert.deepEqual(progress, [0, 1]);
    player.stop();
  } finally {
    if (priorWindow) Object.defineProperty(globalThis, "window", priorWindow);
    else Reflect.deleteProperty(globalThis, "window");
  }
});

test("pauses at the current offset, resumes there, and rewinds without discarding the take", async () => {
  const starts: number[] = [];

  class FakeSource {
    buffer: AudioBuffer | null = null;
    onended: (() => void) | null = null;
    connect() {}
    disconnect() {}
    start(_when = 0, offset = 0) { starts.push(offset); }
    stop() { this.onended?.(); }
  }

  class FakeGain {
    gain = { cancelScheduledValues() {}, setValueAtTime() {} };
    connect() {}
    disconnect() {}
  }

  class FakeAudioContext {
    state: AudioContextState = "running";
    destination = {} as AudioDestinationNode;
    currentTime = 0;
    createBuffer(_channels: number, length: number, sampleRate: number) {
      return {
        duration: length / sampleRate,
        copyToChannel() {},
      } as unknown as AudioBuffer;
    }
    createBufferSource() {
      return new FakeSource() as unknown as AudioBufferSourceNode;
    }
    createGain() {
      return new FakeGain() as unknown as GainNode;
    }
  }

  const priorWindow = Object.getOwnPropertyDescriptor(globalThis, "window");
  Object.defineProperty(globalThis, "window", {
    configurable: true,
    value: {
      AudioContext: FakeAudioContext,
      requestAnimationFrame: () => 1,
      cancelAnimationFrame: () => undefined,
    },
  });

  try {
    const player = new AudioPlayback();
    const audio = { samples: new Float32Array(44_100), sampleRate: 44_100 };
    assert.equal(player.hasResumableTake(), false);
    await player.play(audio);
    assert.equal(player.hasResumableTake(), true);
    (player as unknown as { context: FakeAudioContext }).context.currentTime = 0.4;
    player.pause();
    assert.equal(player.hasResumableTake(), true);
    await player.resume();
    assert.deepEqual(starts, [0, 0.4]);

    player.rewind();
    assert.equal(player.hasResumableTake(), true);
    await player.resume();
    assert.deepEqual(starts, [0, 0.4, 0]);
    player.stop();
    assert.equal(player.hasResumableTake(), false);
  } finally {
    if (priorWindow) Object.defineProperty(globalThis, "window", priorWindow);
    else Reflect.deleteProperty(globalThis, "window");
  }
});
