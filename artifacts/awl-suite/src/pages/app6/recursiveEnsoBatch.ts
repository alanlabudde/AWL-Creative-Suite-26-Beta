import { hasPeriod, type TorusDims } from './torusDims';
import type { EnsoStroke } from "./ensoBrush";
import type { RecursiveEnsoSlots } from "./recursiveEnsoLibrary";
import { compactRecursiveSlots } from "./recursiveEnsoCompact";
import { getPolylineSegments, mapMotifToSegment, unwrapPolyline } from "./recursiveEnsoGeometry";

export type RecursiveDetail = "detailed" | "balanced" | "strong" | "super";
export interface RecursiveBatchControls {
  busy: boolean; progress: string; detail: RecursiveDetail; budget: number;
  widthPercent: number; setWidthPercent: (value: number) => void;
  opacityPercent: number; setOpacityPercent: (value: number) => void;
  universalBlendMode: GlobalCompositeOperation;
  setUniversalBlendMode: (value: GlobalCompositeOperation) => void;
  setDetail: (value: RecursiveDetail) => void; setBudget: (value: number) => void;
  cancel: () => void; attempt: () => void;
}
export interface BatchProgress {
  phase: "generation" | "render"; level: number; paths: number; points: number;
  completed?: number; total?: number;
}
export interface RecursiveBatchResult {
  levels: EnsoStroke[][];
  paths: number; points: number;
  originalPoints: number; compactPoints: number[];
}
export function getRecursiveBudget(requested: number, mode: "line" | "enso") {
  const paths = requested >= 60000 ? 60000 : requested >= 30000 ? 30000 : requested >= 12000 ? 12000 : 2400;
  const points = paths >= 60000 ? 2400000 : paths >= 30000 ? 1200000 : paths >= 12000 ? 600000 : 240000;
  return mode === "enso"
    ? { paths: Math.min(paths, 6000), points: Math.min(points, 300000) }
    : { paths, points };
}
export function checkRecursiveAbort(signal: AbortSignal) {
  if (signal.aborted) throw new DOMException("Recursive drawing cancelled", "AbortError");
}
export const yieldRecursiveUI = () => new Promise<void>(resolve => setTimeout(resolve, 0));

/** Yield during both generation and painting, not just between whole levels. */
export async function forEachRecursiveBatch<T>(
  items: Iterable<T>, visit: (item: T, index: number) => void, signal: AbortSignal,
  progress?: (completed: number) => void, yieldUI = yieldRecursiveUI,
) {
  let index = 0, sinceYield = 0, start = performance.now(), lastReport = start;
  checkRecursiveAbort(signal);
  await yieldUI();
  const iterator = items[Symbol.iterator]();
  let entry = iterator.next();
  while (!entry.done) {
    checkRecursiveAbort(signal);
    visit(entry.value, index++);
    sinceYield++;
    const now = performance.now();
    if (sinceYield >= 64 || now - start >= 8) {
      if (now - lastReport >= 50) { progress?.(index); lastReport = now; }
      await yieldUI();
      checkRecursiveAbort(signal);
      start = performance.now(); sinceYield = 0;
    }
    entry = iterator.next();
  }
  progress?.(index);
  checkRecursiveAbort(signal);
}

const strengths: Record<RecursiveDetail, number[]> = {
  detailed: [1, 1, 1], balanced: [1, 2, 3], strong: [2, 4, 8], super: [4, 10, 20],
};
const hostStrengths: Record<RecursiveDetail, number[]> = {
  detailed: [1, 1, 1], balanced: [1, 1.25, 1.5], strong: [1.5, 2, 3], super: [2, 4, 6],
};

export async function buildRecursiveEnsoBatch(options: {
  slots: RecursiveEnsoSlots; sequence: number[]; base: EnsoStroke[]; depth: number;
  torusSize: TorusDims; mode: "line" | "enso"; detail: RecursiveDetail; budget: number;
  signal: AbortSignal; onProgress?: (progress: BatchProgress) => void;
}): Promise<RecursiveBatchResult> {
  const { slots, sequence, base, torusSize, signal, onProgress } = options;
  const limit = getRecursiveBudget(options.budget, options.mode);
  const ids = Array.from(new Set(sequence));
  if (!ids.length || ids.some(id => !slots[id - 1])) throw new Error("Choose occupied motif slots first.");
  const depth = Math.max(0, Math.min(3, Math.floor(options.depth)));
  const levels = [base];
  const compactPoints: number[] = [];
  const originalPoints = ids.reduce((n, id) =>
    n + slots[id - 1]!.strokes.reduce((sum, stroke) => sum + stroke.points.length, 0), 0);
  let paths = 0, points = 0;
  for (let level = 1; level <= depth; level++) {
    checkRecursiveAbort(signal);
    onProgress?.({ phase: "generation", level, paths, points });
    await yieldRecursiveUI();
    const working = compactRecursiveSlots(slots, strengths[options.detail][level - 1], options.mode === "line");
    compactPoints.push(ids.reduce((n, id) =>
      n + working[id - 1]!.strokes.reduce((sum, stroke) => sum + stroke.points.length, 0), 0));
    const factor = hostStrengths[options.detail][level - 1];
    const segments = function* () {
      for (const stroke of levels[level - 1]) {
        checkRecursiveAbort(signal);
        const path = hasPeriod(torusSize) ? unwrapPolyline(stroke.points, torusSize) : stroke.points;
        yield* getPolylineSegments([path], 3 * factor, 0.005 * factor);
      }
    };
    const next: EnsoStroke[] = [];
    await forEachRecursiveBatch(segments(), ([a, b], index) => {
      const slot = working[sequence[index % sequence.length] - 1]!;
      const addedPoints = slot.strokes.reduce((n, stroke) => n + stroke.points.length, 0);
      if (paths + slot.strokes.length > limit.paths || points + addedPoints > limit.points)
        throw new Error(`Recursion ${level} reached the selected budget (${limit.paths.toLocaleString()} strokes / ${limit.points.toLocaleString()} points). Choose a larger drawing budget, stronger simplification, or lower depth. Previous artwork and saved drawings are unchanged.`);
      next.push(...mapMotifToSegment(slot.strokes, slot.anchors.a, slot.anchors.b, a, b, torusSize));
      paths += slot.strokes.length; points += addedPoints;
    }, signal, () => onProgress?.({ phase: "generation", level, paths, points }));
    if (!next.length) throw new Error("The basis has no usable segments. Draw a longer path.");
    levels.push(next);
  }
  checkRecursiveAbort(signal);
  return { levels, paths, points, originalPoints, compactPoints };
}
