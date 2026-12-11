import type { FormantBand, PhonemeDefinition } from "../core/types";

const vowel = (
  id: string,
  f1: number,
  f2: number,
  f3 = 2500,
  category: "vowel" | "diphthong" = "vowel",
): PhonemeDefinition => ({
  id,
  category,
  sustainable: true,
  defaultDurationMs: category === "diphthong" ? 150 : 130,
  voiced: true,
  noiseMix: 0.015,
  formants: [
    { frequencyHz: f1, bandwidthHz: 90, gain: 1 },
    { frequencyHz: f2, bandwidthHz: 120, gain: 0.72 },
    { frequencyHz: f3, bandwidthHz: 180, gain: 0.34 },
  ],
});

const consonant = (
  id: string,
  category: "nasal" | "liquid" | "fricative" | "stop",
  voiced: boolean,
  noiseMix: number,
  formants: FormantBand[],
  defaultDurationMs = 75,
): PhonemeDefinition => ({
  id,
  category,
  sustainable: category === "nasal" || category === "liquid" || category === "fricative",
  defaultDurationMs,
  voiced,
  noiseMix,
  formants,
});

const compactFormants = (f1: number, f2: number, f3 = 2500): FormantBand[] => [
  { frequencyHz: f1, bandwidthHz: 140, gain: 0.8 },
  { frequencyHz: f2, bandwidthHz: 220, gain: 0.5 },
  { frequencyHz: f3, bandwidthHz: 320, gain: 0.18 },
];

const definitions: PhonemeDefinition[] = [
  vowel("AA", 730, 1090, 2440),
  vowel("AE", 660, 1720, 2410),
  vowel("AH", 520, 1190, 2390),
  vowel("AO", 570, 840, 2410),
  vowel("EH", 530, 1840, 2480),
  vowel("ER", 490, 1350, 1690),
  vowel("IH", 390, 1990, 2550),
  vowel("IY", 270, 2290, 3010),
  vowel("UH", 440, 1020, 2240),
  vowel("UW", 300, 870, 2240),
  vowel("AY", 500, 1850, 2600, "diphthong"),
  vowel("AW", 570, 1250, 2450, "diphthong"),
  vowel("EY", 430, 2060, 2580, "diphthong"),
  vowel("OW", 430, 1000, 2300, "diphthong"),
  vowel("OY", 520, 1250, 2500, "diphthong"),
  consonant("M", "nasal", true, 0.08, compactFormants(280, 900, 2200), 90),
  consonant("N", "nasal", true, 0.08, compactFormants(300, 1700, 2500), 85),
  consonant("NG", "nasal", true, 0.1, compactFormants(350, 1500, 2600), 90),
  consonant("L", "liquid", true, 0.025, compactFormants(360, 1100, 2800), 80),
  consonant("R", "liquid", true, 0.03, compactFormants(450, 1300, 1650), 85),
  consonant("W", "liquid", true, 0.02, compactFormants(350, 900, 2200), 70),
  consonant("Y", "liquid", true, 0.02, compactFormants(300, 2200, 2900), 65),
  consonant("F", "fricative", false, 0.96, compactFormants(450, 2200, 3500), 85),
  consonant("TH", "fricative", false, 0.96, compactFormants(500, 1800, 3000), 85),
  consonant("S", "fricative", false, 0.98, compactFormants(400, 3300, 5000), 75),
  consonant("SH", "fricative", false, 0.98, compactFormants(400, 2100, 3500), 80),
  consonant("HH", "fricative", false, 0.72, compactFormants(500, 1500, 2800), 65),
  consonant("V", "fricative", true, 0.55, compactFormants(450, 2100, 3400), 75),
  consonant("DH", "fricative", true, 0.55, compactFormants(500, 1700, 2900), 75),
  consonant("Z", "fricative", true, 0.55, compactFormants(400, 3200, 4800), 75),
  consonant("ZH", "fricative", true, 0.56, compactFormants(400, 2000, 3400), 80),
  consonant("P", "stop", false, 0.9, compactFormants(500, 1500), 48),
  consonant("T", "stop", false, 0.9, compactFormants(500, 2200), 48),
  consonant("K", "stop", false, 0.9, compactFormants(500, 1800), 50),
  consonant("B", "stop", true, 0.55, compactFormants(450, 1500), 48),
  consonant("D", "stop", true, 0.55, compactFormants(450, 2200), 48),
  consonant("G", "stop", true, 0.55, compactFormants(450, 1800), 50),
  consonant("CH", "fricative", false, 0.98, compactFormants(450, 2100, 3400), 85),
  consonant("JH", "fricative", true, 0.55, compactFormants(450, 2000, 3300), 85),
];

const pauseDefinition: PhonemeDefinition = {
  id: "PAU",
  category: "pause",
  sustainable: false,
  defaultDurationMs: 110,
  voiced: false,
  noiseMix: 0,
  formants: [],
};

export const PHONEME_REGISTRY: ReadonlyMap<string, PhonemeDefinition> = new Map(
  [...definitions, pauseDefinition].map((definition) => [definition.id, definition]),
);

export function getPhoneme(id: string): PhonemeDefinition | undefined {
  return PHONEME_REGISTRY.get(id.toUpperCase());
}

export function listPhonemes(): PhonemeDefinition[] {
  return [...PHONEME_REGISTRY.values()];
}
