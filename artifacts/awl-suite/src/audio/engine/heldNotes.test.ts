import assert from "node:assert/strict";
import test from "node:test";
import { suiteAudio } from "./suiteAudioEngine";
import { DEFAULT_PATCHES } from "./soundBankStore";
import { HELD_NOTE_LOOP_CROSSFADE_SECONDS } from "./sustainLoop";

// These scheduling tests exercise the real ZzFX PCM path with a minimal Web
// Audio stand-in. They verify voice lifetime/routing, not perceived sound quality.
class Parameter {
  value = 0;
  ramps: Array<{ value: number; time: number }> = [];
  setValueAtTime(value: number, _time: number) { this.value = value; return this; }
  setTargetAtTime(value: number, _time: number, _constant: number) { this.value = value; return this; }
  linearRampToValueAtTime(value: number, time: number) {
    this.value = value;
    this.ramps.push({ value, time });
    return this;
  }
  cancelScheduledValues(_time: number) { return this; }
}
class Node {
  gain = new Parameter();
  pan = new Parameter();
  frequency = new Parameter();
  Q = new Parameter();
  playbackRate = new Parameter();
  threshold = new Parameter();
  knee = new Parameter();
  ratio = new Parameter();
  attack = new Parameter();
  release = new Parameter();
  loop = false;
  loopStart = 0;
  loopEnd = 0;
  buffer: { length: number; numberOfChannels: number; getChannelData: (channel: number) => Float32Array } | null = null;
  stopAt: number | null = null;
  onended: (() => void) | null = null;
  connect(node: Node) { return node; }
  disconnect() {}
  start(_time?: number) {}
  stop(time?: number) { this.stopAt = time ?? 0; }
}
class Context {
  static instance: Context;
  sampleRate = 8000;
  currentTime = 0;
  state = "running";
  destination = new Node();
  sources: Node[] = [];
  gains: Node[] = [];
  constructor() { Context.instance = this; }
  async resume() { this.state = "running"; }
  createGain() { const node = new Node(); this.gains.push(node); return node; }
  createDynamicsCompressor() { return new Node(); }
  createConvolver() { return new Node(); }
  createAnalyser() { return new Node(); }
  createStereoPanner() { return new Node(); }
  createBiquadFilter() { return new Node(); }
  createBufferSource() { const node = new Node(); this.sources.push(node); return node; }
  createBuffer(numberOfChannels: number, length: number, rate: number) {
    const channels = Array.from({ length: numberOfChannels }, () => new Float32Array(length));
    return { numberOfChannels, length, duration: length / rate, getChannelData: (index: number) => channels[index] };
  }
}

test("held ZzFX notes loop audible sustain until note-off and honor release and pedals", async () => {
  Object.defineProperty(globalThis, "window", { configurable: true, value: { AudioContext: Context } });
  let unsubscribeVoiceEnded = () => {};
  try {
    await suiteAudio.unlockAudio({ precacheDefaults: false });
    const endedVoiceIds: number[] = [];
    unsubscribeVoiceEnded = suiteAudio.subscribeVoiceEnded((id) => endedVoiceIds.push(id));
    const patch = DEFAULT_PATCHES.find(item => item.id === "soft-flute")!;
    assert.equal(patch.params[6], 0, "The default keyboard sound should use a flute-like sine timbre");
    assert.ok(patch.params[4]! >= 0.85, "The default keyboard sound should sustain while keys are held");
    const voice = suiteAudio.playPatchNote(patch, 60, { velocity: 0.8 });
    assert.notEqual(voice, null);
    const context = Context.instance;
    const source = context.sources.at(-1)!;
    assert.equal(source.loop, true);
    assert.ok(source.loopStart > (patch.params[3]! + patch.params[18]!));
    assert.ok(source.loopEnd > source.loopStart);
    assert.ok(source.loopEnd - source.loopStart > 0.7, "Held notes should use the longer shared loop window");
    assert.ok(HELD_NOTE_LOOP_CROSSFADE_SECONDS > 0.02, "The internal loop should use a smooth, longer crossfade");
    assert.ok(source.buffer!.getChannelData(0).some(value => value !== 0));
    assert.ok(source.buffer!.getChannelData(0).every(Number.isFinite));

    suiteAudio.setSustainLoopTuning(0.3, 0.01);
    const tunedVoice = suiteAudio.playPatchNote(patch, 60);
    const tunedSource = context.sources.at(-1)!;
    assert.notEqual(tunedSource.buffer, source.buffer, "Tuning must not reuse PCM prepared for different settings");
    assert.ok(Math.abs(tunedSource.loopEnd - tunedSource.loopStart - 0.3) < 0.026);
    assert.ok(source.loopEnd - source.loopStart > 0.7, "An existing held note must remain unchanged");
    const repeatedVoice = suiteAudio.playPatchNote(patch, 60);
    const repeatedSource = context.sources.at(-1)!;
    assert.equal(repeatedSource.buffer, tunedSource.buffer);
    assert.equal(repeatedSource.loopStart, tunedSource.loopStart);
    assert.equal(repeatedSource.loopEnd, tunedSource.loopEnd);
    suiteAudio.noteOff(tunedVoice);
    suiteAudio.noteOff(repeatedVoice);
    tunedSource.onended?.();
    repeatedSource.onended?.();
    suiteAudio.setSustainLoopTuning(0.8, HELD_NOTE_LOOP_CROSSFADE_SECONDS);

    context.currentTime = 12; // Well past the old 1.6 / 3 second cutoff.
    endedVoiceIds.length = 0;
    assert.equal(source.stopAt, null);
    suiteAudio.setPedals({ damperTailSeconds: 0.8, sustain: true });
    suiteAudio.noteOff(voice);
    assert.equal(source.stopAt, null, "Sustain pedal must defer note-off");
    assert.deepEqual(endedVoiceIds, [], "The staff voice should remain active while the sustain pedal holds it");
    suiteAudio.setPedals({ sustain: false });
    assert.ok(Math.abs(source.stopAt! - (12 + 0.8 + 0.025)) < 1e-8, "Pedal release should use the Damper tail setting");
    assert.deepEqual(endedVoiceIds, [], "The staff voice should remain active through the damper tail");
    source.onended?.();
    assert.deepEqual(endedVoiceIds, [voice], "The staff voice should end only when the audio source ends");
    assert.equal(suiteAudio.getActiveVoiceCount(), 0);

    const captured = suiteAudio.playPatchNote(patch, 64)!;
    const capturedSource = context.sources.at(-1)!;
    suiteAudio.setPedals({ sostenuto: true });
    const uncaptured = suiteAudio.playPatchNote(patch, 67)!;
    const uncapturedSource = context.sources.at(-1)!;
    suiteAudio.noteOff(captured);
    suiteAudio.noteOff(uncaptured);
    assert.equal(capturedSource.stopAt, null);
    assert.notEqual(uncapturedSource.stopAt, null);
    suiteAudio.setPedals({ sostenuto: false });
    assert.notEqual(capturedSource.stopAt, null);
    assert.ok(Math.abs(capturedSource.stopAt! - (12 + 0.8 + 0.025)) < 1e-8, "Sostenuto release should use the same Damper tail");
    capturedSource.onended?.();
    uncapturedSource.onended?.();

    const expressive = suiteAudio.playPatchNote(patch, 60, { velocity: 0.7 })!;
    const expressiveSource = context.sources.at(-1)!;
    const expressiveGain = context.gains.at(-2)!;
    const originalBuffer = expressiveSource.buffer;
    const countBeforeExpression = context.sources.length;
    suiteAudio.setNotePressure(expressive, 0.025);
    assert.equal(expressiveGain.gain.value, 0.025, "Touch pressure must update the existing voice");
    suiteAudio.glideNote(expressive, 72);
    assert.equal(expressiveSource.playbackRate.ramps.at(-1)!.value, 2);
    assert.equal(context.sources.length, countBeforeExpression, "Pitch and pressure must not create voices");
    assert.equal(expressiveSource.stopAt, null, "Portamento must not release and retrigger");
    suiteAudio.setPedals({ soft: true });
    assert.equal(expressiveGain.gain.value, 0.025 * 0.35);
    suiteAudio.setPedals({ soft: false });
    assert.equal(expressiveGain.gain.value, 0.025);

    const secondFinger = suiteAudio.playPatchNote(patch, 60, { velocity: 0.9 })!;
    const secondSource = context.sources.at(-1)!;
    assert.equal(secondSource.buffer, originalBuffer, "Repeated pitch must reuse cached PCM despite different velocity");
    const secondGain = context.gains.at(-2)!;
    suiteAudio.setNotePressure(expressive, 0.4);
    assert.equal(secondGain.gain.value, 0.9, "One finger's pressure must not change another voice");
    suiteAudio.noteOff(expressive);
    assert.equal(secondSource.stopAt, null, "Releasing one finger must leave another voice held");
    expressiveSource.onended?.();
    suiteAudio.noteOff(secondFinger);
    secondSource.onended?.();

    const harmonicPatch = {
      ...patch,
      ext: {
        ...patch.ext,
        harmonics: { ...patch.ext.harmonics!, enabled: true, mode: "12th" as const, mix: 0.8 },
      },
    };
    const sourcesBeforeHarmonic = context.sources.length;
    const voicesBeforeHarmonic = suiteAudio.getActiveVoiceCount();
    const harmonicVoice = suiteAudio.playPatchNote(harmonicPatch, 60)!;
    assert.ok(harmonicVoice > 0);
    assert.equal(context.sources.length, sourcesBeforeHarmonic + 1, "Harmonic partials must share a single audio source");
    assert.equal(suiteAudio.getActiveVoiceCount(), voicesBeforeHarmonic + 1, "Harmonics must not consume extra polyphony voices");
    const harmonicSource = context.sources.at(-1)!;
    suiteAudio.noteOff(harmonicVoice);
    harmonicSource.onended?.();

    suiteAudio.playPatch(patch);
    assert.equal(context.sources.at(-1)!.loop, false, "One-shot playback must remain finite");
    suiteAudio.setMasterVolume(0.3);
    assert.equal(context.gains[0].gain.value, 0.3);

    const testVoice = suiteAudio.playTestTone();
    assert.notEqual(testVoice, null);
    const testSource = context.sources.at(-1)!;
    assert.equal(testSource.loop, false);
    assert.ok(testSource.buffer!.getChannelData(0).some(value => Math.abs(value) > 0.1), "Diagnostic tone must contain a known audible signal");
    suiteAudio.setMuted(true);
    assert.equal(suiteAudio.isMuted(), true);
    assert.equal(context.gains[0].gain.value, 0);
    assert.equal(context.gains[2].gain.value, 0, "Panic mute must silence the wet reverb path as well");
    assert.notEqual(testSource.stopAt, null, "Panic mute must stop current sources");
    assert.equal(suiteAudio.playPatchNote(patch, 60), null);
    assert.equal(suiteAudio.playPatch(patch), null);
    assert.equal(suiteAudio.playTestTone(), null);
    suiteAudio.setMasterVolume(0.45);
    assert.equal(context.gains[0].gain.value, 0, "Changing volume while muted must not unmute");
    suiteAudio.setMuted(false);
    assert.equal(context.gains[0].gain.value, 0.45, "Unmute must restore the user's volume");
    assert.equal(suiteAudio.getActiveVoiceCount(), 0, "Unmute must not restart old sources");

    context.state = "suspended";
    await suiteAudio.unlockAudio({ precacheDefaults: false });
    assert.equal(suiteAudio.isAudioReady(), true, "A suspended context must resume on another user gesture");
    context.state = "suspended";
    context.resume = async () => {};
    await assert.rejects(suiteAudio.unlockAudio({ precacheDefaults: false }), /Browser audio is suspended/);
    assert.equal(suiteAudio.isAudioReady(), false, "An unsuccessful resume must never report Audio Ready");
    context.state = "running";

    const panicVoice = suiteAudio.playPatchNote(patch, 60)!;
    const panicSource = context.sources.at(-1)!;
    suiteAudio.panicStop();
    assert.equal(context.gains[0].gain.value, 0, "Panic must cut the master bus immediately");
    assert.equal(context.gains[2].gain.value, 0, "Panic must cut lingering reverb immediately");
    assert.notEqual(panicSource.stopAt, null, "Panic must stop every active source");
    assert.equal(suiteAudio.getActiveVoiceCount(), 0);
    assert.ok(panicVoice > 0);
  } finally {
    unsubscribeVoiceEnded();
    suiteAudio.stopAll();
    Reflect.deleteProperty(globalThis, "window");
  }
});
