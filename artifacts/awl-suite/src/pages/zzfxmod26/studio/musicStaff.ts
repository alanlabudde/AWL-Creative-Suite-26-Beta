const LETTER_INDEX: Record<string, number> = { C: 0, D: 1, E: 2, F: 3, G: 4, A: 5, B: 6 };
const SEMITONES: Record<string, number> = { C: 0, D: 2, E: 4, F: 5, G: 7, A: 9, B: 11 };

export type StaffNote = {
  name: string;
  midi: number;
  clef: "treble" | "bass";
  y: number;
};

export type MicrotonalKeyPosition = {
  leftPercent: number;
  widthPercent: number;
  row: "white" | "black";
};

export function microtonalKeyPosition(
  note: string,
  whiteKeys: string[],
  blackKeys: Array<{ note: string; after: number }>,
): MicrotonalKeyPosition | null {
  const whiteIndex = whiteKeys.indexOf(note);
  if (whiteIndex >= 0) {
    return {
      leftPercent: (whiteIndex + 0.5) / whiteKeys.length * 100,
      widthPercent: 100 / whiteKeys.length,
      row: "white",
    };
  }
  const blackKey = blackKeys.find((key) => key.note === note);
  if (!blackKey) return null;
  return {
    leftPercent: (blackKey.after + 1) / whiteKeys.length * 100,
    widthPercent: 100 / whiteKeys.length * 0.82,
    row: "black",
  };
}

export function staffNote(note: string): StaffNote | null {
  const match = /^([A-G])(#?)(-?\d+)(?:\+0\.5)?$/.exec(note);
  if (!match) return null;
  const [, letter, accidental, octaveText] = match;
  const octave = Number(octaveText);
  if (!Number.isFinite(octave)) return null;
  const midi = (octave + 1) * 12 + SEMITONES[letter] + (accidental ? 1 : 0) + (note.endsWith("+0.5") ? 0.5 : 0);
  const diatonic = octave * 7 + LETTER_INDEX[letter];
  if (midi >= 60) {
    const trebleBottomE4 = 4 * 7 + LETTER_INDEX.E;
    return { name: note, midi, clef: "treble", y: 48 - (diatonic - trebleBottomE4) * 4 };
  }
  const bassBottomG2 = 2 * 7 + LETTER_INDEX.G;
  return { name: note, midi, clef: "bass", y: 92 - (diatonic - bassBottomG2) * 4 };
}

export function keyboardRangeLabel(whiteKeys: string[]): string {
  return whiteKeys.length ? `${whiteKeys[0]}–${whiteKeys[whiteKeys.length - 1]}` : "";
}

export function releaseSliderToSeconds(position: number, maxSeconds = 3): number {
  const normalized = Math.max(0, Math.min(1, position));
  return Number((normalized * normalized * maxSeconds).toFixed(3));
}

export function releaseSecondsToSlider(seconds: number, maxSeconds = 3): number {
  return Math.sqrt(Math.max(0, Math.min(maxSeconds, seconds)) / maxSeconds);
}
