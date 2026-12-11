/**
 * harmonographPresets.ts
 * Named harmonograph presets and amplitude scaling helper.
 * Basic = single-joint classic shapes; Compound = multi-joint combinations.
 */

import { Joint } from './harmonographMath';

const REF_TORUS_SIZE = 600;
const HALF_REF = REF_TORUS_SIZE / 2; // 300

// ── Basic single-joint shapes ──────────────────────────────────────────────────
export const PRESET_CIRCLE: Joint[] = [
  { freqX: 2, freqY: 2, ampX: 200, ampY: 200, phaseX: 0, phaseY: Math.PI / 2, dampX: 0, dampY: 0 },
];

export const PRESET_WIDE_ELLIPSE: Joint[] = [
  { freqX: 2, freqY: 2, ampX: 260, ampY: 120, phaseX: 0, phaseY: Math.PI / 2, dampX: 0, dampY: 0 },
];

export const PRESET_FIGURE_EIGHT: Joint[] = [
  { freqX: 2, freqY: 4, ampX: 240, ampY: 240, phaseX: 0, phaseY: 0, dampX: 0, dampY: 0 },
];

export const PRESET_TREFOIL: Joint[] = [
  // phaseY = π/2 opens the 1:3 Lissajous into a three-lobed figure (0,0 collapses to a line)
  { freqX: 1, freqY: 3, ampX: 250, ampY: 250, phaseX: 0, phaseY: Math.PI / 2, dampX: 0, dampY: 0 },
];

export const PRESET_CLASSIC_BASKET: Joint[] = [
  { freqX: 2, freqY: 3, ampX: 240, ampY: 240, phaseX: 0, phaseY: Math.PI / 2, dampX: 0.001, dampY: 0.001 },
];

export const PRESET_STAR_3_4: Joint[] = [
  { freqX: 3, freqY: 4, ampX: 240, ampY: 240, phaseX: 0.5, phaseY: 0, dampX: 0, dampY: 0 },
];

export const PRESET_BEATING_ELLIPSE: Joint[] = [
  { freqX: 2, freqY: 2.02, ampX: 240, ampY: 240, phaseX: 0, phaseY: Math.PI / 2, dampX: 0.0005, dampY: 0.0005 },
];

export const PRESET_IRRATIONAL_FILL: Joint[] = [
  { freqX: Math.PI / 2, freqY: Math.SQRT2, ampX: 250, ampY: 250, phaseX: 0.2, phaseY: 0.8, dampX: 0, dampY: 0 },
];

// ── Compound multi-joint shapes ────────────────────────────────────────────────
export const PRESET_LISSAJOUS_3_2: Joint[] = [
  { freqX: 3.0, freqY: 2.0, ampX: 240, ampY: 240, phaseX: 0.0, phaseY: Math.PI / 2, dampX: 0, dampY: 0 },
];

export const PRESET_ROSE_5_4: Joint[] = [
  { freqX: 5.0, freqY: 4.0, ampX: 250, ampY: 250, phaseX: 0.5, phaseY: 0.0, dampX: 0.002, dampY: 0.002 },
];

export const PRESET_DOUBLE_BEATING: Joint[] = [
  { freqX: 2.0, freqY: 3.0, ampX: 160, ampY: 160, phaseX: 0.0, phaseY: 0.0, dampX: 0.001, dampY: 0.001 },
  { freqX: 2.02, freqY: 3.03, ampX: 90, ampY: 90, phaseX: 1.2, phaseY: 0.5, dampX: 0.001, dampY: 0.001 },
];

export const PRESET_TRIPLE_COMPOUND: Joint[] = [
  { freqX: 1.0, freqY: 1.5, ampX: 0.35 * HALF_REF, ampY: 0.35 * HALF_REF, phaseX: 0.0, phaseY: 0.0, dampX: 0.0005, dampY: 0.0005 },
  { freqX: 2.0, freqY: 3.0, ampX: 0.25 * HALF_REF, ampY: 0.25 * HALF_REF, phaseX: 0.5, phaseY: 1.0, dampX: 0.001, dampY: 0.001 },
  { freqX: 4.0, freqY: 6.0, ampX: 0.12 * HALF_REF, ampY: 0.12 * HALF_REF, phaseX: 1.5, phaseY: 0.2, dampX: 0.002, dampY: 0.002 },
];

export const PRESET_TRIPLE_BREATHING: Joint[] = [
  { freqX: 1.0, freqY: 1.5, ampX: 150, ampY: 150, phaseX: 0.0, phaseY: 0.5, dampX: 0.0008, dampY: 0.0008 },
  { freqX: 2.0, freqY: 2.02, ampX: 90, ampY: 90, phaseX: 1.0, phaseY: 0.0, dampX: 0.0008, dampY: 0.0008 },
  { freqX: 5.1, freqY: 3.7, ampX: 40, ampY: 40, phaseX: 2.1, phaseY: 1.2, dampX: 0.005, dampY: 0.005 },
];

export const PRESET_OPEN_SPIRAL: Joint[] = [
  { freqX: Math.PI / 2, freqY: Math.SQRT2, ampX: 180, ampY: 180, phaseX: 0.0, phaseY: 0.0, dampX: 0.0, dampY: 0.0 },
  { freqX: 3.1, freqY: 2.2, ampX: 80, ampY: 80, phaseX: 0.8, phaseY: 1.5, dampX: 0.0, dampY: 0.0 },
];

/** Scales all joint amplitudes proportionally from the reference 600px torus to the target size. */
export function scalePresetAmplitudes(joints: Joint[], torusSize: number): Joint[] {
  const scale = torusSize / REF_TORUS_SIZE;
  return joints.map(j => ({ ...j, ampX: j.ampX * scale, ampY: j.ampY * scale }));
}
