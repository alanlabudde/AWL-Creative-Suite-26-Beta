import assert from "node:assert/strict";
import { createEnsoBristles, getEnsoBrushWidths } from "../ensoBrush";
import { buildKolamEnsoStroke, type KolamEnsoSegment } from "./ensoAdapter";

const sections: KolamEnsoSegment[] = [
  { d: "", startX: 10, startY: 10, endX: 110, endY: 10, midX: 60, midY: 10, angle: 0,
    length: 200, straight: true, straightScore: 0, widthPx: 7 },
  { d: "", startX: 110, startY: 10, endX: 110, endY: 110, midX: 110, midY: 60, angle: 1.57,
    length: 150, straight: false, straightScore: 0.5, widthPx: 27 },
  { d: "", startX: 110, startY: 110, endX: 10, endY: 110, midX: 60, midY: 110, angle: 3.14,
    length: 200, straight: true, straightScore: 1, widthPx: 47 },
  { d: "", startX: 10, startY: 110, endX: 10, endY: 10, midX: 10, midY: 60, angle: -1.57,
    length: 150, straight: false, straightScore: 0.5, widthPx: 27 },
];

const brush = {
  color: "#ff3300", opacity: 0.8, dryBrush: 0.6, velocityResponse: 120, seed: 23,
  bristleSpread: 1.5, bristleOpacityVariation: 0.3, bristleDiameter: 8,
  bristleCount: 12, outerBristlesThin: true, palette: "two-inks" as const,
  secondaryColor: "#2244ff", inkDepletion: true, opacityFade: 0.25,
};
const paintStyle = {
  dashEnabled: true, dashOnLength: 3, dashOffLength: 2, dashGREnabled: false,
  showArrows: true, arrowSpacing: 26, arrowSize: 10,
  jitterDistance: true, jitterDistanceMin: 1, jitterDistanceMax: 3,
  jitterSize: true, jitterSizeMin: 7, jitterSizeMax: 47,
};
const stroke = buildKolamEnsoStroke(sections, brush,
  { originX: 40, originY: 50, scaleX: 2, scaleY: 1.5 }, paintStyle);
assert.ok(stroke);
assert.equal(stroke.closedLoop, true);
assert.equal(stroke.velocitySensitive, false, "a generated pattern has no finger-speed signal");
assert.equal(stroke.velocityWidth, true, "Kolam supplies its per-point curve/straight width profile");
assert.equal(stroke.loopWindingX, 0);
assert.equal(stroke.loopWindingY, 0);
assert.equal(stroke.points.length, 5);
assert.deepEqual(stroke.points.map((point) => [point.x, point.y]), [
  [60, 65], [260, 65], [260, 215], [60, 215], [60, 65],
]);
assert.deepEqual(stroke.points.map((point) => point.paintDistance), [0, 200, 350, 550, 700]);
const seamWidth = stroke.points[0].velocityWidth!;
assert.ok(Math.abs(stroke.points[stroke.points.length - 1].velocityWidth! - seamWidth) < 1e-12,
  "the curve/straight width profile is continuous at the loop seam");
assert.ok(stroke.points[1].velocityWidth! > 7 && stroke.points[1].velocityWidth! < 27);
assert.ok(stroke.points[2].velocityWidth! > 27 && stroke.points[2].velocityWidth! < 47);
assert.ok(Math.abs(stroke.points[0].paintSpeed! - stroke.points[stroke.points.length - 1].paintSpeed!) < 1e-12,
  "brightness grade also meets at the loop seam");
assert.equal(stroke.points[stroke.points.length - 1].t, 1);
assert.equal(stroke.paintStyle?.jitterDistance, false, "do not add freehand jitter to Kolam geometry");
assert.equal(stroke.paintStyle?.jitterSize, false, "Kolam's already-resolved size jitter is not applied twice");
assert.equal(stroke.paintStyle?.showArrows, true);
assert.equal(stroke.opacityFade, 0.25);
assert.deepEqual(getEnsoBrushWidths(stroke), stroke.points.map((point) => point.velocityWidth),
  "Kolam widths are independent of simulated pointer speed and freehand endpoint taper");
for (const hair of createEnsoBristles(stroke)) {
  assert.ok(hair.runs.length > 0);
  const first = hair.runs[0][0], last = hair.runs[hair.runs.length - 1].at(-1)!;
  assert.ok(Math.abs(last.x - first.x - stroke.loopWindingX!) < 1e-8);
  assert.ok(Math.abs(last.y - first.y - stroke.loopWindingY!) < 1e-8,
    "both bristle-edge normals meet continuously at the closed-loop seam");
}

const windingSections = [
  { ...sections[0], startX: 10, endX: 110 },
  { ...sections[1], startX: 110, endX: 610, length: 500 },
];
const winding = buildKolamEnsoStroke(windingSections, brush,
  { originX: 0, originY: 0, scaleX: 1, scaleY: 1 }, {});
assert.ok(winding);
assert.equal(winding.loopWindingX, 600, "toroidal winding is not collapsed into a long return chord");
assert.equal(winding.points[winding.points.length - 1].x, 610);
for (const hair of createEnsoBristles(winding)) {
  const first = hair.runs[0][0], last = hair.runs[hair.runs.length - 1].at(-1)!;
  assert.ok(Math.abs(last.x - first.x - 600) < 1e-8,
    "bristle strands continue across a winding toroidal seam");
}

console.log("Kolam loop-to-Enso adapter preserves closed geometry, grades, styles, and toroidal winding.");
