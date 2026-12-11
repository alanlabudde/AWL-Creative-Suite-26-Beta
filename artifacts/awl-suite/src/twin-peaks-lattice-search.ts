/**
 * Discrete search for self-similar Twin Peaks subdivisions.
 *
 * All search geometry is represented as integer coordinates on the triangular
 * lattice, with one coordinate unit equal to 1/8 of the source grid. Pixel
 * coordinates are produced only after a solution is proven.
 */

export type TriGridPoint = { u: number; v: number };
export type SearchPoint = { x: number; y: number };

export type TwinPeaksSearchChild = {
  scaleEighths: number;
  rotationSteps: number;
  mirrored: boolean;
  vertices: SearchPoint[];
};

export type TwinPeaksSearchVisualFrame = {
  phase: 'scan' | 'assemble' | 'found';
  current?: SearchPoint[];
  selected: SearchPoint[][];
  outcome: 'testing' | 'valid' | 'overlap' | 'complete';
  placementsTried: number;
};

export type TwinPeaksSearchResult =
  | {
      status: 'found';
      children: TwinPeaksSearchChild[];
      solutions: TwinPeaksSearchChild[][];
      searchComplete: boolean;
      placementsTried: number;
      candidateCounts: Record<number, number>;
      mirroredSearch: boolean;
    }
  | {
      status: 'not-found' | 'limit';
      placementsTried: number;
      candidateCounts: Record<number, number>;
      mirroredSearch: boolean;
    };

export type TwinPeaksSearchOptions = {
  childCount: number;
  allowMirroring: boolean;
  gridResolution?: 'coarse' | 'medium' | 'fine';
  maxSearchStates?: number;
  maxSolutions?: number;
  onProgress?: (placementsTried: number, candidateCount: number) => void;
  onVisualUpdate?: (frame: TwinPeaksSearchVisualFrame) => void;
};

// Cartesian source coordinates are encoded exactly in triangular-grid basis:
// (x,y) = (u + v/2, v*sqrt(3)/2).
export const TWIN_PEAKS_TRI_GRID: readonly TriGridPoint[] = [
  { u: 1, v: 0 },
  { u: 17, v: 0 },
  { u: 9, v: 8 },
  { u: 9, v: 4 },
  { u: 1, v: 12 },
];

const GRID_DENOMINATOR = 16;
const GRID_STEP_TICKS: Readonly<Record<'coarse' | 'medium' | 'fine', number>> = {
  coarse: 4,
  medium: 2,
  fine: 1,
};
const SQRT3_OVER_2 = Math.sqrt(3) / 2;
const MAX_SCALE_EIGHTHS = 7;
const SCALE_EIGHTHS = Array.from({ length: MAX_SCALE_EIGHTHS }, (_, i) => i + 1);

type TickPoint = { u: number; v: number };
type Candidate = {
  scale: number;
  rotation: number;
  mirrored: boolean;
  translationU: number;
  translationV: number;
  vertices: TickPoint[];
  area2: number;
};
type TriangleIndex = [number, number, number];

function cross(a: TickPoint, b: TickPoint, c: TickPoint): number {
  return (b.u - a.u) * (c.v - a.v) - (b.v - a.v) * (c.u - a.u);
}

function signedArea2(points: readonly TickPoint[]): number {
  let sum = 0;
  for (let i = 0; i < points.length; i += 1) {
    const a = points[i];
    const b = points[(i + 1) % points.length];
    sum += a.u * b.v - b.u * a.v;
  }
  return sum;
}

function onSegment(a: TickPoint, b: TickPoint, p: TickPoint): boolean {
  return cross(a, b, p) === 0
    && p.u >= Math.min(a.u, b.u) && p.u <= Math.max(a.u, b.u)
    && p.v >= Math.min(a.v, b.v) && p.v <= Math.max(a.v, b.v);
}

function pointInPolygonDoubled(point2: { u: number; v: number }, polygon: readonly TickPoint[]): boolean {
  let winding = 0;
  for (let i = 0; i < polygon.length; i += 1) {
    const a = polygon[i];
    const b = polygon[(i + 1) % polygon.length];
    const ax2 = a.u * 2;
    const ay2 = a.v * 2;
    const bx2 = b.u * 2;
    const by2 = b.v * 2;
    const dx2 = bx2 - ax2;
    const dy2 = by2 - ay2;
    const px2 = point2.u - ax2;
    const py2 = point2.v - ay2;
    const determinant = dx2 * py2 - dy2 * px2;
    if (
      determinant === 0
      && point2.u >= Math.min(ax2, bx2) && point2.u <= Math.max(ax2, bx2)
      && point2.v >= Math.min(ay2, by2) && point2.v <= Math.max(ay2, by2)
    ) return true;
    if (ay2 <= point2.v) {
      if (by2 > point2.v && determinant > 0) winding += 1;
    } else if (by2 <= point2.v && determinant < 0) {
      winding -= 1;
    }
  }
  return winding !== 0;
}

function properSegmentCross(a: TickPoint, b: TickPoint, c: TickPoint, d: TickPoint): boolean {
  const abC = cross(a, b, c);
  const abD = cross(a, b, d);
  const cdA = cross(c, d, a);
  const cdB = cross(c, d, b);
  return ((abC > 0 && abD < 0) || (abC < 0 && abD > 0))
    && ((cdA > 0 && cdB < 0) || (cdA < 0 && cdB > 0));
}

function childContained(parent: readonly TickPoint[], child: readonly TickPoint[]): boolean {
  if (!child.every(point => pointInPolygonDoubled({ u: point.u * 2, v: point.v * 2 }, parent))) return false;
  for (let edge = 0; edge < child.length; edge += 1) {
    const a = child[edge];
    const b = child[(edge + 1) % child.length];
    for (let boundary = 0; boundary < parent.length; boundary += 1) {
      if (properSegmentCross(a, b, parent[boundary], parent[(boundary + 1) % parent.length])) return false;
    }

    // If an edge passes through a reflex vertex, test each resulting segment's
    // midpoint as well; endpoint-only tests would miss a brief excursion.
    const splitPoints = [a, b, ...parent.filter(point => onSegment(a, b, point))];
    const du = b.u - a.u;
    const dv = b.v - a.v;
    splitPoints.sort((first, second) =>
      Math.abs(du) >= Math.abs(dv)
        ? (du >= 0 ? first.u - second.u : second.u - first.u)
        : (dv >= 0 ? first.v - second.v : second.v - first.v),
    );
    for (let index = 0; index + 1 < splitPoints.length; index += 1) {
      const first = splitPoints[index];
      const second = splitPoints[index + 1];
      if (first.u === second.u && first.v === second.v) continue;
      if (!pointInPolygonDoubled({ u: first.u + second.u, v: first.v + second.v }, parent)) return false;
    }
  }
  return true;
}

function triangulateIndices(points: readonly TickPoint[]): TriangleIndex[] {
  const orientation = signedArea2(points) >= 0 ? 1 : -1;
  const active = points.map((_point, index) => index);
  const result: TriangleIndex[] = [];
  const pointInTriangle = (p: TickPoint, a: TickPoint, b: TickPoint, c: TickPoint) => {
    const ab = cross(a, b, p) * orientation;
    const bc = cross(b, c, p) * orientation;
    const ca = cross(c, a, p) * orientation;
    return ab >= 0 && bc >= 0 && ca >= 0;
  };

  let guard = points.length * points.length;
  while (active.length > 3 && guard > 0) {
    guard -= 1;
    let clipped = false;
    for (let cursor = 0; cursor < active.length; cursor += 1) {
      const prev = active[(cursor + active.length - 1) % active.length];
      const current = active[cursor];
      const next = active[(cursor + 1) % active.length];
      if (cross(points[prev], points[current], points[next]) * orientation <= 0) continue;
      const containsOther = active.some(index =>
        index !== prev && index !== current && index !== next
        && pointInTriangle(points[index], points[prev], points[current], points[next]),
      );
      if (containsOther) continue;
      result.push([prev, current, next]);
      active.splice(cursor, 1);
      clipped = true;
      break;
    }
    if (!clipped) {
      throw new Error('Twin Peaks parent is not a simple polygon on the search grid.');
    }
  }
  if (active.length === 3) result.push([active[0], active[1], active[2]]);
  return result;
}

function trianglesOverlap(
  first: readonly TickPoint[],
  second: readonly TickPoint[],
): boolean {
  const hasSeparatingAxis = (source: readonly TickPoint[], other: readonly TickPoint[]) => {
    for (let edge = 0; edge < source.length; edge += 1) {
      const a = source[edge];
      const b = source[(edge + 1) % source.length];
      const axisU = -(b.v - a.v);
      const axisV = b.u - a.u;
      let firstMin: number | null = null;
      let firstMax: number | null = null;
      let secondMin: number | null = null;
      let secondMax: number | null = null;
      for (const point of source) {
        const projection = axisU * point.u + axisV * point.v;
        firstMin = firstMin === null || projection < firstMin ? projection : firstMin;
        firstMax = firstMax === null || projection > firstMax ? projection : firstMax;
      }
      for (const point of other) {
        const projection = axisU * point.u + axisV * point.v;
        secondMin = secondMin === null || projection < secondMin ? projection : secondMin;
        secondMax = secondMax === null || projection > secondMax ? projection : secondMax;
      }
      if (firstMax! <= secondMin! || secondMax! <= firstMin!) return true;
    }
    return false;
  };
  return !hasSeparatingAxis(first, second) && !hasSeparatingAxis(second, first);
}

function candidateInteriorsOverlap(
  first: Candidate,
  second: Candidate,
  triangles: readonly TriangleIndex[],
): boolean {
  for (const firstTri of triangles) {
    const firstPoints = firstTri.map(index => first.vertices[index]);
    for (const secondTri of triangles) {
      const secondPoints = secondTri.map(index => second.vertices[index]);
      if (trianglesOverlap(firstPoints, secondPoints)) return true;
    }
  }
  return false;
}

function rotateTriGrid(point: TickPoint): TickPoint {
  return { u: -point.v, v: point.u + point.v };
}

function reflectTriGrid(point: TickPoint): TickPoint {
  return { u: point.u + point.v, v: -point.v };
}

function makeScaleCompositions(childCount: number): number[][] {
  const target = 64;
  const results: number[][] = [];
  const current: number[] = [];
  function visit(maxScale: number, remaining: number, slots: number) {
    if (slots === 0) {
      if (remaining === 0) results.push([...current]);
      return;
    }
    for (let scale = Math.min(maxScale, MAX_SCALE_EIGHTHS); scale >= 1; scale -= 1) {
      const area = scale * scale;
      const left = remaining - area;
      const leftSlots = slots - 1;
      if (left < leftSlots || left > leftSlots * MAX_SCALE_EIGHTHS ** 2) continue;
      current.push(scale);
      visit(scale, left, leftSlots);
      current.pop();
    }
  }
  visit(MAX_SCALE_EIGHTHS, target, childCount);
  return results;
}

function enumerateCandidates(
  allowMirroring: boolean,
  gridResolution: 'coarse' | 'medium' | 'fine',
  onProgress?: TwinPeaksSearchOptions['onProgress'],
  onVisualUpdate?: TwinPeaksSearchOptions['onVisualUpdate'],
): { candidates: Candidate[]; counts: Record<number, number> } {
  const parent = TWIN_PEAKS_TRI_GRID.map(point => ({
    u: point.u * GRID_DENOMINATOR,
    v: point.v * GRID_DENOMINATOR,
  }));
  const parentMinU = Math.min(...parent.map(point => point.u));
  const parentMaxU = Math.max(...parent.map(point => point.u));
  const parentMinV = Math.min(...parent.map(point => point.v));
  const parentMaxV = Math.max(...parent.map(point => point.v));
  const parentArea2 = signedArea2(TWIN_PEAKS_TRI_GRID);
  const translationStep = GRID_STEP_TICKS[gridResolution];
  const triangleIndices = triangulateIndices(parent);
  const candidates: Candidate[] = [];
  const counts: Record<number, number> = {};
  const seen = new Set<string>();
  let progressTick = 0;

  for (const scale of SCALE_EIGHTHS) {
    let scaleCount = 0;
    for (const mirrored of (allowMirroring ? [false, true] : [false])) {
      const transformedBase = TWIN_PEAKS_TRI_GRID.map(point => ({
        u: point.u * scale * 2,
        v: point.v * scale * 2,
      }));
      if (mirrored) {
        transformedBase.forEach((point, index) => {
          transformedBase[index] = reflectTriGrid(point);
        });
      }
      for (let rotation = 0; rotation < 6; rotation += 1) {
        const rotated = transformedBase.map(point => ({ ...point }));
        for (let step = 0; step < rotation; step += 1) {
          rotated.forEach((point, index) => { rotated[index] = rotateTriGrid(point); });
        }
        const localMinU = Math.min(...rotated.map(point => point.u));
        const localMaxU = Math.max(...rotated.map(point => point.u));
        const localMinV = Math.min(...rotated.map(point => point.v));
        const localMaxV = Math.max(...rotated.map(point => point.v));
        const minTranslateU = parentMinU - localMinU;
        const maxTranslateU = parentMaxU - localMaxU;
        const minTranslateV = parentMinV - localMinV;
        const maxTranslateV = parentMaxV - localMaxV;
        const firstTranslationU = Math.ceil(minTranslateU / translationStep) * translationStep;
        const firstTranslationV = Math.ceil(minTranslateV / translationStep) * translationStep;
        for (let translationU = firstTranslationU; translationU <= maxTranslateU; translationU += translationStep) {
          for (let translationV = firstTranslationV; translationV <= maxTranslateV; translationV += translationStep) {
            const vertices = rotated.map(point => ({
              u: point.u + translationU,
              v: point.v + translationV,
            }));
            let validCandidate = false;
            if (childContained(parent, vertices)) {
              const canonical = vertices
                .map(point => `${point.u},${point.v}`)
                .sort()
                .join(';');
              if (!seen.has(canonical)) {
                seen.add(canonical);
                const area2 = signedArea2(vertices);
                const expectedArea2 = parentArea2 * scale * scale * 4;
                if (area2 < 0 ? -area2 === expectedArea2 : area2 === expectedArea2) {
                  candidates.push({
                    scale,
                    rotation,
                    mirrored,
                    translationU,
                    translationV,
                    vertices,
                    area2: area2 < 0 ? -area2 : area2,
                  });
                  scaleCount += 1;
                  validCandidate = true;
                }
              }
            }
            progressTick += 1;
            if (progressTick % 1024 === 0) {
              onVisualUpdate?.({
                phase: 'scan',
                current: toCartesian(vertices),
                selected: [],
                outcome: validCandidate ? 'valid' : 'testing',
                placementsTried: progressTick,
              });
            }
            if (progressTick % 4096 === 0) onProgress?.(progressTick, candidates.length);
          }
        }
      }
    }
    counts[scale] = scaleCount;
  }
  return { candidates, counts };
}

function toCartesian(points: readonly TickPoint[]): SearchPoint[] {
  return points.map(point => {
    const u = point.u / GRID_DENOMINATOR;
    const v = point.v / GRID_DENOMINATOR;
    return { x: u + v / 2, y: v * SQRT3_OVER_2 };
  });
}

export function searchTwinPeaksSubdivision(
  options: TwinPeaksSearchOptions,
): TwinPeaksSearchResult {
  const {
    childCount,
    allowMirroring,
    gridResolution = 'medium',
    maxSearchStates = 750_000,
    maxSolutions = 12,
    onProgress,
    onVisualUpdate,
  } = options;
  if (!Number.isInteger(childCount) || childCount < 2 || childCount > 20) {
    throw new Error('Choose a child count from 2 to 20.');
  }

  const { candidates, counts } = enumerateCandidates(allowMirroring, gridResolution, onProgress, onVisualUpdate);
  const compositions = makeScaleCompositions(childCount);
  if (compositions.length === 0) {
    return { status: 'not-found', placementsTried: 0, candidateCounts: counts, mirroredSearch: allowMirroring };
  }

  const parentArea2 = signedArea2(TWIN_PEAKS_TRI_GRID);
  const triangles = triangulateIndices(TWIN_PEAKS_TRI_GRID.map(point => ({
    u: point.u * GRID_DENOMINATOR,
    v: point.v * GRID_DENOMINATOR,
  })));
  const byScale = new Map<number, Candidate[]>();
  candidates.forEach(candidate => {
    const list = byScale.get(candidate.scale) ?? [];
    list.push(candidate);
    byScale.set(candidate.scale, list);
  });

  let states = 0;
  let wasLimited = false;
  let reachedSolutionCap = false;
  const solutionKeys = new Set<string>();
  const solutions: Candidate[][] = [];
  const selected: Candidate[] = [];

  for (const composition of compositions) {
    const searchComposition = (depth: number, startIndex: number, remainingArea2: number): boolean => {
      states += 1;
      if (states > maxSearchStates) {
        wasLimited = true;
        return false;
      }
      if (states % 4096 === 0) onProgress?.(states, candidates.length);
      if (depth === composition.length) {
        if (remainingArea2 !== 0) return false;
        const key = selected
          .map(candidate => candidate.vertices.map(point => `${point.u},${point.v}`).sort().join(';'))
          .sort()
          .join('|');
        if (!solutionKeys.has(key)) {
          solutionKeys.add(key);
          solutions.push([...selected]);
          onVisualUpdate?.({
            phase: 'found',
            selected: selected.map(candidate => toCartesian(candidate.vertices)),
            outcome: 'complete',
            placementsTried: states,
          });
          if (solutions.length >= maxSolutions) {
            reachedSolutionCap = true;
            return true;
          }
        }
        return false;
      }
      const scale = composition[depth];
      const optionsAtScale = byScale.get(scale) ?? [];
      const firstIndex = depth > 0 && composition[depth - 1] === scale ? startIndex : 0;
      const candidateArea2 = parentArea2 * scale * scale * 4;

      for (let index = firstIndex; index < optionsAtScale.length; index += 1) {
        const candidate = optionsAtScale[index];
        if (candidateArea2 > remainingArea2) continue;
        let overlaps = false;
        for (const placed of selected) {
          if (candidateInteriorsOverlap(candidate, placed, triangles)) {
            overlaps = true;
            break;
          }
        }
        if (states % 512 === 0) {
          onVisualUpdate?.({
            phase: 'assemble',
            current: toCartesian(candidate.vertices),
            selected: selected.map(placed => toCartesian(placed.vertices)),
            outcome: overlaps ? 'overlap' : 'testing',
            placementsTried: states,
          });
        }
        if (overlaps) continue;

        selected.push(candidate);
        const nextStart = composition[depth + 1] === scale ? index + 1 : 0;
        if (searchComposition(depth + 1, nextStart, remainingArea2 - candidateArea2)) {
          if (reachedSolutionCap) return true;
          selected.pop();
          continue;
        }
        selected.pop();
        if (wasLimited) return false;
      }
      return false;
    };

    selected.length = 0;
    searchComposition(0, 0, parentArea2 * 256);
    if (reachedSolutionCap) break;
    if (wasLimited) break;
  }

  if (solutions.length > 0) {
    const toChildren = (solution: Candidate[]): TwinPeaksSearchChild[] => solution.map(candidate => ({
      scaleEighths: candidate.scale,
      rotationSteps: candidate.rotation,
      mirrored: candidate.mirrored,
      vertices: toCartesian(candidate.vertices),
    }));
    const allSolutions = solutions.map(toChildren);
    return {
      status: 'found',
      children: allSolutions[0],
      solutions: allSolutions,
      searchComplete: !wasLimited && !reachedSolutionCap,
      placementsTried: states,
      candidateCounts: counts,
      mirroredSearch: allowMirroring,
    };
  }
  return {
    status: wasLimited ? 'limit' : 'not-found',
    placementsTried: states,
    candidateCounts: counts,
    mirroredSearch: allowMirroring,
  };
}
