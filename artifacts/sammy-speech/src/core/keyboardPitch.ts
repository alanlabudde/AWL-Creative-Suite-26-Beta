export const PITCH_BEND_RANGE_SEMITONES = 12;
export const PITCH_BEND_RETURN_SECONDS = 0.055;

export type PitchGlideMode = "portamento" | "glissando";

export interface KeyboardPitchState {
  baseMidi: number;
  bendSemitones: number;
  mode: PitchGlideMode;
  glideMs: number;
  snapBands: boolean;
}

export interface PitchRamp {
  fromHz: number;
  toHz: number;
  durationMs: number;
  delayMs?: number;
}

const PITCH_BEND_SNAP_BANDS = [-12, -7, -5, -4, -3, -2, -1, 0, 1, 2, 3, 4, 5, 7, 12] as const;

export function midiToFrequencyHz(midiNote: number): number {
  return 440 * 2 ** ((midiNote - 69) / 12);
}

export function clampPitchBendSemitones(
  rawSemitones: number,
  rangeSemitones = PITCH_BEND_RANGE_SEMITONES,
): number {
  const range = Math.max(0, Math.min(PITCH_BEND_RANGE_SEMITONES, rangeSemitones));
  return Math.max(-range, Math.min(range, Number.isFinite(rawSemitones) ? rawSemitones : 0));
}

export function snapPitchBendSemitones(
  rawSemitones: number,
  rangeSemitones = PITCH_BEND_RANGE_SEMITONES,
  snapEnabled = true,
  snapThreshold = 0.28,
): number {
  const range = Math.max(0, Math.min(PITCH_BEND_RANGE_SEMITONES, rangeSemitones));
  const value = clampPitchBendSemitones(rawSemitones, range);
  if (Math.abs(value) < 0.22) return 0;
  if (!snapEnabled) return value;
  for (const band of PITCH_BEND_SNAP_BANDS) {
    if (Math.abs(band) <= range && Math.abs(value - band) <= snapThreshold) return band;
  }
  return value;
}

export function resolveKeyboardPitch(state: KeyboardPitchState): {
  targetMidi: number;
  frequencyHz: number;
  glideSeconds: number;
} {
  const bend = snapPitchBendSemitones(state.bendSemitones, PITCH_BEND_RANGE_SEMITONES, state.snapBands);
  const rawMidi = state.baseMidi + bend;
  const targetMidi = state.mode === "glissando" ? Math.round(rawMidi) : rawMidi;
  return {
    targetMidi,
    frequencyHz: midiToFrequencyHz(targetMidi),
    glideSeconds: state.mode === "portamento"
      ? Math.max(0.008, Math.min(0.6, state.glideMs / 1000))
      : 0,
  };
}

export function interpolatePitchHz(ramp: PitchRamp, elapsedMs: number): number {
  if (ramp.durationMs <= 0) return ramp.toHz;
  const delayMs = Math.max(0, ramp.delayMs ?? 0);
  if (elapsedMs <= delayMs) return ramp.fromHz;
  const progress = Math.max(0, Math.min(1, (elapsedMs - delayMs) / ramp.durationMs));
  return ramp.fromHz * (ramp.toHz / ramp.fromHz) ** progress;
}
