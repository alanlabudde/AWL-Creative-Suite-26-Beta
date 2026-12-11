import assert from "node:assert/strict";
import Matter from "matter-js";
import { BodyPhysics, DEFAULT_PHYSICS, drawPhysics } from "./body-physics";
import { canStepThisFrame, retainFrameRemainder } from "./live-performance";
import { fuzzyCollisionScale } from "./fuzzy-packing";

assert.equal(fuzzyCollisionScale({ allowVisualOverlap: false, collisionFootprint: 5, fuzzyOverlapAllowance: 400 }), 1);
assert.equal(fuzzyCollisionScale({ allowVisualOverlap: true, collisionFootprint: 50 }), .5);
assert.equal(fuzzyCollisionScale({ allowVisualOverlap: true, collisionFootprint: 50, fuzzyOverlapAllowance: 400 }), .1);

assert.equal(canStepThisFrame(0, 100), true, "one fixed step must be allowed to make progress");
assert.equal(canStepThisFrame(1, 15), false, "don't run expensive catch-up steps before yielding");
assert.equal(canStepThisFrame(2, 0), false, "at most two fixed steps per displayed frame");
assert.ok(retainFrameRemainder(120, 1000 / 120) < 1000 / 120);

const physics = new BodyPhysics();
physics.configure({ ...DEFAULT_PHYSICS, objectLimit: 200, size: 30, mutualGravityEnabled: false, fieldStrength: 0 }, [], "toroidal", "square");
for (let i = 0; i < 200; i++) physics.add("circle", ((i % 20) + .5) / 20, (Math.floor(i / 20) + .5) / 10);
const sizes = physics.shapes.map(shape => shape.size);
for (let i = 0; i < 5; i++) physics.step();
assert.equal(physics.shapes.length, 200);
assert.deepEqual(physics.shapes.map(shape => shape.size), sizes);
assert.ok(Matter.Composite.allBodies(physics.engine.world).length < 1800, "faraway images aren't integrated");
assert.ok(physics.shapes.every(shape => shape.copies.length === 9), "artwork still wraps in all directions");
assert.ok(physics.shapes.every(shape => Number.isFinite(shape.master.position.x) && Number.isFinite(shape.master.position.y)));
for (const pair of physics.engine.pairs.list.filter(pair => pair.isActive)) {
  assert.ok(physics.shapes.some(shape => shape.master === pair.collision.parentA || shape.master === pair.collision.parentB),
    "offscreen images don't collide with other offscreen images");
}
// Restore the full neighborhood for linked graphs, without changing connections.
physics.connectBodies(physics.shapes[0].id, physics.shapes[1].id, "spring");
physics.step();
assert.ok(physics.shapes.every(shape => shape.copies.every(copy => copy.body.collisionFilter.category === 1)));
physics.dispose();

const appearance = new BodyPhysics();
appearance.configure({ ...DEFAULT_PHYSICS, directionalGradient: true, objectOpacity: 25,
  universalColorOverride: false, objectColorMode: "palette", showHeadingMarkers: false }, [], "walls", "square");
appearance.add("box", .5, .5);
let gradients = 0;
const alphas: number[] = [], stack: number[] = [];
const context = {
  globalAlpha: 1, save() { stack.push(this.globalAlpha); }, restore() { this.globalAlpha = stack.pop()!; },
  scale() {}, beginPath() {}, moveTo() {}, lineTo() {}, closePath() {}, stroke() {}, setLineDash() {},
  fill() { alphas.push(this.globalAlpha); },
  createLinearGradient() { gradients++; return { addColorStop() {} }; },
} as unknown as CanvasRenderingContext2D;
drawPhysics(context, appearance, 800, 800, false, false, 1, true);
assert.equal(gradients, 0);
assert.equal(alphas.at(-1), 1, "live simplified bodies are opaque");
drawPhysics(context, appearance, 800, 800, false, false);
assert.equal(gradients, 1, "default/JPEG drawing keeps directional coloring");
assert.equal(alphas.at(-1), .25, "final rendering keeps the chosen opacity");
assert.equal(appearance.settings.objectOpacity, 25, "preview never overwrites appearance settings");
appearance.dispose();
const fuzzy = new BodyPhysics();
fuzzy.configure({ ...DEFAULT_PHYSICS, size: 60, allowVisualOverlap: true, collisionFootprint: 50 }, [], "toroidal", "square");
const fuzzyBody = fuzzy.add("circle", .5, .5)!;
const originalVisualSize = fuzzyBody.size;
const originalWidth = fuzzyBody.master.bounds.max.x - fuzzyBody.master.bounds.min.x;
fuzzy.configure({ ...fuzzy.settings, fuzzyOverlapAllowance: 400 }, [], "toroidal", "square");
assert.equal(fuzzyBody.size, originalVisualSize);
assert.ok(Math.abs((fuzzyBody.master.bounds.max.x - fuzzyBody.master.bounds.min.x) / originalWidth - .2) < 1e-8);
assert.equal(fuzzy.settings.collisionFootprint, 50);
fuzzy.configure({ ...fuzzy.settings, allowVisualOverlap: false }, [], "toroidal", "square");
assert.equal(fuzzyBody.collisionScale, 1, "strict mode restores the full physical shape regardless of extra allowance");
fuzzy.dispose();
console.log("Bounded frames, reduced toroidal physics neighborhoods, connector fallback, and full export appearance passed.");
