export type OutlinePoint = { x: number; y: number };
export type OutlineSegment = { a: OutlinePoint; b: OutlinePoint };
export type VisibleOutlineShape = {
  id: number;
  fillParts: OutlinePoint[][];
  outlineEdges: OutlineSegment[];
  strokeWidth: number;
};

type Bounds = { minX: number; minY: number; maxX: number; maxY: number };

function pointsBounds(points: readonly OutlinePoint[]): Bounds {
  return points.reduce<Bounds>((bounds, point) => ({
    minX: Math.min(bounds.minX, point.x), minY: Math.min(bounds.minY, point.y),
    maxX: Math.max(bounds.maxX, point.x), maxY: Math.max(bounds.maxY, point.y),
  }), { minX: Infinity, minY: Infinity, maxX: -Infinity, maxY: -Infinity });
}

function shapeBounds(shape: VisibleOutlineShape): Bounds {
  const bounds = shape.fillParts.reduce<Bounds>((result, polygon) => {
    const part = pointsBounds(polygon);
    return {
      minX: Math.min(result.minX, part.minX), minY: Math.min(result.minY, part.minY),
      maxX: Math.max(result.maxX, part.maxX), maxY: Math.max(result.maxY, part.maxY),
    };
  }, { minX: Infinity, minY: Infinity, maxX: -Infinity, maxY: -Infinity });
  for (const edge of shape.outlineEdges) {
    bounds.minX = Math.min(bounds.minX, edge.a.x, edge.b.x);
    bounds.minY = Math.min(bounds.minY, edge.a.y, edge.b.y);
    bounds.maxX = Math.max(bounds.maxX, edge.a.x, edge.b.x);
    bounds.maxY = Math.max(bounds.maxY, edge.a.y, edge.b.y);
  }
  return bounds;
}

function translated(point: OutlinePoint, x: number, y: number): OutlinePoint {
  return { x: point.x + x, y: point.y + y };
}

function project(polygon: readonly OutlinePoint[], axisX: number, axisY: number) {
  let min = Infinity, max = -Infinity;
  for (const point of polygon) {
    const projection = point.x * axisX + point.y * axisY;
    min = Math.min(min, projection);
    max = Math.max(max, projection);
  }
  return { min, max };
}

/** Both inputs are convex fill pieces. Zero-area edge contact is allowed. */
function convexInteriorsOverlap(a: readonly OutlinePoint[], b: readonly OutlinePoint[], shiftX: number, shiftY: number) {
  const boundsA = pointsBounds(a);
  const boundsB = pointsBounds(b);
  const shiftedBoundsB = {
    minX: boundsB.minX + shiftX, maxX: boundsB.maxX + shiftX,
    minY: boundsB.minY + shiftY, maxY: boundsB.maxY + shiftY,
  };
  if (!boundsOverlap(boundsA, shiftedBoundsB)) return false;
  const axes: OutlinePoint[] = [];
  for (const polygon of [a, b]) {
    for (let i = 0; i < polygon.length; i++) {
      const from = polygon[i], to = polygon[(i + 1) % polygon.length];
      const dx = to.x - from.x, dy = to.y - from.y;
      const length = Math.hypot(dx, dy);
      if (length > 1e-9) axes.push({ x: -dy / length, y: dx / length });
    }
  }
  for (const axis of axes) {
    const pa = project(a, axis.x, axis.y);
    const pb = project(b, axis.x, axis.y);
    const shift = shiftX * axis.x + shiftY * axis.y;
    if (Math.min(pa.max, pb.max + shift) - Math.max(pa.min, pb.min + shift) <= 1e-7) return false;
  }
  return true;
}

function pointSegmentDistanceSquared(point: OutlinePoint, edge: OutlineSegment) {
  const dx = edge.b.x - edge.a.x, dy = edge.b.y - edge.a.y;
  const lengthSquared = dx * dx + dy * dy;
  const t = lengthSquared > 1e-16
    ? Math.max(0, Math.min(1, ((point.x - edge.a.x) * dx + (point.y - edge.a.y) * dy) / lengthSquared))
    : 0;
  const px = point.x - (edge.a.x + t * dx), py = point.y - (edge.a.y + t * dy);
  return px * px + py * py;
}

function orient(a: OutlinePoint, b: OutlinePoint, c: OutlinePoint) {
  return (b.x - a.x) * (c.y - a.y) - (b.y - a.y) * (c.x - a.x);
}

function segmentsDistanceSquared(a: OutlineSegment, b: OutlineSegment) {
  const o1 = orient(a.a, a.b, b.a), o2 = orient(a.a, a.b, b.b);
  const o3 = orient(b.a, b.b, a.a), o4 = orient(b.a, b.b, a.b);
  if (((o1 > 1e-9 && o2 < -1e-9) || (o1 < -1e-9 && o2 > 1e-9))
    && ((o3 > 1e-9 && o4 < -1e-9) || (o3 < -1e-9 && o4 > 1e-9))) return 0;
  return Math.min(
    pointSegmentDistanceSquared(a.a, b), pointSegmentDistanceSquared(a.b, b),
    pointSegmentDistanceSquared(b.a, a), pointSegmentDistanceSquared(b.b, a),
  );
}

function boundsOverlap(a: Bounds, b: Bounds, margin = 0) {
  return a.maxX + margin >= b.minX && b.maxX + margin >= a.minX
    && a.maxY + margin >= b.minY && b.maxY + margin >= a.minY;
}

function edgeBoundsOverlap(a: OutlineSegment, b: OutlineSegment, shiftX: number, shiftY: number, margin: number) {
  return Math.max(a.a.x, a.b.x) + margin >= Math.min(b.a.x, b.b.x) + shiftX
    && Math.max(b.a.x, b.b.x) + shiftX + margin >= Math.min(a.a.x, a.b.x)
    && Math.max(a.a.y, a.b.y) + margin >= Math.min(b.a.y, b.b.y) + shiftY
    && Math.max(b.a.y, b.b.y) + shiftY + margin >= Math.min(a.a.y, a.b.y);
}

function polygonsOverlap(a: readonly OutlinePoint[], b: readonly OutlinePoint[], shiftX: number, shiftY: number) {
  if (a.length < 3 || b.length < 3) return false;
  return convexInteriorsOverlap(a, b, shiftX, shiftY);
}

function translatedBoundsRange(a: Bounds, b: Bounds, width: number, height: number, toroidal: boolean, margin: number) {
  if (!toroidal) return { minX: 0, maxX: 0, minY: 0, maxY: 0 };
  return {
    minX: Math.ceil((a.minX - b.maxX - margin) / width),
    maxX: Math.floor((a.maxX - b.minX + margin) / width),
    minY: Math.ceil((a.minY - b.maxY - margin) / height),
    maxY: Math.floor((a.maxY - b.minY + margin) / height),
  };
}

/**
 * Tests visible fills and rendered outline strokes, not Matter's possibly
 * reduced fuzzy collision footprint. The polygons are convex pieces of the
 * rendered fill; outline segments are the exposed rendered edges only.
 */
export function countVisibleOutlineOverlaps(
  shapes: readonly VisibleOutlineShape[],
  width: number,
  height: number,
  toroidal: boolean,
) {
  const bounds = shapes.map(shape => shapeBounds(shape));
  const pairs = new Set<string>();
  for (let i = 0; i < shapes.length; i++) {
    for (let j = i; j < shapes.length; j++) {
      const a = shapes[i], b = shapes[j];
      const same = i === j;
      const margin = (a.strokeWidth + b.strokeWidth) / 2;
      const range = translatedBoundsRange(bounds[i], bounds[j], width, height, toroidal, margin);
      for (let tileX = range.minX; tileX <= range.maxX; tileX++) {
        for (let tileY = range.minY; tileY <= range.maxY; tileY++) {
          if (same && (tileX === 0 && tileY === 0 || tileX < 0 || tileX === 0 && tileY < 0)) continue;
          if (same && (tileX === 0 && tileY === 0 || !toroidal || tileX < 0 || tileX === 0 && tileY < 0)) continue;
          const shiftX = tileX * width, shiftY = tileY * height;
          if (!boundsOverlap(bounds[i], bounds[j], margin)) {
            const shiftedBounds = {
              minX: bounds[j].minX + shiftX, maxX: bounds[j].maxX + shiftX,
              minY: bounds[j].minY + shiftY, maxY: bounds[j].maxY + shiftY,
            };
            if (!boundsOverlap(bounds[i], shiftedBounds, margin)) continue;
          }

          let overlaps = false;
          for (const partA of a.fillParts) {
            for (const partB of b.fillParts) {
              if (polygonsOverlap(partA, partB, shiftX, shiftY)) { overlaps = true; break; }
            }
            if (overlaps) break;
          }
          if (!overlaps && margin > 0) {
            const marginSquared = margin * margin;
            for (const edgeA of a.outlineEdges) {
              for (const edgeB of b.outlineEdges) {
                if (!edgeBoundsOverlap(edgeA, edgeB, shiftX, shiftY, margin)) continue;
                const shifted = {
                  a: translated(edgeB.a, shiftX, shiftY),
                  b: translated(edgeB.b, shiftX, shiftY),
                };
                if (segmentsDistanceSquared(edgeA, shifted) < marginSquared - 1e-8) {
                  overlaps = true;
                  break;
                }
              }
              if (overlaps) break;
            }
          }
          if (overlaps) pairs.add(same ? `${a.id}:self` : [a.id, b.id].sort((x, y) => x - y).join(":"));
        }
      }
    }
  }
  return pairs.size;
}

export type VisibleSizeSearchResult = {
  outcome: "clear" | "no-clear-size" | "cancelled";
  size: number;
  overlapPairs: number;
  checks: number;
};

/** Find the largest locally tested clear size while keeping object positions fixed. */
export async function findVisibleClearSize(options: {
  startingSize: number;
  minimumSize?: number;
  countOverlapsAt: (size: number) => number;
  cancelled?: () => boolean;
  onProgress?: (size: number, overlapPairs: number, checks: number) => void;
}): Promise<VisibleSizeSearchResult> {
  const min = Math.max(0.001, options.minimumSize ?? 0.1);
  let checks = 1;
  const requested = Math.max(min, options.startingSize);
  const startOverlaps = options.countOverlapsAt(requested);
  if (!startOverlaps) return { outcome: "clear", size: requested, overlapPairs: 0, checks };
  const minOverlaps = options.countOverlapsAt(min);
  checks++;
  if (options.cancelled?.()) return { outcome: "cancelled", size: requested, overlapPairs: startOverlaps, checks };
  if (minOverlaps > 0) return { outcome: "no-clear-size", size: min, overlapPairs: minOverlaps, checks };

  let clear = min, overlapping = requested, remaining = 0;
  // Bisection refines the largest clear interval to less than 0.5 percentage
  // points across the size range. The final candidate is independently checked.
  while (overlapping - clear > 0.005 && checks < 24) {
    if (options.cancelled?.()) return { outcome: "cancelled", size: clear, overlapPairs: 0, checks };
    const candidate = (clear + overlapping) / 2;
    const count = options.countOverlapsAt(candidate);
    checks++;
    options.onProgress?.(candidate, count, checks);
    if (count === 0) clear = candidate;
    else { overlapping = candidate; remaining = count; }
    if (checks % 3 === 0) await new Promise<void>(resolve => setTimeout(resolve, 0));
  }
  const finalCount = options.countOverlapsAt(clear);
  checks++;
  if (finalCount > 0) return { outcome: "no-clear-size", size: clear, overlapPairs: finalCount, checks };
  return { outcome: "clear", size: clear, overlapPairs: 0, checks };
}
