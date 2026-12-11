export type Point2 = { x: number; y: number };
export type Affine2 = [number, number, number, number, number, number];
export type SpectreTileLabel =
  | 'Gamma'
  | 'Delta'
  | 'Theta'
  | 'Lambda'
  | 'Xi'
  | 'Pi'
  | 'Sigma'
  | 'Phi'
  | 'Psi';

export type SpectrePatchTile = {
  id: string;
  label: SpectreTileLabel;
  transform: Affine2;
};

const COS60 = Math.cos(Math.PI / 3);
const SIN60 = Math.sin(Math.PI / 3);

/**
 * The 14 edge moves used by the Hat/Turtle/Spectre family.
 * a = b = 1 gives the straight-edged Spectre polygon.
 *
 * This is the canonical construction used by the reusable
 * christianp/aperiodic-monotile source, kept here as data so the
 * inspector and future 3D graph builder share one geometry source.
 */
export function createSpectrePolygon(a = 1, b = 1): Point2[] {
  const moves: Point2[] = [
    { x: COS60 * b, y: SIN60 * b },
    { x: b, y: 0 },
    { x: 0, y: a },
    { x: SIN60 * a, y: COS60 * a },
    { x: COS60 * b, y: -SIN60 * b },
    { x: -COS60 * b, y: -SIN60 * b },
    { x: SIN60 * a, y: -COS60 * a },
    { x: 0, y: -a },
    { x: 0, y: -a },
    { x: -SIN60 * a, y: -COS60 * a },
    { x: -COS60 * b, y: SIN60 * b },
    { x: -b, y: 0 },
    { x: 0, y: a },
    { x: -SIN60 * a, y: COS60 * a },
  ];

  const points: Point2[] = [{ x: 0, y: 0 }];
  for (const move of moves) {
    const previous = points[points.length - 1];
    points.push({ x: previous.x + move.x, y: previous.y + move.y });
  }

  // The final move closes the polygon, so the repeated endpoint is removed.
  return points.slice(0, -1);
}

export const SPECTRE_POLYGON = createSpectrePolygon();
export const SPECTRE_EDGES = SPECTRE_POLYGON.map((_, index) => ({
  a: index,
  b: (index + 1) % SPECTRE_POLYGON.length,
}));

/*
 * The substitution rules below follow the compact recursive construction
 * from shrx/spectre (itself based on the Smith–Myers–Kaplan–Goodman-Strauss
 * Spectre substitution). The inspector keeps this as transforms plus one
 * canonical polygon, rather than storing a large SVG patch.
 */
const SQRT3 = Math.sqrt(3);
const TILING_POLYGON: Point2[] = [
  { x: 0, y: 0 },
  { x: 1, y: 0 },
  { x: 1.5, y: -SQRT3 / 2 },
  { x: 1.5 + SQRT3 / 2, y: 0.5 - SQRT3 / 2 },
  { x: 1.5 + SQRT3 / 2, y: 1.5 - SQRT3 / 2 },
  { x: 2.5 + SQRT3 / 2, y: 1.5 - SQRT3 / 2 },
  { x: 3 + SQRT3 / 2, y: 1.5 },
  { x: 3, y: 2 },
  { x: 3 - SQRT3 / 2, y: 1.5 },
  { x: 2.5 - SQRT3 / 2, y: 1.5 + SQRT3 / 2 },
  { x: 1.5 - SQRT3 / 2, y: 1.5 + SQRT3 / 2 },
  { x: 0.5 - SQRT3 / 2, y: 1.5 + SQRT3 / 2 },
  { x: -SQRT3 / 2, y: 1.5 },
  { x: 0, y: 1 },
];

const IDENTITY: Affine2 = [1, 0, 0, 0, 1, 0];
const TILE_QUAD_INDEXES = [3, 5, 7, 11];

type PatchShape =
  | { kind: 'tile'; label: SpectreTileLabel; quad: Point2[] }
  | { kind: 'meta'; geometries: Array<{ shape: PatchShape; transform: Affine2 }>; quad: Point2[] };

function multiplyAffine(a: Affine2, b: Affine2): Affine2 {
  return [
    a[0] * b[0] + a[1] * b[3],
    a[0] * b[1] + a[1] * b[4],
    a[0] * b[2] + a[1] * b[5] + a[2],
    a[3] * b[0] + a[4] * b[3],
    a[3] * b[1] + a[4] * b[4],
    a[3] * b[2] + a[4] * b[5] + a[5],
  ];
}

function rotateAffine(angle: number): Affine2 {
  const c = Math.cos(angle);
  const s = Math.sin(angle);
  return [c, -s, 0, s, c, 0];
}

function translateAffine(x: number, y: number): Affine2 {
  return [1, 0, x, 0, 1, y];
}

function transformPoint(matrix: Affine2, point: Point2): Point2 {
  return {
    x: matrix[0] * point.x + matrix[1] * point.y + matrix[2],
    y: matrix[3] * point.x + matrix[4] * point.y + matrix[5],
  };
}

function tileShape(label: SpectreTileLabel): PatchShape {
  return {
    kind: 'tile',
    label,
    quad: TILE_QUAD_INDEXES.map(index => TILING_POLYGON[index]),
  };
}

function buildSpectreBase(): Record<SpectreTileLabel, PatchShape> {
  const labels: SpectreTileLabel[] = ['Gamma', 'Delta', 'Theta', 'Lambda', 'Xi', 'Pi', 'Sigma', 'Phi', 'Psi'];
  const shapes = {} as Record<SpectreTileLabel, PatchShape>;
  for (const label of labels) shapes[label] = tileShape(label);

  shapes.Gamma = {
    kind: 'meta',
    geometries: [
      { shape: tileShape('Gamma'), transform: IDENTITY },
      {
        shape: tileShape('Gamma'),
        transform: multiplyAffine(
          translateAffine(TILING_POLYGON[8].x, TILING_POLYGON[8].y),
          rotateAffine(Math.PI / 6),
        ),
      },
    ],
    quad: TILE_QUAD_INDEXES.map(index => TILING_POLYGON[index]),
  };
  return shapes;
}

function buildSupertiles(tileSystem: Record<SpectreTileLabel, PatchShape>) {
  const quad = tileSystem.Delta.quad;
  const reflection: Affine2 = [-1, 0, 0, 0, 1, 0];
  const transformationRules: Array<[number, number, number]> = [
    [60, 3, 1],
    [0, 2, 0],
    [60, 3, 1],
    [60, 3, 1],
    [0, 2, 0],
    [60, 3, 1],
    [-120, 3, 3],
  ];

  const transformations: Affine2[] = [IDENTITY];
  let totalAngle = 0;
  let rotation = IDENTITY;
  let transformedQuad = quad;
  for (const [angle, from, to] of transformationRules) {
    if (angle !== 0) {
      totalAngle += angle;
      rotation = rotateAffine((totalAngle * Math.PI) / 180);
      transformedQuad = quad.map(point => transformPoint(rotation, point));
    }
    const fromPoint = transformPoint(transformations[transformations.length - 1], quad[from]);
    const toPoint = transformedQuad[to];
    transformations.push(
      multiplyAffine(translateAffine(fromPoint.x - toPoint.x, fromPoint.y - toPoint.y), rotation),
    );
  }

  const placedTransformations = transformations.map(transform => multiplyAffine(reflection, transform));
  const superRules: Record<SpectreTileLabel, Array<SpectreTileLabel | null>> = {
    Gamma: ['Pi', 'Delta', null, 'Theta', 'Sigma', 'Xi', 'Phi', 'Gamma'],
    Delta: ['Xi', 'Delta', 'Xi', 'Phi', 'Sigma', 'Pi', 'Phi', 'Gamma'],
    Theta: ['Psi', 'Delta', 'Pi', 'Phi', 'Sigma', 'Pi', 'Phi', 'Gamma'],
    Lambda: ['Psi', 'Delta', 'Xi', 'Phi', 'Sigma', 'Pi', 'Phi', 'Gamma'],
    Xi: ['Psi', 'Delta', 'Pi', 'Phi', 'Sigma', 'Psi', 'Phi', 'Gamma'],
    Pi: ['Psi', 'Delta', 'Xi', 'Phi', 'Sigma', 'Psi', 'Phi', 'Gamma'],
    Sigma: ['Xi', 'Delta', 'Xi', 'Phi', 'Sigma', 'Pi', 'Lambda', 'Gamma'],
    Phi: ['Psi', 'Delta', 'Psi', 'Phi', 'Sigma', 'Pi', 'Phi', 'Gamma'],
    Psi: ['Psi', 'Delta', 'Psi', 'Phi', 'Sigma', 'Psi', 'Phi', 'Gamma'],
  };

  const next = {} as Record<SpectreTileLabel, PatchShape>;
  for (const label of Object.keys(superRules) as SpectreTileLabel[]) {
    next[label] = {
      kind: 'meta',
      geometries: superRules[label]
        .map((substitution, index) => substitution
          ? { shape: tileSystem[substitution], transform: placedTransformations[index] }
          : null)
        .filter((item): item is { shape: PatchShape; transform: Affine2 } => item !== null),
      quad: [
        transformPoint(placedTransformations[6], quad[2]),
        transformPoint(placedTransformations[5], quad[1]),
        transformPoint(placedTransformations[3], quad[2]),
        transformPoint(placedTransformations[0], quad[1]),
      ],
    };
  }
  return next;
}

function flattenPatchShape(
  shape: PatchShape,
  parentTransform: Affine2,
  tiles: SpectrePatchTile[],
  idPrefix: string,
) {
  if (shape.kind === 'tile') {
    tiles.push({
      id: idPrefix,
      label: shape.label,
      transform: parentTransform,
    });
    return;
  }
  shape.geometries.forEach((geometry, index) => {
    flattenPatchShape(
      geometry.shape,
      multiplyAffine(parentTransform, geometry.transform),
      tiles,
      `${idPrefix}.${index}`,
    );
  });
}

function boundsForTiles(tiles: SpectrePatchTile[]) {
  let minX = Infinity;
  let maxX = -Infinity;
  let minY = Infinity;
  let maxY = -Infinity;
  for (const tile of tiles) {
    for (const point of TILING_POLYGON) {
      const transformed = transformPoint(tile.transform, point);
      minX = Math.min(minX, transformed.x);
      maxX = Math.max(maxX, transformed.x);
      minY = Math.min(minY, transformed.y);
      maxY = Math.max(maxY, transformed.y);
    }
  }
  return { minX, maxX, minY, maxY };
}

const patchCache = new Map<number, SpectrePatchTile[]>();

export function createSpectrePatch(iterations = 3): SpectrePatchTile[] {
  const depth = Math.max(0, Math.min(SPECTRE_PATCH_MAX_ITERATIONS, Math.round(iterations)));
  const cached = patchCache.get(depth);
  if (cached) return cached;

  let tileSystem = buildSpectreBase();
  for (let index = 0; index < depth; index++) tileSystem = buildSupertiles(tileSystem);
  const tiles: SpectrePatchTile[] = [];
  flattenPatchShape(tileSystem.Delta, IDENTITY, tiles, `delta-${depth}`);
  patchCache.set(depth, tiles);
  return tiles;
}

export function getSpectrePatchBounds(tiles: SpectrePatchTile[]) {
  return boundsForTiles(tiles);
}

export function transformSpectreTilePoint(tile: SpectrePatchTile, point: Point2) {
  return transformPoint(tile.transform, point);
}

export const SPECTRE_PATCH_POLYGON = TILING_POLYGON;
export const SPECTRE_PATCH_MAX_ITERATIONS = 5;
export const SPECTRE_PATCH_TILE_COUNTS = [1, 9, 71, 559, 4401, 34649] as const;
export const SPECTRE_PATCH_DEFAULT_ZOOM = 1;
export const SPECTRE_PATCH_MIN_ZOOM = 0.04;
export const SPECTRE_PATCH_MAX_ZOOM = 12;

export function getBounds(points: Point2[]) {
  const xs = points.map(point => point.x);
  const ys = points.map(point => point.y);
  return {
    minX: Math.min(...xs),
    maxX: Math.max(...xs),
    minY: Math.min(...ys),
    maxY: Math.max(...ys),
  };
}

export function getCentroid(points: Point2[]): Point2 {
  const sum = points.reduce(
    (sum, point) => ({ x: sum.x + point.x, y: sum.y + point.y }),
    { x: 0, y: 0 },
  );
  return { x: sum.x / points.length, y: sum.y / points.length };
}