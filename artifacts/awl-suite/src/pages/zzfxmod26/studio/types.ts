import type { HarmonicSettings, ModulationSlotState } from "@/audio/types";

export type ZzfxClassicParams = {
  volume: number;
  randomness: number;
  frequency: number;
  attack: number;
  sustain: number;
  release: number;
  shape: number;
  shapeCurve: number;
  slide: number;
  deltaSlide: number;
  pitchJump: number;
  pitchJumpTime: number;
  repeat: number;
  noise: number;
  modulation: number;
  bitCrush: number;
  delay: number;
  sustainVolume: number;
  decay: number;
  tremolo: number;
};

export type SuiteExtension = {
  harmonics: HarmonicSettings;
  filterType: "off" | "lowpass" | "highpass" | "bandpass";
  filterCutoff: number;
  filterResonance: number;
  stereoWidth: number;
  reverb: number;
  bitDepth: number;
  pitchFine: number;
};

export type SoundPatch = {
  id: string;
  name: string;
  category?: string;
  isBuiltin?: boolean;
  params: ZzfxClassicParams;
  ext: SuiteExtension;
};

export type SequenceStep = {
  note: string | null;
  velocity: number;
  gate: number;
};

export type StudioStatus = {
  tone?: "info" | "success" | "warning" | "error";
  message: string;
};

export type StudioViewProps = {
  patches: SoundPatch[];
  workingPatch?: SoundPatch;
  hasUnsavedChanges?: boolean;
  selectedPatchId?: string;
  patchLoading?: boolean;
  patchError?: string;
  status?: StudioStatus;
  isPlaying?: boolean;
  sequencePlaying?: boolean;
  isSaving?: boolean;
  canUndo?: boolean;
  canRedo?: boolean;
  audioStatus?: "idle" | "starting" | "ready";
  audioSampleRate?: number;
  muted?: boolean;
  onMuteToggle: () => void;
  onAudioTest: () => void;
  onResetPatch: () => void;
  onPanic: () => void;
  keyboardResetKey?: number;
  masterVolume?: number;
  presets?: { id: string; name: string; description?: string }[];
  selectedPresetId?: string;
  sequence?: SequenceStep[];
  tempo?: number;
  analyser?: AnalyserNode | null;
  soundingKeyboardNotes?: string[];
  sampleName?: string;
  rawCode?: string;
  pitchBend: number;
  mod1: ModulationSlotState;
  mod2: ModulationSlotState;
  onPatchSelect: (id: string) => void;
  onPatchChange: (patch: SoundPatch) => void;
  onPreviewPatch: (patch: SoundPatch) => void;
  onBeginPatchEdit: () => void;
  onEndPatchEdit: () => void;
  onPatchDelete: (id: string) => void;
  onAudition: (patch: SoundPatch, loop?: boolean) => void;
  onSharePatch: (patch: SoundPatch) => void;
  onSave: (patch: SoundPatch) => void;
  onNewPatch?: () => void;
  onSamplePlay: () => void;
  onStop: () => void;
  onUndo: () => void;
  onRedo: () => void;
  onNoteVolumeChange: (note: string, velocity: number, pointerId?: number) => void;
  onNoteGlide: (fromNote: string, toNote: string, pointerId?: number) => void;
  onMasterVolumeChange: (volume: number) => void;
  onSampleImport: (file: File) => void;
  onLibraryImport: (file: File) => void;
  onLibraryExport: () => void;
  onSampleExport: () => void;
  onRawCodeImport: (source: string) => void;
  onRawCodeExport: () => void;
  onSuiteBundleExport?: () => void;
  onPresetSelect: (id: string) => void;
  onNoteOn: (note: string, velocity: number, pointerId?: number) => void;
  onNoteOff: (note: string, pointerId?: number) => void;
  onPedalChange: (pedal: "sustain" | "sostenuto" | "soft", pressed: boolean) => void;
  onDamperTailChange: (seconds: number) => void;
  onPedalLatchChange?: (enabled: boolean) => void;
  onSequenceChange: (sequence: SequenceStep[]) => void;
  onTempoChange: (tempo: number) => void;
  onSequencePlay?: () => void;
  onSequenceStop?: () => void;
  onPitchBendChange: (normalized: number) => void;
  onModChange: (slot: 0 | 1, next: ModulationSlotState) => void;
};
