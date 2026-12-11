import assert from "node:assert/strict";
import type { EnsoStroke } from "./ensoBrush";
import { compactRecursiveSlots, compactRecursiveStroke, refineRecursiveStroke } from "./recursiveEnsoCompact";
import { substituteEnsoSequenceLevel } from "./recursiveEnsoGeometry";
import type { RecursiveEnsoSlots } from "./recursiveEnsoLibrary";

const vertices = [{ x: 0, y: 0 }, { x: 60, y: -90 }, { x: 120, y: 0 }, { x: 0, y: 0 }];
const triangle: EnsoStroke = {
  points: Array.from({ length: 262 }, (_, index) => {
    const segment = Math.min(2, Math.floor(index / 87));
    const f = (index - segment * 87) / 87;
    const a = vertices[segment], b = vertices[segment + 1];
    return { x: a.x + f * (b.x - a.x), y: a.y + f * (b.y - a.y),
      speed: 0.5, pointerSpeed: 0.4, velocityWidth: 10, t: index / 261, visible: true };
  }),
  color: "#ee7700", width: 10, opacity: 0.75, dryBrush: 0.7, velocitySensitive: true,
  velocityResponse: 100, seed: 21, velocityWidth: true, velocityWidthMin: 7, velocityWidthMax: 47,
  velocityWidthReverse: false, paintStyle: { alternatingColors: true, alternatePixels: 10 },
};
const before = JSON.stringify(triangle);
const compact = compactRecursiveStroke(triangle);
assert.equal(compact.points.length, 4, "a dense triangle retains all corners, without its redundant straight-edge samples");
assert.equal(JSON.stringify(triangle), before, "saved source samples and all captured styles stay untouched");
assert.equal(compact.paintStyle, triangle.paintStyle);
assert.equal(compact.renderSampleCount, 262);
const refined = refineRecursiveStroke({ ...compact, renderMode: "enso" });
assert.ok(refined.points.length > compact.points.length, "Enso gets temporary smooth render samples");
assert.deepEqual(refined.points[0], triangle.points[0]);
assert.deepEqual(refined.points[refined.points.length - 1], triangle.points[261]);
for (const vertex of vertices) assert.ok(refined.points.some(p => p.x === vertex.x && p.y === vertex.y));
assert.equal(refineRecursiveStroke({ ...compact, renderMode: "line" }).points, compact.points,
  "plain lines do not pay for temporary bristle sampling");

const varying = { ...triangle, points: triangle.points.map((p, i) => ({
  ...p, speed: i === 40 ? 1 : 0.5, pointerSpeed: i === 40 ? 1.2 : 0.4,
  velocityWidth: i === 140 ? 40 : 10, visible: i < 100 || i > 160,
})) };
const styled = compactRecursiveStroke(varying);
for (const i of [40, 99, 100, 140, 160, 161])
  assert.ok(styled.points.includes(varying.points[i]), "speed, width and visibility features survive compaction");
const curve = { ...triangle, points: Array.from({ length: 261 }, (_, i) => ({
  ...triangle.points[0], x: 100 * Math.cos(i * Math.PI / 130),
  y: 100 * Math.sin(i * Math.PI / 130), t: i / 260,
})) };
const curved = compactRecursiveStroke(curve);
assert.ok(curved.points.length > 20, "curves are not replaced by a few straight chords");

const slots: RecursiveEnsoSlots = Array.from({ length: 10 }, () => null);
slots[0] = { strokes: [triangle], anchors: { a: { x: 0, y: 0 }, b: { x: 120, y: 0 } } };
const sourceJSON = JSON.stringify(slots);
const guides = Array.from({ length: 400 }, (_, i) => [{ x: i, y: 0 }, { x: i + 60, y: 0 }]);
const rawFirst = substituteEnsoSequenceLevel(slots, [1], guides);
assert.throws(() => substituteEnsoSequenceLevel(slots, [1], rawFirst.map(s => s.points)), /safety budget/);
const working = compactRecursiveSlots(slots);
const first = substituteEnsoSequenceLevel(working, [1], guides);
const second = substituteEnsoSequenceLevel(working, [1], first.map(s => s.points), { paths: 2000, points: 238400 });
assert.equal(second.length, 1200);
assert.equal(second.reduce((n, s) => n + s.points.length, 0), 4800,
  "a second generation that exceeded the old point budget now fits, with the same 1200 copies");
assert.equal(JSON.stringify(slots), sourceJSON);
assert.throws(() => substituteEnsoSequenceLevel(working, [1], guides, { paths: 399, points: 240000 }), /safety budget/,
  "compaction never bypasses the unchanged path or memory protection");
console.log("Recursive Enso compaction, style retention, transient refinement and depth-2 budget checks passed.");
