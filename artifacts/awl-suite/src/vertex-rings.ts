export type RingPoint = { x: number; y: number; z?: number };
export type VertexGeometry = {
  vertices: readonly { x: number; y: number; z: number }[];
  edgeLength: number;
};
export type VertexRingStyle = {
  diameter: number;
  color: string;
  opacity: number;
  secondaryVertices: boolean;
  secondaryDiameter: number;
  secondaryColor: string;
  secondaryOpacity: number;
  rings: boolean;
  radius: number;
  tolerance: number;
  ringWidth: number;
  ringColor: string;
  highlightStrongest: boolean;
  peakColor: string;
  strongestOnly: boolean;
  showCounts: boolean;
};
export const DEFAULT_VERTEX_RING_STYLE: VertexRingStyle = {
  diameter: 4, color: '#ffffff', opacity: 1,
  secondaryVertices: false, secondaryDiameter: 10, secondaryColor: '#f59e0b', secondaryOpacity: 0.65,
  rings: false, radius: 1, tolerance: 0.025,
  ringWidth: 1, ringColor: '#54d8e8', highlightStrongest: true,
  peakColor: '#ffcb45', strongestOnly: false, showCounts: false,
};
export type RingAnalysis = { counts: Uint32Array; maxHits: number; leaders: number };

/** Unique geometry vertices, not tile-corner occurrences. Ring units are the
 * median source edge; the source and reference length never depend on camera.
 */
export function vertexGeometryFromPolygons(polygons: readonly (readonly RingPoint[])[]): VertexGeometry {
  const lengths: number[] = [];
  for (const polygon of polygons) {
    for (let i = 0; i < polygon.length; i += 1) {
      const a = polygon[i], b = polygon[(i + 1) % polygon.length];
      const length = Math.hypot(a.x - b.x, a.y - b.y, (a.z ?? 0) - (b.z ?? 0));
      if (length > 1e-14 && Number.isFinite(length)) lengths.push(length);
    }
  }
  lengths.sort((a, b) => a - b);
  const edgeLength = lengths.length ? lengths[Math.floor(lengths.length / 2)] : 1;
  const epsilon = edgeLength * 1e-7;
  const vertices: { x: number; y: number; z: number }[] = [];
  const buckets = new Map<string, number[]>();
  for (const polygon of polygons) for (const point of polygon) {
    const p = { x: point.x, y: point.y, z: point.z ?? 0 };
    if (![p.x, p.y, p.z].every(Number.isFinite)) throw new Error('Non-finite source vertex');
    const bx = Math.floor(p.x / epsilon), by = Math.floor(p.y / epsilon), bz = Math.floor(p.z / epsilon);
    let duplicate = false;
    for (let dz = -1; dz <= 1 && !duplicate; dz += 1) {
      for (let dy = -1; dy <= 1 && !duplicate; dy += 1) {
        for (let dx = -1; dx <= 1 && !duplicate; dx += 1) {
          const candidates = buckets.get(`${bx + dx},${by + dy},${bz + dz}`);
          if (!candidates) continue;
          duplicate = candidates.some(index => {
            const q = vertices[index];
            return Math.hypot(q.x - p.x, q.y - p.y, q.z - p.z) <= epsilon;
          });
        }
      }
    }
    if (duplicate) continue;
    const key = `${bx},${by},${bz}`;
    const bucket = buckets.get(key);
    if (bucket) bucket.push(vertices.length);
    else buckets.set(key, [vertices.length]);
    vertices.push(p);
  }
  return { vertices, edgeLength };
}

/** Spatially indexed annulus test. A 3D ring lies in its vertex's source XY
 * plane: off-plane vertices do not become false circumference hits.
 * Each pair is tested once and increments both counts; self is never counted.
 */
export function analyzeVertexRings(
  points: Float64Array, radius: number, tolerance: number,
): RingAnalysis {
  if (!Number.isFinite(radius) || radius < 0 || !Number.isFinite(tolerance) || tolerance <= 0) {
    throw new Error('Ring radius must be non-negative and tolerance must be positive');
  }
  const count = points.length / 3;
  const counts = new Uint32Array(count);
  const width = Math.max(radius + tolerance, 1e-12);
  const grid = new Map<string, number[]>();
  for (let i = 0; i < count; i += 1) {
    const key = `${Math.floor(points[i * 3] / width)},${Math.floor(points[i * 3 + 1] / width)},${Math.floor(points[i * 3 + 2] / width)}`;
    const bucket = grid.get(key);
    if (bucket) bucket.push(i);
    else grid.set(key, [i]);
  }
  const minSquared = Math.max(0, radius - tolerance) ** 2;
  const maxSquared = (radius + tolerance) ** 2;
  for (let i = 0; i < count; i += 1) {
    const x = points[i * 3], y = points[i * 3 + 1], z = points[i * 3 + 2];
    const bx = Math.floor(x / width), by = Math.floor(y / width);
    const z0 = Math.floor((z - tolerance) / width), z1 = Math.floor((z + tolerance) / width);
    for (let bz = z0; bz <= z1; bz += 1) for (let dy = -1; dy <= 1; dy += 1) for (let dx = -1; dx <= 1; dx += 1) {
      const candidates = grid.get(`${bx + dx},${by + dy},${bz}`);
      if (!candidates) continue;
      for (const j of candidates) {
        if (j <= i || Math.abs(points[j * 3 + 2] - z) > tolerance) continue;
        const distanceSquared = (points[j * 3] - x) ** 2 + (points[j * 3 + 1] - y) ** 2;
        if (distanceSquared >= minSquared && distanceSquared <= maxSquared) {
          counts[i] += 1;
          counts[j] += 1;
        }
      }
    }
  }
  let maxHits = 0, leaders = 0;
  for (let i = 0; i < counts.length; i += 1) maxHits = Math.max(maxHits, counts[i]);
  if (maxHits > 0) for (let i = 0; i < counts.length; i += 1) if (counts[i] === maxHits) leaders += 1;
  return { counts, maxHits, leaders };
}

export function packVertexGeometry(geometry: VertexGeometry) {
  const points = new Float64Array(geometry.vertices.length * 3);
  geometry.vertices.forEach((p, i) => { points[i * 3] = p.x; points[i * 3 + 1] = p.y; points[i * 3 + 2] = p.z; });
  return points;
}
