import assert from "node:assert/strict";
import Matter from "matter-js";
import { BodyPhysics, DEFAULT_PHYSICS } from "./body-physics";
import { drawTrailMarks, TrailRecorder, TRAIL_DEFAULTS, trailMarkColor, trailMarkWidth } from "./field-trails";

const physics = new BodyPhysics();
physics.configure({ ...DEFAULT_PHYSICS, fieldStrength: 0 }, [], "toroidal", "square");
const shape = physics.add("concave", .99, .5)!;
const recorder = new TrailRecorder();
const lineOptions = { ...TRAIL_DEFAULTS, enabled: true, mode: "line" as const, intervalMs: 60 };
Matter.Body.setPosition(shape.master, { x: physics.width * .99, y: physics.height * .5 });
recorder.advance(physics, lineOptions, 60);
Matter.Body.setPosition(shape.master, { x: physics.width * .01, y: physics.height * .5 });
recorder.advance(physics, lineOptions, 60);
assert.equal(recorder.marks.length, 2);
assert.ok(recorder.marks[1].fromX! > .98 && recorder.marks[1].x > 1,
  "shortest line through a toroidal edge uses an unwrapped endpoint, not a cross-canvas chord");

recorder.clear();
Matter.Body.setPosition(shape.master, { x: 500, y: 500 });
recorder.advance(physics, { ...lineOptions, mode: "shape" }, 60);
const imprint = recorder.marks[0];
assert.equal(imprint.mode, "shape");
assert.ok((imprint.parts?.flat().length ?? 0) >= 6, "shape impression captures actual compound vertices");

recorder.clear();
const dotOptions = { ...TRAIL_DEFAULTS, enabled: true, mode: "dots" as const, intervalMs: 60 };
for (let index = 0; index < 20_010; index++) recorder.advance(physics, dotOptions, 60);
assert.ok(recorder.marks.length <= 20_000, "trail history remains bounded");
const trimRevision = recorder.revision;
for (let index = 0; index < 20; index++) recorder.advance(physics, dotOptions, 60);
assert.equal(recorder.revision, trimRevision, "chunked trimming avoids a full redraw on every sample at capacity");
recorder.clear();
assert.equal(recorder.marks.length, 0);
assert.equal(recorder.revision, trimRevision + 1);
physics.dispose();
console.log("Dots, compound-shape impressions, toroidal lines, clear, and bounded trail history passed.");

const metricPhysics = new BodyPhysics();
metricPhysics.configure({ ...DEFAULT_PHYSICS, fieldStrength: 0 }, [], "toroidal", "square");
const tracer = metricPhysics.add("circle", .5, .5)!;
const samplePath = (curved: boolean) => {
  const recorder = new TrailRecorder();
  for (let i = 0; i <= 120; i++) {
    const angle = i * .025;
    const x = curved ? 500 + 60 * Math.cos(angle) : 500 + i * 1.5;
    const y = curved ? 500 + 60 * Math.sin(angle) : 500;
    Matter.Body.setPosition(tracer.master, { x, y });
    Matter.Body.setVelocity(tracer.master, curved ? { x: -3 * Math.sin(angle), y: 3 * Math.cos(angle) } : { x: 3, y: 0 });
    recorder.advance(metricPhysics, dotOptions, 1000 / 120);
  }
  return recorder.marks[recorder.marks.length - 1];
};
const straight = samplePath(false), bent = samplePath(true);
assert.equal(straight.curvature, 0, "straight motion has no curvature");
assert.ok(bent.curvature > .01 && bent.curvature < .025, "curve color uses path curvature, not body spin");
const metricOptions = { ...TRAIL_DEFAULTS, useObjectColors: false, lowColor: "#000000", highColor: "#ffffff" };
assert.equal(trailMarkColor({ ...straight, speed: 0 }, { ...metricOptions, colorMode: "speed" }), "rgb(0,0,0)");
assert.equal(trailMarkColor({ ...straight, speed: 12 }, { ...metricOptions, colorMode: "speed" }), "rgb(255,255,255)");
assert.notEqual(trailMarkColor(straight, { ...metricOptions, colorMode: "curvature" }),
  trailMarkColor(bent, { ...metricOptions, colorMode: "curvature" }));
const objectColored = { ...straight, mode: "dots" as const, color: "#12ab34" };
assert.equal(trailMarkColor(objectColored, { ...TRAIL_DEFAULTS, useObjectColors: true }), "#12ab34",
  "fixed-color dots and lines can follow each object's assigned color");
assert.equal(trailMarkColor(objectColored, { ...TRAIL_DEFAULTS, useObjectColors: false }), TRAIL_DEFAULTS.color,
  "the fixed trail color remains available as an alternative");
const shaded = { ...TRAIL_DEFAULTS, useObjectColors: true, colorMode: "speed" as const };
const redMark = { ...straight, color: "#cc4433" };
assert.equal(trailMarkColor({ ...redMark, speed: 0 }, shaded), "rgb(71,24,18)");
assert.equal(trailMarkColor({ ...redMark, speed: 6 }, shaded), "rgb(204,68,51)");
assert.equal(trailMarkColor({ ...redMark, speed: 12 }, shaded), "rgb(232,171,163)");
assert.notEqual(trailMarkColor({ ...redMark, speed: 6 }, shaded),
  trailMarkColor({ ...redMark, color: "#3388bb", speed: 6 }, shaded), "speed shading retains the individual object's color");
const colorSyncRecorder = new TrailRecorder();
colorSyncRecorder.advance(metricPhysics, dotOptions, 60);
tracer.color = "#12ab34";
assert.equal(colorSyncRecorder.syncObjectColors(metricPhysics), true);
assert.equal(colorSyncRecorder.marks[0].color, "#12ab34", "existing trail marks update when their object's assigned color changes");
assert.equal(colorSyncRecorder.syncObjectColors(metricPhysics), false, "unchanged colors do not trigger trail repaints");
for (const mode of ["dots", "line", "shape"] as const) {
  assert.equal(trailMarkColor({ ...straight, mode, speed: 12 }, { ...metricOptions, colorMode: "speed" }), "rgb(255,255,255)",
    "motion-based coloring overrides fixed/object color in every style");
}
const variableWidthOptions = { ...TRAIL_DEFAULTS, widthByMotion: true, minLineWidth: 1, maxLineWidth: 11 };
assert.equal(trailMarkWidth({ mode: "line", speed: 0, curvature: 0 }, variableWidthOptions), 1);
assert.equal(trailMarkWidth({ mode: "line", speed: 12, curvature: 0 }, variableWidthOptions), 11);
assert.equal(trailMarkWidth({ mode: "line", speed: 0, curvature: 0 }, {
  ...variableWidthOptions, minLineWidth: 0,
}), 0, "zero minimum allows the slowest line segments to disappear");
assert.equal(trailMarkWidth({ mode: "line", speed: 0, curvature: .01 }, {
  ...variableWidthOptions, widthMode: "curvature",
}), 4.5);
assert.equal(trailMarkWidth({ mode: "line", speed: 0, curvature: .1 }, {
  ...variableWidthOptions, widthMode: "curvature",
}), 11);
assert.equal(trailMarkWidth({ mode: "line", speed: 12, curvature: 0 }, {
  ...variableWidthOptions, widthByObjectSize: true,
}, 2), 22, "object size scales the complete motion-responsive width range");
assert.equal(trailMarkWidth({ mode: "line", speed: 0, curvature: 0 }, {
  ...variableWidthOptions, widthByObjectSize: true,
}, .5), .5, "smaller objects scale both width bounds down");
assert.equal(trailMarkWidth({ mode: "line", speed: 12, curvature: 0 }, {
  ...variableWidthOptions, widthByObjectSize: true, maxLineWidth: 77,
}, 30), 77, "size scaling respects the 77px safety cap");
assert.equal(trailMarkWidth({ mode: "dots", speed: 12, curvature: 0 }, {
  ...variableWidthOptions, widthByObjectSize: true,
}, 2), TRAIL_DEFAULTS.width, "the line-width toggle does not resize dot trails");
assert.equal(trailMarkWidth({ mode: "line", speed: 12, curvature: 0 }, TRAIL_DEFAULTS), TRAIL_DEFAULTS.width,
  "turning off motion width restores the fixed line width");
assert.equal(trailMarkWidth({ mode: "dots", speed: 12, curvature: 0 }, variableWidthOptions), TRAIL_DEFAULTS.width,
  "variable width is limited to line trails");

const sizeResponsiveOptions = {
  ...TRAIL_DEFAULTS, enabled: true, mode: "line" as const, intervalMs: 60,
  width: 4, widthByObjectSize: true,
};
const sizeResponsiveRecorder = new TrailRecorder();
Matter.Body.setPosition(tracer.master, { x: 500, y: 500 });
Matter.Body.setVelocity(tracer.master, { x: 3, y: 0 });
sizeResponsiveRecorder.advance(metricPhysics, sizeResponsiveOptions, 60);
Matter.Body.setPosition(tracer.master, { x: 510, y: 500 });
sizeResponsiveRecorder.advance(metricPhysics, sizeResponsiveOptions, 60);
assert.equal(sizeResponsiveRecorder.marks[1].objectSizeScale, 1);
const renderedWidths: number[] = [];
const trailContext = {
  lineWidth: 1,
  save() {}, restore() {}, beginPath() {}, moveTo() {}, lineTo() {},
  stroke() { renderedWidths.push(this.lineWidth); },
} as unknown as CanvasRenderingContext2D;
drawTrailMarks(trailContext, metricPhysics, sizeResponsiveRecorder.marks, 1000, 1000, sizeResponsiveOptions, 1);
assert.equal(renderedWidths.at(-1), 4);
metricPhysics.configure({ ...metricPhysics.settings, sizeScale: 2 }, [], "toroidal", "square");
renderedWidths.length = 0;
drawTrailMarks(trailContext, metricPhysics, sizeResponsiveRecorder.marks, 1000, 1000, sizeResponsiveOptions, 1);
assert.equal(renderedWidths.at(-1), 8, "existing trail marks redraw at the object's current universal size");
metricPhysics.selectedId = tracer.id;
metricPhysics.removeSelected();
renderedWidths.length = 0;
drawTrailMarks(trailContext, metricPhysics, sizeResponsiveRecorder.marks, 1000, 1000, sizeResponsiveOptions, 1);
assert.equal(renderedWidths.at(-1), 4, "marks keep their recorded size factor after their object is removed");
metricPhysics.dispose();
console.log("Speed and curvature coloring and variable line-width mapping passed.");
