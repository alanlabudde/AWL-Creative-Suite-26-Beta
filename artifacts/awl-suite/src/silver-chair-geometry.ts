import type { Point2 } from '@/spectre-geometry';
import type { PolygonTilingFamily } from '@/tiling-family';

export type SilverChairVariant = 'silver-chair-a' | 'silver-chair-b';

export type SilverChairTile = {
  id: string;
  kind: SilverChairVariant;
  vertices: readonly Point2[];
  center: Point2;
  orientation: number;
  hand: 0 | 1;
  generation: number;
  parentId?: string;
};

type Affine2 = [number, number, number, number, number, number];
type ChildRule = {
  scale: number;
  quarterTurns: 0 | 1 | 2 | 3;
  reflectX: boolean;
  minX: number;
  minY: number;
};

const Q = Math.SQRT2 - 1;
const SQRT_Q = Math.sqrt(Q);
const Q_3_HALVES = Q * SQRT_Q;
const HEIGHT = SQRT_Q + Q_3_HALVES;
const ONE_MINUS_Q = 1 - Q;

/**
 * Both diagrams use q = √2 − 1. Their outlines differ in which of q and
 * 1−q forms the inside step and the short lower leg.
 */
export const SILVER_CHAIR_POLYGONS: Readonly<Record<SilverChairVariant, readonly Point2[]>> = {
  'silver-chair-a': [
    { x: 0, y: 0 },
    { x: 1, y: 0 },
    { x: 1, y: SQRT_Q },
    { x: ONE_MINUS_Q, y: SQRT_Q },
    { x: ONE_MINUS_Q, y: HEIGHT },
    { x: 0, y: HEIGHT },
  ],
  'silver-chair-b': [
    { x: 0, y: 0 },
    { x: 1, y: 0 },
    { x: 1, y: SQRT_Q },
    { x: Q, y: SQRT_Q },
    { x: Q, y: HEIGHT },
    { x: 0, y: HEIGHT },
  ],
};

export type SilverChairDiagonalSubdivision = {
  diagonals: readonly [readonly [Point2, Point2], readonly [Point2, Point2]];
  intersection: Point2;
  /** Three corner triangles followed by the remaining concave L-shaped region. */
  regions: readonly [
    readonly [Point2, Point2, Point2],
    readonly [Point2, Point2, Point2],
    readonly [Point2, Point2, Point2],
    readonly [Point2, Point2, Point2, Point2, Point2],
  ];
};

/**
 * Crosses the two longest interior diagonals of either source Silver Chair.
 * The cut produces three triangles plus one concave five-vertex remainder.
 * The vertex pairing remains valid under every similarity transform used by
 * the recursive chair rules.
 */
export function createSilverChairDiagonalSubdivision(
  vertices: readonly Point2[],
): SilverChairDiagonalSubdivision | null {
  if (vertices.length !== 6) return null;
  const v = vertices;
  const firstDiagonal: readonly [Point2, Point2] = [v[0], v[2]];
  const secondDiagonal: readonly [Point2, Point2] = [v[1], v[5]];
  const [a, b] = firstDiagonal;
  const [c, d] = secondDiagonal;
  const ab = { x: b.x - a.x, y: b.y - a.y };
  const cd = { x: d.x - c.x, y: d.y - c.y };
  const denominator = ab.x * cd.y - ab.y * cd.x;
  if (Math.abs(denominator) < 1e-12) return null;
  const ac = { x: c.x - a.x, y: c.y - a.y };
  const t = (ac.x * cd.y - ac.y * cd.x) / denominator;
  const u = (ac.x * ab.y - ac.y * ab.x) / denominator;
  if (t < -1e-9 || t > 1 + 1e-9 || u < -1e-9 || u > 1 + 1e-9) return null;
  const intersection = {
    x: a.x + ab.x * t,
    y: a.y + ab.y * t,
  };

  return {
    diagonals: [firstDiagonal, secondDiagonal],
    intersection,
    regions: [
      [v[0], v[1], intersection],
      [v[1], v[2], intersection],
      [v[5], v[0], intersection],
      [intersection, v[2], v[3], v[4], v[5]],
    ],
  };
}

const SILVER_CHAIR_CHILD_RULES: Readonly<Record<SilverChairVariant, readonly ChildRule[]>> = {
  'silver-chair-a': [
    { scale: SQRT_Q, quarterTurns: 1, reflectX: false, minX: Q, minY: 0 },
    { scale: ONE_MINUS_Q, quarterTurns: 2, reflectX: false, minX: 0, minY: SQRT_Q * ONE_MINUS_Q },
    { scale: Q, quarterTurns: 0, reflectX: true, minX: 0, minY: 0 },
    { scale: Q_3_HALVES, quarterTurns: 3, reflectX: false, minX: 0, minY: Q_3_HALVES },
  ],
  'silver-chair-b': [
    { scale: SQRT_Q, quarterTurns: 1, reflectX: true, minX: Q, minY: 0 },
    { scale: ONE_MINUS_Q, quarterTurns: 0, reflectX: false, minX: 0, minY: 0 },
    { scale: Q, quarterTurns: 2, reflectX: true, minX: 0, minY: ONE_MINUS_Q * HEIGHT },
    { scale: Q_3_HALVES, quarterTurns: 1, reflectX: true, minX: Q * Q, minY: SQRT_Q * ONE_MINUS_Q },
  ],
};

export const SILVER_CHAIR_GENERATION_MAX = 6;
export const SILVER_CHAIR_GENERATION_TILE_COUNTS = [1, 4, 16, 64, 256, 1024, 4096] as const;
export const SILVER_CHAIR_RATIO = Q;

export type SilverChairFocusBounds = Readonly<{
  minX: number;
  maxX: number;
  minY: number;
  maxY: number;
}>;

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

function childTransform(variant: SilverChairVariant, rule: ChildRule): Affine2 {
  const angle = rule.quarterTurns * Math.PI / 2;
  const cos = Math.round(Math.cos(angle));
  const sin = Math.round(Math.sin(angle));
  const reflect = rule.reflectX ? -1 : 1;
  const a = rule.scale * cos * reflect;
  const b = -rule.scale * sin;
  const c = rule.scale * sin * reflect;
  const d = rule.scale * cos;
  const rotated = SILVER_CHAIR_POLYGONS[variant].map(point => ({
    x: cos * reflect * point.x - sin * point.y,
    y: sin * reflect * point.x + cos * point.y,
  }));
  const minX = Math.min(...rotated.map(point => point.x));
  const minY = Math.min(...rotated.map(point => point.y));
  return [
    a,
    b,
    rule.minX - rule.scale * minX,
    c,
    d,
    rule.minY - rule.scale * minY,
  ];
}

function polygonCenter(vertices: readonly Point2[]): Point2 {
  return {
    x: vertices.reduce((sum, point) => sum + point.x, 0) / vertices.length,
    y: vertices.reduce((sum, point) => sum + point.y, 0) / vertices.length,
  };
}

function signedArea(vertices: readonly Point2[]) {
  return vertices.reduce((sum, point, index) => {
    const next = vertices[(index + 1) % vertices.length];
    return sum + point.x * next.y - next.x * point.y;
  }, 0) / 2;
}

function decorate(
  variant: SilverChairVariant,
  matrix: Affine2,
  id: string,
  generation: number,
  parentId?: string,
): SilverChairTile {
  const vertices = SILVER_CHAIR_POLYGONS[variant].map(point => transformPoint(matrix, point));
  return {
    id,
    kind: variant,
    vertices,
    center: polygonCenter(vertices),
    orientation: Math.atan2(
      vertices[1].y - vertices[0].y,
      vertices[1].x - vertices[0].x,
    ),
    hand: matrix[0] * matrix[4] - matrix[1] * matrix[3] < 0 ? 1 : 0,
    generation,
    parentId,
  };
}

export function createSilverChairPatch(
  variant: SilverChairVariant,
  level = 3,
): SilverChairTile[] {
  const depth = Math.max(0, Math.min(SILVER_CHAIR_GENERATION_MAX, Math.round(level)));
  let tiles: Array<{ matrix: Affine2; id: string; generation: number; parentId?: string }> = [{
    matrix: [1, 0, 0, 0, 1, 0],
    id: variant,
    generation: 0,
  }];
  const rules = SILVER_CHAIR_CHILD_RULES[variant].map(rule => childTransform(variant, rule));
  for (let generation = 0; generation < depth; generation += 1) {
    const next: typeof tiles = [];
    tiles.forEach(parent => {
      rules.forEach((child, index) => {
        next.push({
          matrix: multiplyAffine(parent.matrix, child),
          id: `${parent.id}.${index}`,
          generation: generation + 1,
          parentId: parent.id,
        });
      });
    });
    tiles = next;
  }
  return tiles.map(tile => decorate(
    variant,
    tile.matrix,
    tile.id,
    tile.generation,
    tile.parentId,
  ));
}

/**
 * Bounds for a recursive parent selected by its child-index path. These bounds
 * let the shared inspector fit an existing subdivision to the viewport without
 * placing any extra chairs around the parent patch.
 */
export function getSilverChairFocusBounds(
  variant: SilverChairVariant,
  childPath: readonly number[],
): SilverChairFocusBounds | undefined {
  if (childPath.length === 0) return undefined;
  if (childPath.length > SILVER_CHAIR_GENERATION_MAX
    || childPath.some(index => !Number.isInteger(index) || index < 0 || index > 3)) {
    return undefined;
  }
  const tileId = `${variant}.${childPath.join('.')}`;
  const tile = createSilverChairPatch(variant, childPath.length).find(candidate => candidate.id === tileId);
  if (!tile) return undefined;
  return {
    minX: Math.min(...tile.vertices.map(point => point.x)),
    maxX: Math.max(...tile.vertices.map(point => point.x)),
    minY: Math.min(...tile.vertices.map(point => point.y)),
    maxY: Math.max(...tile.vertices.map(point => point.y)),
  };
}

export const silverChairA: PolygonTilingFamily<SilverChairTile> = {
  id: 'silver-chair-a',
  name: 'Silver Chair A · q = √2 − 1',
  symmetryOrder: 1,
  kindLabels: {
    'silver-chair-a': 'Silver chair A',
  },
  createPatch: level => createSilverChairPatch('silver-chair-a', level),
};

export const silverChairB: PolygonTilingFamily<SilverChairTile> = {
  id: 'silver-chair-b',
  name: 'Silver Chair B · q = √2 − 1',
  symmetryOrder: 1,
  kindLabels: {
    'silver-chair-b': 'Silver chair B',
  },
  createPatch: level => createSilverChairPatch('silver-chair-b', level),
};

function containsPoint(point: Point2, polygon: readonly Point2[]) {
  let inside = false;
  for (let index = 0, previous = polygon.length - 1; index < polygon.length; previous = index, index += 1) {
    const currentPoint = polygon[index];
    const previousPoint = polygon[previous];
    if ((currentPoint.y > point.y) !== (previousPoint.y > point.y)
      && point.x < ((previousPoint.x - currentPoint.x) * (point.y - currentPoint.y))
        / (previousPoint.y - currentPoint.y) + currentPoint.x) {
      inside = !inside;
    }
  }
  return inside;
}

export function validateSilverChairSubdivisions(samplesPerAxis = 80) {
  return (['silver-chair-a', 'silver-chair-b'] as const).map(variant => {
    const root = SILVER_CHAIR_POLYGONS[variant];
    const children = createSilverChairPatch(variant, 1);
    const rootArea = Math.abs(signedArea(root));
    const childArea = children.reduce((sum, tile) => sum + Math.abs(signedArea(tile.vertices)), 0);
    const maxY = Math.max(...root.map(point => point.y));
    let gaps = 0;
    let overlaps = 0;
    for (let row = 0; row < samplesPerAxis; row += 1) {
      const y = (row + 0.371) / samplesPerAxis * maxY;
      for (let column = 0; column < samplesPerAxis; column += 1) {
        const point = { x: (column + 0.219) / samplesPerAxis, y };
        if (!containsPoint(point, root)) continue;
        const coveringChildren = children.filter(tile => containsPoint(point, tile.vertices)).length;
        if (coveringChildren === 0) gaps += 1;
        if (coveringChildren > 1) overlaps += 1;
      }
    }
    return {
      variant,
      rootArea,
      childArea,
      areaError: Math.abs(rootArea - childArea),
      gaps,
      overlaps,
      ok: Math.abs(rootArea - childArea) < 1e-10 && gaps === 0 && overlaps === 0,
    };
  });
}
