import assert from "node:assert/strict";
import { BodyPhysics, DEFAULT_PHYSICS } from "./body-physics";
import { tibetanLoveSettings } from "./playground-presets";

const preset = tibetanLoveSettings({ ...DEFAULT_PHYSICS, universalColor: "#123456" });
assert.equal(preset.objectLimit, 184);
assert.equal(preset.sizeScale, 2.9);
assert.equal(preset.bodyOutlineWidth, 0);
assert.equal(preset.objectOpacity, 80);
assert.equal(preset.universalObjectGravity, -95);
assert.equal(preset.allowVisualOverlap, true);
assert.equal(preset.collisionFootprint, 50);
assert.equal(preset.showCollisionFill, true);
assert.equal(preset.collisionFillMode, "complementary");
assert.equal(preset.showDecorativeInnerFill, true);
assert.equal(preset.decorativeInnerSize, 50);
assert.equal(preset.decorativeInnerOpacity, 50);
assert.equal(preset.decorativeInnerFillMode, "complementary-light");
assert.equal(preset.objectColorMode, "palette");
assert.equal(preset.palettePreset, "tibetan-tapestry");
assert.equal(preset.paletteSize, 16);
assert.equal(preset.paletteColors.length, 16);
assert.equal(preset.directionalGradient, true);
assert.equal(preset.showHeadingMarkers, false);
assert.equal(preset.running, DEFAULT_PHYSICS.running, "preset preserves the current run/pause state");

const physics = new BodyPhysics();
physics.configure({ ...preset, objectLimit: 1 }, [], "walls", "square");
const shape = physics.add("circle", .5, .5)!;
assert.ok(shape);
physics.setSelectedSizeScale(shape.id, 3.6);
physics.setObjectColorOverride(shape.id, "#000000");
physics.setSelectedColorOverride(shape.id, "#ffffff");
physics.setSelectedObjectStyle(shape.id, {
  bodyOutlineWidth: 99,
  headingMarkerWidth: 99,
  showHeadingMarkers: true,
});
physics.setSelectedOpacity(shape.id, 25);
physics.applyUniversalVisualPreset();
assert.equal(shape.sizeScaleOverride, 1, "preset size resets individual scale overrides");
assert.ok(Math.abs(shape.size - shape.baseSize * preset.sizeScale * shape.variationScale) < 1e-8);
assert.equal(shape.colorOverride, null);
assert.equal(shape.selectedColorOverride, null);
assert.equal(shape.outlineWidthOverride, null);
assert.equal(shape.showHeadingOverride, null);
assert.equal(shape.opacityOverride, null);
assert.ok(preset.paletteColors.includes(shape.assignedColor), "preset reapplies a Tibetan palette color");
physics.dispose();
console.log("Tibetan Love preset settings passed.");
