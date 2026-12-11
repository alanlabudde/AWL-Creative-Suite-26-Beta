import assert from "node:assert/strict";
import Matter from "matter-js";
import {
  allowedRotationAngles, BodyPhysics, collisionFillColor, decorativeInnerFillColor, DEFAULT_PHYSICS, drawPhysics,
  randomAngleDistribution, snapRotationAngle,
} from "./body-physics";
import { buildObjectPalette, DEFAULT_SHAPE_COLORS, type BodyKind } from "./body-controls";
import { BODY_SHAPE_OPTIONS, getBodyShapePolygon } from "./body-shape-catalog";
import {
  DEFAULT_SWISS_CROSS_CURVE, getBezierSourceOutline, registerBezierShapeVariants, bezierShapeSelection,
} from "./body-shape-curves";

const close = (a: number, b: number, tolerance = 0.03) => assert.ok(Math.abs(a - b) < tolerance, `${a} != ${b}`);
function lab() {
  const physics = new BodyPhysics();
  physics.configure({ ...DEFAULT_PHYSICS, fieldStrength: 0, mutualGravityEnabled: false, airDrag: 0, bounce: 0.85, size: 60, objectLimit: 40 }, [], "toroidal", "square");
  return physics;
}

// Selection handles are available in the interactive canvas but omitted from
// image exports; heading arrows can be hidden independently of object strokes.
{
  const physics = lab();
  const shape = physics.add("circle", .5, .5)!;
  physics.selectedId = shape.id;
  let strokeCount = 0;
  let selectionStrokeCount = 0;
  const context = {
    save() {}, restore() {}, scale() {}, beginPath() {}, moveTo() {}, lineTo() {}, closePath() {},
    fill() {}, stroke() { strokeCount++; }, strokeRect() { selectionStrokeCount++; }, setLineDash() {},
  } as unknown as CanvasRenderingContext2D;
  assert.equal(DEFAULT_PHYSICS.showHeadingMarkers, true);
  drawPhysics(context, physics, 1000, 1000, false, false);
  assert.equal(selectionStrokeCount, 0, "JPEG-style drawing omits the selected-body box");
  assert.equal(strokeCount, 2, "body outline and direction arrow draw by default");
  physics.settings = { ...physics.settings, showHeadingMarkers: false };
  drawPhysics(context, physics, 1000, 1000, false, true);
  assert.equal(selectionStrokeCount, 1, "interactive drawing retains the selection box");
  assert.equal(strokeCount, 3, "hiding direction arrows leaves the object outline");
  physics.dispose();
}

// Directional palette fills span the object's local axis and preserve palette order.
{
  const physics = lab();
  physics.configure({
    ...physics.settings,
    objectColorMode: "palette",
    directionalGradient: true,
    paletteColors: ["#112233", "#445566", "#778899"],
  }, [], "toroidal", "square");
  const shape = physics.add("box", .5, .5)!;
  Matter.Body.setAngle(shape.master, Math.PI / 2);
  const gradients: { args: number[]; stops: [number, string][] }[] = [];
  const fills: unknown[] = [];
  const context = {
    fillStyle: "",
    strokeStyle: "",
    lineWidth: 0,
    globalAlpha: 1,
    save() {}, restore() {}, scale() {}, beginPath() {}, moveTo() {}, lineTo() {}, closePath() {},
    fill() { fills.push(this.fillStyle); },
    stroke() {}, setLineDash() {},
    createLinearGradient(...args: number[]) {
      const gradient = { args, stops: [] as [number, string][], addColorStop(offset: number, color: string) { this.stops.push([offset, color]); } };
      gradients.push(gradient);
      return gradient;
    },
  } as unknown as CanvasRenderingContext2D;
  drawPhysics(context, physics, 1000, 1000, false, false);
  assert.equal(gradients.length, 1);
  close(gradients[0].args[0], gradients[0].args[2], 1e-8);
  assert.ok(gradients[0].args[1] < gradients[0].args[3], "rotated shape gradient follows its vertical local axis");
  assert.deepEqual(gradients[0].stops, [
    [0, "#112233"], [.5, "#445566"], [1, "#778899"],
  ]);
  assert.equal(fills[0], gradients[0], "renderer uses the same gradient for body fill");

  physics.settings = { ...physics.settings, universalColorOverride: true };
  gradients.length = 0;
  drawPhysics(context, physics, 1000, 1000, false, false);
  assert.equal(gradients.length, 0, "universal solid-color override takes priority");

  physics.configure({
    ...physics.settings,
    universalColorOverride: false,
    objectColorMode: "shape",
    directionalGradient: true,
    shapeColors: { ...DEFAULT_SHAPE_COLORS, box: "#336699" },
  }, [], "toroidal", "square");
  drawPhysics(context, physics, 1000, 1000, false, false);
  assert.equal(gradients.length, 1, "fixed color by shape also supports directional gradients");
  assert.equal(gradients[0].stops.length, 3, "shape-color gradients derive three monochrome tones");
  assert.equal(gradients[0].stops[1][1], "#336699", "the type's configured color remains the middle gradient tone");
  physics.dispose();
}

// Export strokes must occupy the same proportion of an object as preview
// strokes, rather than staying fixed at CSS-pixel widths in the larger image.
for (const aspect of ["square", "widescreen"] as const) {
  const physics = lab();
  physics.configure({ ...physics.settings, bodyOutlineWidth: 48, headingMarkerWidth: 24 }, [], "toroidal", aspect);
  physics.add("box", .5, .5);
  const previewWidth = 800;
  const previewHeight = aspect === "square" ? 800 : 450;
  const exportScale = 2048 / previewWidth;
  let transformScale = 1;
  const widths: number[] = [];
  const context = {
    lineWidth: 0,
    save() {}, restore() {}, scale(_x: number, y: number) { transformScale = y; },
    beginPath() {}, moveTo() {}, lineTo() {}, closePath() {}, fill() {}, setLineDash() {},
    stroke() { widths.push(this.lineWidth * transformScale); },
  } as unknown as CanvasRenderingContext2D;
  drawPhysics(context, physics, previewWidth, previewHeight, false, false);
  const previewWidths = widths.splice(0);
  drawPhysics(context, physics, 2048, previewHeight * exportScale, false, false, exportScale);
  assert.equal(previewWidths.length, 2);
  widths.forEach((width, index) => close(width / exportScale, previewWidths[index], 1e-8));
  close(widths[0], 48 * exportScale, 1e-8);
  close(widths[1], 24 * exportScale, 1e-8);
  physics.dispose();
}

// Translating an identical collision over an x, y or corner seam must not
// change momentum, spin or penetration response. Matter handles both cases.
for (const kind of ["circle", "box", "chamfer", "concave", "star", "ushape", "arrow"] as BodyKind[]) {
  for (const shift of [{ x: -500, y: 0 }, { x: 0, y: -500 }, { x: -500, y: -500 }]) {
    const inside = lab(), seam = lab();
    const start = [{ x: 462, y: 484 }, { x: 538, y: 516 }];
    const velocities = [{ x: 3, y: 0.8 }, { x: -3, y: -0.8 }];
    for (let i = 0; i < 2; i++) {
      inside.add(kind, start[i].x / 1000, start[i].y / 1000, velocities[i]);
      seam.add(kind, (start[i].x + shift.x) / 1000, (start[i].y + shift.y) / 1000, velocities[i]);
    }
    let hadSeamContact = false;
    for (let frame = 0; frame < 60; frame++) {
      inside.step(); seam.step();
      hadSeamContact ||= seam.seamContacts > 0;
      for (let i = 0; i < 2; i++) {
        const a = inside.shapes[i].master, b = seam.shapes[i].master;
        close(a.velocity.x, b.velocity.x);
        close(a.velocity.y, b.velocity.y);
        close(a.angularVelocity, b.angularVelocity, 0.002);
      }
    }
    assert.ok(hadSeamContact, `${kind} must actually collide across ${JSON.stringify(shift)}`);
    inside.dispose(); seam.dispose();
  }
}

// Point queries must not fill a concave shape's empty cutout with its hull.
{
  const physics = lab();
  const l = physics.add("concave", 0.5, 0.5)!;
  assert.ok(l.master.parts.length > 2, "Matter must use compound decomposition");
  const min = l.master.bounds.min;
  assert.equal(physics.hit((min.x + 50) / 1000, (min.y + 50) / 1000), null);
  assert.ok(physics.hit((min.x + 5) / 1000, (min.y + 5) / 1000));
  // A small ball in the empty part doesn't collide with the L's outer hull.
  physics.settings = { ...physics.settings, size: 20 };
  physics.add("circle", (min.x + 46) / 1000, (min.y + 46) / 1000);
  physics.step();
  assert.equal(physics.contacts, 0);
  physics.dispose();
}
// Seam contacts give both moving bodies a response, not an immovable ghost.
{
  const physics = lab();
  const a = physics.add("circle", .02, .5, { x: -2, y: 0 })!;
  const b = physics.add("circle", .98, .5, { x: 2, y: 0 })!;
  for (let i = 0; i < 10; i++) physics.step();
  assert.ok(a.master.velocity.x > 0 && b.master.velocity.x < 0);
  close(a.master.velocity.x + b.master.velocity.x, 0, .001);
  physics.dispose();
}
// Fields use acceleration (not a mass-dependent fudge); hiding a field in the
// renderer has no bearing on physical forces.
{
  const physics = lab();
  physics.configure({ ...physics.settings, fieldStrength: 1, attractorsEnabled: true }, [{ id: 1, x: .3, y: .5, radius: .2, strength: 1 }], "toroidal", "square");
  const body = physics.add("circle", .5, .5)!;
  physics.step();
  assert.ok(body.master.velocity.x < 0);
  physics.configure({ ...physics.settings }, [], "walls", "widescreen");
  assert.equal(body.copies.length, 1);
  assert.equal(physics.shapes.length, 1, "switching frame must preserve bodies");
  assert.ok(physics.width > 1700);
  physics.configure({ ...physics.settings }, [], "toroidal", "square");
  assert.equal(body.copies.length, 9);
  physics.dispose();
}
// High field sensitivity adds the same source-centered potential detail that
// the renderer contours, so even a lone source changes real body motion.
{
  const velocityAtSensitivity = (fieldSensitivity: number) => {
    const physics = lab();
    physics.configure(
      { ...physics.settings, fieldStrength: 1, attractorsEnabled: true, airDrag: 0 },
      [{ id: 1, x: .5, y: .5, radius: .25, strength: 1 }],
      "walls", "square", fieldSensitivity,
    );
    const body = physics.add("circle", .575, .5)!;
    Matter.Body.setVelocity(body.master, { x: 0, y: 0 });
    physics.step();
    const velocity = body.master.velocity.x;
    physics.dispose();
    return velocity;
  };
  const smoothVelocity = velocityAtSensitivity(0);
  const detailedVelocity = velocityAtSensitivity(200);
  assert.ok(smoothVelocity < 0 && detailedVelocity < 0, "attractor still pulls toward its source");
  assert.ok(Math.abs(detailedVelocity - smoothVelocity) > 1e-8,
    "field sensitivity changes motion in the terrain around a single source");
}

// The universal field-point multiplier scales force independently of contour
// sensitivity and leaves individual source strengths untouched.
{
  const velocityAtPointStrength = (fieldStrength: number) => {
    const physics = lab();
    const source = { id: 1, x: .3, y: .5, radius: .2, strength: .35 };
    physics.configure({
      ...physics.settings,
      fieldStrength,
      attractorsEnabled: true,
      airDrag: 0,
    }, [source], "walls", "square", 100);
    const body = physics.add("circle", .5, .5)!;
    physics.step();
    const velocity = body.master.velocity.x;
    assert.equal(physics.sources[0].strength, .35, "global strength must not rewrite per-source values");
    physics.dispose();
    return velocity;
  };
  const off = velocityAtPointStrength(0);
  const normal = velocityAtPointStrength(1);
  const doubled = velocityAtPointStrength(2);
  close(off, 0, 1e-10);
  assert.ok(normal < 0, "the attractor pulls at 100%");
  close(doubled / normal, 2, 1e-5, "200% doubles the unsaturated force");
}

// Mutual gravity remains independent of fixed field-point toggles and acts
// between the real bodies, not their periodic display/collision copies.
{
  const makePair = (enabled: boolean, boundary: "toroidal" | "walls" = "toroidal") => {
    const physics = lab();
    physics.configure({
      ...physics.settings,
      fieldStrength: 1,
      mutualGravityEnabled: enabled,
      mutualGravityStrength: 1,
      attractorsEnabled: false,
      repellersEnabled: false,
      airDrag: 0,
    }, [{ id: 9, x: .5, y: .9, radius: .24, strength: 1 }], boundary, "square");
    const a = physics.add("circle", .4, .5)!;
    const b = physics.add("circle", .6, .5)!;
    return { physics, a, b };
  };

  const disabled = makePair(false, "walls");
  for (let i = 0; i < 120; i++) disabled.physics.step();
  close(disabled.a.master.velocity.x, 0, 1e-10, "off toggle skips mutual gravity");
  disabled.physics.dispose();

  const enabled = makePair(true, "walls");
  const initialDistance = enabled.b.master.position.x - enabled.a.master.position.x;
  for (let i = 0; i < 120; i++) enabled.physics.step();
  assert.ok(enabled.a.master.velocity.x > 0 && enabled.b.master.velocity.x < 0,
    "objects attract one another while fixed-point influences are disabled");
  assert.ok(enabled.b.master.position.x - enabled.a.master.position.x < initialDistance,
    "mutual gravity reduces the separation");
  close(
    enabled.a.master.mass * enabled.a.master.velocity.x + enabled.b.master.mass * enabled.b.master.velocity.x,
    0,
    1e-5,
    "pair forces conserve linear momentum",
  );
  enabled.physics.dispose();
}

// Signed strength reverses forces without reversing the safety caps. Zero and
// disabled states add no force; repulsion also takes the shortest seam route.
for (const boundary of ["walls", "toroidal"] as const) {
  const velocityAt = (strength: number, enabled = true) => {
    const physics = lab();
    physics.configure({
      ...physics.settings, size: 20, mutualGravityEnabled: enabled,
      mutualGravityStrength: strength,
    }, [], boundary, "square");
    const a = physics.add("circle", boundary === "walls" ? .4 : .98, .5)!;
    const b = physics.add("circle", boundary === "walls" ? .6 : .02, .5)!;
    physics.step();
    const velocity = a.master.velocity.x;
    close(a.master.mass * velocity + b.master.mass * b.master.velocity.x, 0, 1e-8);
    assert.ok(Number.isFinite(velocity));
    physics.dispose();
    return velocity;
  };
  const attraction = velocityAt(4);
  const repulsion = velocityAt(-4);
  assert.ok(repulsion < 0, "leftward repulsion separates this pair, including across the seam");
  close(repulsion, -attraction, 1e-8);
  close(velocityAt(-2), repulsion / 2, 1e-8);
  close(velocityAt(0), 0, 1e-8);
  close(velocityAt(-4, false), 0, 1e-8);
}

// Object polarity lets one repeller push away from attractors while repellers
// also repel one another by default; the explicit clump toggle reverses only
// repeller-to-repeller pairs.
{
  const firstBodyVelocity = (
    gravityA: number | null, gravityB: number | null, clump = false, overall = 1,
    respectIndividualGravity = true, universal = 100,
  ) => {
    const physics = lab();
    physics.configure({
      ...physics.settings,
      mutualGravityEnabled: true,
      mutualGravityStrength: overall,
      universalObjectGravity: universal,
      respectIndividualGravity,
      repellersAttractEachOther: clump,
      airDrag: 0,
    }, [], "walls", "square");
    const a = physics.add("circle", .4, .5)!;
    const b = physics.add("circle", .6, .5)!;
    if (gravityA !== null) physics.setSelectedObjectGravity(a.id, gravityA);
    if (gravityB !== null) physics.setSelectedObjectGravity(b.id, gravityB);
    physics.step();
    const velocity = a.master.velocity.x;
    assert.ok(Number.isFinite(velocity));
    close(a.master.mass * velocity + b.master.mass * b.master.velocity.x, 0, 1e-8);
    physics.dispose();
    return velocity;
  };
  assert.ok(firstBodyVelocity(100, 100) > 0, "two attractors pull together");
  assert.ok(firstBodyVelocity(-100, 100) < 0, "a repeller pushes an attractor away");
  assert.ok(firstBodyVelocity(-100, -100) < 0, "repellers push one another away by default");
  assert.ok(firstBodyVelocity(-100, -100, true) > 0, "the clump option makes repellers attract");
  assert.ok(firstBodyVelocity(-100, 100, true) < 0, "clump option does not change repeller-attractor repulsion");
  close(firstBodyVelocity(0, 100), 0, 1e-8, "neutral objects exert no mutual force");
  assert.ok(firstBodyVelocity(100, 100, true, -1) < 0, "negative overall strength still repels every pair");
  assert.ok(firstBodyVelocity(-100, 100, false, 1, false) > 0,
    "when individual settings are not respected, every body follows the universal attraction setting");
  assert.ok(firstBodyVelocity(-100, null, false, 1, true, 200) < 0,
    "a saved individual repeller remains repellent as the universal value changes to attraction");
  assert.ok(firstBodyVelocity(-100, null, false, 1, false, 200) > 0,
    "turning off respect temporarily makes the individually configured body follow universal attraction");
  close(firstBodyVelocity(null, null, false, 0), 0, 1e-8,
    "universal-only pairs remain idle at 0% overall strength");
  assert.ok(firstBodyVelocity(-100, null, false, 0, true) < 0,
    "at 0%, a respected individual repeller still acts on its partner");
  close(firstBodyVelocity(-100, 100, false, 0, false), 0, 1e-8,
    "at 0%, ignoring individual settings leaves universal-only pairs idle");

  const overrideAtZero = lab();
  overrideAtZero.configure({
    ...overrideAtZero.settings,
    mutualGravityEnabled: true,
    mutualGravityStrength: 0,
    universalObjectGravity: 100,
    attractorsEnabled: false,
    repellersEnabled: false,
    airDrag: 0,
  }, [], "walls", "square");
  const selectedRepeller = overrideAtZero.add("circle", .4, .5)!;
  const universalAttractor = overrideAtZero.add("circle", .6, .5)!;
  overrideAtZero.setSelectedObjectGravity(selectedRepeller.id, -100);
  overrideAtZero.step();
  assert.ok(selectedRepeller.master.velocity.x < 0 && universalAttractor.master.velocity.x > 0,
    "at 0%, an individual repeller acts without enabling force between universal-only objects");
  overrideAtZero.dispose();

  const masterOff = lab();
  masterOff.configure({
    ...masterOff.settings,
    mutualGravityEnabled: false,
    mutualGravityStrength: 0,
    universalObjectGravity: 100,
    airDrag: 0,
  }, [], "walls", "square");
  const disabledRepeller = masterOff.add("circle", .4, .5)!;
  const disabledPartner = masterOff.add("circle", .6, .5)!;
  masterOff.setSelectedObjectGravity(disabledRepeller.id, -100);
  masterOff.step();
  close(disabledRepeller.master.velocity.x, 0, 1e-8, "the object-to-object master switch stops individual pairs");
  close(disabledPartner.master.velocity.x, 0, 1e-8);
  masterOff.dispose();

  const physics = lab();
  const body = physics.add("circle", .5, .5)!;
  physics.setSelectedObjectGravity(body.id, -100);
  physics.configure({ ...physics.settings, universalObjectGravity: 200 }, [], "toroidal", "square");
  assert.equal(body.objectGravityOverride, -100, "changing universal gravity preserves individual settings");
  assert.equal(physics.snapshotScene().items[0].objectGravityOverride, -100);
  physics.configure({ ...physics.settings, respectIndividualGravity: false }, [], "toroidal", "square");
  assert.equal(body.objectGravityOverride, -100, "temporarily ignoring individual settings preserves their stored values");
  physics.dispose();
}

// A denser object has more gravitational influence: the lighter body receives
// twice the acceleration when its partner has twice the mass.
{
  const physics = lab();
  physics.configure({
    ...physics.settings,
    mutualGravityEnabled: true,
    mutualGravityStrength: 1,
    attractorsEnabled: false,
    repellersEnabled: false,
    density: .001,
    airDrag: 0,
  }, [], "walls", "square");
  const light = physics.add("circle", .4, .5)!;
  physics.configure({ ...physics.settings, density: .002 }, [], "walls", "square");
  const heavy = physics.add("circle", .6, .5)!;
  physics.step();
  assert.ok(light.master.velocity.x > 0 && heavy.master.velocity.x < 0);
  close(light.master.velocity.x / Math.abs(heavy.master.velocity.x), 2, 1e-5,
    "universal/object density mass controls gravitational source strength");
  close(
    light.master.mass * light.master.velocity.x + heavy.master.mass * heavy.master.velocity.x,
    0,
    1e-5,
    "unequal masses still exchange equal-and-opposite momentum",
  );
  physics.dispose();
}

// Toroidal gravity takes the short wrapped route, and the 200-object extreme
// stays finite without creating a stored pair matrix.
{
  const physics = lab();
  physics.configure({
    ...physics.settings,
    size: 20,
    objectLimit: 200,
    mutualGravityEnabled: true,
    mutualGravityStrength: 1,
    attractorsEnabled: false,
    repellersEnabled: false,
  }, [], "toroidal", "square");
  const seamA = physics.add("circle", .98, .5)!;
  const seamB = physics.add("circle", .02, .5)!;
  physics.step();
  assert.ok(seamA.master.velocity.x > 0 && seamB.master.velocity.x < 0,
    "objects across the toroidal seam attract along the short route");
  physics.clear();
  physics.configure({ ...physics.settings, size: 10, objectLimit: 200 }, [], "toroidal", "square");
  for (let i = 0; i < 200; i++) {
    physics.add("circle", ((i % 20) + .5) / 20, (Math.floor(i / 20) + .5) / 10);
  }
  assert.equal(physics.shapes.length, 200);
  for (let i = 0; i < 5; i++) physics.step();
  assert.ok(physics.shapes.every(shape =>
    Number.isFinite(shape.master.position.x) && Number.isFinite(shape.master.velocity.x) &&
    Number.isFinite(shape.master.velocity.y),
  ), "the full object budget remains numerically stable");
  physics.dispose();
}

// The two source toggles independently disable physical influence without
// changing the source list or the visual field renderer.
{
  const physics = lab();
  const attractor = { id: 1, x: .3, y: .5, radius: .2, strength: 1 };
  physics.configure({ ...physics.settings, fieldStrength: 1, attractorsEnabled: false }, [attractor], "walls", "square");
  const body = physics.add("circle", .5, .5)!;
  physics.step();
  close(body.master.velocity.x, 0);
  close(body.master.velocity.y, 0);

  const repeller = { ...attractor, strength: -1 };
  physics.configure({ ...physics.settings, repellersEnabled: true }, [repeller], "walls", "square");
  physics.step();
  assert.ok(body.master.velocity.x > 0, "enabled repeller pushes away from a source to the left");

  Matter.Body.setVelocity(body.master, { x: 0, y: 0 });
  physics.configure({ ...physics.settings, repellersEnabled: false }, [repeller], "walls", "square");
  physics.step();
  close(body.master.velocity.x, 0);
  close(body.master.velocity.y, 0);
  physics.dispose();
}
// Rocket exhaust is opt-in and follows the body's existing angle without any
// separate aiming control.
{
  const physics = lab();
  const body = physics.add("circle", .5, .5)!;
  physics.step();
  close(body.master.velocity.x, 0);
  close(body.master.velocity.y, 0);

  physics.configure({ ...physics.settings, rocketThrust: 100 }, [], "walls", "square");
  physics.step();
  assert.ok(body.master.velocity.x > 0, "angle zero thrusts to the right");
  close(body.master.velocity.y, 0);

  Matter.Body.setVelocity(body.master, { x: 0, y: 0 });
  Matter.Body.setAngle(body.master, Math.PI / 2);
  physics.step();
  assert.ok(body.master.velocity.y > 0, "thrust follows the body's current angle");
  assert.ok(Math.abs(body.master.velocity.x) < 0.001);
  physics.dispose();
}
// Chamfer is actual collision geometry; switching frame must preserve it.
{
  const physics = lab();
  const body = physics.add("chamfer", .3, .3)!;
  assert.ok(body.master.vertices.length > 4);
  const vertices = body.master.vertices.length;
  physics.configure({ ...physics.settings, chamfer: 1 }, [], "toroidal", "widescreen");
  for (const copy of body.copies) assert.equal(copy.body.vertices.length, vertices);
  physics.dispose();
}
// Dragging a seam copy and releasing operates on the one physical body.
{
  const physics = lab();
  const body = physics.add("circle", .99, .5)!;
  assert.ok(physics.grab(.005, .5));
  physics.moveGrab(.03, .5);
  for (let i = 0; i < 30; i++) physics.step();
  physics.release();
  assert.ok(Number.isFinite(body.master.position.x));
  assert.ok(body.master.position.x < 100 && body.master.position.x >= 0);
  assert.equal(Matter.Composite.allConstraints(physics.engine.world).length, 0);
  physics.dispose();
}
console.log("Matter.js periodic collision, concavity, chamfer, field, frame and drag checks passed.");

for (const kind of ["circle", "ellipse", "box", "square", "triangle", "pentagon", "hexagon", "octagon", "polygon", "trapezoid", "chamfer", "capsule", "star", "star6", "arrow", "chevron", "concave", "ushape", "bar-1x11", "bar-1x22", "bar-2x11", "bar-3x11"] as BodyKind[]) {
  const physics = lab();
  const shape = physics.add(kind, .99, .99)!;
  assert.equal(shape.copies.length, 9);
  assert.ok(shape.master.area > 0 && Number.isFinite(shape.master.inertia), kind);
  for (const copy of shape.copies) close(copy.body.mass, shape.master.mass, 0.00001);
  for (let i = 0; i < 10; i++) physics.step();
  assert.ok(Number.isFinite(shape.master.position.x), kind);
  physics.dispose();
}
{
  const physics = lab();
  const circle = physics.add("circle", .25, .25)!;
  const triangle = physics.add("triangle", .75, .75)!;
  const shapeColors = { ...physics.settings.shapeColors, circle: "#12ab34", triangle: "#5634ab" };
  physics.configure({ ...physics.settings, shapeColors }, [], "toroidal", "square");
  assert.equal(circle.color, "#12ab34", "changing a shape color updates current objects of that type");
  assert.equal(triangle.color, "#5634ab");
  assert.equal(physics.add("circle", .5, .5)!.color, "#12ab34", "new objects use their fixed shape color");

  physics.configure({
    ...physics.settings, objectColorMode: "palette", paletteColors: ["#f01020", "#20e0f0"],
  }, [], "toroidal", "square");
  assert.ok(physics.shapes.every(shape => ["#f01020", "#20e0f0"].includes(shape.color)),
    "switching to palette mode recolors all current objects from the palette");
  const future = physics.add("star", .4, .4)!;
  assert.ok(["#f01020", "#20e0f0"].includes(future.color), "new objects use the active palette");
  physics.configure({
    ...physics.settings, paletteColors: ["#abc123"],
  }, [], "toroidal", "square");
  assert.ok(physics.shapes.every(shape => shape.color === "#abc123"),
    "editing the palette reapplies its colors to current objects");
  physics.dispose();
}
{
  const physics = lab();
  const circle = physics.add("circle", .25, .25)!;
  const triangle = physics.add("triangle", .75, .75)!;
  const shapeColors = { ...physics.settings.shapeColors, circle: "#12ab34", triangle: "#5634ab" };
  physics.configure({ ...physics.settings, shapeColors }, [], "toroidal", "square");
  assert.equal(circle.color, "#12ab34");
  assert.equal(triangle.color, "#5634ab");
  assert.equal(physics.setObjectColorOverride(circle.id, "#abcdef"), true);
  assert.equal(circle.color, "#abcdef", "individual color overrides the shape-type color");

  physics.configure({
    ...physics.settings, universalColorOverride: true, universalColor: "#fa8072",
  }, [], "toroidal", "square");
  assert.ok(physics.shapes.every(shape => shape.color === "#fa8072"), "universal override applies to existing objects");
  const newBody = physics.add("star", .5, .5)!;
  assert.equal(newBody.color, "#fa8072", "universal override applies to new objects");
  physics.configure({
    ...physics.settings, shapeColors: { ...shapeColors, triangle: "#00aaff" },
  }, [], "toroidal", "square");
  physics.configure({ ...physics.settings, universalColorOverride: false }, [], "toroidal", "square");
  assert.equal(circle.color, "#abcdef", "turning off universal override restores individual color");
  assert.equal(triangle.color, "#00aaff", "type color changes update its objects underneath the override");
  assert.equal(newBody.color, physics.settings.shapeColors.star);

  physics.setObjectColorOverride(circle.id, null);
  assert.equal(circle.color, "#12ab34", "clearing individual override restores its assigned type color");
  physics.setObjectColorOverride(triangle.id, "#0099aa");
  const snapshot = physics.snapshotScene();
  physics.setObjectColorOverride(triangle.id, null);
  physics.restoreScene(snapshot);
  assert.equal(physics.shapes[1].colorOverride, "#0099aa", "scene history retains per-object overrides");
  assert.equal(physics.shapes[1].color, "#0099aa");
  physics.dispose();
}
{
  assert.notEqual(collisionFillColor("#ff0000", "darker", "#123456"), "#ff0000");
  assert.equal(collisionFillColor("#ff0000", "complementary", "#123456"), "#00ffff");
  assert.equal(collisionFillColor("#ff0000", "tertiary", "#123456"), "#00ff00");
  assert.equal(collisionFillColor("#ff0000", "custom", "#123456"), "#123456");
  assert.notEqual(decorativeInnerFillColor("#ff0000", "complementary-light"), "#00ffff");
  assert.notEqual(decorativeInnerFillColor("#ff0000", "complementary-dark"), "#00ffff");
  assert.notEqual(decorativeInnerFillColor("#ff0000", "tertiary-light"), "#00ff00");

  for (const preset of ["vivid-primary", "electric-cmy", "rainbow", "tibetan-tapestry", "organic"] as const) {
    assert.equal(buildObjectPalette(preset, 8, "#ff0000").length, 8);
    assert.equal(buildObjectPalette(preset, 16, "#ff0000").length, 16);
  }
  assert.equal(buildObjectPalette("monochromatic", 8, "#3366cc").length, 8);
  assert.ok(new Set(buildObjectPalette("monochromatic", 8, "#3366cc")).size > 1);
  const customPalette = buildObjectPalette("custom", 16, "#ff0000", ["#000000", "#ffffff", "#ff0000"]);
  assert.equal(customPalette.length, 16);
  assert.equal(customPalette[0], "#000000");
  assert.equal(customPalette[15], "#ff0000");
}
{
  const physics = lab();
  physics.configure({
    ...physics.settings,
    allowVisualOverlap: true,
    collisionFootprint: 50,
    showCollisionFill: true,
    showDecorativeInnerFill: true,
    decorativeInnerSize: 50,
    decorativeInnerOpacity: 50,
  }, [], "toroidal", "square");
  physics.add("circle", .5, .5);
  const fills: { color: unknown; alpha: number }[] = [];
  const stack: { fillStyle: unknown; globalAlpha: number }[] = [];
  let clips = 0;
  const context = {
    fillStyle: "", strokeStyle: "", lineWidth: 1, globalAlpha: 1,
    save() { stack.push({ fillStyle: this.fillStyle, globalAlpha: this.globalAlpha }); },
    restore() {
      const state = stack.pop();
      if (state) { this.fillStyle = state.fillStyle; this.globalAlpha = state.globalAlpha; }
    },
    scale() {}, beginPath() {}, moveTo() {}, lineTo() {}, closePath() {},
    fill() { fills.push({ color: this.fillStyle, alpha: this.globalAlpha }); },
    stroke() {}, strokeRect() {}, setLineDash() {}, clip() { clips++; },
  } as unknown as CanvasRenderingContext2D;
  drawPhysics(context, physics, 1000, 1000, false, false);
  assert.ok(clips > 0, "decorative inset is clipped to the visible object silhouette");
  assert.equal(fills.at(-1)?.alpha, .5, "decorative fill has independent opacity");
  assert.equal(
    fills.at(-1)?.color,
    decorativeInnerFillColor(physics.shapes[0].color, "complementary-light"),
  );
  physics.dispose();
}
{
  const physics = lab();
  physics.configure({ ...physics.settings, polygonSides: 13 }, [], "toroidal", "square");
  const shape = physics.add("polygon", .5, .5)!;
  assert.equal(shape.master.vertices.length, 13);
  physics.configure({ ...physics.settings, polygonSides: 3 }, [], "toroidal", "widescreen");
  for (const copy of shape.copies) assert.equal(copy.body.vertices.length, 13);
  physics.dispose();
}
console.log("All 18 shape presets and retained polygon geometry passed.");

// Universal scale updates collision parts, mass, inertia, circles and all seam
// images; rebuilding the frame must not regenerate different polygon geometry.
for (const kind of ["circle", "ellipse", "box", "square", "triangle", "pentagon", "hexagon", "octagon", "polygon", "trapezoid", "chamfer", "capsule", "star", "star6", "arrow", "chevron", "concave", "ushape"] as BodyKind[]) {
  const physics = lab();
  const shape = physics.add(kind, .5, .5, { x: 1, y: 2 })!;
  Matter.Body.setAngle(shape.master, .43);
  const originalArea = shape.master.area;
  const originalInertia = shape.master.inertia;
  const originalParts = shape.master.parts.map(part => part.vertices.length);
  for (const scale of [2, .1, 4, 1]) {
    physics.configure({ ...physics.settings, sizeScale: scale }, [], "toroidal", "square");
    close(shape.size, 60 * scale, 1e-7);
    close(shape.master.area / originalArea, scale ** 2, 1e-7);
    close(shape.master.inertia / originalInertia, scale ** 4, 1e-6);
    close(shape.master.position.x, 500, 1e-7);
    close(shape.master.position.y, 500, 1e-7);
    close(Matter.Body.getVelocity(shape.master).x, 1, 1e-7);
    physics.configure({ ...physics.settings }, [], "toroidal", "widescreen");
    for (const { body } of shape.copies) {
      close(body.mass / shape.master.mass, 1, 1e-5);
      close(body.inertia / shape.master.inertia, 1, 1e-5);
      assert.deepEqual(body.parts.map(part => part.vertices.length), originalParts);
    }
    physics.configure({ ...physics.settings }, [], "toroidal", "square");
  }
  physics.dispose();
}
{
  const physics = lab();
  const original = physics.add("circle", .2, .2)!;
  physics.configure({ ...physics.settings, size: 30, sizeScale: 2 }, [], "toroidal", "square");
  const smaller = physics.add("circle", .7, .7)!;
  close(original.size, 120); close(smaller.size, 60);
  physics.configure({ ...physics.settings, sizeScale: .5 }, [], "toroidal", "square");
  close(original.size, 30); close(smaller.size, 15);
  physics.dispose();
}

// Universal weight scales each body's own base density, without changing
// geometry or erasing the density differences between existing objects.
{
  const physics = lab();
  const lighter = physics.add("circle", .25, .5)!;
  const lighterArea = lighter.master.area;
  const lighterMass = lighter.master.mass;
  physics.configure({ ...physics.settings, density: .002 }, [], "toroidal", "square");
  const heavier = physics.add("box", .75, .5)!;
  const heavierMass = heavier.master.mass;
  const heavierArea = heavier.master.area;

  physics.configure({ ...physics.settings, weightScale: 3 }, [], "toroidal", "square");
  close(lighter.baseDensity, .001, 1e-8);
  close(heavier.baseDensity, .002, 1e-8);
  close(lighter.master.density, .003, 1e-8);
  close(heavier.master.density, .006, 1e-8);
  close(lighter.master.mass / lighterMass, 3, 1e-7);
  close(heavier.master.mass / heavierMass, 3, 1e-7);
  close(lighter.master.area, lighterArea, 1e-7);
  close(heavier.master.area, heavierArea, 1e-7);
  for (const shape of [lighter, heavier]) {
    for (const { body } of shape.copies) {
      assert.ok(Math.abs(body.density - shape.master.density) < 1e-8, "all toroidal copies use the same weight");
    }
  }

  const snapshot = physics.snapshotScene();
  physics.configure({ ...physics.settings, weightScale: 10 }, [], "toroidal", "square");
  physics.restoreScene(snapshot);
  const restored = physics.shapes;
  close(restored[0].baseDensity, .001, 1e-8);
  close(restored[1].baseDensity, .002, 1e-8);
  close(restored[0].master.density, .01, 1e-8, "restored bodies use the current universal multiplier");
  close(restored[1].master.density, .02, 1e-8);

  physics.configure({ ...physics.settings, weightScale: .1 }, [], "toroidal", "square");
  close(restored[0].master.density, .0001, 1e-8, "reducing the slider returns to each base density");
  close(restored[1].master.density, .0002, 1e-8);
  const newBody = physics.add("triangle", .5, .2)!;
  close(newBody.master.density, .0002, 1e-8, "new bodies use baseline density times universal weight");
  physics.dispose();
}

// While the engine is running, Matter's native connector constraints transmit
// a grab from one endpoint to the other rather than dragging only one body.
{
  const physics = lab();
  physics.configure({ ...physics.settings, running: true }, [], "walls", "square");
  const a = physics.add("circle", .25, .5)!;
  const b = physics.add("square", .5, .5)!;
  physics.connectBodies(a.id, b.id, "strut");
  const initialB = b.master.position.x;
  assert.equal(physics.grab(.25, .5), true);
  physics.moveGrab(.31, .5);
  for (let frame = 0; frame < 24; frame++) physics.step();
  physics.release();
  assert.ok(b.master.position.x > initialB + 8, "the linked body follows through the Matter constraint");
  physics.dispose();
}

function seededRandom() {
  let state = 123456;
  return () => { state = (1664525 * state + 1013904223) >>> 0; return state / 4294967296; };
}
for (const boundary of ["toroidal", "walls"] as const) {
  const physics = lab();
  physics.configure({ ...physics.settings, sizeScale: 2 }, [], boundary, "square");
  const original = physics.add("circle", .5, .5)!;
  const result = await physics.disperse("star", 8, { random: seededRandom() });
  assert.equal(result.added, 8);
  assert.equal(physics.shapes.length, 9);
  assert.equal(physics.shapes[0], original, "dispersal must keep existing objects");
  for (const shape of physics.shapes.slice(1)) {
    assert.equal(shape.kind, "star");
    close(shape.size, 120);
    const others = physics.shapes.filter(other => other !== shape).flatMap(other => other.copies.map(copy => copy.body));
    assert.equal(Matter.Query.collides(shape.master, others).length, 0, "no overlaps, including across seams");
    if (boundary === "walls") {
      assert.ok(shape.master.bounds.min.x >= 0 && shape.master.bounds.max.x <= physics.width);
      assert.ok(shape.master.bounds.min.y >= 0 && shape.master.bounds.max.y <= physics.height);
    }
  }
  for (let i = 0; i < 30; i++) physics.step();
  assert.ok(physics.shapes.every(shape => Number.isFinite(shape.master.position.x)));
  physics.dispose();
}
{
  const physics = lab();
  physics.add("circle", .5, .5);
  const blocked = await physics.disperse("circle", 8, { random: () => .5 });
  assert.deepEqual(blocked, { added: 0, requested: 8, reason: "space" });
  for (let i = 0; i < 38; i++) physics.add("circle", .5, .5);
  assert.deepEqual(await physics.disperse("circle", 8, { random: seededRandom() }), { added: 1, requested: 8, reason: "limit" });
  assert.equal(physics.shapes.length, 40);
  assert.equal((await physics.disperse("circle", 8)).added, 0);
  physics.dispose();
}
{
  const physics = lab();
  physics.configure({ ...physics.settings, size: 20, objectLimit: 200 }, [], "toroidal", "square");
  for (let index = 0; index < 200; index++) {
    const result = physics.add("circle", ((index * 37) % 199) / 199, ((index * 83) % 197) / 197);
    assert.ok(result, `object ${index + 1} should fit within the selected 200-object budget`);
  }
  assert.equal(physics.shapes.length, 200);
  assert.equal(physics.shapes.reduce((sum, shape) => sum + shape.copies.length, 0), 1800);
  assert.equal(physics.add("circle", .5, .5), null);
  physics.dispose();
}
{
  const physics = lab();
  const result = await physics.disperse("circle", 8, { shouldCancel: () => true });
  assert.deepEqual(result, { added: 0, requested: 8, reason: "cancelled" });
  assert.equal(physics.shapes.length, 0);
  physics.dispose();
}
{
  const physics = lab();
  const shape = physics.add("circle", .5, .5, { x: 1, y: -.5 })!;
  const fullArea = shape.master.area;
  physics.configure({ ...physics.settings, allowVisualOverlap: true, collisionFootprint: 50 }, [], "toroidal", "square");
  close(shape.size, 60);
  close(shape.collisionScale, .5);
  close(shape.master.area / fullArea, .25);
  assert.ok(physics.hit(.522, .5), "visible area outside the collider remains clickable");
  assert.ok(physics.grab(.522, .5), "visible area outside the collider remains draggable");
  physics.release();
  physics.configure({ ...physics.settings, sizeScale: 30 }, [], "toroidal", "square");
  close(shape.size, 1800);
  assert.equal(shape.copies.length, 25, "large artwork repeats across multiple toroidal cells");
  physics.step();
  assert.equal(physics.contacts, 0, "a body's translated copies do not collide with themselves");
  physics.configure({ ...physics.settings, allowVisualOverlap: false }, [], "toroidal", "square");
  close(shape.collisionScale, 1);
  close(shape.master.area / fullArea, 900);
  physics.dispose();
}
{
  const physics = lab();
  physics.configure({ ...physics.settings, airDrag: 0 }, [], "walls", "square");
  const first = physics.add("circle", .3, .4, { x: 1.5, y: -.25 })!;
  const second = physics.add("star", .7, .6, { x: -.5, y: .75 })!;
  const ids = [first.id, second.id];
  const positions = physics.shapes.map(shape => ({ ...shape.master.position }));
  physics.setAllShapesToKind("triangle");
  assert.deepEqual(physics.shapes.map(shape => shape.kind), ["triangle", "triangle"]);
  assert.deepEqual(physics.shapes.map(shape => shape.id), ids);
  physics.shapes.forEach((shape, index) => {
    close(shape.master.position.x, positions[index].x);
    close(shape.master.position.y, positions[index].y);
  });
  assert.equal(physics.randomizeExisting({
    kinds: ["hexagon"], varySize: true, minimumSizePercent: 40, maximumSizePercent: 60,
  }, () => .5), 2);
  assert.ok(physics.shapes.every(shape => shape.kind === "hexagon"));
  assert.ok(physics.shapes.every(shape => shape.size >= 24 && shape.size <= 36));
  physics.dispose();
}
{
  const physics = lab();
  physics.configure({ ...physics.settings, objectLimit: 40, allowVisualOverlap: true, collisionFootprint: 30 }, [], "toroidal", "square");
  const result = await physics.disperse("circle", 6, {
    random: seededRandom(), kinds: ["triangle", "hexagon"], varySize: true,
    minimumSizePercent: 40, maximumSizePercent: 80, reduceCountToFit: true,
  });
  assert.equal(result.added, 6);
  assert.ok(physics.shapes.every(shape => ["triangle", "hexagon"].includes(shape.kind)));
  assert.ok(physics.shapes.every(shape => shape.size >= 24 && shape.size <= 48));
  assert.ok(physics.shapes.every(shape => shape.collisionScale === .3));
  for (const shape of physics.shapes) {
    const others = physics.shapes.filter(other => other !== shape).flatMap(other => other.copies.map(copy => copy.body));
    assert.equal(Matter.Query.collides(shape.master, others).length, 0, "fit checking uses smaller collision footprints across torus seams");
  }
  const unrestricted = lab();
  const resultWithOverlap = await unrestricted.disperse("circle", 4, {
    random: () => .5, kinds: ["circle"], reduceCountToFit: false,
  });
  assert.equal(resultWithOverlap.added, 4, "dispersal can keep the requested count when fit reduction is off");
  assert.ok(unrestricted.shapes.slice(1).every(shape => Matter.Query.collides(shape.master, [unrestricted.shapes[0].master]).length > 0));
  physics.dispose();
  unrestricted.dispose();
}
// Explicit slider input creates new selected shapes only after restoring stored ones.
{
  const physics = lab();
  const original = physics.add("circle", .2, .3)!;
  physics.setObjectCount(4, "triangle", () => .5);
  assert.equal(physics.shapes.length, 4);
  assert.equal(physics.shapes[0], original);
  assert.ok(physics.shapes.slice(1).every(shape => shape.kind === "triangle"));
  const stored = [...physics.shapes];
  physics.setObjectCount(1, "hexagon");
  assert.equal(physics.parkedCount, 3);
  physics.setObjectCount(6, "hexagon");
  assert.deepEqual(physics.shapes.slice(0, 4), stored);
  assert.ok(physics.shapes.slice(4).every(shape => shape.kind === "hexagon"));
  physics.setObjectCount(0, "circle");
  assert.equal(physics.shapes.length, 0);
  physics.setObjectCount(200, "circle");
  assert.equal(physics.shapes.length, 200);
  assert.equal(physics.parkedCount, 0);
  assert.equal(physics.settings.objectLimit, 200);
  physics.dispose();
}
// Budget changes are live and reversible: parked bodies retain identity and
// state but leave Matter entirely, including every periodic collision copy.
{
  const physics = lab();
  const originals = Array.from({ length: 8 }, (_, index) =>
    physics.add(index % 2 ? "star" : "circle", .1 + index * .1, .5, { x: index, y: 0 })!);
  const last = originals[7];
  last.colorOverride = "#b013a1";
  physics.configure({ ...physics.settings, objectLimit: 3 }, [], "toroidal", "square");
  assert.equal(physics.shapes.length, 3);
  assert.equal(physics.parkedCount, 5);
  assert.equal(physics.selectedId, null, "parking a selected body clears its editing handles");
  assert.equal(Matter.Composite.allBodies(physics.engine.world).length, 27);
  const parkedPosition = { ...last.master.position };
  for (let i = 0; i < 5; i++) physics.step();
  assert.deepEqual(last.master.position, parkedPosition, "parked bodies are not integrated");
  physics.configure({ ...physics.settings, objectLimit: 6 }, [], "toroidal", "square");
  assert.deepEqual(physics.shapes, originals.slice(0, 6));
  physics.configure({ ...physics.settings, objectLimit: 0 }, [], "toroidal", "square");
  assert.equal(Matter.Composite.allBodies(physics.engine.world).length, 0);
  assert.equal(physics.add("circle", .5, .5), null);
  physics.configure({ ...physics.settings, sizeScale: 2, weightScale: 3 }, [], "walls", "widescreen");
  assert.equal(physics.parkedCount, 8, "other controls must not reactivate parked objects");
  assert.equal(Matter.Composite.allBodies(physics.engine.world).length, 4, "only walls remain");
  physics.configure({ ...physics.settings, objectLimit: 8 }, [], "walls", "widescreen");
  assert.deepEqual(physics.shapes, originals, "restoration retains the same objects in the same order");
  assert.equal(last.color, "#b013a1");
  close(last.size, 120);
  close(last.master.density, last.baseDensity * 3, 1e-10);
  assert.equal(last.copies.length, 1);
  assert.equal(Matter.Composite.allBodies(physics.engine.world).length, 12);
  physics.configure({ ...physics.settings, objectLimit: 2 }, [], "walls", "widescreen");
  const snapshot = physics.snapshotScene();
  assert.equal(snapshot.items.length, 8);
  assert.equal(snapshot.activeCount, 2);
  assert.equal(snapshot.objectLimit, 2);
  const restored = lab();
  restored.configure(physics.settings, [], "walls", "widescreen");
  restored.restoreScene(snapshot);
  assert.equal(restored.shapes.length, 2);
  assert.equal(restored.parkedCount, 6);
  restored.configure({ ...restored.settings, objectLimit: 200 }, [], "walls", "widescreen");
  assert.equal(restored.shapes.length, 8, "raising the budget does not invent objects");
  assert.equal(restored.shapes[7].colorOverride, "#b013a1");
  physics.clear();
  physics.configure({ ...physics.settings, objectLimit: 200 }, [], "walls", "widescreen");
  assert.equal(physics.shapes.length, 0, "clear removes both active and parked objects");
  assert.equal(physics.parkedCount, 0);
  physics.dispose();
  restored.dispose();
}

// Selected-only object controls change one body, retain global defaults, and
// survive scene history/export restoration.
{
  const physics = lab();
  const first = physics.add("circle", .3, .5)!;
  const second = physics.add("box", .7, .5)!;
  const firstSize = first.size;
  const secondSize = second.size;
  const secondDensity = second.master.density;
  const firstAngle = first.master.angle;
  physics.setSelectedSizeScale(first.id, 2);
  physics.setSelectedWeightScale(first.id, 3);
  physics.setSelectedOpacity(first.id, 37);
  physics.setSelectedColorOverride(first.id, "#e530b4");
  physics.setSelectedObjectGravity(first.id, -175);
  physics.setSelectedObjectStyle(first.id, {
    bodyOutlineWidth: 8, bodyOutlineColor: "#223344",
    headingMarkerWidth: 0, headingMarkerColor: "#cc6600", showHeadingMarkers: false,
  });
  physics.setSelectedDirectionRandomization(first.id, 65, () => .9);
  assert.ok(first.size > firstSize * 1.99 && first.size < firstSize * 2.01);
  assert.equal(second.size, secondSize, "the other object keeps its original size");
  close(first.master.density, first.baseDensity * 3, 1e-10);
  close(second.master.density, secondDensity, 1e-10);
  assert.equal(first.opacityOverride, 37);
  assert.equal(first.color, "#e530b4");
  assert.equal(second.selectedColorOverride, null);
  assert.equal(first.objectGravityOverride, -175);
  assert.equal(first.outlineWidthOverride, 8);
  assert.equal(first.outlineColorOverride, "#223344");
  assert.equal(first.headingWidthOverride, 0);
  assert.equal(first.showHeadingOverride, false);
  assert.notEqual(first.master.angle, firstAngle);
  physics.setSelectedShapeKind(first.id, "triangle");
  assert.equal(first.kind, "triangle");
  assert.equal(second.kind, "box", "shape changes remain limited to the selected object");

  physics.configure({ ...physics.settings, sizeScale: 2, weightScale: 2, objectOpacity: 72, directionRandomization: 25 }, [], "toroidal", "square");
  close(first.master.density, first.baseDensity * 6, 1e-10,);
  close(second.master.density, second.baseDensity * 2, 1e-10);
  assert.equal(first.opacityOverride, 37, "selected opacity survives global appearance changes");
  assert.equal(second.opacityOverride, null, "other objects continue using universal opacity");
  assert.equal(first.directionLevel, 25, "a later universal direction change resets every object's direction level");
  assert.equal(second.directionLevel, 25);

  const snapshot = physics.snapshotScene();
  const restored = lab();
  restored.configure(physics.settings, [], "toroidal", "square");
  restored.restoreScene(snapshot);
  assert.equal(restored.shapes[0].kind, "triangle");
  assert.equal(restored.shapes[0].sizeScaleOverride, 2);
  assert.equal(restored.shapes[0].weightScaleOverride, 3);
  assert.equal(restored.shapes[0].opacityOverride, 37);
  assert.equal(restored.shapes[0].selectedColorOverride, "#e530b4");
  assert.equal(restored.shapes[0].outlineWidthOverride, 8);
  assert.equal(restored.shapes[0].headingColorOverride, "#cc6600");
  assert.equal(restored.shapes[0].showHeadingOverride, false);
  assert.equal(restored.shapes[0].objectGravityOverride, -175);
  physics.dispose();
  restored.dispose();
}
console.log("Universal sizing, reversible budget, Fuzzy Packing, shape randomization, toroidal copies and fit-aware dispersal passed.");

// Connector edges form arbitrary assemblies, preserve their endpoints through
// the scene snapshot, and drag as one group while the simulation is paused.
{
  const physics = lab();
  physics.configure({ ...physics.settings, running: false }, [], "walls", "square");
  const a = physics.add("circle", .2, .4)!;
  const b = physics.add("triangle", .4, .4)!;
  const c = physics.add("hexagon", .4, .65)!;
  const ab = physics.connectBodies(a.id, b.id, "strut")!;
  const bc = physics.connectBodies(b.id, c.id, "spring")!;
  const ca = physics.connectBodies(c.id, a.id, "strut")!;
  assert.equal(physics.connectors.length, 3, "a triangle is an ordinary three-edge assembly");
  assert.equal(physics.connectedShapes(a.id).length, 3, "all linked objects form one draggable component");
  assert.equal(physics.connectBodies(a.id, b.id), null, "duplicate connections are rejected");
  assert.equal(ab.constraints.length, 1);
  assert.equal(bc.mode, "spring");
  physics.updateConnector(bc.id, { mode: "strut" });
  assert.equal(bc.mode, "strut", "an existing connector can change type without replacing endpoints");

  const oldA = { ...a.master.position }, oldB = { ...b.master.position }, oldC = { ...c.master.position };
  assert.equal(physics.grab(.2, .4), true);
  physics.moveGrab(.25, .45);
  close(a.master.position.x - oldA.x, 50);
  close(a.master.position.y - oldA.y, 50);
  close(b.master.position.x - oldB.x, 50);
  close(b.master.position.y - oldB.y, 50);
  close(c.master.position.x - oldC.x, 50);
  close(c.master.position.y - oldC.y, 50);
  physics.release();

  physics.configure({ ...physics.settings, connectorScale: 1.75 }, [], "walls", "square");
  const snapshot = physics.snapshotScene();
  assert.equal(snapshot.connectors?.length, 3);
  const restored = lab();
  restored.configure({ ...restored.settings, running: false }, [], "walls", "square");
  restored.restoreScene(snapshot);
  assert.equal(restored.settings.connectorScale, 1.75);
  assert.equal(restored.connectors.length, 3);
  assert.equal(restored.connectedShapes(restored.shapes[0].id).length, 3);
  assert.equal(restored.connectors[1].mode, "strut");
  assert.equal(restored.removeConnector(restored.connectors[0].id), true);
  assert.equal(restored.connectors.length, 2);
  assert.equal(ca.bodyAId, c.id);
  physics.dispose();
  restored.dispose();
}

// A link crossing a torus seam uses the short periodic image and keeps both
// equivalent constraints so either real endpoint receives its share of force.
{
  const physics = lab();
  physics.configure({ ...physics.settings, running: false }, [], "toroidal", "square");
  const left = physics.add("circle", .98, .5)!;
  const right = physics.add("circle", .02, .5)!;
  const seam = physics.connectBodies(left.id, right.id, "spring")!;
  close(seam.restLength, physics.width * .04, 1);
  assert.equal(seam.constraints.length, 2);
  const endpoints = physics.connectorEndpoints(seam)!;
  close(Math.abs(endpoints.b.x - endpoints.a.x), physics.width * .04, 1);
  physics.dispose();
}
// Every catalog silhouette has a finite outline and can become a real Matter
// body. Most custom outlines use equal-area sizing; thin bars retain square-cell
// dimensions so their requested width and length remain literal.
{
  const basicKinds: BodyKind[] = [
    "circle", "ellipse", "box", "square", "triangle", "pentagon", "hexagon", "octagon",
    "polygon", "trapezoid", "chamfer", "capsule", "star", "star6", "arrow", "chevron", "concave", "ushape",
  ];
  const customKinds = BODY_SHAPE_OPTIONS.map(option => option.value).filter(kind => !basicKinds.includes(kind));
  for (const kind of customKinds) {
    const polygon = getBodyShapePolygon(kind);
    assert.ok(polygon && polygon.length >= 3, `${kind} has a closed outline`);
    assert.ok(polygon.every(point => Number.isFinite(point.x) && Number.isFinite(point.y)), `${kind} vertices are finite`);
  }
  const physics = lab();
  physics.setObjectCount(customKinds.length, customKinds, () => .5);
  assert.equal(physics.shapes.length, customKinds.length);
  const equalArea = Math.PI * 60 * 60 / 4;
  const barAreaScale: Partial<Record<BodyKind, number>> = {
    "bar-1x11": 1 / 11,
    "bar-1x22": 2 / 11,
    "bar-2x11": 2 / 11,
    "bar-3x11": 3 / 11,
  };
  for (const kind of customKinds) {
    const shape = physics.shapes.find(item => item.kind === kind);
    assert.ok(shape, `${kind} creates a Matter collision body`);
    const expectedArea = equalArea * (barAreaScale[kind] ?? 1);
    assert.ok(Math.abs(shape.master.area - expectedArea) < 4, `${kind} uses its intended size scale`);
  }
  physics.dispose();
}

// The mix stays balanced when applied, dispersed, and resized through the
// object budget; parked bodies retain their identities.
{
  const physics = lab();
  const original = Array.from({ length: 8 }, (_, index) =>
    physics.add("circle", .1 + index * .08, .5, { x: index * .1, y: 0 })!);
  const ids = original.map(shape => shape.id);
  const positions = original.map(shape => ({ ...shape.master.position }));
  const mix: BodyKind[] = ["pentomino-x", "pentomino-i"];
  physics.setAllShapesToKinds(mix, () => .5);
  const count = (kind: BodyKind) => physics.shapes.filter(shape => shape.kind === kind).length;
  assert.deepEqual([count(mix[0]), count(mix[1])].sort(), [4, 4]);
  assert.deepEqual(physics.shapes.map(shape => shape.id), ids);
  physics.shapes.forEach((shape, index) => {
    close(shape.master.position.x, positions[index].x);
    close(shape.master.position.y, positions[index].y);
  });
  physics.setObjectCount(7, mix, () => .5);
  assert.deepEqual([count(mix[0]), count(mix[1])].sort(), [3, 4]);
  physics.setObjectCount(2, mix, () => .5);
  assert.deepEqual([count(mix[0]), count(mix[1])].sort(), [1, 1]);
  assert.equal(physics.parkedCount, 6);
  physics.setObjectCount(8, mix, () => .5);
  assert.deepEqual([count(mix[0]), count(mix[1])].sort(), [4, 4]);
  assert.equal(physics.parkedCount, 0);
  physics.setObjectCount(200, mix, seededRandom());
  assert.deepEqual([count(mix[0]), count(mix[1])], [100, 100]);
  physics.setObjectCount(199, mix, seededRandom());
  assert.deepEqual([count(mix[0]), count(mix[1])].sort((a, b) => a - b), [99, 100]);
  physics.setObjectCount(200, mix, seededRandom());
  assert.deepEqual([count(mix[0]), count(mix[1])], [100, 100]);
  const dispersed = lab();
  const result = await dispersed.disperse("circle", 7, {
    random: seededRandom(), kinds: mix, reduceCountToFit: false,
  });
  assert.equal(result.added, 7);
  const dispersedCounts = mix.map(kind => dispersed.shapes.filter(shape => shape.kind === kind).length).sort();
  assert.deepEqual(dispersedCounts, [3, 4]);
  dispersed.dispose();
  physics.dispose();
}

// Fit-aware budget additions avoid occupied outlines across torus seams,
// preserve unavailable objects in the parked list, and leave Old method overlap
// behavior unchanged.
{
  const physics = lab();
  physics.configure({
    ...physics.settings, packingMode: "fit-aware", objectLimit: 40, size: 60,
  }, [], "toroidal", "square");
  const first = physics.add("circle", .02, .5);
  assert.ok(first);
  assert.equal(physics.add("circle", .98, .5), null, "a new placement cannot overlap through the torus seam");
  const result = physics.setObjectCount(8, ["circle", "triangle"], seededRandom());
  assert.equal(result.placed, 8);
  assert.equal(physics.countOverlappingPairs(), 0);
  for (const shape of physics.shapes) {
    const others = physics.shapes
      .filter(other => other !== shape)
      .flatMap(other => other.copies.map(copy => copy.body));
    assert.equal(Matter.Query.collides(shape.master, others).length, 0);
  }

  const beforeModeSwitch = physics.snapshotScene();
  physics.configure({ ...physics.settings, packingMode: "old" }, [], "toroidal", "square");
  physics.configure({ ...physics.settings, packingMode: "fit-aware" }, [], "toroidal", "square");
  const afterModeSwitch = physics.snapshotScene();
  assert.deepEqual(
    afterModeSwitch.items.map(item => [item.id, item.x, item.y, item.angle, item.vx, item.vy]),
    beforeModeSwitch.items.map(item => [item.id, item.x, item.y, item.angle, item.vx, item.vy]),
    "switching packing methods preserves the current arrangement and motion",
  );

  physics.configure({ ...physics.settings, sizeScale: 30 }, [], "toroidal", "square");
  const crowded = physics.setObjectCount(12, "circle", seededRandom());
  assert.ok(crowded.placed < crowded.requested, "oversized objects report a partial fit");
  assert.equal(crowded.parked, 12 - crowded.placed, "unplaced objects remain recoverable");
  assert.equal(physics.allShapes.length, 12);

  const oldMethod = lab();
  oldMethod.setObjectCount(8, "circle", () => .5);
  assert.equal(oldMethod.countOverlappingPairs(), 28, "Old method retains its original overlap-friendly behavior");
  oldMethod.dispose();
  physics.dispose();
}

// The settle workflow counts real, deep Matter contacts but ignores a shape's
// own periodic copies and shallow contact tolerance.
{
  const physics = lab();
  physics.configure({ ...physics.settings, running: true, airDrag: 0, fieldStrength: 0 }, [], "toroidal", "square");
  physics.add("circle", .5, .5);
  physics.add("circle", .52, .5);
  physics.step();
  assert.equal(physics.countPenetratingPairs(), 1);
  physics.configure({ ...physics.settings, sizeScale: .1 }, [], "toroidal", "square");
  physics.step();
  assert.equal(physics.countPenetratingPairs(), 0);
  physics.dispose();
}

// The outline force-fit reads rendered geometry even when Fuzzy Packing uses
// a much smaller hidden physics footprint, and wraps correctly across seams.
{
  const physics = lab();
  physics.configure({
    ...physics.settings, allowVisualOverlap: true, collisionFootprint: 20,
    fuzzyOverlapAllowance: 0, bodyOutlineWidth: 2,
  }, [], "toroidal", "square");
  const first = physics.add("circle", .02, .5)!;
  const second = physics.add("circle", .98, .5)!;
  assert.ok(first && second);
  assert.equal(first.collisionScale, .2);
  assert.equal(physics.countOverlappingPairs(), 0, "the reduced fuzzy footprints do not collide");
  assert.equal(physics.countVisibleOutlineOverlapsAt(1, null, 1), 1,
    "the full rendered circles still overlap across the toroidal seam");
  assert.equal(physics.countVisibleOutlineOverlapsAt(.5, null, 1), 0,
    "the smaller visible size separates both fill and stroke");
  physics.dispose();
}

// Constraint sets are unions; direction changes rotate travel coherently, and
// Matter collision angular response is carried into discrete orientation jumps.
{
  const union = allowedRotationAngles(["45-degree", "90-degree"]);
  assert.equal(union.length, 8, "45° plus 90° resolves to the 45° orientation set");
  assert.equal(allowedRotationAngles(["penrose"]).length, 10, "Penrose uses ten 36° orientations");
  const heatAngles = allowedRotationAngles([
    "heat-angle-0", "heat-angle-36", "heat-angle-72",
    "heat-angle-90", "heat-angle-137", "heat-angle-223",
  ]);
  assert.deepEqual(
    heatAngles.map(angle => Math.round(angle * 180 / Math.PI)),
    [0, 36, 72, 90, 137, 223],
    "Heat Advisory choices are exact, independently selectable orientations",
  );
  const mixedAngles = allowedRotationAngles(["90-degree", "heat-angle-137", "heat-angle-223"]);
  for (const degree of [0, 90, 180, 270, 137, 223]) {
    assert.ok(mixedAngles.some(angle => Math.abs(angle * 180 / Math.PI - degree) < 1e-8),
      `mixed rotation choices include ${degree}°`);
  }
  const snapped = snapRotationAngle(Math.PI / 4 + .2, ["45-degree", "90-degree"]);
  close(snapped, Math.PI / 4, 1e-8);
  const balanced = randomAngleDistribution(7, [0, Math.PI / 2], () => .5);
  assert.equal(balanced.filter(angle => angle === 0).length, 4);
  assert.equal(balanced.filter(angle => angle === Math.PI / 2).length, 3,
    "distribution spreads objects as evenly as possible across selected angles");

  const physics = lab();
  physics.configure({
    ...physics.settings, rotationConstraints: ["45-degree", "90-degree"], directionRandomization: 0,
  }, [], "toroidal", "square");
  const shape = physics.add("triangle", .4, .5, { x: 2, y: 0 })!;
  const originalAngle = shape.master.angle;
  physics.setSelectedDirectionRandomization(shape.id, 55, () => .9);
  const turn = Math.atan2(
    Math.sin(shape.master.angle - originalAngle),
    Math.cos(shape.master.angle - originalAngle),
  );
  const velocity = Matter.Body.getVelocity(shape.master);
  close(Math.atan2(velocity.y, velocity.x), turn, 1e-7);
  assert.ok(union.some(angle => Math.abs(Math.atan2(Math.sin(shape.master.angle - angle), Math.cos(shape.master.angle - angle))) < 1e-8));

  const steppedShape = physics.add("triangle", .75, .5, { x: 1, y: 0 })!;
  for (let level = 1; level <= 100; level++) {
    physics.setSelectedDirectionRandomization(steppedShape.id, level, () => .75);
  }
  close(steppedShape.master.angle, Math.PI / 2, 1e-8, "small slider increments accumulate until the next allowed angle");
  close(Math.atan2(
    Matter.Body.getVelocity(steppedShape.master).y,
    Matter.Body.getVelocity(steppedShape.master).x,
  ), Math.PI / 2, 1e-7);

  Matter.Body.setAngularVelocity(shape.master, .18);
  physics.step();
  assert.ok(union.some(angle => Math.abs(Math.atan2(Math.sin(shape.master.angle - angle), Math.cos(shape.master.angle - angle))) < 1e-8));
  close(Matter.Body.getAngularVelocity(shape.master), 0, 1e-8);

  const before = physics.snapshotScene();
  const restored = lab();
  restored.configure({ ...physics.settings }, [], "toroidal", "square");
  restored.restoreScene(before);
  close(restored.shapes[0].master.angle, shape.master.angle, 1e-8);
  close(restored.shapes[0].rotationBaseAngle, shape.rotationBaseAngle, 1e-8);
  physics.dispose();
  restored.dispose();
}

{
  const physics = lab();
  physics.configure({
    ...physics.settings, rotationConstraints: ["90-degree"],
  }, [], "toroidal", "square");
  const shapes = [
    physics.add("circle", .25, .5, { x: 1.5, y: -.25 })!,
    physics.add("triangle", .75, .5, { x: -.5, y: 2 })!,
  ];
  shapes.forEach((shape, index) => Matter.Body.setAngle(shape.master, index * .23, false));
  const before = shapes.map(shape => ({
    position: { ...shape.master.position },
    velocity: Matter.Body.getVelocity(shape.master),
  }));
  assert.equal(physics.distributeRotationAngles(() => .4), shapes.length);
  shapes.forEach((shape, index) => {
    const angle = shape.master.angle;
    assert.ok(allowedRotationAngles(["90-degree"]).some(candidate =>
      Math.abs(Math.atan2(Math.sin(angle - candidate), Math.cos(angle - candidate))) < 1e-8),
    "button uses the selected constraint set");
    close(shape.master.position.x, before[index].position.x, 1e-8);
    close(shape.master.position.y, before[index].position.y, 1e-8);
    close(Matter.Body.getVelocity(shape.master).x, before[index].velocity.x, 1e-8);
    close(Matter.Body.getVelocity(shape.master).y, before[index].velocity.y, 1e-8);
  });
  physics.dispose();
}

{
  const physics = lab();
  physics.configure({
    ...physics.settings, rotationConstraints: ["heat-angle-90", "heat-angle-137"],
  }, [], "toroidal", "square");
  const removedAngle = physics.add("circle", .25, .5)!;
  const retainedAngle = physics.add("circle", .75, .5)!;
  Matter.Body.setAngle(removedAngle.master, Math.PI / 2, false);
  Matter.Body.setAngle(retainedAngle.master, 137 * Math.PI / 180, false);
  physics.configure({
    ...physics.settings, rotationConstraints: ["heat-angle-137"],
  }, [], "toroidal", "square");
  close(removedAngle.master.angle, 137 * Math.PI / 180, 1e-8,
    "objects at a deselected angle are reassigned to a remaining allowed angle");
  close(retainedAngle.master.angle, 137 * Math.PI / 180, 1e-8,
    "objects already at a still-allowed angle keep that angle");
  physics.configure({
    ...physics.settings, rotationConstraints: [],
  }, [], "toroidal", "square");
  assert.notEqual(removedAngle.master.angle, 137 * Math.PI / 180,
    "clearing the final constraint gives active objects unrestricted random angles");
  physics.dispose();
}

{
  const physics = lab();
  const shape = physics.add("pentomino-x", .5, .5)!;
  const originalVertices = shape.master.vertices.length;
  assert.equal(physics.setSelectedCurveSettings(shape.id, { ...DEFAULT_SWISS_CROSS_CURVE, variation: 40, seed: 77 }), true);
  assert.ok(shape.master.vertices.length > originalVertices, "rounded curve geometry is used by Matter collision bodies");
  const snapshot = physics.snapshotScene();
  const restored = lab();
  restored.restoreScene(snapshot);
  assert.deepEqual(restored.shapes[0].curveSettings, shape.curveSettings, "scene history preserves curve parameters and seed");
  assert.equal(restored.shapes[0].master.vertices.length, shape.master.vertices.length, "restoration rebuilds the same curve collision geometry");
  assert.equal(physics.setSelectedCurveSettings(shape.id, null), true);
  assert.equal(shape.curveSettings, null, "restoring the original removes the curve treatment");
  physics.dispose();
  restored.dispose();
}

for (const option of BODY_SHAPE_OPTIONS.filter(option =>
  ["circle", "star", "penrose-dart"].includes(option.value))) {
  const physics = lab();
  const shape = physics.add(option.value, .5, .5);
  assert.ok(shape, `${option.label} can be added before conversion`);
  assert.equal(physics.setSelectedCurveSettings(shape.id, {
    ...DEFAULT_SWISS_CROSS_CURVE,
    sourceOutline: getBezierSourceOutline(option.value, shape.polygonSides, shape.baseChamfer / shape.baseSize),
  }), true, `${option.label} accepts the shared Bézier conversion`);
  assert.ok(shape.curveSettings?.sourceOutline && shape.master.vertices.length >= 3, `${option.label} keeps its outline in the Matter body`);
  physics.dispose();
}

{
  const physics = lab();
  const variants = [
    { id: "soft-circle", name: "Soft circle", kind: "circle" as const,
      curve: { ...DEFAULT_SWISS_CROSS_CURVE, cornerRadius: 400, variation: 60,
        sourceOutline: getBezierSourceOutline("circle") } },
    { id: "soft-star", name: "Soft star", kind: "star" as const,
      curve: { ...DEFAULT_SWISS_CROSS_CURVE, cornerRadius: 220, variation: 30,
        sourceOutline: getBezierSourceOutline("star") } },
  ];
  registerBezierShapeVariants(variants);
  const selections = variants.map(variant => bezierShapeSelection(variant.id));
  physics.setObjectCount(8, selections, () => .4);
  assert.equal(physics.shapes.filter(shape => shape.selectionKind === selections[0]).length, 4);
  assert.equal(physics.shapes.filter(shape => shape.selectionKind === selections[1]).length, 4);
  assert.ok(physics.shapes.every(shape => shape.curveSettings), "all populated variants keep their curve geometry");
  physics.setObjectCount(3, selections);
  physics.setObjectCount(10, selections);
  assert.equal(physics.shapes.filter(shape => shape.selectionKind === selections[0]).length, 5);
  assert.equal(physics.shapes.filter(shape => shape.selectionKind === selections[1]).length, 5);
  const saved = physics.snapshotScene();
  physics.restoreScene(saved);
  assert.deepEqual(physics.shapes.map(shape => shape.selectionKind), saved.items.slice(0, 10).map(item => item.selectionKind));
  physics.dispose();
  registerBezierShapeVariants([]);
}

console.log("Strut/spring graphs, seam links, representative Bézier bodies, reusable mixed variants, and scene history passed.");
