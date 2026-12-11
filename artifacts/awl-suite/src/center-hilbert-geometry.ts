import type { PolygonTile, PolygonTilingFamily } from '@/tiling-family';
import { sphinxCenterSegments, sphinxCenterTraversal } from './sphinx-center-path';
import { sphinxNonOverlapPath } from './sphinx-non-overlap';
import { simplePathClearance } from './simple-path-geometry';

export type CenterCurveShape = 'square' | 'triangle' | 'hexagon' | 'sphinx';
export type CenterPoint = { x: number; y: number };

export const CENTER_CURVE_MAX_LEVEL: Readonly<Record<CenterCurveShape, number>> = {
  square: 6,
  triangle: 6,
  hexagon: 4,
  sphinx: 6,
};

export function centerCurveCellCount(shape: CenterCurveShape, level: number) {
  const safeLevel = Math.max(0, Math.min(CENTER_CURVE_MAX_LEVEL[shape], Math.floor(level)));
  return Math.pow(shape === 'hexagon' ? 7 : 4, safeLevel);
}

function hilbertPointAt(order: number, distance: number): [number, number] {
  let x = 0;
  let y = 0;
  let t = distance;
  for (let s = 1; s < order; s *= 2) {
    const rx = 1 & Math.floor(t / 2);
    const ry = 1 & (t ^ rx);
    if (ry === 0) {
      if (rx === 1) {
        x = s - 1 - x;
        y = s - 1 - y;
      }
      [x, y] = [y, x];
    }
    x += s * rx;
    y += s * ry;
    t = Math.floor(t / 4);
  }
  return [x, y];
}

function squareHilbertCenters(level: number): CenterPoint[] {
  const order = 2 ** level;
  const centers: CenterPoint[] = [];
  for (let distance = 0; distance < order * order; distance += 1) {
    const [x, y] = hilbertPointAt(order, distance);
    centers.push({
      x: (x + 0.5) / order - 0.5,
      y: (y + 0.5) / order - 0.5,
    });
  }
  return centers;
}

type TriangleCellOptions = CenterPoint[][];

function distanceBetween(a: CenterPoint, b: CenterPoint) {
  return Math.hypot(a.x - b.x, a.y - b.y);
}

/**
 * Fully subdivides an equilateral triangle into 4^level smaller triangles.
 * A Hilbert traversal orders the triangular-lattice rhombi; a two-state
 * dynamic program chooses each rhombus's internal triangle order to minimize
 * the center-to-center connections between consecutive rhombi.
 */
function triangleHilbertCenters(level: number): CenterPoint[] {
  const order = 2 ** level;
  const rootHeight = Math.sqrt(3) / 2;
  const latticeCenter = (i: number, j: number, offset: number): CenterPoint => ({
    x: (i + offset + (j + offset) / 2) / order - 0.5,
    y: rootHeight * (j + offset) / order - rootHeight / 3,
  });

  const cells: TriangleCellOptions[] = [];
  for (let distance = 0; distance < order * order; distance += 1) {
    const [i, j] = hilbertPointAt(order, distance);
    if (i + j >= order) continue;
    const up = latticeCenter(i, j, 1 / 3);
    if (i + j < order - 1) {
      const down = latticeCenter(i, j, 2 / 3);
      cells.push([[up, down], [down, up]]);
    } else {
      cells.push([[up]]);
    }
  }

  if (cells.length === 0) return [];
  const costLayers: number[][] = [cells[0].map(() => 0)];
  const parentLayers: number[][] = [];

  for (let cellIndex = 1; cellIndex < cells.length; cellIndex += 1) {
    const previousOptions = cells[cellIndex - 1];
    const currentOptions = cells[cellIndex];
    const previousCosts = costLayers[cellIndex - 1];
    const currentCosts: number[] = [];
    const parents: number[] = [];

    currentOptions.forEach(currentPath => {
      let bestCost = Number.POSITIVE_INFINITY;
      let bestParent = 0;
      previousOptions.forEach((previousPath, previousOptionIndex) => {
        const cost = previousCosts[previousOptionIndex]
          + distanceBetween(previousPath[previousPath.length - 1], currentPath[0]);
        if (cost < bestCost) {
          bestCost = cost;
          bestParent = previousOptionIndex;
        }
      });
      currentCosts.push(bestCost);
      parents.push(bestParent);
    });

    costLayers.push(currentCosts);
    parentLayers.push(parents);
  }

  const finalCosts = costLayers[costLayers.length - 1];
  let selectedOption = finalCosts.indexOf(Math.min(...finalCosts));
  const selectedOptions = new Array<number>(cells.length);
  selectedOptions[cells.length - 1] = selectedOption;
  for (let cellIndex = cells.length - 1; cellIndex > 0; cellIndex -= 1) {
    selectedOption = parentLayers[cellIndex - 1][selectedOption];
    selectedOptions[cellIndex - 1] = selectedOption;
  }

  return cells.flatMap((options, index) => options[selectedOptions[index]]);
}

type AxialPoint = { q: number; r: number };

const HEX_DIRECTIONS: AxialPoint[] = [
  { q: 0, r: 0 },
  { q: 1, r: 0 },
  { q: 0, r: 1 },
  { q: -1, r: 1 },
  { q: -1, r: 0 },
  { q: 0, r: -1 },
  { q: 1, r: -1 },
];
const GOSPER_POSITION_TO_DIRECTION = [2, 3, 0, 1, 6, 5, 4];
const GOSPER_DIRECTION_TO_POSITION = [2, 3, 0, 1, 6, 5, 4];
const GOSPER_POSITION_ROTATION = [0, 4, 0, 2, 0, 0, 2];
const GOSPER_POSITION_SIGN = [-1, 1, 1, -1, -1, -1, 1];
const GOSPER_DIGITS = '=-01234';
const GOSPER_VALUES = [-2, -1, 0, 1, 2, 3, 4];

function twistHexPoint({ q, r }: AxialPoint): AxialPoint {
  const s = -(q + r);
  return {
    q: (11 * q + 8 * r + 2 * s) / 3,
    r: (2 * q + 11 * r + 8 * s) / 3,
  };
}

function signedBase7Digits(value: number) {
  let current = -value;
  let digits = '';
  while (current !== 0) {
    const remainder = current % 7;
    const digitIndex = (remainder - GOSPER_VALUES[0] + 7) % 7;
    digits = GOSPER_DIGITS[digitIndex] + digits;
    current = (current - GOSPER_VALUES[digitIndex]) / -7;
  }
  return digits || '0';
}

function flowsnakeIndexToShmIndex(digits: string) {
  const digitIndices = digits.split('').map(digit => GOSPER_DIGITS.indexOf(digit));
  let index = 0;
  let sign = GOSPER_POSITION_SIGN[GOSPER_DIRECTION_TO_POSITION[0]];
  let rotation = (digitIndices.length - 1) % 6;

  digitIndices.forEach(digitIndex => {
    const position = sign < 0 ? 6 - digitIndex : digitIndex;
    const direction = GOSPER_POSITION_TO_DIRECTION[position];
    const shmDigit = direction
      ? ((direction - 1 + rotation) % 6 + 1)
      : 0;
    index = index * 7 + shmDigit;
    rotation = (rotation - 1 + GOSPER_POSITION_ROTATION[position] + 6) % 6;
    sign *= GOSPER_POSITION_SIGN[position];
  });
  return index;
}

function shmIndexToAxial(index: number): AxialPoint {
  let point: AxialPoint = { q: 0, r: 0 };
  for (const digit of index.toString(7)) {
    point = twistHexPoint(point);
    const direction = HEX_DIRECTIONS[Number(digit)];
    point = { q: point.q + direction.q, r: point.r + direction.r };
  }
  return point;
}

/**
 * Gosper flowsnake ordering of hex-cell centers. The centered interval of
 * 7^level consecutive cells forms a recursively refined Gosper island.
 * Coordinate recurrence follows Patrick Surry's CC BY 4.0 explanation:
 * https://patricksurry.github.io/posts/flowsnake/
 */
function hexFlowsnakeCenters(level: number): CenterPoint[] {
  const count = 7 ** level;
  const half = (count - 1) / 2;
  const raw = Array.from({ length: count }, (_, index) => {
    const curveIndex = index - half;
    const shmIndex = flowsnakeIndexToShmIndex(signedBase7Digits(curveIndex));
    const { q, r } = shmIndexToAxial(shmIndex);
    return {
      x: Math.sqrt(3) * (q + r / 2),
      y: 1.5 * r,
    };
  });

  const minX = Math.min(...raw.map(point => point.x));
  const maxX = Math.max(...raw.map(point => point.x));
  const minY = Math.min(...raw.map(point => point.y));
  const maxY = Math.max(...raw.map(point => point.y));
  const centerX = (minX + maxX) / 2;
  const centerY = (minY + maxY) / 2;
  const scale = 0.88 / Math.max(maxX - minX, maxY - minY, 1e-9);
  return raw.map(point => ({
    x: (point.x - centerX) * scale,
    y: (point.y - centerY) * scale,
  }));
}

export function normalizeSphinxPoint(point: CenterPoint): CenterPoint {
  // Use the fixed parent footprint at every depth; never refit individual leaves.
  return { x: (point.x - 1.5) / 3, y: (point.y - Math.sqrt(3) / 2) / 3 };
}

export function centerCurvePoints(shape: CenterCurveShape, level: number): CenterPoint[] {
  const safeLevel = Math.max(0, Math.min(CENTER_CURVE_MAX_LEVEL[shape], Math.floor(level)));
  if (shape === 'square') return squareHilbertCenters(safeLevel);
  if (shape === 'triangle') return triangleHilbertCenters(safeLevel);
  if (shape === 'sphinx') return sphinxCenterTraversal(safeLevel).map(tile => normalizeSphinxPoint(tile.center));
  return hexFlowsnakeCenters(safeLevel);
}

const BEZIER_SAMPLES_PER_STEP = 12;
const BEZIER_HANDLE_FRACTION = 0.32;

function sampleBezierStep(
  start: CenterPoint,
  control1: CenterPoint,
  control2: CenterPoint,
  end: CenterPoint,
): CenterPoint[] {
  const sampled: CenterPoint[] = [start];
  for (let step = 1; step <= BEZIER_SAMPLES_PER_STEP; step += 1) {
    const t = step / BEZIER_SAMPLES_PER_STEP;
    const inverse = 1 - t;
    sampled.push({
      x: inverse ** 3 * start.x + 3 * inverse ** 2 * t * control1.x
        + 3 * inverse * t ** 2 * control2.x + t ** 3 * end.x,
      y: inverse ** 3 * start.y + 3 * inverse ** 2 * t * control1.y
        + 3 * inverse * t ** 2 * control2.y + t ** 3 * end.y,
    });
  }
  return sampled;
}

function bezierCenterSegments(centers: readonly CenterPoint[], handleScale: number): CenterPoint[][] {
  if (centers.length < 2) return [];
  const directions: CenterPoint[] = [];
  const handleFactors: number[] = [];
  centers.forEach((point, index) => {
    const previous = centers[Math.max(0, index - 1)];
    const next = centers[Math.min(centers.length - 1, index + 1)];
    const incomingLength = distanceBetween(previous, point);
    const outgoingLength = distanceBetween(point, next);
    const incoming = incomingLength > 1e-12
      ? { x: (point.x - previous.x) / incomingLength, y: (point.y - previous.y) / incomingLength }
      : { x: 0, y: 0 };
    const outgoing = outgoingLength > 1e-12
      ? { x: (next.x - point.x) / outgoingLength, y: (next.y - point.y) / outgoingLength }
      : incoming;
    const combined = { x: incoming.x + outgoing.x, y: incoming.y + outgoing.y };
    const combinedLength = Math.hypot(combined.x, combined.y);
    directions.push(combinedLength > 1e-9
      ? { x: combined.x / combinedLength, y: combined.y / combinedLength }
      : outgoing);
    // Nearly reversing turns receive shorter handles so the curve cannot hook
    // back into the segment it just left.
    handleFactors.push(index === 0 || index === centers.length - 1
      ? 1
      : Math.min(1, combinedLength / Math.SQRT2));
  });

  return centers.slice(0, -1).map((start, index) => {
    const end = centers[index + 1];
    const chord = distanceBetween(start, end);
    const previousChord = index > 0 ? distanceBetween(centers[index - 1], start) : chord;
    const nextChord = index + 2 < centers.length ? distanceBetween(end, centers[index + 2]) : chord;
    const startHandle = Math.min(chord, previousChord) * BEZIER_HANDLE_FRACTION
      * handleFactors[index] * handleScale;
    const endHandle = Math.min(chord, nextChord) * BEZIER_HANDLE_FRACTION
      * handleFactors[index + 1] * handleScale;
    const firstControl = {
      x: start.x + directions[index].x * startHandle,
      y: start.y + directions[index].y * startHandle,
    };
    const secondControl = {
      x: end.x - directions[index + 1].x * endHandle,
      y: end.y - directions[index + 1].y * endHandle,
    };
    return sampleBezierStep(start, firstControl, secondControl, end);
  });
}

function collisionSafeBezierSegments(centers: readonly CenterPoint[]): CenterPoint[][] {
  // Retain the same curve center sequence; only back the control handles off
  // until the sampled Bezier path has a positive nonconsecutive clearance.
  for (const scale of [1, 0.5, 0.25, 0]) {
    const segments = bezierCenterSegments(centers, scale);
    const flattened = segments.flatMap((segment, index) => index ? segment.slice(1) : segment);
    if (simplePathClearance(flattened) > 1e-10) return segments;
  }
  throw new Error('Unable to construct a non-touching Bezier center path for this level.');
}

export function centerCurveFamily(
  shape: CenterCurveShape,
  noOverlap = false,
  bezier = false,
): PolygonTilingFamily {
  const names: Record<CenterCurveShape, string> = {
    square: 'Square Hilbert Center Path',
    triangle: 'Triangular Hilbert-Style Center Path',
    hexagon: 'Hexagonal Gosper Flowsnake Center Path',
    sphinx: 'Sphinx Rep-4 Hilbert-Style Center Path',
  };
  const symmetry: Record<CenterCurveShape, number> = {
    square: 4,
    triangle: 3,
    hexagon: 6,
    sphinx: 6,
  };
  return {
    id: `center-curve-${shape}${shape === 'sphinx' && noOverlap ? '-no-overlap' : ''}${shape !== 'sphinx' && bezier ? '-bezier' : ''}`,
    name: shape === 'sphinx' && noOverlap
      ? 'Sphinx Rep-4 Non-Overlapping Center Path'
      : shape !== 'sphinx' && bezier ? `${names[shape]} Bezier` : names[shape],
    symmetryOrder: symmetry[shape],
    kindLabels: { 'center-path': 'center path' },
    createPatch: level => {
      if (shape === 'sphinx' && noOverlap) {
        const route = sphinxNonOverlapPath(level);
        if (route.centers.length === 1) return [{
          id: 'sphinx-simple-center-0', kind: 'center-path',
          vertices: [route.centers[0]], center: route.centers[0], orientation: 0, generation: level,
        }];
        return route.segments.map((segment, index) => {
          const first = segment.vertices[0];
          const last = segment.vertices[segment.vertices.length - 1];
          return {
            id: `sphinx-simple-${level}-${index}`, kind: 'center-path',
            vertices: segment.vertices, markerVertices: segment.markerVertices,
            center: { x: (first.x + last.x) / 2, y: (first.y + last.y) / 2 },
            orientation: Math.atan2(last.y - first.y, last.x - first.x), generation: level,
          };
        });
      }
      const centers = centerCurvePoints(shape, level);
      if (centers.length === 1) {
        const center = centers[0];
        return [{
          id: `${shape}-center-0`,
          kind: 'center-path',
          vertices: [center],
          center,
          orientation: 0,
          generation: level,
        }];
      }
      if (shape !== 'sphinx' && bezier) {
        const sampledSegments = collisionSafeBezierSegments(centers);
        return sampledSegments.map((vertices, index) => {
          const start = centers[index];
          const end = centers[index + 1];
          return {
            id: `${shape}-bezier-center-path-${level}-${index}`,
            kind: 'center-path',
            vertices,
            markerVertices: [start, end],
            center: { x: (start.x + end.x) / 2, y: (start.y + end.y) / 2 },
            orientation: Math.atan2(end.y - start.y, end.x - start.x),
            generation: level,
          };
        });
      }
      const segments: PolygonTile[] = [];
      if (shape === 'sphinx') {
        return sphinxCenterSegments(level).map((segment, index) => {
          const vertices = segment.vertices.map(normalizeSphinxPoint);
          const markerVertices = segment.markerVertices.map(normalizeSphinxPoint);
          return {
            id: `sphinx-center-path-${level}-${index}`,
            kind: 'center-path',
            vertices,
            markerVertices,
            center: vertices[1],
            orientation: Math.atan2(vertices[2].y - vertices[0].y, vertices[2].x - vertices[0].x),
            generation: level,
          };
        });
      }
      for (let index = 0; index < centers.length - 1; index += 1) {
        const start = centers[index];
        const end = centers[index + 1];
        segments.push({
          id: `${shape}-center-path-${level}-${index}`,
          kind: 'center-path',
          vertices: [start, end],
          center: { x: (start.x + end.x) / 2, y: (start.y + end.y) / 2 },
          orientation: Math.atan2(end.y - start.y, end.x - start.x),
          generation: level,
        });
      }
      return segments;
    },
  };
}
