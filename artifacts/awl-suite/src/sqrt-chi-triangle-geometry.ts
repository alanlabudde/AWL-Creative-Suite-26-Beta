import type { Point2 } from '@/spectre-geometry';
import type { PolygonTilingFamily } from '@/tiling-family';

// Ed Pegg Jr., "Shattering the Plane with Twelve New Substitution Tilings
// Using 2, φ, ψ, χ, ρ", SqrtChi construction.
// https://blog.wolfram.com/2019/03/07/shattering-the-plane-with-twelve-new-substitution-tilings-using-2-phi-psi-chi-rho/
// The source encodes coordinates as signed squares of polynomials in the
// positive root of x^4 - x - 1 = 0. SqrtSpace decodes them as sign(q)*sqrt(|q|).
export const SQRT_CHI_ROOT = 1.2207440846057596;

type SignedSquarePoint = {
  x: readonly [number, number, number, number];
  y: readonly [number, number, number, number];
};

const encodedPoints: readonly SignedSquarePoint[] = [
  { x: [8, 16, 12, 12], y: [0, 0, 0, 0] },
  { x: [-1, 1, -1, 1], y: [9, 15, 13, 11] },
  { x: [-12, -24, -20, -16], y: [0, 0, 0, 0] },
  { x: [8, 12, 4, 4], y: [0, 0, 0, 0] },
  { x: [0, 0, 0, 0], y: [0, 0, 0, 0] },
  { x: [4, 9, 6, 5], y: [0, -1, 2, 3] },
  { x: [0, 1, 2, 1], y: [0, -1, 2, 3] },
  { x: [-1, -2, 0, 2], y: [1, 6, 8, 2] },
  { x: [1, 1, -1, 2], y: [7, 11, 9, 6] },
];

const childPointIndices = [
  [1, 4, 2],
  [4, 6, 3],
  [5, 6, 8],
  [7, 6, 4],
  [3, 5, 6],
  [8, 7, 6],
  [0, 3, 5],
  [1, 8, 7],
] as const;

const evaluatePolynomial = (coefficients: readonly number[]) =>
  coefficients.reduce((sum, coefficient, power) =>
    sum + coefficient * SQRT_CHI_ROOT ** power, 0) / 4;

const signedSquareRoot = (value: number) => Math.sign(value) * Math.sqrt(Math.abs(value));

const sourcePoints: readonly Point2[] = encodedPoints.map(point => ({
  x: signedSquareRoot(evaluatePolynomial(point.x)),
  y: signedSquareRoot(evaluatePolynomial(point.y)),
}));

// SqrtChi's parent triangle is source points 1, 2, and 3 (one-based).
const rootTriangle = [sourcePoints[0], sourcePoints[1], sourcePoints[2]] as const;

const triangleArea = (vertices: readonly Point2[]) => Math.abs(vertices.reduce(
  (sum, point, index) => {
    const next = vertices[(index + 1) % vertices.length];
    return sum + point.x * next.y - next.x * point.y;
  },
  0,
)) / 2;

function barycentric(point: Point2, triangle: readonly Point2[]): readonly [number, number, number] {
  const [a, b, c] = triangle;
  const abx = b.x - a.x;
  const aby = b.y - a.y;
  const acx = c.x - a.x;
  const acy = c.y - a.y;
  const apx = point.x - a.x;
  const apy = point.y - a.y;
  const determinant = abx * acy - aby * acx;
  const weightB = (apx * acy - apy * acx) / determinant;
  const weightC = (abx * apy - aby * apx) / determinant;
  return [1 - weightB - weightC, weightB, weightC];
}

const childBarycentrics = childPointIndices.map(indices =>
  indices.map(index => barycentric(sourcePoints[index], rootTriangle)),
);

function mapFromBarycentric(
  weights: readonly number[],
  triangle: readonly Point2[],
): Point2 {
  return {
    x: weights.reduce((sum, weight, index) => sum + weight * triangle[index].x, 0),
    y: weights.reduce((sum, weight, index) => sum + weight * triangle[index].y, 0),
  };
}

function center(vertices: readonly Point2[]): Point2 {
  return vertices.reduce(
    (sum, point) => ({
      x: sum.x + point.x / vertices.length,
      y: sum.y + point.y / vertices.length,
    }),
    { x: 0, y: 0 },
  );
}

function orientation(vertices: readonly Point2[]) {
  const first = vertices[0];
  const second = vertices[1];
  return Math.atan2(second.y - first.y, second.x - first.x);
}

export type SqrtChiTriangleTile = {
  id: string;
  kind: `sqrt-chi-${number}`;
  vertices: readonly Point2[];
  center: Point2;
  orientation: number;
  generation: number;
  parentId?: string;
};

type Cell = {
  id: string;
  kindIndex: number;
  vertices: readonly Point2[];
  area: number;
  generation: number;
  parentId?: string;
};

export const SQRT_CHI_SUBSTITUTION_STEPS = [1, 2, 3, 4, 6, 9, 12, 18, 24, 30, 36, 42] as const;
export const SQRT_CHI_MAX_STEPS = 42;

/**
 * Follow Pegg's ReptileSubstitutionTiling iteration: begin with the eight
 * source triangles, then replace the largest-area group with its eight
 * barycentric children on each step. The shared outer triangle stays exact.
 */
export function createSqrtChiTrianglePatch(steps = 18): SqrtChiTriangleTile[] {
  const depth = Math.max(1, Math.min(SQRT_CHI_MAX_STEPS, Math.round(steps)));
  let cells: Cell[] = childPointIndices.map((indices, kindIndex) => {
    const vertices = indices.map(index => sourcePoints[index]);
    return {
      id: `sqrtchi.${kindIndex}`,
      kindIndex,
      vertices,
      area: triangleArea(vertices),
      generation: 0,
    };
  });

  for (let step = 1; step < depth; step += 1) {
    const largestArea = cells.reduce((largest, cell) => Math.max(largest, cell.area), 0);
    const tolerance = Math.max(1, largestArea) * 1e-10;
    const next: Cell[] = [];
    for (const cell of cells) {
      if (largestArea - cell.area > tolerance) {
        next.push(cell);
        continue;
      }
      childBarycentrics.forEach((weights, childIndex) => {
        const vertices = weights.map(pointWeights => mapFromBarycentric(pointWeights, cell.vertices));
        next.push({
          id: `${cell.id}.${childIndex}`,
          kindIndex: childIndex,
          vertices,
          area: triangleArea(vertices),
          generation: cell.generation + 1,
          parentId: cell.id,
        });
      });
    }
    cells = next;
  }

  return cells.map(cell => ({
    id: cell.id,
    kind: `sqrt-chi-${cell.kindIndex}`,
    vertices: cell.vertices,
    center: center(cell.vertices),
    orientation: orientation(cell.vertices),
    generation: cell.generation,
    parentId: cell.parentId,
  }));
}

const tileCountCache = new Map<number, number>();

export function sqrtChiTileCount(steps: number) {
  const depth = Math.max(1, Math.min(SQRT_CHI_MAX_STEPS, Math.round(steps)));
  const cached = tileCountCache.get(depth);
  if (cached !== undefined) return cached;
  const count = createSqrtChiTrianglePatch(depth).length;
  tileCountCache.set(depth, count);
  return count;
}

const bounds = {
  minX: Math.min(...rootTriangle.map(point => point.x)),
  maxX: Math.max(...rootTriangle.map(point => point.x)),
  minY: Math.min(...rootTriangle.map(point => point.y)),
  maxY: Math.max(...rootTriangle.map(point => point.y)),
};

export const SQRT_CHI_VIEW_BOUNDS = {
  minX: bounds.minX - (bounds.maxX - bounds.minX) * 0.025,
  maxX: bounds.maxX + (bounds.maxX - bounds.minX) * 0.025,
  minY: bounds.minY - (bounds.maxY - bounds.minY) * 0.045,
  maxY: bounds.maxY + (bounds.maxY - bounds.minY) * 0.045,
};

export const sqrtChiTriangle: PolygonTilingFamily<SqrtChiTriangleTile> = {
  id: 'sqrt-chi-triangle-substitution',
  name: 'Pegg √χ triangle substitution',
  symmetryOrder: 1,
  kindLabels: Object.fromEntries(
    childPointIndices.map((_, index) => [
      `sqrt-chi-${index}`,
      `√χ triangle family ${index + 1}`,
    ]),
  ),
  createPatch: createSqrtChiTrianglePatch,
};

export function validateSqrtChiSubstitution() {
  const parentArea = triangleArea(rootTriangle);
  const children = childPointIndices.map(indices => indices.map(index => sourcePoints[index]));
  const childArea = children.reduce((sum, vertices) => sum + triangleArea(vertices), 0);
  const rootSideLengths = rootTriangle.map((point, index) => {
    const next = rootTriangle[(index + 1) % rootTriangle.length];
    return Math.hypot(next.x - point.x, next.y - point.y);
  }).sort((a, b) => a - b);
  const childSideRatiosMatch = children.every(vertices => {
    const lengths = vertices.map((point, index) => {
      const next = vertices[(index + 1) % vertices.length];
      return Math.hypot(next.x - point.x, next.y - point.y);
    }).sort((a, b) => a - b);
    const scale = lengths[0] / rootSideLengths[0];
    return lengths.every((length, index) =>
      Math.abs(length / scale - rootSideLengths[index]) < 1e-8);
  });
  return {
    ok: Math.abs(parentArea - childArea) < 1e-8 && childSideRatiosMatch,
    parentArea,
    childArea,
    childSideRatiosMatch,
    positiveRoot: SQRT_CHI_ROOT,
  };
}
