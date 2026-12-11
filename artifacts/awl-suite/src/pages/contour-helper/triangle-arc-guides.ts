import { Delaunay } from "d3-delaunay";

export type TriangleArcGuide = { x: number; y: number; edgeLength: number };
export type TriangleArcPoint = { x: number; y: number };

/**
 * Delaunay triangle-edge midpoints provide shared local scale anchors. With
 * toroidal fields, triangulate a 3×3 copy and retain the central copies plus
 * one surrounding tile so paths unwrapped across a seam still find guides.
 */
export function buildTriangleArcGuides(
  input: TriangleArcPoint[],
  toroidal = false,
  width = 0,
  height = 0,
): TriangleArcGuide[] {
  const points = input.filter(point => Number.isFinite(point.x) && Number.isFinite(point.y));
  if (points.length < 2) return [];
  const sites: [number, number][] = toroidal && width > 0 && height > 0
    ? [-1, 0, 1].flatMap(ox => [-1, 0, 1].flatMap(oy =>
      points.map(point => [point.x + ox * width, point.y + oy * height] as [number, number])))
    : points.map(point => [point.x, point.y]);
  const triangulation = Delaunay.from(sites);
  const edges = new Set<string>();
  const guides: TriangleArcGuide[] = [];
  const centralBounds = toroidal && width > 0 && height > 0
    ? { minX: -width, maxX: 2 * width, minY: -height, maxY: 2 * height }
    : null;

  for (let offset = 0; offset + 2 < triangulation.triangles.length; offset += 3) {
    const triangle = [
      triangulation.triangles[offset],
      triangulation.triangles[offset + 1],
      triangulation.triangles[offset + 2],
    ];
    for (let side = 0; side < 3; side++) {
      const aIndex = triangle[side], bIndex = triangle[(side + 1) % 3];
      const key = aIndex < bIndex ? `${aIndex}:${bIndex}` : `${bIndex}:${aIndex}`;
      if (edges.has(key)) continue;
      edges.add(key);
      const a = sites[aIndex], b = sites[bIndex];
      const x = (a[0] + b[0]) / 2, y = (a[1] + b[1]) / 2;
      if (centralBounds && (x < centralBounds.minX || x > centralBounds.maxX
        || y < centralBounds.minY || y > centralBounds.maxY)) continue;
      const edgeLength = Math.hypot(b[0] - a[0], b[1] - a[1]);
      if (edgeLength > 1e-8) guides.push({ x, y, edgeLength });
    }
  }

  // Collinear or two-site inputs have no 2D Delaunay faces; retain local
  // midpoint guidance rather than silently disabling the fourth fitter.
  if (!guides.length) {
    const pairs = new Set<string>();
    points.forEach((point, index) => {
      let nearest = -1, nearestDistance = Infinity;
      points.forEach((candidate, candidateIndex) => {
        if (candidateIndex === index) return;
        const distance = Math.hypot(candidate.x - point.x, candidate.y - point.y);
        if (distance < nearestDistance) {
          nearest = candidateIndex;
          nearestDistance = distance;
        }
      });
      if (nearest < 0 || !Number.isFinite(nearestDistance)) return;
      const key = index < nearest ? `${index}:${nearest}` : `${nearest}:${index}`;
      if (pairs.has(key)) return;
      pairs.add(key);
      const other = points[nearest];
      guides.push({
        x: (point.x + other.x) / 2,
        y: (point.y + other.y) / 2,
        edgeLength: nearestDistance,
      });
    });
  }

  return guides;
}
