import { articulationCurve, type SegmentedTake } from "../core/segmentedTake";
import {
  heldPerformanceWaveform,
  releasedPerformanceWaveform,
  retunedHeldPerformanceWaveform,
} from "../core/performedWaveform";
import { remainingPhonePlan } from "../core/performanceTiming";
import { interpolatePitchHz, midiToFrequencyHz, type PitchRamp } from "../core/keyboardPitch";
import type { PhonemeToken, RenderedAudio, VoiceParameters } from "../core/types";

type Renderer = (tokens: PhonemeToken[], parameters: VoiceParameters, pitchRamp?: PitchRamp) => RenderedAudio;
interface PerformanceOptions {
  take: SegmentedTake;
  parameters: VoiceParameters;
  render: Renderer;
  level: number;
  attackMs?: number;
  noteTailMs?: number;
  midiNote: number;
  accelerate: boolean;
  pressedAt: number;
  onPrepare: (take: SegmentedTake) => Promise<boolean>;
  onDisplay: (take: SegmentedTake) => void;
  audioReady?: Promise<void>;
  onStart: (at: number, take: SegmentedTake) => void;
  onRelease: (take: SegmentedTake | null, at: number, endsAt: number, acceleration: number, curve?: { timeSeconds: number; level: number }[]) => void;
  onPosition: (sample: number, sustaining: boolean) => void;
  onEnd: () => void;
}
interface SpeechSource { source: AudioBufferSourceNode; gain: GainNode; at: number; level: number; fadeAt: number }

/** One explicitly-owned performance. No word queue, no detune speed workaround. */
export class UnitPerformance {
  private generation = 0;
  private active: PerformanceOptions | null = null;
  private sources = new Set<SpeechSource>();
  private raf = 0;
  private timer: ReturnType<typeof setTimeout> | null = null;
  private startAt = 0;
  private released = false;
  private pendingRelease: number | null = null;
  private started = false;
  private coreEnd = 0;
  private displayTake: SegmentedTake | null = null;
  private heldVowelToken: PhonemeToken | null = null;
  private heldVowelSource: SpeechSource | null = null;
  private heldVowelStartAt = 0;
  private heldVowelReleaseAt = 0;
  private pitchTransition: (PitchRamp & { startAt: number }) | null = null;

  constructor(private context: AudioContext, private destination: AudioNode = context.destination) {}

  async start(options: PerformanceOptions): Promise<void> {
    this.stop();
    const generation = ++this.generation;
    this.active = options;
    this.released = false;
    this.started = false;
    this.pendingRelease = null;
    this.heldVowelToken = null;
    this.heldVowelSource = null;
    this.heldVowelStartAt = 0;
    this.heldVowelReleaseAt = 0;
    this.pitchTransition = null;
    const { take } = options;
    const unit = take.words[0];
    if (!unit) { this.stop(); throw new Error("This unit has no playable phones."); }
    const core = unit.vowelCoreRange;
    this.coreEnd = core?.endSample ?? unit.endSample;
    let vowel: RenderedAudio | null = null;
    if (core && unit.nucleusPhone !== null) {
      const nucleus = take.tokens[unit.nucleusPhone];
      const target: Record<string, string> = { AY: "IH", AW: "UW", EY: "IY", OW: "UW", OY: "IH" };
      this.heldVowelToken = {
        ...nucleus, id: target[nucleus.id] ?? nucleus.id, wordStart: false, durationMs: 4100 * options.parameters.speed,
      };
      vowel = options.render([this.heldVowelToken], options.parameters);
    }
    this.displayTake = heldPerformanceWaveform(take, vowel);
    const [, ready] = await Promise.all([options.audioReady, options.onPrepare(this.displayTake)]);
    if (generation !== this.generation) return;
    if (!ready) { this.stop(); throw new Error("Waveform preparation was interrupted. Tap again."); }
    // All synthesis is prepared before establishing the shared audio origin.
    this.startAt = this.context.currentTime + 0.012;
    this.started = true;
    const noteTailSamples = Math.min(
      Math.round((options.noteTailMs ?? 25) * take.audio.sampleRate / 1000),
      Math.max(0, take.audio.samples.length - unit.endSample),
    );
    const naturalEndSample = vowel ? this.coreEnd : unit.endSample + noteTailSamples;
    const naturalTailSamples = Math.min(
      Math.round((options.noteTailMs ?? 25) * take.audio.sampleRate / 1000),
      naturalEndSample,
    );
    const natural = this.playSource(
      take.audio,
      this.startAt,
      options.level,
      naturalEndSample / take.audio.sampleRate + 0.004,
      0,
      options.attackMs ?? 4,
    );
    if (vowel) {
      const join = this.startAt + this.coreEnd / take.audio.sampleRate;
      this.heldVowelStartAt = join - 0.004;
      this.heldVowelReleaseAt = join + 3.8;
      this.fadeOut(natural, join - 0.004, join + 0.001);
      // Enter the steady center, not the synthesized vowel's startup transient.
      this.heldVowelSource = this.playSource(vowel, this.heldVowelStartAt, options.level, undefined, 0.08);
      this.timer = setTimeout(() => this.release(), Math.max(1, (join - this.context.currentTime + 3.8) * 1000));
    } else {
      const fadeStartAt = this.startAt + (naturalEndSample - naturalTailSamples) / take.audio.sampleRate;
      const endAt = this.startAt + naturalEndSample / take.audio.sampleRate;
      this.fadeOut(natural, fadeStartAt, endAt);
      natural.source.onended = () => { if (generation === this.generation && !this.released) this.finish(); };
    }
    options.onStart(this.startAt, take);
    if (!core) options.onRelease(null, this.startAt, this.startAt + unit.endSample / take.audio.sampleRate, 1);
    this.frame(generation);
    if (this.pendingRelease !== null) this.release(this.pendingRelease);
  }

  release(releasedAt = this.context.currentTime): void {
    const options = this.active;
    if (!options || this.released) return;
    if (!this.started) { this.pendingRelease = releasedAt; return; }
    const releasePitch = this.pitchAt(releasedAt);
    const remainingGlideMs = this.pitchTransition
      ? Math.max(0, (
        this.pitchTransition.startAt
        + ((this.pitchTransition.delayMs ?? 0) + this.pitchTransition.durationMs) / 1000
        - releasedAt
      ) * 1000)
      : 0;
    const releasePitchRamp = remainingGlideMs > 4
      ? { fromHz: releasePitch, toHz: options.parameters.pitch, durationMs: remainingGlideMs }
      : undefined;
    const releaseParameters = releasePitchRamp
      ? { ...options.parameters, pitch: releasePitch }
      : options.parameters;
    this.released = true;
    if (this.timer) clearTimeout(this.timer);
    this.timer = null;
    const sample = this.sourceSample();
    const plan = remainingPhonePlan(options.take, sample, Math.max(0, releasedAt - options.pressedAt), releaseParameters, options.accelerate);
    const at = Math.max(this.context.currentTime, this.startAt) + Math.max(0.006, plan.waitSeconds);
    const generation = this.generation;
    // Pitch remains synthesis pitch. Only duration controls are scaled.
    const audio = plan.tokens.length ? options.render(plan.tokens, releaseParameters, releasePitchRamp) : null;
    if (generation !== this.generation) return;
    const startAt = Math.max(at, this.context.currentTime + 0.025);
    for (const source of this.sources) this.fadeOut(source, startAt, startAt + 0.004);
    if (!audio?.samples.length) {
      this.displayTake = releasedPerformanceWaveform(this.displayTake ?? options.take, options.take, null, plan.firstPhone, Math.round((startAt - this.startAt) * options.take.audio.sampleRate));
      options.onDisplay(this.displayTake);
      options.onRelease(null, startAt, startAt, plan.acceleration);
      this.timer = setTimeout(() => this.finish(), Math.max(5, (startAt - this.context.currentTime + 0.006) * 1000));
      return;
    }
    const endSample = audio.phoneTimings?.at(-1)?.endSample ?? audio.samples.length;
    const endAt = startAt + endSample / audio.sampleRate;
    const tailSamples = Math.min(
      Math.round((options.noteTailMs ?? 25) * audio.sampleRate / 1000),
      Math.max(0, audio.samples.length - endSample),
    );
    const audioEndSample = endSample + tailSamples;
    const audioEndAt = startAt + audioEndSample / audio.sampleRate;
    const fadeSamples = Math.min(
      Math.round((options.noteTailMs ?? 25) * audio.sampleRate / 1000),
      audioEndSample,
    );
    // The actual displayed waveform is now the played prefix plus the
    // accelerated suffix, not a marker moving over an obsolete source take.
    const cutSample = Math.round((startAt - this.startAt) * options.take.audio.sampleRate);
    const performed = releasedPerformanceWaveform(this.displayTake ?? options.take, options.take, audio, plan.firstPhone, cutSample);
    this.displayTake = performed;
    options.onDisplay(performed);
    const source = this.playSource(audio, startAt, options.level, audioEndSample / audio.sampleRate + 0.004);
    this.fadeOut(source, startAt + (audioEndSample - fadeSamples) / audio.sampleRate, audioEndAt);
    source.source.onended = () => {
      this.cleanup(source);
      if (generation === this.generation) this.finish();
    };
    options.onRelease(performed, startAt, endAt, plan.acceleration,
      performed.words[0] ? articulationCurve(performed, performed.words[0], cutSample, performed.words[0].endSample) : undefined);
  }

  private sourceSample(): number {
    const options = this.active;
    if (!options) return 0;
    // This cursor selects unplayed original phones, not pixels in the
    // performed waveform. Holding a vowel must not skip its trailing coda.
    const elapsed = Math.max(0, this.context.currentTime - this.startAt) * options.take.audio.sampleRate;
    const core = options.take.words[0]?.vowelCoreRange;
    return Math.round(core && elapsed >= this.coreEnd ? (core.startSample + core.endSample) / 2 : Math.min(this.coreEnd, elapsed));
  }

  private frame(generation: number): void {
    if (!this.active || generation !== this.generation) return;
    const core = this.active.take.words[0]?.vowelCoreRange;
    const endSample = this.displayTake?.words.at(-1)?.endSample ?? this.active.take.audio.samples.length;
    const sample = Math.max(0, Math.min(endSample, Math.round((this.context.currentTime - this.startAt) * this.active.take.audio.sampleRate)));
    this.active.onPosition(sample, Boolean(core && !this.released && this.context.currentTime >= this.startAt + this.coreEnd / this.active.take.audio.sampleRate));
    this.raf = requestAnimationFrame(() => this.frame(generation));
  }

  setLevel(level: number): void {
    if (!this.active) return;
    this.active.level = Math.max(0, Math.min(1, level));
    for (const source of this.sources) {
      // Never cancel an already-scheduled ending envelope.
      if (this.released || this.context.currentTime >= source.fadeAt) continue;
      source.level = this.active.level;
      source.gain.gain.setTargetAtTime(this.active.level, this.context.currentTime, 0.008);
    }
  }

  setPitch(midiNote: number, glideSeconds = 0): void {
    const options = this.active;
    if (!options || this.released || !Number.isFinite(midiNote)) return;
    const nextPitch = midiToFrequencyHz(midiNote);
    if (Math.abs(nextPitch - options.parameters.pitch) < 0.05) return;
    const now = this.context.currentTime;
    const previousPitch = this.pitchAt(now);
    const parameters = { ...options.parameters, pitch: nextPitch };
    const pitchRamp = glideSeconds > 0
      ? { fromHz: previousPitch, toHz: nextPitch, durationMs: Math.max(8, Math.min(600, glideSeconds * 1000)) }
      : undefined;
    const generation = this.generation;
    options.midiNote = midiNote;
    options.parameters = parameters;

    // Re-render only the sustained vowel. Its AudioBufferSource stays at rate
    // 1.0, and its scheduled release deadline remains unchanged.
    if (this.heldVowelToken && this.heldVowelSource && now < this.heldVowelReleaseAt) {
      const requestedSwitchAt = Math.max(now + 0.008, this.heldVowelStartAt + 0.008);
      const requestedRemainingSeconds = Math.max(0, this.heldVowelReleaseAt - requestedSwitchAt);
      if (requestedRemainingSeconds <= 0.012) return;

      const attackOffsetSeconds = 0.08;
      const vowelPitchRamp = pitchRamp
        ? { ...pitchRamp, delayMs: attackOffsetSeconds * 1000 }
        : undefined;
      const vowelToken = {
        ...this.heldVowelToken,
        // Render past the fixed release deadline so a slow synthesis call
        // cannot leave the replacement source shorter than its play window.
        durationMs: (requestedRemainingSeconds + attackOffsetSeconds + 0.25) * 1000 * parameters.speed,
      };
      const audio = options.render([vowelToken], parameters, vowelPitchRamp);
      if (generation !== this.generation || this.active !== options || !audio.samples.length) return;
      const switchAt = Math.max(this.context.currentTime + 0.008, this.heldVowelStartAt + 0.008);
      const remainingSeconds = Math.max(0, this.heldVowelReleaseAt - switchAt);
      if (remainingSeconds <= 0.012) return;
      const availableSeconds = audio.samples.length / audio.sampleRate - attackOffsetSeconds;
      const playSeconds = Math.min(remainingSeconds, Math.max(0, availableSeconds));
      if (playSeconds <= 0.012) return;

      this.replaceSource(this.heldVowelSource, switchAt);
      this.heldVowelSource = this.playSource(
        audio, switchAt, options.level, playSeconds, attackOffsetSeconds, options.attackMs ?? 4,
      );
      this.pitchTransition = vowelPitchRamp ? { ...vowelPitchRamp, startAt: switchAt } : null;
      const cutSample = Math.round((switchAt - this.startAt) * options.take.audio.sampleRate);
      this.displayTake = retunedHeldPerformanceWaveform(
        this.displayTake ?? options.take,
        options.take,
        audio,
        cutSample,
      );
      options.onDisplay(this.displayTake);
      return;
    }

    // For a unit without a held vowel, re-render only its unplayed phones.
    // remainingPhonePlan preserves the original phone durations at rate 1.0.
    if (this.heldVowelToken) return;
    const sample = this.sourceSample();
    const plan = remainingPhonePlan(options.take, sample, 0, parameters, false);
    if (!plan.tokens.length) return;
    const audio = options.render(plan.tokens, parameters, pitchRamp);
    if (generation !== this.generation || this.active !== options || !audio.samples.length) return;
    const switchAt = Math.max(this.context.currentTime + 0.008, now + plan.waitSeconds);

    const endSample = audio.phoneTimings?.at(-1)?.endSample ?? audio.samples.length;
    const endAt = switchAt + endSample / audio.sampleRate;
    for (const source of this.sources) {
      source.source.onended = () => this.cleanup(source);
      this.fadeOut(source, switchAt, switchAt + 0.004);
    }
    const cutSample = Math.round((switchAt - this.startAt) * options.take.audio.sampleRate);
    this.displayTake = releasedPerformanceWaveform(
      this.displayTake ?? options.take, options.take, audio, plan.firstPhone, cutSample,
    );
    options.onDisplay(this.displayTake);
    const source = this.playSource(audio, switchAt, options.level, endSample / audio.sampleRate + 0.004);
    this.pitchTransition = pitchRamp ? { ...pitchRamp, startAt: switchAt } : null;
    this.fadeOut(source, Math.max(switchAt, endAt - 0.003), endAt + 0.001);
    source.source.onended = () => {
      this.cleanup(source);
      if (generation === this.generation) this.finish();
    };
  }

  private pitchAt(time: number): number {
    if (!this.pitchTransition) return this.active?.parameters.pitch ?? 0;
    return interpolatePitchHz(this.pitchTransition, (time - this.pitchTransition.startAt) * 1000);
  }

  private replaceSource(source: SpeechSource, at: number): void {
    if (source.at >= at) {
      source.fadeAt = Math.min(source.fadeAt, at);
      source.gain.gain.cancelScheduledValues(at);
      source.gain.gain.setValueAtTime(0, at);
      try { source.source.stop(at + 0.001); } catch { /* Already finished. */ }
      return;
    }
    this.fadeOut(source, at, at + 0.004);
  }

  private playSource(
    audio: RenderedAudio,
    at: number,
    level: number,
    duration?: number,
    offset = 0,
    attackMs = 4,
  ): SpeechSource {
    const buffer = this.context.createBuffer(1, audio.samples.length, audio.sampleRate);
    buffer.copyToChannel(new Float32Array(audio.samples), 0);
    const source = this.context.createBufferSource();
    const gain = this.context.createGain();
    source.buffer = buffer;
    const attackSeconds = Math.min(Math.max(0, attackMs) / 1000, buffer.duration);
    gain.gain.setValueAtTime(0, at);
    if (attackSeconds > 0) gain.gain.linearRampToValueAtTime(level, at + attackSeconds);
    else gain.gain.setValueAtTime(level, at);
    source.connect(gain).connect(this.destination);
    const record = { source, gain, at, level, fadeAt: Infinity };
    this.sources.add(record);
    source.onended = () => this.cleanup(record);
    source.start(at, offset, duration);
    return record;
  }

  private fadeOut(source: SpeechSource, at: number, end: number): void {
    const gain = source.gain.gain;
    source.fadeAt = Math.min(source.fadeAt, at);
    if (source.at > at) {
      gain.cancelScheduledValues(at);
      gain.setValueAtTime(0, at);
      try { source.source.stop(end); } catch { /* Already finished. */ }
      return;
    }
    gain.cancelScheduledValues(at);
    gain.setValueAtTime(source.level, at);
    gain.linearRampToValueAtTime(0, end);
    try { source.source.stop(end + 0.001); } catch { /* Already finished. */ }
  }
  private cleanup(source: SpeechSource): void {
    this.sources.delete(source);
    source.source.disconnect();
    source.gain.disconnect();
  }
  private finish(): void {
    const options = this.active;
    if (!options) return;
    const end = this.displayTake?.words.at(-1)?.endSample ?? options.take.audio.samples.length;
    const waveformEnd = this.displayTake?.audio.samples.length ?? end;
    this.stop();
    options.onPosition(waveformEnd, false);
    options.onEnd();
  }
  stop(): void {
    this.generation++;
    this.active = null;
    this.started = false;
    this.heldVowelToken = null;
    this.heldVowelSource = null;
    this.heldVowelStartAt = 0;
    this.heldVowelReleaseAt = 0;
    this.pitchTransition = null;
    cancelAnimationFrame(this.raf);
    if (this.timer) clearTimeout(this.timer);
    this.timer = null;
    for (const source of this.sources) {
      source.source.onended = () => this.cleanup(source);
      this.fadeOut(source, this.context.currentTime, this.context.currentTime + 0.004);
      this.sources.delete(source);
    }
    this.displayTake = null;
  }
}
