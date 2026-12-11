import assert from "node:assert/strict";
import { buildShapeTypeColors } from "./body-controls";
import { BodyPhysics, DEFAULT_PHYSICS } from "./body-physics";

const kinds = ["circle", "box", "triangle"] as const;
const monochrome = buildShapeTypeColors("auto-monochrome", "organic", "#336699", kinds);
assert.equal(new Set(Object.values(monochrome)).size, 3, "each chosen type gets a distinct shade");
assert.deepEqual(monochrome, buildShapeTypeColors("auto-monochrome", "organic", "#336699", kinds));
const tibetan = buildShapeTypeColors("auto-palette", "tibetan-tapestry", "#336699", kinds);
assert.notDeepEqual(tibetan, monochrome, "palette-by-type uses the chosen preset");
const physics = new BodyPhysics();
physics.configure({
  ...DEFAULT_PHYSICS, objectColorMode: "shape", shapeColorMode: "auto-palette",
  shapeColors: { ...DEFAULT_PHYSICS.shapeColors, ...tibetan },
}, [], "toroidal", "square");
const first = physics.add("circle", .2, .2)!;
const second = physics.add("circle", .5, .5)!;
const box = physics.add("box", .8, .8)!;
assert.equal(first.color, second.color, "same type keeps the same color");
assert.equal(first.color, tibetan.circle);
assert.equal(box.color, tibetan.box);
physics.dispose();
console.log("Automatic monochrome and palette-by-type assignments passed.");
