import type { Point2 } from '@/spectre-geometry';
import type { PolygonTilingFamily } from '@/tiling-family';

const RHO = 1.324717957244746;

// Ed Pegg Jr., AlgebraicSubstitutionTiling["RhoQuad"] (CC BY 4.0):
// https://resources.wolframcloud.com/FunctionRepository/resources/AlgebraicSubstitutionTiling
// The resource's SqrtSpace representation stores SIGNED SQUARED coordinates,
// not Cartesian coordinates. Its inverse is sign(q) * sqrt(abs(q)).
const signedSqrt = (value: number) => Math.sign(value) * Math.sqrt(Math.abs(value));
const points: readonly Point2[] = [
  { x: 1, y: 0 },
  { x: signedSqrt(1 + RHO / 4 - 3 * RHO * RHO / 4), y: signedSqrt(-3 * RHO / 4 + RHO * RHO / 4) },
  { x: signedSqrt(-RHO / 4 - RHO * RHO / 4), y: signedSqrt(-3 * RHO / 4 + RHO * RHO / 4) },
  { x: signedSqrt(-RHO * RHO / 4), y: signedSqrt(-1 + 3 * RHO * RHO / 4) },
  { x: 0, y: 0 },
  { x: signedSqrt(1 - RHO + RHO * RHO / 4), y: signedSqrt(-1 + 3 * RHO * RHO / 4) },
];

const rootIndices = [0, 1, 2, 3] as const;
const childIndices = [
  [3, 4, 1, 2],
  [1, 4, 5, 0],
] as const;
export const PLASTIC_RHO_SUBSTITUTION_LEVELS = [12, 16, 20, 24, 28] as const;
// An interior window of the supertile: neither square nor HDTV repeats or
// stretches the geometry. The complete supertile remains available to pan.
export const PLASTIC_RHO_VIEW_BOUNDS = {
  minX: -0.31, maxX: -0.09, minY: -0.51, maxY: -0.29,
};

export function plasticRhoTileCount(steps: number) {
  let counts = [1, 0, 0];
  for (let step = 0; step < Math.max(0, Math.min(28, Math.round(steps))); step += 1) {
    const [a, b, c] = counts;
    counts = [b, a + c, a];
  }
  return counts.reduce((sum, count) => sum + count, 0);
}

function polygon(indices: readonly number[]): readonly Point2[] {
  return indices.map(index => points[index]);
}

function signedArea(vertices: readonly Point2[]) {
  return vertices.reduce((sum, point, index) => {
    const next = vertices[(index + 1) % vertices.length];
    return sum + point.x * next.y - next.x * point.y;
  }, 0) / 2;
}

function rootBarycentric(point: Point2): readonly [number, number, number] {
  const [a, b, c] = points;
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const ex = c.x - a.x;
  const ey = c.y - a.y;
  const px = point.x - a.x;
  const py = point.y - a.y;
  const determinant = dx * ey - dy * ex;
  const u = (px * ey - py * ex) / determinant;
  const v = (dx * py - dy * px) / determinant;
  return [1 - u - v, u, v];
}

const pointWeights = points.map(rootBarycentric);

function mapFromRoot(pointIndex: number, target: readonly Point2[]): Point2 {
  const weights = pointWeights[pointIndex];
  return {
    x: weights.reduce((sum, weight, index) => sum + weight * target[index].x, 0),
    y: weights.reduce((sum, weight, index) => sum + weight * target[index].y, 0),
  };
}

function center(vertices: readonly Point2[]): Point2 {
  return vertices.reduce(
    (sum, point) => ({ x: sum.x + point.x / vertices.length, y: sum.y + point.y / vertices.length }),
    { x: 0, y: 0 },
  );
}

function orientation(vertices: readonly Point2[]) {
  const first = vertices[0];
  const second = vertices[1];
  return Math.atan2(second.y - first.y, second.x - first.x);
}

export type PlasticRhoTile = {
  id: string;
  kind: 'rho-A' | 'rho-B' | 'rho-C';
  substitutionType: 0 | 1 | 2;
  vertices: readonly Point2[];
  center: Point2;
  orientation: number;
  generation: number;
};

/**
 * Exact RhoQuad rules, using the same first-three-vertex areal map as the
 * published implementation: A -> B C, B -> A, C -> B.
 * Replacements conserve area but alter the supertile's outer boundary.
 * No reflected/translated seed lattice and no random geometric variation.
 */
export function createPlasticRhoPatch(steps = 24): PlasticRhoTile[] {
  const depth = Math.max(0, Math.min(28, Math.round(steps)));
  type Cell = { id: string; vertices: readonly Point2[]; type: 0 | 1 | 2 };
  let cells: Cell[] = [{ id: 'rho', vertices: polygon(rootIndices), type: 0 }];
  for (let step = 0; step < depth; step += 1) {
    const next: Cell[] = [];
    for (const cell of cells) {
      if (cell.type === 0) {
        childIndices.forEach((indices, index) => next.push({
          id: `${cell.id}.${index}`,
          vertices: indices.map(pointIndex => mapFromRoot(pointIndex, cell.vertices)),
          type: (index + 1) as 1 | 2,
        }));
      } else {
        next.push({ ...cell, type: (cell.type - 1) as 0 | 1 });
      }
    }
    cells = next;
  }
  return cells.map(cell => ({
    id: cell.id,
    kind: (['rho-A', 'rho-B', 'rho-C'] as const)[cell.type],
    substitutionType: cell.type,
    vertices: cell.vertices,
    center: center(cell.vertices),
    orientation: orientation(cell.vertices),
    generation: depth,
  }));
}

export const plasticRhoQuad: PolygonTilingFamily<PlasticRhoTile> = {
  id: 'plastic-rho-quad-substitution',
  name: 'Plastic rho-quad substitution',
  symmetryOrder: 1,
  kindLabels: {
    'rho-A': 'Rho-quad A · splits into B + C',
    'rho-B': 'Rho-quad B · becomes A',
    'rho-C': 'Rho-quad C · becomes B',
  },
  createPatch: createPlasticRhoPatch,
};

export function validatePlasticRhoReplacement() {
  const area = (vertices: readonly Point2[]) => Math.abs(signedArea(vertices));
  const parentArea = area(polygon(rootIndices));
  const children = childIndices.map(indices => polygon(indices));
  const childArea = children.reduce((sum, vertices) => sum + area(vertices), 0);
  const sharedEdge = children[0].some((first, index) => {
    const second = children[0][(index + 1) % children[0].length];
    return children[1].some((other, otherIndex) => {
      const otherNext = children[1][(otherIndex + 1) % children[1].length];
      return Math.hypot(first.x - otherNext.x, first.y - otherNext.y) < 1e-9
        && Math.hypot(second.x - other.x, second.y - other.y) < 1e-9;
    });
  });
  const parent = polygon(rootIndices);
  const edgeLengths = parent.map((point, index) => {
    const next = parent[(index + 1) % parent.length];
    return Math.hypot(next.x - point.x, next.y - point.y);
  }).sort((left, right) => left - right);
  const expectedRatios = [1, Math.sqrt(RHO), RHO, RHO * RHO];
  const observedRatios = edgeLengths.map(length => length / edgeLengths[0]);
  const sideRatiosMatch = observedRatios.every(
    (ratio, index) => Math.abs(ratio - expectedRatios[index]) < 1e-8,
  );
  const orientationMatches = Math.sign(signedArea(parent)) === Math.sign(signedArea(children[0]))
    && Math.sign(signedArea(parent)) === Math.sign(signedArea(children[1]));
  return {
    ok: Math.abs(parentArea - childArea) < 1e-9 && sharedEdge && sideRatiosMatch && orientationMatches,
    parentArea,
    childArea,
    sharedEdge,
    sideRatiosMatch,
    orientationMatches,
    plasticConstant: RHO,
  };
}
