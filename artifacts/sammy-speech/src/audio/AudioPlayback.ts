import type { RenderedAudio } from "../core/types";

export interface HeldWordSegments {
  lead: RenderedAudio;
  sustainedVowel: RenderedAudio | null;
  tail: RenderedAudio;
}

export interface AudioPlaybackOptions {
  /** Inject the host application's context to keep playback in one audio graph. */
  audioContext?: AudioContext;
  /** Route speech into a host mixer, spatial panner, or other AudioNode. */
  destination?: AudioNode;
  /** Reports one authoritative buffer-local sample position per animation frame. */
  onSamplePosition?: (currentSample: number, totalSamples: number) => void;
}

interface ActiveHeldWord {
  sources: Set<AudioBufferSourceNode>;
  gains: Set<GainNode>;
  vowelSource: AudioBufferSourceNode | null;
  vowelGain: GainNode | null;
  vowelStartAt: number;
  minimumHoldSeconds: number;
  gainLevel: number;
  baseMidiNote: number;
  playbackRate: number;
  tail: RenderedAudio;
  released: boolean;
  onVowelReleaseScheduled?: (releaseAt: number) => void;
  onEnded?: () => void;
}

export class AudioPlayback {
  private context: AudioContext | null = null;
  private buffer: AudioBuffer | null = null;
  private source: AudioBufferSourceNode | null = null;
  private gain: GainNode | null = null;
  private onStateChange?: (playing: boolean) => void;
  private onProgress?: (progress: number) => void;
  private onSamplePosition?: (currentSample: number, totalSamples: number) => void;
  private generation = 0;
  private playbackSessionId = 0;
  private progressFrame: number | null = null;
  private offsetSeconds = 0;
  private sourceStartedAt = 0;
  private takeLevel = 1;
  private attackSeconds = 0;
  private noteTailMs = 0;
  private heldWord: ActiveHeldWord | null = null;
  private pendingHeldWordRelease = false;
  private outputNode: AudioNode | null;
  private ownsContext: boolean;
  private outputPrimed = false;

  constructor(
    onStateChange?: (playing: boolean) => void,
    onProgress?: (progress: number) => void,
    options: AudioPlaybackOptions = {},
  ) {
    if (options.destination && !options.audioContext) {
      throw new Error("A host audio destination requires its AudioContext to be supplied too.");
    }
    if (options.destination && options.destination.context !== options.audioContext) {
      throw new Error("The host audio destination must belong to the supplied AudioContext.");
    }
    this.onStateChange = onStateChange;
    this.onProgress = onProgress;
    this.onSamplePosition = options.onSamplePosition;
    this.context = options.audioContext ?? null;
    this.outputNode = options.destination ?? null;
    this.ownsContext = !options.audioContext;
  }

  /**
   * Call directly from a tap/pointer handler before any expensive render work.
   * AudioContext.resume() is invoked synchronously while the user gesture is active.
   */
  unlockFromUserGesture(): Promise<void> {
    const session = typeof navigator === "undefined" ? undefined
      : (navigator as Navigator & { audioSession?: { type: string } }).audioSession;
    if (session) session.type = "playback";
    const context = this.getOrCreateContext();
    // iOS may resume the clock without opening the output route unless a
    // source is started in the original tap. This silent one-sample source
    // primes that route before canvas preparation or synthesis can await.
    if ((!this.outputPrimed || context.state !== "running") && typeof context.createBuffer === "function" && typeof context.createBufferSource === "function") {
      const source = context.createBufferSource();
      source.buffer = context.createBuffer(1, 1, context.sampleRate);
      source.connect(this.outputNode ?? context.destination);
      source.onended = () => source.disconnect();
      source.start(0);
      this.outputPrimed = true;
    }
    if (context.state === "running") return Promise.resolve();
    return context.resume();
  }

  getAudioContext(): AudioContext {
    return this.getOrCreateContext();
  }

  hasResumableTake(): boolean {
    return this.buffer !== null;
  }

  setTakeLevel(level: number): void {
    this.takeLevel = Math.max(0, Math.min(1, level));
    if (!this.gain || !this.context) return;
    const now = this.context.currentTime;
    this.gain.gain.cancelScheduledValues(now);
    this.gain.gain.setTargetAtTime(this.takeLevel, now, 0.012);
  }

  setAttackMs(milliseconds: number): void {
    this.attackSeconds = Math.max(0, Math.min(0.25, milliseconds / 1000));
  }

  setNoteTailMs(milliseconds: number): void {
    this.noteTailMs = Math.max(0, Math.min(2000, milliseconds));
  }

  getPlaybackPositionSeconds(): number {
    if (!this.context || !this.source) return this.offsetSeconds;
    return Math.max(this.offsetSeconds, this.offsetSeconds + this.context.currentTime - this.sourceStartedAt);
  }

  getPlaybackTimelineOrigin(): number {
    return this.sourceStartedAt - this.offsetSeconds;
  }

  private getOrCreateContext(): AudioContext {
    if (this.context) return this.context;
    const AudioContextClass = window.AudioContext;
    if (!AudioContextClass) {
      throw new Error("This browser does not support Web Audio playback.");
    }
    this.context ??= new AudioContextClass();
    return this.context;
  }

  async play(audio: RenderedAudio, audioReady?: Promise<void>, scheduledStartAt?: number): Promise<void> {
    this.generation += 1;
    this.releaseSource();
    this.buffer = null;
    this.offsetSeconds = 0;
    this.onStateChange?.(false);
    this.onProgress?.(0);
    const generation = this.generation;
    const context = this.getOrCreateContext();
    const buffer = context.createBuffer(1, audio.samples.length, audio.sampleRate);
    buffer.copyToChannel(new Float32Array(audio.samples), 0);
    this.buffer = buffer;
    this.offsetSeconds = 0;
    this.reportSamplePosition(0, buffer.length);
    if (audioReady) await audioReady;
    if (generation !== this.generation || this.context !== context) return;
    if (context.state !== "running" && typeof context.resume === "function") {
      await context.resume();
    }
    if (generation !== this.generation || this.context !== context) return;
    if (context.state !== "running") throw new Error("Audio is suspended. Tap Speak again to enable sound.");

    this.startBuffer(buffer, 0, scheduledStartAt);
  }

  async playHeldWord(
    segments: HeldWordSegments,
    options: {
      speechLevel: number;
      midiNote?: number;
      minimumHoldMs?: number;
      audioReady?: Promise<void>;
      onScheduled?: (startAt: number) => void;
      onVowelReleaseScheduled?: (releaseAt: number) => void;
      onEnded?: () => void;
    },
  ): Promise<void> {
    this.stop();
    this.pendingHeldWordRelease = false;
    const generation = this.generation;
    const context = this.getOrCreateContext();
    if (options.audioReady) await options.audioReady;
    else if (context.state !== "running") await context.resume();
    if (generation !== this.generation || this.context !== context) return;

    const leadBuffer = this.makeBuffer(context, segments.lead);
    const vowelBuffer = segments.sustainedVowel
      ? this.makeBuffer(context, segments.sustainedVowel)
      : null;
    const tailBuffer = this.makeBuffer(context, segments.tail);
    const now = context.currentTime + 0.012;
    const leadDuration = leadBuffer?.duration ?? 0;
    const vowelStartAt = now + leadDuration;
    options.onScheduled?.(now);
    const active: ActiveHeldWord = {
      sources: new Set(),
      gains: new Set(),
      vowelSource: null,
      vowelGain: null,
      vowelStartAt,
      minimumHoldSeconds: Math.max(0, (options.minimumHoldMs ?? 140) / 1000),
      gainLevel: Math.max(0, Math.min(1, options.speechLevel)),
      baseMidiNote: options.midiNote ?? 60,
      playbackRate: 1,
      tail: tailBuffer ? segments.tail : { samples: new Float32Array(), sampleRate: segments.tail.sampleRate },
      released: !vowelBuffer,
      onVowelReleaseScheduled: options.onVowelReleaseScheduled,
      onEnded: options.onEnded,
    };
    this.heldWord = active;
    this.onProgress?.(0);
    this.onStateChange?.(true);

    if (leadBuffer) this.startHeldSegment(active, leadBuffer, now, options.speechLevel);
    if (vowelBuffer) {
      const vowel = this.startHeldSegment(active, vowelBuffer, vowelStartAt, options.speechLevel);
      active.vowelSource = vowel.source;
      active.vowelGain = vowel.gain;
      vowel.source.onended = () => {
        this.disconnectHeldSegment(active, vowel.source, vowel.gain);
        if (this.heldWord !== active || active.released) return;
        if (!active.tail.samples.length) {
          active.released = true;
          this.finishHeldWord(active);
          return;
        }
        this.releaseHeldWord();
      };
    }
    if (!vowelBuffer) {
      if (leadBuffer) {
        const lead = [...active.sources][0];
        if (lead) {
          lead.onended = () => {
            this.disconnectHeldSegment(active, lead, [...active.gains][0]);
            this.finishHeldWord(active);
          };
        }
      } else {
        this.finishHeldWord(active);
      }
    }
    if (this.pendingHeldWordRelease && vowelBuffer) {
      this.pendingHeldWordRelease = false;
      this.releaseHeldWord();
    }
  }

  releaseHeldWord(): void {
    const active = this.heldWord;
    if (!active) {
      this.pendingHeldWordRelease = true;
      return;
    }
    if (active.released) return;
    active.released = true;
    const context = this.context;
    if (!context) return;

    const releaseAt = Math.max(
      context.currentTime,
      active.vowelStartAt + active.minimumHoldSeconds,
    );
    active.onVowelReleaseScheduled?.(releaseAt);
    const fadeEnd = releaseAt + 0.008;
    const tailBuffer = this.makeBuffer(context, active.tail);
    const vowelSource = active.vowelSource;
    const vowelGain = active.vowelGain;
    if (vowelSource && vowelGain) {
      vowelSource.onended = () => {
        this.disconnectHeldSegment(active, vowelSource, vowelGain);
        if (!tailBuffer) this.finishHeldWord(active);
      };
      const gain = vowelGain.gain;
      gain.cancelScheduledValues(releaseAt);
      gain.setValueAtTime(active.gainLevel, releaseAt);
      gain.linearRampToValueAtTime(0, fadeEnd);
      try {
        vowelSource.stop(fadeEnd + 0.001);
      } catch {
        // The vowel may have naturally ended while the pointer was released.
      }
    }

    if (tailBuffer) {
      this.startHeldSegment(active, tailBuffer, fadeEnd, active.gainLevel);
      const tailSource = Array.from(active.sources).at(-1);
      const tailGain = Array.from(active.gains).at(-1);
      if (tailSource) {
        tailSource.onended = () => {
          this.disconnectHeldSegment(active, tailSource, tailGain);
          this.finishHeldWord(active);
        };
      }
    } else if (!vowelSource) {
      this.finishHeldWord(active);
    }
  }

  setHeldWordGain(level: number): void {
    const active = this.heldWord;
    const context = this.context;
    if (!active || !context) return;
    const target = Math.max(0, Math.min(1, level));
    active.gainLevel = target;
    const now = context.currentTime;
    active.gains.forEach((gain) => {
      gain.gain.cancelScheduledValues(now);
      gain.gain.setTargetAtTime(target, now, 0.008);
    });
  }

  setHeldWordPitch(midiNote: number): void {
    const active = this.heldWord;
    const context = this.context;
    if (!active || !context || !Number.isFinite(midiNote)) return;

    const semitones = midiNote - active.baseMidiNote;
    const rate = Math.max(0.25, Math.min(4, 2 ** (semitones / 12)));
    active.playbackRate = rate;
    active.sources.forEach((source) => {
      const playbackRate = source.playbackRate;
      if (playbackRate && typeof playbackRate.setTargetAtTime === "function") {
        playbackRate.setTargetAtTime(rate, context.currentTime, 0.012);
      }
    });
  }

  async resume(): Promise<void> {
    const context = this.context;
    const buffer = this.buffer;
    if (!context || !buffer || this.source) return;
    if (this.offsetSeconds >= buffer.duration) this.offsetSeconds = 0;
    const offset = this.offsetSeconds;
    const generation = ++this.generation;
    if (context.state !== "running") await context.resume();
    if (generation !== this.generation || this.context !== context || this.buffer !== buffer) return;
    this.startBuffer(buffer, offset);
  }

  private startBuffer(buffer: AudioBuffer, offset: number, scheduledStartAt?: number): void {
    if (!this.context) return;
    const context = this.context;
    const source = context.createBufferSource();
    const gain = context.createGain();
    source.buffer = buffer;
    const now = context.currentTime;
    const startAt = Math.max(now, scheduledStartAt ?? now);
    const timelineOrigin = startAt - offset;
    const maxSpeechTail = Math.min(0.18, buffer.duration * 0.35);
    const tailDuration = Math.min(maxSpeechTail, this.noteTailMs / 1000);
    const tailStart = buffer.duration - tailDuration;
    const tailEnd = buffer.duration;
    const attack = offset === 0 ? Math.min(this.attackSeconds, buffer.duration) : 0;
    let initialLevel = attack > 0 ? 0 : this.takeLevel;
    if (tailDuration > 0 && offset >= tailStart) {
      initialLevel = this.takeLevel * Math.max(0, Math.min(1, (tailEnd - offset) / tailDuration));
    }
    gain.gain.setValueAtTime(initialLevel, startAt);
    if (attack > 0) gain.gain.linearRampToValueAtTime(this.takeLevel, startAt + attack);
    const releaseStartAt = timelineOrigin + tailStart;
    const releaseEndAt = timelineOrigin + tailEnd;
    if (tailDuration > 0 && releaseEndAt > now) {
      const fadeStartAt = Math.max(startAt, releaseStartAt);
      if (releaseStartAt < startAt) gain.gain.setValueAtTime(initialLevel, startAt);
      else gain.gain.setValueAtTime(this.takeLevel, fadeStartAt);
      gain.gain.linearRampToValueAtTime(0, releaseEndAt);
    }
    source.connect(gain);
    gain.connect(this.outputNode ?? context.destination);

    this.source = source;
    this.gain = gain;
    this.offsetSeconds = offset;
    this.sourceStartedAt = startAt;
    source.onended = () => {
      if (this.source !== source) return;
      this.source = null;
      this.gain = null;
      this.cancelProgressFrame();
      this.offsetSeconds = buffer.duration;
      this.reportSamplePosition(buffer.length, buffer.length);
      this.onProgress?.(1);
      this.onStateChange?.(false);
    };

    source.start(startAt, offset);
    this.onStateChange?.(true);
    this.startProgressUpdates(source, startAt, offset, buffer);
  }

  private makeBuffer(context: AudioContext, audio: RenderedAudio): AudioBuffer | null {
    if (!audio.samples.length) return null;
    const buffer = context.createBuffer(1, audio.samples.length, audio.sampleRate);
    buffer.copyToChannel(new Float32Array(audio.samples), 0);
    return buffer;
  }

  private startHeldSegment(
    active: ActiveHeldWord,
    buffer: AudioBuffer,
    startAt: number,
    level: number,
  ): { source: AudioBufferSourceNode; gain: GainNode } {
    const context = this.context!;
    const source = context.createBufferSource();
    const gain = context.createGain();
    const targetLevel = Math.max(0, Math.min(1, level));
    const attackEnd = startAt + Math.min(0.005, buffer.duration / 2);
    gain.gain.setValueAtTime(0, context.currentTime);
    gain.gain.setValueAtTime(0, startAt);
    gain.gain.linearRampToValueAtTime(targetLevel, attackEnd);
    source.buffer = buffer;
    source.playbackRate?.setValueAtTime(active.playbackRate, startAt);
    source.connect(gain).connect(this.outputNode ?? context.destination);
    active.sources.add(source);
    active.gains.add(gain);
    source.onended = () => this.disconnectHeldSegment(active, source, gain);
    source.start(startAt);
    return { source, gain };
  }

  private disconnectHeldSegment(
    active: ActiveHeldWord,
    source: AudioBufferSourceNode,
    gain?: GainNode,
  ): void {
    active.sources.delete(source);
    try { source.disconnect(); } catch { /* Already disconnected. */ }
    if (gain) {
      active.gains.delete(gain);
      try { gain.disconnect(); } catch { /* Already disconnected. */ }
    }
  }

  private finishHeldWord(active: ActiveHeldWord): void {
    if (this.heldWord !== active) return;
    this.heldWord = null;
    this.pendingHeldWordRelease = false;
    this.onProgress?.(1);
    this.onStateChange?.(false);
    active.onEnded?.();
  }

  private startProgressUpdates(
    source: AudioBufferSourceNode,
    startTime: number,
    startOffset: number,
    buffer: AudioBuffer,
  ) {
    if (typeof window === "undefined" || typeof window.requestAnimationFrame !== "function") return;
    const sessionId = ++this.playbackSessionId;
    const tick = () => {
      if (sessionId !== this.playbackSessionId || this.source !== source || !this.context) return;
      const elapsed = startOffset + Math.max(0, this.context.currentTime - startTime);
      const currentSample = Math.max(
        0,
        Math.min(buffer.length, Math.round(elapsed * buffer.sampleRate)),
      );
      this.reportSamplePosition(currentSample, buffer.length);
      this.onProgress?.(buffer.length ? currentSample / buffer.length : 1);
      const progress = buffer.length ? currentSample / buffer.length : 1;
      if (progress >= 1) {
        this.progressFrame = null;
        return;
      }
      this.progressFrame = window.requestAnimationFrame(tick);
    };
    this.progressFrame = window.requestAnimationFrame(tick);
  }

  private reportSamplePosition(currentSample: number, totalSamples: number): void {
    this.onSamplePosition?.(
      Math.max(0, Math.min(totalSamples, Math.round(currentSample))),
      totalSamples,
    );
  }

  private cancelProgressFrame() {
    if (this.progressFrame === null) return;
    if (typeof window !== "undefined" && typeof window.cancelAnimationFrame === "function") {
      window.cancelAnimationFrame(this.progressFrame);
    }
    this.progressFrame = null;
  }

  private releaseSource(): void {
    this.playbackSessionId += 1;
    this.cancelProgressFrame();
    const source = this.source;
    const gain = this.gain;
    this.source = null;
    this.gain = null;

    if (source && this.context) {
      try {
        gain?.gain.cancelScheduledValues(this.context.currentTime);
        if (gain) gain.gain.setValueAtTime(0, this.context.currentTime);
        source.stop();
      } catch {
        // A source can finish between the state check and stop().
      }
      source.disconnect();
      gain?.disconnect();
    }

    const heldWord = this.heldWord;
    this.heldWord = null;
    this.pendingHeldWordRelease = false;
    if (heldWord && this.context) {
      for (const heldSource of heldWord.sources) {
        try { heldSource.stop(); } catch { /* The source may already have ended. */ }
        try { heldSource.disconnect(); } catch { /* Already disconnected. */ }
      }
      heldWord.gains.forEach((heldGain) => {
        try { heldGain.disconnect(); } catch { /* Already disconnected. */ }
      });
    }
  }

  pause(): void {
    this.generation += 1;
    if (this.source && this.context && this.buffer) {
      this.offsetSeconds = Math.max(0, Math.min(
        this.buffer.duration,
        this.offsetSeconds + this.context.currentTime - this.sourceStartedAt,
      ));
    }
    this.releaseSource();
    const progress = this.buffer?.duration
      ? this.offsetSeconds / this.buffer.duration
      : 0;
    this.reportSamplePosition(
      this.buffer ? Math.round(this.offsetSeconds * this.buffer.sampleRate) : 0,
      this.buffer?.length ?? 0,
    );
    this.onProgress?.(progress);
    this.onStateChange?.(false);
  }

  rewind(): void {
    this.generation += 1;
    this.releaseSource();
    this.offsetSeconds = 0;
    this.reportSamplePosition(0, this.buffer?.length ?? 0);
    this.onProgress?.(0);
    this.onStateChange?.(false);
  }

  stop(): void {
    this.generation += 1;
    this.releaseSource();
    this.buffer = null;
    this.offsetSeconds = 0;
    this.reportSamplePosition(0, 0);
    this.onProgress?.(0);
    this.onStateChange?.(false);
  }

  async dispose(): Promise<void> {
    this.stop();
    const context = this.context;
    this.context = null;
    if (this.ownsContext && context && context.state !== "closed") await context.close();
  }
}
