import type { Point2 } from '@/spectre-geometry';
import type { PolygonTilingFamily } from '@/tiling-family';

const STEP = Math.PI / 7;
const EPSILON = 1e-9;

export const DANZER_EDGE_LENGTHS = {
  a: Math.sin(STEP),
  b: Math.sin(2 * STEP),
  c: Math.sin(3 * STEP),
} as const;

const { a: A, b: B, c: C } = DANZER_EDGE_LENGTHS;
const A_B = A + B;
const B_C = B + C;
const A_B_C = A + B + C;
const B_C_C = B + 2 * C;

export const DANZER_INFLATION = 1 + B / A;
export const DANZER_GENERATION_MAX = 5;
export const DANZER_GENERATION_TILE_COUNTS = [1, 8, 61, 475, 3721, 29196] as const;

export type DanzerShape = 'T0' | 'T1' | 'T2';

type TrianglePoints = readonly [Point2, Point2, Point2];

type OrientedTriangle = {
  shape: DanzerShape;
  points: TrianglePoints;
};

export type DanzerTriangle = {
  id: string;
  kind: DanzerShape;
  vertices: TrianglePoints;
  center: Point2;
  orientation: number;
  generation: number;
  parentId?: string;
  hand: 0 | 1;
};

function lerp(a: Point2, b: Point2, amount: number): Point2 {
  return {
    x: a.x + (b.x - a.x) * amount,
    y: a.y + (b.y - a.y) * amount,
  };
}

function signedArea(points: TrianglePoints) {
  const [a, b, c] = points;
  return (b.x - a.x) * (c.y - a.y) - (b.y - a.y) * (c.x - a.x);
}

function centre(points: TrianglePoints): Point2 {
  return {
    x: (points[0].x + points[1].x + points[2].x) / 3,
    y: (points[0].y + points[1].y + points[2].y) / 3,
  };
}

function phase(points: TrianglePoints) {
  const angle = Math.atan2(
    points[1].y - points[0].y,
    points[1].x - points[0].x,
  );
  return ((Math.round(angle / STEP) % 14) + 14) % 14;
}

function canonicalAcuteTriangle(): OrientedTriangle {
  const height = Math.sqrt(C * C - (A * A) / 4);
  return {
    shape: 'T1',
    points: [
      { x: 0, y: 0 },
      { x: A, y: 0 },
      { x: A / 2, y: height },
    ],
  };
}

function scaleAboutIncentre(
  tile: OrientedTriangle,
  factor: number,
): OrientedTriangle {
  const [p0, p1, p2] = tile.points;
  // T1 has side lengths C, C, A opposite p0, p1, p2.
  const weight = 2 * C + A;
  const incenter = {
    x: (C * p0.x + C * p1.x + A * p2.x) / weight,
    y: (C * p0.y + C * p1.y + A * p2.y) / weight,
  };
  return {
    shape: tile.shape,
    points: tile.points.map(point => ({
      x: (point.x - incenter.x) * factor,
      y: (point.y - incenter.y) * factor,
    })) as unknown as TrianglePoints,
  };
}

/**
 * Exact Nischke–Danzer subdivision, transcribed from the archived rule and
 * the Apache-2.0 plotz_rs coordinate implementation.
 */
export function subdivideDanzer(tile: OrientedTriangle): OrientedTriangle[] {
  const p = tile.points;

  if (tile.shape === 'T0') {
    const a = p[2];
    const f = p[1];
    const h = p[0];
    const b = lerp(a, h, C / B_C_C);
    const d = lerp(a, h, B_C / B_C_C);
    const c = lerp(a, f, C / A_B_C);
    const e = lerp(a, f, B_C / A_B_C);
    const g = lerp(f, h, B / A_B);

    return [
      { shape: 'T1', points: [b, c, a] },
      { shape: 'T0', points: [c, b, d] },
      { shape: 'T2', points: [c, e, d] },
      { shape: 'T0', points: [f, e, d] },
      { shape: 'T2', points: [d, g, f] },
      { shape: 'T0', points: [h, g, d] },
    ];
  }

  if (tile.shape === 'T1') {
    const a = p[0];
    const h = p[1];
    const d = p[2];
    const b = lerp(a, d, C / B_C_C);
    const c = lerp(a, d, B_C / B_C_C);
    const g = lerp(a, h, A / A_B);
    const i = lerp(h, d, C / B_C_C);
    const e = lerp(h, i, B_C / C);
    const f = lerp(g, e, B / B_C);

    return [
      { shape: 'T1', points: [f, b, a] },
      { shape: 'T0', points: [a, g, f] },
      { shape: 'T2', points: [h, g, f] },
      { shape: 'T1', points: [i, f, h] },
      { shape: 'T0', points: [f, i, e] },
      { shape: 'T0', points: [f, b, c] },
      { shape: 'T1', points: [c, e, f] },
      { shape: 'T1', points: [c, e, d] },
    ];
  }

  const e = p[0];
  const k = p[1];
  const a = p[2];
  const i = lerp(e, k, C / A_B_C);
  const j = lerp(e, k, B_C / A_B_C);
  const c = lerp(k, a, B_C / A_B_C);
  const h = lerp(k, a, C / A_B_C);
  const g = lerp(e, h, B_C / A_B_C);
  const f = lerp(e, h, C / A_B_C);
  const b = lerp(e, a, B_C / B_C_C);
  const d = lerp(e, a, C / B_C_C);

  return [
    { shape: 'T1', points: [d, f, e] },
    { shape: 'T0', points: [f, d, b] },
    { shape: 'T2', points: [b, g, f] },
    { shape: 'T0', points: [h, g, b] },
    { shape: 'T2', points: [b, c, h] },
    { shape: 'T0', points: [a, c, b] },
    { shape: 'T1', points: [f, i, e] },
    { shape: 'T0', points: [i, f, g] },
    { shape: 'T2', points: [g, j, i] },
    { shape: 'T0', points: [k, j, g] },
    { shape: 'T1', points: [g, h, k] },
  ];
}

function decorate(
  tile: OrientedTriangle,
  id: string,
  generation: number,
  parentId?: string,
): DanzerTriangle {
  return {
    id,
    kind: tile.shape,
    vertices: tile.points,
    center: centre(tile.points),
    orientation: phase(tile.points),
    generation,
    parentId,
    hand: signedArea(tile.points) >= 0 ? 0 : 1,
  };
}

/**
 * Creates a bounded exact substitution patch. The same root supertile is
 * subdivided in place at each level, so all levels describe the same outer
 * boundary and differ only by their internal inflation depth.
 */
export function createDanzerPatch(level = 3): DanzerTriangle[] {
  const depth = Math.max(0, Math.min(DANZER_GENERATION_MAX, Math.round(level)));
  let tiles: Array<OrientedTriangle & { id: string; generation: number; parentId?: string }> = [{
    ...canonicalAcuteTriangle(),
    id: 'T1-root',
    generation: 0,
  }];

  for (let current = 0; current < depth; current += 1) {
    const next: Array<OrientedTriangle & { id: string; generation: number; parentId?: string }> = [];
    for (const tile of tiles) {
      subdivideDanzer(tile).forEach((child, index) => {
        next.push({
          ...child,
          id: `${tile.id}.${index}`,
          parentId: tile.id,
          generation: current + 1,
        });
      });
    }
    tiles = next;
  }

  return tiles.map(tile => decorate(tile, tile.id, tile.generation, tile.parentId));
}

export const danzerSevenfold: PolygonTilingFamily<DanzerTriangle> = {
  id: 'danzer-sevenfold',
  name: 'Danzer sevenfold triangles',
  symmetryOrder: 7,
  kindLabels: {
    T0: 'T0 scalene',
    T1: 'T1 acute isosceles',
    T2: 'T2 isosceles',
  },
  createPatch: createDanzerPatch,
};

export function validateDanzerSubdivision() {
  const expected: Record<DanzerShape, Record<DanzerShape, number>> = {
    T0: { T0: 3, T1: 1, T2: 2 },
    T1: { T0: 3, T1: 4, T2: 1 },
    T2: { T0: 5, T1: 3, T2: 3 },
  };
  const failures: string[] = [];
  (Object.keys(expected) as DanzerShape[]).forEach(shape => {
    const counts = subdivideDanzer({
      shape,
      points: canonicalAcuteTriangle().points,
    }).reduce<Record<DanzerShape, number>>((result, child) => {
      result[child.shape] += 1;
      return result;
    }, { T0: 0, T1: 0, T2: 0 });
    (Object.keys(expected[shape]) as DanzerShape[]).forEach(child => {
      if (counts[child] !== expected[shape][child]) {
        failures.push(`${shape}->${child}: expected ${expected[shape][child]}, got ${counts[child]}`);
      }
    });
  });
  return {
    ok: failures.length === 0,
    failures,
    inflation: DANZER_INFLATION,
    counts: DANZER_GENERATION_TILE_COUNTS,
    epsilon: EPSILON,
  };
}