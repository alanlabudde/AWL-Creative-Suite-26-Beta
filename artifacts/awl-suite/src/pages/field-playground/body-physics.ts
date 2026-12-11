import Matter from "matter-js";
import decomp from "poly-decomp";
import { aspectScale, sampleGradient, wrap01, type FieldAspect, type FieldBoundary, type FieldSource } from "./field-model";
import {
  DEFAULT_SHAPE_COLORS, HEAT_ADVISORY_ANGLE_OPTIONS, type BodyKind, type ObjectRandomizationOptions, type PhysicsSettings,
  type RotationConstraint, type DecorativeInnerFillMode,
} from "./body-controls";
import { balancedShapeKinds, getBodyShapePolygon } from "./body-shape-catalog";
import { type BodyConnector, type ConnectorEdit, type ConnectorMode, type ConnectorSnapshot } from "./body-connectors";
import { PointerBumper } from "./pointer-bumper";
import { buildSolidConnector, removeSolidConnector, syncSolidCopies } from "./solid-connectors";
import { excludeConnectorEndpoints } from "./connector-collisions";
import {
  buildCurveOutline,
  getCurveGeometry,
  traceCurve,
  getBezierSourceOutline,
  resolveBodySelection,
  type BodySelection,
  type ShapeCurveSettings,
} from "./body-shape-curves";
import { outlineArea, outlineCenter } from "./organic-silhouette";
import type { CurveGeometry, CurvePoint } from "./body-shape-curves";
import { fuzzyCollisionScale } from "./fuzzy-packing";
import { RigidClump, type RigidClumpSeed } from "./rigid-clump";
import { CLUMP_FLASH_MS, clumpColor } from "./clump-colors";
import { countVisibleOutlineOverlaps, type OutlinePoint, type VisibleOutlineShape } from "./visible-outline-overlap";
import {
  clumpShapesMatch, planClumpSizes, DEFAULT_CLUMPING_SETTINGS,
  type ClumpingSettings,
} from "./clumping";

const curvePartsCache = new WeakMap<CurveGeometry, CurvePoint[][]>();

function curveCollisionParts(geometry: CurveGeometry) {
  const cached = curvePartsCache.get(geometry);
  if (cached) return cached;
  const polygon = geometry.collision.map(p => [p.x, p.y]);
  decomp.makeCCW(polygon);
  // Exact simplified boundary; do not apply Matter's scale-dependent
  // collinearity threshold, which used to erase shallow circle concavities.
  const chunks: number[][][] = decomp.quickDecomp(polygon);
  const parts = chunks.map(chunk => chunk.map(([x, y]) => ({ x, y })));
  const expected = Math.abs(outlineArea(geometry.collision));
  const actual = parts.reduce((sum, part) => sum + Math.abs(outlineArea(part)), 0);
  if (!parts.length || !Number.isFinite(actual) || Math.abs(actual - expected) > expected * .005) {
    throw new Error("The simplified biomorphic collision outline could not be built faithfully. Try lower shape detail.");
  }
  curvePartsCache.set(geometry, parts);
  return parts;
}

function distanceToLine(point: OutlinePoint, a: OutlinePoint, b: OutlinePoint) {
  const dx = b.x - a.x, dy = b.y - a.y;
  const length = Math.hypot(dx, dy);
  if (length < 1e-12) return Math.hypot(point.x - a.x, point.y - a.y);
  return Math.abs(dy * point.x - dx * point.y + b.x * a.y - b.y * a.x) / length;
}

function splitCubic(p0: OutlinePoint, p1: OutlinePoint, p2: OutlinePoint, p3: OutlinePoint) {
  const midpoint = (a: OutlinePoint, b: OutlinePoint) => ({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 });
  const p01 = midpoint(p0, p1), p12 = midpoint(p1, p2), p23 = midpoint(p2, p3);
  const p012 = midpoint(p01, p12), p123 = midpoint(p12, p23);
  const center = midpoint(p012, p123);
  return {
    left: [p0, p01, p012, center] as const,
    right: [center, p123, p23, p3] as const,
  };
}

function appendFlattenedCubic(
  output: OutlinePoint[], p0: OutlinePoint, p1: OutlinePoint, p2: OutlinePoint, p3: OutlinePoint,
  tolerance: number, depth = 0,
) {
  if (depth >= 14 || Math.max(distanceToLine(p1, p0, p3), distanceToLine(p2, p0, p3)) <= tolerance) {
    output.push(p3);
    return;
  }
  const split = splitCubic(p0, p1, p2, p3);
  appendFlattenedCubic(output, ...split.left, tolerance, depth + 1);
  appendFlattenedCubic(output, ...split.right, tolerance, depth + 1);
}

function sampleRenderedCurve(
  points: readonly CurvePoint[], polygonized: boolean, transform: (point: CurvePoint) => OutlinePoint, tolerance: number,
) {
  if (!points.length) return [];
  const polygon = [transform(points[0])];
  for (let i = 0; i < points.length; i++) {
    const a = points[(i + points.length - 1) % points.length];
    const b = points[i];
    const c = points[(i + 1) % points.length];
    const d = points[(i + 2) % points.length];
    const end = transform(c);
    if (polygonized) polygon.push(end);
    else {
      const c1 = transform({ x: b.x + (c.x - a.x) / 6, y: b.y + (c.y - a.y) / 6 });
      const c2 = transform({ x: c.x - (d.x - b.x) / 6, y: c.y - (d.y - b.y) / 6 });
      appendFlattenedCubic(polygon, polygon[polygon.length - 1], c1, c2, end, tolerance);
    }
  }
  if (polygon.length > 1 && Math.hypot(
    polygon[polygon.length - 1].x - polygon[0].x,
    polygon[polygon.length - 1].y - polygon[0].y,
  ) < 1e-8) polygon.pop();
  return polygon;
}

// Matter owns integration, SAT, convex decomposition, mass, inertia, constraints
// and ALL contact response. This adapter only supplies a periodic neighbourhood.
Matter.Common.setDecomp(decomp);
const { Bodies, Body, Composite, Constraint, Engine, Query, Vector } = Matter;
export const WORLD_HEIGHT = 1000;
export const BODY_LIMIT = 200;
export const PHYSICS_STEP = 1000 / 120;
const MUTUAL_GRAVITY_G = 12;
const MAX_MUTUAL_GRAVITY_ACCELERATION = 0.0008;
// Off-screen images exist to supply contacts to real, central bodies. For
// independent bodies their mutual contacts are discarded at the next sync and
// cannot affect a central body. Exclude those redundant contacts using Matter's
// native filtering, not a replacement collision solver.
const PERIODIC_IMAGE_CATEGORY = 0x40000000;

export const DEFAULT_PHYSICS: PhysicsSettings = {
  running: true, fieldStrength: 1, bounce: 0.7, friction: 0.12,
  packingMode: "old", rotationConstraints: [],
  mutualGravityEnabled: true, mutualGravityStrength: 1,
  universalObjectGravity: 100, respectIndividualGravity: true, repellersAttractEachOther: false,
  airDrag: 0.008, density: 0.001, size: 60, weightScale: 1, chamfer: 12, color: "#f2cc76",
  objectColorMode: "shape",
  shapeColorMode: "manual",
  shapeColors: { ...DEFAULT_SHAPE_COLORS },
  paletteColors: ["#ff1744", "#ffea00", "#2979ff"],
  customPaletteColors: ["#ff1744", "#ffea00", "#2979ff"],
  paletteSize: 3,
  palettePreset: "vivid-primary",
  directionalGradient: false,
  fastLivePreview: false,
  universalColorOverride: false, universalColor: "#f2cc76",
  bodyOutlineWidth: 1.5, bodyOutlineColor: "#132e37",
  objectOpacity: 100,
  directionRandomization: 0,
  connectorScale: 1,
  solidConnectors: false,
  connectorSpringStiffness: 0.002,
  connectorSpringDamping: 0.025,
  showHeadingMarkers: true,
  headingMarkerWidth: 1.5, headingMarkerColor: "#132e37",
  showCollisionFill: false, collisionFillMode: "darker", collisionCustomFillColor: "#253c70",
  showDecorativeInnerFill: false, decorativeInnerSize: 50, decorativeInnerOpacity: 50,
  decorativeInnerFillMode: "complementary-light",
  lockField: true, polygonSides: 7, sizeScale: 1, objectLimit: 200,
  allowVisualOverlap: false, collisionFootprint: 50, showCollisionOutlines: false,
  fuzzyOverlapAllowance: 0,
  pointerBounce: .85, pointerBumper: true,
  attractorsEnabled: false, repellersEnabled: false, rocketThrust: 0,
};

type Copy = { body: Matter.Body; tileX: number; tileY: number };
export type PhysicalShape = {
  id: number;
  kind: BodyKind;
  selectionKind: BodySelection;
  color: string;
  assignedColor: string;
  colorOverride: string | null;
  selectedColorOverride: string | null;
  sizeScaleOverride: number;
  weightScaleOverride: number;
  opacityOverride: number | null;
  directionLevel: number;
  rotationBaseAngle: number;
  outlineWidthOverride: number | null;
  outlineColorOverride: string | null;
  headingWidthOverride: number | null;
  headingColorOverride: string | null;
  showHeadingOverride: boolean | null;
  objectGravityOverride: number | null;
  size: number;
  baseSize: number;
  variationScale: number;
  collisionScale: number;
  baseDensity: number;
  baseChamfer: number;
  chamfer: number;
  polygonSides: number;
  curveSettings: ShapeCurveSettings | null;
  master: Matter.Body;
  copies: Copy[];
};
type Drag = {
  shape: PhysicalShape; local: Matter.Vector; target: Matter.Vector; constraints: Matter.Constraint[];
  group: PhysicalShape[];
  rigidImages?: Array<{ body: Matter.Body; tileX: number; tileY: number }>;
};
export type BodyStats = {
  count: number;
  contacts: number;
  seamContacts: number;
  clumps: number;
  formingClumps: number;
  clumpedBodies: number;
  clumpBuildFailures: number;
  clumpBuildWarning: string | null;
};
type ClumpContact = { aId: number; bId: number; tileDx: number; tileDy: number };
type ClumpContactProgress = { contact: ClumpContact; frames: number; missed: number };
type ClumpMemberOffset = { x: number; y: number };
type ClumpGroup = {
  id: number;
  rootId: number;
  members: number[];
  targetSize: number;
  state: "forming" | "locked";
  offsets: Map<number, ClumpMemberOffset>;
  links: Array<{ aId: number; bId: number }>;
  constraints: Matter.Constraint[];
  rigid?: RigidClump;
  rigidSeeds?: RigidClumpSeed[];
  rigidBuildError?: string;
  colorShift: number;
  formedAt: number;
  lastGrowthStep: number;
};
type RotationUnit = { body: Matter.Body; members: PhysicalShape[]; rigid?: RigidClump };
export type BodySceneItem = {
  directionOffset?: number;
  directionLevel?: number;
  rotationBaseAngle?: number;
  sizeScaleOverride?: number;
  weightScaleOverride?: number;
  opacityOverride?: number | null;
  outlineWidthOverride?: number | null;
  outlineColorOverride?: string | null;
  headingWidthOverride?: number | null;
  headingColorOverride?: string | null;
  showHeadingOverride?: boolean | null;
  objectGravityOverride?: number | null;
  id?: number; kind: BodyKind; selectionKind?: BodySelection; x: number; y: number; vx: number; vy: number; angle: number; angularVelocity: number;
  color: string; assignedColor?: string; colorOverride?: string | null; selectedColorOverride?: string | null;
  size: number; baseSize: number; variationScale: number; collisionScale: number;
  chamfer: number; baseChamfer: number; polygonSides: number;
  curveSettings?: ShapeCurveSettings | null;
  density: number; baseDensity?: number; friction: number; restitution: number; frictionAir: number;
};
export type BodySceneSnapshot = {
  items: BodySceneItem[]; selectedIndex: number | null;
  activeCount?: number; objectLimit?: number;
  connectors?: ConnectorSnapshot[];
  selectedConnectorId?: number | null;
  connectorScale?: number;
  solidConnectors?: boolean;
};

export type ObjectCountResult = { requested: number; placed: number; parked: number };

const TAU = Math.PI * 2;
const MATTER_REFERENCE_STEP = 1000 / 60;

function normalizeAngle(angle: number) {
  return ((angle % TAU) + TAU) % TAU;
}

export function allowedRotationAngles(constraints: readonly RotationConstraint[]) {
  const degrees = new Set<number>();
  if (constraints.includes("45-degree")) for (let angle = 0; angle < 360; angle += 45) degrees.add(angle);
  if (constraints.includes("90-degree")) for (let angle = 0; angle < 360; angle += 90) degrees.add(angle);
  // Penrose tile directions repeat every 36 degrees around a full turn.
  if (constraints.includes("penrose")) for (let angle = 0; angle < 360; angle += 36) degrees.add(angle);
  for (const option of HEAT_ADVISORY_ANGLE_OPTIONS) {
    if (constraints.includes(option.value)) degrees.add(option.degrees);
  }
  return Array.from(degrees).sort((a, b) => a - b).map(angle => angle * Math.PI / 180);
}

/** Make a shuffled, near-even assignment for discrete angles; use free angles when none are allowed. */
export function randomAngleDistribution(
  count: number,
  allowedAngles: readonly number[],
  random = Math.random,
) {
  const size = Math.max(0, Math.floor(count));
  const result = allowedAngles.length
    ? Array.from({ length: size }, (_, index) => allowedAngles[index % allowedAngles.length])
    : Array.from({ length: size }, () => random() * TAU);
  for (let index = result.length - 1; index > 0; index -= 1) {
    const swap = Math.floor(random() * (index + 1));
    [result[index], result[swap]] = [result[swap], result[index]];
  }
  return result;
}

export function snapRotationAngle(angle: number, constraints: readonly RotationConstraint[]) {
  const allowed = allowedRotationAngles(constraints);
  if (!allowed.length) return angle;
  const target = normalizeAngle(angle);
  return allowed.reduce((best, candidate) => {
    const distance = Math.abs(Math.atan2(Math.sin(target - candidate), Math.cos(target - candidate)));
    const bestDistance = Math.abs(Math.atan2(Math.sin(target - best), Math.cos(target - best)));
    return distance < bestDistance ? candidate : best;
  });
}

export type ConnectorEndpoints = { a: Matter.Vector; b: Matter.Vector };

function scaleBody(body: Matter.Body, factor: number) {
  const inertias = body.parts.map(part => part.inertia);
  Body.scale(body, factor, factor);
  // Matter scales compound vertices before moving the part centers, so its
  // inertia recomputation can drift. Uniform scaling has the exact s^4 law.
  body.parts.forEach((part, index) => Body.setInertia(part, inertias[index] * factor ** 4));
}

export function collisionFillColor(base: string, mode: PhysicsSettings["collisionFillMode"], custom: string) {
  if (mode === "custom") return custom;
  const match = /^#?([\da-f]{2})([\da-f]{2})([\da-f]{2})$/i.exec(base);
  if (!match) return custom;
  const [r, g, b] = match.slice(1).map(value => parseInt(value, 16) / 255);
  const max = Math.max(r, g, b), min = Math.min(r, g, b);
  const delta = max - min;
  let hue = 0;
  if (delta) {
    if (max === r) hue = ((g - b) / delta) % 6;
    else if (max === g) hue = (b - r) / delta + 2;
    else hue = (r - g) / delta + 4;
    hue *= 60;
    if (hue < 0) hue += 360;
  }
  let light = (max + min) / 2;
  const saturation = delta === 0 ? 0 : delta / (1 - Math.abs(2 * light - 1));
  if (mode === "darker") {
    light *= .48;
  } else {
    hue = (hue + (mode === "complementary" ? 180 : 120)) % 360;
    light = Math.max(.28, Math.min(.68, light));
  }
  const chroma = (1 - Math.abs(2 * light - 1)) * saturation;
  const section = hue / 60;
  const x = chroma * (1 - Math.abs(section % 2 - 1));
  let rgb: [number, number, number];
  if (section < 1) rgb = [chroma, x, 0];
  else if (section < 2) rgb = [x, chroma, 0];
  else if (section < 3) rgb = [0, chroma, x];
  else if (section < 4) rgb = [0, x, chroma];
  else if (section < 5) rgb = [x, 0, chroma];
  else rgb = [chroma, 0, x];
  const offset = light - chroma / 2;
  return `#${rgb.map(value => Math.round((value + offset) * 255).toString(16).padStart(2, "0")).join("")}`;
}

function mixHexColors(color: string, target: string, amount: number) {
  const parse = (value: string) => {
    const match = /^#?([\da-f]{2})([\da-f]{2})([\da-f]{2})$/i.exec(value);
    return match ? match.slice(1).map(channel => parseInt(channel, 16)) : [128, 128, 128];
  };
  const from = parse(color), to = parse(target);
  const mix = Math.max(0, Math.min(1, amount));
  return `#${from.map((value, index) =>
    Math.round(value * (1 - mix) + to[index] * mix).toString(16).padStart(2, "0"),
  ).join("")}`;
}

export function decorativeInnerFillColor(base: string, mode: DecorativeInnerFillMode) {
  if (mode === "complementary-dark") {
    return mixHexColors(collisionFillColor(base, "complementary", "#253c70"), "#000000", .2);
  }
  if (mode === "tertiary-light") {
    return mixHexColors(collisionFillColor(base, "tertiary", "#253c70"), "#ffffff", .24);
  }
  return mixHexColors(collisionFillColor(base, "complementary", "#253c70"), "#ffffff", .24);
}

function directionalPaletteGradient(
  ctx: CanvasRenderingContext2D,
  palette: readonly string[],
  points: readonly Matter.Vector[],
  center: Matter.Vector,
  angle: number,
) {
  if (palette.length < 2 || !points.length) return null;
  const axisX = Math.cos(angle), axisY = Math.sin(angle);
  let min = Infinity, max = -Infinity;
  for (const point of points) {
    const projection = (point.x - center.x) * axisX + (point.y - center.y) * axisY;
    min = Math.min(min, projection);
    max = Math.max(max, projection);
  }
  if (!Number.isFinite(min) || !Number.isFinite(max) || max - min < 0.01) return null;
  const gradient = ctx.createLinearGradient(
    center.x + axisX * min, center.y + axisY * min,
    center.x + axisX * max, center.y + axisY * max,
  );
  palette.forEach((color, index) => gradient.addColorStop(index / (palette.length - 1), color));
  return gradient;
}

function monochromeGradientStops(base: string) {
  const match = /^#?([\da-f]{2})([\da-f]{2})([\da-f]{2})$/i.exec(base);
  if (!match) return [base, base, base];
  const rgb = match.slice(1).map(value => parseInt(value, 16));
  const toHex = (channels: number[]) =>
    `#${channels.map(value => Math.max(0, Math.min(255, Math.round(value))).toString(16).padStart(2, "0")).join("")}`;
  const darker = toHex(rgb.map(value => value * 0.42));
  const lighter = toHex(rgb.map(value => value + (255 - value) * 0.55));
  return [darker, base, lighter];
}

export class BodyPhysics {
  readonly engine = Engine.create({ enableSleeping: false, positionIterations: 8, velocityIterations: 8, constraintIterations: 4 });
  readonly shapes: PhysicalShape[] = [];
  readonly connectors: BodyConnector[] = [];
  private parkedShapes: PhysicalShape[] = [];
  get parkedCount() { return this.parkedShapes.length; }
  get allShapes() { return [...this.shapes, ...this.parkedShapes]; }
  readonly pointer = new PointerBumper(this.engine);
  settings = { ...DEFAULT_PHYSICS };
  boundary: FieldBoundary = "toroidal";
  aspect: FieldAspect = "square";
  sources: readonly FieldSource[] = [];
  fieldSensitivity = 0;
  contacts = 0;
  seamContacts = 0;
  selectedId: number | null = null;
  selectedConnectorId: number | null = null;
  private nextId = 1;
  private nextConnectorId = 1;
  private walls: Matter.Body[] = [];
  private drag: Drag | null = null;
  private owners = new Map<number, { shape: PhysicalShape; copy: Copy }>();
  private colorSettingsSignature = "";
  private directionOffsets = new Map<number, number>();
  private rotationCarry = new Map<number, number>();
  private mutualGravityForces = new Float64Array(0);
  private mutualGravityMaxPairScales = new Float64Array(0);
  private periodicFilterHasConnectors = false;
  clumping: ClumpingSettings = { ...DEFAULT_CLUMPING_SETTINGS };
  private clumpGroups = new Map<number, ClumpGroup>();
  private clumpByBody = new Map<number, number>();
  private clumpContactFrames = new Map<string, ClumpContactProgress>();
  private clumpRequiredBodies = new Set<number>();
  private clumpTargets: number[] = [];
  private nextClumpTarget = 0;
  private nextClumpId = 1;
  private deferRigidClumpRebuild = false;
  private rigidClumpGeometryDirty = false;
  private physicsStepIndex = 0;

  setDeferRigidClumpRebuild(defer: boolean) {
    if (this.deferRigidClumpRebuild === defer) return;
    this.deferRigidClumpRebuild = defer;
    if (defer || !this.rigidClumpGeometryDirty) return;
    this.rigidClumpGeometryDirty = false;
    let removedRigid = false;
    this.clumpGroups.forEach(group => {
      group.rigidBuildError = undefined;
      if (!group.rigid) return;
      this.removeRigidClump(group, false);
      removedRigid = true;
    });
    if (removedRigid) {
      this.rebuildConnectorConstraints();
      Matter.Pairs.clear(this.engine.pairs);
    }
    this.rebuildClumpConstraints();
  }

  private filterPeriodicCopy(body: Matter.Body, tileX: number, tileY: number) {
    const image = this.boundary === "toroidal" && !this.connectors.length && (tileX !== 0 || tileY !== 0);
    body.collisionFilter.category = image ? PERIODIC_IMAGE_CATEGORY : 1;
    body.collisionFilter.mask = image ? ~PERIODIC_IMAGE_CATEGORY : 0xffffffff;
  }

  private updatePeriodicNeighborhood() {
    if (this.boundary !== "toroidal" || !this.shapes.length) return;
    // Keep all artwork/hit-test copies, but only integrate images that can
    // contact a real body this step. Rotation-safe enclosing radii plus a
    // motion margin make this a conservative broad phase, not approximate
    // collision geometry. Constraint graphs and active gestures use the full
    // neighborhood because their endpoints may move before collision testing.
    const full = this.connectors.length > 0 || this.interacting;
    const radii = new Map<number, number>();
    let maxRadius = 0;
    if (!full) for (const shape of this.shapes) {
      const { bounds, position } = shape.master;
      const radius = Math.hypot(
        Math.max(position.x - bounds.min.x, bounds.max.x - position.x),
        Math.max(position.y - bounds.min.y, bounds.max.y - position.y),
      ) + 32 + Math.hypot(shape.master.velocity.x, shape.master.velocity.y) * 2;
      radii.set(shape.id, radius);
      maxRadius = Math.max(maxRadius, radius);
    }
    const present = new Set(Composite.allBodies(this.engine.world).map(body => body.id));
    const add: Matter.Body[] = [], remove: Matter.Body[] = [];
    for (const shape of this.shapes) for (const { body, tileX, tileY } of shape.copies) {
      if (this.rigidClumpFor(shape.id)) {
        if (present.has(body.id)) remove.push(body);
        continue;
      }
      const radius = radii.get(shape.id) ?? 0;
      // A copy only needs to join the solver when it can overlap the base
      // tile, expanded by the largest possible opposing body. Using the
      // scene-wide occupied bounds here activates every image in a packed
      // torus and multiplies collision pairs unnecessarily.
      const needed = full || this.clumpRequiredBodies.has(body.id) || (!tileX && !tileY)
        || (body.position.x + radius >= -maxRadius
          && body.position.x - radius <= this.width + maxRadius
          && body.position.y + radius >= -maxRadius
          && body.position.y - radius <= this.height + maxRadius);
      if (needed && !present.has(body.id)) add.push(body);
      if (!needed) {
        if (present.has(body.id)) remove.push(body);
        // Omitted copies aren't integrated/cleared by Engine.update.
        body.force.x = body.force.y = body.torque = 0;
      }
    }
    if (remove.length) Composite.remove(this.engine.world, remove);
    if (add.length) Composite.add(this.engine.world, add);
    if (remove.length || add.length) Matter.Pairs.clear(this.engine.pairs);
  }

  constructor() {
    this.engine.gravity.scale = 0;
  }
  get width() { return WORLD_HEIGHT * aspectScale(this.aspect); }
  get height() { return WORLD_HEIGHT; }
  get stats(): BodyStats {
    const groups = Array.from(this.clumpGroups.values());
    const failures = groups.filter(group => group.rigidBuildError);
    return {
      count: this.shapes.length,
      contacts: this.contacts,
      seamContacts: this.seamContacts,
      clumps: groups.filter(group => group.state === "locked").length,
      formingClumps: groups.filter(group => group.state === "forming").length,
      clumpedBodies: groups.reduce((sum, group) => sum + group.members.length, 0),
      clumpBuildFailures: failures.length,
      clumpBuildWarning: failures[0]?.rigidBuildError ?? null,
    };
  }
  get interacting() { return !!this.drag || !!this.pointer.point; }
  private get activeCollisionScale() {
    return fuzzyCollisionScale(this.settings);
  }

  configureClumping(settings: ClumpingSettings) {
    const previous = this.clumping;
    this.clumping = {
      ...settings,
      minimumSize: Math.max(0, Math.min(BODY_LIMIT, Math.round(settings.minimumSize))),
      maximumSize: Math.max(0, Math.min(BODY_LIMIT, Math.round(settings.maximumSize))),
      groupSizePercent: Math.max(0, Math.min(100, settings.groupSizePercent)),
      matchBy: [...settings.matchBy],
    };
    if (this.clumping.mode === "off") {
      this.releaseAllClumps();
      return;
    }
    if (this.clumping.mode === "continue" && previous.mode !== "continue") {
      this.clumpGroups.forEach(group => { group.state = "locked"; });
      if (this.clumpGroups.size) this.rebuildClumpConstraints();
    }
    this.refreshClumpTargets();
    const eligibilityChanged = previous.mode !== this.clumping.mode
      || previous.formationMode !== this.clumping.formationMode
      || previous.matchBy.join("|") !== this.clumping.matchBy.join("|")
      || previous.matchMode !== this.clumping.matchMode
      || previous.minimumSize !== this.clumping.minimumSize
      || previous.maximumSize !== this.clumping.maximumSize
      || previous.maximumUsesBudget !== this.clumping.maximumUsesBudget
      || previous.useEqualGroupPercentage !== this.clumping.useEqualGroupPercentage
      || previous.groupSizePercent !== this.clumping.groupSizePercent;
    if (eligibilityChanged) {
      this.clumpContactFrames.clear();
    }
    if (previous.formationMode !== this.clumping.formationMode) {
      this.release();
      this.clumpGroups.forEach(group => {
        group.rigidBuildError = undefined;
        this.removeRigidClump(group, false);
      });
      this.rebuildConnectorConstraints();
      Matter.Pairs.clear(this.engine.pairs);
      this.rebuildClumpConstraints();
    }
  }

  private refreshClumpTargets() {
    const equalGroups = this.clumping.useEqualGroupPercentage;
    const minimum = equalGroups ? 2 : this.clumping.minimumSize;
    const maximum = equalGroups
      ? this.shapes.length
      : this.clumping.maximumUsesBudget ? this.shapes.length : this.clumping.maximumSize;
    this.clumpTargets = planClumpSizes(
      this.shapes.length,
      this.clumping.groupSizePercent,
      minimum,
      maximum,
      equalGroups,
    ).groups;
    this.nextClumpTarget = Math.min(this.clumpGroups.size, this.clumpTargets.length);
  }

  private clumpSizeLimits() {
    const minimum = this.clumping.useEqualGroupPercentage ? 2 : this.clumping.minimumSize;
    const maximum = this.clumping.useEqualGroupPercentage || this.clumping.maximumUsesBudget
      ? this.shapes.length : this.clumping.maximumSize;
    return {
      minimum: Math.max(2, minimum),
      maximum: Math.max(0, Math.min(this.shapes.length, maximum)),
    };
  }

  private targetSizeForNewClump(a: PhysicalShape, b: PhysicalShape) {
    const { minimum, maximum } = this.clumpSizeLimits();
    if (this.clumping.useEqualGroupPercentage && this.clumping.groupSizePercent <= 0) return 0;
    const available = this.shapes.filter(shape =>
      (shape.id === a.id || shape.id === b.id)
      || (!this.clumpByBody.has(shape.id)
        && clumpShapesMatch(a, shape, this.clumping, this.settings.universalObjectGravity, this.settings.respectIndividualGravity)
        && clumpShapesMatch(b, shape, this.clumping, this.settings.universalObjectGravity, this.settings.respectIndividualGravity)),
    ).length;
    if (available < minimum || maximum < minimum) return 0;
    let planned = this.clumpTargets[this.nextClumpTarget];
    if (!planned) {
      // Don't spend the remaining bodies on many tiny groups while the
      // current target groups are still recruiting. Once those groups have
      // either completed or timed out, re-plan only the actual loose leftovers.
      if (Array.from(this.clumpGroups.values()).some(group => group.state === "forming")) return 0;
      this.clumpTargets = planClumpSizes(
        available,
        this.clumping.groupSizePercent,
        minimum,
        maximum,
        this.clumping.useEqualGroupPercentage,
      ).groups;
      this.nextClumpTarget = 0;
      planned = this.clumpTargets[this.nextClumpTarget];
    }
    if (!planned) return 0;
    this.nextClumpTarget++;
    const target = planned;
    return Math.max(minimum, Math.min(maximum, available, target));
  }

  private removeClumpConstraints(group: ClumpGroup) {
    if (group.constraints.length) Composite.remove(this.engine.world, group.constraints);
    group.constraints = [];
  }

  private syncClumpCollisionGroups(group: ClumpGroup) {
    const formingContactGroup = this.clumping.formationMode === "touching" && group.state === "forming";
    const sharedGroup = -(0x10000000 + group.id);
    for (const id of group.members) {
      const shape = this.findShape(id);
      if (!shape) continue;
      for (const { body } of shape.copies) body.collisionFilter.group = formingContactGroup ? sharedGroup : -shape.id;
    }
  }

  private releaseClumpGroup(groupId: number, rebuildSideEffects = true) {
    const group = this.clumpGroups.get(groupId);
    if (!group) return;
    this.syncClumpCollisionGroups({ ...group, state: "locked" });
    this.removeRigidClump(group, rebuildSideEffects);
    this.removeClumpConstraints(group);
    for (const id of group.members) this.clumpByBody.delete(id);
    this.clumpGroups.delete(groupId);
  }

  private releaseAllClumps() {
    this.release();
    this.clumpGroups.forEach(group => {
      this.syncClumpCollisionGroups({ ...group, state: "locked" });
      this.removeRigidClump(group, false);
      this.removeClumpConstraints(group);
    });
    this.clumpGroups.clear();
    this.clumpByBody.clear();
    this.clumpContactFrames.clear();
    this.clumpRequiredBodies.clear();
    this.clumpTargets = [];
    this.nextClumpTarget = 0;
    this.rebuildConnectorConstraints();
    Matter.Pairs.clear(this.engine.pairs);
  }

  private findShape(id: number) {
    return this.shapes.find(shape => shape.id === id);
  }

  private rigidClumpFor(id: number) {
    const groupId = this.clumpByBody.get(id);
    return groupId === undefined ? undefined : this.clumpGroups.get(groupId)?.rigid;
  }

  clumpAppearance(id: number, now = Date.now()) {
    const groupId = this.clumpByBody.get(id);
    const group = groupId === undefined ? undefined : this.clumpGroups.get(groupId);
    return group ? {
      amount: group.colorShift,
      flashing: now >= group.formedAt && now - group.formedAt < CLUMP_FLASH_MS,
      mode: this.clumping.colorMode,
      sizeShade: (() => {
        const min = this.clumping.useEqualGroupPercentage ? 2 : this.clumping.minimumSize;
        const max = this.clumping.useEqualGroupPercentage
          ? this.shapes.length
          : this.clumping.maximumUsesBudget ? this.shapes.length : this.clumping.maximumSize;
        return max <= min ? 1 : Math.max(0, Math.min(1, (group.members.length - min) / (max - min)));
      })(),
    } : null;
  }

  private removeRigidClump(group: ClumpGroup, rebuildSideEffects = true) {
    const rigid = group.rigid;
    if (!rigid) return;
    rigid.syncMembers();
    for (const image of rigid.images) {
      Composite.remove(this.engine.world, image.body);
      this.owners.delete(image.body.id);
      for (const part of image.body.parts.slice(1)) this.owners.delete(part.id);
    }
    group.rigid = undefined;
    for (const { shape } of rigid.members) {
      this.syncCopies(shape);
      if (!this.shapes.includes(shape)) continue;
      for (const copy of shape.copies) Composite.add(this.engine.world, copy.body);
    }
    if (rebuildSideEffects) {
      // Zero-length links and cached contact impulses must not survive dissolution.
      Matter.Pairs.clear(this.engine.pairs);
      this.rebuildConnectorConstraints();
    }
  }

  private createRigidClump(group: ClumpGroup) {
    if (group.rigid || group.rigidBuildError) return;
    const members = group.members.flatMap(id => {
      const shape = this.findShape(id);
      if (!shape) return [];
      const offset = this.offsetFor(group, id);
      return [{
        shape, x: shape.master.position.x + offset.x * this.width,
        y: shape.master.position.y + offset.y * this.height,
      }];
    });
    if (members.length !== group.members.length) return;
    if (this.drag && group.members.includes(this.drag.shape.id)) this.release();
    let rigid: RigidClump;
    try {
      rigid = new RigidClump(
        members, this.width, this.height, this.boundary === "toroidal",
        PERIODIC_IMAGE_CATEGORY, group.rigidSeeds,
      );
    } catch (error) {
      const detail = error instanceof Error ? error.message : "unknown outline error";
      group.rigidBuildError = `A ${group.members.length}-object clump could not be merged into one collider (${detail}). Its members are still present; try simpler shapes or a smaller maximum clump size.`;
      console.warn("Rigid clump construction was skipped safely:", detail);
      return;
    }
    group.rigid = rigid;
    group.rigidSeeds = undefined;
    for (const { shape } of members) {
      for (const copy of shape.copies) {
        Composite.remove(this.engine.world, copy.body);
        const internals = copy.body as Matter.Body & {
          positionImpulse: Matter.Vector;
          constraintImpulse: Matter.Vector & { angle: number };
        };
        internals.positionImpulse.x = internals.positionImpulse.y = 0;
        internals.constraintImpulse.x = internals.constraintImpulse.y = internals.constraintImpulse.angle = 0;
      }
    }
    Composite.add(this.engine.world, rigid.images.map(image => image.body));
    this.registerRigidClumpOwners(rigid);
    Matter.Pairs.clear(this.engine.pairs);
    this.rebuildConnectorConstraints();
  }

  private registerRigidClumpOwners(rigid: RigidClump) {
    for (const image of rigid.images) this.registerRigidImageOwners(rigid, image);
  }

  private registerRigidImageOwners(rigid: RigidClump, image: RigidClump["images"][number]) {
    const root = rigid.members[0].shape;
    this.owners.set(image.body.id, {
      shape: root, copy: { body: image.body, tileX: image.tileX, tileY: image.tileY },
    });
    for (const part of image.body.parts.slice(1)) {
      this.owners.set(part.id, {
        shape: root, copy: { body: part, tileX: image.tileX, tileY: image.tileY },
      });
    }
  }

  private syncRigidClumpImages(rigid: RigidClump) {
    const changes = rigid.syncImages(this.drag?.rigidImages === rigid.images);
    for (const image of changes.removed) {
      Composite.remove(this.engine.world, image.body);
      this.owners.delete(image.body.id);
      for (const part of image.body.parts.slice(1)) this.owners.delete(part.id);
    }
    if (changes.added.length) {
      Composite.add(this.engine.world, changes.added.map(image => image.body));
      for (const image of changes.added) this.registerRigidImageOwners(rigid, image);
      Matter.Pairs.clear(this.engine.pairs);
    }
  }

  private syncRigidClumps() {
    this.clumpGroups.forEach(group => {
      const rigid = group.rigid;
      if (!rigid) return;
      const body = rigid.master;
      const velocity = Body.getVelocity(body), speed = Vector.magnitude(velocity);
      if (speed > 12) Body.setVelocity(body, Vector.mult(velocity, 12 / speed));
      if ((this.settings.rotationConstraints ?? []).length) {
        Body.setAngle(body, snapRotationAngle(body.angle, this.settings.rotationConstraints ?? []));
        Body.setAngularVelocity(body, 0);
      } else if (Math.abs(Body.getAngularVelocity(body)) > 0.25) {
        Body.setAngularVelocity(body, Math.sign(Body.getAngularVelocity(body)) * 0.25);
      }
      const previous = { ...body.position };
      rigid.wrap();
      if (this.drag?.rigidImages === rigid.images) {
        this.drag.target.x += body.position.x - previous.x;
        this.drag.target.y += body.position.y - previous.y;
      }
      this.syncRigidClumpImages(rigid);
      rigid.syncMembers();
      for (const member of rigid.members) {
        const offset = Vector.rotate(member.local, body.angle);
        group.offsets.set(member.shape.id, {
          x: this.boundary === "toroidal"
            ? Math.round((body.position.x + offset.x - member.shape.master.position.x) / this.width) : 0,
          y: this.boundary === "toroidal"
            ? Math.round((body.position.y + offset.y - member.shape.master.position.y) / this.height) : 0,
        });
        this.syncCopies(member.shape);
      }
    });
  }

  private offsetFor(group: ClumpGroup, id: number): ClumpMemberOffset {
    return group.offsets.get(id) ?? { x: 0, y: 0 };
  }

  private constraintForPair(
    aId: number,
    bId: number,
    offsetA: ClumpMemberOffset,
    offsetB: ClumpMemberOffset,
    rigid: boolean,
  ) {
    const shapeA = this.findShape(aId), shapeB = this.findShape(bId);
    if (!shapeA || !shapeB) return [];
    const copyA = this.copyAt(shapeA, offsetA.x, offsetA.y);
    const copyB = this.copyAt(shapeB, offsetB.x, offsetB.y);
    if (!copyA || !copyB) return [];
    this.clumpRequiredBodies.add(copyA.body.id);
    this.clumpRequiredBodies.add(copyB.body.id);
    if (!rigid) {
      const length = Math.max(1, Matter.Vector.magnitude(Matter.Vector.sub(copyB.body.position, copyA.body.position)));
      return [Matter.Constraint.create({
        bodyA: copyA.body,
        bodyB: copyB.body,
        length,
        stiffness: 0.16,
        damping: 0.16,
      })];
    }

    const d = Math.max(8, Math.min(30, Math.min(shapeA.size, shapeB.size) * 0.16));
    const localAnchors = [{ x: 0, y: 0 }, { x: d, y: 0 }, { x: 0, y: d }];
    return localAnchors.map(pointA => {
      const rotatedA = Matter.Vector.rotate(pointA, copyA.body.angle);
      const worldPoint = Matter.Vector.add(copyA.body.position, rotatedA);
      const pointB = Matter.Vector.rotate(
        Matter.Vector.sub(worldPoint, copyB.body.position),
        -copyB.body.angle,
      );
      return Matter.Constraint.create({
        bodyA: copyA.body,
        bodyB: copyB.body,
        pointA,
        pointB,
        length: 0,
        stiffness: 0.94,
        damping: 0.22,
      });
    });
  }

  private appendPairConstraints(
    target: Matter.Constraint[],
    aId: number,
    bId: number,
    offsetA: ClumpMemberOffset,
    offsetB: ClumpMemberOffset,
    rigid: boolean,
  ) {
    target.push(...this.constraintForPair(aId, bId, offsetA, offsetB, rigid));
    const dx = offsetB.x - offsetA.x, dy = offsetB.y - offsetA.y;
    if (dx || dy) {
      // The opposite periodic image keeps the seam-spanning constraint
      // equivalent when either endpoint crosses the toroidal boundary.
      target.push(...this.constraintForPair(
        aId, bId,
        { x: offsetA.x - dx, y: offsetA.y - dy },
        { x: offsetB.x - dx, y: offsetB.y - dy },
        rigid,
      ));
    }
  }

  private rebuildClumpConstraints() {
    this.clumpRequiredBodies.clear();
    this.clumpGroups.forEach(group => this.removeClumpConstraints(group));
    const created: Matter.Constraint[] = [];
    Array.from(this.clumpGroups.values()).forEach(group => {
      if (!this.findShape(group.rootId) || group.members.some(id => !this.findShape(id))) return;
      this.syncClumpCollisionGroups(group);
      const groupConstraints: Matter.Constraint[] = [];
      const rootOffset = this.offsetFor(group, group.rootId);
      if (this.clumping.formationMode === "touching") {
        // Growing and completed contact groups both use one fused collider.
        // Keeping individual solver bodies linked during growth caused internal
        // contacts to fight the constraints and visibly jitter/compress.
        if (!this.deferRigidClumpRebuild) this.createRigidClump(group);
      } else if (group.state === "locked") {
        for (const id of group.members) {
          if (id === group.rootId) continue;
          this.appendPairConstraints(groupConstraints, group.rootId, id, rootOffset, this.offsetFor(group, id), true);
        }
      } else if (this.clumping.formationMode === "pull") {
        for (const link of group.links) {
          this.appendPairConstraints(
            groupConstraints,
            link.aId,
            link.bId,
            this.offsetFor(group, link.aId),
            this.offsetFor(group, link.bId),
            false,
          );
        }
      }
      group.constraints = groupConstraints;
      created.push(...groupConstraints);
    });
    if (created.length) Composite.add(this.engine.world, created);
  }

  private makeClumpBatch(
    members: Array<{ id: number; offset: ClumpMemberOffset }>,
    links: Array<{ aId: number; bId: number }>,
    targetSize: number,
  ) {
    if (members.length < 2) return false;
    const rootId = members[0].id;
    const group: ClumpGroup = {
      id: this.nextClumpId++,
      rootId,
      members: members.map(member => member.id),
      targetSize,
      state: members.length >= targetSize ? "locked" : "forming",
      offsets: new Map(members.map(member => [member.id, member.offset])),
      links,
      constraints: [],
      colorShift: 0.1 + Math.random() * 0.9,
      formedAt: Date.now(),
      lastGrowthStep: this.physicsStepIndex,
    };
    this.clumpGroups.set(group.id, group);
    for (const member of members) this.clumpByBody.set(member.id, group.id);
    if (group.state === "locked") group.targetSize = group.members.length;
    this.rebuildClumpConstraints();
    return true;
  }

  private tryGrowLargestTouchingBatch(contacts: Map<string, ClumpContactProgress>) {
    type Edge = { neighbor: number; contact: ClumpContact };
    const adjacency = new Map<number, Edge[]>();
    for (const progress of contacts.values()) {
      if (progress.missed > 1 || progress.frames < 5) continue;
      const { aId, bId } = progress.contact;
      const a = this.findShape(aId), b = this.findShape(bId);
      if (!a || !b || !clumpShapesMatch(
        a, b, this.clumping, this.settings.universalObjectGravity, this.settings.respectIndividualGravity,
      )) continue;
      const edgesA = adjacency.get(aId) ?? [];
      const edgesB = adjacency.get(bId) ?? [];
      edgesA.push({ neighbor: bId, contact: progress.contact });
      edgesB.push({ neighbor: aId, contact: progress.contact });
      adjacency.set(aId, edgesA);
      adjacency.set(bId, edgesB);
    }

    const forming = Array.from(this.clumpGroups.values())
      .filter(group => group.state === "forming" && group.members.length < group.targetSize)
      .sort((a, b) => b.targetSize - a.targetSize || b.members.length - a.members.length);
    for (const group of forming) {
      let best: {
        additions: Array<{ id: number; offset: ClumpMemberOffset }>;
        links: Array<{ aId: number; bId: number }>;
      } | null = null;
      const limit = group.targetSize - group.members.length;
      for (const knownId of group.members) {
        for (const firstEdge of adjacency.get(knownId) ?? []) {
          if (this.clumpByBody.has(firstEdge.neighbor)) continue;
          const firstCandidate = this.findShape(firstEdge.neighbor);
          if (!firstCandidate || !this.clumpCompatibleWithShape(group, firstCandidate)) continue;
          const knownOffset = this.offsetFor(group, knownId);
          const firstForward = firstEdge.contact.aId === knownId;
          const firstOffset = {
            x: knownOffset.x + (firstForward ? firstEdge.contact.tileDx : -firstEdge.contact.tileDx),
            y: knownOffset.y + (firstForward ? firstEdge.contact.tileDy : -firstEdge.contact.tileDy),
          };
          const additions: Array<{ id: number; offset: ClumpMemberOffset }> = [
            { id: firstEdge.neighbor, offset: firstOffset },
          ];
          const links: Array<{ aId: number; bId: number }> = [{ aId: knownId, bId: firstEdge.neighbor }];
          const selected = new Set([firstEdge.neighbor]);
          const queue = [firstEdge.neighbor];
          for (let index = 0; index < queue.length && additions.length < limit; index++) {
            const id = queue[index];
            const currentOffset = additions.find(item => item.id === id)!.offset;
            for (const edge of adjacency.get(id) ?? []) {
              if (additions.length >= limit) break;
              if (this.clumpByBody.has(edge.neighbor) || selected.has(edge.neighbor)) continue;
              const candidate = this.findShape(edge.neighbor);
              if (!candidate || !this.clumpCompatibleWithShape(group, candidate)) continue;
              const matchesAdded = additions.every(item => {
                const existing = this.findShape(item.id);
                return !!existing && clumpShapesMatch(
                  existing, candidate, this.clumping,
                  this.settings.universalObjectGravity, this.settings.respectIndividualGravity,
                );
              });
              if (!matchesAdded) continue;
              selected.add(edge.neighbor);
              queue.push(edge.neighbor);
              const forward = edge.contact.aId === id;
              const offset = {
                x: currentOffset.x + (forward ? edge.contact.tileDx : -edge.contact.tileDx),
                y: currentOffset.y + (forward ? edge.contact.tileDy : -edge.contact.tileDy),
              };
              additions.push({ id: edge.neighbor, offset });
              links.push({ aId: id, bId: edge.neighbor });
            }
          }
          if (!best || additions.length > best.additions.length) best = { additions, links };
        }
      }
      if (!best?.additions.length) continue;
      const previousSeed = group.rigid?.outlineSeed(group.members);
      this.removeRigidClump(group);
      for (const addition of best.additions) {
        group.members.push(addition.id);
        group.offsets.set(addition.id, addition.offset);
        this.clumpByBody.set(addition.id, group.id);
      }
      group.links.push(...best.links);
      group.rigidBuildError = undefined;
      group.rigidSeeds = previousSeed ? [previousSeed] : undefined;
      group.lastGrowthStep = this.physicsStepIndex;
      if (group.members.length >= group.targetSize) {
        group.state = "locked";
        group.targetSize = group.members.length;
      }
      this.rebuildClumpConstraints();
      return true;
    }
    return false;
  }

  private tryFormLargestTouchingBatch(contacts: Map<string, ClumpContactProgress>) {
    type Edge = { neighbor: number; contact: ClumpContact };
    const adjacency = new Map<number, Edge[]>();
    for (const progress of contacts.values()) {
      if (progress.missed > 1 || progress.frames < 5) continue;
      const { aId, bId } = progress.contact;
      if (this.clumpByBody.has(aId) || this.clumpByBody.has(bId)) continue;
      const a = this.findShape(aId), b = this.findShape(bId);
      if (!a || !b || !clumpShapesMatch(
        a, b, this.clumping, this.settings.universalObjectGravity, this.settings.respectIndividualGravity,
      )) continue;
      const edgesA = adjacency.get(aId) ?? [];
      const edgesB = adjacency.get(bId) ?? [];
      edgesA.push({ neighbor: bId, contact: progress.contact });
      edgesB.push({ neighbor: aId, contact: progress.contact });
      adjacency.set(aId, edgesA);
      adjacency.set(bId, edgesB);
    }
    if (!adjacency.size) return false;

    const components: number[][] = [];
    const visited = new Set<number>();
    for (const seed of adjacency.keys()) {
      if (visited.has(seed)) continue;
      const component: number[] = [], queue = [seed];
      visited.add(seed);
      for (let index = 0; index < queue.length; index++) {
        const id = queue[index];
        component.push(id);
        for (const edge of adjacency.get(id) ?? []) {
          if (visited.has(edge.neighbor)) continue;
          visited.add(edge.neighbor);
          queue.push(edge.neighbor);
        }
      }
      if (component.length > 1) components.push(component);
    }
    components.sort((a, b) => b.length - a.length);
    for (const component of components) {
      const rootId = component[0];
      const root = this.findShape(rootId);
      const firstEdge = (adjacency.get(rootId) ?? []).find(edge => component.includes(edge.neighbor));
      const second = firstEdge && this.findShape(firstEdge.neighbor);
      if (!root || !firstEdge || !second) continue;
      const target = this.targetSizeForNewClump(root, second);
      if (target < 2) return false;
      const allowedSize = Math.min(target, component.length);
      const selected: Array<{ id: number; offset: ClumpMemberOffset }> = [
        { id: rootId, offset: { x: 0, y: 0 } },
      ];
      const offsets = new Map<number, ClumpMemberOffset>([[rootId, { x: 0, y: 0 }]]);
      const links: Array<{ aId: number; bId: number }> = [];
      const queued = new Set([rootId]);
      const queue = [rootId];
      for (let index = 0; index < queue.length && selected.length < allowedSize; index++) {
        const id = queue[index], currentOffset = offsets.get(id)!;
        for (const edge of adjacency.get(id) ?? []) {
          if (selected.length >= allowedSize) break;
          const neighborId = edge.neighbor;
          if (!component.includes(neighborId) || queued.has(neighborId)) continue;
          const shape = this.findShape(neighborId);
          if (!shape || !selected.every(member => {
            const existing = this.findShape(member.id);
            return !!existing && clumpShapesMatch(
              existing, shape, this.clumping,
              this.settings.universalObjectGravity, this.settings.respectIndividualGravity,
            );
          })) continue;
          queued.add(neighborId);
          queue.push(neighborId);
          const forward = edge.contact.aId === id;
          const offset = {
            x: currentOffset.x + (forward ? edge.contact.tileDx : -edge.contact.tileDx),
            y: currentOffset.y + (forward ? edge.contact.tileDy : -edge.contact.tileDy),
          };
          offsets.set(neighborId, offset);
          selected.push({ id: neighborId, offset });
          links.push({ aId: id, bId: neighborId });
        }
      }
      if (selected.length > 1) return this.makeClumpBatch(selected, links, target);
    }
    return false;
  }

  private makeClump(contact: ClumpContact) {
    const a = this.findShape(contact.aId), b = this.findShape(contact.bId);
    if (!a || !b) return false;
    const targetSize = this.targetSizeForNewClump(a, b);
    if (!targetSize || targetSize < 2) return false;
    const group: ClumpGroup = {
      id: this.nextClumpId++,
      rootId: a.id,
      members: [a.id, b.id],
      targetSize,
      state: "forming",
      offsets: new Map([
        [a.id, { x: 0, y: 0 }],
        [b.id, { x: contact.tileDx, y: contact.tileDy }],
      ]),
      links: [{ aId: a.id, bId: b.id }],
      constraints: [],
      colorShift: 0.1 + Math.random() * 0.9,
      formedAt: Date.now(),
      lastGrowthStep: this.physicsStepIndex,
    };
    this.clumpGroups.set(group.id, group);
    this.clumpByBody.set(a.id, group.id);
    this.clumpByBody.set(b.id, group.id);
    if (group.members.length >= group.targetSize) group.state = "locked";
    this.rebuildClumpConstraints();
    return true;
  }

  private clumpCompatibleWithShape(group: ClumpGroup, shape: PhysicalShape) {
    return group.members.every(id => {
      const member = this.findShape(id);
      return !!member && clumpShapesMatch(
        member, shape, this.clumping, this.settings.universalObjectGravity, this.settings.respectIndividualGravity,
      );
    });
  }

  private tryJoinClump(contact: ClumpContact) {
    const a = this.findShape(contact.aId), b = this.findShape(contact.bId);
    if (!a || !b || !clumpShapesMatch(
      a, b, this.clumping, this.settings.universalObjectGravity, this.settings.respectIndividualGravity,
    )) return false;
    const groupIdA = this.clumpByBody.get(a.id), groupIdB = this.clumpByBody.get(b.id);
    const groupA = groupIdA === undefined ? undefined : this.clumpGroups.get(groupIdA);
    const groupB = groupIdB === undefined ? undefined : this.clumpGroups.get(groupIdB);
    if (groupA && groupB) {
      if (groupA.id === groupB.id || groupA.state === "locked" || groupB.state === "locked") return false;
      const total = groupA.members.length + groupB.members.length;
      if (total > this.clumpSizeLimits().maximum) return false;
      if (!groupA.members.every(id => {
        const member = this.findShape(id);
        return !!member && this.clumpCompatibleWithShape(groupB, member);
      }) || !groupB.members.every(id => {
        const member = this.findShape(id);
        return !!member && this.clumpCompatibleWithShape(groupA, member);
      })) return false;
      const target = groupA;
      const source = groupB;
      const offsetA = this.offsetFor(groupA, a.id);
      const offsetB = this.offsetFor(groupB, b.id);
      const shift = target === groupA
        ? { x: offsetA.x + contact.tileDx - offsetB.x, y: offsetA.y + contact.tileDy - offsetB.y }
        : { x: offsetB.x - offsetA.x - contact.tileDx, y: offsetB.y - offsetA.y - contact.tileDy };
      const targetSeed = target.rigid?.outlineSeed(target.members);
      const sourceSeed = source.rigid?.outlineSeed(source.members);
      this.removeRigidClump(target);
      this.removeRigidClump(source);
      target.rigidSeeds = [
        ...(targetSeed ? [targetSeed] : []),
        ...(sourceSeed ? [{
          memberIds: sourceSeed.memberIds,
          polygons: sourceSeed.polygons.map(polygon => polygon.map(ring =>
            ring.map(([x, y]) => [x + shift.x * this.width, y + shift.y * this.height] as [number, number]),
          )),
        }] : []),
      ];
      for (const id of source.members) {
        const old = this.offsetFor(source, id);
        target.offsets.set(id, { x: old.x + shift.x, y: old.y + shift.y });
        target.members.push(id);
      }
      target.rigidBuildError = undefined;
      target.links.push(...source.links, { aId: a.id, bId: b.id });
      this.releaseClumpGroup(source.id);
      for (const id of target.members) this.clumpByBody.set(id, target.id);
      target.targetSize = Math.min(
        this.clumpSizeLimits().maximum,
        Math.max(groupA.targetSize, groupB.targetSize, target.members.length),
      );
      target.state = target.members.length >= target.targetSize ? "locked" : "forming";
      if (target.state === "locked") target.targetSize = target.members.length;
      target.lastGrowthStep = this.physicsStepIndex;
      this.rebuildClumpConstraints();
      return true;
    }
    const group = groupA ?? groupB;
    if (!group) {
      return this.makeClump(contact);
    }
    if (group.state === "locked" || group.members.length >= this.clumpSizeLimits().maximum
      || !this.clumpCompatibleWithShape(group, groupA ? b : a)) return false;
    const memberId = groupA ? b.id : a.id;
    if (this.clumpByBody.has(memberId)) return false;
    const knownId = groupA ? a.id : b.id;
    const knownOffset = this.offsetFor(group, knownId);
    const newOffset = groupA
      ? { x: knownOffset.x + contact.tileDx, y: knownOffset.y + contact.tileDy }
      : { x: knownOffset.x - contact.tileDx, y: knownOffset.y - contact.tileDy };
    const previousSeed = group.rigid?.outlineSeed(group.members);
    this.removeRigidClump(group);
    group.members.push(memberId);
    group.rigidBuildError = undefined;
    group.offsets.set(memberId, newOffset);
    group.rigidSeeds = previousSeed ? [previousSeed] : undefined;
    group.links.push({ aId: a.id, bId: b.id });
    this.clumpByBody.set(memberId, group.id);
    group.lastGrowthStep = this.physicsStepIndex;
    if (group.members.length >= group.targetSize) group.state = "locked";
    if (group.state === "locked") group.targetSize = group.members.length;
    this.rebuildClumpConstraints();
    return true;
  }

  private updateClumpContacts() {
    if (this.clumping.mode !== "on") {
      this.clumpContactFrames.clear();
      return;
    }
    const current = new Map<string, ClumpContactProgress>();
    for (const pair of this.engine.pairs.list) {
      if (!pair.isActive || !pair.collision) continue;
      const ownerA = this.owners.get(pair.collision.bodyA.id) ?? this.owners.get(pair.collision.parentA.id);
      const ownerB = this.owners.get(pair.collision.bodyB.id) ?? this.owners.get(pair.collision.parentB.id);
      if (!ownerA || !ownerB || ownerA.shape.id === ownerB.shape.id) continue;
      // Accept only a tiny solver-tolerance penetration around a true touch,
      // never an already interpenetrating pile. This stays independent of
      // Fuzzy Packing and does not move or resize either member.
      if (this.clumping.formationMode === "touching"
        && pair.collision.depth > Math.max(0.2, Math.min(ownerA.shape.size, ownerB.shape.size) * 0.02)) continue;
      const centralA = ownerA.copy.tileX === 0 && ownerA.copy.tileY === 0;
      const centralB = ownerB.copy.tileX === 0 && ownerB.copy.tileY === 0;
      if (!centralA && !centralB) continue;
      let contact: ClumpContact = {
        aId: ownerA.shape.id,
        bId: ownerB.shape.id,
        tileDx: ownerB.copy.tileX - ownerA.copy.tileX,
        tileDy: ownerB.copy.tileY - ownerA.copy.tileY,
      };
      if (contact.aId > contact.bId) {
        contact = {
          aId: contact.bId, bId: contact.aId,
          tileDx: -contact.tileDx, tileDy: -contact.tileDy,
        };
      }
      const key = `${contact.aId}:${contact.bId}`;
      const previous = this.clumpContactFrames.get(key);
      const frames = (previous?.frames ?? 0) + 1;
      const existing = current.get(key);
      if (!existing || frames > existing.frames) current.set(key, { contact, frames, missed: 0 });
    }
    // Matter's periodic images can alternate between equivalent edge pairs
    // across adjacent frames. Keep a short grace window so a steady touch
    // accumulates instead of resetting to zero on every missed image pair.
    this.clumpContactFrames.forEach((progress, key) => {
      if (current.has(key) || progress.missed >= 3) return;
      current.set(key, { ...progress, missed: progress.missed + 1 });
    });
    this.clumpContactFrames = current;
    // If a large connected patch is already touching, gather a maximum-size
    // connected batch at once rather than spending many rebuilds growing
    // unrelated pairs. Leftover members are reconsidered on the next tick.
    if (this.tryGrowLargestTouchingBatch(current)
      || this.tryFormLargestTouchingBatch(current)) return;
    // Creating a compound removes its member bodies, invalidating the rest of
    // this step's cached Matter contact list. Merge at most once per step;
    // the remaining real contacts are reconsidered on the next physics tick.
    const keys = Array.from(current.keys());
    let joined = false;
    for (let index = 0; index < keys.length; index++) {
      const value = current.get(keys[index]);
      if (value && value.missed <= 1 && value.frames >= 5 && this.tryJoinClump(value.contact)) {
        joined = true;
        break;
      }
    }
    if (!joined) {
      const minimum = this.clumpSizeLimits().minimum;
      const stalled = Array.from(this.clumpGroups.values()).find(group =>
        group.state === "forming"
        && group.members.length >= minimum
        && this.physicsStepIndex - group.lastGrowthStep >= 600,
      );
      if (stalled) {
        // If no eligible contact can grow it for 5 seconds, accept the
        // actual touching arrangement as its final size and stop constraining
        // separate member bodies indefinitely.
        stalled.state = "locked";
        stalled.targetSize = stalled.members.length;
        this.rebuildClumpConstraints();
      }
    }
  }

  private applyClumpCohesion() {
    if (this.clumping.mode !== "on" || this.clumping.cohesion <= 0 || this.shapes.length < 2) return;
    const { minimum, maximum } = this.clumpSizeLimits();
    if (maximum < minimum || (this.clumping.useEqualGroupPercentage && this.clumping.groupSizePercent <= 0)) return;
    // Apply smooth cohesion on every fixed physics tick. Pulsing a stronger
    // force only every fourth tick made groups vibrate and took too long to
    // gather into the planned medium/large sizes.
    type Entity = {
      members: PhysicalShape[];
      group?: ClumpGroup;
      x: number;
      y: number;
      size: number;
      mass: number;
    };
    const entities: Entity[] = [];
    const groupedIds = new Set<number>();
    for (const group of Array.from(this.clumpGroups.values())) {
      if (!group.members.length) continue;
      const members = group.members.map(id => this.findShape(id)).filter((shape): shape is PhysicalShape => !!shape);
      if (members.length !== group.members.length) continue;
      members.forEach(shape => groupedIds.add(shape.id));
      // Completed and full clumps stay one neutral rigid entity; only forming
      // groups and loose objects take part in recruiting further members.
      if (group.state === "locked" || group.members.length >= maximum) continue;
      const rigid = group.rigid;
      const mass = members.reduce((sum, shape) => sum + shape.master.mass, 0);
      entities.push({
        members, group, x: rigid?.master.position.x ?? members[0].master.position.x,
        y: rigid?.master.position.y ?? members[0].master.position.y,
        size: Math.max(...members.map(shape => shape.size)), mass,
      });
    }
    for (const shape of this.shapes) {
      if (groupedIds.has(shape.id)) continue;
      entities.push({
        members: [shape], x: shape.master.position.x, y: shape.master.position.y,
        size: shape.size, mass: shape.master.mass,
      });
    }
    if (entities.length < 2) return;

    // Spatial buckets avoid testing every possible pair in a dense 200-body
    // scene. Each object chooses its nearest eligible partner, limiting the
    // number of forces and keeping clumping responsive at high population.
    const cellSize = 144;
    const columns = Math.max(1, Math.ceil(this.width / cellSize));
    const rows = Math.max(1, Math.ceil(this.height / cellSize));
    const cellWidth = this.width / columns, cellHeight = this.height / rows;
    const cells = new Map<string, number[]>();
    const cellOf = entities.map((entity, index) => {
      const x = Math.max(0, Math.min(columns - 1, Math.floor(entity.x / cellWidth)));
      const y = Math.max(0, Math.min(rows - 1, Math.floor(entity.y / cellHeight)));
      const key = `${x},${y}`;
      const bucket = cells.get(key) ?? [];
      bucket.push(index);
      cells.set(key, bucket);
      return { x, y };
    });
    const maxEntitySize = Math.max(...entities.map(entity => entity.size));
    const best = new Map<number, {
      other: number; distance: number; score: number; dx: number; dy: number; capture: number;
    }>();
    for (let i = 0; i < entities.length; i++) {
      const a = entities[i], cell = cellOf[i];
      const reach = Math.max(32, (a.size + maxEntitySize) * .5 * this.clumping.captureRange);
      const rx = Math.min(columns, Math.ceil(reach / cellWidth) + 1);
      const ry = Math.min(rows, Math.ceil(reach / cellHeight) + 1);
      const visitedCells = new Set<string>();
      const candidateIds = new Set<number>();
      for (let oy = -ry; oy <= ry; oy++) for (let ox = -rx; ox <= rx; ox++) {
        let x = cell.x + ox, y = cell.y + oy;
        if (this.boundary === "toroidal") {
          x = (x % columns + columns) % columns;
          y = (y % rows + rows) % rows;
        } else if (x < 0 || x >= columns || y < 0 || y >= rows) continue;
        const key = `${x},${y}`;
        if (visitedCells.has(key)) continue;
        visitedCells.add(key);
        for (const id of cells.get(key) ?? []) if (id > i) candidateIds.add(id);
      }
      for (const j of Array.from(candidateIds)) {
        const b = entities[j];
        if (a.group && b.group && a.group.id === b.group.id) continue;
        if (a.group && b.group && a.group.members.length + b.group.members.length > maximum) continue;
        if ((a.group && !b.group && !this.clumpCompatibleWithShape(a.group, b.members[0]))
          || (b.group && !a.group && !this.clumpCompatibleWithShape(b.group, a.members[0]))) continue;
        const compatible = a.members.every(member => b.members.every(other =>
          clumpShapesMatch(
            member, other, this.clumping,
            this.settings.universalObjectGravity, this.settings.respectIndividualGravity,
          ),
        ));
        if (!compatible) continue;
        let dx = b.x - a.x, dy = b.y - a.y;
        if (this.boundary === "toroidal") {
          dx -= Math.round(dx / this.width) * this.width;
          dy -= Math.round(dy / this.height) * this.height;
        }
        const distance = Math.hypot(dx, dy);
        if (distance < 1e-6) continue;
        const capture = Math.max(32, (a.size + b.size) * .5 * this.clumping.captureRange);
        if (distance >= capture) continue;
        // Prefer recruiting into an existing larger group over making another
        // tiny pair when both candidates are within range. This keeps the
        // configured small sizes available for the final leftovers.
        const joinedSize = a.members.length + b.members.length;
        const score = distance - Math.min(48, Math.max(0, joinedSize - 2) * 3.5);
        if (!best.has(i) || score < best.get(i)!.score) {
          best.set(i, { other: j, distance, score, dx, dy, capture });
        }
        if (!best.has(j) || score < best.get(j)!.score) {
          best.set(j, { other: i, distance, score, dx: -dx, dy: -dy, capture });
        }
      }
    }

    const applied = new Set<string>();
    const applyEntityForce = (entity: Entity, force: Matter.Vector) => {
      if (entity.group?.rigid) {
        for (const image of entity.group.rigid.images) Body.applyForce(image.body, image.body.position, force);
        return;
      }
      for (const shape of entity.members) {
        const weight = shape.master.mass / entity.mass;
        const partForce = Vector.mult(force, weight);
        for (const copy of shape.copies) Body.applyForce(copy.body, copy.body.position, partForce);
      }
    };
    const forceScale = 0.00065 * this.clumping.cohesion / 100 * 3;
    best.forEach((choice, i) => {
      const low = Math.min(i, choice.other), high = Math.max(i, choice.other);
      const key = `${low}:${high}`;
      if (applied.has(key)) return;
      applied.add(key);
      const a = entities[i], b = entities[choice.other];
      const magnitude = Math.min(
        0.0011 * Math.min(a.mass, b.mass),
        forceScale * (1 - choice.distance / choice.capture) * Math.min(a.mass, b.mass),
      );
      const force = { x: choice.dx / choice.distance * magnitude, y: choice.dy / choice.distance * magnitude };
      applyEntityForce(a, force);
      applyEntityForce(b, { x: -force.x, y: -force.y });
    });
  }

  private handleClumpWrap(shapeId: number, dx: number, dy: number) {
    const groupId = this.clumpByBody.get(shapeId);
    const group = groupId === undefined ? undefined : this.clumpGroups.get(groupId);
    if (!group) return;
    const tileX = Math.round(dx / this.width), tileY = Math.round(dy / this.height);
    if (!tileX && !tileY) return;
    if (shapeId === group.rootId) {
      for (const id of group.members) {
        if (id === group.rootId) continue;
        const offset = this.offsetFor(group, id);
        group.offsets.set(id, { x: offset.x + tileX, y: offset.y + tileY });
      }
    } else {
      const offset = this.offsetFor(group, shapeId);
      group.offsets.set(shapeId, { x: offset.x - tileX, y: offset.y - tileY });
    }
  }

  private dissolveClumpsFor(shapes: Set<number>, rebuildSideEffects = true) {
    let dissolved = false;
    for (const group of Array.from(this.clumpGroups.values())) {
      if (!group.members.some(id => shapes.has(id))) continue;
      this.releaseClumpGroup(group.id, false);
      dissolved = true;
    }
    if (dissolved && rebuildSideEffects) {
      this.rebuildConnectorConstraints();
      Matter.Pairs.clear(this.engine.pairs);
      this.rebuildClumpConstraints();
    }
  }

  configure(
    settings: PhysicsSettings, sources: readonly FieldSource[], boundary: FieldBoundary, aspect: FieldAspect,
    fieldSensitivity = 0,
  ) {
    const previousRotationConstraints = [...(this.settings.rotationConstraints ?? [])];
    const colorSettingsSignature = JSON.stringify([
      settings.objectColorMode, settings.shapeColorMode, settings.shapeColors, settings.paletteColors,
    ]);
    const colorsChanged = colorSettingsSignature !== this.colorSettingsSignature;
    this.colorSettingsSignature = colorSettingsSignature;
    const spaceChanged = boundary !== this.boundary || aspect !== this.aspect;
    const budgetChanged = settings.objectLimit !== this.settings.objectLimit;
    const directionDelta = (settings.directionRandomization ?? 0) - (this.settings.directionRandomization ?? 0);
    const rotationChanged = JSON.stringify(settings.rotationConstraints ?? [])
      !== JSON.stringify(this.settings.rotationConstraints ?? []);
    const connectorGeometryChanged = settings.solidConnectors !== this.settings.solidConnectors
      || settings.connectorScale !== this.settings.connectorScale;
    const previousWidth = this.width;
    const sizeFactor = settings.sizeScale / this.settings.sizeScale;
    const weightScaleChanged = Math.abs(settings.weightScale - this.settings.weightScale) > 1e-10;
    const nextCollisionScale = fuzzyCollisionScale(settings);
    const shapeGeometryChanged = Math.abs(sizeFactor - 1) > 1e-10
      || this.allShapes.some(shape => Math.abs(shape.collisionScale - nextCollisionScale) > 1e-10);
    if (shapeGeometryChanged || weightScaleChanged || spaceChanged || rotationChanged || directionDelta) {
      this.release();
      if (shapeGeometryChanged && this.deferRigidClumpRebuild && !spaceChanged) {
        this.rigidClumpGeometryDirty = true;
      } else if (shapeGeometryChanged || weightScaleChanged || spaceChanged || directionDelta) {
        let removedRigid = false;
        this.clumpGroups.forEach(group => {
          if (shapeGeometryChanged) group.rigidBuildError = undefined;
          if (!group.rigid) return;
          this.removeRigidClump(group, false);
          removedRigid = true;
        });
        if (removedRigid) {
          this.rebuildConnectorConstraints();
          Matter.Pairs.clear(this.engine.pairs);
        }
      }
    }
    if (shapeGeometryChanged) {
      this.release();
      for (const shape of this.allShapes) {
        shape.size *= sizeFactor;
        shape.chamfer = shape.baseChamfer * settings.sizeScale * shape.variationScale * shape.sizeScaleOverride;
        const colliderFactor = sizeFactor * nextCollisionScale / shape.collisionScale;
        for (const { body } of shape.copies) {
          scaleBody(body, colliderFactor);
        }
        shape.collisionScale = nextCollisionScale;
        this.ensureCopies(shape);
        if (boundary === "walls" && !spaceChanged) this.confineToWalls(shape.master);
        this.syncCopies(shape);
      }
      Matter.Pairs.clear(this.engine.pairs);
      this.contacts = this.seamContacts = 0;
    }
    if (weightScaleChanged) {
      for (const shape of this.allShapes) {
        const density = shape.baseDensity * settings.weightScale * shape.weightScaleOverride;
        for (const { body } of shape.copies) Body.setDensity(body, density);
      }
      Matter.Pairs.clear(this.engine.pairs);
      this.contacts = this.seamContacts = 0;
    }
    this.settings = settings;
    this.fieldSensitivity = Math.max(0, Math.min(200, fieldSensitivity));
    if (colorsChanged) {
      for (const shape of this.allShapes) shape.assignedColor = this.assignColor(shape.kind);
    }
    for (const shape of this.allShapes) shape.color = this.displayColor(shape);
    this.sources = sources;
    this.pointer.bounce = settings.pointerBounce;
    if (!settings.pointerBumper || !settings.running) this.pointer.clear();
    if (spaceChanged) {
      this.release();
      this.boundary = boundary;
      this.aspect = aspect;
      for (const shape of this.allShapes) {
        Body.setPosition(shape.master, {
          x: shape.master.position.x / previousWidth * this.width,
          y: shape.master.position.y,
        });
      }
      this.rebuildWorld();
    }
    for (const shape of this.allShapes) for (const { body } of shape.copies) {
      for (const part of body.parts) {
        part.restitution = settings.bounce;
        part.friction = settings.friction;
        part.frictionAir = settings.airDrag;
      }
    }
    for (const wall of this.walls) { wall.restitution = settings.bounce; wall.friction = settings.friction; }
    if (budgetChanged) {
      if ((settings.packingMode ?? "old") === "fit-aware") {
        const kinds = Array.from(new Set(this.allShapes.map(shape => shape.kind)));
        this.setObjectCount(settings.objectLimit, kinds.length ? kinds : ["circle"]);
      } else {
        this.setActiveCount(settings.objectLimit);
      }
    }
    else if ((shapeGeometryChanged || connectorGeometryChanged) && !spaceChanged) this.rebuildConnectorConstraints();
    if (rotationChanged) this.applyRotationConstraints(previousRotationConstraints);
    if (directionDelta) this.setUniversalDirectionRandomization(settings.directionRandomization);
    this.clumpGroups.forEach(group => {
      if (this.clumping.formationMode === "touching" && group.state === "locked" && !group.rigid
        && !this.deferRigidClumpRebuild) this.createRigidClump(group);
      if (group.rigid) for (const { body } of group.rigid.images) {
        body.restitution = settings.bounce;
        body.friction = settings.friction;
        body.frictionAir = settings.airDrag;
      }
    });
  }

  private applyDirectionLevel(shape: PhysicalShape, level: number, random = Math.random) {
    const next = Math.max(0, Math.min(100, level));
    const delta = next - shape.directionLevel;
    if (Math.abs(delta) < 1e-9) return;
    let offset = this.directionOffsets.get(shape.id);
    if (offset === undefined) {
      offset = (random() * 2 - 1) * Math.PI;
      this.directionOffsets.set(shape.id, offset);
    }
    if (!Number.isFinite(shape.rotationBaseAngle)) shape.rotationBaseAngle = shape.master.angle - offset * shape.directionLevel / 100;
    const previousAngle = shape.master.angle;
    const constraints = this.settings.rotationConstraints ?? [];
    const targetAngle = constraints.length
      ? snapRotationAngle(shape.rotationBaseAngle + offset * next / 100, constraints)
      : previousAngle + offset * delta / 100;
    const turn = targetAngle - previousAngle;
    const velocity = Vector.rotate(Body.getVelocity(shape.master), turn);
    Body.setAngle(shape.master, targetAngle);
    Body.setVelocity(shape.master, velocity);
    shape.directionLevel = next;
    this.rotationCarry.delete(shape.id);
    this.syncCopies(shape);
  }

  private rotationUnits(): RotationUnit[] {
    const units: RotationUnit[] = [];
    const seenRigidGroups = new Set<number>();
    for (const shape of this.shapes) {
      const groupId = this.clumpByBody.get(shape.id);
      const group = groupId === undefined ? undefined : this.clumpGroups.get(groupId);
      if (group?.rigid) {
        if (seenRigidGroups.has(group.id)) continue;
        seenRigidGroups.add(group.id);
        units.push({
          body: group.rigid.master,
          members: group.members.map(id => this.findShape(id)).filter((member): member is PhysicalShape => !!member),
          rigid: group.rigid,
        });
      } else {
        units.push({ body: shape.master, members: [shape] });
      }
    }
    return units;
  }

  private setRotationUnitAngle(unit: RotationUnit, angle: number, constrained: boolean) {
    const angularVelocity = constrained ? 0 : Body.getAngularVelocity(unit.body);
    Body.setAngle(unit.body, angle);
    Body.setAngularVelocity(unit.body, angularVelocity);
    if (unit.rigid) {
      this.syncRigidClumpImages(unit.rigid);
      unit.rigid.syncMembers();
    } else {
      this.syncCopies(unit.members[0]);
    }
    for (const shape of unit.members) {
      const offset = this.directionOffsets.get(shape.id) ?? 0;
      shape.rotationBaseAngle = shape.master.angle - offset * shape.directionLevel / 100;
      this.rotationCarry.delete(shape.id);
    }
  }

  private applyRotationConstraints(previousConstraints: readonly RotationConstraint[] = []) {
    const constraints = this.settings.rotationConstraints ?? [];
    this.rotationCarry.clear();
    const units = this.rotationUnits();
    if (!units.length) return;
    const previousAllowed = allowedRotationAngles(previousConstraints);
    const nextAllowed = allowedRotationAngles(constraints);
    if (!nextAllowed.length) {
      if (!previousAllowed.length) return;
      const freeAngles = randomAngleDistribution(units.length, []);
      units.forEach((unit, index) => this.setRotationUnitAngle(unit, freeAngles[index], false));
    } else if (!previousAllowed.length) {
      units.forEach(unit => this.setRotationUnitAngle(
        unit, snapRotationAngle(unit.body.angle, constraints), true,
      ));
    } else {
      const removedAngles = previousAllowed.filter(previousAngle =>
        !nextAllowed.some(nextAngle => Math.abs(Math.atan2(
          Math.sin(previousAngle - nextAngle), Math.cos(previousAngle - nextAngle),
        )) < 1e-7),
      );
      const affected = units.filter(unit => removedAngles.some(angle => Math.abs(Math.atan2(
        Math.sin(unit.body.angle - angle), Math.cos(unit.body.angle - angle),
      )) < 1e-7));
      const reassigned = randomAngleDistribution(affected.length, nextAllowed);
      const reassignedAngles = new Map(affected.map((unit, index) => [unit, reassigned[index]]));
      for (const unit of units) {
        const reassignedAngle = reassignedAngles.get(unit);
        if (reassignedAngle !== undefined) {
          this.setRotationUnitAngle(unit, reassignedAngle, true);
        } else if (!nextAllowed.some(angle => Math.abs(Math.atan2(
          Math.sin(unit.body.angle - angle), Math.cos(unit.body.angle - angle),
        )) < 1e-7)) {
          this.setRotationUnitAngle(unit, snapRotationAngle(unit.body.angle, constraints), true);
        }
      }
    }
    this.rebuildConnectorConstraints();
    Matter.Pairs.clear(this.engine.pairs);
    this.contacts = this.seamContacts = 0;
  }

  /** Randomize visible object orientations without changing positions or linear velocities. */
  distributeRotationAngles(random = Math.random) {
    const units = this.rotationUnits();
    if (!units.length) return 0;
    const allowed = allowedRotationAngles(this.settings.rotationConstraints ?? []);
    const angles = randomAngleDistribution(units.length, allowed, random);
    units.forEach((unit, index) => this.setRotationUnitAngle(unit, angles[index], allowed.length > 0));
    this.rebuildConnectorConstraints();
    Matter.Pairs.clear(this.engine.pairs);
    this.contacts = this.seamContacts = 0;
    return units.length;
  }

  setUniversalDirectionRandomization(level: number, random = Math.random) {
    if (!Number.isFinite(level)) return;
    this.release();
    this.clumpGroups.forEach(group => this.removeRigidClump(group));
    for (const shape of this.allShapes) this.applyDirectionLevel(shape, level, random);
    this.rebuildConnectorConstraints();
    this.rebuildClumpConstraints();
    Matter.Pairs.clear(this.engine.pairs);
  }

  /** Stable random offsets let the slider vary smoothly instead of making a
   * fresh unrelated random choice on every pointer-move event. */
  randomizeDirections(amount: number, random = Math.random) {
    if (!Number.isFinite(amount) || amount === 0) return;
    this.release();
    this.clumpGroups.forEach(group => this.removeRigidClump(group));
    for (const shape of this.allShapes) {
      this.applyDirectionLevel(shape, shape.directionLevel + amount * 100, random);
    }
    this.rebuildConnectorConstraints();
    this.rebuildClumpConstraints();
    Matter.Pairs.clear(this.engine.pairs);
  }

  setSelectedDirectionRandomization(id: number, level: number, random = Math.random) {
    const shape = this.shapes.find(item => item.id === id);
    if (!shape || !Number.isFinite(level)) return false;
    this.release();
    const groupId = this.clumpByBody.get(id);
    if (groupId !== undefined) this.removeRigidClump(this.clumpGroups.get(groupId)!);
    this.applyDirectionLevel(shape, level, random);
    this.rebuildConnectorConstraints();
    this.rebuildClumpConstraints();
    Matter.Pairs.clear(this.engine.pairs);
    return true;
  }

  setSelectedSizeScale(id: number, absoluteScale: number) {
    const shape = this.shapes.find(item => item.id === id);
    if (!shape || !Number.isFinite(absoluteScale) || absoluteScale <= 0) return false;
    const nextOverride = absoluteScale / this.settings.sizeScale;
    const factor = nextOverride / shape.sizeScaleOverride;
    if (Math.abs(factor - 1) < 1e-10) return true;
    this.release();
    const groupId = this.clumpByBody.get(id);
    if (groupId !== undefined) {
      if (this.deferRigidClumpRebuild) this.rigidClumpGeometryDirty = true;
      else this.removeRigidClump(this.clumpGroups.get(groupId)!);
    }
    shape.sizeScaleOverride = nextOverride;
    shape.size *= factor;
    shape.chamfer = shape.baseChamfer * this.settings.sizeScale * shape.variationScale * nextOverride;
    for (const { body } of shape.copies) scaleBody(body, factor);
    this.ensureCopies(shape);
    if (this.boundary === "walls") this.confineToWalls(shape.master);
    this.syncCopies(shape);
    this.rebuildConnectorConstraints();
    this.rebuildClumpConstraints();
    Matter.Pairs.clear(this.engine.pairs);
    this.contacts = this.seamContacts = 0;
    return true;
  }

  /** Deep penetrations only; ordinary shallow solver contacts are allowed. */
  countPenetratingPairs(tolerance = 0.5) {
    const overlaps = new Set<string>();
    for (const pair of this.engine.pairs.list) {
      if (!pair.isActive || pair.collision.depth <= tolerance) continue;
      const a = this.owners.get(pair.collision.parentA.id);
      const b = this.owners.get(pair.collision.parentB.id);
      if (!a || !b || a.shape.id === b.shape.id) continue;
      if (a.copy.tileX || a.copy.tileY) {
        if (b.copy.tileX || b.copy.tileY) continue;
      }
      overlaps.add([a.shape.id, b.shape.id].sort((x, y) => x - y).join(":"));
    }
    return overlaps.size;
  }

  /**
   * Exact visible-fill / visible-stroke overlap test at a proposed size.
   * Unlike Matter contacts, this deliberately ignores the hidden Fuzzy
   * Packing footprint and tests the same vertices/Bezier path used to draw.
   */
  countVisibleOutlineOverlapsAt(sizeScale: number, selectedId: number | null = null, worldUnitsPerPixel = 1) {
    if (!Number.isFinite(sizeScale) || sizeScale <= 0) return Infinity;
    const visibleShapes: VisibleOutlineShape[] = this.shapes.map(shape => {
      const currentEffectiveScale = shape.size / (shape.baseSize * shape.variationScale);
      const relativeScale = selectedId === null
        ? sizeScale / this.settings.sizeScale
        : shape.id === selectedId ? sizeScale / currentEffectiveScale : 1;
      const center = shape.master.position;
      const strokeWidth = (shape.outlineWidthOverride ?? this.settings.bodyOutlineWidth) * worldUnitsPerPixel;

      if (shape.curveSettings) {
        const source = shape.curveSettings.sourceOutline
          ?? getBezierSourceOutline(shape.kind, shape.polygonSides, shape.baseChamfer / shape.baseSize);
        const geometry = getCurveGeometry(shape.kind, source, shape.curveSettings);
        const size = shape.size * relativeScale * Math.sqrt(Math.PI / 4);
        const cos = Math.cos(shape.master.angle), sin = Math.sin(shape.master.angle);
        const transform = (point: CurvePoint): OutlinePoint => ({
          x: center.x + (point.x * cos - point.y * sin) * size,
          y: center.y + (point.x * sin + point.y * cos) * size,
        });
        // Subpixel flattening keeps the test tied closely to the displayed
        // cubic outline without depending on the smaller Matter collider.
        const outline = sampleRenderedCurve(
          geometry.outline, shape.curveSettings.polygonized, transform,
          Math.max(0.15, Math.min(1, worldUnitsPerPixel * 0.35)),
        );
        const polygon = outline.map(point => [point.x, point.y]);
        decomp.makeCCW(polygon);
        const pieces = decomp.quickDecomp(polygon).map(piece =>
          piece.map(([x, y]) => ({ x, y })),
        );
        if (!pieces.length) throw new Error(`Could not test the visible outline for ${shape.kind}.`);
        const outlineEdges = outline.map((point, index) => ({
          a: point,
          b: outline[(index + 1) % outline.length],
        }));
        return { id: shape.id, fillParts: pieces, outlineEdges, strokeWidth };
      }

      const visibleScale = relativeScale / shape.collisionScale;
      const parts = shape.master.parts.length > 1 ? shape.master.parts.slice(1) : [shape.master];
      const transformVertex = (vertex: Matter.Vector): OutlinePoint => ({
        x: center.x + (vertex.x - center.x) * visibleScale,
        y: center.y + (vertex.y - center.y) * visibleScale,
      });
      const fillParts: OutlinePoint[][] = [];
      const outlineEdges: VisibleOutlineShape["outlineEdges"] = [];
      for (const part of parts) {
        if (part.vertices.length < 3) continue;
        const polygon = part.vertices.map(transformVertex);
        fillParts.push(polygon);
        part.vertices.forEach((vertex, index) => {
          if ((vertex as Matter.Vertex).isInternal) return;
          outlineEdges.push({
            a: transformVertex(vertex),
            b: transformVertex(part.vertices[(index + 1) % part.vertices.length]),
          });
        });
      }
      return { id: shape.id, fillParts, outlineEdges, strokeWidth };
    });
    return countVisibleOutlineOverlaps(visibleShapes, this.width, this.height, this.boundary === "toroidal");
  }

  setSelectedWeightScale(id: number, absoluteScale: number) {
    const shape = this.shapes.find(item => item.id === id);
    if (!shape || !Number.isFinite(absoluteScale) || absoluteScale <= 0) return false;
    const groupId = this.clumpByBody.get(id);
    if (groupId !== undefined) this.removeRigidClump(this.clumpGroups.get(groupId)!);
    shape.weightScaleOverride = absoluteScale / this.settings.weightScale;
    for (const { body } of shape.copies) {
      Body.setDensity(body, shape.baseDensity * this.settings.weightScale * shape.weightScaleOverride);
    }
    Matter.Pairs.clear(this.engine.pairs);
    this.contacts = this.seamContacts = 0;
    this.rebuildClumpConstraints();
    return true;
  }

  setSelectedObjectGravity(id: number, percent: number) {
    const shape = this.shapes.find(item => item.id === id);
    if (!shape || !Number.isFinite(percent)) return false;
    shape.objectGravityOverride = Math.max(-400, Math.min(400, percent));
    return true;
  }

  deselectBody() {
    this.release();
    this.selectedId = null;
    this.selectedConnectorId = null;
  }

  setSelectedOpacity(id: number, opacity: number) {
    const shape = this.shapes.find(item => item.id === id);
    if (!shape || !Number.isFinite(opacity)) return false;
    shape.opacityOverride = Math.max(0, Math.min(100, opacity));
    return true;
  }

  setSelectedObjectStyle(
    id: number,
    patch: Partial<Pick<PhysicsSettings,
      "bodyOutlineWidth" | "bodyOutlineColor" | "headingMarkerWidth" | "headingMarkerColor" | "showHeadingMarkers"
    >>,
  ) {
    const shape = this.shapes.find(item => item.id === id);
    if (!shape) return false;
    if (patch.bodyOutlineWidth !== undefined) shape.outlineWidthOverride = patch.bodyOutlineWidth;
    if (patch.bodyOutlineColor !== undefined) shape.outlineColorOverride = patch.bodyOutlineColor;
    if (patch.headingMarkerWidth !== undefined) shape.headingWidthOverride = patch.headingMarkerWidth;
    if (patch.headingMarkerColor !== undefined) shape.headingColorOverride = patch.headingMarkerColor;
    if (patch.showHeadingMarkers !== undefined) shape.showHeadingOverride = patch.showHeadingMarkers;
    return true;
  }

  /** Apply the preset's universal size, palette, outline, and heading values to every body. */
  applyUniversalVisualPreset() {
    this.release();
    const sizeOverrides = this.allShapes.some(shape => Math.abs(shape.sizeScaleOverride - 1) > 1e-10);
    if (sizeOverrides) {
      this.clumpGroups.forEach(group => this.removeRigidClump(group, false));
    }
    for (const shape of this.allShapes) {
      if (Math.abs(shape.sizeScaleOverride - 1) > 1e-10) {
        const factor = 1 / shape.sizeScaleOverride;
        shape.sizeScaleOverride = 1;
        shape.size *= factor;
        shape.chamfer = shape.baseChamfer * this.settings.sizeScale * shape.variationScale;
        for (const { body } of shape.copies) scaleBody(body, factor);
        this.ensureCopies(shape);
        if (this.boundary === "walls") this.confineToWalls(shape.master);
        this.syncCopies(shape);
      }
      shape.colorOverride = null;
      shape.selectedColorOverride = null;
      shape.outlineWidthOverride = null;
      shape.outlineColorOverride = null;
      shape.headingWidthOverride = null;
      shape.headingColorOverride = null;
      shape.showHeadingOverride = null;
      shape.opacityOverride = null;
      shape.assignedColor = this.assignColor(shape.kind);
      shape.color = this.displayColor(shape);
    }
    if (sizeOverrides) {
      this.rebuildConnectorConstraints();
      this.rebuildClumpConstraints();
      Matter.Pairs.clear(this.engine.pairs);
      this.contacts = this.seamContacts = 0;
    }
  }

  setSelectedShapeKind(id: number, kind: BodySelection) {
    const shape = this.shapes.find(item => item.id === id);
    if (!shape) return false;
    this.replaceShape(shape, kind, shape.variationScale);
    Matter.Pairs.clear(this.engine.pairs);
    this.contacts = this.seamContacts = 0;
    return true;
  }

  setSelectedCurveSettings(id: number, curveSettings: ShapeCurveSettings | null) {
    const shape = this.shapes.find(item => item.id === id);
    if (!shape) return false;
    this.release();
    const nextCurveSettings = curveSettings ? {
      ...curveSettings,
      sourceOutline: (curveSettings.sourceOutline
        ?? shape.curveSettings?.sourceOutline
        ?? getBezierSourceOutline(shape.kind, shape.polygonSides, shape.baseChamfer / shape.baseSize))
        .map(point => ({ ...point })),
    } : null;
    this.replaceShape(shape, shape.kind, shape.variationScale, nextCurveSettings);
    Matter.Pairs.clear(this.engine.pairs);
    this.contacts = this.seamContacts = 0;
    return true;
  }

  private hasCollisionAt(body: Matter.Body, ignoredShape?: PhysicalShape) {
    const obstacles = this.shapes
      .filter(shape => shape !== ignoredShape)
      .flatMap(shape => shape.copies.map(copy => copy.body));
    if (this.boundary === "walls") obstacles.push(...this.walls);
    return Query.collides(body, obstacles).length > 0;
  }

  private findFitPlacement(
    body: Matter.Body,
    random: () => number,
    attempts: number,
    options: {
      directionOffset: number;
      baseAngle: number;
      preferredPosition?: { x: number; y: number };
      preferredAngle?: number;
      randomizePosition?: boolean;
      ignoredShape?: PhysicalShape;
    },
  ) {
    const constraints = this.settings.rotationConstraints ?? [];
    const allowed = allowedRotationAngles(constraints);
    const orientations = allowed.length ? [...allowed] : [
      options.preferredAngle ?? options.baseAngle
        + options.directionOffset * (this.settings.directionRandomization ?? 0) / 100,
    ];
    for (let index = orientations.length - 1; index > 0; index--) {
      const swap = Math.floor(random() * (index + 1));
      [orientations[index], orientations[swap]] = [orientations[swap], orientations[index]];
    }
    // Try every legal orientation at each sampled position; the chosen angle
    // becomes the body's actual base so later direction changes stay coherent.
    for (let attempt = 0; attempt < attempts; attempt++) {
      const usePreferred = attempt === 0 && options.preferredPosition;
      const x = usePreferred ? options.preferredPosition!.x
        : options.randomizePosition === false ? body.position.x : random() * this.width;
      const y = usePreferred ? options.preferredPosition!.y
        : options.randomizePosition === false ? body.position.y : random() * this.height;
      for (const angle of orientations) {
        Body.setPosition(body, { x, y });
        Body.setAngle(body, angle);
        if (this.boundary === "walls") this.confineToWalls(body);
        if (!this.hasCollisionAt(body, options.ignoredShape)) {
          return {
            x: body.position.x,
            y: body.position.y,
            angle: body.angle,
            rotationBaseAngle: body.angle
              - options.directionOffset * (this.settings.directionRandomization ?? 0) / 100,
          };
        }
      }
    }
    return null;
  }

  private activateParkedShape(shape: PhysicalShape) {
    const index = this.parkedShapes.indexOf(shape);
    if (index < 0) return false;
    this.parkedShapes.splice(index, 1);
    this.shapes.push(shape);
    this.syncCopies(shape);
    for (const copy of shape.copies) {
      Composite.add(this.engine.world, copy.body);
      this.owners.set(copy.body.id, { shape, copy });
    }
    return true;
  }

  private parkShape(shape: PhysicalShape) {
    const index = this.shapes.indexOf(shape);
    if (index < 0) return false;
    this.shapes.splice(index, 1);
    this.dissolveClumpsFor(new Set([shape.id]));
    this.parkedShapes.unshift(shape);
    for (const copy of shape.copies) {
      Composite.remove(this.engine.world, copy.body);
      this.owners.delete(copy.body.id);
    }
    if (shape.id === this.selectedId) this.selectedId = null;
    this.refreshClumpTargets();
    return true;
  }

  /** Explicit slider gesture: restore existing bodies first, then populate the exact count. */
  setObjectCount(count: number, kindsOrKind: readonly BodySelection[] | BodySelection, random = Math.random): ObjectCountResult {
    const target = Math.max(0, Math.min(BODY_LIMIT, Math.round(count)));
    const kinds = Array.from(new Set(Array.isArray(kindsOrKind) ? kindsOrKind : [kindsOrKind]));
    if (!kinds.length) kinds.push("circle");
    const desiredSequence = balancedShapeKinds(kinds, target, () => 0);
    const desired = new Map<BodySelection, number>();
    for (const kind of desiredSequence) desired.set(kind, (desired.get(kind) ?? 0) + 1);
    this.settings = { ...this.settings, objectLimit: target };
    this.release();

    while (this.shapes.length > target) {
      const counts = new Map<BodySelection, number>();
      for (const shape of this.shapes) counts.set(shape.selectionKind, (counts.get(shape.selectionKind) ?? 0) + 1);
      const overrepresented = this.shapes
        .map((shape, index) => ({ shape, index, excess: (counts.get(shape.selectionKind) ?? 0) - (desired.get(shape.selectionKind) ?? 0) }))
        .filter(entry => entry.excess > 0)
        .sort((a, b) => b.excess - a.excess || b.index - a.index);
      const removeIndex = overrepresented[0]?.index ?? this.shapes.length - 1;
      const [removed] = this.shapes.splice(removeIndex, 1);
      this.parkedShapes.unshift(removed);
      for (const copy of removed.copies) {
        Composite.remove(this.engine.world, copy.body);
        this.owners.delete(copy.body.id);
      }
      if (removed.id === this.selectedId) this.selectedId = null;
    }

    const fitAware = (this.settings.packingMode ?? "old") === "fit-aware";
    if (fitAware) {
      while (this.shapes.length < target) {
        const counts = new Map<BodySelection, number>();
        for (const shape of this.shapes) counts.set(shape.selectionKind, (counts.get(shape.selectionKind) ?? 0) + 1);
        const nextKinds = Array.from(desired.entries())
          .map(([kind, amount]) => ({ kind, deficit: amount - (counts.get(kind) ?? 0) }))
          .filter(entry => entry.deficit > 0)
          .sort((a, b) => b.deficit - a.deficit)
          .map(entry => entry.kind);
        let placed = false;
        for (const nextKind of nextKinds) {
          const parkedCandidates = this.parkedShapes.filter(shape => shape.selectionKind === nextKind);
          for (const restored of parkedCandidates) {
            const offset = this.directionOffsets.get(restored.id) ?? 0;
            const original = {
              position: { ...restored.master.position },
              angle: restored.master.angle,
              velocity: Body.getVelocity(restored.master),
              angularVelocity: Body.getAngularVelocity(restored.master),
              rotationBaseAngle: restored.rotationBaseAngle,
            };
            const placement = this.findFitPlacement(restored.master, random, 24, {
              directionOffset: offset,
              baseAngle: restored.rotationBaseAngle,
              preferredPosition: restored.master.position,
              preferredAngle: restored.master.angle,
              ignoredShape: restored,
            });
            if (!placement) {
              Body.setPosition(restored.master, original.position);
              Body.setAngle(restored.master, original.angle);
              Body.setVelocity(restored.master, original.velocity);
              Body.setAngularVelocity(restored.master, original.angularVelocity);
              restored.rotationBaseAngle = original.rotationBaseAngle;
              this.syncCopies(restored);
              continue;
            }
            Body.setPosition(restored.master, { x: placement.x, y: placement.y });
            Body.setAngle(restored.master, placement.angle);
            restored.rotationBaseAngle = placement.rotationBaseAngle;
            Body.setAngularVelocity(restored.master, 0);
            this.activateParkedShape(restored);
            placed = true;
            break;
          }
          if (placed) break;

          if (this.allShapes.length < BODY_LIMIT) {
            const resolved = resolveBodySelection(nextKind);
            const candidate = this.newBody(resolved.kind, random(), random(), 1, resolved.curveSettings);
            const offset = (this.settings.directionRandomization ?? 0) > 0
              ? (random() * 2 - 1) * Math.PI : undefined;
            const placement = this.findFitPlacement(candidate, random, 24, {
              directionOffset: offset ?? 0, baseAngle: 0,
            });
            if (placement) {
              Body.setPosition(candidate, { x: placement.x, y: placement.y });
              Body.setAngle(candidate, placement.angle);
              this.registerBody(
                resolved.kind, candidate, 1, undefined, offset, placement.rotationBaseAngle, random,
                resolved.curveSettings, nextKind,
              );
              placed = true;
              break;
            }
          }
        }
        if (!placed) break;
      }

      // The requested budget remains recoverable even when the current visible
      // arrangement has no room. Unplaced instances stay parked, not discarded.
      while (this.shapes.length < target && this.allShapes.length < Math.min(BODY_LIMIT, target)) {
        const selection = this.kindForNextObject(kinds, random);
        const resolved = resolveBodySelection(selection);
        const offset = (this.settings.directionRandomization ?? 0) > 0
          ? (random() * 2 - 1) * Math.PI : undefined;
        const shape = this.registerBody(
          resolved.kind, this.newBody(resolved.kind, random(), random(), 1, resolved.curveSettings),
          1, undefined, offset, 0, random, resolved.curveSettings, selection,
        );
        this.parkShape(shape);
      }
    } else {
      while (this.shapes.length < target) {
        const counts = new Map<BodySelection, number>();
        for (const shape of this.shapes) counts.set(shape.selectionKind, (counts.get(shape.selectionKind) ?? 0) + 1);
        const nextKind = Array.from(desired.entries())
          .map(([kind, amount]) => ({ kind, deficit: amount - (counts.get(kind) ?? 0) }))
          .filter(entry => entry.deficit > 0)
          .sort((a, b) => b.deficit - a.deficit)[0]?.kind ?? kinds[0];
        let parkedIndex = this.parkedShapes.findIndex(shape => shape.selectionKind === nextKind);
        if (parkedIndex < 0 && this.parkedShapes.length) parkedIndex = 0;
        if (parkedIndex >= 0) {
          const [restored] = this.parkedShapes.splice(parkedIndex, 1);
          this.shapes.push(restored);
          for (const copy of restored.copies) {
            Composite.add(this.engine.world, copy.body);
            this.owners.set(copy.body.id, { shape: restored, copy });
          }
          if (restored.selectionKind !== nextKind) this.replaceShape(restored, nextKind, restored.variationScale);
        } else if (!this.add(nextKind, random(), random())) {
          break;
        }
      }
      this.balanceActiveKinds(kinds);
    }
    this.rebuildConnectorConstraints();
    Matter.Pairs.clear(this.engine.pairs);
    this.contacts = this.seamContacts = 0;
    return { requested: target, placed: this.shapes.length, parked: this.parkedCount };
  }

  private balanceActiveKinds(kinds: readonly BodySelection[]) {
    const unique = Array.from(new Set(kinds));
    if (!unique.length || !this.shapes.length) return;
    const desiredSequence = balancedShapeKinds(unique, this.shapes.length, () => 0);
    const desired = new Map<BodySelection, number>();
    for (const kind of desiredSequence) desired.set(kind, (desired.get(kind) ?? 0) + 1);
    const counts = new Map<BodySelection, number>();
    for (const shape of this.shapes) counts.set(shape.selectionKind, (counts.get(shape.selectionKind) ?? 0) + 1);
    let guard = this.shapes.length;
    while (guard-- > 0) {
      const deficit = unique
        .map(kind => ({ kind, amount: (desired.get(kind) ?? 0) - (counts.get(kind) ?? 0) }))
        .filter(entry => entry.amount > 0)
        .sort((a, b) => b.amount - a.amount)[0];
      if (!deficit) break;
      const surplus = this.shapes
        .map((shape, index) => ({ shape, index, amount: (counts.get(shape.selectionKind) ?? 0) - (desired.get(shape.selectionKind) ?? 0) }))
        .filter(entry => entry.amount > 0)
        .sort((a, b) => b.amount - a.amount || b.index - a.index)[0];
      if (!surplus) break;
      counts.set(surplus.shape.selectionKind, (counts.get(surplus.shape.selectionKind) ?? 0) - 1);
      counts.set(deficit.kind, (counts.get(deficit.kind) ?? 0) + 1);
      this.replaceShape(surplus.shape, deficit.kind, surplus.shape.variationScale);
    }
  }

  kindForNextObject(kinds: readonly BodySelection[], random = Math.random): BodySelection {
    const unique = Array.from(new Set(kinds));
    if (!unique.length) return "circle";
    const counts = new Map<BodySelection, number>();
    for (const shape of this.shapes) counts.set(shape.selectionKind, (counts.get(shape.selectionKind) ?? 0) + 1);
    const least = Math.min(...unique.map(kind => counts.get(kind) ?? 0));
    const tied = unique.filter(kind => (counts.get(kind) ?? 0) === least);
    return tied[Math.floor(random() * tied.length)] ?? unique[0];
  }

  /** Set aside bodies without simulating or deleting them; restore in the same order. */
  private setActiveCount(count: number) {
    const target = Math.max(0, Math.min(BODY_LIMIT, Math.round(count), this.allShapes.length));
    if (target === this.shapes.length) return;
    this.release();
    if (target < this.shapes.length) {
      const removed = this.shapes.splice(target);
      this.parkedShapes.unshift(...removed);
      this.dissolveClumpsFor(new Set(removed.map(shape => shape.id)), false);
      for (const shape of removed) for (const copy of shape.copies) {
        Composite.remove(this.engine.world, copy.body);
        this.owners.delete(copy.body.id);
      }
      if (removed.some(shape => shape.id === this.selectedId)) this.selectedId = null;
    } else {
      const restored = this.parkedShapes.splice(0, target - this.shapes.length);
      this.shapes.push(...restored);
      for (const shape of restored) for (const copy of shape.copies) {
        Composite.add(this.engine.world, copy.body);
        this.owners.set(copy.body.id, { shape, copy });
      }
    }
    this.rebuildConnectorConstraints();
    this.rebuildClumpConstraints();
    this.refreshClumpTargets();
    Matter.Pairs.clear(this.engine.pairs);
    this.contacts = this.seamContacts = 0;
  }

  private copyAt(shape: PhysicalShape, tileX: number, tileY: number) {
    const existing = shape.copies.find(copy => copy.tileX === tileX && copy.tileY === tileY);
    if (existing) return existing;
    const body = this.makeBody(shape.kind, shape.baseSize,
      shape.master.position.x + tileX * this.width, shape.master.position.y + tileY * this.height,
      shape.baseChamfer, shape.polygonSides, shape.curveSettings);
    scaleBody(body, shape.size / shape.baseSize * shape.collisionScale);
    Body.setDensity(body, shape.master.density);
    Body.setAngle(body, shape.master.angle);
    Body.setVelocity(body, Body.getVelocity(shape.master));
    Body.setAngularVelocity(body, Body.getAngularVelocity(shape.master));
    body.collisionFilter.group = -shape.id;
    this.filterPeriodicCopy(body, tileX, tileY);
    const copy = { body, tileX, tileY };
    shape.copies.push(copy);
    this.owners.set(body.id, { shape, copy });
    Composite.add(this.engine.world, body);
    return copy;
  }

  private anchorPosition(shape: PhysicalShape, anchor: Matter.Vector, body = shape.master): Matter.Vector {
    const offset = Vector.rotate(anchor, body.angle);
    return { x: body.position.x + offset.x, y: body.position.y + offset.y };
  }

  connectorEndpoints(connector: BodyConnector): ConnectorEndpoints | null {
    const shapeA = this.shapes.find(shape => shape.id === connector.bodyAId);
    const shapeB = this.shapes.find(shape => shape.id === connector.bodyBId);
    if (!shapeA || !shapeB) return null;
    const a = this.anchorPosition(shapeA, connector.anchorA);
    const b = this.anchorPosition(shapeB, connector.anchorB);
    if (this.boundary === "toroidal") {
      b.x += connector.wrapX * this.width;
      b.y += connector.wrapY * this.height;
    }
    return { a, b };
  }

  connectorPath(connector: BodyConnector): Matter.Vector[] {
    const endpoints = this.connectorEndpoints(connector);
    if (!endpoints) return [];
    const centers = connector.mode === "spring"
      ? connector.solidParts.filter(part => !part.tileX && !part.tileY).map(part => part.body.position) : [];
    return [endpoints.a, ...centers, endpoints.b];
  }

  connectBodies(bodyAId: number, bodyBId: number, mode: ConnectorMode = "strut") {
    const shapeA = this.shapes.find(shape => shape.id === bodyAId);
    const shapeB = this.shapes.find(shape => shape.id === bodyBId);
    if (!shapeA || !shapeB || shapeA === shapeB) return null;
    if (this.connectors.some(connector =>
      (connector.bodyAId === bodyAId && connector.bodyBId === bodyBId)
      || (connector.bodyAId === bodyBId && connector.bodyBId === bodyAId))) return null;
    const a = shapeA.master.position, b = shapeB.master.position;
    const dx = this.boundary === "toroidal"
      ? b.x - a.x - Math.round((b.x - a.x) / this.width) * this.width : b.x - a.x;
    const dy = this.boundary === "toroidal"
      ? b.y - a.y - Math.round((b.y - a.y) / this.height) * this.height : b.y - a.y;
    const connector: BodyConnector = {
      id: this.nextConnectorId++, bodyAId, bodyBId,
      anchorA: { x: 0, y: 0 }, anchorB: { x: 0, y: 0 },
      mode, restLength: Math.max(1, Math.hypot(dx, dy)),
      stiffness: mode === "strut" ? 1 : this.settings.connectorSpringStiffness,
      damping: mode === "strut" ? 0.18 : this.settings.connectorSpringDamping,
      constraints: [], solidParts: [], solidConstraints: [],
      wrapX: this.boundary === "toroidal" ? Math.round((a.x - b.x) / this.width) : 0,
      wrapY: this.boundary === "toroidal" ? Math.round((a.y - b.y) / this.height) : 0,
    };
    this.connectors.push(connector);
    this.selectedConnectorId = connector.id;
    this.selectedId = null;
    this.rebuildConnectorConstraint(connector);
    return connector;
  }

  updateConnector(id: number, patch: ConnectorEdit) {
    const connector = this.connectors.find(item => item.id === id);
    if (!connector) return false;
    if (patch.mode && patch.mode !== connector.mode) {
      connector.mode = patch.mode;
      connector.stiffness = patch.mode === "strut" ? 1 : this.settings.connectorSpringStiffness;
      connector.damping = patch.mode === "strut" ? 0.18 : this.settings.connectorSpringDamping;
    }
    if (patch.restLength !== undefined) connector.restLength = Math.max(1, Math.min(Math.max(this.width, this.height) * 2, patch.restLength));
    if (patch.stiffness !== undefined) connector.stiffness = Math.max(0.0001, Math.min(1, patch.stiffness));
    if (patch.damping !== undefined) connector.damping = Math.max(0, Math.min(1, patch.damping));
    this.rebuildConnectorConstraint(connector);
    return true;
  }

  removeConnector(id: number) {
    const index = this.connectors.findIndex(connector => connector.id === id);
    if (index < 0) return false;
    const [connector] = this.connectors.splice(index, 1);
    Composite.remove(this.engine.world, connector.constraints);
    this.removeSolidConnector(connector);
    if (this.selectedConnectorId === id) this.selectedConnectorId = null;
    return true;
  }

  private rebuildConnectorConstraint(connector: BodyConnector) {
    Composite.remove(this.engine.world, connector.constraints);
    this.removeSolidConnector(connector);
    connector.constraints = [];
    const shapeA = this.shapes.find(shape => shape.id === connector.bodyAId);
    const shapeB = this.shapes.find(shape => shape.id === connector.bodyBId);
    if (!shapeA || !shapeB) return;
    const wrapX = this.boundary === "toroidal" ? connector.wrapX : 0;
    const wrapY = this.boundary === "toroidal" ? connector.wrapY : 0;
    const create = (copyA: Copy, copyB: Copy) => connector.constraints.push(Constraint.create({
      bodyA: copyA.body, bodyB: copyB.body,
      pointA: { ...connector.anchorA }, pointB: { ...connector.anchorB },
      length: connector.restLength,
      stiffness: connector.mode === "strut" ? 1 : connector.stiffness,
      damping: connector.mode === "strut" ? 0.18 : connector.damping,
    }));
    const aMaster = this.copyAt(shapeA, 0, 0);
    const bMaster = this.copyAt(shapeB, 0, 0);
    const bImage = this.copyAt(shapeB, wrapX, wrapY);
    if (!aMaster || !bMaster || !bImage) return;
    create(aMaster, bImage);
    if (wrapX || wrapY) {
      const aImage = this.copyAt(shapeA, -wrapX, -wrapY);
      if (aImage) create(aImage, bMaster);
    }
    Composite.add(this.engine.world, connector.constraints);
    this.buildSolidConnector(connector);
    this.retargetClumpConnector(connector);
  }

  private retargetClumpConnector(connector: BodyConnector) {
    const resolve = (body: Matter.Body, point: Matter.Vector) => {
      const owner = this.owners.get(body.id);
      const rigid = owner && this.rigidClumpFor(owner.shape.id);
      if (!owner || !rigid) return { body, point };
      const member = rigid.members.find(member => member.shape === owner.shape)!;
      const offset = Vector.rotate(member.local, rigid.master.angle);
      const image = rigid.images.reduce((best, candidate) => {
        const d = Math.hypot(candidate.body.position.x + offset.x - body.position.x,
          candidate.body.position.y + offset.y - body.position.y);
        const bd = Math.hypot(best.body.position.x + offset.x - body.position.x,
          best.body.position.y + offset.y - body.position.y);
        return d < bd ? candidate : best;
      });
      return { body: image.body, point: {
        x: body.position.x + point.x - image.body.position.x,
        y: body.position.y + point.y - image.body.position.y,
      } };
    };
    for (const constraint of [...connector.constraints, ...connector.solidConstraints]) {
      for (const side of ["A", "B"] as const) {
        const body = constraint[`body${side}`], point = constraint[`point${side}`];
        if (!body || !point) continue;
        const attachment = resolve(body, point);
        if (attachment.body === body) continue;
        constraint[`body${side}`] = attachment.body;
        constraint[`point${side}`] = attachment.point;
        (constraint as Matter.Constraint & { angleA: number; angleB: number })[`angle${side}`] = attachment.body.angle;
      }
      if (constraint.bodyA === constraint.bodyB) Composite.remove(this.engine.world, constraint);
    }
    if (connector.solidParts.length) {
      const endpoints = this.shapes.filter(shape =>
        shape.id === connector.bodyAId || shape.id === connector.bodyBId);
      const ignored = endpoints.flatMap(shape =>
        (this.rigidClumpFor(shape.id)?.images ?? shape.copies).map(copy => copy.body));
      ignored.push(...connector.solidParts.map(part => part.body));
      for (const part of connector.solidParts) excludeConnectorEndpoints(part.body, ignored);
    }
  }

  private rebuildConnectorConstraints() {
    for (const connector of this.connectors) {
      Composite.remove(this.engine.world, connector.constraints);
      connector.constraints = [];
    }
    for (const connector of this.connectors) this.rebuildConnectorConstraint(connector);
  }

  private removeSolidConnector(connector: BodyConnector) {
    removeSolidConnector(this.engine.world, connector);
  }

  private buildSolidConnector(connector: BodyConnector) {
    const a = this.shapes.find(shape => shape.id === connector.bodyAId);
    const b = this.shapes.find(shape => shape.id === connector.bodyBId);
    const endpoints = this.connectorEndpoints(connector);
    if (!a || !b || !endpoints) return;
    buildSolidConnector(this.engine.world, connector, {
      enabled: this.settings.solidConnectors, scale: this.settings.connectorScale,
      width: this.width, height: this.height, toroidal: this.boundary === "toroidal",
      ...endpoints, bounce: this.settings.bounce, friction: this.settings.friction,
      endpointA: (x, y) => this.copyAt(a, x, y)!.body,
      endpointB: (x, y) => this.copyAt(b, x, y)!.body,
    });
  }

  /** Wrap integer offsets describe the chosen route, not the nearest route.
   * Only an actual endpoint translation across a boundary changes the offset. */
  private endpointWrapped(id: number, dx: number, dy: number) {
    for (const connector of this.connectors) {
      const sign = connector.bodyAId === id ? 1 : connector.bodyBId === id ? -1 : 0;
      if (!sign) continue;
      connector.wrapX += sign * Math.round(dx / this.width);
      connector.wrapY += sign * Math.round(dy / this.height);
      if (sign === 1) {
        for (const part of connector.solidParts) Body.translate(part.body, { x: dx, y: dy });
      }
    }
  }

  private rebindWrappedConnectors() {
    // Rebuild endpoint constraints, retaining physical spring segments and
    // their velocities rather than reseeding a moving spring at every seam.
    for (const connector of this.connectors) {
      const savedParts = connector.solidParts;
      const savedStates = savedParts.map(part => ({
        ...part, position: { ...part.body.position }, angle: part.body.angle,
        velocity: Body.getVelocity(part.body), angularVelocity: Body.getAngularVelocity(part.body),
      }));
      this.rebuildConnectorConstraint(connector);
      for (const part of connector.solidParts) {
        const saved = savedStates.find(item => item.segment === part.segment && item.tileX === part.tileX && item.tileY === part.tileY);
        if (!saved) continue;
        Body.setPosition(part.body, saved.position); Body.setAngle(part.body, saved.angle);
        Body.setVelocity(part.body, saved.velocity); Body.setAngularVelocity(part.body, saved.angularVelocity);
      }
    }
  }

  hitConnector(nx: number, ny: number, tolerance = 24) {
    const point = { x: nx * this.width, y: ny * this.height };
    let best: { id: number; distance: number } | null = null;
    for (const connector of this.connectors) {
      const path = this.connectorPath(connector);
      const shifts = this.boundary === "toroidal" ? [-1, 0, 1] : [0];
      for (const sx of shifts) for (const sy of shifts) {
        for (let index = 1; index < path.length; index++) {
          const dx = path[index].x - path[index - 1].x, dy = path[index].y - path[index - 1].y;
          const lengthSquared = dx * dx + dy * dy;
          const ax = path[index - 1].x + sx * this.width, ay = path[index - 1].y + sy * this.height;
          const t = lengthSquared ? Math.max(0, Math.min(1, ((point.x - ax) * dx + (point.y - ay) * dy) / lengthSquared)) : 0;
          const distance = Math.hypot(point.x - (ax + t * dx), point.y - (ay + t * dy));
          const threshold = tolerance + this.settings.connectorScale * 10;
          if (distance <= threshold && (!best || distance < best.distance)) best = { id: connector.id, distance };
        }
      }
    }
    return best?.id ?? null;
  }

  connectedShapes(startId: number, rigidOnly = false) {
    const visited = new Set<number>([startId]);
    const queue = [startId];
    while (queue.length) {
      const id = queue.shift()!;
      for (const connector of this.connectors) {
        if (rigidOnly && connector.mode !== "strut") continue;
        if (!this.shapes.some(shape => shape.id === connector.bodyAId)
          || !this.shapes.some(shape => shape.id === connector.bodyBId)) continue;
        const next = connector.bodyAId === id ? connector.bodyBId
          : connector.bodyBId === id ? connector.bodyAId : null;
        if (next !== null && !visited.has(next)) { visited.add(next); queue.push(next); }
      }
      const clumpId = this.clumpByBody.get(id);
      const clump = clumpId === undefined ? undefined : this.clumpGroups.get(clumpId);
      if (clump) for (const next of clump.members) {
        if (!visited.has(next)) { visited.add(next); queue.push(next); }
      }
    }
    return this.shapes.filter(shape => visited.has(shape.id));
  }

  private makeBody(
    kind: BodyKind,
    size: number,
    x: number,
    y: number,
    chamfer = this.settings.chamfer,
    polygonSides = this.settings.polygonSides,
    curveSettings: ShapeCurveSettings | null = null,
  ) {
    const options: Matter.IChamferableBodyDefinition = {
      density: this.settings.density * this.settings.weightScale, restitution: this.settings.bounce,
      friction: this.settings.friction, frictionAir: this.settings.airDrag, slop: 0.02,
    };
    const baseOutline = getBodyShapePolygon(kind);
    const curveSource = curveSettings
      ? curveSettings.sourceOutline ?? getBezierSourceOutline(kind, polygonSides, chamfer / size)
      : null;
    const customOutline = curveSettings && curveSource
      ? buildCurveOutline(kind, curveSource, curveSettings)
      : baseOutline;
    if (customOutline) {
      const equalAreaScale = size * Math.sqrt(Math.PI / 4);
      if (curveSettings && curveSource) {
        const geometry = getCurveGeometry(kind, curveSource, curveSettings);
        const parts = curveCollisionParts(geometry).map(polygon => {
          const vertices = polygon.map(point => ({ x: point.x * equalAreaScale, y: point.y * equalAreaScale }));
          const center = outlineCenter(vertices);
          return Body.create({ ...options, position: center, vertices });
        });
        const body = parts.length === 1 ? parts[0] : Body.create({ ...options, parts });
        Body.setPosition(body, { x, y });
        return body;
      }
      const vertices = customOutline.map(point => ({
        x: x + point.x * equalAreaScale,
        y: y + point.y * equalAreaScale,
      }));
      const body = Bodies.fromVertices(x, y, [vertices], options, true, 0.001, 0.1, 0.001);
      const turns = vertices.map((point, index) => {
        const previous = vertices[(index + vertices.length - 1) % vertices.length];
        const next = vertices[(index + 1) % vertices.length];
        return (point.x - previous.x) * (next.y - point.y) - (point.y - previous.y) * (next.x - point.x);
      }).filter(turn => Math.abs(turn) > 1e-7);
      const concave = turns.some(turn => Math.sign(turn) !== Math.sign(turns[0] ?? 1));
      const expectedArea = Math.abs(outlineArea(vertices));
      if (!body || (concave && Math.abs(body.area - expectedArea) > expectedArea * .005)) {
        throw new Error(`Matter.js could not decompose the concave "${kind}" outline.`);
      }
      return body;
    }
    if (kind === "circle") return Bodies.circle(x, y, size / 2, options, 32);
    if (kind === "ellipse") {
      const body = Bodies.circle(x, y, size / 2, options, 40);
      Body.scale(body, 1, 0.6);
      return body;
    }
    if (kind === "box") return Bodies.rectangle(x, y, size, size * 0.72, options);
    if (kind === "square") return Bodies.rectangle(x, y, size, size, options);
    const polygonSideCounts: Partial<Record<BodyKind, number>> = { triangle: 3, pentagon: 5, hexagon: 6, octagon: 8 };
    const sides = polygonSideCounts[kind];
    if (sides) return Bodies.polygon(x, y, sides, size / 2, options);
    if (kind === "polygon") return Bodies.polygon(x, y, Math.max(3, Math.min(20, Math.round(polygonSides))), size / 2, options);
    if (kind === "trapezoid") return Bodies.trapezoid(x, y, size, size * 0.65, 0.35, options);
    if (kind === "capsule") return Bodies.rectangle(x, y, size, size * 0.45, {
      ...options, chamfer: { radius: size * 0.225, quality: 10 },
    });
    if (kind === "chamfer") return Bodies.rectangle(x, y, size, size * 0.72, {
      ...options, chamfer: { radius: Math.min(chamfer, size * 0.3), quality: 6 },
    });
    // Genuine concavities, not hulls. poly-decomp makes convex pieces and Matter
    // joins them into ONE rigid body with the correct composite mass/inertia.
    let points = [
      { x: 0, y: 0 }, { x: size, y: 0 }, { x: size, y: size * 0.3 },
      { x: size * 0.3, y: size * 0.3 }, { x: size * 0.3, y: size }, { x: 0, y: size },
    ];
    if (kind === "star" || kind === "star6") {
      const tips = kind === "star6" ? 6 : 5;
      points = Array.from({ length: tips * 2 }, (_, i) => {
        const angle = -Math.PI / 2 + i * Math.PI / tips;
        const radius = size * (i % 2 ? 0.23 : 0.5);
        return { x: Math.cos(angle) * radius, y: Math.sin(angle) * radius };
      });
    }
    if (kind === "arrow") points = [[0, .3], [.55, .3], [.55, 0], [1, .5], [.55, 1], [.55, .7], [0, .7]].map(([px, py]) => ({ x: px * size, y: py * size }));
    if (kind === "chevron") points = [[0, 0], [.4, 0], [1, .5], [.4, 1], [0, 1], [.6, .5]].map(([px, py]) => ({ x: px * size, y: py * size }));
    if (kind === "ushape") points = [[0, 0], [.25, 0], [.25, .7], [.75, .7], [.75, 0], [1, 0], [1, 1], [0, 1]].map(([px, py]) => ({ x: px * size, y: py * size }));
    const body = Bodies.fromVertices(x, y, [points], options, true, 0.001, 0.1, 0.001);
    if (!body || body.parts.length < 3) throw new Error("Concave decomposition failed; no convex-hull fallback is allowed.");
    return body;
  }

  add(
    selection: BodySelection,
    nx: number,
    ny: number,
    velocity = { x: 0, y: 0 },
    variationScale = 1,
    restoredId?: number,
    options: { skipFitCheck?: boolean; random?: () => number; curveSettings?: ShapeCurveSettings | null } = {},
  ) {
    if (this.shapes.length >= this.settings.objectLimit || this.allShapes.length >= BODY_LIMIT) return null;
    const resolved = resolveBodySelection(selection);
    const curveSettings = options.curveSettings === undefined ? resolved.curveSettings : options.curveSettings;
    const kind = resolved.kind;
    const master = this.newBody(kind, nx, ny, variationScale, curveSettings);
    Body.setVelocity(master, velocity);
    const random = options.random ?? Math.random;
    const directionOffset = (this.settings.directionRandomization ?? 0) > 0
      ? (random() * 2 - 1) * Math.PI : undefined;
    let rotationBaseAngle = master.angle;
    if (!options.skipFitCheck && (this.settings.packingMode ?? "old") === "fit-aware") {
      const placement = this.findFitPlacement(master, random, 1, {
        directionOffset: directionOffset ?? 0,
        baseAngle: rotationBaseAngle,
        preferredPosition: master.position,
        randomizePosition: false,
      });
      if (!placement) return null;
      rotationBaseAngle = placement.rotationBaseAngle;
    }
    return this.registerBody(kind, master, variationScale, restoredId, directionOffset, rotationBaseAngle, random, curveSettings, selection);
  }

  private newBody(kind: BodyKind, nx: number, ny: number, variationScale = 1, curveSettings: ShapeCurveSettings | null = null) {
    const size = Math.max(20, Math.min(120, this.settings.size));
    const x = (this.boundary === "toroidal" ? wrap01(nx) : nx) * this.width;
    const y = (this.boundary === "toroidal" ? wrap01(ny) : ny) * this.height;
    const body = this.makeBody(kind, size, x, y, this.settings.chamfer, this.settings.polygonSides, curveSettings);
    scaleBody(body, this.settings.sizeScale * variationScale * this.activeCollisionScale);
    if (this.boundary === "walls") this.confineToWalls(body);
    return body;
  }

  private confineToWalls(body: Matter.Body) {
    const dx = body.bounds.min.x < 0 ? -body.bounds.min.x
      : body.bounds.max.x > this.width ? this.width - body.bounds.max.x : 0;
    const dy = body.bounds.min.y < 0 ? -body.bounds.min.y
      : body.bounds.max.y > this.height ? this.height - body.bounds.max.y : 0;
    if (dx || dy) Body.translate(body, { x: dx, y: dy });
  }

  private registerBody(
    kind: BodyKind,
    master: Matter.Body,
    variationScale = 1,
    restoredId?: number,
    directionOffset?: number,
    rotationBaseAngle?: number,
    random = Math.random,
    curveSettings: ShapeCurveSettings | null = null,
    selectionKind: BodySelection = kind,
  ) {
    const baseSize = Math.max(20, Math.min(120, this.settings.size));
    const assignedColor = this.assignColor(kind);
    const shape: PhysicalShape = {
      id: restoredId ?? this.nextId++, kind, selectionKind, baseSize, variationScale, collisionScale: this.activeCollisionScale,
      baseDensity: this.settings.density,
      baseChamfer: this.settings.chamfer,
      size: baseSize * this.settings.sizeScale * variationScale,
      chamfer: this.settings.chamfer * this.settings.sizeScale * variationScale,
      polygonSides: this.settings.polygonSides, curveSettings, assignedColor, colorOverride: null, selectedColorOverride: null,
      sizeScaleOverride: 1, weightScaleOverride: 1, opacityOverride: null,
      outlineWidthOverride: null, outlineColorOverride: null, headingWidthOverride: null,
      headingColorOverride: null, showHeadingOverride: null,
      objectGravityOverride: null,
      directionLevel: this.settings.directionRandomization ?? 0,
      rotationBaseAngle: rotationBaseAngle ?? master.angle,
      color: this.settings.universalColorOverride ? this.settings.universalColor : assignedColor,
      master, copies: [],
    };
    this.nextId = Math.max(this.nextId, shape.id + 1);
    master.collisionFilter.group = -shape.id;
    this.shapes.push(shape);
    this.addCopies(shape);
    if (this.clumping.mode !== "off") this.refreshClumpTargets();
    const offset = directionOffset ?? (
      shape.directionLevel > 0 ? (random() * 2 - 1) * Math.PI : undefined
    );
    if (offset !== undefined) this.directionOffsets.set(shape.id, offset);
    const effectiveOffset = offset ?? 0;
    const initialAngle = snapRotationAngle(
      shape.rotationBaseAngle + effectiveOffset * shape.directionLevel / 100,
      this.settings.rotationConstraints ?? [],
    );
    Body.setAngle(shape.master, initialAngle);
    shape.rotationBaseAngle = initialAngle - effectiveOffset * shape.directionLevel / 100;
    if ((this.settings.rotationConstraints ?? []).length) Body.setAngularVelocity(shape.master, 0);
    this.syncCopies(shape);
    this.selectedId = shape.id;
    return shape;
  }

  private assignColor(kind: BodyKind) {
    if (this.settings.objectColorMode === "shape") {
      return this.settings.shapeColors[kind] ?? this.settings.color;
    }
    const colors = this.settings.paletteColors;
    return colors[Math.floor(Math.random() * colors.length)] ?? this.settings.color;
  }
  private displayColor(shape: PhysicalShape) {
    if (shape.selectedColorOverride !== null) return shape.selectedColorOverride;
    if (this.settings.universalColorOverride) return this.settings.universalColor;
    return shape.colorOverride ?? shape.assignedColor;
  }
  setObjectColorOverride(id: number, color: string | null) {
    const shape = this.shapes.find(item => item.id === id);
    if (!shape) return false;
    shape.colorOverride = color;
    shape.color = this.displayColor(shape);
    return true;
  }

  setSelectedColorOverride(id: number, color: string | null) {
    const shape = this.shapes.find(item => item.id === id);
    if (!shape) return false;
    shape.selectedColorOverride = color;
    shape.color = this.displayColor(shape);
    return true;
  }

  async disperse(
    kind: BodySelection,
    count: number,
    options: {
      random?: () => number;
      shouldCancel?: () => boolean;
      onProgress?: (added: number) => void;
      kinds?: BodySelection[];
      varySize?: boolean;
      minimumSizePercent?: number;
      maximumSizePercent?: number;
      reduceCountToFit?: boolean;
    } = {},
  ) {
    const random = options.random ?? Math.random;
    const requested = Math.max(1, Math.min(BODY_LIMIT, Math.round(count)));
    const available = Math.max(0, Math.min(BODY_LIMIT, this.settings.objectLimit) - this.shapes.length);
    const kinds = options.kinds === undefined ? [kind] : options.kinds;
    if (!kinds.length) return { added: 0, requested, reason: "no-shapes" as const };
    const reduceCountToFit = options.reduceCountToFit !== false;
    const requireFit = reduceCountToFit || (this.settings.packingMode ?? "old") === "fit-aware";
    let added = 0;
    for (let index = 0; index < Math.min(requested, available); index++) {
      if (options.shouldCancel?.()) return { added, requested, reason: "cancelled" as const };
      if (this.shapes.length >= Math.min(BODY_LIMIT, this.settings.objectLimit)) {
        return { added, requested, reason: "limit" as const };
      }
      const selectedSelection = this.kindForNextObject(kinds, random) ?? kind;
      const selected = resolveBodySelection(selectedSelection);
      const minSize = Math.max(10, Math.min(100, options.minimumSizePercent ?? 100));
      const maxSize = Math.max(minSize, Math.min(300, options.maximumSizePercent ?? 100));
      const variationScale = options.varySize
        ? (minSize + random() * (maxSize - minSize)) / 100
        : 1;
      const candidate = this.newBody(selected.kind, random(), random(), variationScale, selected.curveSettings);
      const directionOffset = (this.settings.directionRandomization ?? 0) > 0
        ? (random() * 2 - 1) * Math.PI : undefined;
      let placed = false;
      // Bounded work: a crowded field reports a partial batch instead of
      // freezing or spawning a deeply overlapping pile.
      for (let attempt = 0; attempt < 72; attempt++) {
        if (attempt % 12 === 0 && options.shouldCancel?.()) return { added, requested, reason: "cancelled" as const };
        const position = { x: random() * this.width, y: random() * this.height };
        const placement = requireFit ? this.findFitPlacement(candidate, random, 1, {
          directionOffset: directionOffset ?? 0, baseAngle: 0, preferredPosition: position, randomizePosition: false,
        }) : null;
        if (!requireFit || placement) {
          if (placement) {
            Body.setPosition(candidate, { x: placement.x, y: placement.y });
            Body.setAngle(candidate, placement.angle);
          }
          this.registerBody(
            selected.kind, candidate, variationScale, undefined, directionOffset,
            placement?.rotationBaseAngle ?? 0, random, selected.curveSettings, selectedSelection,
          );
          added++;
          options.onProgress?.(added);
          placed = true;
          break;
        }
      }
      if (!placed) break;
      // Share CPU with drawing/physics and allow the user to cancel long batches.
      await new Promise<void>(resolve => setTimeout(resolve, 0));
    }
    return {
      added, requested,
      reason: added === requested ? "complete" as const
        : options.shouldCancel?.() ? "cancelled" as const
          : this.shapes.length >= Math.min(BODY_LIMIT, this.settings.objectLimit) ? "limit" as const
            : requireFit ? "space" as const : "complete" as const,
    };
  }

  countOverlappingPairs() {
    let count = 0;
    for (let i = 0; i < this.shapes.length; i++) {
      const a = this.shapes[i];
      for (let j = i + 1; j < this.shapes.length; j++) {
        const b = this.shapes[j];
        if (Query.collides(a.master, b.copies.map(copy => copy.body)).length) count++;
      }
    }
    return count;
  }

  setAllShapesToKind(kind: BodySelection) {
    this.setAllShapesToKinds([kind]);
  }

  setAllShapesToKinds(kinds: readonly BodySelection[], random = Math.random) {
    if (!kinds.length) return;
    this.release();
    for (const [collection, count] of [[this.shapes, this.shapes.length], [this.parkedShapes, this.parkedShapes.length]] as const) {
      const assignments = balancedShapeKinds(kinds, count, random);
      collection.forEach((shape, index) => this.replaceShape(shape, assignments[index] ?? kinds[0], shape.variationScale));
    }
    Matter.Pairs.clear(this.engine.pairs);
    this.contacts = this.seamContacts = 0;
  }

  randomizeExisting(options: Pick<ObjectRandomizationOptions, "kinds" | "varySize" | "minimumSizePercent" | "maximumSizePercent">, random = Math.random) {
    if (!options.kinds.length) return 0;
    this.release();
    const minSize = Math.max(10, Math.min(100, options.minimumSizePercent));
    const maxSize = Math.max(minSize, Math.min(300, options.maximumSizePercent));
    for (const collection of [this.shapes, this.parkedShapes]) {
      const assignments = balancedShapeKinds(options.kinds, collection.length, random);
      collection.forEach((shape, index) => {
        const kind = assignments[index] ?? shape.selectionKind;
        const variationScale = options.varySize
          ? (minSize + random() * (maxSize - minSize)) / 100
          : shape.variationScale;
        this.replaceShape(shape, kind, variationScale);
      });
    }
    Matter.Pairs.clear(this.engine.pairs);
    this.contacts = this.seamContacts = 0;
    return this.shapes.length;
  }

  private replaceShape(
    shape: PhysicalShape,
    selection: BodySelection,
    variationScale: number,
    curveSettings?: ShapeCurveSettings | null,
  ) {
    const groupId = this.clumpByBody.get(shape.id);
    if (groupId !== undefined) {
      this.release();
      this.removeRigidClump(this.clumpGroups.get(groupId)!);
    }
    const resolved = resolveBodySelection(selection);
    const kind = resolved.kind;
    const oldMaster = shape.master;
    const position = { x: oldMaster.position.x, y: oldMaster.position.y };
    const velocity = Body.getVelocity(oldMaster);
    const angle = oldMaster.angle;
    const angularVelocity = Body.getAngularVelocity(oldMaster);
    const size = shape.baseSize * this.settings.sizeScale * variationScale * shape.sizeScaleOverride;
    const collisionScale = this.activeCollisionScale;
    const selectionUnchanged = selection === shape.selectionKind;
    const variantCurve = resolved.curveSettings
      ? {
        ...resolved.curveSettings,
        sourceOutline: (resolved.curveSettings.sourceOutline
          ?? getBezierSourceOutline(kind, shape.polygonSides, shape.baseChamfer / shape.baseSize))
          .map(point => ({ ...point })),
      }
      : null;
    const nextCurveSettings = variantCurve
      ?? (curveSettings !== undefined
        ? curveSettings
        : selectionUnchanged && kind === shape.kind ? shape.curveSettings : null);
    const body = this.makeBody(kind, shape.baseSize, position.x, position.y, shape.baseChamfer, shape.polygonSides, nextCurveSettings);
    Body.setDensity(body, oldMaster.density);
    for (const part of body.parts) {
      part.restitution = oldMaster.restitution;
      part.friction = oldMaster.friction;
      part.frictionAir = oldMaster.frictionAir;
    }
    scaleBody(body, size / shape.baseSize * collisionScale);
    Body.setAngle(body, angle);
    Body.setVelocity(body, velocity);
    Body.setAngularVelocity(body, angularVelocity);
    if (this.boundary === "walls") this.confineToWalls(body);

    for (const copy of shape.copies) {
      Composite.remove(this.engine.world, copy.body);
      this.owners.delete(copy.body.id);
    }
    shape.copies = [];
    shape.kind = kind;
    shape.selectionKind = selection;
    shape.curveSettings = nextCurveSettings;
    shape.assignedColor = this.assignColor(kind);
    shape.color = this.displayColor(shape);
    shape.size = size;
    shape.variationScale = variationScale;
    shape.chamfer = shape.baseChamfer * this.settings.sizeScale * variationScale * shape.sizeScaleOverride;
    shape.collisionScale = collisionScale;
    shape.master = body;
    this.addCopies(shape);
    this.rebuildConnectorConstraints();
    this.rebuildClumpConstraints();
  }

  private addCopies(shape: PhysicalShape) {
    // Include enough periodic images to render very large visual objects across
    // multiple torus cells. Copies of one object share a negative collision
    // group so they never collide with their own translated images.
    const rangeX = this.boundary === "toroidal" ? Math.max(1, Math.ceil(shape.size / this.width)) : 0;
    const rangeY = this.boundary === "toroidal" ? Math.max(1, Math.ceil(shape.size / this.height)) : 0;
    for (let tileX = -rangeX; tileX <= rangeX; tileX++) for (let tileY = -rangeY; tileY <= rangeY; tileY++) {
      const body = tileX === 0 && tileY === 0 ? shape.master : this.makeBody(
        shape.kind, shape.baseSize, shape.master.position.x + tileX * this.width, shape.master.position.y + tileY * this.height,
        shape.baseChamfer, shape.polygonSides, shape.curveSettings,
      );
      // Rebuilds preserve each original shape's mass/geometry, not current UI
      // size, density or chamfer settings.
      if (body !== shape.master) {
        scaleBody(body, shape.size / shape.baseSize * shape.collisionScale);
        Body.setDensity(body, shape.master.density);
        for (const part of body.parts) {
          part.restitution = shape.master.restitution;
          part.friction = shape.master.friction;
          part.frictionAir = shape.master.frictionAir;
        }
        Body.setAngle(body, shape.master.angle);
        Body.setVelocity(body, Body.getVelocity(shape.master));
        Body.setAngularVelocity(body, Body.getAngularVelocity(shape.master));
      }
      const groupId = this.clumpByBody.get(shape.id);
      const group = groupId === undefined ? undefined : this.clumpGroups.get(groupId);
      body.collisionFilter.group = group && this.clumping.formationMode === "touching" && group.state === "forming"
        ? -(0x10000000 + group.id)
        : -shape.id;
      this.filterPeriodicCopy(body, tileX, tileY);
      const copy = { body, tileX, tileY };
      shape.copies.push(copy);
      if (!this.parkedShapes.includes(shape)) {
        this.owners.set(body.id, { shape, copy });
        Composite.add(this.engine.world, body);
      }
    }
  }

  private ensureCopies(shape: PhysicalShape) {
    const rangeX = this.boundary === "toroidal" ? Math.max(1, Math.ceil(shape.size / this.width)) : 0;
    const rangeY = this.boundary === "toroidal" ? Math.max(1, Math.ceil(shape.size / this.height)) : 0;
    const expected = (rangeX * 2 + 1) * (rangeY * 2 + 1);
    if (shape.copies.length === expected) return;
    for (const copy of shape.copies) {
      Composite.remove(this.engine.world, copy.body);
      this.owners.delete(copy.body.id);
    }
    shape.copies = [];
    this.addCopies(shape);
  }

  private rebuildWorld() {
    this.clumpGroups.forEach(group => this.removeRigidClump(group));
    this.pointer.clear();
    Composite.clear(this.engine.world, false);
    Engine.clear(this.engine);
    this.owners.clear();
    for (const shape of this.allShapes) {
      shape.copies = [];
      this.addCopies(shape);
    }
    this.walls = [];
    if (this.boundary === "walls") {
      const w = this.width, h = this.height, t = 100;
      this.walls = [
        Bodies.rectangle(w / 2, -t / 2, w + 2 * t, t, { isStatic: true }),
        Bodies.rectangle(w / 2, h + t / 2, w + 2 * t, t, { isStatic: true }),
        Bodies.rectangle(-t / 2, h / 2, t, h, { isStatic: true }),
        Bodies.rectangle(w + t / 2, h / 2, t, h, { isStatic: true }),
      ];
      for (const wall of this.walls) { wall.restitution = this.settings.bounce; wall.friction = this.settings.friction; }
      Composite.add(this.engine.world, this.walls);
      for (const shape of this.allShapes) {
        this.confineToWalls(shape.master);
        this.syncCopies(shape);
      }
    }
    this.rebuildConnectorConstraints();
    this.rebuildClumpConstraints();
  }

  /**
   * Nine dynamic periodic images, not static obstacles. Each real body and its
   * opposite-edge neighbour receive Matter's own equal-and-opposite response
   * in equivalent translated contacts. Only the centre cell is authoritative.
   * Resync every 1/120s; never accumulate duplicate mass into the visible body.
   */
  step() {
    this.physicsStepIndex++;
    // Preserve the original full periodic solver for arbitrary constraint
    // graphs: a noncentral endpoint may transmit force through a connection.
    const hasConnectors = this.connectors.length > 0;
    if (hasConnectors !== this.periodicFilterHasConnectors) {
      this.periodicFilterHasConnectors = hasConnectors;
      for (const shape of this.shapes) for (const copy of shape.copies) {
        this.filterPeriodicCopy(copy.body, copy.tileX, copy.tileY);
      }
      Matter.Pairs.clear(this.engine.pairs);
    }
    for (const connector of this.connectors) syncSolidCopies(connector, this.width, this.height);
    const activeSources = this.sources.filter(source =>
      source.strength > 0 ? this.settings.attractorsEnabled
        : source.strength < 0 ? this.settings.repellersEnabled
          : false,
    );
    const activeSourceCount = activeSources.filter(source => Math.abs(source.strength) > 1e-6).length;
    for (const shape of this.shapes) {
      this.syncCopies(shape);
      const gradient = activeSourceCount && this.settings.fieldStrength > 0 ? sampleGradient(
        shape.master.position.x / this.width, shape.master.position.y / this.height,
        activeSources, this.boundary, this.aspect, 0.002, this.fieldSensitivity, activeSourceCount,
      ) : { x: 0, y: 0 };
      const raw = Math.hypot(gradient.x, gradient.y);
      const fieldStrength = Math.max(0, Math.min(4, this.settings.fieldStrength));
      const acceleration = Math.min(0.0008 * fieldStrength, raw * 0.00016 * fieldStrength);
      for (const { body } of shape.copies) {
        if (raw > 1e-10) Body.applyForce(body, body.position, {
          x: -gradient.x / raw * acceleration * body.mass,
          y: -gradient.y / raw * acceleration * body.mass,
        });
        if (this.settings.rocketThrust > 0) {
          // Apply force at the center of mass, along the object's current angle.
          // The 100% setting matches the adapter's maximum field acceleration.
          const thrust = 0.0008 * Math.min(100, this.settings.rocketThrust) / 100 * body.mass;
          Body.applyForce(body, body.position, {
            x: Math.cos(body.angle) * thrust,
            y: Math.sin(body.angle) * thrust,
          });
        }
      }
    }
    this.applyMutualGravity();
    this.applyClumpCohesion();
    this.clumpGroups.forEach(group => {
      if (!group.rigid) return;
      this.syncRigidClumpImages(group.rigid);
      group.rigid.collectForces();
    });
    this.updatePeriodicNeighborhood();
    Engine.update(this.engine, PHYSICS_STEP);
    this.syncRigidClumps();
    this.applyConstrainedAngularResponse();
    this.updateClumpContacts();
    const contacts = new Set<string>(), seamContacts = new Set<string>();
    for (const pair of this.engine.pairs.list) {
      if (!pair.isActive) continue;
      const a = this.owners.get(pair.collision.parentA.id);
      const b = this.owners.get(pair.collision.parentB.id);
      if (!a && !b) continue;
      const isCentral = (owner: typeof a) => owner && owner.copy.tileX === 0 && owner.copy.tileY === 0;
      if (!isCentral(a) && !isCentral(b)) continue;
      const key = [a?.shape.id ?? "wall", b?.shape.id ?? "wall"].sort().join(":");
      contacts.add(key);
      if (a && b && (a.copy.tileX !== b.copy.tileX || a.copy.tileY !== b.copy.tileY)) seamContacts.add(key);
    }
    this.contacts = contacts.size;
    this.seamContacts = seamContacts.size;
    let wrapped = false;
    let clumpConstraintsNeedRebuild = false;
    // Wrap a fused group as one body. Wrapping each artwork member separately
    // makes its offsets jump, and rebuilding every compound whenever any
    // loose body crosses a seam causes needless geometry churn.
    for (const group of this.clumpGroups.values()) {
      const rigid = group.rigid;
      if (!rigid) continue;
      const velocity = Body.getVelocity(rigid.master);
      const speed = Vector.magnitude(velocity);
      if (speed > 12) Body.setVelocity(rigid.master, Vector.mult(velocity, 12 / speed));
      if (!(this.settings.rotationConstraints ?? []).length) {
        const angular = Body.getAngularVelocity(rigid.master);
        if (Math.abs(angular) > 0.25) {
          Body.setAngularVelocity(rigid.master, Math.sign(angular) * 0.25);
        }
      }
      const x = wrap01(rigid.master.position.x / this.width) * this.width;
      const y = wrap01(rigid.master.position.y / this.height) * this.height;
      const dx = x - rigid.master.position.x, dy = y - rigid.master.position.y;
      if (Math.abs(dx) <= 0.001 && Math.abs(dy) <= 0.001) continue;
      Body.translate(rigid.master, { x: dx, y: dy });
      this.syncRigidClumpImages(rigid);
      rigid.syncMembers();
      for (const id of group.members) {
        this.endpointWrapped(id, dx, dy);
        if (this.drag?.shape.id === id) {
          this.drag.target.x += dx;
          this.drag.target.y += dy;
        }
      }
      wrapped = true;
    }
    for (const shape of this.shapes) {
      const body = shape.master;
      if (this.rigidClumpFor(shape.id)) {
        this.syncCopies(shape);
        continue;
      }
      const velocity = Body.getVelocity(body), speed = Vector.magnitude(velocity);
      // Matter uses discrete contacts, not continuous collision detection.
      // Limit translation/rotation to reduce (not promise to eliminate)
      // tunnelling through thin features during fast throws.
      if (speed > 12) Body.setVelocity(body, Vector.mult(velocity, 12 / speed));
      if (!(this.settings.rotationConstraints ?? []).length) {
        const angular = Body.getAngularVelocity(body);
        if (Math.abs(angular) > 0.25) Body.setAngularVelocity(body, Math.sign(angular) * 0.25);
      }
      if (this.boundary === "toroidal") {
        const x = wrap01(body.position.x / this.width) * this.width;
        const y = wrap01(body.position.y / this.height) * this.height;
        if (Math.abs(x - body.position.x) > 0.001 || Math.abs(y - body.position.y) > 0.001) {
          const dx = x - body.position.x, dy = y - body.position.y;
          Body.translate(body, { x: dx, y: dy });
          this.endpointWrapped(shape.id, dx, dy);
          this.handleClumpWrap(shape.id, dx, dy);
          const groupId = this.clumpByBody.get(shape.id);
          if (groupId !== undefined && !this.clumpGroups.get(groupId)?.rigid) {
            clumpConstraintsNeedRebuild = true;
          }
          if (this.drag?.shape === shape) {
            this.drag.target.x += dx;
            this.drag.target.y += dy;
          }
          wrapped = true;
        }
      }
      this.syncCopies(shape);
    }
    if (wrapped) {
      this.rebindWrappedConnectors();
      if (clumpConstraintsNeedRebuild) this.rebuildClumpConstraints();
      Matter.Pairs.clear(this.engine.pairs);
    }
    for (const connector of this.connectors) syncSolidCopies(connector, this.width, this.height);
  }

  private applyConstrainedAngularResponse() {
    const constraints = this.settings.rotationConstraints ?? [];
    if (!constraints.length) return;
    const stepRatio = PHYSICS_STEP / MATTER_REFERENCE_STEP;
    for (const shape of this.shapes) {
      if (this.rigidClumpFor(shape.id)) continue;
      // Matter's collision solver can produce angular velocity, but no body is
      // integrated at a free angle while a discrete constraint is active.
      const angular = shape.copies.reduce((strongest, copy) => {
        const candidate = Body.getAngularVelocity(copy.body);
        return Math.abs(candidate) > Math.abs(strongest) ? candidate : strongest;
      }, 0);
      const carry = (this.rotationCarry.get(shape.id) ?? 0) + angular * stepRatio;
      const current = shape.master.angle;
      const target = snapRotationAngle(current + carry, constraints);
      const turn = Math.atan2(Math.sin(target - current), Math.cos(target - current));
      if (Math.abs(turn) > 1e-8) {
        Body.setAngle(shape.master, target);
        shape.rotationBaseAngle += turn;
      }
      Body.setAngularVelocity(shape.master, 0);
      this.rotationCarry.set(shape.id, carry - turn);
      this.syncCopies(shape);
    }
  }

  /**
   * Calculate one equal-and-opposite force per pair of real objects. Periodic
   * images receive the accumulated force too, but never count as extra masses.
   */
  private applyMutualGravity() {
    type GravityEntity = {
      body: Matter.Body;
      mass: number;
      size: number;
      gravity: number;
      hasIndividual: boolean;
      groupId?: number;
      rigid?: RigidClump;
      shape?: PhysicalShape;
    };
    const signedStrength = Math.max(-4, Math.min(4, this.settings.mutualGravityStrength));
    const strength = Math.abs(signedStrength);
    if (!this.settings.mutualGravityEnabled || this.shapes.length < 2) return;
    const universalGravity = this.settings.universalObjectGravity ?? 100;
    const entityGravity = (shape: PhysicalShape) =>
      (this.settings.respectIndividualGravity ? shape.objectGravityOverride : null) ?? universalGravity;
    const entities: GravityEntity[] = [];
    const groupedIds = new Set<number>();
    for (const group of this.clumpGroups.values()) {
      if (!group.rigid) continue;
      const members = group.members.map(id => this.findShape(id)).filter((shape): shape is PhysicalShape => !!shape);
      if (members.length !== group.members.length) continue;
      members.forEach(shape => groupedIds.add(shape.id));
      const mass = group.rigid.master.mass;
      const gravity = members.reduce((sum, shape) =>
        sum + entityGravity(shape) * shape.master.mass, 0) / Math.max(1e-9, members.reduce(
        (sum, shape) => sum + shape.master.mass, 0,
      ));
      entities.push({
        body: group.rigid.master,
        mass,
        size: Math.max(
          group.rigid.master.bounds.max.x - group.rigid.master.bounds.min.x,
          group.rigid.master.bounds.max.y - group.rigid.master.bounds.min.y,
        ),
        gravity,
        hasIndividual: this.settings.respectIndividualGravity
          && members.some(shape => shape.objectGravityOverride !== null),
        groupId: group.id,
        rigid: group.rigid,
      });
    }
    for (const shape of this.shapes) {
      if (groupedIds.has(shape.id)) continue;
      entities.push({
        body: shape.master,
        mass: shape.master.mass,
        size: shape.size,
        gravity: entityGravity(shape),
        hasIndividual: this.settings.respectIndividualGravity && shape.objectGravityOverride !== null,
        groupId: this.clumpByBody.get(shape.id),
        shape,
      });
    }
    const count = entities.length;
    if (count < 2) return;

    const forceLength = count * 2;
    if (this.mutualGravityForces.length < forceLength) {
      this.mutualGravityForces = new Float64Array(forceLength);
      this.mutualGravityMaxPairScales = new Float64Array(count);
    }
    this.mutualGravityForces.fill(0, 0, forceLength);
    this.mutualGravityMaxPairScales.fill(0, 0, count);
    const width = this.width;
    const height = this.height;

    for (let i = 0; i < count; i++) {
      const a = entities[i];
      const bodyA = a.body;
      const massA = a.mass;
      if (!(massA > 0) || !Number.isFinite(massA)) continue;
      const gravityA = a.gravity;
      if (gravityA === 0) continue;
      for (let j = i + 1; j < count; j++) {
        const b = entities[j];
        if (a.groupId !== undefined && a.groupId === b.groupId) continue;
        const bodyB = b.body;
        const massB = b.mass;
        if (!(massB > 0) || !Number.isFinite(massB)) continue;
        const gravityB = b.gravity;
        if (gravityB === 0) continue;
        const hasRespectedIndividual = a.hasIndividual || b.hasIndividual;
        // At neutral overall strength, only pairs involving an explicit,
        // respected per-object setting remain active. Universal-only pairs
        // stay still; a custom object's partner receives the equal reaction.
        const pairStrength = strength === 0 ? (hasRespectedIndividual ? 1 : 0) : strength;
        if (pairStrength === 0) continue;
        const pairScale = Math.abs(gravityA * gravityB) / 10_000;

        let dx = bodyB.position.x - bodyA.position.x;
        let dy = bodyB.position.y - bodyA.position.y;
        if (this.boundary === "toroidal") {
          dx -= Math.round(dx / width) * width;
          dy -= Math.round(dy / height) * height;
        }
        const distanceSquared = dx * dx + dy * dy;
        if (distanceSquared < 1e-12) continue;
        const distance = Math.sqrt(distanceSquared);
        const softening = Math.max(12, Math.min(120, (a.size + b.size) * 0.5));
        const softenedDistanceSquared = distanceSquared + softening * softening;
        const denominator = softenedDistanceSquared * Math.sqrt(softenedDistanceSquared);
        const forceMagnitude = Math.min(
          MUTUAL_GRAVITY_G * pairStrength * pairScale * massA * massB * distance / denominator,
          MAX_MUTUAL_GRAVITY_ACCELERATION * pairStrength * pairScale * Math.min(massA, massB),
        );
        const bothRepellers = gravityA < 0 && gravityB < 0;
        const pairIsRepelling = signedStrength < 0 || gravityA < 0 || gravityB < 0;
        const direction = pairIsRepelling
          ? (signedStrength >= 0 && bothRepellers && this.settings.repellersAttractEachOther ? 1 : -1)
          : 1;
        const forceX = dx / distance * forceMagnitude * direction;
        const forceY = dy / distance * forceMagnitude * direction;
        const cappedPairScale = pairStrength * pairScale;
        this.mutualGravityMaxPairScales[i] = Math.max(this.mutualGravityMaxPairScales[i], cappedPairScale);
        this.mutualGravityMaxPairScales[j] = Math.max(this.mutualGravityMaxPairScales[j], cappedPairScale);
        this.mutualGravityForces[i * 2] += forceX;
        this.mutualGravityForces[i * 2 + 1] += forceY;
        this.mutualGravityForces[j * 2] -= forceX;
        this.mutualGravityForces[j * 2 + 1] -= forceY;
      }
    }

    let netForceScale = 1;
    for (let i = 0; i < count; i++) {
      const mass = entities[i].mass;
      const forceX = this.mutualGravityForces[i * 2];
      const forceY = this.mutualGravityForces[i * 2 + 1];
      const magnitude = Math.hypot(forceX, forceY);
      const limit = MAX_MUTUAL_GRAVITY_ACCELERATION * this.mutualGravityMaxPairScales[i] * mass;
      if (magnitude > limit && magnitude > 0) {
        netForceScale = Math.min(netForceScale, limit / magnitude);
      }
    }

    // Scale every body's net force by the same factor. This caps dense
    // clusters without breaking equal-and-opposite momentum across pairs.
    for (let i = 0; i < count; i++) {
      const entity = entities[i];
      const forceX = this.mutualGravityForces[i * 2];
      const forceY = this.mutualGravityForces[i * 2 + 1];
      if (Math.abs(forceX) < 1e-16 && Math.abs(forceY) < 1e-16) continue;
      const force = { x: forceX * netForceScale, y: forceY * netForceScale };
      if (entity.rigid) {
        for (const image of entity.rigid.images) Body.applyForce(image.body, image.body.position, force);
      } else if (entity.shape) {
        for (const { body } of entity.shape.copies) Body.applyForce(body, body.position, force);
      }
    }
  }

  private syncCopies(shape: PhysicalShape) {
    const master = shape.master;
    const velocity = Body.getVelocity(master), angular = Body.getAngularVelocity(master);
    for (const { body, tileX, tileY } of shape.copies) {
      if (body === master) continue;
      Body.setPosition(body, { x: master.position.x + tileX * this.width, y: master.position.y + tileY * this.height });
      if (body.angle !== master.angle) Body.setAngle(body, master.angle);
      Body.setVelocity(body, velocity);
      Body.setAngularVelocity(body, angular);
    }
    if (this.drag) this.updateDragConstraints();
  }

  hit(nx: number, ny: number) {
    const point = { x: nx * this.width, y: ny * this.height };
    // Map a click on the visible silhouette back into the smaller physical
    // footprint. Query.point still respects compound parts and concave cutouts.
    for (const shape of [...this.shapes].reverse()) {
      for (const copy of shape.copies) {
        const collisionPoint = {
          x: copy.body.position.x + (point.x - copy.body.position.x) * shape.collisionScale,
          y: copy.body.position.y + (point.y - copy.body.position.y) * shape.collisionScale,
        };
        if (Query.point([copy.body], collisionPoint).length) return { shape, copy, point };
      }
    }
    return null;
  }
  grab(nx: number, ny: number) {
    this.release();
    this.pointer.clear();
    const hit = this.hit(nx, ny);
    if (hit) {
      // Selecting either endpoint also reveals its spring controls.
      const attached = this.connectors.filter(link => link.bodyAId === hit.shape.id || link.bodyBId === hit.shape.id);
      this.selectedConnectorId = (attached.find(link => link.mode === "spring") ?? attached[0])?.id ?? null;
      return this.startGrab(hit.shape, hit.copy, hit.point);
    }
    const connectorId = this.hitConnector(nx, ny);
    if (connectorId !== null) return this.grabConnector(connectorId, nx, ny);
    this.selectedId = null;
    this.selectedConnectorId = null;
    return false;
  }
  private startGrab(shape: PhysicalShape, copy: Copy, point: Matter.Vector) {
    this.selectedId = shape.id;
    const rigid = this.rigidClumpFor(shape.id);
    if (rigid) {
      const member = rigid.members.find(member => member.shape === shape)!;
      const offset = Vector.rotate(member.local, rigid.master.angle);
      const image = rigid.images.reduce((best, item) => {
        const distance = Math.hypot(item.body.position.x + offset.x - point.x, item.body.position.y + offset.y - point.y);
        const bestDistance = Math.hypot(best.body.position.x + offset.x - point.x, best.body.position.y + offset.y - point.y);
        return distance < bestDistance ? item : best;
      });
      const local = Vector.rotate(Vector.sub(point, image.body.position), -image.body.angle);
      const target = { x: point.x - image.tileX * this.width, y: point.y - image.tileY * this.height };
      const constraints = rigid.images.map(({ body, tileX, tileY }) => Constraint.create({
        bodyB: body, pointB: Vector.rotate(local, body.angle),
        pointA: { x: target.x + tileX * this.width, y: target.y + tileY * this.height },
        length: 0, stiffness: 0.18, damping: 0.12,
      }));
      Composite.add(this.engine.world, constraints);
      this.drag = { shape, local, target, constraints,
        group: this.connectedShapes(shape.id, true), rigidImages: rigid.images };
      return true;
    }
    const relative = Vector.mult(Vector.sub(point, copy.body.position), shape.collisionScale);
    const local = Vector.rotate(relative, -shape.master.angle);
    const target = { x: point.x - copy.tileX * this.width, y: point.y - copy.tileY * this.height };
    const constraints = shape.copies.map(({ body, tileX, tileY }) => Constraint.create({
      bodyB: body,
      pointB: Vector.rotate(local, body.angle),
      pointA: { x: target.x + tileX * this.width, y: target.y + tileY * this.height },
      length: 0, stiffness: 0.18, damping: 0.12,
    }));
    Composite.add(this.engine.world, constraints);
    this.drag = { shape, local, target, constraints, group: this.connectedShapes(shape.id, true) };
    return true;
  }
  private grabConnector(id: number, nx: number, ny: number) {
    const connector = this.connectors.find(item => item.id === id);
    const endpoints = connector && this.connectorEndpoints(connector);
    if (!connector || !endpoints) return false;
    const point = { x: nx * this.width, y: ny * this.height };
    const shapeA = this.shapes.find(shape => shape.id === connector.bodyAId)!;
    const shapeB = this.shapes.find(shape => shape.id === connector.bodyBId)!;
    const distanceTo = (shape: PhysicalShape) => {
      let dx = point.x - shape.master.position.x, dy = point.y - shape.master.position.y;
      if (this.boundary === "toroidal") {
        dx -= Math.round(dx / this.width) * this.width;
        dy -= Math.round(dy / this.height) * this.height;
      }
      return Math.hypot(dx, dy);
    };
    const shape = distanceTo(shapeA) <= distanceTo(shapeB) ? shapeA : shapeB;
    const copy = shape.copies.reduce((nearest, candidate) => {
      const distance = Math.hypot(point.x - candidate.body.position.x, point.y - candidate.body.position.y);
      const previous = Math.hypot(point.x - nearest.body.position.x, point.y - nearest.body.position.y);
      return distance < previous ? candidate : nearest;
    });
    this.selectedConnectorId = id;
    return this.startGrab(shape, copy, point);
  }
  moveGrab(nx: number, ny: number) {
    if (!this.drag) return;
    let x = nx * this.width, y = ny * this.height;
    if (this.boundary === "toroidal") {
      x += Math.round((this.drag.target.x - x) / this.width) * this.width;
      y += Math.round((this.drag.target.y - y) / this.height) * this.height;
    }
    this.drag.target = { x, y };
    if (!this.settings.running) {
      if (this.drag.rigidImages) {
        const rigid = this.rigidClumpFor(this.drag.shape.id);
        if (rigid) {
          const offset = Vector.rotate(this.drag.local, rigid.master.angle);
          Body.setPosition(rigid.master, { x: x - offset.x, y: y - offset.y });
          Body.setVelocity(rigid.master, { x: 0, y: 0 });
          Body.setAngularVelocity(rigid.master, 0);
          this.syncRigidClumps();
          this.updateDragConstraints();
          return;
        }
      }
      const offset = Vector.rotate(this.drag.local, this.drag.shape.master.angle);
      const root = this.drag.shape.master.position;
      const dx = x - offset.x - root.x, dy = y - offset.y - root.y;
      for (const shape of this.drag.group) {
        Body.setPosition(shape.master, { x: shape.master.position.x + dx, y: shape.master.position.y + dy });
        Body.setVelocity(shape.master, { x: 0, y: 0 });
        Body.setAngularVelocity(shape.master, 0);
        if (this.boundary === "toroidal") {
          const wx = wrap01(shape.master.position.x / this.width) * this.width - shape.master.position.x;
          const wy = wrap01(shape.master.position.y / this.height) * this.height - shape.master.position.y;
          if (Math.abs(wx) > .001 || Math.abs(wy) > .001) {
            Body.translate(shape.master, { x: wx, y: wy });
            this.endpointWrapped(shape.id, wx, wy);
            this.handleClumpWrap(shape.id, wx, wy);
            if (shape === this.drag.shape) {
              this.drag.target.x += wx; this.drag.target.y += wy;
            }
          }
        }
        this.syncCopies(shape);
      }
      // Frozen editing keeps struts together but lets springs stretch.
      this.rebuildConnectorConstraints();
      this.rebuildClumpConstraints();
    }
    this.updateDragConstraints();
  }
  private updateDragConstraints() {
    if (!this.drag) return;
    this.drag.constraints.forEach((constraint, i) => {
      const copy = (this.drag!.rigidImages ?? this.drag!.shape.copies)[i];
      constraint.pointA.x = this.drag!.target.x + copy.tileX * this.width;
      constraint.pointA.y = this.drag!.target.y + copy.tileY * this.height;
    });
  }
  release() {
    const draggedRigid = this.drag?.rigidImages
      ? this.rigidClumpFor(this.drag.shape.id) : undefined;
    if (this.drag) Composite.remove(this.engine.world, this.drag.constraints);
    this.drag = null;
    this.pointer.clear();
    if (draggedRigid) this.syncRigidClumpImages(draggedRigid);
  }
  removeSelected() {
    if (this.selectedConnectorId !== null) {
      this.removeConnector(this.selectedConnectorId);
      this.selectedId = null;
      return;
    }
    const index = this.shapes.findIndex((shape) => shape.id === this.selectedId);
    if (index < 0) return;
    this.release();
    const [shape] = this.shapes.splice(index, 1);
    this.dissolveClumpsFor(new Set([shape.id]));
    for (const connector of [...this.connectors]) {
      if (connector.bodyAId === shape.id || connector.bodyBId === shape.id) this.removeConnector(connector.id);
    }
    this.directionOffsets.delete(shape.id);
    this.rotationCarry.delete(shape.id);
    for (const copy of shape.copies) { Composite.remove(this.engine.world, copy.body); this.owners.delete(copy.body.id); }
    this.selectedId = null;
    Matter.Pairs.clear(this.engine.pairs);
    this.rebuildConnectorConstraints();
    this.refreshClumpTargets();
  }
  snapshotScene(): BodySceneSnapshot {
    const selectedIndex = this.shapes.findIndex(shape => shape.id === this.selectedId);
    const allShapes = this.allShapes;
    return {
      selectedIndex: selectedIndex < 0 ? null : selectedIndex,
      activeCount: this.shapes.length,
      objectLimit: this.settings.objectLimit,
      connectorScale: this.settings.connectorScale,
      solidConnectors: this.settings.solidConnectors,
      selectedConnectorId: this.selectedConnectorId,
      items: allShapes.map(shape => ({
        id: shape.id,
        kind: shape.kind,
        selectionKind: shape.selectionKind,
        x: shape.master.position.x / this.width,
        y: shape.master.position.y / this.height,
        vx: shape.master.velocity.x,
        vy: shape.master.velocity.y,
        angle: shape.master.angle,
        angularVelocity: shape.master.angularVelocity,
        color: shape.color,
        assignedColor: shape.assignedColor,
        colorOverride: shape.colorOverride,
        selectedColorOverride: shape.selectedColorOverride,
        directionOffset: this.directionOffsets.get(shape.id),
        directionLevel: shape.directionLevel,
        rotationBaseAngle: shape.rotationBaseAngle,
        sizeScaleOverride: shape.sizeScaleOverride,
        weightScaleOverride: shape.weightScaleOverride,
        opacityOverride: shape.opacityOverride,
        outlineWidthOverride: shape.outlineWidthOverride,
        outlineColorOverride: shape.outlineColorOverride,
        headingWidthOverride: shape.headingWidthOverride,
        headingColorOverride: shape.headingColorOverride,
        showHeadingOverride: shape.showHeadingOverride,
        objectGravityOverride: shape.objectGravityOverride,
        size: shape.size,
        baseSize: shape.baseSize,
        variationScale: shape.variationScale,
        collisionScale: shape.collisionScale,
        chamfer: shape.chamfer,
        baseChamfer: shape.baseChamfer,
        polygonSides: shape.polygonSides,
        curveSettings: shape.curveSettings ? {
          ...shape.curveSettings,
          sourceOutline: shape.curveSettings.sourceOutline?.map(point => ({ ...point })),
        } : null,
        density: shape.master.density,
        baseDensity: shape.baseDensity,
        friction: shape.master.friction,
        restitution: shape.master.restitution,
        frictionAir: shape.master.frictionAir,
      })),
      connectors: this.connectors.flatMap(connector => {
        const bodyAIndex = allShapes.findIndex(shape => shape.id === connector.bodyAId);
        const bodyBIndex = allShapes.findIndex(shape => shape.id === connector.bodyBId);
        return bodyAIndex < 0 || bodyBIndex < 0 ? [] : [{
          id: connector.id, bodyAIndex, bodyBIndex,
          anchorA: { ...connector.anchorA }, anchorB: { ...connector.anchorB },
          mode: connector.mode, restLength: connector.restLength,
          stiffness: connector.stiffness, damping: connector.damping,
          wrapX: connector.wrapX, wrapY: connector.wrapY,
        }];
      }),
    };
  }
  restoreScene(snapshot: BodySceneSnapshot) {
    const originalSettings = {
      ...this.settings,
      objectLimit: snapshot.objectLimit ?? this.settings.objectLimit,
      connectorScale: snapshot.connectorScale ?? this.settings.connectorScale,
      solidConnectors: snapshot.solidConnectors ?? this.settings.solidConnectors,
    };
    this.clear();
    try {
      this.settings = { ...originalSettings, objectLimit: BODY_LIMIT };
      for (const item of snapshot.items) {
        this.settings = {
          ...this.settings, size: item.baseSize, sizeScale: 1, chamfer: item.baseChamfer,
          polygonSides: item.polygonSides, color: item.color,
          density: item.baseDensity ?? item.density / this.settings.weightScale,
          friction: item.friction, bounce: item.restitution, airDrag: item.frictionAir,
        };
        const shape = this.add(item.selectionKind ?? item.kind, item.x, item.y, undefined, 1, item.id, {
          skipFitCheck: true, curveSettings: item.curveSettings ?? null,
        });
        if (!shape) continue;
        if (item.directionOffset !== undefined) this.directionOffsets.set(shape.id, item.directionOffset);
        shape.directionLevel = item.directionLevel ?? this.settings.directionRandomization ?? 0;
        shape.rotationBaseAngle = item.rotationBaseAngle
          ?? item.angle - (item.directionOffset ?? this.directionOffsets.get(shape.id) ?? 0) * shape.directionLevel / 100;
        shape.sizeScaleOverride = item.sizeScaleOverride ?? 1;
        shape.weightScaleOverride = item.weightScaleOverride ?? 1;
        shape.opacityOverride = item.opacityOverride ?? null;
        shape.outlineWidthOverride = item.outlineWidthOverride ?? null;
        shape.outlineColorOverride = item.outlineColorOverride ?? null;
        shape.headingWidthOverride = item.headingWidthOverride ?? null;
        shape.headingColorOverride = item.headingColorOverride ?? null;
        shape.showHeadingOverride = item.showHeadingOverride ?? null;
        shape.objectGravityOverride = item.objectGravityOverride ?? null;
        const scale = item.size / item.baseSize * item.collisionScale / shape.collisionScale;
        if (Math.abs(scale - 1) > 1e-10) for (const copy of shape.copies) scaleBody(copy.body, scale);
        shape.size = item.size;
        shape.baseSize = item.baseSize;
        shape.variationScale = item.variationScale;
        shape.collisionScale = item.collisionScale;
        shape.chamfer = item.chamfer;
        shape.baseChamfer = item.baseChamfer;
        shape.baseDensity = item.baseDensity ?? item.density / this.settings.weightScale;
        shape.polygonSides = item.polygonSides;
        shape.assignedColor = item.assignedColor ?? item.color;
        shape.colorOverride = item.colorOverride ?? null;
        shape.selectedColorOverride = item.selectedColorOverride ?? null;
        shape.color = this.displayColor(shape);
        Body.setPosition(shape.master, { x: item.x * this.width, y: item.y * this.height });
        for (const { body } of shape.copies) Body.setDensity(body, shape.baseDensity * this.settings.weightScale * shape.weightScaleOverride);
        if (this.boundary === "walls") this.confineToWalls(shape.master);
        const restoredAngle = snapRotationAngle(item.angle, this.settings.rotationConstraints ?? []);
        Body.setAngle(shape.master, restoredAngle);
        Body.setVelocity(shape.master, { x: item.vx, y: item.vy });
        Body.setAngularVelocity(
          shape.master,
          (this.settings.rotationConstraints ?? []).length ? 0 : item.angularVelocity,
        );
        const angleCorrection = Math.atan2(
          Math.sin(restoredAngle - item.angle),
          Math.cos(restoredAngle - item.angle),
        );
        if ((this.settings.rotationConstraints ?? []).length && Math.abs(angleCorrection) > 1e-8) {
          const offset = this.directionOffsets.get(shape.id) ?? 0;
          shape.rotationBaseAngle = restoredAngle - offset * shape.directionLevel / 100;
        }
        this.syncCopies(shape);
        this.ensureCopies(shape);
      }
      this.selectedId = snapshot.selectedIndex === null ? null : this.shapes[snapshot.selectedIndex]?.id ?? null;
    } finally {
      this.settings = originalSettings;
    }
    this.connectors.length = 0;
    for (const item of snapshot.connectors ?? []) {
      const bodyA = snapshot.items[item.bodyAIndex];
      const bodyB = snapshot.items[item.bodyBIndex];
      if (!bodyA || !bodyB) continue;
      const bodyAId = bodyA.id ?? this.shapes[item.bodyAIndex]?.id;
      const bodyBId = bodyB.id ?? this.shapes[item.bodyBIndex]?.id;
      if (bodyAId === undefined || bodyBId === undefined) continue;
      this.connectors.push({
        ...item, bodyAId, bodyBId, constraints: [], solidParts: [], solidConstraints: [],
        wrapX: item.wrapX ?? 0, wrapY: item.wrapY ?? 0,
      });
      this.nextConnectorId = Math.max(this.nextConnectorId, item.id + 1);
    }
    this.selectedConnectorId = snapshot.selectedConnectorId ?? null;
    this.setActiveCount(snapshot.activeCount ?? Math.min(snapshot.items.length, originalSettings.objectLimit));
    this.rebuildConnectorConstraints();
    Matter.Pairs.clear(this.engine.pairs);
    this.contacts = this.seamContacts = 0;
  }
  clear() {
    this.release();
    this.releaseAllClumps();
    this.directionOffsets.clear();
    this.rotationCarry.clear();
    this.shapes.length = 0;
    this.parkedShapes.length = 0;
    for (const connector of this.connectors) {
      Composite.remove(this.engine.world, connector.constraints);
      this.removeSolidConnector(connector);
    }
    this.connectors.length = 0;
    this.selectedId = null;
    this.selectedConnectorId = null;
    this.contacts = this.seamContacts = 0;
    this.rebuildWorld();
  }
  demo() {
    this.clear();
    const old = this.settings;
    this.settings = { ...old, size: 88, chamfer: 16, color: "#f2cc76" };
    const addDemoShape = (kind: BodyKind, x: number, y: number, velocity: Matter.Vector, size: number, color: string) => {
      this.settings = { ...this.settings, size, color };
      const shape = this.add(kind, x, y, velocity);
      if (shape) {
        shape.assignedColor = color;
        shape.color = this.displayColor(shape);
      }
    };
    addDemoShape("circle", 0.035, 0.27, { x: -3.5, y: 0.5 }, 88, "#f2cc76");
    addDemoShape("chamfer", 0.965, 0.27, { x: 3.5, y: -0.5 }, 88, "#82d5df");
    addDemoShape("concave", 0.48, 0.5, { x: 1, y: 1.2 }, 115, "#f49c9e");
    addDemoShape("circle", 0.6, 0.57, { x: -2, y: -0.5 }, 38, "#d2efa2");
    addDemoShape("hexagon", 0.7, 0.78, { x: -1, y: 1.8 }, 38, "#d2efa2");
    this.settings = old;
    this.selectedId = null;
  }
  dispose() {
    this.release();
    Composite.clear(this.engine.world, false);
    Engine.clear(this.engine);
  }
}

// Geometry already owns a reusable SVG outline. Cache the browser path rather
// than rebuilding dozens of Bézier commands for every moving copy every frame.
const renderedCurvePaths = new WeakMap<CurveGeometry, Path2D>();
function renderedCurvePath(geometry: CurveGeometry) {
  if (typeof Path2D === "undefined") return null;
  let path = renderedCurvePaths.get(geometry);
  if (!path) {
    path = new Path2D(geometry.path);
    renderedCurvePaths.set(geometry, path);
  }
  return path;
}

export function drawPhysics(
  ctx: CanvasRenderingContext2D,
  physics: BodyPhysics,
  width: number,
  height: number,
  showCollisionOutlines = false,
  showSelectionOutline = true,
  styleScale = 1,
  fastPreview = false,
) {
  const scale = height / physics.height;
  ctx.save();
  ctx.scale(width / physics.width, scale);
  ctx.lineJoin = "round";
  for (const connector of physics.connectors) {
    const endpoints = physics.connectorEndpoints(connector);
    if (!endpoints) continue;
    const dx = endpoints.b.x - endpoints.a.x, dy = endpoints.b.y - endpoints.a.y;
    const length = Math.hypot(dx, dy);
    if (length < 0.5) continue;
    const nx = -dy / length, ny = dx / length;
    const thickness = Math.max(0, connector.mode === "strut" ? 14 : 8) * physics.settings.connectorScale;
    if (thickness <= 0) continue;
    const selected = showSelectionOutline && connector.id === physics.selectedConnectorId;
    if (connector.mode === "strut" && connector.solidParts.length) {
      // Render the actual collision bar, not a separate approximation of it.
      for (const { body } of connector.solidParts) {
        ctx.beginPath();
        body.vertices.forEach((point, index) => index ? ctx.lineTo(point.x, point.y) : ctx.moveTo(point.x, point.y));
        ctx.closePath();
        ctx.fillStyle = selected ? "#dc8c4b" : "#789995";
        ctx.fill();
        ctx.strokeStyle = selected ? "#713e26" : "#31585b";
        ctx.lineWidth = Math.max(1.5, styleScale / scale);
        ctx.stroke();
      }
      continue;
    }
    const centerPath = physics.connectorPath(connector);
    const minX = Math.min(...centerPath.map(point => point.x)) - thickness * 2;
    const maxX = Math.max(...centerPath.map(point => point.x)) + thickness * 2;
    const minY = Math.min(...centerPath.map(point => point.y)) - thickness * 2;
    const maxY = Math.max(...centerPath.map(point => point.y)) + thickness * 2;
    const xShifts = physics.boundary === "toroidal"
      ? Array.from({ length: Math.ceil(maxX / physics.width) - Math.floor(minX / physics.width) + 3 },
        (_, i) => i - Math.ceil(maxX / physics.width) - 1) : [0];
    const yShifts = physics.boundary === "toroidal"
      ? Array.from({ length: Math.ceil(maxY / physics.height) - Math.floor(minY / physics.height) + 3 },
        (_, i) => i - Math.ceil(maxY / physics.height) - 1) : [0];
    for (const tileX of xShifts) for (const tileY of yShifts) {
      const ax = endpoints.a.x + tileX * physics.width;
      const ay = endpoints.a.y + tileY * physics.height;
      const bx = ax + dx, by = ay + dy;
      if (connector.mode === "strut") {
        const half = thickness / 2;
        ctx.beginPath();
        ctx.moveTo(ax + nx * half, ay + ny * half);
        ctx.lineTo(bx + nx * half, by + ny * half);
        ctx.lineTo(bx - nx * half, by - ny * half);
        ctx.lineTo(ax - nx * half, ay - ny * half);
        ctx.closePath();
        ctx.fillStyle = selected ? "#dc8c4b" : "#789995";
        ctx.fill();
        ctx.strokeStyle = selected ? "#713e26" : "#31585b";
        ctx.lineWidth = Math.max(1.5, styleScale / scale);
        ctx.stroke();
      } else {
        const turns = Math.max(4, Math.min(32, Math.round(connector.restLength / 22)));
        ctx.beginPath();
        ctx.moveTo(ax, ay);
        const solidCenters = connector.solidParts.filter(part => !part.tileX && !part.tileY)
          .map(part => ({ x: part.body.position.x + tileX * physics.width, y: part.body.position.y + tileY * physics.height }));
        const path = [{ x: ax, y: ay }, ...solidCenters, { x: bx, y: by }];
        let sign = 1;
        for (let p = 1; p < path.length; p++) {
          const start = path[p - 1], end = path[p];
          const sx = end.x - start.x, sy = end.y - start.y;
          const segmentLength = Math.hypot(sx, sy);
          const steps = Math.max(2, Math.round(segmentLength / length * turns * 2));
          for (let index = 1; index <= steps; index++) {
            const t = index / steps;
            const amplitude = (p === path.length - 1 && index === steps) ? 0 : thickness * 1.15 * sign;
            ctx.lineTo(start.x + sx * t - sy / (segmentLength || 1) * amplitude,
              start.y + sy * t + sx / (segmentLength || 1) * amplitude);
            sign *= -1;
          }
        }
        ctx.lineTo(bx, by);
        ctx.strokeStyle = selected ? "#dc8c4b" : "#bf7657";
        ctx.lineWidth = Math.max(1.5, thickness * 0.22);
        ctx.stroke();
      }
    }
  }
  const colorTime = Date.now();
  for (const shape of physics.shapes) {
    ctx.save();
    ctx.globalAlpha *= fastPreview ? 1 : Math.max(0, Math.min(1, (shape.opacityOverride ?? physics.settings.objectOpacity ?? 100) / 100));
    const appearance = physics.clumpAppearance(shape.id, colorTime);
    const tint = (color: string) => appearance
      ? clumpColor(color, appearance.amount, appearance.flashing, appearance.mode, appearance.sizeShade) : color;
    const fillColor = tint(shape.color);
    const outlineWidth = shape.outlineWidthOverride ?? physics.settings.bodyOutlineWidth;
    const outlineColor = tint(shape.outlineColorOverride ?? physics.settings.bodyOutlineColor);
    const headingWidth = shape.headingWidthOverride ?? physics.settings.headingMarkerWidth;
    const headingColor = tint(shape.headingColorOverride ?? physics.settings.headingMarkerColor);
    const showHeading = shape.showHeadingOverride ?? physics.settings.showHeadingMarkers;
    const preserveSolidColor = shape.selectedColorOverride !== null
      || shape.colorOverride !== null || physics.settings.universalColorOverride;
    const useGradient = !fastPreview && physics.settings.directionalGradient && !preserveSolidColor;
    const gradientColors = (!useGradient ? [] : physics.settings.objectColorMode === "palette"
      ? physics.settings.paletteColors
      : monochromeGradientStops(shape.color)).map(tint);
    for (const { body } of shape.copies) {
      const displayScale = 1 / shape.collisionScale;
      const visibleBounds = {
        min: {
          x: body.position.x + (body.bounds.min.x - body.position.x) * displayScale,
          y: body.position.y + (body.bounds.min.y - body.position.y) * displayScale,
        },
        max: {
          x: body.position.x + (body.bounds.max.x - body.position.x) * displayScale,
          y: body.position.y + (body.bounds.max.y - body.position.y) * displayScale,
        },
      };
      if (visibleBounds.max.x < 0 || visibleBounds.max.y < 0 || visibleBounds.min.x > physics.width || visibleBounds.min.y > physics.height) continue;
      const parts = body.parts.length > 1 ? body.parts.slice(1) : [body];
      const visualVertex = (vertex: Matter.Vector) => ({
        x: body.position.x + (vertex.x - body.position.x) * displayScale,
        y: body.position.y + (vertex.y - body.position.y) * displayScale,
      });
      ctx.strokeStyle = outlineColor;
      ctx.lineWidth = outlineWidth * styleScale / scale;
      if (shape.curveSettings) {
        const source = shape.curveSettings.sourceOutline
          ?? getBezierSourceOutline(shape.kind, shape.polygonSides, shape.baseChamfer / shape.baseSize);
        const geometry = getCurveGeometry(shape.kind, source, shape.curveSettings);
        const cos = Math.cos(body.angle), sin = Math.sin(body.angle);
        const size = shape.size * Math.sqrt(Math.PI / 4);
        const gradientPoints = useGradient ? geometry.outline.map(point => ({
          x: body.position.x + (point.x * cos - point.y * sin) * size,
          y: body.position.y + (point.x * sin + point.y * cos) * size,
        })) : [];
        const fill = useGradient
          ? directionalPaletteGradient(ctx, gradientColors, gradientPoints, body.position, body.angle)
          : null;
        ctx.fillStyle = fill ?? fillColor;
        const path = renderedCurvePath(geometry);
        if (path) {
          ctx.save();
          ctx.translate(body.position.x, body.position.y);
          ctx.rotate(body.angle);
          ctx.scale(size, size);
          ctx.lineWidth /= size;
          ctx.fill(path);
          if (outlineWidth > 0) ctx.stroke(path);
          ctx.restore();
        } else {
          traceCurve(ctx, geometry.outline, shape.curveSettings.polygonized, point => ({
            x: body.position.x + (point.x * cos - point.y * sin) * size,
            y: body.position.y + (point.x * sin + point.y * cos) * size,
          }));
          ctx.fill();
          if (outlineWidth > 0) ctx.stroke();
        }
      } else {
        const gradientPoints = useGradient ? parts.flatMap(part => part.vertices.map(visualVertex)) : [];
        const direction = body.angle;
        const isUnmodifiedCircle = shape.kind === "circle" && !shape.curveSettings;
        const gradient = useGradient && isUnmodifiedCircle
          ? (() => {
            const radius = shape.size / 2;
            const axisX = Math.cos(direction), axisY = Math.sin(direction);
            const circleEnds = [
              { x: body.position.x - axisX * radius, y: body.position.y - axisY * radius },
              { x: body.position.x + axisX * radius, y: body.position.y + axisY * radius },
            ];
            return directionalPaletteGradient(ctx, gradientColors, circleEnds, body.position, direction);
          })()
          : useGradient
            ? directionalPaletteGradient(ctx, gradientColors, gradientPoints, body.position, direction)
            : null;
        ctx.fillStyle = gradient ?? fillColor;
        for (const part of parts) {
          ctx.beginPath();
          part.vertices.forEach((vertex, i) => {
            const visible = visualVertex(vertex);
            i === 0 ? ctx.moveTo(visible.x, visible.y) : ctx.lineTo(visible.x, visible.y);
          });
          ctx.closePath();
          ctx.fill();
          if (outlineWidth > 0) {
            // Only exposed compound edges: no decomposition lines through the L.
            ctx.beginPath();
            part.vertices.forEach((vertex, i) => {
              const next = part.vertices[(i + 1) % part.vertices.length];
              if (!(vertex as Matter.Vertex).isInternal) {
                const from = visualVertex(vertex), to = visualVertex(next);
                ctx.moveTo(from.x, from.y);
                ctx.lineTo(to.x, to.y);
              }
            });
            ctx.stroke();
          }
        }
      }
      if (physics.settings.showCollisionFill && shape.collisionScale < 0.999) {
        ctx.save();
        ctx.fillStyle = tint(collisionFillColor(
          shape.color, physics.settings.collisionFillMode, physics.settings.collisionCustomFillColor,
        ));
        for (const part of parts) {
          ctx.beginPath();
          part.vertices.forEach((vertex, i) => i === 0 ? ctx.moveTo(vertex.x, vertex.y) : ctx.lineTo(vertex.x, vertex.y));
          ctx.closePath();
          ctx.fill();
        }
        ctx.restore();
      }
      if (physics.settings.showDecorativeInnerFill && physics.settings.decorativeInnerSize > 0) {
        const insetScale = Math.max(0, Math.min(100, physics.settings.decorativeInnerSize)) / 100;
        ctx.save();
        ctx.globalAlpha *= Math.max(0, Math.min(100, physics.settings.decorativeInnerOpacity)) / 100;
        ctx.fillStyle = tint(decorativeInnerFillColor(shape.color, physics.settings.decorativeInnerFillMode));
        if (shape.curveSettings) {
          const source = shape.curveSettings.sourceOutline
            ?? getBezierSourceOutline(shape.kind, shape.polygonSides, shape.baseChamfer / shape.baseSize);
          const geometry = getCurveGeometry(shape.kind, source, shape.curveSettings);
          const size = shape.size * Math.sqrt(Math.PI / 4);
          const path = renderedCurvePath(geometry);
          if (path) {
            ctx.translate(body.position.x, body.position.y);
            ctx.rotate(body.angle);
            ctx.scale(size, size);
            ctx.clip(path);
            ctx.scale(insetScale, insetScale);
            ctx.fill(path);
          } else {
            const cos = Math.cos(body.angle), sin = Math.sin(body.angle);
            const traceVisibleCurve = (factor: number) => traceCurve(
              ctx, geometry.outline, shape.curveSettings!.polygonized,
              point => ({
                x: body.position.x + (point.x * cos - point.y * sin) * size * factor,
                y: body.position.y + (point.x * sin + point.y * cos) * size * factor,
              }),
            );
            traceVisibleCurve(1);
            ctx.clip();
            traceVisibleCurve(insetScale);
            ctx.fill();
          }
        } else {
          ctx.beginPath();
          for (const part of parts) {
            part.vertices.forEach((vertex, index) => {
              const visible = visualVertex(vertex);
              index === 0
                ? ctx.moveTo(visible.x, visible.y)
                : ctx.lineTo(visible.x, visible.y);
            });
            ctx.closePath();
          }
          ctx.clip();
          ctx.beginPath();
          for (const part of parts) {
            part.vertices.forEach((vertex, index) => {
              const visible = visualVertex(vertex);
              const inset = {
                x: body.position.x + (visible.x - body.position.x) * insetScale,
                y: body.position.y + (visible.y - body.position.y) * insetScale,
              };
              index === 0 ? ctx.moveTo(inset.x, inset.y) : ctx.lineTo(inset.x, inset.y);
            });
            ctx.closePath();
          }
          ctx.fill();
        }
        ctx.restore();
      }
      if (showCollisionOutlines && shape.collisionScale < 0.999) {
        ctx.save();
        ctx.strokeStyle = "#20e6d2";
        ctx.lineWidth = 2 / scale;
        ctx.setLineDash([7 / scale, 5 / scale]);
        for (const part of parts) {
          ctx.beginPath();
          part.vertices.forEach((vertex, i) => i === 0 ? ctx.moveTo(vertex.x, vertex.y) : ctx.lineTo(vertex.x, vertex.y));
          ctx.closePath();
          ctx.stroke();
        }
        ctx.restore();
      }
      if (showHeading && headingWidth > 0) {
        const markerLength = shape.size * 0.25;
        const tipX = body.position.x + Math.cos(body.angle) * markerLength;
        const tipY = body.position.y + Math.sin(body.angle) * markerLength;
        const headLength = Math.min(markerLength * 0.4, Math.max(4, shape.size * 0.07));
        ctx.strokeStyle = headingColor;
        ctx.lineWidth = headingWidth * styleScale / scale;
        ctx.beginPath();
        ctx.moveTo(body.position.x, body.position.y);
        ctx.lineTo(tipX, tipY);
        ctx.moveTo(tipX, tipY);
        ctx.lineTo(tipX - Math.cos(body.angle - 0.55) * headLength, tipY - Math.sin(body.angle - 0.55) * headLength);
        ctx.moveTo(tipX, tipY);
        ctx.lineTo(tipX - Math.cos(body.angle + 0.55) * headLength, tipY - Math.sin(body.angle + 0.55) * headLength);
        ctx.stroke();
      }
      if (showSelectionOutline && shape.id === physics.selectedId) {
        ctx.strokeStyle = "#ffffff";
        ctx.lineWidth = 1.5 / scale;
        ctx.setLineDash([3 / scale, 3 / scale]);
        ctx.strokeRect(visibleBounds.min.x - 4, visibleBounds.min.y - 4, visibleBounds.max.x - visibleBounds.min.x + 8, visibleBounds.max.y - visibleBounds.min.y + 8);
        ctx.setLineDash([]);
        ctx.strokeStyle = outlineColor;
      }
    }
    ctx.restore();
  }
  ctx.restore();
}
