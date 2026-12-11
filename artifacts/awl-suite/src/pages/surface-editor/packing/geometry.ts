import { Matrix4, Quaternion, Vector3 } from 'three';
import type { PolyhedronRenderData } from '../polyhedronAdapter';

export interface Pose {
  position: Vector3;
  rotation: Quaternion;
}
export interface PackingFace {
  index: number;
  points: Vector3[];
  center: Vector3;
  normal: Vector3;
  signature: string;
}
export interface PackingPrototype {
  source: PolyhedronRenderData;
  vertices: Float32Array;
  faces: PackingFace[];
  radius: number;
  tolerance: number;
  characteristicLength: number;
  edgeDirections: Vector3[];
  collisionMode?: 'sat' | 'rapier';
  sizeFactor?: number;
}
export interface PackingBond {
  a: number;
  faceA: number;
  b: number;
  faceB: number;
  fullFace?: boolean;
  nearbyContact?: boolean;
}

/** Partial contacts: oppose support-face normals and align corners/edge directions. */
export function* cornerMatches(moving: PackingFace, fixed: PackingFace, pose: Pose): Generator<Pose> {
  const sourceX = moving.points[1].clone().sub(moving.points[0]).normalize();
  const sourceFrame = new Matrix4().makeBasis(sourceX, new Vector3().crossVectors(moving.normal, sourceX), moving.normal);
  for (let i = 0; i < fixed.points.length; i++) {
    const a = fixed.points[i], b = fixed.points[(i + fixed.points.length - 1) % fixed.points.length];
    const normal = fixed.normal.clone().negate();
    const x = b.clone().sub(a).normalize();
    const frame = new Matrix4().makeBasis(x, new Vector3().crossVectors(normal, x), normal);
    const rotation = new Quaternion().setFromRotationMatrix(frame.multiply(sourceFrame.clone().transpose())).normalize();
    const position = a.clone().sub(moving.points[0].clone().applyQuaternion(rotation));
    yield {
      position: position.applyQuaternion(pose.rotation).add(pose.position),
      rotation: pose.rotation.clone().multiply(rotation).normalize(),
    };
  }
}
export const identityPose = (): Pose => ({ position: new Vector3(), rotation: new Quaternion() });
export const clonePose = (p: Pose): Pose => ({ position: p.position.clone(), rotation: p.rotation.clone() });

const MAX_COLLISION_EDGE_DIRECTIONS = 24;

function selectRepresentativeEdgeDirections(directions: Vector3[], limit: number): Vector3[] {
  if (directions.length <= limit) return directions;
  const selected = [directions[0]];
  const selectedIndices = new Set([0]);
  while (selected.length < limit) {
    let bestIndex = -1;
    let bestDistance = -1;
    for (let index = 0; index < directions.length; index += 1) {
      if (selectedIndices.has(index)) continue;
      const direction = directions[index];
      const nearestAngularDistance = Math.min(
        ...selected.map(existing => 1 - Math.abs(existing.dot(direction))),
      );
      if (nearestAngularDistance > bestDistance) {
        bestDistance = nearestAngularDistance;
        bestIndex = index;
      }
    }
    if (bestIndex < 0) break;
    selectedIndices.add(bestIndex);
    selected.push(directions[bestIndex]);
  }
  return selected;
}

/** Prepare validated convex geometry and bounded collision/search metadata. */
export function preparePrototype(source: PolyhedronRenderData): PackingPrototype {
  if (source.isCellAssembly) throw new Error('Choose a single solid, not an existing lattice. Reusable clusters come after this foundation.');
  if (source.vertexCount > 512 || source.faceCount > 256) {
    throw new Error('This recipe is too detailed for the foundation experiment (512 vertices / 256 faces maximum). Try fewer Conway steps.');
  }
  const vertices = Array.from({ length: source.vertices.length / 3 }, (_, i) =>
    new Vector3().fromArray(source.vertices, i * 3));
  if (vertices.length < 4 || vertices.some(p => ![p.x, p.y, p.z].every(Number.isFinite))) {
    throw new Error('The solid has invalid vertices.');
  }
  const center = vertices.reduce((sum, v) => sum.add(v), new Vector3()).multiplyScalar(1 / vertices.length);
  const radius = Math.max(...vertices.map(v => v.length()));
  const tolerance = Math.max(radius * 2e-5, 1e-7);
  const allEdges: number[] = [];
  const edgeCounts = new Map<string, number>();
  const faces: PackingFace[] = source.faces.map((indices, index) => {
    if (indices.length < 3 || indices.some(i => !vertices[i])) throw new Error('The solid has an invalid face.');
    indices.forEach((a, j) => {
      const b = indices[(j + 1) % indices.length];
      const key = a < b ? `${a}:${b}` : `${b}:${a}`;
      edgeCounts.set(key, (edgeCounts.get(key) ?? 0) + 1);
    });
    const points = indices.map(i => vertices[i].clone());
    const fc = points.reduce((sum, p) => sum.add(p), new Vector3()).multiplyScalar(1 / points.length);
    const normal = new Vector3();
    for (let j = 0; j < points.length; j++) {
      normal.add(new Vector3().crossVectors(
        points[j].clone().sub(fc), points[(j + 1) % points.length].clone().sub(fc),
      ));
    }
    if (normal.length() < tolerance * tolerance) throw new Error('A face has collapsed; it cannot be magnetically matched.');
    normal.normalize();
    if (normal.dot(fc.clone().sub(center)) < 0) { normal.negate(); points.reverse(); }
    if (points.some(p => Math.abs(normal.dot(p.clone().sub(fc))) > tolerance)) {
      throw new Error('This recipe has non-planar faces. Magnetic matching requires flat faces in this first stage.');
    }
    if (vertices.some(p => normal.dot(p.clone().sub(fc)) > tolerance)) {
      throw new Error('This shape is concave. A faithful compound collider is needed; the experiment will not substitute a filled-in convex hull.');
    }
    const lengths = points.map((p, j) => p.distanceTo(points[(j + 1) % points.length]));
    allEdges.push(...lengths);
    if (lengths.some(l => l < tolerance)) throw new Error('A face has a zero-length edge.');
    const signature = `${points.length}:${lengths.map(l => Math.round(l / (tolerance * 10))).sort((a, b) => a - b).join(',')}`;
    return { index, points, center: fc, normal, signature };
  });
  if (Array.from(edgeCounts.values()).some(n => n !== 2)) throw new Error('The mesh is not a closed solid. Packing requires a closed boundary.');
  if (faces.some(f => f.normal.dot(f.center.clone().sub(center)) < tolerance)) {
    throw new Error('The shape is flat or has no usable volume.');
  }
  allEdges.sort((a, b) => a - b);
  const allEdgeDirections: Vector3[] = [];
  for (const f of faces) for (let i = 0; i < f.points.length; i++) {
    const edge = f.points[(i + 1) % f.points.length].clone().sub(f.points[i]).normalize();
    if (!allEdgeDirections.some(old => Math.abs(old.dot(edge)) > 0.999999)) allEdgeDirections.push(edge);
  }
  const edgeDirections = selectRepresentativeEdgeDirections(allEdgeDirections, MAX_COLLISION_EDGE_DIRECTIONS);
  const exactCollisionCost = vertices.length * (2 * faces.length + allEdgeDirections.length ** 2);
  return {
    source, vertices: source.vertices, faces, radius, tolerance, edgeDirections,
    collisionMode: allEdgeDirections.length > MAX_COLLISION_EDGE_DIRECTIONS || exactCollisionCost > 250000
      ? 'rapier'
      : 'sat',
    characteristicLength: allEdges[Math.floor(allEdges.length / 2)], sizeFactor: 1,
  };
}

export function countDistinctSharedVertices(
  prototype: PackingPrototype, candidate: Pose, poses: Pose[], connected: number[], tolerance: number,
): number {
  const cell = Math.max(tolerance * 4, 1e-7);
  const key = (x: number, y: number, z: number) => `${Math.round(x / cell)},${Math.round(y / cell)},${Math.round(z / cell)}`;
  const occupied = new Map<string, Vector3[]>();
  for (const i of connected) for (let j = 0; j < prototype.vertices.length; j += 3) {
    const p = new Vector3().fromArray(prototype.vertices, j).applyQuaternion(poses[i].rotation).add(poses[i].position);
    const k = key(p.x, p.y, p.z);
    const bucket = occupied.get(k) ?? [];
    bucket.push(p);
    occupied.set(k, bucket);
  }
  let shared = 0;
  for (let j = 0; j < prototype.vertices.length; j += 3) {
    const p = new Vector3().fromArray(prototype.vertices, j).applyQuaternion(candidate.rotation).add(candidate.position);
    let found = false;
    for (let x = -1; x <= 1 && !found; x++) for (let y = -1; y <= 1 && !found; y++) for (let z = -1; z <= 1 && !found; z++) {
      const k = key(p.x + x * cell, p.y + y * cell, p.z + z * cell);
      if (occupied.get(k)?.some(q => q.distanceToSquared(p) <= cell * cell)) found = true;
    }
    if (found) shared++;
  }
  return shared;
}

/** Exact polygon congruence, not just equal side count. Opposite winding joins outward faces. */
export function* faceMatches(
  moving: PackingFace, fixed: PackingFace, fixedPose: Pose, tolerance: number,
): Generator<Pose> {
  if (moving.signature !== fixed.signature) return;
  const n = moving.points.length;
  const sourceX = moving.points[1].clone().sub(moving.points[0]).normalize();
  const sourceFrame = new Matrix4().makeBasis(sourceX, new Vector3().crossVectors(moving.normal, sourceX), moving.normal);
  for (let offset = 0; offset < n; offset++) {
    const a = fixed.points[offset];
    const b = fixed.points[(offset + n - 1) % n];
    const targetNormal = fixed.normal.clone().negate();
    const targetX = b.clone().sub(a).normalize();
    const targetFrame = new Matrix4().makeBasis(targetX, new Vector3().crossVectors(targetNormal, targetX), targetNormal);
    const localRotation = new Quaternion().setFromRotationMatrix(targetFrame.multiply(sourceFrame.clone().transpose())).normalize();
    const localPosition = fixed.center.clone().sub(moving.center.clone().applyQuaternion(localRotation));
    const matches = moving.points.every((p, j) =>
      p.clone().applyQuaternion(localRotation).add(localPosition)
        .distanceTo(fixed.points[(offset - j + n) % n]) < tolerance * 4);
    if (!matches) continue;
    yield {
      position: localPosition.applyQuaternion(fixedPose.rotation).add(fixedPose.position),
      rotation: fixedPose.rotation.clone().multiply(localRotation).normalize(),
    };
  }
}

/** Equal nearest-neighbour distance in both patterns. Origin is always first. */
export function scaffoldPoses(count: number, radius: number, pattern: 'cubic' | 'fcc'): Pose[] {
  const sites: Vector3[] = [];
  const extent = Math.ceil(Math.cbrt(count)) + 1;
  const step = radius * 2.8 / (pattern === 'fcc' ? Math.SQRT2 : 1);
  for (let x = -extent; x <= extent; x++) for (let y = -extent; y <= extent; y++) for (let z = -extent; z <= extent; z++) {
    if (pattern === 'fcc' && Math.abs(x + y + z) % 2 !== 0) continue;
    sites.push(new Vector3(x * step, y * step, z * step));
  }
  sites.sort((a, b) => a.lengthSq() - b.lengthSq() || a.x - b.x || a.y - b.y || a.z - b.z);
  return sites.slice(0, count).map(position => ({ position, rotation: new Quaternion() }));
}
