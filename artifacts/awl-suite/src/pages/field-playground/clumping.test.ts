import assert from "node:assert/strict";
import Matter from "matter-js";
import { BodyPhysics, DEFAULT_PHYSICS } from "./body-physics";
import { clumpShapesMatch, DEFAULT_CLUMPING_SETTINGS, planClumpSizes } from "./clumping";
import type { PhysicalShape } from "./body-physics";

function shape(id: number, patch: Partial<PhysicalShape> = {}) {
  return {
    id,
    kind: "circle",
    selectionKind: "circle",
    color: "#336699",
    size: 60,
    master: { angle: 0 },
    objectGravityOverride: null,
    ...patch,
  } as PhysicalShape;
}

{
  const plan = planClumpSizes(200, 10, 2, 22);
  assert.equal(plan.groups.length, 10);
  assert.ok(plan.groups.every(size => size === 20));
}

{
  const plan = planClumpSizes(197, 10, 2, 22);
  assert.equal(plan.groups.reduce((sum, size) => sum + size, 0), 197);
  assert.ok(Math.max(...plan.groups) - Math.min(...plan.groups) <= 1);
  assert.ok(plan.groups.every(size => size >= 2 && size <= 22));
}

{
  const plan = planClumpSizes(200, 0, 2, 22, false);
  assert.equal(plan.groups.reduce((sum, size) => sum + size, 0), 200);
  assert.ok(plan.groups.every(size => size >= 2 && size <= 22));
  assert.ok(new Set(plan.groups).size > 1, "min/max mode plans varied group sizes");
}

{
  assert.deepEqual(planClumpSizes(200, 0, 2, 22).groups, []);
  const pairPlan = planClumpSizes(100, 1, 2, 200);
  assert.ok(pairPlan.groups.every(size => size === 2));
}

{
  const settings = { ...DEFAULT_CLUMPING_SETTINGS, matchBy: ["outline"] as const };
  assert.equal(clumpShapesMatch(shape(1), shape(2), settings, 100, true), true);
  assert.equal(clumpShapesMatch(shape(1), shape(2, { selectionKind: "box" }), settings, 100, true), false);
}

{
  const settings = { ...DEFAULT_CLUMPING_SETTINGS, matchBy: ["color", "rotation"] as const, matchMode: "any" as const };
  assert.equal(clumpShapesMatch(shape(1), shape(2, { color: "#ff0000", master: { angle: Math.PI } }), settings, 100, true), false);
  assert.equal(clumpShapesMatch(shape(1), shape(3, { color: "#ff0000", master: { angle: Math.PI / 12 } }), settings, 100, true), true);
}

{
  const physics = new BodyPhysics();
  physics.configure({
    ...DEFAULT_PHYSICS, fieldStrength: 0, mutualGravityEnabled: false, airDrag: 0,
    bounce: 0, size: 60, objectLimit: 3,
  }, [], "toroidal", "square");
  const a = physics.add("circle", .98, .5)!;
  const b = physics.add("circle", .02, .5)!;
  physics.configureClumping({
    ...DEFAULT_CLUMPING_SETTINGS, mode: "on", minimumSize: 2, maximumSize: 2,
    groupSizePercent: 100,
  });
  for (let frame = 0; frame < 30; frame++) physics.step();
  assert.equal(physics.stats.clumps, 1, "a sustained seam collision forms a locked clump");
  assert.equal(physics.stats.clumpedBodies, 2);

  Matter.Body.setVelocity(a.master, { x: 3, y: 0 });
  Matter.Body.setVelocity(b.master, { x: 3, y: 0 });
  for (let frame = 0; frame < 300; frame++) physics.step();
  let seamDistance = b.master.position.x - a.master.position.x;
  seamDistance -= Math.round(seamDistance / physics.width) * physics.width;
  assert.ok(Math.abs(seamDistance) < 90, "the locked shape stays together as it wraps around the torus");

  physics.configureClumping({ ...physics.clumping, mode: "continue" });
  const c = physics.add("circle", .5, .5);
  assert.ok(c);
  for (let frame = 0; frame < 30; frame++) physics.step();
  assert.equal(physics.stats.clumps, 1, "Continue keeps existing clumps without recruiting new members");
  assert.equal(physics.stats.clumpedBodies, 2);
  physics.configureClumping({ ...physics.clumping, mode: "off" });
  assert.equal(physics.stats.clumps, 0, "Off releases all clump constraints");
  Matter.Body.setPosition(a.master, { x: 480, y: 500 });
  Matter.Body.setPosition(b.master, { x: 520, y: 500 });
  physics.configureClumping({
    ...physics.clumping, mode: "on", useEqualGroupPercentage: true, groupSizePercent: 0,
  });
  for (let frame = 0; frame < 30; frame++) physics.step();
  assert.equal(physics.stats.clumps, 0, "zero percent disables group formation");
  physics.dispose();
}

{
  const physics = new BodyPhysics();
  physics.configure({
    ...DEFAULT_PHYSICS, fieldStrength: 0, mutualGravityEnabled: false, airDrag: 0,
    bounce: 0, size: 60, objectLimit: 2,
  }, [], "toroidal", "square");
  const a = physics.add("circle", .4, .5)!;
  const b = physics.add("circle", .5, .5)!;
  physics.configureClumping({ ...DEFAULT_CLUMPING_SETTINGS, mode: "on" });
  const before = Matter.Vector.magnitude(Matter.Vector.sub(b.master.position, a.master.position));
  for (let frame = 0; frame < 240; frame++) {
    physics.step();
    const distance = Matter.Vector.magnitude(Matter.Vector.sub(b.master.position, a.master.position));
    if (distance > 62) assert.equal(physics.stats.clumpedBodies, 0, "no compound exists before physical contact");
  }
  const after = Matter.Vector.magnitude(Matter.Vector.sub(b.master.position, a.master.position));
  assert.ok(after < before - 1, "contact mode attracts eligible loose shapes within range");
  assert.equal(physics.stats.clumps, 1, "a compound forms after contact, not before");
  const captured = after;
  for (let frame = 0; frame < 120; frame++) physics.step();
  assert.ok(Math.abs(Matter.Vector.magnitude(Matter.Vector.sub(b.master.position, a.master.position)) - captured) < 1e-6,
    "the formed compound keeps its captured spacing under attraction");
  physics.dispose();
}
