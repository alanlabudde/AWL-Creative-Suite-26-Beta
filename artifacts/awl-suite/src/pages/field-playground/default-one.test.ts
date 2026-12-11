import assert from "node:assert/strict";
import { defaultOneSettings, populateDefaultOne } from "./default-one";
import { BodyPhysics, DEFAULT_PHYSICS, drawPhysics } from "./body-physics";
import { TRAIL_DEFAULTS, TrailRecorder } from "./field-trails";

for (const countSeed of [0, .4, .999]) {
  const preset = defaultOneSettings({ ...DEFAULT_PHYSICS, universalColor: "#aa3300", sizeScale: 2 }, TRAIL_DEFAULTS, () => countSeed);
  assert.equal(preset.physics.objectLimit, 8);
  assert.equal(preset.physics.objectOpacity, 85);
  assert.equal(preset.physics.paletteColors.length, 16);
  assert.equal(new Set(preset.physics.paletteColors).size, 16);
  assert.equal(preset.physics.palettePreset, "monochromatic");
  assert.equal(preset.physics.universalColorOverride, false);
  assert.equal(preset.physics.objectColorMode, "palette");
  assert.equal(preset.physics.rocketThrust, 7);
  assert.equal(preset.physics.directionRandomization, 55);
  assert.equal(preset.physics.mutualGravityStrength, 0);
  assert.equal(preset.physics.attractorsEnabled, false);
  assert.equal(preset.physics.repellersEnabled, false);
  assert.ok(preset.attractorCount >= 3 && preset.attractorCount <= 5);
  assert.equal(preset.sources.filter(source => source.strength < 0).length, 1);
  assert.equal(preset.sources.filter(source => source.strength > 0).length, preset.attractorCount);
  assert.equal(preset.trails.mode, "line");
  for (const key of ["enabled", "visible", "widthByObjectSize", "widthByMotion", "useObjectColors"] as const) assert.equal(preset.trails[key], true);
  assert.equal(preset.trails.colorMode, "speed");
  assert.equal(preset.trails.widthMode, "speed");
  assert.equal(preset.randomization.minimumSizePercent, 20);
  assert.equal(preset.randomization.maximumSizePercent, 300);
  assert.equal(preset.physics.sizeScale, 2, "unlisted settings remain unchanged");
  const physics = new BodyPhysics();
  physics.configure(preset.physics, preset.sources, "toroidal", "widescreen");
  const old = physics.add("box", .1, .2)!;
  const other = physics.add("hexagon", .3, .2)!;
  physics.connectBodies(old.id, other.id, "spring");
  let iteration = 0;
  populateDefaultOne(physics, () => (++iteration % 10) / 10);
  assert.equal(physics.shapes.length, 8);
  assert.equal(physics.parkedShapes.length, 0);
  assert.equal(physics.connectors.length, 0);
  assert.ok(physics.shapes.every(shape => shape.kind === "circle"));
  assert.ok(physics.shapes.every(shape => shape.variationScale >= .2 && shape.variationScale <= 3));
  assert.ok(physics.shapes.every(shape => shape.directionLevel === 55), "the randomized direction preset remains at 55% on each new body");
  assert.ok(physics.shapes.some(shape => shape.variationScale > 1), "300% limit reaches the actual geometry, not just its slider");
  assert.ok(physics.shapes.every(shape => preset.physics.paletteColors.includes(shape.color)));
  const beforeSizes = physics.shapes.map(shape => shape.size);
  physics.configure(preset.physics, preset.sources, "toroidal", "widescreen");
  assert.deepEqual(physics.shapes.map(shape => shape.size), beforeSizes, "React reconfiguration does not undo the randomized sizes");

  const alphas: number[] = [], stack: number[] = [];
  const ctx = {
    globalAlpha: 1, save() { stack.push(this.globalAlpha); }, restore() { this.globalAlpha = stack.pop()!; },
    scale() {}, beginPath() {}, moveTo() {}, lineTo() {}, closePath() {}, stroke() {}, setLineDash() {}, strokeRect() {},
    fill() { alphas.push(this.globalAlpha); },
  } as unknown as CanvasRenderingContext2D;
  drawPhysics(ctx, physics, 1000, 1000, false, false);
  assert.ok(alphas.length > 0 && alphas.every(alpha => Math.abs(alpha - .85) < 1e-6), "every visible object uses 85% opacity");
  assert.equal(ctx.globalAlpha, 1, "object opacity does not leak into other layers");
  // Export-scale rendering uses the same alpha as preview-scale rendering.
  alphas.length = 0;
  drawPhysics(ctx, physics, 2048, 1152, false, false, 2);
  assert.ok(alphas.every(alpha => Math.abs(alpha - .85) < 1e-6));
  physics.configure({ ...preset.physics, objectOpacity: 0 }, preset.sources, "toroidal", "widescreen");
  alphas.length = 0;
  drawPhysics(ctx, physics, 1000, 1000, false, false);
  assert.ok(alphas.every(alpha => alpha === 0));
  physics.dispose();
}

const recorder = new TrailRecorder();
recorder.marks.push({ mode: "line", id: 1, x: 20, y: 30, speed: 1, curvature: 0, objectSizeScale: 1, color: "#aa3300" });
const saved = recorder.snapshot();
recorder.marks[0].color = "#ffffff";
recorder.clear();
recorder.restore(saved);
assert.equal(recorder.marks[0].color, "#aa3300", "undo can restore a cleared trail's exact assigned colors");
saved[0].x = 0;
assert.equal(recorder.marks[0].x, 20, "restored marks do not alias history");
console.log("Default 1 settings, eight circles, full 20–300% geometry range, object opacity and trail history passed.");

{
  const physics = new BodyPhysics();
  physics.configure({ ...DEFAULT_PHYSICS, running: false }, [], "toroidal", "square");
  const a = physics.add("triangle", .3, .4, { x: 3, y: 4 })!;
  const b = physics.add("box", .6, .4, { x: -4, y: 3 })!;
  const original = physics.shapes.map(shape => ({ angle: shape.master.angle, speed: Math.hypot(shape.master.velocity.x, shape.master.velocity.y) }));
  let seed = 0;
  physics.randomizeDirections(.55, () => (++seed % 2 ? .1 : .9));
  for (let i = 0; i < physics.shapes.length; i++) {
    const shape = physics.shapes[i];
    assert.notEqual(shape.master.angle, original[i].angle);
    assert.ok(Math.abs(Math.hypot(shape.master.velocity.x, shape.master.velocity.y) - original[i].speed) < 1e-8, "heading changes preserve travel speed");
    assert.ok(shape.copies.every(copy => Math.abs(copy.body.angle - shape.master.angle) < 1e-8), "all toroidal copies share the randomized orientation");
  }
  assert.ok(a.master.angle < 0 && b.master.angle > 0, "objects get different headings");
  physics.randomizeDirections(-.55);
  for (let i = 0; i < physics.shapes.length; i++) assert.ok(Math.abs(physics.shapes[i].master.angle - original[i].angle) < 1e-8, "zero removes the applied heading spread smoothly");
  physics.dispose();
}
console.log("Universal direction randomization preserves speed, applies to every object and synchronizes seam copies.");
