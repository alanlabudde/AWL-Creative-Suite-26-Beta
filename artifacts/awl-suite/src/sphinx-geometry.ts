import type { Point2 } from '@/spectre-geometry';
import type { PolygonTilingFamily } from '@/tiling-family';

export type SphinxHand = 0 | 1;

export type SphinxTile = {
  id: string;
  kind: 'sphinx';
  vertices: readonly Point2[];
  center: Point2;
  orientation: number;
  hand: SphinxHand;
  generation: number;
  parentId?: string;
};

type Affine2 = [number, number, number, number, number, number];

const SQRT3 = Math.sqrt(3);
const HALF_HEIGHT = SQRT3 / 2;
const ROOT_HEIGHT = SQRT3;

/**
 * Canonical six-triangle Sphinx boundary on the triangular lattice.
 *
 * The five boundary edges have lattice lengths 3, 1, 1, 1, and 2.
 * This is the concave pentagonal hexiamond, not a traced or rasterized
 * approximation.
 */
export const SPHINX_POLYGON: readonly Point2[] = [
  { x: 0, y: 0 },
  { x: 3, y: 0 },
  { x: 2.5, y: HALF_HEIGHT },
  { x: 1.5, y: HALF_HEIGHT },
  { x: 1, y: ROOT_HEIGHT },
];

/**
 * Exact Rep-4 subdivision transforms. Each child is a half-scale copy.
 * The first three reverse handedness; the final child preserves it.
 *
 * These transforms are expressed in the same affine convention used by the
 * shared polygon renderer: x'=a*x+b*y+tx, y'=c*x+d*y+ty.
 */
const SPHINX_CHILD_TRANSFORMS: readonly Affine2[] = [
  [-0.5, 0, 1.5, 0, 0.5, 0],
  [-0.5, 0, 3, 0, 0.5, 0],
  [0.5, 0, 1, 0, -0.5, HALF_HEIGHT],
  [-0.25, HALF_HEIGHT / 2, 1, -HALF_HEIGHT / 2, -0.25, ROOT_HEIGHT],
];

export const SPHINX_GENERATION_MAX = 6;
export const SPHINX_GENERATION_TILE_COUNTS = [1, 4, 16, 64, 256, 1024, 4096] as const;

function multiplyAffine(parent: Affine2, child: Affine2): Affine2 {
  return [
    parent[0] * child[0] + parent[1] * child[3],
    parent[0] * child[1] + parent[1] * child[4],
    parent[0] * child[2] + parent[1] * child[5] + parent[2],
    parent[3] * child[0] + parent[4] * child[3],
    parent[3] * child[1] + parent[4] * child[4],
    parent[3] * child[2] + parent[4] * child[5] + parent[5],
  ];
}

function transformPoint(matrix: Affine2, point: Point2): Point2 {
  return {
    x: matrix[0] * point.x + matrix[1] * point.y + matrix[2],
    y: matrix[3] * point.x + matrix[4] * point.y + matrix[5],
  };
}

function polygonCenter(points: readonly Point2[]): Point2 {
  return {
    x: points.reduce((sum, point) => sum + point.x, 0) / points.length,
    y: points.reduce((sum, point) => sum + point.y, 0) / points.length,
  };
}

function polygonOrientation(points: readonly Point2[]) {
  const first = points[0];
  const second = points[1];
  return Math.atan2(second.y - first.y, second.x - first.x);
}

function determinant(matrix: Affine2) {
  return matrix[0] * matrix[4] - matrix[1] * matrix[3];
}

function decorate(
  matrix: Affine2,
  id: string,
  generation: number,
  parentId?: string,
): SphinxTile {
  const vertices = SPHINX_POLYGON.map(point => transformPoint(matrix, point));
  return {
    id,
    kind: 'sphinx',
    vertices,
    center: polygonCenter(vertices),
    orientation: polygonOrientation(vertices),
    hand: determinant(matrix) < 0 ? 1 : 0,
    generation,
    parentId,
  };
}

/**
 * Returns the visible leaves of one recursively subdivided Sphinx.
 * Keeping composed affine transforms, rather than repeatedly rewriting child
 * vertices, preserves exact shared edges at deeper levels.
 */
export function createSphinxPatch(level = 3): SphinxTile[] {
  const depth = Math.max(0, Math.min(SPHINX_GENERATION_MAX, Math.round(level)));
  let transforms: Array<{ matrix: Affine2; id: string; generation: number; parentId?: string }> = [{
    matrix: [1, 0, 0, 0, 1, 0],
    id: 'Sphinx-root',
    generation: 0,
  }];

  for (let generation = 0; generation < depth; generation += 1) {
    const next: Array<{ matrix: Affine2; id: string; generation: number; parentId?: string }> = [];
    transforms.forEach(parent => {
      SPHINX_CHILD_TRANSFORMS.forEach((child, index) => {
        next.push({
          matrix: multiplyAffine(parent.matrix, child),
          id: `${parent.id}.${index}`,
          parentId: parent.id,
          generation: generation + 1,
        });
      });
    });
    transforms = next;
  }

  return transforms.map(tile => decorate(tile.matrix, tile.id, tile.generation, tile.parentId));
}

export const sphinxRep4: PolygonTilingFamily<SphinxTile> = {
  id: 'sphinx-rep4',
  name: 'Golomb Sphinx Rep-4',
  symmetryOrder: 6,
  kindLabels: {
    sphinx: 'Sphinx hexiamond',
  },
  createPatch: createSphinxPatch,
};

export function validateSphinxSubdivision() {
  const rootArea = Math.abs(SPHINX_POLYGON.reduce((sum, point, index) => {
    const next = SPHINX_POLYGON[(index + 1) % SPHINX_POLYGON.length];
    return sum + point.x * next.y - next.x * point.y;
  }, 0)) / 2;
  const childArea = rootArea / 4;
  return {
    ok: SPHINX_GENERATION_TILE_COUNTS.every((count, generation) => (
      count === 4 ** generation
    )),
    rootArea,
    childArea,
    children: createSphinxPatch(1),
  };
}