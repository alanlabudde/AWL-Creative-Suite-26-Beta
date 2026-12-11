import { BODY_SHAPE_OPTIONS, type BodyKind } from "./body-shape-catalog";
import type { ShapeCurveSettings } from "./body-shape-curves";

export type SavedCurveShape = {
  id: string;
  name: string;
  kind: BodyKind;
  curve: ShapeCurveSettings;
  savedAt: number;
};

export const SAVED_CURVE_SHAPES_KEY = "awl-alexander-saved-curve-shapes-v1";

type StorageLike = Pick<Storage, "getItem" | "setItem">;

function isCurveShape(value: unknown): value is SavedCurveShape {
  if (!value || typeof value !== "object") return false;
  const shape = value as Partial<SavedCurveShape>;
  return typeof shape.id === "string"
    && typeof shape.name === "string"
    && BODY_SHAPE_OPTIONS.some(option => option.value === shape.kind)
    && !!shape.curve
    && Number.isFinite(shape.curve.cornerRadius)
    && Number.isFinite(shape.curve.variation)
    && Number.isFinite(shape.curve.seed)
    && typeof shape.curve.polygonized === "boolean"
    && (shape.curve.fieldVersion === undefined || shape.curve.fieldVersion === 2)
    && (shape.curve.fullness === undefined || Number.isFinite(shape.curve.fullness))
    && (shape.curve.detail === undefined || Number.isFinite(shape.curve.detail))
    && (shape.curve.preserveArea === undefined || typeof shape.curve.preserveArea === "boolean")
    && (shape.curve.sourceOutline === undefined
      || (Array.isArray(shape.curve.sourceOutline)
        && shape.curve.sourceOutline.length >= 3
        && shape.curve.sourceOutline.every(point => Number.isFinite(point.x) && Number.isFinite(point.y))))
    && Number.isFinite(shape.savedAt);
}

export function parseSavedCurveShapes(serialized: string): SavedCurveShape[] {
  try {
    const parsed: unknown = JSON.parse(serialized);
    if (!Array.isArray(parsed)) return [];
    return parsed.filter(isCurveShape).map(shape => ({
      ...shape,
      name: shape.name.trim().slice(0, 80) || "Untitled curve",
      curve: {
        cornerRadius: Math.max(0, Math.min(400, shape.curve.cornerRadius)),
        variation: Math.max(0, Math.min(1000, shape.curve.variation)),
        seed: Math.trunc(shape.curve.seed),
        polygonized: shape.curve.polygonized,
        ...(shape.curve.fieldVersion === 2 ? { fieldVersion: 2 as const } : {}),
        ...(shape.curve.fullness !== undefined ? { fullness: Math.max(-100, Math.min(100, shape.curve.fullness)) } : {}),
        ...(shape.curve.detail !== undefined ? { detail: Math.max(12, Math.min(64, Math.round(shape.curve.detail))) } : {}),
        ...(shape.curve.preserveArea !== undefined ? { preserveArea: shape.curve.preserveArea } : {}),
        ...(shape.curve.sourceOutline
          ? { sourceOutline: shape.curve.sourceOutline.map(point => ({ x: point.x, y: point.y })) }
          : {}),
      },
    }));
  } catch {
    return [];
  }
}

export function loadSavedCurveShapes(storage: StorageLike): SavedCurveShape[] {
  try {
    const serialized = storage.getItem(SAVED_CURVE_SHAPES_KEY);
    return serialized ? parseSavedCurveShapes(serialized) : [];
  } catch {
    return [];
  }
}

export function loadBrowserSavedCurveShapes() {
  try {
    return typeof window === "undefined" ? [] : loadSavedCurveShapes(window.localStorage);
  } catch {
    return [];
  }
}

export function storeSavedCurveShapes(storage: StorageLike, shapes: readonly SavedCurveShape[]) {
  try {
    storage.setItem(SAVED_CURVE_SHAPES_KEY, JSON.stringify(shapes));
    return true;
  } catch {
    return false;
  }
}

export function storeBrowserSavedCurveShapes(shapes: readonly SavedCurveShape[]) {
  try {
    return typeof window !== "undefined" && storeSavedCurveShapes(window.localStorage, shapes);
  } catch {
    return false;
  }
}

export function mergeSavedCurveShapes(
  current: readonly SavedCurveShape[],
  imported: readonly SavedCurveShape[],
): SavedCurveShape[] {
  const byId = new Map(current.map(shape => [shape.id, shape]));
  for (const shape of imported) byId.set(shape.id, shape);
  return Array.from(byId.values()).sort((a, b) => b.savedAt - a.savedAt);
}
