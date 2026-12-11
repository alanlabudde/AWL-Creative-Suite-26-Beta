export type InstrumentWave = OscillatorType | "pulse";
export type PresetFilter = "lowpass" | "bandpass" | "highpass";
export type OnsetKind = "breath" | "reed" | "brass" | "pluck";

export interface InstrumentPreset {
  id: string;
  name: string;
  category: "Woodwind" | "Brass" | "Strings" | "Resonant" | "Electronic";
  waveform: InstrumentWave;
  pulseWidth?: number;
  partials: Array<{ ratio: number; gain: number }>;
  filter: { type: PresetFilter; cutoffHz: number; q: number; velocityDepth: number };
  envelope: { attackSeconds: number; decaySeconds: number; sustain: number; releaseSeconds: number };
  onset?: { kind: OnsetKind; durationMs: number; gain: number; cutoffHz: number };
  vibrato?: { rateHz: number; depthCents: number; fadeInMs: number };
  defaultFrequency: number;
  params: number[];
}

const instrumentPresets: InstrumentPreset[] = [
  {
    id: "airy-flute", name: "Airy Flute", category: "Woodwind", waveform: "sine",
    partials: [{ ratio: 2, gain: 0.16 }], filter: { type: "lowpass", cutoffHz: 7600, q: 0.7, velocityDepth: 0.08 },
    envelope: { attackSeconds: 0.045, decaySeconds: 0.08, sustain: 0.82, releaseSeconds: 0.2 },
    onset: { kind: "breath", durationMs: 42, gain: 0.14, cutoffHz: 5200 },
    vibrato: { rateHz: 4.8, depthCents: 5, fadeInMs: 450 }, defaultFrequency: 261.63,
    params: [0.5, 0, 261.63, 0.045, 0.9, 0.24, 0, 1.15, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0.82, 0.08, 0],
  },
  {
    id: "hollow-clarinet", name: "Hollow Clarinet", category: "Woodwind", waveform: "square",
    partials: [], filter: { type: "lowpass", cutoffHz: 1550, q: 0.8, velocityDepth: 0.14 },
    envelope: { attackSeconds: 0.02, decaySeconds: 0.08, sustain: 0.84, releaseSeconds: 0.16 },
    onset: { kind: "reed", durationMs: 22, gain: 0.1, cutoffHz: 2400 }, defaultFrequency: 196,
    params: [0.4, 0, 196, 0.02, 0.9, 0.18, 5, 0.5, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0.84, 0.08, 0],
  },
  {
    id: "oboe", name: "Oboe", category: "Woodwind", waveform: "pulse", pulseWidth: 0.23,
    partials: [{ ratio: 2, gain: 0.12 }], filter: { type: "bandpass", cutoffHz: 1680, q: 1.15, velocityDepth: 0.2 },
    envelope: { attackSeconds: 0.018, decaySeconds: 0.06, sustain: 0.82, releaseSeconds: 0.17 },
    onset: { kind: "reed", durationMs: 19, gain: 0.14, cutoffHz: 3000 }, defaultFrequency: 220,
    params: [0.4, 0, 220, 0.018, 0.9, 0.18, 5, 0.23, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0.82, 0.06, 0],
  },
  {
    id: "trombone", name: "Trombone", category: "Brass", waveform: "sawtooth",
    partials: [{ ratio: 2, gain: 0.12 }], filter: { type: "lowpass", cutoffHz: 2600, q: 0.85, velocityDepth: 0.36 },
    envelope: { attackSeconds: 0.035, decaySeconds: 0.1, sustain: 0.85, releaseSeconds: 0.22 },
    onset: { kind: "brass", durationMs: 32, gain: 0.09, cutoffHz: 1800 },
    vibrato: { rateHz: 5.2, depthCents: 4, fadeInMs: 600 }, defaultFrequency: 146.83,
    params: [0.42, 0, 146.83, 0.035, 1, 0.24, 2, 1, 0, 0, 0, 0, 0, 0, 0.05, 0, 0, 0.85, 0.1, 0],
  },
  {
    id: "tuba", name: "Tuba", category: "Brass", waveform: "triangle",
    partials: [{ ratio: 2, gain: 0.18 }, { ratio: 3, gain: 0.08 }], filter: { type: "lowpass", cutoffHz: 560, q: 0.85, velocityDepth: 0.18 },
    envelope: { attackSeconds: 0.05, decaySeconds: 0.12, sustain: 0.86, releaseSeconds: 0.24 },
    onset: { kind: "brass", durationMs: 45, gain: 0.08, cutoffHz: 900 }, defaultFrequency: 82.41,
    params: [0.54, 0, 82.41, 0.05, 1, 0.26, 1, 1, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0.86, 0.12, 0],
  },
  {
    id: "standup-bass", name: "Standup Bass", category: "Strings", waveform: "triangle",
    partials: [{ ratio: 2, gain: 0.2 }, { ratio: 3, gain: 0.09 }], filter: { type: "lowpass", cutoffHz: 2100, q: 0.7, velocityDepth: 0.12 },
    envelope: { attackSeconds: 0.012, decaySeconds: 0.14, sustain: 0.72, releaseSeconds: 0.3 },
    onset: { kind: "pluck", durationMs: 34, gain: 0.35, cutoffHz: 2800 }, defaultFrequency: 110,
    params: [0.5, 0, 110, 0.012, 0.85, 0.32, 1, 1, -0.02, 0, 0, 0, 0, 0, 0, 0, 0, 0.72, 0.14, 0],
  },
  {
    id: "crystal-bowl", name: "Crystal Bowl", category: "Resonant", waveform: "sine",
    partials: [{ ratio: 2.71, gain: 0.34 }, { ratio: 5.18, gain: 0.16 }, { ratio: 8.3, gain: 0.08 }, { ratio: 1.004, gain: 0.16 }],
    filter: { type: "lowpass", cutoffHz: 9200, q: 0.7, velocityDepth: 0.05 },
    envelope: { attackSeconds: 0.025, decaySeconds: 0.22, sustain: 0.7, releaseSeconds: 1.25 },
    onset: { kind: "pluck", durationMs: 20, gain: 0.12, cutoffHz: 6000 }, defaultFrequency: 220,
    params: [0.42, 0, 220, 0.025, 1, 1.25, 0, 1, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0.7, 0.22, 0],
  },
  {
    id: "bassoon", name: "Bassoon", category: "Woodwind", waveform: "sawtooth",
    partials: [{ ratio: 2, gain: 0.14 }, { ratio: 3, gain: 0.08 }], filter: { type: "bandpass", cutoffHz: 780, q: 0.82, velocityDepth: 0.18 },
    envelope: { attackSeconds: 0.026, decaySeconds: 0.08, sustain: 0.84, releaseSeconds: 0.23 },
    onset: { kind: "reed", durationMs: 26, gain: 0.12, cutoffHz: 1700 }, defaultFrequency: 110,
    params: [0.42, 0, 110, 0.026, 1, 0.24, 2, 1, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0.84, 0.08, 0],
  },
  {
    id: "muted-trumpet", name: "Muted Trumpet", category: "Brass", waveform: "pulse", pulseWidth: 0.36,
    partials: [{ ratio: 2, gain: 0.18 }, { ratio: 3, gain: 0.08 }], filter: { type: "bandpass", cutoffHz: 2050, q: 1.4, velocityDepth: 0.2 },
    envelope: { attackSeconds: 0.02, decaySeconds: 0.07, sustain: 0.8, releaseSeconds: 0.18 },
    onset: { kind: "brass", durationMs: 22, gain: 0.16, cutoffHz: 3600 }, defaultFrequency: 233.08,
    params: [0.4, 0, 233.08, 0.02, 0.9, 0.2, 5, 0.36, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0.8, 0.07, 0],
  },
  {
    id: "theremin", name: "Theremin / Sine Vox", category: "Electronic", waveform: "sine",
    partials: [{ ratio: 3, gain: 0.09 }], filter: { type: "lowpass", cutoffHz: 8000, q: 0.7, velocityDepth: 0.06 },
    envelope: { attackSeconds: 0.028, decaySeconds: 0.05, sustain: 0.9, releaseSeconds: 0.28 },
    vibrato: { rateHz: 5.4, depthCents: 16, fadeInMs: 180 }, defaultFrequency: 440,
    params: [0.38, 0, 440, 0.028, 1, 0.3, 0, 1, 0, 0, 0, 0, 0, 0, 0.06, 0, 0, 0.9, 0.05, 0],
  },
];

export const INSTRUMENT_PRESETS: readonly InstrumentPreset[] = Object.freeze(
  instrumentPresets.map((preset) => Object.freeze(preset)),
);

export function getInstrumentPreset(id: string): InstrumentPreset | undefined {
  return INSTRUMENT_PRESETS.find((preset) => preset.id === id);
}

export function isInstrumentPresetId(id: string): boolean {
  return getInstrumentPreset(id) !== undefined;
}
