import { computeSafeCentroid, normalize } from './seeds';
import type { EdgeCurve, HalfEdgeMesh, TorusDomain, Vec3 } from './types';

function validateDomain(domain: TorusDomain) {
  if (![domain.width, domain.height].every(value => Number.isFinite(value) && value > 0)) {
    throw new Error('Torus width and height must be positive finite numbers.');
  }
}

function wrapAxis(value: number, size: number): number {
  const half = size / 2;
  return ((((value + half) % size) + size) % size) - half;
}

export function wrapPoint(point: Vec3, domain: TorusDomain): Vec3 {
  validateDomain(domain);
  return { x: wrapAxis(point.x, domain.width), y: wrapAxis(point.y, domain.height), z: point.z };
}

export function unwrapRelative(origin: Vec3, point: Vec3, domain: TorusDomain): Vec3 {
  validateDomain(domain);
  let dx = point.x - origin.x, dy = point.y - origin.y;
  if (dx > domain.width / 2) dx -= domain.width;
  else if (dx < -domain.width / 2) dx += domain.width;
  if (dy > domain.height / 2) dy -= domain.height;
  else if (dy < -domain.height / 2) dy += domain.height;
  return { x: origin.x + dx, y: origin.y + dy, z: point.z };
}

export function unwrapCurve(curve: EdgeCurve, domain: TorusDomain): EdgeCurve {
  return { ...curve, p1: unwrapRelative(curve.p0, curve.p1, domain) };
}

export function unwrapFaceLoop(points: Vec3[], domain: TorusDomain): Vec3[] {
  if (!points.length) return [];
  const result = [{ ...points[0] }];
  for (let i = 1; i < points.length; i++) result.push(unwrapRelative(result[i - 1], points[i], domain));
  return result;
}

function sameDirection(a: Vec3, b: Vec3, chord: Vec3): boolean {
  const tangentA = normalize(a), tangentB = normalize(b), direction = normalize(chord);
  return tangentA.x * tangentB.x + tangentA.y * tangentB.y + tangentA.z * tangentB.z > 1 - 1e-8 &&
    tangentA.x * direction.x + tangentA.y * direction.y + tangentA.z * direction.z > 1 - 1e-8;
}

function circularMean(values: number[], size: number): number {
  if (!values.length) return 0;
  let sin = 0, cos = 0;
  for (const value of values) {
    const angle = value / size * Math.PI * 2;
    sin += Math.sin(angle);
    cos += Math.cos(angle);
  }
  if (Math.hypot(sin, cos) < values.length * 1e-8) {
    return wrapAxis(values.reduce((sum, value) => sum + value, 0) / values.length, size);
  }
  return wrapAxis(Math.atan2(sin, cos) / (Math.PI * 2) * size, size);
}

function fuzzyToroidalCentroid(points: Vec3[], domain: TorusDomain): Vec3 {
  return {
    x: circularMean(points.map(point => point.x), domain.width),
    y: circularMean(points.map(point => point.y), domain.height),
    z: points.reduce((sum, point) => sum + point.z, 0) / points.length,
  };
}

/** Wrap vertices, unwrap local edge curves, and refresh seam-aware face centroids. */
export function normalizeToroidalMesh(mesh: HalfEdgeMesh, domain: TorusDomain): HalfEdgeMesh {
  validateDomain(domain);
  for (const vertex of mesh.vertices.values()) vertex.pos = wrapPoint(vertex.pos, domain);

  for (const he of mesh.halfEdges.values()) {
    const destination = mesh.halfEdges.get(he.nextId);
    const origin = mesh.vertices.get(he.originId);
    const end = destination && mesh.vertices.get(destination.originId);
    if (!destination || !origin || !end) throw new Error(`Invalid half-edge ${he.id} while normalizing torus geometry.`);
    const p0 = { ...origin.pos }, p1 = unwrapRelative(p0, end.pos, domain);
    const chord = { x: p1.x - p0.x, y: p1.y - p0.y, z: p1.z - p0.z };
    const wasStraight = sameDirection(he.curve.t0, he.curve.t1, {
      x: he.curve.p1.x - he.curve.p0.x,
      y: he.curve.p1.y - he.curve.p0.y,
      z: he.curve.p1.z - he.curve.p0.z,
    });
    const tangent = wasStraight ? normalize(chord) : undefined;
    he.curve = {
      ...he.curve, p0, p1,
      ...(tangent ? { t0: tangent, t1: tangent } : {}),
    };
  }

  let centroidFallbackFaces = 0;
  for (const face of mesh.faces.values()) {
    const points: Vec3[] = [];
    let current = face.halfEdgeId, guard = 0;
    do {
      const he = mesh.halfEdges.get(current);
      if (!he) throw new Error(`Face ${face.id} has a broken loop during torus normalization.`);
      const vertex = mesh.vertices.get(he.originId);
      if (!vertex) throw new Error(`Face ${face.id} references a missing vertex.`);
      points.push(vertex.pos);
      current = he.nextId;
      if (++guard > mesh.halfEdges.size) throw new Error(`Face ${face.id} loop did not close.`);
    } while (current !== face.halfEdgeId);

    const unwrapped = unwrapFaceLoop(points, domain);
    const closes = unwrapRelative(unwrapped[unwrapped.length - 1], unwrapped[0], domain);
    const scale = Math.max(domain.width, domain.height);
    if (Math.hypot(closes.x - unwrapped[0].x, closes.y - unwrapped[0].y) > scale * 1e-8) {
      // Hand-drawn torus cells can wind around a seam and have no planar interior.
      // Use a wrapped circular mean rather than rejecting the entire approximate mesh.
      face.centroid = fuzzyToroidalCentroid(points, domain);
      continue;
    }
    try {
      face.centroid = wrapPoint(computeSafeCentroid(unwrapped, '2d'), domain);
    } catch {
      // Fuzzy toroidal drawings can leave a self-touching or winding face whose
      // planar loop has no valid interior point. Keep the operator usable and
      // mark the approximation instead of aborting the whole sequence.
      face.centroid = fuzzyToroidalCentroid(points, domain);
      centroidFallbackFaces++;
    }
  }
  if (centroidFallbackFaces && mesh.toroidalDiagnostics) {
    mesh.toroidalDiagnostics.centroidFallbackFaces = Math.max(
      mesh.toroidalDiagnostics.centroidFallbackFaces ?? 0,
      centroidFallbackFaces,
    );
  }
  return mesh;
}

export function getToroidalTileOffsets(domain: TorusDomain, repeat3x3: boolean): Vec3[] {
  validateDomain(domain);
  if (!repeat3x3) return [{ x: 0, y: 0, z: 0 }];
  const offsets: Vec3[] = [];
  for (let y = -1; y <= 1; y++) for (let x = -1; x <= 1; x++) {
    offsets.push({ x: x * domain.width, y: y * domain.height, z: 0 });
  }
  return offsets;
}
