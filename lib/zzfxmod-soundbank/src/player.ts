import { getInstrumentPreset } from "./presets";
import { createPresetVoice, type PresetVoice } from "./voice";

export interface InstrumentWordTiming {
  startSample: number;
  endSample: number;
  articulation?: { timeSeconds: number; level: number }[];
}

export class PresetInstrumentPlayer {
  private readonly master: GainNode;
  private readonly voices = new Map<number, PresetVoice>();
  private nextScheduledVoiceId = -1;
  private noteTailSeconds: number | undefined;
  private triggerAttackSeconds = 0;

  constructor(private readonly context: AudioContext, destination: AudioNode = context.destination, initialLevel = 0.82) {
    this.master = context.createGain();
    this.master.gain.value = Math.max(0, Math.min(1, initialLevel));
    this.master.connect(destination);
  }

  setMasterLevel(level: number): void {
    const now = this.context.currentTime;
    this.master.gain.cancelScheduledValues(now);
    this.master.gain.setTargetAtTime(Math.max(0, Math.min(1, level)), now, 0.012);
  }

  setNoteTail(milliseconds: number): void {
    this.noteTailSeconds = Math.max(0.004, Math.min(2, milliseconds / 1000));
  }

  setTriggerAttack(milliseconds: number): void {
    this.triggerAttackSeconds = Math.max(0, Math.min(0.25, milliseconds / 1000));
  }

  stopVoice(pointerId: number): void {
    const voice = this.voices.get(pointerId);
    if (!voice) return;
    this.voices.delete(pointerId);
    voice.release(0.004);
  }

  shape(pointerId: number, points: { timeSeconds: number; level: number }[], startAt: number): void {
    this.voices.get(pointerId)?.setArticulation(points, startAt);
  }

  play(pointerId: number, presetId: string, midiNote: number, velocity: number, startAt = this.context.currentTime): boolean {
    this.stopVoice(pointerId);
    const preset = getInstrumentPreset(presetId);
    if (!preset || this.context.state === "closed") return false;
    const voice = createPresetVoice(this.context, preset, {
      midiNote,
      velocity,
      destination: this.master,
      startAt,
      triggerAttackSeconds: this.triggerAttackSeconds,
      releaseSeconds: this.noteTailSeconds,
    });
    if (!voice) return false;
    this.voices.set(pointerId, voice);
    voice.source.addEventListener("ended", () => {
      if (this.voices.get(pointerId) === voice) this.voices.delete(pointerId);
      voice.disconnect();
    }, { once: true });
    return true;
  }

  scheduleWordRun(
    presetId: string,
    timings: InstrumentWordTiming[],
    sampleRate: number,
    startAt: number,
    fromSeconds = 0,
    midiNote = 60,
  ): void {
    const preset = getInstrumentPreset(presetId);
    if (!preset || sampleRate <= 0) return;
    const now = this.context.currentTime;
    for (const [index, timing] of timings.entries()) {
      const wordStart = timing.startSample / sampleRate;
      const wordEnd = timing.endSample / sampleRate;
      if (wordEnd <= fromSeconds || wordEnd <= wordStart) continue;
      const noteStartAt = Math.max(now, startAt + wordStart);
      const noteEndAt = startAt + wordEnd;
      const id = this.nextScheduledVoiceId--;
      const voice = createPresetVoice(this.context, preset, {
        midiNote,
        velocity: 0.62,
        destination: this.master,
        startAt: noteStartAt,
        triggerAttackSeconds: this.triggerAttackSeconds,
      });
      if (!voice) continue;
      this.voices.set(id, voice);
      if (timing.articulation) voice.setArticulation(timing.articulation, startAt + wordStart);
      voice.source.addEventListener("ended", () => {
        if (this.voices.get(id) === voice) this.voices.delete(id);
        voice.disconnect();
      }, { once: true });
      const nextStartAt = timings[index + 1] ? startAt + timings[index + 1].startSample / sampleRate : Infinity;
      const tail = this.noteTailSeconds;
      if (tail !== undefined) {
        // A next unit owns the sound from its onset; no old tail may overlap it.
        const releaseAt = Math.min(noteEndAt, nextStartAt - 0.004);
        voice.releaseAt(releaseAt, Math.min(tail, Math.max(0.004, nextStartAt - releaseAt)));
      } else voice.releaseAt(noteEndAt);
    }
  }

  setPressure(pointerId: number, velocity: number): void {
    this.voices.get(pointerId)?.setLevel(Math.max(0, Math.min(1, velocity)));
  }

  glide(pointerId: number, midiNote: number, seconds = 0.09): void {
    this.voices.get(pointerId)?.setPitch(midiNote, seconds);
  }

  release(pointerId: number): void {
    this.voices.get(pointerId)?.release(this.noteTailSeconds);
  }

  releaseAt(pointerId: number, time: number): void {
    this.voices.get(pointerId)?.releaseAt(time, this.noteTailSeconds);
  }

  releaseAll(): void {
    for (const voice of this.voices.values()) voice.release();
  }

  panic(): void {
    const now = this.context.currentTime;
    for (const voice of this.voices.values()) {
      voice.stopAt(now);
      voice.disconnect();
    }
    this.voices.clear();
  }

  dispose(): void {
    this.panic();
    this.master.disconnect();
  }
}
