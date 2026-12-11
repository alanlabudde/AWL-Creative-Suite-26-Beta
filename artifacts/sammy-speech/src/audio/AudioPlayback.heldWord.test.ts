import assert from "node:assert/strict";
import test from "node:test";
import { AudioPlayback } from "./AudioPlayback";

test("releases a held vowel smoothly, then schedules the trailing consonants", async () => {
  const starts: Array<{ when: number; duration: number }> = [];
  const stops: number[] = [];

  class FakeSource {
    buffer: AudioBuffer | null = null;
    onended: (() => void) | null = null;
    connect() { return this; }
    disconnect() {}
    start(when = 0) {
      starts.push({ when, duration: this.buffer?.duration ?? 0 });
    }
    stop(when?: number) {
      if (when === undefined) {
        this.onended?.();
      } else {
        stops.push(when);
      }
    }
  }

  class FakeParam {
    value = 1;
    cancelScheduledValues() {}
    setValueAtTime(value: number) { this.value = value; }
    setTargetAtTime(value: number) { this.value = value; }
    linearRampToValueAtTime(value: number) { this.value = value; }
  }

  class FakeGain {
    gain = new FakeParam();
    connect() { return this; }
    disconnect() {}
  }

  class FakeAudioContext {
    state: AudioContextState = "running";
    currentTime = 10;
    destination = {} as AudioDestinationNode;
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

  const previousWindow = Object.getOwnPropertyDescriptor(globalThis, "window");
  Object.defineProperty(globalThis, "window", {
    configurable: true,
    value: { AudioContext: FakeAudioContext },
  });

  try {
    const player = new AudioPlayback();
    let scheduledInstrumentTime = Number.NaN;
    let scheduledVowelRelease = Number.NaN;
    const audio = (durationMs: number) => ({
      samples: new Float32Array(Math.round(durationMs * 44.1)),
      sampleRate: 44_100,
    });
    await player.playHeldWord({
      lead: audio(100),
      sustainedVowel: audio(1_000),
      tail: audio(80),
    }, {
      speechLevel: 0.7,
      minimumHoldMs: 150,
      onScheduled: (startAt) => { scheduledInstrumentTime = startAt; },
      onVowelReleaseScheduled: (releaseAt) => { scheduledVowelRelease = releaseAt; },
    });

    assert.equal(starts.length, 2);
    assert.equal(scheduledInstrumentTime, starts[0].when);
    const vowelStart = starts[1].when;
    player.releaseHeldWord();

    const releaseAt = vowelStart + 0.15;
    assert.equal(scheduledVowelRelease, releaseAt);
    assert.equal(starts.length, 3);
    assert.ok(Math.abs(starts[2].when - (releaseAt + 0.008)) < 0.0001);
    assert.ok(Math.abs(stops[0] - (releaseAt + 0.009)) < 0.0001);
    player.stop();
  } finally {
    if (previousWindow) Object.defineProperty(globalThis, "window", previousWindow);
    else Reflect.deleteProperty(globalThis, "window");
  }
});

test("can route speech through a host application's audio graph without closing its context", async () => {
  const connections: AudioNode[] = [];
  let closed = false;

  class FakeSource {
    buffer: AudioBuffer | null = null;
    onended: (() => void) | null = null;
    connect() { return this; }
    disconnect() {}
    start() {}
    stop() { this.onended?.(); }
  }

  class FakeGain {
    gain = {
      cancelScheduledValues() {},
      setValueAtTime() {},
    };
    connect(node: AudioNode) {
      connections.push(node);
      return this;
    }
    disconnect() {}
  }

  class FakeAudioContext {
    state: AudioContextState = "running";
    currentTime = 0;
    destination = {} as AudioDestinationNode;
    createBuffer(_channels: number, length: number, sampleRate: number) {
      return { duration: length / sampleRate, copyToChannel() {} } as unknown as AudioBuffer;
    }
    createBufferSource() {
      return new FakeSource() as unknown as AudioBufferSourceNode;
    }
    createGain() {
      return new FakeGain() as unknown as GainNode;
    }
    async close() { closed = true; this.state = "closed"; }
  }

  const context = new FakeAudioContext();
  const destination = { context } as unknown as AudioNode;
  const player = new AudioPlayback(undefined, undefined, {
    audioContext: context as unknown as AudioContext,
    destination,
  });
  await player.play({ samples: new Float32Array([0.1]), sampleRate: 44_100 });
  assert.equal(connections[0], destination);
  await player.dispose();
  assert.equal(closed, false);
});

test("unlocks the audio context synchronously from a user gesture", async () => {
  let resumeCalled = false;

  class FakeAudioContext {
    state: AudioContextState = "suspended";
    destination = {} as AudioDestinationNode;
    currentTime = 0;
    resume() {
      resumeCalled = true;
      this.state = "running";
      return Promise.resolve();
    }
    async close() { this.state = "closed"; }
  }

  const previousWindow = Object.getOwnPropertyDescriptor(globalThis, "window");
  Object.defineProperty(globalThis, "window", {
    configurable: true,
    value: { AudioContext: FakeAudioContext },
  });

  try {
    const player = new AudioPlayback();
    const unlock = player.unlockFromUserGesture();
    assert.equal(resumeCalled, true);
    await unlock;
    await player.dispose();
  } finally {
    if (previousWindow) Object.defineProperty(globalThis, "window", previousWindow);
    else Reflect.deleteProperty(globalThis, "window");
  }
});

