import type { EnsoStroke } from "./ensoBrush";
import type { EnsoAnchor } from "./recursiveEnsoGeometry";

export interface RecursiveEnsoSlot {
  strokes: EnsoStroke[];
  anchors: { a: EnsoAnchor; b: EnsoAnchor };
}

export type RecursiveEnsoSlots = Array<RecursiveEnsoSlot | null>;
export const RECURSIVE_ENSO_SLOT_COUNT = 10;
export const RECURSIVE_ENSO_BASIS_COUNT = 4;
export const RECURSIVE_ENSO_STORAGE_KEY = "recursive-enso-library-v1";

export function parseRecursiveEnsoSequence(input: string, slots: RecursiveEnsoSlots): number[] {
  const raw = input.trim();
  if (!raw) return [];
  const parts = raw.split(/[,\s]+/);
  const sequence = parts.map(part => {
    if (!/^(?:[1-9]|10)$/.test(part)) throw new Error(`Invalid slot ID "${part}". Use numbers 1–10.`);
    const id = Number(part);
    if (!slots[id - 1]) throw new Error(`Slot ${id} is empty. Select or record an occupied slot.`);
    return id;
  });
  return sequence;
}

function validAnchor(value: unknown): value is EnsoAnchor {
  if (!value || typeof value !== "object") return false;
  const anchor = value as EnsoAnchor;
  return Number.isFinite(anchor.x) && Number.isFinite(anchor.y);
}

function validStroke(value: unknown): value is EnsoStroke {
  if (!value || typeof value !== "object") return false;
  const stroke = value as EnsoStroke;
  const finite = (number: unknown) => typeof number === "number" && Number.isFinite(number);
  return /^#[0-9a-f]{6}$/i.test(stroke.color) && finite(stroke.width) && finite(stroke.opacity) &&
    finite(stroke.dryBrush) && typeof stroke.velocitySensitive === "boolean" &&
    finite(stroke.velocityResponse) && finite(stroke.seed) && typeof stroke.velocityWidth === "boolean" &&
    finite(stroke.velocityWidthMin) && finite(stroke.velocityWidthMax) &&
    typeof stroke.velocityWidthReverse === "boolean" && Array.isArray(stroke.points) &&
    (stroke.paintBlendMode === undefined || typeof stroke.paintBlendMode === "string") &&
    (stroke.renderMode === undefined || ["line", "enso"].includes(stroke.renderMode)) &&
    (stroke.paintLineCap === undefined || ["round", "square", "butt"].includes(stroke.paintLineCap)) &&
    stroke.points.length >= 2 && stroke.points.every(point => finite(point.x) && finite(point.y) &&
      finite(point.speed) && finite(point.t) &&
      (point.pointerSpeed === undefined || finite(point.pointerSpeed)) &&
      (point.visible === undefined || typeof point.visible === "boolean"));
}

export function validateRecursiveEnsoSlots(value: unknown, count = RECURSIVE_ENSO_SLOT_COUNT): RecursiveEnsoSlots | null {
  if (!Array.isArray(value) || value.length !== count) return null;
  const slots: RecursiveEnsoSlots = [];
  for (const item of value) {
    if (item === null) { slots.push(null); continue; }
    if (!item || typeof item !== "object") return null;
    const candidate = item as RecursiveEnsoSlot;
    if (!Array.isArray(candidate.strokes) || !candidate.strokes.length ||
        !candidate.strokes.every(validStroke) || !validAnchor(candidate.anchors?.a) ||
        !validAnchor(candidate.anchors?.b)) return null;
    slots.push(candidate);
  }
  return slots;
}

/** Save bounded geometry while keeping every stroke's complete captured style. */
export function makePersistableSlots(slots: RecursiveEnsoSlots): RecursiveEnsoSlots {
  const strokeCount = slots.reduce((count, slot) => count + (slot?.strokes.length ?? 0), 0);
  if (strokeCount > 1000) throw new Error("too many strokes for local persistence");
  const pointBudgetPerStroke = Math.max(2, Math.floor(16_000 / Math.max(1, strokeCount)));
  return slots.map(slot => slot && ({
    ...slot,
    strokes: slot.strokes.map(stroke => {
      const stride = Math.max(1, Math.ceil(stroke.points.length / pointBudgetPerStroke));
      const points = stroke.points.filter((_, index) => index === 0 || index === stroke.points.length - 1 || index % stride === 0);
      return { ...stroke, points };
    }),
  }));
}

export function readRecursiveEnsoStorage(storage: Storage): { slots: RecursiveEnsoSlots; sequence: string; basisSlots: RecursiveEnsoSlots } {
  const empty: RecursiveEnsoSlots = Array.from({ length: RECURSIVE_ENSO_SLOT_COUNT }, () => null);
  const basisSlots: RecursiveEnsoSlots = Array.from({ length: RECURSIVE_ENSO_BASIS_COUNT }, () => null);
  try {
    const raw = storage.getItem(RECURSIVE_ENSO_STORAGE_KEY);
    if (!raw) return { slots: empty, sequence: "", basisSlots };
    const parsed = JSON.parse(raw) as { version?: unknown; slots?: unknown; sequence?: unknown; basisSlots?: unknown };
    const slots = parsed.version === 1 ? validateRecursiveEnsoSlots(parsed.slots) : null;
    if (!slots) return { slots: empty, sequence: "", basisSlots };
    return { slots, sequence: typeof parsed.sequence === "string" ? parsed.sequence.slice(0, 200) : "",
      basisSlots: validateRecursiveEnsoSlots(parsed.basisSlots, RECURSIVE_ENSO_BASIS_COUNT) ?? basisSlots };
  } catch {
    return { slots: empty, sequence: "", basisSlots };
  }
}

export function readBrowserRecursiveEnsoStorage(): { slots: RecursiveEnsoSlots; sequence: string; basisSlots: RecursiveEnsoSlots } {
  try {
    return typeof window === "undefined" ? {
      slots: Array.from({ length: RECURSIVE_ENSO_SLOT_COUNT }, () => null), sequence: "",
      basisSlots: Array.from({ length: RECURSIVE_ENSO_BASIS_COUNT }, () => null),
    } : readRecursiveEnsoStorage(window.localStorage);
  } catch {
    return { slots: Array.from({ length: RECURSIVE_ENSO_SLOT_COUNT }, () => null), sequence: "",
      basisSlots: Array.from({ length: RECURSIVE_ENSO_BASIS_COUNT }, () => null) };
  }
}

export function writeBrowserRecursiveEnsoStorage(
  slots: RecursiveEnsoSlots, sequence: string, basisSlots?: RecursiveEnsoSlots,
): { ok: true } | { ok: false; message: string } {
  try {
    return writeRecursiveEnsoStorage(window.localStorage, slots, sequence, basisSlots);
  } catch {
    return { ok: false, message: "Could not save Recursive Enso: browser storage is unavailable. Your current motifs remain in memory." };
  }
}

export function writeRecursiveEnsoStorage(
  storage: Storage, slots: RecursiveEnsoSlots, sequence: string, basisSlots?: RecursiveEnsoSlots,
): { ok: true } | { ok: false; message: string } {
  try {
    const bounded = makePersistableSlots(slots);
    const payload = JSON.stringify({ version: 1, slots: bounded, sequence,
      basisSlots: basisSlots ? makePersistableSlots(basisSlots) : undefined });
    if (payload.length > 2_500_000) {
      return { ok: false, message: "Could not persist all Recursive Enso slots within the 2.5 MB safety limit. The complete motifs are still in memory; delete or simplify some strokes before leaving." };
    }
    storage.setItem(RECURSIVE_ENSO_STORAGE_KEY, payload);
    return { ok: true };
  } catch (error) {
    if (error instanceof Error && error.message === "too many strokes for local persistence") {
      return { ok: false, message: "Could not persist all Recursive Enso slots: more than 1,000 strokes exceed the local save limit. Your complete motifs remain in memory." };
    }
    return { ok: false, message: "Could not save Recursive Enso: browser storage is full or unavailable. Your current motifs remain in memory; export or delete a slot before leaving." };
  }
}
