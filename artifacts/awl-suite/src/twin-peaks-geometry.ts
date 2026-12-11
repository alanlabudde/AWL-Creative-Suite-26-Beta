import type { Point2 } from '@/spectre-geometry';
import type { PolygonTile, PolygonTilingFamily } from '@/tiling-family';

/**
 * Karl Scherer's five-piece Twin Peaks pentagon from the Wolfram
 * Demonstration "Irreptiles". Coordinates are the exact source diagram's
 * triangular-grid coordinates expressed in Cartesian form.
 */
const SQRT3 = Math.sqrt(3);

export const TWIN_PEAKS_PENTAGON: readonly Point2[] = [
  { x: 1, y: 0 },
  { x: 17, y: 0 },
  { x: 13, y: 4 * SQRT3 },
  { x: 11, y: 2 * SQRT3 },
  { x: 7, y: 6 * SQRT3 },
];

/** Five exact similar copies, in their positions inside the parent. */
export const TWIN_PEAKS_CHILDREN: readonly (readonly Point2[])[] = [
  [
    { x: 1, y: 0 },
    { x: 7, y: 0 },
    { x: 5.5, y: 1.5 * SQRT3 },
    { x: 11.5, y: 1.5 * SQRT3 },
    { x: 7, y: 6 * SQRT3 },
  ],
  [
    { x: 7, y: 0 },
    { x: 5.5, y: 1.5 * SQRT3 },
    { x: 9.5, y: 1.5 * SQRT3 },
    { x: 8.5, y: 0.5 * SQRT3 },
    { x: 8, y: SQRT3 },
  ],
  [
    { x: 9.5, y: 1.5 * SQRT3 },
    { x: 8.5, y: 0.5 * SQRT3 },
    { x: 8, y: SQRT3 },
    { x: 7, y: 0 },
    { x: 11, y: 0 },
  ],
  [
    { x: 9.5, y: 1.5 * SQRT3 },
    { x: 11, y: 0 },
    { x: 13, y: 2 * SQRT3 },
    { x: 11, y: 2 * SQRT3 },
    { x: 11.5, y: 1.5 * SQRT3 },
  ],
  [
    { x: 13, y: 2 * SQRT3 },
    { x: 11, y: 2 * SQRT3 },
    { x: 13, y: 4 * SQRT3 },
    { x: 17, y: 0 },
    { x: 11, y: 0 },
  ],
];

export const TWIN_PEAKS_GENERATION_MAX = 6;
export const TWIN_PEAKS_PARALLELOGRAM_DEFAULT_GENERATION = 4;
export const TWIN_PEAKS_GENERATION_TILE_COUNTS = Array.from(
  { length: TWIN_PEAKS_GENERATION_MAX + 1 },
  (_, level) => 5 ** level,
);

type Similarity = {
  a: number;
  b: number;
  c: number;
  d: number;
  tx: number;
  ty: number;
};

const IDENTITY: Similarity = { a: 1, b: 0, c: 0, d: 1, tx: 0, ty: 0 };

function applyTransform(transform: Similarity, point: Point2): Point2 {
  return {
    x: transform.a * point.x + transform.b * point.y + transform.tx,
    y: transform.c * point.x + transform.d * point.y + transform.ty,
  };
}

function composeTransforms(outer: Similarity, inner: Similarity): Similarity {
  return {
    a: outer.a * inner.a + outer.b * inner.c,
    b: outer.a * inner.b + outer.b * inner.d,
    c: outer.c * inner.a + outer.d * inner.c,
    d: outer.c * inner.b + outer.d * inner.d,
    tx: outer.a * inner.tx + outer.b * inner.ty + outer.tx,
    ty: outer.c * inner.tx + outer.d * inner.ty + outer.ty,
  };
}

/**
 * Find the direct or reflected similarity mapping the parent pentagon onto
 * one child. Reflection is necessary for two pieces in the published split.
 */
function findChildTransform(child: readonly Point2[]): Similarity {
  const count = TWIN_PEAKS_PENTAGON.length;
  const tolerance = 1e-8;

  for (const reflected of [false, true]) {
    for (let parentStart = 0; parentStart < count; parentStart += 1) {
      const parentNext = TWIN_PEAKS_PENTAGON[(parentStart + 1) % count];
      const parentOrigin = TWIN_PEAKS_PENTAGON[parentStart];
      const px = parentNext.x - parentOrigin.x;
      const py = parentNext.y - parentOrigin.y;
      const denominator = px * px + py * py;

      for (let childStart = 0; childStart < count; childStart += 1) {
        for (const childDirection of [1, -1]) {
          const childOrigin = child[childStart];
          const childNext = child[(childStart + childDirection + count) % count];
          const qx = childNext.x - childOrigin.x;
          const qy = childNext.y - childOrigin.y;

          let a: number;
          let b: number;
          let c: number;
          let d: number;
          if (reflected) {
            a = (qx * px - qy * py) / denominator;
            b = (qx * py + qy * px) / denominator;
            c = b;
            d = -a;
          } else {
            a = (qx * px + qy * py) / denominator;
            b = (qx * py - qy * px) / denominator;
            c = -b;
            d = a;
          }

          const transform: Similarity = {
            a,
            b,
            c,
            d,
            tx: childOrigin.x - a * parentOrigin.x - b * parentOrigin.y,
            ty: childOrigin.y - c * parentOrigin.x - d * parentOrigin.y,
          };

          for (let parentDirection of [1, -1]) {
            let matches = true;
            for (let offset = 0; offset < count; offset += 1) {
              const parentIndex = (parentStart + parentDirection * offset + count * 2) % count;
              const childIndex = (childStart + childDirection * offset + count * 2) % count;
              const mapped = applyTransform(transform, TWIN_PEAKS_PENTAGON[parentIndex]);
              const target = child[childIndex];
              if (Math.hypot(mapped.x - target.x, mapped.y - target.y) > tolerance) {
                matches = false;
                break;
              }
            }
            if (matches) return transform;
          }
        }
      }
    }
  }

  throw new Error('Twin Peaks source child is not an exact similar copy of its parent.');
}

const CHILD_TRANSFORMS = TWIN_PEAKS_CHILDREN.map(findChildTransform);

function polygonCentroid(vertices: readonly Point2[]): Point2 {
  let twiceArea = 0;
  let xSum = 0;
  let ySum = 0;
  vertices.forEach((point, index) => {
    const next = vertices[(index + 1) % vertices.length];
    const cross = point.x * next.y - next.x * point.y;
    twiceArea += cross;
    xSum += (point.x + next.x) * cross;
    ySum += (point.y + next.y) * cross;
  });
  if (Math.abs(twiceArea) < 1e-10) {
    return vertices.reduce((sum, point) => ({
      x: sum.x + point.x / vertices.length,
      y: sum.y + point.y / vertices.length,
    }), { x: 0, y: 0 });
  }
  return { x: xSum / (3 * twiceArea), y: ySum / (3 * twiceArea) };
}

function createTile(
  vertices: readonly Point2[],
  transform: Similarity,
  generation: number,
  id: string,
  parentId?: string,
  childIndex?: number,
): PolygonTile {
  const angle = Math.atan2(transform.c, transform.a);
  const hand: 0 | 1 = transform.a * transform.d - transform.b * transform.c < 0 ? 1 : 0;
  return {
    id,
    kind: childIndex === undefined ? 'twin-peaks-root' : `twin-peaks-child-${childIndex + 1}`,
    vertices,
    center: polygonCentroid(vertices),
    orientation: angle,
    hand,
    generation,
    parentId,
  };
}

function safeGeneration(level: number) {
  return Math.max(0, Math.min(TWIN_PEAKS_GENERATION_MAX, Math.floor(level)));
}

export function twinPeaksPentagon(level: number): readonly PolygonTile[] {
  const targetLevel = safeGeneration(level);
  let tiles: Array<PolygonTile & { transform: Similarity }> = [{
    ...createTile(TWIN_PEAKS_PENTAGON, IDENTITY, 0, 'tp-root'),
    transform: IDENTITY,
  }];

  for (let generation = 1; generation <= targetLevel; generation += 1) {
    const nextTiles: Array<PolygonTile & { transform: Similarity }> = [];
    for (const parent of tiles) {
      CHILD_TRANSFORMS.forEach((childTransform, childIndex) => {
        const transform = composeTransforms(parent.transform, childTransform);
        const vertices = TWIN_PEAKS_CHILDREN[childIndex].map(point =>
          applyTransform(parent.transform, point),
        );
        const id = `${parent.id}.${childIndex + 1}`;
        nextTiles.push({
          ...createTile(vertices, transform, generation, id, parent.id, childIndex),
          transform,
        });
      });
    }
    tiles = nextTiles;
  }

  return tiles.map(({ transform: _transform, ...tile }) => tile);
}

export const TWIN_PEAKS_PARALLELOGRAM_BOUNDS = {
  minX: 1,
  maxX: 23,
  minY: 0,
  maxY: 6 * SQRT3,
} as const;
export const TWIN_PEAKS_PARALLELOGRAM_VERTICES: readonly Point2[] = [
  { x: 17, y: 0 },
  { x: 23, y: 6 * SQRT3 },
  { x: 7, y: 6 * SQRT3 },
  { x: 1, y: 0 },
];

/**
 * Two copies of the recursive patch form an exact parallelogram. The second
 * parent is the first rotated 180° about (12, 3√3), sharing the length-8 edge.
 */
export function twinPeaksParallelogramPatch(level: number): readonly PolygonTile[] {
  const firstCopy = twinPeaksPentagon(level);
  const secondCopy = firstCopy.map(tile => {
    const path = tile.id.split('.').slice(1).join('.');
    const parentPath = tile.parentId?.split('.').slice(1).join('.');
    return {
      ...tile,
      id: path ? `tp-rot180.${path}` : 'tp-rot180',
      parentId: tile.parentId ? (parentPath ? `tp-rot180.${parentPath}` : 'tp-rot180') : undefined,
      vertices: tile.vertices.map(point => ({
        x: 24 - point.x,
        y: 6 * SQRT3 - point.y,
      })),
      center: {
        x: 24 - tile.center.x,
        y: 6 * SQRT3 - tile.center.y,
      },
      orientation: tile.orientation + Math.PI,
    };
  });
  return [...firstCopy, ...secondCopy];
}

export const twinPeaksIrrep5: PolygonTilingFamily = {
  id: 'twin-peaks-irreptile',
  name: 'Twin Peaks pentagon',
  symmetryOrder: 1,
  kindLabels: {
    'twin-peaks-root': 'parent pentagon',
    'twin-peaks-child-1': 'large child',
    'twin-peaks-child-2': 'small child 1',
    'twin-peaks-child-3': 'small child 2',
    'twin-peaks-child-4': 'small child 3',
    'twin-peaks-child-5': 'medium child',
  },
  createPatch: twinPeaksPentagon,
};

export const twinPeaksParallelogram: PolygonTilingFamily = {
  ...twinPeaksIrrep5,
  id: 'twin-peaks-irreptile-parallelogram',
  name: 'Twin Peaks parallelogram',
  createPatch: twinPeaksParallelogramPatch,
};
