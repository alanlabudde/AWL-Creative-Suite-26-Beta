import assert from "node:assert/strict";
import test from "node:test";
import { UnitPerformance } from "./UnitPerformance";
import { createSegmentedTake } from "../core/segmentedTake";
import { DEFAULT_VOICE_PARAMETERS, type PhonemeToken, type RenderedAudio, type VoiceParameters } from "../core/types";
import type { PitchRamp } from "../core/keyboardPitch";

class Param {
  value = 1;
  changes: number[] = [];
  setValueAtTime(value: number) { this.value = value; this.changes.push(value); }
  linearRampToValueAtTime(value: number) { this.value = value; this.changes.push(value); }
  setTargetAtTime(value: number) { this.value = value; this.changes.push(value); }
  cancelScheduledValues() {}
}
class Source {
  buffer: AudioBuffer | null = null;
  onended: (() => void) | null = null;
  playbackRate = new Param();
  stops: number[] = [];
  when = 0;
  offset = 0;
  duration: number | undefined;
  connect() { return this; }
  disconnect() {}
  start(when: number, offset = 0, duration?: number) {
    this.when = when;
    this.offset = offset;
    this.duration = duration;
  }
  stop(when: number) { this.stops.push(when); }
}
class Context {
  currentTime = 10;
  destination = {};
  sources: Source[] = [];
  createBuffer(_channels: number, length: number, sampleRate: number) {
    return { duration: length / sampleRate, copyToChannel() {} };
  }
  createBufferSource() { const source = new Source(); this.sources.push(source); return source; }
  createGain() { return { gain: new Param(), connect() { return this; }, disconnect() {} }; }
}
const input: PhonemeToken[] = [
  { id: "P", durationMs: 100, sustainable: false, wordIndex: 0 },
  { id: "AA", durationMs: 100, sustainable: true, wordIndex: 0, stress: 1 },
  { id: "T", durationMs: 100, sustainable: false, wordIndex: 0 },
];
function render(tokens: PhonemeToken[], _values: VoiceParameters): RenderedAudio {
  let offset = 0;
  const phoneTimings = tokens.map((token, phoneIndex) => {
    const startSample = offset;
    offset += Math.round(token.durationMs);
    return { phoneIndex, id: token.id, wordIndex: token.wordIndex, startSample, endSample: offset };
  });
  return { samples: new Float32Array(offset), sampleRate: 1000, phoneTimings };
}
function renderWithReleaseTail(tokens: PhonemeToken[], values: VoiceParameters): RenderedAudio {
  const rendered = render(tokens, values);
  return { ...rendered, samples: new Float32Array(rendered.samples.length + 100) };
}
function renderAtSpeed(tokens: PhonemeToken[], values: VoiceParameters): RenderedAudio {
  let offset = 0;
  const phoneTimings = tokens.map((token, phoneIndex) => {
    const startSample = offset;
    offset += Math.max(1, Math.round(token.durationMs / values.speed));
    return { phoneIndex, id: token.id, wordIndex: token.wordIndex, startSample, endSample: offset };
  });
  return { samples: new Float32Array(offset), sampleRate: 1000, phoneTimings };
}

test("unit performance cancels pending starts and stale completion while rapid D3-style retriggers remain owned", async () => {
  const oldRaf = globalThis.requestAnimationFrame, oldCancel = globalThis.cancelAnimationFrame;
  globalThis.requestAnimationFrame = () => 1;
  globalThis.cancelAnimationFrame = () => {};
  const context = new Context(), player = new UnitPerformance(context as unknown as AudioContext);
  let starts = 0, finishes = 0;
  const makeOptions = (ready: Promise<boolean>) => ({
    take: createSegmentedTake(render(input, DEFAULT_VOICE_PARAMETERS), input),
    parameters: { ...DEFAULT_VOICE_PARAMETERS }, render, level: 0.5, midiNote: 50,
    accelerate: true, pressedAt: context.currentTime, onPrepare: () => ready, onDisplay() {},
    onStart() { starts++; }, onRelease() {}, onPosition() {}, onEnd() { finishes++; },
  });
  try {
    let resolve!: (value: boolean) => void;
    const pending = player.start(makeOptions(new Promise(r => { resolve = r; })));
    await player.start(makeOptions(Promise.resolve(true)));
    resolve(true);
    await pending;
    assert.equal(starts, 1);
    const oldSources = [...context.sources];
    for (let i = 0; i < 12; i++) {
      await player.start(makeOptions(Promise.resolve(true)));
      context.currentTime += 0.06;
      player.release();
    }
    oldSources.forEach(s => s.onended?.());
    assert.equal(starts, 13);
    assert.equal(finishes, 0);
    assert.ok(context.sources.every(s => s.playbackRate.changes.length === 0), "Duration scaling must not alter musical playback rate.");
    assert.ok(oldSources.every(s => s.stops.length > 0), "Every replaced source has a stop scheduled.");
    player.stop();
    assert.ok(context.sources.every(s => s.stops.length > 0));
  } finally {
    player.stop();
    globalThis.requestAnimationFrame = oldRaf;
    globalThis.cancelAnimationFrame = oldCancel;
  }
});

test("short key-up before waveform readiness is retained and releases to an accelerated, exact final phone", async () => {
  const oldRaf = globalThis.requestAnimationFrame, oldCancel = globalThis.cancelAnimationFrame;
  globalThis.requestAnimationFrame = () => 1;
  globalThis.cancelAnimationFrame = () => {};
  const context = new Context(), player = new UnitPerformance(context as unknown as AudioContext);
  let resolve!: (ready: boolean) => void;
  let release: { at: number; end: number; speed: number } | undefined;
  try {
    const started = player.start({
      take: createSegmentedTake(renderWithReleaseTail(input, DEFAULT_VOICE_PARAMETERS), input),
      parameters: { ...DEFAULT_VOICE_PARAMETERS }, render: renderWithReleaseTail, level: 0.5, midiNote: 50,
      noteTailMs: 25,
      accelerate: true, pressedAt: 10, onPrepare: () => new Promise(r => { resolve = r; }), onDisplay() {},
      onStart() {}, onPosition() {}, onEnd() {},
      onRelease(_take, at, end, speed) { release = { at, end, speed }; },
    });
    context.currentTime = 10.06;
    player.release();
    resolve(true);
    await started;
    assert.ok(release);
    assert.ok(release.speed >= 1.1 && release.speed <= 1.6);
    assert.ok(release.end > release.at);
    const tail = context.sources.at(-1)!;
    assert.equal(tail.when, release.at);
    assert.ok(tail.stops.some(stop => Math.abs(stop - (release!.end + 0.026)) < 0.00001));
    player.stop();
  } finally {
    player.stop();
    globalThis.requestAnimationFrame = oldRaf;
    globalThis.cancelAnimationFrame = oldCancel;
  }
});

test("held-vowel playhead advances through the extended performed buffer", async () => {
  const oldRaf = globalThis.requestAnimationFrame, oldCancel = globalThis.cancelAnimationFrame;
  const clock: { frame?: FrameRequestCallback } = {};
  globalThis.requestAnimationFrame = callback => { clock.frame = callback; return 7; };
  globalThis.cancelAnimationFrame = () => { clock.frame = undefined; };
  const context = new Context(), player = new UnitPerformance(context as unknown as AudioContext);
  const positions: Array<{ sample: number; held: boolean }> = [];
  let finishedCoda = false;
  try {
    const inputTake = createSegmentedTake(render(input, DEFAULT_VOICE_PARAMETERS), input);
    await player.start({
      take: inputTake,
      parameters: { ...DEFAULT_VOICE_PARAMETERS }, render, level: 0.5, midiNote: 50,
      accelerate: false, pressedAt: 10, onPrepare: async () => true, onDisplay() {},
      onStart() {}, onPosition(sample, held) { positions.push({ sample, held }); }, onEnd() {},
      onRelease(take) { finishedCoda = Boolean(take?.phones.some(phone => phone.id === "T")); },
    });
    context.currentTime = 10.5;
    clock.frame?.(0);
    assert.ok(positions.at(-1)!.sample > inputTake.words[0].endSample);
    assert.equal(positions.at(-1)!.sample, 488); // 12ms scheduled audio lead-in.
    assert.equal(positions.at(-1)!.held, true);
    player.release();
    assert.equal(finishedCoda, true);
  } finally {
    player.stop();
    globalThis.requestAnimationFrame = oldRaf;
    globalThis.cancelAnimationFrame = oldCancel;
  }
});

test("pitch updates re-render the held vowel without changing playback rate or its release deadline", async () => {
  const oldRaf = globalThis.requestAnimationFrame, oldCancel = globalThis.cancelAnimationFrame;
  const clock: { frame?: FrameRequestCallback } = {};
  globalThis.requestAnimationFrame = callback => { clock.frame = callback; return 9; };
  globalThis.cancelAnimationFrame = () => { clock.frame = undefined; };
  const context = new Context(), player = new UnitPerformance(context as unknown as AudioContext);
  const parameters = { ...DEFAULT_VOICE_PARAMETERS, speed: 1, pitch: 92.4986056779 };
  const renderCalls: Array<{ ids: string[]; pitch: number; pitchRamp?: PitchRamp }> = [];
  const renderPitch = (tokens: PhonemeToken[], values: VoiceParameters, pitchRamp?: PitchRamp) => {
    renderCalls.push({ ids: tokens.map(token => token.id), pitch: values.pitch, pitchRamp });
    return renderAtSpeed(tokens, values);
  };
  const inputTake = createSegmentedTake(renderPitch(input, parameters), input);
  const releaseDeadline = 10.012 + inputTake.words[0].vowelCoreRange!.endSample / 1000 + 3.8;
  const positions: number[] = [];
  try {
    await player.start({
      take: inputTake,
      parameters: { ...parameters },
      render: renderPitch,
      level: 0.5,
      midiNote: 43,
      accelerate: false,
      pressedAt: 10,
      onPrepare: async () => true,
      onDisplay() {},
      onStart() {},
      onRelease() {},
      onPosition(sample) { positions.push(sample); },
      onEnd() {},
    });

    // The word starts at 10.012 s; pitch changes must not move the existing
    // automatic key-release deadline derived from the compiled vowel boundary.
    context.currentTime = 10.5;
    player.setPitch(60, 0.2);

    const updatedVowel = renderCalls.at(-1)!;
    assert.deepEqual(updatedVowel.ids, ["AA"]);
    assert.ok(Math.abs(updatedVowel.pitch - 261.625565) < 0.001);
    assert.deepEqual(updatedVowel.pitchRamp, {
      fromHz: parameters.pitch,
      toHz: 261.6255653005986,
      durationMs: 200,
      delayMs: 80,
    });

    const replacement = context.sources.at(-1)!;
    assert.equal(replacement.when, 10.508);
    assert.equal(replacement.offset, 0.08);
    assert.ok(Math.abs(replacement.duration! - (releaseDeadline - replacement.when)) < 0.001);
    assert.ok(context.sources.every(source => source.playbackRate.changes.length === 0));

    clock.frame?.(0);
    assert.equal(positions.at(-1), 488); // 10.5 s - 10.012 s, at 1 kHz.
  } finally {
    player.stop();
    globalThis.requestAnimationFrame = oldRaf;
    globalThis.cancelAnimationFrame = oldCancel;
  }
});

test("slow pitch rendering keeps the old vowel alive until the replacement is ready", async () => {
  const oldRaf = globalThis.requestAnimationFrame, oldCancel = globalThis.cancelAnimationFrame;
  globalThis.requestAnimationFrame = () => 10;
  globalThis.cancelAnimationFrame = () => {};
  const context = new Context(), player = new UnitPerformance(context as unknown as AudioContext);
  const parameters = { ...DEFAULT_VOICE_PARAMETERS, speed: 1, pitch: 92.5 };
  const slowRender = (tokens: PhonemeToken[], values: VoiceParameters, _ramp?: PitchRamp) => {
    const audio = renderAtSpeed(tokens, values);
    if (values.pitch > 100) context.currentTime += 0.2;
    return audio;
  };
  try {
    await player.start({
      take: createSegmentedTake(renderAtSpeed(input, parameters), input),
      parameters: { ...parameters },
      render: slowRender,
      level: 0.5,
      midiNote: 43,
      accelerate: false,
      pressedAt: 10,
      onPrepare: async () => true,
      onDisplay() {},
      onStart() {},
      onRelease() {},
      onPosition() {},
      onEnd() {},
    });
    context.currentTime = 10.5;
    player.setPitch(60);
    const replacement = context.sources.at(-1)!;
    assert.ok(Math.abs(replacement.when - 10.708) < 1e-9);
    assert.ok(context.sources[1].stops.every((time) => time >= 10.7));
    assert.ok(context.sources.every((source) => source.playbackRate.changes.length === 0));
  } finally {
    player.stop();
    globalThis.requestAnimationFrame = oldRaf;
    globalThis.cancelAnimationFrame = oldCancel;
  }
});
