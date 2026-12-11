import assert from "node:assert/strict";
import { BODY_SHAPE_OPTIONS, getBodyShapePolygon } from "./body-shape-catalog";
import {
  buildCurveOutline,
  DEFAULT_SWISS_CROSS_CURVE,
  getBezierSourceOutline,
  isSimpleOutline,
} from "./body-shape-curves";
import {
  loadSavedCurveShapes,
  mergeSavedCurveShapes,
  parseSavedCurveShapes,
  SAVED_CURVE_SHAPES_KEY,
  storeSavedCurveShapes,
  type SavedCurveShape,
} from "./saved-curve-shapes";

const base = getBodyShapePolygon("pentomino-x")!;
const rounded = buildCurveOutline("pentomino-x", base, DEFAULT_SWISS_CROSS_CURVE);
assert.ok(rounded.length > base.length, "rounded corners are sampled into a smooth outline");
assert.ok(isSimpleOutline(rounded), "the Swiss Cross stays a simple outline");

const variedSettings = { ...DEFAULT_SWISS_CROSS_CURVE, variation: 85, seed: 12345 };
const varied = buildCurveOutline("pentomino-x", base, variedSettings);
assert.ok(isSimpleOutline(varied), "strong variation retains a simple outline");
assert.deepEqual(buildCurveOutline("pentomino-x", base, variedSettings), varied, "the same seed produces the same shape");
assert.notDeepEqual(varied, rounded, "biomorphic variation changes anchors and handles");

const faceted = buildCurveOutline("pentomino-x", base, { ...DEFAULT_SWISS_CROSS_CURVE, polygonized: true });
assert.ok(faceted.length < rounded.length, "polygonize uses fewer straight segments");
assert.ok(isSimpleOutline(faceted), "polygonized outline remains simple");

for (const option of BODY_SHAPE_OPTIONS.filter(option =>
  ["circle", "pentomino-x", "concave", "penrose-dart", "aperiodic-trilobite"].includes(option.value))) {
  const source = getBezierSourceOutline(option.value, 7, .1);
  assert.ok(isSimpleOutline(source), `${option.label} starts from a simple outline`);
  const smooth = buildCurveOutline(option.value, source, {
    cornerRadius: 34, variation: 45, seed: 9102, polygonized: false, sourceOutline: source,
  });
  assert.ok(isSimpleOutline(smooth), `${option.label} remains simple after Bézier conversion`);
  const facetedShape = buildCurveOutline(option.value, source, {
    cornerRadius: 34, variation: 45, seed: 9102, polygonized: true, sourceOutline: source,
  });
  assert.ok(isSimpleOutline(facetedShape), `${option.label} remains simple after polygonizing`);
  const extreme = buildCurveOutline(option.value, source, {
    cornerRadius: 400, variation: 45, seed: 9102, polygonized: false, sourceOutline: source,
  });
  assert.ok(isSimpleOutline(extreme), `${option.label} stays coherent at the 400% corner-radius extreme`);
}

const thinBarDimensions = [
  ["bar-1x11", 1, 11],
  ["bar-1x22", 1, 22],
  ["bar-2x11", 2, 11],
  ["bar-3x11", 3, 11],
] as const;
for (const [kind, expectedWidth, expectedHeight] of thinBarDimensions) {
  const outline = getBodyShapePolygon(kind)!;
  const width = Math.max(...outline.map(point => point.x)) - Math.min(...outline.map(point => point.x));
  const height = Math.max(...outline.map(point => point.y)) - Math.min(...outline.map(point => point.y));
  assert.equal(outline.length, 4, `${kind} is a simple four-corner rectangle`);
  assert.ok(Math.abs(width - expectedWidth / 11) < 1e-10, `${kind} preserves its square-cell width`);
  assert.ok(Math.abs(height - expectedHeight / 11) < 1e-10, `${kind} preserves its square-cell height`);
}

class MemoryStorage {
  values = new Map<string, string>();
  getItem(key: string) { return this.values.get(key) ?? null; }
  setItem(key: string, value: string) { this.values.set(key, value); }
}

const storage = new MemoryStorage();
const saved: SavedCurveShape = {
  id: "swiss-1",
  name: "Soft cross",
  kind: "pentomino-x",
  curve: { ...DEFAULT_SWISS_CROSS_CURVE, variation: 25, seed: 88 },
  savedAt: 100,
};
assert.equal(storeSavedCurveShapes(storage, [saved]), true);
assert.deepEqual(loadSavedCurveShapes(storage), [saved], "named shape survives a browser-storage reload");
assert.deepEqual(parseSavedCurveShapes(JSON.stringify([saved])), [saved], "downloaded shape JSON can be restored");
assert.deepEqual(mergeSavedCurveShapes([saved], [saved]), [saved], "importing an existing shape does not duplicate its ID");
assert.equal(parseSavedCurveShapes("not json").length, 0, "invalid backups fail safely");
assert.equal(storage.getItem(SAVED_CURVE_SHAPES_KEY) !== null, true);

console.log("Representative Bézier rounding, 400% extremes, polygonize, and saved-shape storage passed.");
