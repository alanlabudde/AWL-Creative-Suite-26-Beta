import { nanoid } from "nanoid";
import type { MetronomeSoundType, PendulumWaveform } from "./separateAudioModule";

export type CellMode = "sweep" | "metronome" | "pendulum";

export type { MetronomeSoundType, PendulumWaveform };

export interface CellPresetData {
  period: number;
  mode: CellMode;
  metronomeSound: MetronomeSoundType;
  tripletMode?: boolean;
}

export interface SweepsPreset {
  id: string;
  name: string;
  createdAt: number;
  cells: CellPresetData[];
  sweepColor: string;
  bgColor: string;
  uiColor: string;
  pendulumLeftFreq: number;
  pendulumRightFreq: number;
  pendulumWaveform: PendulumWaveform;
  audioEnabled: boolean;
}

const PI = 3.14;

export const DEFAULT_PRESETS: SweepsPreset[] = [
  {
    id: "default-pi-sweep",
    name: "π Sweep",
    createdAt: Date.now(),
    cells: Array.from({ length: 16 }, () => ({
      period: PI,
      mode: "sweep" as CellMode,
      metronomeSound: "click" as MetronomeSoundType,
    })),
    sweepColor: "#ff6a00",
    bgColor: "#0b0b0b",
    uiColor: "#eaeaea",
    pendulumLeftFreq: 220,
    pendulumRightFreq: 440,
    pendulumWaveform: "sine",
    audioEnabled: false,
  },
  {
    id: "default-polyrhythm",
    name: "Polyrhythm",
    createdAt: Date.now(),
    cells: [
      { period: 1.0, mode: "metronome", metronomeSound: "bass_drum" },
      { period: 1.5, mode: "metronome", metronomeSound: "hihat" },
      { period: 2.0, mode: "metronome", metronomeSound: "cowbell" },
      { period: 2.5, mode: "metronome", metronomeSound: "clave" },
      { period: 3.0, mode: "metronome", metronomeSound: "snare" },
      { period: 3.5, mode: "metronome", metronomeSound: "rim" },
      { period: 4.0, mode: "metronome", metronomeSound: "woodblock" },
      { period: 4.5, mode: "metronome", metronomeSound: "tambourine" },
      { period: 1.0, mode: "metronome", metronomeSound: "triangle" },
      { period: 1.33, mode: "metronome", metronomeSound: "shaker" },
      { period: 1.66, mode: "metronome", metronomeSound: "chime" },
      { period: 2.0, mode: "metronome", metronomeSound: "piano" },
      { period: 2.33, mode: "metronome", metronomeSound: "marimba" },
      { period: 2.66, mode: "metronome", metronomeSound: "bass" },
      { period: 3.0, mode: "metronome", metronomeSound: "click" },
      { period: 3.33, mode: "metronome", metronomeSound: "bass_drum" },
    ],
    sweepColor: "#ff6a00",
    bgColor: "#0b0b0b",
    uiColor: "#eaeaea",
    pendulumLeftFreq: 220,
    pendulumRightFreq: 440,
    pendulumWaveform: "sine",
    audioEnabled: true,
  },
  {
    id: "default-meditation",
    name: "Meditation",
    createdAt: Date.now(),
    cells: Array.from({ length: 16 }, (_, i) => ({
      period: 5.0 + (i * 0.5),
      mode: "pendulum" as CellMode,
      metronomeSound: "chime" as MetronomeSoundType,
    })),
    sweepColor: "#6a40ff",
    bgColor: "#0a0a14",
    uiColor: "#a0a0d0",
    pendulumLeftFreq: 110,
    pendulumRightFreq: 220,
    pendulumWaveform: "sine",
    audioEnabled: true,
  },
];

const STORAGE_KEY = "sweeps-presets";
const MAX_USER_PRESETS = 20;

function getStoredPresets(): SweepsPreset[] {
  try {
    const stored = localStorage.getItem(STORAGE_KEY);
    if (stored) {
      return JSON.parse(stored);
    }
  } catch (e) {
    console.warn("Failed to load presets from localStorage:", e);
  }
  return [];
}

function saveToStorage(presets: SweepsPreset[]): boolean {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(presets));
    return true;
  } catch (e) {
    console.error("Failed to save presets to localStorage:", e);
    return false;
  }
}

export function getAllPresets(): SweepsPreset[] {
  const userPresets = getStoredPresets();
  return [...DEFAULT_PRESETS, ...userPresets];
}

export function getUserPresets(): SweepsPreset[] {
  return getStoredPresets();
}

export function savePreset(preset: Omit<SweepsPreset, "id" | "createdAt">): { success: boolean; preset?: SweepsPreset; error?: string } {
  const userPresets = getStoredPresets();
  
  if (userPresets.length >= MAX_USER_PRESETS) {
    return { success: false, error: `Maximum ${MAX_USER_PRESETS} user presets allowed` };
  }
  
  const existingIndex = userPresets.findIndex(p => p.name.toLowerCase() === preset.name.toLowerCase());
  
  const newPreset: SweepsPreset = {
    ...preset,
    id: nanoid(),
    createdAt: Date.now(),
  };
  
  if (existingIndex >= 0) {
    userPresets[existingIndex] = { ...newPreset, id: userPresets[existingIndex].id };
  } else {
    userPresets.push(newPreset);
  }
  
  const saved = saveToStorage(userPresets);
  if (!saved) {
    return { success: false, error: "Failed to save to storage" };
  }
  
  return { success: true, preset: existingIndex >= 0 ? userPresets[existingIndex] : newPreset };
}

export function deletePreset(id: string): { success: boolean; error?: string } {
  if (id.startsWith("default-")) {
    return { success: false, error: "Cannot delete default presets" };
  }
  
  const userPresets = getStoredPresets();
  const filtered = userPresets.filter(p => p.id !== id);
  
  if (filtered.length === userPresets.length) {
    return { success: false, error: "Preset not found" };
  }
  
  const saved = saveToStorage(filtered);
  if (!saved) {
    return { success: false, error: "Failed to save to storage" };
  }
  
  return { success: true };
}

export function getPresetById(id: string): SweepsPreset | undefined {
  return getAllPresets().find(p => p.id === id);
}
