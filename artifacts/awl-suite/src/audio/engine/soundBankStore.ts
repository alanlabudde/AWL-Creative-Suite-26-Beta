import type {
  HarmonicMode,
  HarmonicSettings,
  HarmonicVariant,
  PatchExtensions,
  SuiteExportBundle,
  SuitePatch,
  SuiteSong,
  ZzfxParams,
} from "../types";
import { INSTRUMENT_PRESETS } from "@workspace/zzfxmod-soundbank";

const STORAGE_KEY = "awl.zzfxmod26.patches.v1";
const SONG_STORAGE_KEY = "awl.zzfxmod26.songs.v1";

export const DEFAULT_HARMONIC_SETTINGS: HarmonicSettings = {
  enabled: false,
  mode: "off",
  variant: "normal",
  mix: 0.55,
  ring: 0.55,
  pinchClick: true,
};

export const DEFAULT_PATCH_EXTENSIONS: PatchExtensions = {
  harmonics: { ...DEFAULT_HARMONIC_SETTINGS },
  filter: { enabled: false, mode: "lowpass", cutoffHz: 9000, resonanceQ: 0.8 },
  bitCrush: { enabled: false, bitDepth: 8, sampleHold: 1 },
  space: { pan: 0, stereoWidth: 0, reverbMix: 0.08, reverbDecay: 0.7 },
  pitchFineCents: 0,
  meta: {
    loopEnabled: false,
    loopIntervalSec: 0.35,
    defaultNoteDurationSec: 0.18,
    aiDescription: "",
    tags: [],
  },
};

function patch(
  id: string,
  name: string,
  category: string,
  params: ZzfxParams,
  tags: string[],
): SuitePatch {
  return {
    id,
    name,
    category,
    params,
    ext: {
      harmonics: { ...DEFAULT_PATCH_EXTENSIONS.harmonics! },
      filter: { ...DEFAULT_PATCH_EXTENSIONS.filter },
      bitCrush: { ...DEFAULT_PATCH_EXTENSIONS.bitCrush },
      space: { ...DEFAULT_PATCH_EXTENSIONS.space },
      pitchFineCents: DEFAULT_PATCH_EXTENSIONS.pitchFineCents,
      meta: { ...DEFAULT_PATCH_EXTENSIONS.meta, tags, aiDescription: `${name}: ${category.toLowerCase()} sound effect.` },
    },
  };
}

export const DEFAULT_PATCHES: SuitePatch[] = [
  patch("impact-soft", "Soft Impact", "Collision", [0.72, 0.04, 125, 0.001, 0.02, 0.12, 1, 1.8, -0.08], ["impact", "collision"]),
  patch("impact-metal", "Metal Tap", "Collision", [0.62, 0.02, 760, 0, 0.035, 0.24, 2, 1.2, -0.12, 0, 0, 0, 0.01], ["impact", "bright"]),
  patch("impact-low", "Low Thud", "Collision", [0.82, 0.03, 72, 0.002, 0.04, 0.19, 3, 1.6, -0.18], ["impact", "low"]),
  patch("digital-snap", "Digital Snap", "Arcade", [0.58, 0.01, 920, 0, 0.018, 0.08, 4, 1, -0.22], ["arcade", "short"]),
  patch("air-chirp", "Air Chirp", "Signal", [0.38, 0.08, 480, 0.006, 0.06, 0.13, 0, 1, 0.35, 0, 90, 0.035], ["signal", "pitch"]),
  patch("glass-ping", "Glass Ping", "Signal", [0.46, 0.01, 1240, 0.001, 0.08, 0.42, 1, 2.2, 0.02], ["signal", "ring"]),
  patch("warm-pad", "Warm Pad", "Sustained instrument", [0.38, 0, 220, 0.22, 0.8, 0.48, 1, 1, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0.56, 0.28, 0], ["keyboard", "sustain", "pad"]),
  patch("soft-flute", "Soft Flute", "Sustained instrument", [0.5, 0, 261.63, 0.045, 0.9, 0.24, 0, 1.15, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0.74, 0.12, 0], ["keyboard", "sustain", "flute"]),
  patch("soft-reed", "Soft Reed", "Sustained instrument", [0.32, 0, 196, 0.06, 0.9, 0.22, 3, 0.8, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0.48, 0.12, 0], ["keyboard", "sustain", "reed"]),
  patch("hollow-bell", "Hollow Bell", "Sustained instrument", [0.34, 0, 330, 0.04, 0.7, 0.72, 0, 1, 0, 0, 0, 0, 0, 0, 0, 0, 0, 0.68, 0.18, 0], ["keyboard", "sustain", "bell"]),
  ...INSTRUMENT_PRESETS.map((preset) => {
    const base = patch(preset.id, preset.name, preset.category, [...preset.params] as ZzfxParams, ["keyboard", "speech-safe", preset.category.toLowerCase()]);
    return {
      ...base,
      ext: {
        ...base.ext,
        filter: {
          enabled: true,
          mode: preset.filter.type,
          cutoffHz: preset.filter.cutoffHz,
          resonanceQ: preset.filter.q,
        },
        meta: {
          ...base.ext.meta,
          aiDescription: `${preset.name}: synthesized keyboard timbre with a one-shot onset and a clean sustained note body.`,
        },
      },
    };
  }),
];

export function clonePatch(patchValue: SuitePatch): SuitePatch {
  return {
    ...patchValue,
    params: [...patchValue.params] as SuitePatch["params"],
    ext: cloneExtensions(patchValue.ext),
  };
}

export function cloneExtensions(ext: PatchExtensions): PatchExtensions {
  return {
    harmonics: normalizeHarmonics(ext.harmonics),
    filter: { ...ext.filter },
    bitCrush: { ...ext.bitCrush },
    space: { ...ext.space },
    pitchFineCents: ext.pitchFineCents,
    meta: { ...ext.meta, tags: [...ext.meta.tags] },
  };
}

export function loadPatches(): SuitePatch[] {
  if (typeof localStorage === "undefined") return DEFAULT_PATCHES.map(clonePatch);
  try {
    const parsed: unknown = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? "null");
    if (!Array.isArray(parsed)) return DEFAULT_PATCHES.map(clonePatch);
    const valid = parsed.filter(isSuitePatch).map(normalizeStoredPatch);
    if (!valid.length) return DEFAULT_PATCHES.map(clonePatch);
    const present = new Set(valid.map((patchValue) => patchValue.id));
    const newInstrumentPresets = DEFAULT_PATCHES.filter((patchValue) =>
      INSTRUMENT_PRESETS.some((preset) => preset.id === patchValue.id) && !present.has(patchValue.id),
    );
    return [...valid, ...newInstrumentPresets.map(clonePatch)];
  } catch {
    return DEFAULT_PATCHES.map(clonePatch);
  }
}

export function savePatches(patches: SuitePatch[]): boolean {
  if (typeof localStorage === "undefined") return false;
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(patches));
    return true;
  } catch {
    return false;
  }
}

export function loadSongs(): SuiteSong[] {
  if (typeof localStorage === "undefined") return [];
  try {
    const parsed: unknown = JSON.parse(localStorage.getItem(SONG_STORAGE_KEY) ?? "null");
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(isSuiteSong).map(cloneSong);
  } catch {
    return [];
  }
}

export function saveSongs(songs: SuiteSong[]): boolean {
  if (typeof localStorage === "undefined") return false;
  try {
    localStorage.setItem(SONG_STORAGE_KEY, JSON.stringify(songs));
    return true;
  } catch {
    return false;
  }
}

export function toClassicZzfxArray(params: ZzfxParams): string {
  const values = Array.from({ length: 20 }, (_, index) => {
    const value = params[index];
    return value === undefined ? "" : String(value);
  });
  while (values.length && values[values.length - 1] === "") values.pop();
  return `[${values.join(",")}]`;
}

export function parseClassicZzfxArray(input: string): ZzfxParams {
  const source = input.replace(/\/\*[\s\S]*?\*\//g, "").replace(/\/\/.*$/gm, "");
  const match = source.match(/\[([^\]]*)\]/);
  if (!match) throw new Error("Paste a ZzFX parameter array, such as [0.7,0.02,220].");
  const tokens = match[1].split(",");
  if (tokens.length > 20) throw new Error("A ZzFX patch can have at most 20 parameters.");
  const params = tokens.map((token) => {
    const trimmed = token.trim();
    if (!trimmed) return undefined;
    if (!/^[+-]?(?:\d+\.?\d*|\.\d+)(?:e[+-]?\d+)?$/i.test(trimmed)) {
      throw new Error("Only numeric ZzFX parameter arrays are accepted.");
    }
    const value = Number(trimmed);
    if (!Number.isFinite(value)) throw new Error("The ZzFX array contains an invalid number.");
    return value;
  });
  return params as ZzfxParams;
}

export function makeSuiteExportBundle(patchValue: SuitePatch): SuiteExportBundle {
  return {
    schema: "zzfxmod26.patch.v1",
    name: patchValue.name,
    core: { params: [...patchValue.params] as ZzfxParams },
    ext: cloneExtensions(patchValue.ext),
  };
}

export function parseSuiteExportBundle(input: string, id = `import-${Date.now()}`): SuitePatch {
  const parsed: unknown = JSON.parse(input);
  if (!parsed || typeof parsed !== "object") throw new Error("This is not a ZZFXMOD26 patch.");
  const bundle = parsed as Partial<SuiteExportBundle>;
  if (bundle.schema !== "zzfxmod26.patch.v1" || !Array.isArray(bundle.core?.params)
    || bundle.core.params.length > 20
    || !bundle.core.params.every((value) => typeof value === "number" && Number.isFinite(value))) {
    throw new Error("This is not a supported ZZFXMOD26 patch export.");
  }
  return {
    id,
    name: typeof bundle.name === "string" ? bundle.name.slice(0, 48) : "Imported Patch",
    category: "Imported",
    params: bundle.core.params.slice(0, 20) as ZzfxParams,
    ext: normalizeExtensions(bundle.ext),
  };
}

function normalizeExtensions(value: unknown): PatchExtensions {
  if (!value || typeof value !== "object") return cloneExtensions(DEFAULT_PATCH_EXTENSIONS);
  const ext = value as Partial<PatchExtensions>;
  const filter: Partial<PatchExtensions["filter"]> = ext.filter && typeof ext.filter === "object" ? ext.filter : {};
  const bitCrush: Partial<PatchExtensions["bitCrush"]> = ext.bitCrush && typeof ext.bitCrush === "object" ? ext.bitCrush : {};
  const space: Partial<PatchExtensions["space"]> = ext.space && typeof ext.space === "object" ? ext.space : {};
  const harmonics: Partial<HarmonicSettings> = ext.harmonics && typeof ext.harmonics === "object" ? ext.harmonics : {};
  const meta: Partial<PatchExtensions["meta"]> = ext.meta && typeof ext.meta === "object" ? ext.meta : {};
  const filterMode = filter.mode === "lowpass" || filter.mode === "highpass" || filter.mode === "bandpass"
    ? filter.mode
    : DEFAULT_PATCH_EXTENSIONS.filter.mode;
  const numberOr = (value: unknown, fallback: number, min: number, max: number) => {
    const number = typeof value === "number" && Number.isFinite(value) ? value : fallback;
    return Math.max(min, Math.min(max, number));
  };
  const harmonicMode: HarmonicMode = harmonics.mode === "12th" || harmonics.mode === "7th"
    || harmonics.mode === "5th" || harmonics.mode === "pinch" ? harmonics.mode : "off";
  const harmonicVariant: HarmonicVariant = harmonics.variant === "bright" || harmonics.variant === "hollow"
    ? harmonics.variant : "normal";
  return {
    harmonics: {
      enabled: harmonics.enabled === true && harmonicMode !== "off",
      mode: harmonics.enabled === true ? harmonicMode : "off",
      variant: harmonicVariant,
      mix: numberOr(harmonics.mix, DEFAULT_HARMONIC_SETTINGS.mix, 0, 1),
      ring: numberOr(harmonics.ring, DEFAULT_HARMONIC_SETTINGS.ring, 0, 1),
      pinchClick: harmonics.pinchClick !== false,
    },
    filter: {
      enabled: filter.enabled === true,
      mode: filterMode,
      cutoffHz: numberOr(filter.cutoffHz, DEFAULT_PATCH_EXTENSIONS.filter.cutoffHz, 40, 18000),
      resonanceQ: numberOr(filter.resonanceQ, DEFAULT_PATCH_EXTENSIONS.filter.resonanceQ, 0.1, 18),
    },
    bitCrush: {
      enabled: bitCrush.enabled === true,
      bitDepth: numberOr(bitCrush.bitDepth, DEFAULT_PATCH_EXTENSIONS.bitCrush.bitDepth, 1, 16),
      sampleHold: numberOr(bitCrush.sampleHold, DEFAULT_PATCH_EXTENSIONS.bitCrush.sampleHold, 1, 32),
    },
    space: {
      pan: numberOr(space.pan, DEFAULT_PATCH_EXTENSIONS.space.pan, -1, 1),
      stereoWidth: numberOr(space.stereoWidth, DEFAULT_PATCH_EXTENSIONS.space.stereoWidth, 0, 1),
      reverbMix: numberOr(space.reverbMix, DEFAULT_PATCH_EXTENSIONS.space.reverbMix, 0, 1),
      reverbDecay: numberOr(space.reverbDecay, DEFAULT_PATCH_EXTENSIONS.space.reverbDecay, 0.1, 3),
    },
    pitchFineCents: numberOr(ext.pitchFineCents, DEFAULT_PATCH_EXTENSIONS.pitchFineCents, -100, 100),
    meta: {
      loopEnabled: meta.loopEnabled === true,
      loopIntervalSec: numberOr(meta.loopIntervalSec, DEFAULT_PATCH_EXTENSIONS.meta.loopIntervalSec, 0.15, 2.5),
      defaultNoteDurationSec: numberOr(meta.defaultNoteDurationSec, DEFAULT_PATCH_EXTENSIONS.meta.defaultNoteDurationSec, 0.04, 3),
      aiDescription: typeof meta.aiDescription === "string" ? meta.aiDescription.slice(0, 500) : "",
      tags: Array.isArray(meta.tags) ? meta.tags.filter((tag): tag is string => typeof tag === "string").slice(0, 16) : [],
    },
  };
}

function normalizeHarmonics(value: Partial<HarmonicSettings> | undefined): HarmonicSettings {
  const normalized = normalizeExtensions({ harmonics: value }).harmonics;
  return normalized ?? { ...DEFAULT_HARMONIC_SETTINGS };
}

export function cloneSong(song: SuiteSong): SuiteSong {
  return {
    ...song,
    tracks: song.tracks.map((track) => ({
      ...track,
      notes: track.notes.map((note) => ({ ...note })),
    })),
  };
}

function isSuiteSong(value: unknown): value is SuiteSong {
  if (!value || typeof value !== "object") return false;
  const song = value as Partial<SuiteSong>;
  return typeof song.id === "string"
    && typeof song.name === "string"
    && typeof song.bpm === "number"
    && Number.isFinite(song.bpm)
    && Array.isArray(song.tracks)
    && song.tracks.every((track) => {
      if (!track || typeof track !== "object") return false;
      const candidate = track as SuiteSong["tracks"][number];
      return typeof candidate.id === "string"
        && typeof candidate.patchId === "string"
        && Array.isArray(candidate.notes)
        && candidate.notes.every((note) => Number.isFinite(note.step)
          && Number.isFinite(note.midiNote)
          && Number.isFinite(note.semitoneOffset)
          && Number.isFinite(note.velocity)
          && Number.isFinite(note.durationSteps));
    });
}

function isSuitePatch(value: unknown): value is SuitePatch {
  if (!value || typeof value !== "object") return false;
  const candidate = value as Partial<SuitePatch>;
  return typeof candidate.id === "string"
    && typeof candidate.name === "string"
    && Array.isArray(candidate.params)
    && candidate.params.length <= 20
    && candidate.params.every((parameter) => typeof parameter === "number" && Number.isFinite(parameter))
    && !!candidate.ext
    && typeof candidate.ext === "object";
}

function normalizeStoredPatch(patch: SuitePatch): SuitePatch {
  return {
    id: patch.id.slice(0, 80),
    name: patch.name.slice(0, 48),
    category: typeof patch.category === "string" ? patch.category.slice(0, 32) : "Custom",
    params: patch.params.slice(0, 20) as ZzfxParams,
    ext: normalizeExtensions(patch.ext),
  };
}

