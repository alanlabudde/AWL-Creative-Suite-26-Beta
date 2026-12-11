import type {
  ActiveVoiceRecord,
  AudioPriority,
  AudioSampleAsset,
  ModulationSlotState,
  ModulationTarget,
  PatchExtensions,
  PedalState,
  PlayOptions,
  SuitePatch,
  SuiteSong,
  ZzfxParams,
} from "../types";
import { applyBitCrush, generateZzfxSamples } from "./zzfxCore";
import {
  HELD_NOTE_LOOP_CROSSFADE_SECONDS,
  HELD_NOTE_LOOP_SECONDS,
  MAX_HELD_NOTE_LOOP_CROSSFADE_SECONDS,
  MAX_HELD_NOTE_LOOP_SECONDS,
  MIN_HELD_NOTE_LOOP_SECONDS,
  prepareSustainLoop,
  type SustainLoopWindow,
} from "./sustainLoop";
import { generateHarmonicSamples } from "./harmonicSynthesis";
import { createSharedAudioBus, createVoiceFilter, type SharedAudioBus } from "./dspChain";
import {
  cloneExtensions,
  clonePatch,
  cloneSong,
  DEFAULT_PATCHES,
  loadPatches,
  loadSongs,
  savePatches,
  saveSongs,
} from "./soundBankStore";
import { renderZzfxmSong } from "./zzfxm";
import { createPresetVoice, getInstrumentPreset, type InstrumentWave } from "@workspace/zzfxmod-soundbank";

const MAX_VOICES = 24;
const PRIORITY_RANK: Record<AudioPriority, number> = { music: 0, normal: 1, collision: 2 };
const DEFAULT_SONG: SuiteSong = {
  id: "starter-loop",
  name: "Starter Loop",
  bpm: 112,
  patternLength: 16,
  tracks: [
    {
      id: "lead",
      patchId: "air-chirp",
      pan: 0,
      muted: false,
      solo: false,
      notes: [
        { step: 0, midiNote: 69, semitoneOffset: 0, velocity: 0.8, durationSteps: 2 },
        { step: 4, midiNote: 72, semitoneOffset: 0, velocity: 0.66, durationSteps: 2 },
        { step: 8, midiNote: 76, semitoneOffset: 0, velocity: 0.78, durationSteps: 2 },
        { step: 12, midiNote: 72, semitoneOffset: 0, velocity: 0.6, durationSteps: 2 },
      ],
    },
  ],
};

function createAudioContext(): AudioContext {
  const browserWindow = window as Window & { webkitAudioContext?: typeof AudioContext };
  const Context = window.AudioContext ?? browserWindow.webkitAudioContext;
  if (!Context) throw new Error("This browser does not support the Web Audio API.");
  return new Context();
}

function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}

function createHarmonicResonator(
  context: AudioContext,
  frequency: number,
  mode: NonNullable<PatchExtensions["harmonics"]>["mode"],
  ring: number,
): BiquadFilterNode {
  const strongestRatio = mode === "12th" ? 2 : mode === "7th" ? 3 : 4;
  const filter = context.createBiquadFilter();
  filter.type = "bandpass";
  filter.frequency.value = clamp(frequency * strongestRatio, 40, context.sampleRate * 0.45);
  filter.Q.value = 0.7 + clamp(ring, 0, 1) * 4.3;
  return filter;
}

function preparedSamples(params: ZzfxParams, ext: PatchExtensions, sampleRate: number, velocity = 1): Float32Array {
  const tunedParams = [...params] as ZzfxParams;
  tunedParams[2] = (tunedParams[2] ?? 220) * 2 ** (ext.pitchFineCents / 1200);
  let samples = ext.harmonics?.enabled
    ? generateHarmonicSamples(tunedParams, sampleRate, ext.harmonics, velocity)
    : generateZzfxSamples(tunedParams, sampleRate, velocity);
  if (ext.bitCrush.enabled) {
    samples = applyBitCrush(samples, ext.bitCrush.bitDepth, ext.bitCrush.sampleHold);
  }
  return samples;
}

class SuiteAudioEngine {
  private context: AudioContext | null = null;
  private bus: SharedAudioBus | null = null;
  private patches = new Map<string, SuitePatch>();
  private samples = new Map<string, AudioSampleAsset>();
  private songs = new Map<string, SuiteSong>([[DEFAULT_SONG.id, DEFAULT_SONG]]);
  private voices = new Map<number, ActiveVoiceRecord>();
  private voiceEndListeners = new Set<(voiceId: number) => void>();
  private bufferCache = new Map<string, AudioBuffer>();
  private heldNoteBufferCache = new Map<string, { buffer: AudioBuffer; loop: SustainLoopWindow }>();
  private lastCooldownAt = new Map<string, number>();
  private nextVoiceId = 1;
  private currentSong: AudioBufferSourceNode | null = null;
  private currentSongVoiceId: number | null = null;
  private sostenutoVoiceIds = new Set<number>();
  private pedals: PedalState = { soft: false, sostenuto: false, sustain: false, latchMode: false, damperTailSeconds: 0.6 };
  private collisionWindowStartedAt = 0;
  private collisionWindowCount = 0;
  private masterVolume = 0.82;
  private muted = false;
  private heldNoteLoopSeconds = HELD_NOTE_LOOP_SECONDS;
  private heldNoteCrossfadeSeconds = HELD_NOTE_LOOP_CROSSFADE_SECONDS;
  private reverbSilentUntil = 0;
  private pitchBendSemitones = 0;
  private modSlots: [ModulationSlotState, ModulationSlotState] = [
    { target: "tremolo", amount: 0 },
    { target: "mouth-wah", amount: 0 },
  ];
  private lfoTimer: ReturnType<typeof setInterval> | null = null;
  private lfoPhase = 0;

  constructor() {
    for (const patch of loadPatches()) this.patches.set(patch.id, clonePatch(patch));
    for (const patch of DEFAULT_PATCHES) {
      if (!this.patches.has(patch.id)) this.patches.set(patch.id, clonePatch(patch));
    }
    for (const song of loadSongs()) this.songs.set(song.id, cloneSong(song));
  }

  async unlockAudio(options: { precacheDefaults?: boolean } = {}): Promise<void> {
    // iPad/iPhone Safari can leave Web Audio in an ambient (silent-switch)
    // session. Request normal media playback when the browser exposes it.
    if (typeof navigator !== "undefined") {
      const session = (navigator as Navigator & { audioSession?: { type: string } }).audioSession;
      try { if (session) session.type = "playback"; } catch { /* Optional browser feature. */ }
    }
    if (!this.context || this.context.state === "closed") {
      this.context = createAudioContext();
      this.bus = createSharedAudioBus(this.context);
      this.context.addEventListener?.("statechange", () => this.syncLfoLoop());
      this.bus.master.gain.value = this.muted ? 0 : this.masterVolume;
      this.bus.reverbWet.gain.value = this.muted ? 0 : 0.12;
      this.applyStaticModulation();
    }
    if (this.context.state !== "running") {
      let timeout: ReturnType<typeof setTimeout> | undefined;
      try {
        await Promise.race([
          this.context.resume(),
          new Promise<never>((_, reject) => {
            timeout = setTimeout(() => reject(new Error("Browser audio did not start. Tap Test tone to retry.")), 4000);
          }),
        ]);
      } finally {
        if (timeout !== undefined) clearTimeout(timeout);
      }
    }
    if (this.context.state !== "running") throw new Error(`Browser audio is ${this.context.state}. Tap Test tone to retry.`);
    this.syncLfoLoop();
    if (options.precacheDefaults !== false) {
      this.precache(["impact-soft", "impact-metal", "impact-low", "digital-snap", "air-chirp", "glass-ping"]);
    }
  }

  getPatches(): SuitePatch[] {
    return Array.from(this.patches.values()).map(clonePatch);
  }

  subscribeVoiceEnded(listener: (voiceId: number) => void): () => void {
    this.voiceEndListeners.add(listener);
    return () => { this.voiceEndListeners.delete(listener); };
  }

  private notifyVoiceEnded(voiceId: number): void {
    this.voiceEndListeners.forEach((listener) => listener(voiceId));
  }

  getPatch(id: string): SuitePatch | null {
    const patch = this.patches.get(id);
    return patch ? clonePatch(patch) : null;
  }

  savePatch(patch: SuitePatch): boolean {
    this.patches.set(patch.id, clonePatch(patch));
    return savePatches(this.getPatches());
  }

  deletePatch(id: string): void {
    if (DEFAULT_PATCHES.some((patch) => patch.id === id)) return;
    this.patches.delete(id);
    this.bufferCache.clear();
    savePatches(this.getPatches());
  }

  precache(patchIds: string[]): void {
    if (!this.context) return;
    for (const id of patchIds) {
      const patch = this.patches.get(id);
      if (patch) this.getPatchBuffer(patch);
    }
  }

  playSfx(patchId: string, options: PlayOptions = {}): number | null {
    const context = this.context;
    const bus = this.bus;
    const patch = this.patches.get(patchId);
    if (!context || !bus || !patch || this.muted || context.state !== "running") return null;
    if (!this.allowPlay(options)) return null;
    const buffer = this.getPatchBuffer(patch);
    return this.startBufferVoice(buffer, patch.ext, options);
  }

  playPatch(patch: SuitePatch, options: PlayOptions = {}): number | null {
    if (!this.context || !this.bus || this.muted || this.context.state !== "running") return null;
    if (!this.allowPlay(options)) return null;
    return this.startBufferVoice(this.getPatchBuffer(patch), patch.ext, options);
  }

  playNote(
    patchId: string,
    midiNote: number,
    options: { semitoneOffset?: number; durationSec?: number; velocity?: number; pan?: number } = {},
  ): number | null {
    const patch = this.patches.get(patchId);
    return patch ? this.playPatchNote(patch, midiNote, options) : null;
  }

  playPatchNote(
    patch: SuitePatch,
    midiNote: number,
    options: { semitoneOffset?: number; durationSec?: number; velocity?: number; pan?: number } = {},
  ): number | null {
    const context = this.context;
    const bus = this.bus;
    if (!context || !bus || !patch || this.muted || context.state !== "running") return null;
    const midi = clamp(midiNote + (options.semitoneOffset ?? 0), 12, 108);
    const params = [...patch.params] as ZzfxParams;
    const baseFrequency = params[2] ?? 220;
    params[2] = baseFrequency * 2 ** (
      (midi - 57) / 12 + patch.ext.pitchFineCents / 1200
    );
    const velocity = clamp(options.velocity ?? 1, 0, 1);
    const bankPreset = getInstrumentPreset(patch.id);
    if (bankPreset) {
      return this.startInstrumentPresetVoice(
        patch,
        bankPreset,
        midi,
        velocity,
        options.pan,
      );
    }
    return this.startHeldNoteVoice(patch, params, velocity, options.pan, midi, baseFrequency, patch.ext.pitchFineCents);
  }

  setNotePressure(voiceId: number | null | undefined, velocity: number): void {
    if (voiceId == null) return;
    const voice = this.voices.get(voiceId);
    if (!voice?.isNote || voice.releaseScheduled) return;
    const pressure = clamp(velocity, 0, 1);
    voice.noteVelocity = pressure;
    const now = this.context?.currentTime ?? 0;
    const targetLevel = pressure * (this.pedals.soft ? 0.35 : 1) * (voice.levelScale ?? 1);
    if (voice.presetVoice) voice.presetVoice.setLevel(targetLevel);
    else {
      voice.gainNode.gain.cancelScheduledValues(now);
      voice.gainNode.gain.setTargetAtTime(targetLevel, now, 0.012);
    }
    if (voice.envelope) {
      voice.envelope.peakGain = pressure * (this.pedals.soft ? 0.35 : 1);
      voice.envelope.sustainGain = voice.envelope.peakGain;
    }
  }

  glideNote(voiceId: number | null | undefined, targetMidiNote: number, semitoneOffset = 0, glideSeconds = 0.09): void {
    if (voiceId == null) return;
    const voice = this.voices.get(voiceId);
    if (!voice?.isNote || voice.releaseScheduled || !voice.sourceFrequency) return;
    const targetMidi = clamp(targetMidiNote + semitoneOffset, 12, 108);
    voice.baseMidi = targetMidi;
    const bentMidi = clamp(targetMidi + this.pitchBendSemitones, 12, 108);
    if (voice.presetVoice) {
      voice.presetVoice.setPitch(bentMidi, glideSeconds);
      return;
    }
    const referenceFrequency = voice.referenceFrequency ?? 220;
    const targetFrequency = referenceFrequency * 2 ** ((bentMidi - 57) / 12 + (voice.pitchFineCents ?? 0) / 1200);
    const rate = clamp(targetFrequency / voice.sourceFrequency, 0.25, 4);
    const now = this.context?.currentTime ?? 0;
    if (!("playbackRate" in voice.sourceNode)) return;
    const playbackRate = voice.sourceNode.playbackRate;
    playbackRate.cancelScheduledValues(now);
    playbackRate.setValueAtTime(playbackRate.value, now);
    playbackRate.linearRampToValueAtTime(rate, now + clamp(glideSeconds, 0.02, 0.5));
  }

  setPitchBend(semitones: number): void {
    this.pitchBendSemitones = clamp(semitones, -12, 12);
    this.applyLivePitchToVoices();
  }

  setModulation(slotIndex: 0 | 1, target: ModulationTarget, amount: number): void {
    this.modSlots[slotIndex] = { target, amount: clamp(amount, 0, 1) };
    this.applyStaticModulation();
    this.syncLfoLoop();
  }

  resetPerformanceControls(): void {
    this.pitchBendSemitones = 0;
    this.modSlots = [
      { target: "tremolo", amount: 0 },
      { target: "mouth-wah", amount: 0 },
    ];
    this.applyLivePitchToVoices();
    this.applyStaticModulation();
    this.syncLfoLoop();
  }

  private getModAmount(target: ModulationTarget): number {
    const total = this.modSlots.reduce(
      (sum, slot) => sum + (slot.target === target ? slot.amount : 0),
      0,
    );
    return clamp(total, 0, 1);
  }

  private applyLivePitchToVoices(vibratoSemitones = 0): void {
    const now = this.context?.currentTime ?? 0;
    const totalSemitones = this.pitchBendSemitones + vibratoSemitones;
    for (const voice of this.voices.values()) {
      if (!voice.isNote || voice.releaseScheduled || voice.baseMidi === undefined) continue;
      const targetMidi = clamp(voice.baseMidi + totalSemitones, 12, 108);
      if (voice.presetVoice) {
        voice.presetVoice.setPitch(targetMidi, 0.018);
      } else if ("playbackRate" in voice.sourceNode && voice.sourceFrequency) {
        const targetFrequency = (voice.referenceFrequency ?? 220)
          * 2 ** ((targetMidi - 57) / 12 + (voice.pitchFineCents ?? 0) / 1200);
        voice.sourceNode.playbackRate.setTargetAtTime(
          clamp(targetFrequency / voice.sourceFrequency, 0.25, 4),
          now,
          0.012,
        );
      }
    }
  }

  private applyStaticModulation(): void {
    const now = this.context?.currentTime ?? 0;
    const bus = this.bus;
    if (!bus) return;

    const mouth = this.getModAmount("mouth-wah");
    bus.mouthDry.gain.setTargetAtTime(1 - mouth * 0.85, now, 0.015);
    bus.mouthWet.gain.setTargetAtTime(mouth * 1.45, now, 0.015);
    bus.mouthF1.frequency.setTargetAtTime(280 + mouth * 540, now, 0.015);
    bus.mouthF2.frequency.setTargetAtTime(720 + mouth * 730, now, 0.015);

    const cutoffMod = this.getModAmount("filter-cutoff");
    const reverbMod = this.getModAmount("reverb-send");
    const maxCutoff = (this.context?.sampleRate ?? 44100) * 0.45;
    for (const voice of this.voices.values()) {
      const targetCutoff = voice.baseFilterCutoffHz === undefined
        ? undefined
        : clamp(voice.baseFilterCutoffHz * 2 ** (cutoffMod * 2.5), 80, maxCutoff);
      if (targetCutoff !== undefined) {
        if (voice.filterNode) {
          voice.filterNode.frequency.setTargetAtTime(targetCutoff, now, 0.015);
        }
        voice.presetVoice?.setFilterCutoff?.(targetCutoff);
      }
      if (voice.reverbSendNode && voice.baseReverbSend !== undefined) {
        voice.reverbSendNode.gain.setTargetAtTime(
          clamp(voice.baseReverbSend + reverbMod * 0.45, 0, 0.65),
          now,
          0.015,
        );
      }
    }
  }

  private syncLfoLoop(): void {
    const needsLfo = this.getModAmount("tremolo") > 0.001 || this.getModAmount("vibrato") > 0.001;
    const audioIsRunning = this.context?.state === "running" && Boolean(this.bus);
    if (needsLfo && audioIsRunning && !this.lfoTimer) {
      this.lfoTimer = setInterval(() => {
        const now = this.context?.currentTime ?? 0;
        this.lfoPhase = (this.lfoPhase + 0.016 * 5.5 * Math.PI * 2) % (Math.PI * 2);
        const wave = Math.sin(this.lfoPhase);
        const tremolo = this.getModAmount("tremolo");
        if (this.bus) {
          const gain = 1 - tremolo * 0.55 * (0.5 - 0.5 * wave);
          this.bus.tremoloGain.gain.setTargetAtTime(gain, now, 0.012);
        }
        const vibrato = this.getModAmount("vibrato");
        if (vibrato > 0.001) this.applyLivePitchToVoices(wave * vibrato * 0.65);
      }, 16);
    } else if ((!needsLfo || !audioIsRunning) && this.lfoTimer) {
      clearInterval(this.lfoTimer);
      this.lfoTimer = null;
      const now = this.context?.currentTime ?? 0;
      this.bus?.tremoloGain.gain.setTargetAtTime(1, now, 0.015);
      this.applyLivePitchToVoices(0);
    }
  }

  noteOff(voiceId: number | null | undefined): void {
    if (voiceId === null || voiceId === undefined) return;
    const voice = this.voices.get(voiceId);
    if (!voice?.isNote) return;
    voice.noteReleased = true;
    if (this.pedals.sustain || this.sostenutoVoiceIds.has(voiceId)) return;
    this.releaseVoice(voice);
  }

  async importSample(file: File): Promise<AudioSampleAsset> {
    if (!this.context) await this.unlockAudio();
    if (!this.context) throw new Error("Audio could not be initialized.");
    const audioBuffer = await this.context.decodeAudioData(await file.arrayBuffer());
    const id = `sample-${Date.now()}-${Math.random().toString(36).slice(2, 8)}`;
    const sample: AudioSampleAsset = {
      id,
      name: file.name.replace(/\.[^.]+$/, "").slice(0, 48),
      fileName: file.name,
      audioBuffer,
      ext: this.defaultExtensions(),
    };
    this.samples.set(id, sample);
    return sample;
  }

  getSamples(): Array<Omit<AudioSampleAsset, "audioBuffer">> {
    return Array.from(this.samples.values()).map(({ audioBuffer: _audioBuffer, ...sample }) => sample);
  }

  getSampleBuffer(sampleId: string): AudioBuffer | null {
    return this.samples.get(sampleId)?.audioBuffer ?? null;
  }

  playSample(sampleId: string, options: { playbackRate?: number; gain?: number; pan?: number; loop?: boolean } = {}): number | null {
    const sample = this.samples.get(sampleId);
    if (!sample || !this.context || !this.bus || this.muted) return null;
    const id = this.startBufferVoice(sample.audioBuffer, sample.ext, {
      velocity: options.gain,
      pan: options.pan,
      priority: "normal",
      pitchScale: options.playbackRate,
      loop: options.loop,
    });
    return id;
  }

  getSong(id: string): SuiteSong | null {
    const song = this.songs.get(id);
    return song ? cloneSong(song) : null;
  }

  registerSong(song: SuiteSong): boolean {
    this.songs.set(song.id, cloneSong(song));
    return saveSongs(Array.from(this.songs.values()));
  }

  playSong(songId: string, patchOverrides: SuitePatch[] = []): number | null {
    const context = this.context;
    const bus = this.bus;
    const song = this.songs.get(songId);
    if (!context || !bus || !song || this.muted || context.state !== "running") return null;
    this.stopSong();

    const activeTracks = song.tracks.filter((track) => !track.muted);
    const hasSolo = activeTracks.some((track) => track.solo);
    const tracks = activeTracks.filter((track) => !hasSolo || track.solo);
    const patchLookup = new Map(this.patches);
    for (const patch of patchOverrides) patchLookup.set(patch.id, patch);
    const instruments = tracks.map((track) => {
      const patch = patchLookup.get(track.patchId);
      if (!patch) return [];
      const params = [...patch.params] as ZzfxParams;
      params[2] = (params[2] ?? 220) * 2 ** (patch.ext.pitchFineCents / 1200);
      return params.map((value) => value ?? 0);
    });
    const pattern = tracks.map((track, index) => {
      const notes = new Array<number>(song.patternLength).fill(0);
      for (const note of track.notes) {
        if (note.step >= 0 && note.step < song.patternLength) {
          notes[note.step] = note.midiNote - 45 + (1 - note.velocity) * 0.99;
        }
      }
      return [index, track.pan, ...notes];
    });
    const semitoneOffsets = tracks.map((track) => {
      const offsets = new Array<number>(song.patternLength).fill(0);
      for (const note of track.notes) {
        if (note.step >= 0 && note.step < song.patternLength) offsets[note.step] = note.semitoneOffset;
      }
      return offsets;
    });
    const rendered = renderZzfxmSong([instruments, [pattern], [0], song.bpm, semitoneOffsets], context.sampleRate);
    const buffer = this.makeBuffer(rendered);
    const songPatch = tracks[0] ? patchLookup.get(tracks[0].patchId) : undefined;
    const id = this.startBufferVoice(buffer, songPatch?.ext ?? this.defaultExtensions(), {
      velocity: 0.6,
      priority: "music",
    });
    if (id === null) return null;
    const songSource = this.voices.get(id)?.sourceNode;
    this.currentSong = songSource && "playbackRate" in songSource ? songSource : null;
    this.currentSongVoiceId = id;
    return id;
  }

  stopSong(): void {
    if (!this.currentSong) return;
    try {
      this.currentSong.stop();
    } catch {
      // Already stopped.
    }
    if (this.currentSongVoiceId !== null) this.voices.delete(this.currentSongVoiceId);
    this.currentSong = null;
    this.currentSongVoiceId = null;
  }

  stopAll(): void {
    this.stopSong();
    for (const voice of this.voices.values()) {
      try {
        const now = this.context?.currentTime ?? 0;
        voice.gainNode.gain.setTargetAtTime(0, now, 0.008);
        if (voice.presetVoice) voice.presetVoice.stopAt(now + 0.04);
        else voice.sourceNode.stop(now + 0.04);
      } catch {
        // A source may already have ended.
      }
    }
    this.voices.clear();
  }

  setMasterVolume(volume: number): void {
    this.masterVolume = clamp(volume, 0, 1);
    if (this.bus) this.bus.master.gain.setTargetAtTime(this.muted ? 0 : this.masterVolume, this.context?.currentTime ?? 0, 0.015);
  }

  setSustainLoopTuning(loopSeconds: number, crossfadeSeconds: number): void {
    this.heldNoteLoopSeconds = Number.isFinite(loopSeconds)
      ? clamp(loopSeconds, MIN_HELD_NOTE_LOOP_SECONDS, MAX_HELD_NOTE_LOOP_SECONDS) : HELD_NOTE_LOOP_SECONDS;
    this.heldNoteCrossfadeSeconds = Number.isFinite(crossfadeSeconds)
      ? clamp(crossfadeSeconds, 0, MAX_HELD_NOTE_LOOP_CROSSFADE_SECONDS) : HELD_NOTE_LOOP_CROSSFADE_SECONDS;
  }

  getSustainLoopTuning(): { loopSeconds: number; crossfadeSeconds: number } {
    return { loopSeconds: this.heldNoteLoopSeconds, crossfadeSeconds: this.heldNoteCrossfadeSeconds };
  }

  setMuted(muted: boolean): void {
    this.muted = muted;
    if (muted) this.stopAll();
    if (!this.bus) return;
    const now = this.context?.currentTime ?? 0;
    this.bus.master.gain.cancelScheduledValues(now);
    this.bus.master.gain.setTargetAtTime(muted ? 0 : this.masterVolume, now, muted ? 0.003 : 0.015);
    // Reverb bypasses the dry master gain; mute its tail as well.
    this.bus.reverbWet.gain.cancelScheduledValues(now);
    if (muted) {
      this.reverbSilentUntil = now + 0.8;
      this.bus.reverbWet.gain.setTargetAtTime(0, now, 0.003);
    } else {
      this.bus.reverbWet.gain.setValueAtTime(0, now);
      this.bus.reverbWet.gain.setTargetAtTime(0.12, Math.max(now, this.reverbSilentUntil), 0.015);
    }
  }

  panicStop(): void {
    this.pitchBendSemitones = 0;
    const bus = this.bus;
    const context = this.context;
    if (bus && context) {
      const now = context.currentTime;
      bus.master.gain.cancelScheduledValues(now);
      bus.master.gain.setValueAtTime(0, now);
      bus.reverbWet.gain.cancelScheduledValues(now);
      bus.reverbWet.gain.setValueAtTime(0, now);
    }
    this.stopAll();
    if (!bus || !context) return;
    setTimeout(() => {
      if (this.bus !== bus || this.context !== context || this.muted) return;
      const now = context.currentTime;
      bus.master.gain.cancelScheduledValues(now);
      bus.master.gain.setTargetAtTime(this.masterVolume, now, 0.015);
      bus.reverbWet.gain.cancelScheduledValues(now);
      bus.reverbWet.gain.setTargetAtTime(0.12, now, 0.015);
    }, 120);
  }

  stopVoice(voiceId: number | null | undefined): void {
    if (voiceId === null || voiceId === undefined) return;
    const voice = this.voices.get(voiceId);
    if (voice) this.releaseVoice(voice);
  }

  setPedals(pedals: Partial<PedalState>): void {
    const wasSostenuto = this.pedals.sostenuto;
    const wasSustain = this.pedals.sustain;
    const wasSoft = this.pedals.soft;
    this.pedals = { ...this.pedals, ...pedals };
    if (wasSoft !== this.pedals.soft) {
      const now = this.context?.currentTime ?? 0;
      for (const voice of this.voices.values()) {
        if (!voice.isNote || voice.releaseScheduled || voice.noteVelocity === undefined) continue;
        const target = voice.noteVelocity * (this.pedals.soft ? 0.35 : 1);
        voice.gainNode.gain.setTargetAtTime(target, now, 0.012);
        if (voice.envelope) {
          voice.envelope.peakGain = target;
          voice.envelope.sustainGain = target;
        }
      }
    }
    if (!wasSostenuto && this.pedals.sostenuto) {
      this.sostenutoVoiceIds = new Set(
        Array.from(this.voices.values()).filter((voice) => voice.isNote && !voice.noteReleased).map((voice) => voice.id),
      );
    } else if (wasSostenuto && !this.pedals.sostenuto) {
      for (const id of this.sostenutoVoiceIds) {
        const voice = this.voices.get(id);
        if (voice?.noteReleased && !this.pedals.sustain) this.releaseVoice(voice, this.pedals.damperTailSeconds);
      }
      this.sostenutoVoiceIds.clear();
    }
    if (wasSustain && !this.pedals.sustain) {
      for (const voice of this.voices.values()) {
        if (voice.isNote && voice.noteReleased && !this.sostenutoVoiceIds.has(voice.id)) {
          this.releaseVoice(voice, this.pedals.damperTailSeconds);
        }
      }
    }
  }

  getAnalyser(): AnalyserNode | null {
    return this.bus?.analyser ?? null;
  }

  isMuted(): boolean {
    return this.muted;
  }

  isAudioReady(): boolean {
    return Boolean(this.bus && this.context?.state === "running");
  }

  getSampleRate(): number {
    return this.context?.sampleRate ?? 44100;
  }

  playTestTone(): number | null {
    if (!this.context || !this.bus || this.muted || this.context.state !== "running") return null;
    const rate = this.context.sampleRate;
    const pcm = new Float32Array(Math.floor(rate * 0.6));
    for (let i = 0; i < pcm.length; i += 1) {
      const fade = Math.min(1, i / (rate * 0.01), (pcm.length - 1 - i) / (rate * 0.03));
      pcm[i] = Math.sin(2 * Math.PI * 440 * i / rate) * 0.18 * fade;
    }
    const ext = this.defaultExtensions();
    ext.filter.enabled = false;
    ext.space.reverbMix = 0;
    return this.startBufferVoice(this.makeBuffer([pcm]), ext, { priority: "normal" });
  }

  getActiveVoiceCount(): number {
    return this.voices.size;
  }

  private defaultExtensions(): PatchExtensions {
    return cloneExtensions(DEFAULT_PATCHES[0].ext);
  }

  private getPatchBuffer(patch: SuitePatch): AudioBuffer {
    if (!this.context) throw new Error("Unlock audio before preparing a patch.");
    const cacheKey = JSON.stringify([patch.id, patch.params, patch.ext.bitCrush, patch.ext.pitchFineCents, patch.ext.harmonics]);
    const cached = this.bufferCache.get(cacheKey);
    if (cached) return cached;
    const samples = preparedSamples(patch.params, patch.ext, this.context.sampleRate);
    const buffer = this.makeBuffer([samples]);
    this.bufferCache.set(cacheKey, buffer);
    return buffer;
  }

  private makeBuffer(channels: Float32Array[]): AudioBuffer {
    if (!this.context) throw new Error("Unlock audio before creating an audio buffer.");
    const length = Math.max(1, ...channels.map((channel) => channel.length));
    const buffer = this.context.createBuffer(channels.length, length, this.context.sampleRate);
    channels.forEach((channel, index) => buffer.getChannelData(index).set(channel.subarray(0, length)));
    return buffer;
  }

  private startHeldNoteVoice(
    patch: SuitePatch,
    params: ZzfxParams,
    velocity: number,
    pan = patch.ext.space.pan,
    midi = 57,
    referenceFrequency = 220,
    pitchFineCents = 0,
  ): number | null {
    const context = this.context;
    const bus = this.bus;
    if (!context || !bus || !this.makeVoiceRoom("music")) return null;

    // Keep the ZzFX timbre, including noise, modulation, curves and pitch effects.
    // Play its attack/decay once, then loop a short sustain segment until note-off.
    const attackSeconds = clamp(params[3] ?? 0, 0, 3);
    const decaySeconds = clamp(params[18] ?? 0, 0, 1);
    const harmonicSettings = patch.ext.harmonics;
    const harmonicActive = harmonicSettings?.enabled === true && harmonicSettings.mode !== "off";
    const releaseSeconds = harmonicActive
      ? 0.12 + clamp(harmonicSettings.ring, 0, 1) * 0.98
      : clamp(params[5] ?? 0.1, 0, 3);
    const heldParams = [...params] as ZzfxParams;
    heldParams[4] = 1;
    heldParams[5] = 0;
    // Pitch fine tuning is already included in params for keyboard notes.
    const ext = cloneExtensions(patch.ext);
    ext.pitchFineCents = 0;
    const cacheKey = JSON.stringify([
      heldParams,
      ext,
      context.sampleRate,
      this.heldNoteLoopSeconds,
      this.heldNoteCrossfadeSeconds,
    ]);
    const cached = this.heldNoteBufferCache.get(cacheKey);
    let buffer = cached?.buffer;
    const samples = buffer ? buffer.getChannelData(0) : preparedSamples(heldParams, ext, context.sampleRate, 1);
    const loop = cached?.loop ?? prepareSustainLoop(
      samples,
      context.sampleRate,
      attackSeconds + decaySeconds + 0.05,
      this.heldNoteLoopSeconds,
      this.heldNoteCrossfadeSeconds,
      !buffer,
    );
    if (!buffer) {
      buffer = this.makeBuffer([samples]);
      if (samples.length <= context.sampleRate * 4) {
        this.heldNoteBufferCache.set(cacheKey, { buffer, loop });
        while (this.heldNoteBufferCache.size > 32) {
          const oldestKey = this.heldNoteBufferCache.keys().next().value;
          if (oldestKey === undefined) break;
          this.heldNoteBufferCache.delete(oldestKey);
        }
      }
    }
    const source = context.createBufferSource();
    source.buffer = buffer;
    source.loop = true;
    source.loopStart = loop.loopStartSample / context.sampleRate;
    source.loopEnd = loop.loopEndSample / context.sampleRate;
    if (this.pitchBendSemitones !== 0) {
      source.playbackRate.value = clamp(2 ** (this.pitchBendSemitones / 12), 0.25, 4);
    }

    const filter = patch.ext.filter.enabled
      ? createVoiceFilter(
          context,
          patch.ext.filter.mode,
          clamp(patch.ext.filter.cutoffHz * 2 ** (this.getModAmount("filter-cutoff") * 2.5), 80, context.sampleRate * 0.45),
          patch.ext.filter.resonanceQ,
        )
      : harmonicActive
        ? createHarmonicResonator(context, params[2] ?? 220, harmonicSettings.mode, harmonicSettings.ring)
        : null;
    const panner = context.createStereoPanner();
    panner.pan.value = clamp(pan, -1, 1);
    const gain = context.createGain();
    const now = context.currentTime;
    // Attack/decay and sustain level are baked into the sample; this gain only
    // applies the note-off release envelope, without resetting the attack.
    const rawVelocity = clamp(velocity, 0, 1);
    const initialGain = rawVelocity * (this.pedals.soft ? 0.35 : 1);
    gain.gain.setValueAtTime(initialGain, now);
    const reverbSend = context.createGain();
    const baseReverbSend = clamp(patch.ext.space.reverbMix * 0.5, 0, 0.5);
    reverbSend.gain.value = clamp(baseReverbSend + this.getModAmount("reverb-send") * 0.45, 0, 0.65);

    const sourceOutput: AudioNode = filter ?? source;
    if (filter) {
      source.connect(filter);
    }
    sourceOutput.connect(panner);
    panner.connect(gain).connect(bus.master);
    gain.connect(reverbSend).connect(bus.reverbInput);

    const id = this.nextVoiceId++;
    const record: ActiveVoiceRecord = {
      id,
      startedAt: nowMilliseconds(),
      priority: "music",
      sourceNode: source,
      gainNode: gain,
      isNote: true,
      noteVelocity: rawVelocity,
      baseMidi: midi,
      filterNode: filter,
      baseFilterCutoffHz: patch.ext.filter.enabled ? patch.ext.filter.cutoffHz : undefined,
      reverbSendNode: reverbSend,
      baseReverbSend,
      sourceFrequency: referenceFrequency * 2 ** ((midi - 57) / 12 + pitchFineCents / 1200),
      referenceFrequency,
      pitchFineCents,
      envelope: {
        startedAtAudioTime: now,
        peakGain: initialGain,
        sustainGain: initialGain,
        attackSeconds: 0,
        decaySeconds: 0,
        releaseSeconds,
      },
    };
    this.voices.set(id, record);
    source.onended = () => {
      this.voices.delete(id);
      this.sostenutoVoiceIds.delete(id);
      this.notifyVoiceEnded(id);
      source.disconnect();
      filter?.disconnect();
      panner.disconnect();
      gain.disconnect();
      reverbSend.disconnect();
    };
    source.start(now);
    return id;
  }

  private startInstrumentPresetVoice(
    patch: SuitePatch,
    preset: NonNullable<ReturnType<typeof getInstrumentPreset>>,
    midi: number,
    velocity: number,
    pan = patch.ext.space.pan,
  ): number | null {
    const context = this.context;
    const bus = this.bus;
    if (!context || !bus || !this.makeVoiceRoom("music")) return null;

    const panner = context.createStereoPanner();
    panner.pan.value = clamp(pan, -1, 1);
    const reverbSend = context.createGain();
    const baseReverbSend = clamp(patch.ext.space.reverbMix * 0.5, 0, 0.5);
    reverbSend.gain.value = clamp(baseReverbSend + this.getModAmount("reverb-send") * 0.45, 0, 0.65);
    panner.connect(bus.master);
    panner.connect(reverbSend).connect(bus.reverbInput);
    const levelScale = clamp(patch.params[0] ?? 1, 0, 1) * (this.pedals.soft ? 0.35 : 1);
    const waveformByShape: InstrumentWave[] = ["sine", "triangle", "sawtooth", "square", "sine", "pulse"];
    const shape = clamp(Math.round(patch.params[6] ?? 0), 0, waveformByShape.length - 1);
    const voice = createPresetVoice(context, preset, {
      midiNote: clamp(midi + this.pitchBendSemitones, 12, 108),
      velocity: velocity * levelScale,
      level: 1,
      attackSeconds: patch.params[3] ?? preset.envelope.attackSeconds,
      releaseSeconds: patch.params[5] ?? preset.envelope.releaseSeconds,
      filterMode: patch.ext.filter.mode,
      cutoffHz: clamp(
        (patch.ext.filter.enabled ? patch.ext.filter.cutoffHz : preset.filter.cutoffHz)
          * 2 ** (this.getModAmount("filter-cutoff") * 2.5),
        80,
        context.sampleRate * 0.45,
      ),
      resonanceQ: patch.ext.filter.enabled ? patch.ext.filter.resonanceQ : preset.filter.q,
      waveform: waveformByShape[shape],
      pulseWidth: patch.params[7] === undefined ? preset.pulseWidth : clamp(patch.params[7], 0.05, 0.95),
      sustainLevel: patch.params[17] ?? preset.envelope.sustain,
      decaySeconds: patch.params[18] ?? preset.envelope.decaySeconds,
      destination: panner,
    });
    if (!voice) {
      panner.disconnect();
      reverbSend.disconnect();
      return null;
    }

    const now = context.currentTime;
    const id = this.nextVoiceId++;
    const record: ActiveVoiceRecord = {
      id,
      startedAt: nowMilliseconds(),
      priority: "music",
      sourceNode: voice.source,
      gainNode: voice.gain,
      presetVoice: voice,
      levelScale,
      isNote: true,
      noteVelocity: velocity,
      baseMidi: midi,
      baseFilterCutoffHz: patch.ext.filter.enabled ? patch.ext.filter.cutoffHz : preset.filter.cutoffHz,
      reverbSendNode: reverbSend,
      baseReverbSend,
      sourceFrequency: 440 * 2 ** ((midi - 69) / 12),
      referenceFrequency: preset.defaultFrequency,
      pitchFineCents: patch.ext.pitchFineCents,
      envelope: {
        startedAtAudioTime: now,
        peakGain: velocity * levelScale,
        sustainGain: velocity * levelScale * preset.envelope.sustain,
        attackSeconds: patch.params[3] ?? preset.envelope.attackSeconds,
        decaySeconds: preset.envelope.decaySeconds,
        releaseSeconds: patch.params[5] ?? preset.envelope.releaseSeconds,
      },
    };
    this.voices.set(id, record);
    voice.source.addEventListener("ended", () => {
      this.voices.delete(id);
      this.sostenutoVoiceIds.delete(id);
      this.notifyVoiceEnded(id);
      voice.disconnect();
      panner.disconnect();
      reverbSend.disconnect();
    }, { once: true });
    return id;
  }

  private allowPlay(options: PlayOptions): boolean {
    const now = performance.now();
    if (options.cooldownKey) {
      const last = this.lastCooldownAt.get(options.cooldownKey) ?? -Infinity;
      if (now - last < (options.cooldownMs ?? 0)) return false;
      this.lastCooldownAt.set(options.cooldownKey, now);
    }

    if (options.priority === "collision") {
      if (now - this.collisionWindowStartedAt > 250) {
        this.collisionWindowStartedAt = now;
        this.collisionWindowCount = 0;
      }
      if (this.collisionWindowCount >= 8) return false;
      this.collisionWindowCount += 1;
    }
    return true;
  }

  private startBufferVoice(
    buffer: AudioBuffer,
    ext: PatchExtensions,
    options: PlayOptions & { isNote?: boolean },
  ): number | null {
    const context = this.context;
    const bus = this.bus;
    if (!context || !bus) return null;
    const priority = options.priority ?? "normal";
    if (!this.makeVoiceRoom(priority)) return null;

    const source = context.createBufferSource();
    source.buffer = buffer;
    source.loop = options.loop ?? false;

    const filter = ext.filter.enabled
      ? createVoiceFilter(context, ext.filter.mode, ext.filter.cutoffHz, ext.filter.resonanceQ)
      : null;
    const panner = context.createStereoPanner();
    panner.pan.value = clamp(options.pan ?? ext.space.pan, -1, 1);
    const gain = context.createGain();
    gain.gain.value = clamp(options.velocity ?? 1, 0, 1);
    const reverbSend = context.createGain();
    reverbSend.gain.value = clamp(ext.space.reverbMix * 0.5, 0, 0.5);

    const widthNodes: AudioNode[] = [];
    let sourceOutput: AudioNode = source;
    if (filter) {
      source.connect(filter);
      sourceOutput = filter;
    }
    if (buffer.numberOfChannels > 1 && ext.space.stereoWidth !== 1) {
      const width = clamp(ext.space.stereoWidth, 0, 1);
      const splitter = context.createChannelSplitter(2);
      const merger = context.createChannelMerger(2);
      const leftDirect = context.createGain();
      const rightDirect = context.createGain();
      const leftCross = context.createGain();
      const rightCross = context.createGain();
      leftDirect.gain.value = (1 + width) / 2;
      rightDirect.gain.value = (1 + width) / 2;
      leftCross.gain.value = (1 - width) / 2;
      rightCross.gain.value = (1 - width) / 2;
      sourceOutput.connect(splitter);
      splitter.connect(leftDirect, 0);
      splitter.connect(rightCross, 0);
      splitter.connect(leftCross, 1);
      splitter.connect(rightDirect, 1);
      leftDirect.connect(merger, 0, 0);
      leftCross.connect(merger, 0, 0);
      rightDirect.connect(merger, 0, 1);
      rightCross.connect(merger, 0, 1);
      sourceOutput = merger;
      widthNodes.push(splitter, merger, leftDirect, rightDirect, leftCross, rightCross);
    }
    sourceOutput.connect(panner);
    panner.connect(gain).connect(bus.master);
    gain.connect(reverbSend).connect(bus.reverbInput);
    if (options.pitchScale !== undefined) source.playbackRate.value = clamp(options.pitchScale, 0.25, 4);

    const id = this.nextVoiceId++;
    const record: ActiveVoiceRecord = {
      id,
      startedAt: nowMilliseconds(),
      priority,
      sourceNode: source,
      gainNode: gain,
      isNote: options.isNote,
    };
    this.voices.set(id, record);
    source.onended = () => {
      this.voices.delete(id);
      this.notifyVoiceEnded(id);
      if (this.currentSongVoiceId === id) {
        this.currentSongVoiceId = null;
        this.currentSong = null;
      }
      source.disconnect();
      filter?.disconnect();
      widthNodes.forEach((node) => node.disconnect());
      panner.disconnect();
      gain.disconnect();
      reverbSend.disconnect();
    };
    source.start();
    return id;
  }

  private makeVoiceRoom(incoming: AudioPriority): boolean {
    if (this.voices.size < MAX_VOICES) return true;
    const incomingRank = PRIORITY_RANK[incoming];
    const candidates = Array.from(this.voices.values())
      .filter((voice) => PRIORITY_RANK[voice.priority] <= incomingRank)
      .sort((a, b) => PRIORITY_RANK[a.priority] - PRIORITY_RANK[b.priority] || a.startedAt - b.startedAt);
    const oldest = candidates[0];
    if (!oldest) return false;
    this.voices.delete(oldest.id);
    this.sostenutoVoiceIds.delete(oldest.id);
    try {
      const now = this.context?.currentTime ?? 0;
      oldest.gainNode.gain.cancelScheduledValues(now);
      oldest.gainNode.gain.setTargetAtTime(0, now, 0.006);
      if (oldest.presetVoice) oldest.presetVoice.stopAt(now + 0.035);
      else oldest.sourceNode.stop(now + 0.035);
    } catch {
      this.voices.delete(oldest.id);
    }
    return true;
  }

  private releaseVoice(voice: ActiveVoiceRecord, releaseOverrideSeconds?: number): void {
    if (voice.releaseScheduled) return;
    voice.releaseScheduled = true;
    try {
      const context = this.context;
      const now = context?.currentTime ?? 0;
      const gain = voice.gainNode.gain;
      gain.cancelScheduledValues(now);
      if (voice.envelope) {
        const envelope = voice.envelope;
        const elapsed = Math.max(0, now - envelope.startedAtAudioTime);
        const current = elapsed < envelope.attackSeconds
          ? envelope.peakGain * (envelope.attackSeconds ? elapsed / envelope.attackSeconds : 1)
          : elapsed < envelope.attackSeconds + envelope.decaySeconds
            ? envelope.peakGain - (envelope.peakGain - envelope.sustainGain)
              * (envelope.decaySeconds ? (elapsed - envelope.attackSeconds) / envelope.decaySeconds : 1)
            : envelope.sustainGain;
        const releaseSeconds = releaseOverrideSeconds ?? envelope.releaseSeconds;
        const releaseEnd = now + Math.max(0.015, releaseSeconds);
        gain.setValueAtTime(Math.max(0, current), now);
        gain.linearRampToValueAtTime(0, releaseEnd);
        if (voice.presetVoice) voice.presetVoice.stopAt(releaseEnd + 0.025);
        else voice.sourceNode.stop(releaseEnd + 0.025);
      } else {
        gain.setTargetAtTime(0, now, 0.012);
        if (voice.presetVoice) voice.presetVoice.stopAt(now + 0.06);
        else voice.sourceNode.stop(now + 0.06);
      }
    } catch {
      this.voices.delete(voice.id);
    }
  }
}

function nowMilliseconds(): number {
  return typeof performance === "undefined" ? Date.now() : performance.now();
}

export const suiteAudio = new SuiteAudioEngine();

