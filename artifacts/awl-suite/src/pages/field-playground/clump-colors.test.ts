import assert from "node:assert/strict";
import Matter from "matter-js";
import { clumpColor, CLUMP_FLASH_MS } from "./clump-colors";
import { BodyPhysics, DEFAULT_PHYSICS } from "./body-physics";
import { DEFAULT_CLUMPING_SETTINGS } from "./clumping";

assert.equal(clumpColor("#ff0000", .5), "#00ffff", "half a hue turn moves red to cyan");
assert.equal(clumpColor("#ff0000", .1), "#ff9900", "small hue turn remains visibly warm");
assert.equal(clumpColor("#ff0000", .5, false, "complement"), "#808080");
assert.equal(clumpColor("#ff0000", 1, false, "complement"), "#00ffff");
assert.equal(clumpColor("#123456", .1, true), "#edcba9", "flash inverts the original color");
assert.equal(clumpColor("#1234", 0), "#1234", "unaffected colors stay untouched");
assert.equal(clumpColor("#000", 0, true), "#ffffff", "short hex is supported");
assert.equal(clumpColor("#12345680", 0, true), "#edcba980", "alpha is preserved");
assert.equal(clumpColor("#ff0000", .5, false, "size-shade", 0), "#dcdcdc", "small groups are lighter");
assert.equal(clumpColor("#ff0000", .5, false, "size-shade", 1), "#323232", "large groups are darker");

const physics = new BodyPhysics();
physics.configure({
  ...DEFAULT_PHYSICS, fieldStrength: 0, mutualGravityEnabled: false, rocketThrust: 0,
  airDrag: 0, bounce: 0, size: 60, objectLimit: 4,
}, [], "toroidal", "square");
const shapes = [
  physics.add("circle", .2, .3)!, physics.add("circle", .26, .3)!,
  physics.add("circle", .6, .7)!, physics.add("circle", .66, .7)!,
];
for (const [a, b] of [[shapes[0], shapes[1]], [shapes[2], shapes[3]]]) {
  Matter.Body.setPosition(b.master, {
    x: a.master.position.x + (a.master.bounds.max.x - a.master.bounds.min.x) - .01,
    y: a.master.position.y,
  });
}
const originals = shapes.map(shape => shape.color);
physics.configureClumping({
  ...DEFAULT_CLUMPING_SETTINGS, mode: "on", minimumSize: 2, maximumSize: 2,
});
const nativeRandom = Math.random;
let sequence = 0;
try {
  Math.random = () => sequence++ === 0 ? 0 : .75;
  for (let frame = 0; frame < 10; frame++) physics.step();
} finally {
  Math.random = nativeRandom;
}
assert.equal(physics.stats.clumps, 2);
const now = Date.now();
const one = physics.clumpAppearance(shapes[0].id, now)!;
const two = physics.clumpAppearance(shapes[2].id, now)!;
assert.ok(one.flashing && two.flashing, "new clumps flash immediately");
assert.deepEqual(physics.clumpAppearance(shapes[1].id, now), one, "members share one shift");
assert.ok(one.amount >= .1 && one.amount <= 1);
assert.ok(two.amount >= .1 && two.amount <= 1);
assert.notEqual(one.amount, two.amount, "different clumps receive independently chosen shifts");
const settled = physics.clumpAppearance(shapes[0].id, now + CLUMP_FLASH_MS + 1)!;
assert.equal(settled.flashing, false, "the flash ends after a single brief interval");
assert.equal(settled.amount, one.amount, "the clump's tint remains stable");
assert.deepEqual(shapes.map(shape => shape.color), originals, "base colors and matching rules are never rewritten");
physics.configureClumping({ ...physics.clumping, colorMode: "size-shade" });
assert.equal(physics.clumpAppearance(shapes[0].id, now)?.mode, "size-shade", "color style is selectable without rebuilding groups");
physics.configureClumping({ ...physics.clumping, mode: "continue" });
assert.equal(physics.clumpAppearance(shapes[0].id, now)!.amount, one.amount, "Continue preserves the tint");
physics.configureClumping({ ...physics.clumping, mode: "off" });
for (const shape of shapes) assert.equal(physics.clumpAppearance(shape.id), null);
assert.deepEqual(shapes.map(shape => shape.color), originals, "dissolution restores original appearance");
physics.dispose();
console.log("Clump color shifts, independent group identity, single inversion flash and original-color preservation passed.");
