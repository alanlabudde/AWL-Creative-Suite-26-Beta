import assert from "node:assert/strict";
import { captureVisibleContourSource, createContourOverlay } from "./contour-overlay";

const overlay = createContourOverlay({
  segments: new Float32Array([0.5, 0.5, 0.6, 0.5, 0]),
}, {
  aspect: "widescreen",
  model: "potential",
  showRings: true,
  softMinThirdArc: false,
  softMinFourthArc: false,
  ringColor: "#39ff75",
  ringLineWidth: 2,
  opacity: 100,
  overlayOpacity: 100,
  blend: "source-over",
}, {
  centerX: 10,
  centerY: -3,
  scale: 100,
  aspect: "widescreen",
});

assert.ok(overlay);
assert.equal(overlay.points.length, 8);
assert.equal(overlay.points[3], 1, "each segment begins a fresh overlay path");
assert.equal(overlay.points[7], 0);
assert.ok(Math.abs(overlay.points[1] - 10) < 1e-6);
assert.ok(Math.abs(overlay.points[2] + 3) < 1e-6);
assert.ok(Math.abs(overlay.points[5] - (10 + 0.1 * 700 * 16 / 9 / 100)) < 1e-5);
assert.equal(overlay.color, "#39ff75");

const viewportSource = captureVisibleContourSource("Viewport example", [{
  vertices: [{ x: -1, y: 1 }, { x: 2, y: 1 }, { x: 2, y: 3 }, { x: -1, y: 3 }],
}], point => ({ ...point, visible: true }), 4, 4);
assert.deepEqual(viewportSource.polygons[0].vertices, [{ x: 2, y: 1 }, { x: 2, y: 3 }],
  "off-screen vertices must not enter an applied snapshot");
assert.equal(viewportSource.polygons[0].clipVertices?.length, 4,
  "clipping retains the real tile outline, not an invented edge joining filtered vertices");

console.log("Contour overlay coordinate mapping test passed");
