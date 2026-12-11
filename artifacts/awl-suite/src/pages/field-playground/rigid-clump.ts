import Matter from "matter-js";
import earcut from "earcut";
import polygonClipping from "polygon-clipping";
import decomp from "poly-decomp";
import type { Pair, Polygon, Ring } from "polygon-clipping";
import type { PhysicalShape } from "./body-physics";

type Image = { body: Matter.Body; tileX: number; tileY: number };
type Member = {
  shape: PhysicalShape;
  local: Matter.Vector;
  angle: number;
};
export type RigidClumpSeed = { polygons: Polygon[]; memberIds: number[] };

const OUTLINE_SIMPLIFY_TOLERANCE = 0.65;
type Point2 = [number, number];
const CLUMP_UNION_RETRY_GRIDS = [0.001, 0.01] as const;
const MAX_UNION_INPUT_VERTICES = 1500;
const MAX_CLUMP_INPUT_VERTICES = 16000;
const MAX_CLUMP_CONVEX_PARTS = 512;

function normalizedUnionInput(polygons: Polygon[], grid: number): Polygon[] {
  const minEdge = grid > 0 ? grid * 0.51 : 1e-7;
  const minEdgeSquared = minEdge * minEdge;
  const normalizeRing = (source: Ring): Ring | null => {
    const input = source.length > 1
      && Math.hypot(source[0][0] - source[source.length - 1][0], source[0][1] - source[source.length - 1][1]) < minEdge
      ? source.slice(0, -1) : source;
    const points: Ring = [];
    for (const point of input) {
      if (!Number.isFinite(point[0]) || !Number.isFinite(point[1])) continue;
      const snapped: Pair = grid > 0
        ? [Math.round(point[0] / grid) * grid, Math.round(point[1] / grid) * grid]
        : [point[0], point[1]];
      const previous = points[points.length - 1];
      if (!previous || (snapped[0] - previous[0]) ** 2 + (snapped[1] - previous[1]) ** 2 > minEdgeSquared) {
        points.push(snapped);
      }
    }
    if (points.length > 1
      && (points[0][0] - points[points.length - 1][0]) ** 2
        + (points[0][1] - points[points.length - 1][1]) ** 2 <= minEdgeSquared) {
      points.pop();
    }
    if (points.length < 3) return null;
    let twiceArea = 0;
    for (let index = 0; index < points.length; index++) {
      const a = points[index], b = points[(index + 1) % points.length];
      twiceArea += a[0] * b[1] - b[0] * a[1];
    }
    if (!Number.isFinite(twiceArea) || Math.abs(twiceArea) < 1e-8) return null;
    points.push([points[0][0], points[0][1]]);
    return points;
  };

  return polygons.flatMap(polygon => {
    const rings = polygon.map(normalizeRing).filter((ring): ring is Ring => ring !== null);
    return rings.length ? [rings] : [];
  });
}

function unionAll(polygons: Polygon[], union: typeof polygonClipping.union): Polygon[] {
  if (polygons.length === 1) return [polygons[0]];
  return union(polygons[0], ...polygons.slice(1));
}

function unionBalanced(polygons: Polygon[], union: typeof polygonClipping.union): Polygon[] {
  let level = polygons.map(polygon => [polygon] as Polygon[]);
  while (level.length > 1) {
    const next: Polygon[][] = [];
    for (let index = 0; index < level.length; index += 2) {
      next.push(index + 1 < level.length
        ? union(level[index], level[index + 1])
        : level[index]);
    }
    level = next;
  }
  return level[0] ?? [];
}

/**
 * Curved Matter bodies can contain near-duplicate vertices; the clipping
 * sweep-line occasionally loses a segment while unioning a large contact
 * patch. Retry with tiny coordinate snapping and a balanced union, then keep
 * the valid constituent outlines as one rigid compound rather than crashing.
 */
export function fuseClumpPolygons(
  polygons: Polygon[],
  union: typeof polygonClipping.union = polygonClipping.union,
) {
  const cleaned = normalizedUnionInput(polygons, 0);
  if (!cleaned.length) throw new Error("Cannot fuse a clump without valid collision polygons.");
  let lastError: unknown;
  try {
    return { polygons: unionAll(cleaned, union), usedFallback: false, failureReason: undefined };
  } catch (error) {
    lastError = error;
  }

  for (const grid of CLUMP_UNION_RETRY_GRIDS) {
    const snapped = normalizedUnionInput(cleaned, grid);
    if (!snapped.length) continue;
    try {
      return { polygons: unionAll(snapped, union), usedFallback: false, failureReason: undefined };
    } catch (error) {
      lastError = error;
    }
    try {
      return { polygons: unionBalanced(snapped, union), usedFallback: false, failureReason: undefined };
    } catch (error) {
      lastError = error;
    }
  }

  const fallback = normalizedUnionInput(cleaned, CLUMP_UNION_RETRY_GRIDS[1]);
  if (!fallback.length) throw lastError instanceof Error ? lastError : new Error("Could not build clump collision geometry.");
  return {
    polygons: fallback,
    usedFallback: true,
    failureReason: lastError instanceof Error ? lastError.message : "unknown polygon-union error",
  };
}

function pointKey([x, y]: Point2) {
  return `${x.toFixed(5)},${y.toFixed(5)}`;
}

function mergeConvexPolygons(a: Point2[], b: Point2[]) {
  const directedEdgeKey = (start: Point2, end: Point2) => `${pointKey(start)}>${pointKey(end)}`;
  const edgesA = new Map<string, number>();
  a.forEach((point, index) => edgesA.set(directedEdgeKey(point, a[(index + 1) % a.length]), index));
  let shared: { aIndex: number; bIndex: number } | null = null;
  for (let bIndex = 0; bIndex < b.length; bIndex++) {
    const start = b[bIndex], end = b[(bIndex + 1) % b.length];
    const aIndex = edgesA.get(directedEdgeKey(end, start));
    if (aIndex !== undefined) {
      shared = { aIndex, bIndex };
      break;
    }
  }
  if (!shared) return null;

  const boundary: Point2[] = [];
  const appendPath = (polygon: Point2[], startIndex: number, endIndex: number) => {
    let index = startIndex;
    boundary.push(polygon[index]);
    while (index !== endIndex) {
      index = (index + 1) % polygon.length;
      boundary.push(polygon[index]);
    }
  };
  const aStart = (shared.aIndex + 1) % a.length;
  const aEnd = shared.aIndex;
  const bStart = (shared.bIndex + 1) % b.length;
  const bEnd = shared.bIndex;
  appendPath(a, aStart, aEnd);
  appendPath(b, bStart, bEnd);
  boundary.pop();
  const clean = boundary.filter((point, index) =>
    pointKey(point) !== pointKey(boundary[(index + boundary.length - 1) % boundary.length]),
  );
  if (clean.length < 3) return null;
  let turn = 0;
  for (let index = 0; index < clean.length; index++) {
    const p = clean[index], q = clean[(index + 1) % clean.length], r = clean[(index + 2) % clean.length];
    const cross = (q[0] - p[0]) * (r[1] - q[1]) - (q[1] - p[1]) * (r[0] - q[0]);
    if (Math.abs(cross) < 1e-7) continue;
    const nextTurn = Math.sign(cross);
    if (turn && turn !== nextTurn) return null;
    turn = nextTurn;
  }
  return turn ? clean : null;
}

/** Merge adjacent earcut triangles only when their union is still convex. */
function mergeAdjacentConvexPolygons(input: Point2[][]) {
  const polygons = new Map<number, Point2[]>();
  const edges = new Map<string, Set<number>>();
  const queue: string[] = [];
  let nextId = 0;
  const add = (polygon: Point2[]) => {
    const id = nextId++;
    polygons.set(id, polygon);
    polygon.forEach((point, index) => {
      const next = polygon[(index + 1) % polygon.length];
      const keys = [pointKey(point), pointKey(next)].sort();
      const key = `${keys[0]}|${keys[1]}`;
      const owners = edges.get(key) ?? new Set<number>();
      owners.add(id);
      edges.set(key, owners);
      if (owners.size === 2) queue.push(key);
    });
  };
  const remove = (id: number, polygon: Point2[]) => {
    polygon.forEach((point, index) => {
      const next = polygon[(index + 1) % polygon.length];
      const keys = [pointKey(point), pointKey(next)].sort();
      const key = `${keys[0]}|${keys[1]}`;
      const owners = edges.get(key);
      owners?.delete(id);
      if (!owners?.size) edges.delete(key);
    });
    polygons.delete(id);
  };
  input.forEach(add);
  for (let cursor = 0; cursor < queue.length; cursor++) {
    const owners = Array.from(edges.get(queue[cursor]) ?? []);
    if (owners.length !== 2) continue;
    const [aId, bId] = owners;
    const a = polygons.get(aId), b = polygons.get(bId);
    if (!a || !b) continue;
    const merged = mergeConvexPolygons(a, b);
    if (!merged) continue;
    remove(aId, a);
    remove(bId, b);
    add(merged);
  }
  return Array.from(polygons.values());
}

function distanceToSegment(point: polygonClipping.Pair, a: polygonClipping.Pair, b: polygonClipping.Pair) {
  const dx = b[0] - a[0], dy = b[1] - a[1];
  const denominator = dx * dx + dy * dy;
  const t = denominator ? Math.max(0, Math.min(1, ((point[0] - a[0]) * dx + (point[1] - a[1]) * dy) / denominator)) : 0;
  return Math.hypot(point[0] - (a[0] + dx * t), point[1] - (a[1] + dy * t));
}

/** Simplify dense curved source outlines by less than one world pixel before union. */
function simplifyConvexRing(ring: polygonClipping.Ring): polygonClipping.Ring {
  const points = ring.length > 1 && ring[0][0] === ring[ring.length - 1][0]
    && ring[0][1] === ring[ring.length - 1][1] ? ring.slice(0, -1) : [...ring];
  let changed = true;
  while (changed && points.length > 3) {
    changed = false;
    for (let index = 0; index < points.length && points.length > 3; index++) {
      const previous = points[(index + points.length - 1) % points.length];
      const current = points[index];
      const next = points[(index + 1) % points.length];
      if (distanceToSegment(current, previous, next) <= OUTLINE_SIMPLIFY_TOLERANCE) {
        points.splice(index, 1);
        changed = true;
        index--;
      }
    }
  }
  return points;
}

/**
 * One dynamic compound, with independent artwork bodies that are NOT in the
 * solver. Convex collision pieces are cloned at their existing world positions:
 * no hull replacement, centering of individual pieces, springs, or compaction.
 */
export class RigidClump {
  readonly images: Image[] = [];
  readonly members: Member[] = [];
  readonly outlineFusionFallback: boolean;
  readonly outlineFusionFallbackReason?: string;
  private readonly convexParts: Matter.Body[];
  private readonly category: number;
  get master() { return this.images[0].body; }

  constructor(
    members: Array<{ shape: PhysicalShape; x: number; y: number }>,
    readonly width: number,
    readonly height: number,
    readonly toroidal: boolean,
    category: number,
    seeds: RigidClumpSeed[] = [],
  ) {
    this.category = category;
    const memberPolygons: Polygon[] = [];
    const seededMembers = new Set<number>();
    for (const seed of seeds) {
      memberPolygons.push(...seed.polygons);
      seed.memberIds.forEach(id => seededMembers.add(id));
    }
    let mass = 0, vx = 0, vy = 0;
    for (const { shape, x, y } of members) {
      const source = shape.master;
      const dx = x - source.position.x, dy = y - source.position.y;
      const velocity = Matter.Body.getVelocity(source);
      mass += source.mass;
      vx += velocity.x * source.mass; vy += velocity.y * source.mass;
      if (seededMembers.has(shape.id)) continue;
      for (const part of source.parts.length > 1 ? source.parts.slice(1) : [source]) {
        const ring: Ring = simplifyConvexRing(part.vertices.map(vertex => [vertex.x + dx, vertex.y + dy]));
        if (ring.length >= 3) {
          ring.push([...ring[0]] as Pair);
          memberPolygons.push([ring]);
        }
      }
    }
    if (!memberPolygons.length) throw new Error("Cannot build a clump without collision outlines.");
    const inputVertices = memberPolygons.reduce(
      (total, polygon) => total + polygon.reduce((sum, ring) => sum + ring.length, 0),
      0,
    );
    if (inputVertices > MAX_CLUMP_INPUT_VERTICES) {
      throw new Error(`Clump collision outline is too complex (${inputVertices} vertices).`);
    }
    // Polygon union is the expensive part of rebuilding a large clump. For
    // unusually detailed groups, retain the same member outlines in one
    // compound collider instead of making the browser run a huge union.
    const fusion = inputVertices > MAX_UNION_INPUT_VERTICES
      ? {
        polygons: normalizedUnionInput(memberPolygons, 0),
        usedFallback: true,
        failureReason: `Skipped outline union at ${inputVertices} vertices to protect responsiveness.`,
      }
      // Fuse member contours so another body sees the real group boundary
      // rather than slipping through hairline gaps between separate colliders.
      : fuseClumpPolygons(memberPolygons);
    const fused = fusion.polygons;
    this.outlineFusionFallback = fusion.usedFallback;
    this.outlineFusionFallbackReason = fusion.failureReason;
    if (fusion.usedFallback) {
      console.warn(`Clump outline union fallback: ${fusion.failureReason ?? "keeping member outlines in one compound."}`);
    }
    const first = members[0].shape.master;
    const parts: Matter.Body[] = [];
    for (const polygon of fused) {
      const outer = polygon[0];
      const openOuter = outer.length > 1
        && outer[0][0] === outer[outer.length - 1][0]
        && outer[0][1] === outer[outer.length - 1][1]
        ? outer.slice(0, -1) : outer;
      if (polygon.length === 1 && openOuter.length >= 3 && openOuter.length <= 32) {
        const simple: number[][] = openOuter.map(([x, y]) => [x, y]);
        decomp.makeCCW(simple);
        const convexChunks = decomp.quickDecomp(simple);
        for (const chunk of convexChunks) {
          if (parts.length >= MAX_CLUMP_CONVEX_PARTS) {
            throw new Error(`Clump collision outline exceeds the ${MAX_CLUMP_CONVEX_PARTS}-piece safety limit.`);
          }
          const vertices = chunk.map(([x, y]) => ({ x, y }));
          const center = vertices.reduce((sum, vertex) => ({
            x: sum.x + vertex.x / vertices.length,
            y: sum.y + vertex.y / vertices.length,
          }), { x: 0, y: 0 });
          parts.push(Matter.Body.create({
            position: center, vertices, density: first.density, friction: first.friction,
            frictionAir: first.frictionAir, restitution: first.restitution, slop: first.slop,
          }));
        }
        continue;
      }
      const flat: number[] = [];
      const holes: number[] = [];
      for (let ringIndex = 0; ringIndex < polygon.length; ringIndex++) {
        const ring = polygon[ringIndex];
        const open = ring.length > 1
          && ring[0][0] === ring[ring.length - 1][0]
          && ring[0][1] === ring[ring.length - 1][1]
          ? ring.slice(0, -1) : ring;
        if (ringIndex > 0) holes.push(flat.length / 2);
        for (const [x, y] of open) flat.push(x, y);
      }
      const triangles = earcut(flat, holes, 2);
      const trianglePolygons: Point2[][] = [];
      for (let index = 0; index < triangles.length; index += 3) {
        const vertices = [0, 1, 2].map(offset => {
          const vertexIndex = triangles[index + offset] * 2;
          return [flat[vertexIndex], flat[vertexIndex + 1]] as Point2;
        });
        trianglePolygons.push(vertices);
      }
      for (const polygonChunk of mergeAdjacentConvexPolygons(trianglePolygons)) {
        if (parts.length >= MAX_CLUMP_CONVEX_PARTS) {
          throw new Error(`Clump collision outline exceeds the ${MAX_CLUMP_CONVEX_PARTS}-piece safety limit.`);
        }
        const vertices = polygonChunk.map(([x, y]) => ({ x, y }));
        const center = vertices.reduce((sum, vertex) => ({
          x: sum.x + vertex.x / vertices.length,
          y: sum.y + vertex.y / vertices.length,
        }), { x: 0, y: 0 });
        parts.push(Matter.Body.create({
          position: center, vertices, density: first.density, friction: first.friction,
          frictionAir: first.frictionAir, restitution: first.restitution, slop: first.slop,
        }));
      }
    }
    if (!parts.length) throw new Error("Could not triangulate the fused clump outline.");
    const body = Matter.Body.create({
      label: "Rigid clump", parts, friction: first.friction, frictionAir: first.frictionAir,
      restitution: first.restitution, slop: 0.02,
    });
    this.outlineLocal = fused.map(polygon => polygon.map(ring =>
      ring.map(([x, y]) => [x - body.position.x, y - body.position.y] as Pair),
    ));
    this.convexParts = body.parts.slice(1);
    Matter.Body.setMass(body, mass);
    // Include the parallel-axis term explicitly for widely spaced members.
    Matter.Body.setInertia(body, members.reduce((sum, { shape, x, y }) =>
      sum + shape.master.inertia + shape.master.mass
        * ((x - body.position.x) ** 2 + (y - body.position.y) ** 2), 0));
    Matter.Body.setVelocity(body, { x: vx / mass, y: vy / mass });
    // Preserve the group's angular momentum without preserving relative motion.
    const angularMomentum = members.reduce((sum, { shape, x, y }) => {
      const velocity = Matter.Body.getVelocity(shape.master);
      return sum + shape.master.inertia * Matter.Body.getAngularVelocity(shape.master)
        + shape.master.mass * ((x - body.position.x) * (velocity.y - vy / mass)
          - (y - body.position.y) * (velocity.x - vx / mass));
    }, 0);
    Matter.Body.setAngularVelocity(body, angularMomentum / body.inertia);
    for (const { shape, x, y } of members) {
      this.members.push({
        shape, local: { x: x - body.position.x, y: y - body.position.y },
        angle: shape.master.angle,
      });
    }
    this.images.push({ body, tileX: 0, tileY: 0 });
    // Individual objects use -shape.id. Reserve a separate namespace so a
    // compound can never accidentally ignore an unrelated object's collider.
    const collisionGroup = -1_000_000_000 - body.id;
    body.collisionFilter = { group: collisionGroup, category: 1, mask: 0xffffffff };
    this.syncImages();
  }

  private outlineLocal: Polygon[];

  outlineSeed(memberIds: number[]): RigidClumpSeed {
    const body = this.master;
    return {
      memberIds: [...memberIds],
      polygons: this.outlineLocal.map(polygon => polygon.map(ring =>
        ring.map(([x, y]) => {
          const point = Matter.Vector.rotate({ x, y }, body.angle);
          return [point.x + body.position.x, point.y + body.position.y] as Pair;
        }),
      )),
    };
  }

  syncImages(preserveExisting = false) {
    const existing = new Map<string, Image>();
    this.images.forEach(image => existing.set(`${image.tileX}:${image.tileY}`, image));
    const desired = new Set<string>();
    const bounds = this.master.bounds;
    const range = (min: number, max: number, extent: number) => ({
      first: this.toroidal ? Math.floor(-max / extent) + 1 : 0,
      last: this.toroidal ? Math.ceil((extent - min) / extent) - 1 : 0,
    });
    if (preserveExisting) {
      existing.forEach((_image, key) => desired.add(key));
    } else {
      const xRange = range(bounds.min.x, bounds.max.x, this.width);
      const yRange = range(bounds.min.y, bounds.max.y, this.height);
      desired.add("0:0");
      for (let tileX = xRange.first; tileX <= xRange.last; tileX++) {
        for (let tileY = yRange.first; tileY <= yRange.last; tileY++) {
          desired.add(`${tileX}:${tileY}`);
        }
      }
    }
    const added: Image[] = [];
    const removed: Image[] = [];
    this.images.splice(0, this.images.length, ...this.images.filter(image => {
      if (desired.has(`${image.tileX}:${image.tileY}`)) return true;
      removed.push(image);
      return false;
    }));
    const collisionGroup = -1_000_000_000 - this.master.id;
    if (!preserveExisting) desired.forEach(key => {
      if (existing.has(key)) return;
      const [tileX, tileY] = key.split(":").map(Number);
      if (!tileX && !tileY) {
        // The master image is retained in this.images; it should never be
        // recreated during an ordinary torus-boundary transition.
        return;
      }
      const dx = tileX * this.width, dy = tileY * this.height;
      const imageParts = this.convexParts.map(part => Matter.Body.create({
        position: { x: part.position.x + dx, y: part.position.y + dy },
        vertices: part.vertices.map(vertex => ({ x: vertex.x + dx, y: vertex.y + dy })),
        density: part.density, friction: part.friction, frictionAir: part.frictionAir,
        restitution: part.restitution, slop: part.slop,
      }));
      const body = Matter.Body.create({
        label: "Rigid clump image", parts: imageParts, friction: this.master.friction,
        frictionAir: this.master.frictionAir, restitution: this.master.restitution, slop: this.master.slop,
      });
      Matter.Body.setInertia(body, this.master.inertia);
      body.collisionFilter = { group: collisionGroup, category: this.category, mask: ~this.category };
      const image = { body, tileX, tileY };
      this.images.push(image);
      added.push(image);
    });
    const velocity = Matter.Body.getVelocity(this.master);
    const angular = Matter.Body.getAngularVelocity(this.master);
    for (const image of this.images) {
      if (image.body === this.master) continue;
      Matter.Body.setPosition(image.body, {
        x: this.master.position.x + image.tileX * this.width,
        y: this.master.position.y + image.tileY * this.height,
      });
      Matter.Body.setAngle(image.body, this.master.angle);
      Matter.Body.setVelocity(image.body, velocity);
      Matter.Body.setAngularVelocity(image.body, angular);
    }
    return { added, removed };
  }

  /** Forward per-member field/thrust forces to the single rigid body. */
  collectForces() {
    for (const { shape } of this.members) {
      const source = shape.master;
      let dx = source.position.x - this.master.position.x;
      let dy = source.position.y - this.master.position.y;
      if (this.toroidal) {
        dx -= Math.round(dx / this.width) * this.width;
        dy -= Math.round(dy / this.height) * this.height;
      }
      for (const { body } of this.images) {
        Matter.Body.applyForce(body, { x: body.position.x + dx, y: body.position.y + dy }, source.force);
        body.torque += source.torque;
      }
      for (const copy of shape.copies) {
        copy.body.force.x = copy.body.force.y = copy.body.torque = 0;
      }
    }
  }

  syncMembers() {
    const body = this.master;
    const velocity = Matter.Body.getVelocity(body), angular = Matter.Body.getAngularVelocity(body);
    for (const { shape, local, angle } of this.members) {
      const offset = Matter.Vector.rotate(local, body.angle);
      let x = body.position.x + offset.x, y = body.position.y + offset.y;
      if (this.toroidal) {
        x = ((x % this.width) + this.width) % this.width;
        y = ((y % this.height) + this.height) % this.height;
      }
      Matter.Body.setPosition(shape.master, { x, y });
      Matter.Body.setAngle(shape.master, angle + body.angle);
      Matter.Body.setVelocity(shape.master, {
        x: velocity.x - angular * offset.y, y: velocity.y + angular * offset.x,
      });
      Matter.Body.setAngularVelocity(shape.master, angular);
    }
  }

  wrap() {
    if (!this.toroidal) return;
    const p = this.master.position;
    Matter.Body.setPosition(this.master, {
      x: ((p.x % this.width) + this.width) % this.width,
      y: ((p.y % this.height) + this.height) % this.height,
    });
  }
}
