import assert from "node:assert/strict";
import Matter from "matter-js";
import { BodyPhysics, DEFAULT_PHYSICS } from "./body-physics";

function lab(toroidal = false, solid = false) {
  const p = new BodyPhysics();
  p.configure({ ...DEFAULT_PHYSICS, solidConnectors: solid, mutualGravityEnabled: false,
    fieldStrength: 0, size: 40, airDrag: .005, running: false }, [],
  toroidal ? "toroidal" : "walls", "square");
  return p;
}
const distance = (p: BodyPhysics) => {
  const { a, b } = p.connectorEndpoints(p.connectors[0])!;
  return Math.hypot(b.x - a.x, b.y - a.y);
};

// Frozen spring edits must stretch only the grabbed rigid island, not translate
// both ends. Running the engine then pulls the other end with a measurable lag.
for (const solid of [false, true]) {
  const p = lab(false, solid);
  const a = p.add("circle", .25, .5)!, b = p.add("circle", .55, .5)!;
  const spring = p.connectBodies(a.id, b.id, "spring")!;
  assert.ok(spring.stiffness < .01, "spring starts soft enough to see a lag");
  p.grab(.25, .5);
  p.moveGrab(.12, .5);
  assert.ok(Math.abs(b.master.position.x - 550) < .001, "paused drag does not teleport the other end");
  assert.ok(distance(p) > spring.restLength + 100);
  p.release();
  const stretched = distance(p);
  p.configure({ ...p.settings, running: true }, [], "walls", "square");
  for (let i = 0; i < 100; i++) p.step();
  assert.ok(distance(p) < stretched - 30, "spring pulls the ends back together after release");
  assert.ok(Number.isFinite(b.master.position.x));
  p.dispose();
}

// Crossing the half-tile threshold must not change a chosen link route.
// Crossing the actual boundary updates that route without reversing it.
for (const solid of [false, true]) {
  const p = lab(true, solid);
  const a = p.add("circle", .8, .5)!, b = p.add("circle", .2, .5)!;
  const link = p.connectBodies(a.id, b.id, "spring")!;
  assert.equal(link.wrapX, 1);
  p.grab(.8, .5);
  for (const x of [.7, .6, .5]) p.moveGrab(x, .5);
  let ends = p.connectorEndpoints(link)!;
  assert.ok(ends.b.x > ends.a.x, "direction is preserved past the shortest-route threshold");
  assert.ok(distance(p) > 690);
  for (const x of [.4, .3, .2, .1, -.02]) p.moveGrab(x, .5);
  ends = p.connectorEndpoints(link)!;
  assert.ok(Math.abs((ends.b.x - ends.a.x) - 1220) < .1, "route survives a left-edge crossing");
  p.release();
  const snapshot = p.snapshotScene();
  const restored = lab(true, solid);
  restored.restoreScene(snapshot);
  assert.ok(Math.abs(distance(restored) - distance(p)) < .1, "undo snapshots preserve winding");
  p.dispose(); restored.dispose();
}

// Native Matter collisions: unrelated bodies hit solid links; endpoint bodies
// still collide with one another normally, but never with their own link.
for (const mode of ["strut", "spring"] as const) {
  const p = lab(false, true);
  const a = p.add("circle", .25, .5)!, b = p.add("circle", .75, .5)!;
  const link = p.connectBodies(a.id, b.id, mode)!;
  assert.ok(link.solidParts.length > 0);
  for (const part of link.solidParts) {
    assert.equal(Matter.Detector.canCollide(part.body.collisionFilter, a.master.collisionFilter), false);
    assert.equal(Matter.Detector.canCollide(part.body.collisionFilter, b.master.collisionFilter), false);
  }
  assert.equal(Matter.Detector.canCollide(a.master.collisionFilter, b.master.collisionFilter), true);
  const target = link.solidParts[Math.floor(link.solidParts.length / 2)].body.position.x;
  const incoming = p.add("circle", target / p.width, .35, { x: 0, y: 5 })!;
  let hit = false;
  Matter.Events.on(p.engine, "collisionStart", event => {
    if (event.pairs.some(pair => (pair.bodyA === incoming.master || pair.bodyB === incoming.master)
      && link.solidParts.some(part => part.body === pair.bodyA || part.body === pair.bodyB))) hit = true;
  });
  p.configure({ ...p.settings, running: true }, [], "walls", "square");
  for (let i = 0; i < 100; i++) p.step();
  assert.ok(hit, `${mode} collided with an unrelated moving body`);
  const before = Matter.Composite.allBodies(p.engine.world).length;
  p.configure({ ...p.settings, solidConnectors: false }, [], "walls", "square");
  assert.equal(link.solidParts.length, 0);
  assert.ok(Matter.Composite.allBodies(p.engine.world).length < before);
  p.configure({ ...p.settings, solidConnectors: true }, [], "walls", "square");
  assert.ok(link.solidParts.length > 0);
  p.removeConnector(link.id);
  assert.equal(Matter.Composite.allConstraints(p.engine.world).length, 0, "deleting a link removes all joints");
  p.dispose();
}
console.log("Spring stretch/recoil, solid collision toggles, endpoint exclusions and continuous torus routes passed.");

// A moving dumbbell crosses horizontal and vertical seams repeatedly. Its
// directed endpoint vector stays unchanged instead of reversing at an edge.
for (const solid of [false, true]) {
  for (const vertical of [false, true]) {
    const p = lab(true, solid);
    p.configure({ ...p.settings, running: true, airDrag: 0 }, [], "toroidal", "square");
    const a = p.add("circle", vertical ? .5 : .9, vertical ? .9 : .5, { x: vertical ? 0 : 5, y: vertical ? 5 : 0 })!;
    const b = p.add("circle", vertical ? .5 : .1, vertical ? .1 : .5, { x: vertical ? 0 : 5, y: vertical ? 5 : 0 })!;
    const link = p.connectBodies(a.id, b.id, "strut")!;
    for (let i = 0; i < 900; i++) {
      p.step();
      const { a: from, b: to } = p.connectorEndpoints(link)!;
      const directedLength = vertical ? to.y - from.y : to.x - from.x;
      assert.ok(directedLength > 170 && directedLength < 230, `a ${solid ? "solid" : "non-solid"} dumbbell kept its route across repeated seams`);
    }
    p.dispose();
  }
}

// A third body must hit the translated portion of a solid link at a torus
// edge, not pass through simply because the authoritative bar lies outside.
{
  const p = lab(true, true);
  const a = p.add("circle", .85, .5)!, b = p.add("circle", .15, .5)!;
  const link = p.connectBodies(a.id, b.id, "strut")!;
  const incoming = p.add("circle", .99, .35, { x: 0, y: 5 })!;
  let collided = false;
  Matter.Events.on(p.engine, "collisionStart", event => {
    if (event.pairs.some(pair =>
      incoming.copies.some(copy => copy.body === pair.bodyA || copy.body === pair.bodyB)
      && link.solidParts.some(part => part.body === pair.bodyA || part.body === pair.bodyB))) collided = true;
  });
  for (let i = 0; i < 100; i++) p.step();
  assert.ok(collided, "the translated solid bar collided at the tile edge");
  p.dispose();
}
console.log("Repeated two-axis dumbbell seam crossings and seam-side solid collisions passed.");
