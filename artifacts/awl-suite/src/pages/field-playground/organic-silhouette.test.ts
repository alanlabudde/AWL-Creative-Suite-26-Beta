import assert from "node:assert/strict";
import {
  DEFAULT_SWISS_CROSS_CURVE as defaults, getBezierSourceOutline,
  getCurveGeometry, isSimpleOutline, registerBezierShapeVariants, bezierShapeSelection,
} from "./body-shape-curves";
import { outlineArea } from "./organic-silhouette";
import { BodyPhysics, DEFAULT_PHYSICS, drawPhysics } from "./body-physics";
import { parseSavedCurveShapes } from "./saved-curve-shapes";

// Focused regression checks, not a sweep through the shape catalog.
for (const kind of ["circle", "pentomino-x", "concave"] as const) {
  const source = getBezierSourceOutline(kind);
  const settings = { ...defaults, sourceOutline: source, seed: 19, variation: 1000 };
  for (const cornerRadius of [200, 400]) {
    const curve = { ...settings, cornerRadius };
    const geometry = getCurveGeometry(kind, source, curve);
    assert.ok(isSimpleOutline(geometry.collision), `${kind} collision boundary stays simple at ${cornerRadius}% / 1000%`);
    assert.ok(geometry.collision.length <= 40, "collision detail is bounded");
    assert.ok(geometry.path.includes(" C "), "smooth artwork uses actual cubic curves");
    assert.equal(getCurveGeometry(kind, source, { ...curve }), geometry, "identical copies share compiled geometry");
    const physics = new BodyPhysics();
    physics.configure({ ...DEFAULT_PHYSICS, objectLimit: 8 }, [], "toroidal", "square");
    const body = physics.add(kind, .5, .5, undefined, 1, undefined, { curveSettings: curve })!;
    assert.ok(body.master.parts.length < 40, "not hundreds of collision parts");
    const expected = Math.abs(outlineArea(geometry.collision)) * (body.baseSize * Math.sqrt(Math.PI / 4)) ** 2;
    assert.ok(Math.abs(body.master.area - expected) / expected < .005, "decomposition preserves the real concave area");
    assert.ok(Number.isFinite(body.master.inertia) && body.master.inertia > 0);
    physics.dispose();
  }
  const mild = getCurveGeometry(kind, source, { ...settings, variation: 100 });
  const wild = getCurveGeometry(kind, source, settings);
  assert.notDeepEqual(wild.outline, mild.outline, "1000% does not clamp at 100%");
  const lean = getCurveGeometry(kind, source, { ...settings, cornerRadius: 220, fullness: -75 });
  const full = getCurveGeometry(kind, source, { ...settings, cornerRadius: 220, fullness: 75 });
  assert.ok(Math.abs(outlineArea(full.outline)) > Math.abs(outlineArea(lean.outline)) * 1.2, "brightness-style threshold changes fullness substantially");
  const polygon = getCurveGeometry(kind, source, { ...settings, polygonized: true, detail: 24 });
  assert.equal(polygon.path.includes(" C "), false);
  assert.ok(polygon.outline.length <= 24);
}

const source = getBezierSourceOutline("circle");
const curve = { ...defaults, sourceOutline: source, cornerRadius: 400, variation: 1000, fullness: 32, detail: 24, seed: 2026 };
const variant = { id: "stage-one", name: "Wild circle", kind: "circle" as const, curve, savedAt: 123 };
assert.deepEqual(parseSavedCurveShapes(JSON.stringify([variant])), [variant], "all new controls and the 1000% range survive saving");
const legacy = { ...variant, id: "legacy", curve: { cornerRadius: 28, variation: 25, seed: 88, polygonized: false } };
assert.deepEqual(parseSavedCurveShapes(JSON.stringify([legacy])), [legacy], "old library entries are not silently migrated");
registerBezierShapeVariants([variant]);
const physics = new BodyPhysics();
physics.configure({ ...DEFAULT_PHYSICS, objectLimit: 8, showHeadingMarkers: false }, [], "toroidal", "square");
physics.setObjectCount(8, [bezierShapeSelection(variant.id)]);
assert.equal(physics.shapes.length, 8, "the saved biomorph fills the field");
const snapshot = physics.snapshotScene();
physics.restoreScene(snapshot);
assert.deepEqual(physics.shapes[0].curveSettings, curve, "scene restore retains all controls");
physics.setObjectCount(1, [bezierShapeSelection(variant.id)]);
physics.shapes[0].master.position.x = 500;
physics.shapes[0].master.position.y = 500;
let fills = 0, strokes = 0, cubics = 0;
const ctx = {
  save() {}, restore() {}, scale() {}, beginPath() {}, closePath() {}, moveTo() {}, lineTo() {}, setLineDash() {},
  bezierCurveTo() { cubics++; }, fill() { fills++; }, stroke() { strokes++; },
} as unknown as CanvasRenderingContext2D;
drawPhysics(ctx, physics, 1000, 1000, false, false);
assert.equal(fills, 1, "translucent artwork fills one silhouette, never each collision piece");
assert.equal(strokes, 1, "only the outside boundary is stroked");
assert.ok(cubics > 0);
physics.dispose();
registerBezierShapeVariants([]);
console.log("Stage One: extreme circle/cross/L curves, threshold, bounded faithful colliders, reusable saved shapes and seam-free cubic drawing passed.");
