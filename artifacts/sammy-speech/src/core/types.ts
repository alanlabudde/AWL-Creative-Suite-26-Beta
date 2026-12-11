import type { PitchRamp } from "./keyboardPitch";

export type PhonemeCategory =
  | "vowel"
  | "diphthong"
  | "nasal"
  | "liquid"
  | "fricative"
  | "stop"
  | "pause";

export interface FormantBand {
  frequencyHz: number;
  bandwidthHz: number;
  gain: number;
}

export interface PhonemeDefinition {
  id: string;
  category: PhonemeCategory;
  sustainable: boolean;
  defaultDurationMs: number;
  voiced: boolean;
  noiseMix: number;
  formants: FormantBand[];
}

export interface PhonemeToken {
  id: string;
  durationMs: number;
  sustainable: boolean;
  stress?: number;
  word?: string;
  wordIndex?: number;
  wordStart?: boolean;
}

export interface VoiceParameters {
  pitch: number;
  speed: number;
  mouth: number;
  throat: number;
  rasp: number;
  crush: number;
  seed: number;
}

export interface RenderedAudio {
  samples: Float32Array;
  sampleRate: number;
  wordTimings?: WordAudioTiming[];
  phoneTimings?: PhoneAudioTiming[];
}

export interface TextWordSpan {
  wordIndex: number;
  start: number;
  end: number;
  word: string;
}

export interface WordAudioTiming {
  wordIndex: number;
  startSample: number;
  endSample: number;
}

export interface PhoneAudioTiming {
  phoneIndex: number;
  id: string;
  wordIndex?: number;
  startSample: number;
  endSample: number;
  burstStartSample?: number;
}

export interface MappingResult {
  tokens: PhonemeToken[];
  phoneticText: string;
  warnings: string[];
  sourceCounts?: Partial<Record<PronunciationSource, number>>;
  wordSpans?: TextWordSpan[];
}

export type PronunciationSource =
  | "SAMMY word list"
  | "Compact CMU"
  | "Full CMU"
  | "Spelling rules";

export interface PronunciationOptions {
  useSammyWordList: boolean;
  useCompactCmu: boolean;
  useFullCmu: boolean;
  fullCmuDictionary?: Record<string, string>;
}

export interface SammyEngineBridge {
  mapText(text: string, options?: PronunciationOptions): MappingResult;
  parsePhonemes(text: string): MappingResult;
  render(tokens: PhonemeToken[], params?: Partial<VoiceParameters>, pitchRamp?: PitchRamp): RenderedAudio;
}

export const DEFAULT_VOICE_PARAMETERS: VoiceParameters = {
  pitch: 72,
  speed: 0.55,
  mouth: 1,
  throat: 1,
  rasp: 0.08,
  crush: 0,
  seed: 1984,
};
