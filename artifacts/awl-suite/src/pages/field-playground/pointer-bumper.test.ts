import assert from "node:assert/strict";
import Matter from "matter-js";
import { BodyPhysics, DEFAULT_PHYSICS } from "./body-physics";

function impact(bounce: number, seam = false) {
  const physics = new BodyPhysics();
  physics.configure({ ...DEFAULT_PHYSICS, fieldStrength: 0, airDrag: 0, size: 40, pointerBounce: bounce, bounce: .95 }, [], "toroidal", "square");
  const body = physics.add("circle", seam ? .08 : .38, .5, { x: seam ? -4 : 4, y: 0 })!;
  physics.pointer.start(seam ? .99 : .5, .5, 30, physics.width, physics.height, true);
  assert.equal(physics.shapes.length, 1, "the held pointer never becomes a real object");
  assert.equal(Matter.Composite.allBodies(physics.engine.world).length, 18, "one body and one bumper each have 9 periodic copies");
  for (let i = 0; i < 60; i++) physics.step();
  const vx = Matter.Body.getVelocity(body.master).x;
  const pose = physics.pointer.point!;
  assert.equal(pose.radius, 30);
  physics.release();
  assert.equal(physics.pointer.point, null);
  assert.equal(Matter.Composite.allBodies(physics.engine.world).length, 9, "release removes every bumper collider");
  assert.ok(physics.grab(body.master.position.x / physics.width, body.master.position.y / physics.height),
    "the moving body remains grabbable after a bounce");
  physics.release();
  physics.dispose();
  return vx;
}
const soft = impact(0), lively = impact(1), seam = impact(1, true);
assert.ok(lively < -2, `normal incoming body should reverse at a held pointer: ${lively}`);
assert.ok(Math.abs(soft) < Math.abs(lively) * .4, `zero-bounce slider should soften impact even when body restitution is high: ${soft} / ${lively}`);
assert.ok(seam > 2, `held pointer must bounce a body across a toroidal seam: ${seam}`);
const physics = new BodyPhysics();
physics.pointer.start(.2, .2, 30, physics.width, physics.height, true);
physics.pointer.move(.8, .9, physics.width, physics.height, true);
assert.equal(physics.pointer.point?.x, .8);
physics.configure({ ...DEFAULT_PHYSICS, pointerBumper: false }, [], "toroidal", "square");
assert.equal(physics.pointer.point, null);
physics.dispose();
console.log("Held-pointer collisions, actual restitution range, toroidal seams, cleanup and re-grabbing passed.");
