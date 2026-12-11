import assert from "node:assert/strict";
import Matter from "matter-js";
import { BodyPhysics, DEFAULT_PHYSICS } from "./body-physics";
import { SourceTeleporter, TELEPORT_DEFAULTS } from "./field-teleport";

const physics = new BodyPhysics();
const sources = [
  { id: 1, x: .2, y: .3, strength: .65, radius: .24 },
  { id: 2, x: .7, y: .7, strength: .65, radius: .24 },
];
physics.configure({ ...DEFAULT_PHYSICS }, sources, "toroidal", "square");
physics.add("circle", .2, .3);
physics.add("circle", .7, .7);
const teleporter = new SourceTeleporter();
const options = { ...TELEPORT_DEFAULTS, enabled: true, settleSeconds: 1, cooldownSeconds: 2 };
for (let i = 0; i < 4; i++) assert.deepEqual(teleporter.advance(physics, options, 200), []);
const jumps = teleporter.advance(physics, options, 200, () => .95);
assert.equal(jumps.length, 2, "multiple settled attractors each move");
assert.ok(jumps.every(jump => jump.reason === "settled" && jump.x === .95));
assert.ok(Math.abs(physics.shapes[0].master.position.x - 200) < 1e-8, "sources move; the physical bodies do not");
physics.sources = sources.map(source => ({ ...source, ...jumps.find(jump => jump.id === source.id) }));
for (const shape of physics.shapes) Matter.Body.setPosition(shape.master, { x: 950, y: 950 });
for (let i = 0; i < 9; i++) assert.deepEqual(teleporter.advance(physics, options, 200), [], "cooldown suppresses re-jumping");
assert.deepEqual(teleporter.advance(physics, { ...options, enabled: false }, 200), []);
physics.sources = [sources[0]];
Matter.Body.setPosition(physics.shapes[0].master, { x: 200, y: 300 });
physics.pointer.start(.5, .5, 25, physics.width, physics.height, true);
for (let i = 0; i < 8; i++) assert.deepEqual(teleporter.advance(physics, options, 200), [], "held pointers postpone teleport");
physics.release();
teleporter.clear();

// Toroidal settling recognizes the clump across the seam.
physics.sources = [{ ...sources[0], x: .99, y: .3 }];
Matter.Body.setPosition(physics.shapes[0].master, { x: 10, y: 300 });
for (let i = 0; i < 4; i++) assert.deepEqual(teleporter.advance(physics, options, 200), []);
assert.equal(teleporter.advance(physics, options, 200).length, 1);

teleporter.clear();
physics.sources = [{ ...sources[0], x: .5, y: .5, strength: -.65 }];
const body = physics.shapes[0].master;
const repellerOptions = { ...options, repellers: true, repellerPasses: 2 };
const visit = () => {
  Matter.Body.setPosition(body, { x: 600, y: 500 });
  Matter.Body.setVelocity(body, { x: -2, y: 0 });
  assert.deepEqual(teleporter.advance(physics, repellerOptions, 200), []);
  Matter.Body.setVelocity(body, { x: 2, y: 0 });
  return teleporter.advance(physics, repellerOptions, 200, () => .1);
};
assert.deepEqual(visit(), []);
// Staying near the repeller is one visit, not repeated hits every frame.
for (let i = 0; i < 10; i++) assert.deepEqual(teleporter.advance(physics, repellerOptions, 200), []);
Matter.Body.setPosition(body, { x: 900, y: 500 });
teleporter.advance(physics, repellerOptions, 200);
const repellerJump = visit();
assert.equal(repellerJump[0]?.reason, "passes");
assert.equal(repellerJump.length, 1);
physics.dispose();
console.log("Settled clusters, multiple attractors, seam distance, cooldown, interaction guard and distinct repeller deflections passed.");
