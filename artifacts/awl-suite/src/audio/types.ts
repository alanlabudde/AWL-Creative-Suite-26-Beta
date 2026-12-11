export type ZzfxParams = [
  volume?: number,
  randomness?: number,
  frequency?: number,
  attack?: number,
  sustain?: number,
  release?: number,
  shape?: number,
  shapeCurve?: number,
  slide?: number,
  deltaSlide?: number,
  pitchJump?: number,
  pitchJumpTime?: number,
  repeatTime?: number,
  noise?: number,
  modulation?: number,
  bitCrush?: number,
  delay?: number,
  sustainVolume?: number,
  decay?: number,
  tremolo?: number,
];

export type HarmonicMode = "off" | "12th" | "7th" | "5th" | "pinch";
export type HarmonicVariant = "normal" | "bright" | "hollow";
export type ModulationTarget = "tremolo" | "vibrato" | "mouth-wah" | "filter-cutoff" | "reverb-send";

export interface ModulationSlotState {
  target: ModulationTarget;
  amount: number;
}

export interface HarmonicSettings {
  enabled: boolean;
  mode: HarmonicMode;
  variant: HarmonicVariant;
  mix: number;
  ring: number;
  pinchClick: boolean;
}

export interface PatchExtensions {
  harmonics?: HarmonicSettings;
  filter: {
    enabled: boolean;
    mode: "lowpass" | "highpass" | "bandpass";
    cutoffHz: number;
    resonanceQ: number;
  };
  bitCrush: {
    enabled: boolean;
    bitDepth: number;
    sampleHold: number;
  };
  space: {
    pan: number;
    stereoWidth: number;
    reverbMix: number;
    reverbDecay: number;
  };
  pitchFineCents: number;
  meta: {
    loopEnabled: boolean;
    loopIntervalSec: number;
    defaultNoteDurationSec: number;
    aiDescription: string;
    tags: string[];
  };
}

export interface SuitePatch {
  id: string;
  name: string;
  category: string;
  params: ZzfxParams;
  ext: PatchExtensions;
}

export interface NoteEvent {
  step: number;
  midiNote: number;
  semitoneOffset: number;
  velocity: number;
  durationSteps: number;
}

export interface SequenceTrack {
  id: string;
  patchId: string;
  pan: number;
  muted: boolean;
  solo: boolean;
  notes: NoteEvent[];
}

export interface SuiteSong {
  id: string;
  name: string;
  bpm: number;
  patternLength: number;
  tracks: SequenceTrack[];
}

export interface AudioSampleAsset {
  id: string;
  name: string;
  fileName: string;
  audioBuffer: AudioBuffer;
  ext: PatchExtensions;
}

export interface PedalState {
  soft: boolean;
  sostenuto: boolean;
  sustain: boolean;
  latchMode: boolean;
  damperTailSeconds: number;
}

export type AudioPriority = "music" | "normal" | "collision";

export interface PlayOptions {
  velocity?: number;
  pan?: number;
  pitchScale?: number;
  priority?: AudioPriority;
  cooldownKey?: string;
  cooldownMs?: number;
  loop?: boolean;
}

export interface ActiveVoiceRecord {
  id: number;
  startedAt: number;
  priority: AudioPriority;
  sourceNode: AudioBufferSourceNode | OscillatorNode;
  gainNode: GainNode;
  presetVoice?: {
    setPitch(midiNote: number, glideSeconds?: number): void;
    setLevel(level: number): void;
    setFilterCutoff?(cutoffHz: number): void;
    stopAt(time: number): void;
    disconnect(): void;
  };
  levelScale?: number;
  isNote?: boolean;
  noteReleased?: boolean;
  noteVelocity?: number;
  baseMidi?: number;
  filterNode?: BiquadFilterNode | null;
  baseFilterCutoffHz?: number;
  reverbSendNode?: GainNode;
  baseReverbSend?: number;
  sourceFrequency?: number;
  referenceFrequency?: number;
  pitchFineCents?: number;
  releaseScheduled?: boolean;
  envelope?: {
    startedAtAudioTime: number;
    peakGain: number;
    sustainGain: number;
    attackSeconds: number;
    decaySeconds: number;
    releaseSeconds: number;
  };
}

export interface SuiteExportBundle {
  schema: "zzfxmod26.patch.v1";
  name: string;
  core: {
    params: ZzfxParams;
  };
  ext: PatchExtensions;
}

