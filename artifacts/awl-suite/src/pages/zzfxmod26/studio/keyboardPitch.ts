export const PET_HIGH_PITCH_WARNING_HZ = 15_000;
export const LOWEST_KEY_NOTE = "C4";
export const HIGHEST_KEY_NOTE = "B5+0.5";

const PITCH_CLASSES = ["C", "C#", "D", "D#", "E", "F", "F#", "G", "G#", "A", "A#", "B"];

export type KeyboardFrequencyRange = {
  minHz: number;
  maxHz: number;
  maxAllowedHz: number;
};

export function keyboardNoteMidi(note: string): number {
  const match = note.match(/^([A-G])(#?)(-?\d+)([+-](?:\d+(?:\.\d+)?))?$/);
  if (!match) return 60;
  const pitchClass = PITCH_CLASSES.indexOf(`${match[1]}${match[2]}`);
  return (Number(match[3]) + 1) * 12 + pitchClass + Number(match[4] ?? 0);
}

export function shiftKeyboardNote(note: string, octaveShift: number): string {
  const match = note.match(/^([A-G]#?)(-?\d+)([+-](?:\d+(?:\.\d+)?))?$/);
  if (!match) return note;
  return `${match[1]}${Number(match[2]) + octaveShift}${match[3] ?? ""}`;
}

export function keyboardFrequencyRange(octaveShift: number, sampleRate: number): KeyboardFrequencyRange {
  const lowestMidi = keyboardNoteMidi(LOWEST_KEY_NOTE) + octaveShift * 12;
  const highestMidi = keyboardNoteMidi(HIGHEST_KEY_NOTE) + octaveShift * 12;
  return {
    minHz: 440 * 2 ** ((lowestMidi - 69) / 12),
    maxHz: 440 * 2 ** ((highestMidi - 69) / 12),
    maxAllowedHz: Math.min(20_000, sampleRate * 0.45),
  };
}

export function canShiftKeyboardOctave(octaveShift: number, direction: -1 | 1, sampleRate: number): boolean {
  const range = keyboardFrequencyRange(octaveShift + direction, sampleRate);
  return range.minHz >= 20 && range.maxHz <= range.maxAllowedHz;
}
