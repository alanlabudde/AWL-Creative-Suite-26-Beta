import assert from "node:assert/strict";
import Matter from "matter-js";
import { BodyPhysics, DEFAULT_PHYSICS } from "./body-physics";
import { DEFAULT_CLUMPING_SETTINGS } from "./clumping";
import { RigidClump } from "./rigid-clump";
import { DEFAULT_SWISS_CROSS_CURVE, getBezierSourceOutline } from "./body-shape-curves";

const { Body, Composite, Vector } = Matter;
const settings = {
  ...DEFAULT_PHYSICS, fieldStrength: 0, mutualGravityEnabled: false,
  rocketThrust: 0, airDrag: 0, bounce: .9, size: 60, objectLimit: 6,
};
function unit() {
  const physics = new BodyPhysics();
  physics.configure(settings, [], "toroidal", "square");
  return physics;
}
function compound(physics: BodyPhysics) {
  const body = Composite.allBodies(physics.engine.world).find(body => body.label === "Rigid clump");
  assert.ok(body, "touching group must have a single authoritative compound collider");
  return body;
}
function distance(physics: BodyPhysics, a: Matter.Body, b: Matter.Body) {
  let dx = a.position.x - b.position.x, dy = a.position.y - b.position.y;
  dx -= Math.round(dx / physics.width) * physics.width;
  dy -= Math.round(dy / physics.height) * physics.height;
  return Math.hypot(dx, dy);
}

// Direct conversion preserves member poses and creates an efficient fused outline.
{
  const physics = unit();
  const a = physics.add("circle", .4, .5)!;
  const b = physics.add("circle", .46, .5)!;
  const positions = [a, b].map(shape => ({ ...shape.master.position }));
  const vertices = [a, b].map(shape => shape.master.vertices.map(vertex => ({ ...vertex })));
  const rigid = new RigidClump([
    { shape: a, ...{ x: a.master.position.x, y: a.master.position.y } },
    { shape: b, ...{ x: b.master.position.x, y: b.master.position.y } },
  ], physics.width, physics.height, true, 2);
  rigid.syncMembers();
  for (let i = 0; i < 2; i++) {
    const shape = [a, b][i];
    assert.ok(Vector.magnitude(Vector.sub(shape.master.position, positions[i])) < 1e-8);
    assert.equal(shape.master.vertices.length, vertices[i].length);
    for (let j = 0; j < shape.master.vertices.length; j++) {
      assert.ok(Vector.magnitude(Vector.sub(shape.master.vertices[j], vertices[i][j])) < 1e-8,
        "conversion must not translate or redraw the member");
    }
  }
  const unionArea = rigid.master.parts.slice(1).reduce((sum, part) => sum + part.area, 0);
  assert.ok(unionArea > (a.master.area + b.master.area) * .98
    && unionArea < a.master.area + b.master.area,
  "fused collision pieces represent the union rather than a hull or duplicated overlap");
  assert.ok(rigid.master.parts.length < 8, "convex decomposition keeps a two-circle clump inexpensive");
  for (const image of rigid.images) {
    assert.equal(image.body.parts.length, rigid.master.parts.length, "periodic copies use the fused outline");
    for (const part of image.body.parts.slice(1)) {
      assert.equal(part.restitution, a.master.restitution, "each collision piece keeps its material response");
      assert.equal(part.friction, a.master.friction);
    }
  }
  physics.dispose();
}

// Dense curved contact patches use cleaned outlines so the polygon sweep-line
// can close every output ring instead of throwing during cluster formation.
{
  const cases = [
    { kind: "circle" as const, variation: 1000, seed: 7 },
    { kind: "concave" as const, variation: 0, seed: 1 },
  ];
  for (const testCase of cases) {
    const physics = new BodyPhysics();
    physics.configure({ ...settings, sizeScale: 1.5, objectLimit: 12 }, [], "walls", "square");
    const curveSettings = {
      ...DEFAULT_SWISS_CROSS_CURVE,
      cornerRadius: 400,
      variation: testCase.variation,
      seed: testCase.seed,
      detail: 64,
      sourceOutline: getBezierSourceOutline(testCase.kind),
    };
    const positions = [
      [300, 300], [390, 300], [480, 300],
      [300, 390], [390, 390], [480, 390],
      [300, 480], [390, 480], [480, 480],
    ];
    const members = positions.map(([x, y], index) => {
      const shape = physics.add(
        testCase.kind, x / physics.width, y / physics.height, { x: 0, y: 0 }, 1, undefined,
        { skipFitCheck: true, curveSettings },
      )!;
      Body.setAngle(shape.master, index % 4 * Math.PI / 4);
      return { shape, x: shape.master.position.x, y: shape.master.position.y };
    });
    const rigid = new RigidClump(members, physics.width, physics.height, false, 2);
    assert.equal(rigid.outlineFusionFallback, false,
      `${testCase.kind} cluster should recover a clean fused outline after snapping tiny edges`);
    assert.equal(rigid.members.length, positions.length);
    assert.ok(rigid.master.parts.length > 1, "curved members remain one usable compound body");
    physics.dispose();
  }
}

// Large groups skip the expensive polygon union while keeping one compound
// Matter body. A malformed outline is contained and reported instead of
// escaping through the animation loop.
{
  const physics = new BodyPhysics();
  physics.configure({ ...settings, objectLimit: 184 }, [], "walls", "square");
  const members = Array.from({ length: 184 }, (_, index) => {
    const x = 40 + (index % 18) * 52;
    const y = 40 + Math.floor(index / 18) * 52;
    const shape = physics.add("circle", x / physics.width, y / physics.height, undefined, 1, undefined,
      { skipFitCheck: true });
    assert.ok(shape);
    return { shape, x: shape.master.position.x, y: shape.master.position.y };
  });
  const large = new RigidClump(members, physics.width, physics.height, false, 2);
  assert.equal(large.outlineFusionFallback, true, "large unions use the responsive member-outline path");
  assert.ok(large.master.parts.length <= 185, "the scene remains one compound rather than multiplying bodies");

  const [a, b] = members.map(member => member.shape);
  for (const shape of [a, b]) {
    shape.master.parts = [shape.master];
    shape.master.vertices = [];
  }
  const internals = physics as unknown as {
    clumpGroups: Map<number, unknown>;
    clumpByBody: Map<number, number>;
    rebuildClumpConstraints: () => void;
  };
  internals.clumpGroups.set(1, {
    id: 1, rootId: a.id, members: [a.id, b.id], targetSize: 2, state: "locked",
    offsets: new Map([[a.id, { x: 0, y: 0 }], [b.id, { x: 0, y: 0 }]]),
    links: [], constraints: [], colorShift: 0, formedAt: 0, lastGrowthStep: 0,
  });
  internals.clumpByBody.set(a.id, 1);
  internals.clumpByBody.set(b.id, 1);
  assert.doesNotThrow(() => internals.rebuildClumpConstraints());
  assert.equal(physics.stats.clumpBuildFailures, 1);
  assert.match(physics.stats.clumpBuildWarning ?? "", /members are still present/);
  physics.dispose();
}

// A concave union keeps its real opening while blocking its inner edge.
{
  const physics = unit();
  const members = [
    physics.add("square", .4, .4)!,
    physics.add("square", .45, .45)!,
    physics.add("square", .5, .4)!,
  ];
  const poses = [[400, 400], [450, 450], [500, 400]];
  members.forEach((shape, index) => Body.setPosition(shape.master, { x: poses[index][0], y: poses[index][1] }));
  const rigid = new RigidClump(members.map(shape => ({
    shape, x: shape.master.position.x, y: shape.master.position.y,
  })), physics.width, physics.height, false, 2);
  const insideNotch = Matter.Bodies.circle(450, 390, 8);
  const atNotchFloor = Matter.Bodies.circle(450, 415, 8);
  assert.equal(Matter.Query.collides(insideNotch, [rigid.master]).length, 0,
    "open concave space stays passable");
  assert.ok(Matter.Query.collides(atNotchFloor, [rigid.master]).length > 0,
    "the concave inner edge blocks an outside body");
  physics.dispose();
}

// Size drags keep the current compound alive, then rebuild it once on commit.
{
  const physics = new BodyPhysics();
  physics.configure({ ...settings, objectLimit: 2, size: 60 }, [], "toroidal", "square");
  const a = physics.add("circle", .4, .5)!;
  const b = physics.add("circle", .4599, .5)!;
  const originalColors = [a.assignedColor, b.assignedColor];
  physics.configureClumping({
    ...DEFAULT_CLUMPING_SETTINGS, mode: "on", minimumSize: 2, maximumSize: 2,
  });
  for (let frame = 0; frame < 30; frame++) physics.step();
  const original = compound(physics);
  physics.setDeferRigidClumpRebuild(true);
  for (const sizeScale of [1.1, 1.2, 1.3, 1.4]) {
    physics.configure({ ...physics.settings, sizeScale }, [], "toroidal", "square");
    assert.equal(compound(physics).id, original.id, "slider updates must not rebuild the fused outline mid-drag");
  }
  physics.setDeferRigidClumpRebuild(false);
  assert.notEqual(compound(physics).id, original.id, "commit rebuilds the compound using the final sizes");
  assert.equal(physics.stats.clumpedBodies, 2);
  physics.configureClumping({ ...physics.clumping, mode: "off" });
  assert.equal(physics.clumpAppearance(a.id), null);
  assert.deepEqual([a.assignedColor, b.assignedColor], originalColors,
    "turning clumping off restores original assigned colors");
  physics.dispose();
}

// A maximum of 22 is per group: a larger touching population keeps forming
// additional groups instead of leaving connected objects as singles.
{
  const physics = new BodyPhysics();
  physics.configure({
    ...settings, objectLimit: 40, size: 60, airDrag: 0, bounce: 0, directionRandomization: 0,
  }, [], "toroidal", "square");
  const shapes = Array.from({ length: 30 }, (_, index) => {
    const column = index % 6, row = Math.floor(index / 6);
    return physics.add("circle",
      (220 + column * 59.9) / physics.width,
      (250 + row * 59.9) / physics.height)!;
  });
  physics.configureClumping({
    ...DEFAULT_CLUMPING_SETTINGS, mode: "on", minimumSize: 2, maximumSize: 22,
  });
  for (let frame = 0; frame < 1200; frame++) physics.step();
  assert.equal(physics.stats.clumpedBodies, shapes.length,
    "connected bodies should fill the planned groups instead of leaving avoidable loose objects");
  const clumpGroups = (physics as unknown as { clumpGroups: Map<number, { members: number[] }> }).clumpGroups;
  assert.ok(clumpGroups.size >= 2 && clumpGroups.size <= 3,
    "thirty objects must form multiple bounded groups rather than one oversized clump");
  assert.ok(Array.from(clumpGroups.values()).every(group => group.members.length <= 22),
    "the maximum applies to each group independently");
  physics.dispose();
}

// Barely touching objects lock automatically, including partial growing groups.
// Distances must stay fixed under spin, external forces, dragging and wrapping.
{
  const physics = unit();
  const a = physics.add("circle", .98, .5)!;
  const b = physics.add("circle", .04, .5)!;
  const span = a.master.bounds.max.x - a.master.bounds.min.x;
  Body.setPosition(b.master, { x: (980 + span - .01) % physics.width, y: 500 });
  const initial = distance(physics, a.master, b.master);
  physics.configureClumping({
    ...DEFAULT_CLUMPING_SETTINGS, mode: "on", minimumSize: 2, maximumSize: 2,
  });
  for (let i = 0; i < 10; i++) physics.step();
  assert.equal(physics.stats.clumps, 1);
  let collider = compound(physics);
  for (const shape of [a, b]) for (const copy of shape.copies) {
    assert.ok(!Composite.allBodies(physics.engine.world).includes(copy.body),
      "members must not remain independent solver bodies");
  }
  const captured = distance(physics, a.master, b.master);
  assert.ok(captured >= initial - .05, "locking cannot condense the initial contact arrangement");
  Body.setVelocity(collider, { x: 4, y: 1 });
  Body.setAngularVelocity(collider, .025);
  for (let i = 0; i < 500; i++) {
    physics.step();
    assert.ok(Math.abs(distance(physics, a.master, b.master) - captured) < 1e-6,
      "one rigid clump must preserve spacing exactly, with no jitter or condensation");
  }
  // A fused clump participates once as a gravity body with the universal setting.
  physics.configure({
    ...physics.settings, mutualGravityEnabled: true, mutualGravityStrength: 4,
    universalObjectGravity: 400, airDrag: 0,
  }, [], "toroidal", "square");
  Body.setPosition(collider, { x: 400, y: 500 });
  Body.setVelocity(collider, { x: 0, y: 0 });
  Body.setAngularVelocity(collider, 0);
  const outsider = physics.add("circle", .65, .5)!;
  Body.setPosition(outsider.master, { x: 650, y: 500 });
  Body.setVelocity(outsider.master, { x: 0, y: 0 });
  for (let i = 0; i < 10; i++) physics.step();
  assert.ok(Body.getVelocity(outsider.master).x < 0,
    "universal attraction pulls a free object toward the fused clump");
  physics.configure({
    ...physics.settings, mutualGravityStrength: -4,
  }, [], "toroidal", "square");
  Body.setVelocity(collider, { x: 0, y: 0 });
  Body.setVelocity(outsider.master, { x: 0, y: 0 });
  const beforeRepulsionDx = collider.position.x - outsider.master.position.x;
  for (let i = 0; i < 10; i++) physics.step();
  assert.ok(Body.getVelocity(outsider.master).x * beforeRepulsionDx < 0,
    "universal repulsion pushes a free object away from the fused clump");

  physics.configure({ ...physics.settings, running: false }, [], "toroidal", "square");
  assert.ok(physics.grab(a.master.position.x / physics.width, a.master.position.y / physics.height));
  physics.moveGrab(.25, .25);
  assert.ok(Math.abs(distance(physics, a.master, b.master) - captured) < 1e-6);
  physics.release();
  physics.configure({ ...physics.settings, running: true }, [], "toroidal", "square");
  physics.configureClumping({ ...physics.clumping, mode: "continue" });
  collider = compound(physics);
  assert.ok(collider.restitution > .8, "compound retains the bouncy material setting");
  physics.configureClumping({ ...physics.clumping, mode: "off" });
  assert.equal(Composite.allBodies(physics.engine.world).filter(body => body.label.startsWith("Rigid clump")).length, 0);
  assert.ok(Composite.allBodies(physics.engine.world).includes(a.master), "Off restores independent bodies");
  physics.dispose();
}

// Three members form an irregular arrangement rather than collapsing into a
// tight ball; the partial group is already one fused collider while it grows.
{
  const physics = unit();
  const a = physics.add("circle", .4, .5)!;
  const b = physics.add("circle", .46, .5)!;
  const c = physics.add("circle", .8, .8)!;
  const span = a.master.bounds.max.x - a.master.bounds.min.x;
  Body.setPosition(b.master, { x: a.master.position.x + span - .01, y: 500 });
  physics.configureClumping({
    ...DEFAULT_CLUMPING_SETTINGS, mode: "on", minimumSize: 3, maximumSize: 3,
  });
  for (let i = 0; i < 10; i++) physics.step();
  assert.equal(physics.stats.formingClumps, 1);
  const partial = compound(physics);
  assert.ok(partial.parts.length > 1, "the growing group already uses one fused compound collider");
  assert.ok(!Composite.allBodies(physics.engine.world).includes(a.master)
    && !Composite.allBodies(physics.engine.world).includes(b.master),
  "member solver bodies are detached while the compound is active");
  const height = b.master.bounds.max.y - b.master.bounds.min.y;
  Body.setPosition(c.master, { x: b.master.position.x, y: b.master.position.y + height - .01 });
  for (let i = 0; i < 15; i++) physics.step();
  assert.equal(physics.stats.clumpedBodies, 3, "compound contacts can recruit a third member");
  assert.equal(physics.stats.clumps, 1);
  const ab = distance(physics, a.master, b.master), ac = distance(physics, a.master, c.master);
  const collider = compound(physics);
  assert.equal(collider.parts.length, 4);
  Body.setAngularVelocity(collider, .02);
  for (let i = 0; i < 150; i++) physics.step();
  assert.ok(Math.abs(distance(physics, a.master, b.master) - ab) < 1e-6);
  assert.ok(Math.abs(distance(physics, a.master, c.master) - ac) < 1e-6);
  physics.setSelectedSizeScale(a.id, .75);
  for (let i = 0; i < 10; i++) physics.step();
  assert.ok(physics.shapes.every(shape => Number.isFinite(shape.master.position.x)));
  assert.equal(physics.stats.clumps, 1, "editing a member rebuilds its compound");
  physics.dispose();
}

// Collision response acts on the aggregate, without changing member spacing.
{
  const physics = unit();
  const a = physics.add("circle", .4, .5)!;
  const b = physics.add("circle", .46, .5)!;
  const span = a.master.bounds.max.x - a.master.bounds.min.x;
  Body.setPosition(b.master, { x: a.master.position.x + span - .01, y: 500 });
  physics.configureClumping({ ...DEFAULT_CLUMPING_SETTINGS, mode: "on", maximumSize: 2 });
  for (let i = 0; i < 10; i++) physics.step();
  const initialDistance = distance(physics, a.master, b.master);
  physics.configureClumping({ ...physics.clumping, mode: "continue" });
  const c = physics.add("circle", .65, .5)!;
  Body.setVelocity(c.master, { x: -5, y: 0 });
  let movedAsGroup = false;
  for (let i = 0; i < 100; i++) {
    physics.step();
    movedAsGroup ||= Math.abs(Body.getVelocity(compound(physics)).x) > .1;
    assert.ok(Math.abs(distance(physics, a.master, b.master) - initialDistance) < 1e-6);
  }
  assert.ok(movedAsGroup, "an outside collision must push the whole clump");
  const connector = physics.connectBodies(a.id, c.id, "spring")!;
  assert.ok(connector);
  assert.ok(connector.constraints.some(link => link.bodyA === compound(physics)
    || link.bodyB === compound(physics)), "existing connector tools attach to the aggregate, not detached artwork");
  assert.ok(physics.grab(a.master.position.x / physics.width, a.master.position.y / physics.height));
  physics.moveGrab(.25, .4);
  for (let i = 0; i < 30; i++) {
    physics.step();
    assert.ok(Math.abs(distance(physics, a.master, b.master) - initialDistance) < 1e-6,
      "dragging one end cannot pull a clump apart");
  }
  physics.release();
  physics.dispose();
}

// Reject a deep overlap instead of freezing a condensed pile.
{
  const physics = unit();
  const a = physics.add("circle", .5, .5)!;
  const b = physics.add("circle", .5, .5)!;
  physics.configureClumping({ ...DEFAULT_CLUMPING_SETTINGS, mode: "on", maximumSize: 2 });
  physics.step();
  assert.equal(physics.stats.clumpedBodies, 0, "deep penetration is not a touching candidate");
  assert.ok(Number.isFinite(distance(physics, a.master, b.master)));
  physics.dispose();
}

// Two fused groups remain independent rigid colliders and bounce instead of
// passing through each other.
{
  const physics = unit();
  physics.add("circle", .2, .5);
  physics.add("circle", .26, .5);
  physics.add("circle", .65, .5);
  physics.add("circle", .71, .5);
  physics.configureClumping({
    ...DEFAULT_CLUMPING_SETTINGS, mode: "on", minimumSize: 2, maximumSize: 2,
  });
  for (let i = 0; i < 12; i++) physics.step();
  const bodies = Composite.allBodies(physics.engine.world)
    .filter(body => body.label === "Rigid clump")
    .sort((a, b) => a.position.x - b.position.x);
  assert.equal(bodies.length, 2, "the two touching pairs form separate compounds");
  Body.setPosition(bodies[0], { x: 400, y: 500 });
  Body.setPosition(bodies[1], { x: 600, y: 500 });
  Body.setVelocity(bodies[0], { x: 4, y: 0 });
  Body.setVelocity(bodies[1], { x: -4, y: 0 });
  for (let i = 0; i < 60; i++) physics.step();
  const left = bodies[0], right = bodies[1];
  const centerDistance = Math.abs(right.position.x - left.position.x);
  const requiredDistance = (
    left.bounds.max.x - left.bounds.min.x + right.bounds.max.x - right.bounds.min.x
  ) / 2;
  assert.ok(centerDistance >= requiredDistance - 3,
    "cluster outlines remain collision solid when meeting another cluster");
  assert.ok(Body.getVelocity(left).x < 0 && Body.getVelocity(right).x > 0,
    "the two cluster bodies bounce apart after impact");
  physics.configure({
    ...physics.settings, mutualGravityEnabled: true, mutualGravityStrength: 4,
    universalObjectGravity: 400, airDrag: 0,
  }, [], "toroidal", "square");
  Body.setPosition(left, { x: 400, y: 500 });
  Body.setPosition(right, { x: 650, y: 500 });
  Body.setVelocity(left, { x: 0, y: 0 });
  Body.setVelocity(right, { x: 0, y: 0 });
  for (let i = 0; i < 10; i++) physics.step();
  assert.ok(Body.getVelocity(left).x > 0 && Body.getVelocity(right).x < 0,
    "two compounds attract each other under universal attraction");
  physics.configure({ ...physics.settings, mutualGravityStrength: -4 }, [], "toroidal", "square");
  Body.setVelocity(left, { x: 0, y: 0 });
  Body.setVelocity(right, { x: 0, y: 0 });
  for (let i = 0; i < 10; i++) physics.step();
  assert.ok(Body.getVelocity(left).x < 0 && Body.getVelocity(right).x > 0,
    "two compounds repel each other under universal repulsion");
  physics.dispose();
}
console.log("Rigid clumps preserved outlines and spacing, collide as whole bodies, follow gravity, and support dragging/dissolution.");
