/*
 * Geometry adapted from David Ryan's Aperiodic Pair Gallery.
 * Copyright (c) 2026 David Ryan. MIT License; full notice in THIRD_PARTY_NOTICES.md.
 * Source: https://github.com/davidryan59/davidryan59.github.io/tree/main/app/aperiodic-pairs
 */
import { APERIODIC_PAIRS_DATA } from './aperiodic-pairs-data';

export type AperiodicPairSystem =
  | 'kites-darts'
  | 'penrose-rhombs'
  | 'ammann-a2'
  | 'trilobite-crab'
  | 'taylor-socolar'
  | 'two-shape-spectre';

export type AperiodicColorRole = 'a' | 'b' | 'c' | 'd' | 'red' | 'blue' | 'mark' | 'chair' | 'line';
export type AperiodicPoint = [number, number];
export type AperiodicLayer = {
  kind: 'fill' | 'stroke';
  role: AperiodicColorRole;
  paths: AperiodicPoint[][];
  widthMode?: 'screen' | 'world';
  width?: number;
  when?: 'chairs';
};
export type AperiodicPairScene = {
  system: AperiodicPairSystem;
  label: string;
  description: string;
  layers: AperiodicLayer[];
  polygons: AperiodicPoint[][];
  bounds: { minX: number; minY: number; maxX: number; maxY: number };
  tileCount: number;
};

const PHI = (1 + Math.sqrt(5)) / 2;
const polar = (r: number, theta: number): AperiodicPoint => [r * Math.cos(theta), r * Math.sin(theta)];
const lerp = (p: AperiodicPoint, q: AperiodicPoint, amount: number): AperiodicPoint => [
  p[0] + (q[0] - p[0]) * amount,
  p[1] + (q[1] - p[1]) * amount,
];

class SceneBuilder {
  layers: AperiodicLayer[] = [];
  polygons: AperiodicPoint[][] = [];
  bounds = { minX: Infinity, minY: Infinity, maxX: -Infinity, maxY: -Infinity };
  tileCount = 0;

  layer(kind: AperiodicLayer['kind'], role: AperiodicColorRole, options: Omit<AperiodicLayer, 'kind' | 'role' | 'paths'> = {}) {
    const layer: AperiodicLayer = { kind, role, paths: [], ...options };
    this.layers.push(layer);
    return layer;
  }

  addPath(layer: AperiodicLayer, points: AperiodicPoint[]) {
    if (points.length < 2) return;
    layer.paths.push(points);
    points.forEach(([x, y]) => {
      this.bounds.minX = Math.min(this.bounds.minX, x);
      this.bounds.minY = Math.min(this.bounds.minY, y);
      this.bounds.maxX = Math.max(this.bounds.maxX, x);
      this.bounds.maxY = Math.max(this.bounds.maxY, y);
    });
  }

  addPolygon(layer: AperiodicLayer, points: AperiodicPoint[]) {
    if (points.length < 3) return;
    this.addPath(layer, [...points, points[0]]);
    if (layer.kind === 'fill') this.polygons.push(points);
  }

  addSegment(layer: AperiodicLayer, a: AperiodicPoint, b: AperiodicPoint) {
    this.addPath(layer, [a, b]);
  }

  finish(system: AperiodicPairSystem, label: string, description: string): AperiodicPairScene {
    if (!Number.isFinite(this.bounds.minX)) {
      this.bounds = { minX: -1, minY: -1, maxX: 1, maxY: 1 };
    }
    return {
      system,
      label,
      description,
      layers: this.layers,
      polygons: this.polygons,
      bounds: this.bounds,
      tileCount: this.tileCount,
    };
  }
}

type Triangle = [0 | 1, AperiodicPoint, AperiodicPoint, AperiodicPoint];

function buildKitesAndDarts() {
  const tris: Triangle[] = [];
  for (let i = 0; i < 10; i++) {
    let A = polar(PHI, (-18 + 36 * i) * Math.PI / 180);
    let C = polar(PHI, (18 + 36 * i) * Math.PI / 180);
    if (i % 2) [A, C] = [C, A];
    tris.push([0, A, [0, 0], C]);
  }
  for (let step = 0; step < 7; step++) {
    const next: Triangle[] = [];
    for (const [color, P1, P2, P3] of tris) {
      if (color === 0) {
        const Q = lerp(P1, P2, 1 / PHI);
        const R = lerp(P2, P3, 1 / PHI);
        next.push([1, R, Q, P2], [0, Q, P1, R], [0, P3, P1, R]);
      } else {
        const P = lerp(P3, P1, 1 / PHI);
        next.push([1, P2, P, P1], [0, P, P3, P2]);
      }
    }
    tris.splice(0, tris.length, ...next);
  }
  const out = new SceneBuilder();
  const kite = out.layer('fill', 'a');
  const dart = out.layer('fill', 'b');
  const edges = out.layer('stroke', 'line', { widthMode: 'screen', width: 0.9 });
  tris.forEach(([color, p1, p2, p3]) => {
    out.addPolygon(color ? dart : kite, [p1, p2, p3]);
    out.addSegment(edges, p1, p2);
    out.addSegment(edges, p1, p3);
  });
  out.tileCount = tris.length;
  return out.finish('kites-darts', 'Penrose kites and darts', 'Seven substitution rounds from a five-kite sun; matching marks enforce the non-periodic arrangement.');
}

function buildPenroseRhombs() {
  const tris: Triangle[] = [];
  for (let i = 0; i < 10; i++) {
    let B = polar(1, (2 * i - 1) * Math.PI / 10);
    let C = polar(1, (2 * i + 1) * Math.PI / 10);
    if (i % 2 === 0) [B, C] = [C, B];
    tris.push([0, [0, 0], B, C]);
  }
  for (let step = 0; step < 7; step++) {
    const next: Triangle[] = [];
    for (const [color, A, P2, P3] of tris) {
      if (color === 0) {
        const P = lerp(A, P2, 1 / PHI);
        next.push([0, P3, P, P2], [1, P, P3, A]);
      } else {
        const Q = lerp(P2, A, 1 / PHI);
        const R = lerp(P2, P3, 1 / PHI);
        next.push([1, R, P3, A], [1, Q, R, P2], [0, R, Q, A]);
      }
    }
    tris.splice(0, tris.length, ...next);
  }
  const out = new SceneBuilder();
  const thin = out.layer('fill', 'b');
  const thick = out.layer('fill', 'a');
  const edges = out.layer('stroke', 'line', { widthMode: 'screen', width: 0.9 });
  tris.forEach(([color, p1, p2, p3]) => {
    out.addPolygon(color ? thick : thin, [p1, p2, p3]);
    out.addSegment(edges, p3, p1);
    out.addSegment(edges, p1, p2);
  });
  out.tileCount = tris.length;
  return out.finish('penrose-rhombs', 'Penrose rhombs', 'Seven substitution rounds from a ten-half-rhomb wheel; the patch uses thick and thin golden rhombs.');
}

type Matrix = [number, number, number, number, number, number];
function compose(M: Matrix, N: Matrix): Matrix {
  return [
    M[0] * N[0] + M[1] * N[2],
    M[0] * N[1] + M[1] * N[3],
    M[2] * N[0] + M[3] * N[2],
    M[2] * N[1] + M[3] * N[3],
    M[0] * N[4] + M[1] * N[5] + M[4],
    M[2] * N[4] + M[3] * N[5] + M[5],
  ];
}
function transform(M: Matrix, p: AperiodicPoint): AperiodicPoint {
  return [M[0] * p[0] + M[1] * p[1] + M[4], M[2] * p[0] + M[3] * p[1] + M[5]];
}

function buildAmmannA2() {
  const psi = 1 / Math.sqrt(PHI);
  const p2 = psi * psi;
  const p3 = p2 * psi;
  const p4 = p2 * p2;
  const outline: AperiodicPoint[] = [[0, 0], [1, 0], [1, -psi], [p4, -psi], [p4, -p3], [0, -p3]];
  const childBig: Matrix = [0, psi, -psi, 0, 1, 0];
  const childSmall: Matrix = [-p2, 0, 0, p2, p2, 0];
  let tiles: Array<{ big: boolean; matrix: Matrix }> = [{ big: true, matrix: [1, 0, 0, 1, 0, 0] }];
  for (let step = 0; step < 17; step++) {
    const next: typeof tiles = [];
    for (const tile of tiles) {
      if (tile.big) {
        next.push({ big: true, matrix: compose(tile.matrix, childBig) });
        next.push({ big: false, matrix: compose(tile.matrix, childSmall) });
      } else next.push({ big: true, matrix: tile.matrix });
    }
    tiles = next;
  }
  const out = new SceneBuilder();
  const big = out.layer('fill', 'a');
  const small = out.layer('fill', 'b');
  const edges = out.layer('stroke', 'line', { widthMode: 'screen', width: 0.9 });
  tiles.forEach(tile => {
    const points = outline.map(point => transform(tile.matrix, point));
    out.addPolygon(tile.big ? big : small, points);
    out.addPolygon(edges, points);
  });
  out.tileCount = tiles.length;
  return out.finish('ammann-a2', 'Ammann A2', 'A 17-round substitution of two right-angled L-shaped hexagons; the hierarchy is enforced by edge marks.');
}

const CHAIR: AperiodicPoint[] = [[0, 0], [2, 0], [2, 1], [1, 1], [1, 2], [0, 2]];
type ChairTile = { matrix: [number, number, number, number]; shift: AperiodicPoint };
function chairTiles(steps: number): ChairTile[] {
  const children: ChairTile[] = [
    { matrix: [0, -1, 1, 0], shift: [4, 0] },
    { matrix: [1, 0, 0, 1], shift: [0, 0] },
    { matrix: [0, 1, -1, 0], shift: [0, 4] },
    { matrix: [1, 0, 0, 1], shift: [1, 1] },
  ];
  let tiles: ChairTile[] = [{ matrix: [1, 0, 0, 1], shift: [0, 0] }];
  for (let step = 0; step < steps; step++) {
    const next: ChairTile[] = [];
    tiles.forEach(tile => children.forEach(child => {
      const M = tile.matrix;
      const N = child.matrix;
      next.push({
        matrix: [
          M[0] * N[0] + M[1] * N[2],
          M[0] * N[1] + M[1] * N[3],
          M[2] * N[0] + M[3] * N[2],
          M[2] * N[1] + M[3] * N[3],
        ],
        shift: [
          2 * tile.shift[0] + M[0] * child.shift[0] + M[1] * child.shift[1],
          2 * tile.shift[1] + M[2] * child.shift[0] + M[3] * child.shift[1],
        ],
      });
    }));
    tiles = next;
  }
  return tiles;
}
function onChair(tile: ChairTile, point: AperiodicPoint, scale = 1): AperiodicPoint {
  const [a, b, c, d] = tile.matrix;
  return [
    scale * (a * point[0] + b * point[1] + tile.shift[0]),
    scale * (c * point[0] + d * point[1] + tile.shift[1]),
  ];
}

const CORNERS: AperiodicPoint[] = [[-1, -1], [1, -1], [1, 1], [-1, 1]];
const TIP = 0.22;
function roundedCell(center: AperiodicPoint, tipAt: (corner: AperiodicPoint) => boolean): AperiodicPoint[] {
  const result: AperiodicPoint[] = [];
  for (let index = 0; index < 4; index++) {
    const corner = CORNERS[index];
    const x = center[0] + corner[0] / 2;
    const y = center[1] + corner[1] / 2;
    const start = (index + 1) * Math.PI / 2;
    const delta = tipAt(corner) ? -Math.PI / 2 : 3 * Math.PI / 2;
    for (let step = 0; step <= 10; step++) {
      const angle = start + delta * step / 10;
      result.push([x + TIP * Math.cos(angle), y + TIP * Math.sin(angle)]);
    }
  }
  return result;
}

function buildTrilobitesAndCrabs(showChairs: boolean) {
  const out = new SceneBuilder();
  const trilobite = out.layer('fill', 'a');
  const crab = out.layer('fill', 'b');
  const marks = out.layer('stroke', 'mark', { widthMode: 'world', width: 0.14 });
  const edges = out.layer('stroke', 'line', { widthMode: 'screen', width: 0.8 });
  const chairsThin = out.layer('stroke', 'chair', { widthMode: 'world', width: 0.07, when: 'chairs' });
  const chairsThick = out.layer('stroke', 'chair', { widthMode: 'world', width: 0.2, when: 'chairs' });
  const chairs = chairTiles(5);
  const squares = new Set<string>();
  const inner = new Set<string>();
  const key = (x: number, y: number) => `${x},${y}`;

  const addTrilobite = (center: AperiodicPoint, notch: AperiodicPoint) => {
    const tips = (direction: AperiodicPoint) => direction[0] !== notch[0] || direction[1] !== notch[1];
    const shape = roundedCell(center, tips);
    out.addPolygon(trilobite, shape);
    out.addPolygon(edges, shape);
    out.addSegment(marks, [center[0] + notch[0] / 2, center[1] - notch[1] / 2], [center[0] - notch[0] / 2, center[1] + notch[1] / 2]);
    out.addSegment(marks, center, [center[0] - notch[0] / 2, center[1] - notch[1] / 2]);
  };
  const addCrab = (center: AperiodicPoint) => {
    const shape = roundedCell(center, () => false);
    out.addPolygon(crab, shape);
    out.addPolygon(edges, shape);
  };

  chairs.forEach(tile => {
    [[0.5, 0.5], [1.5, 0.5], [0.5, 1.5]].forEach(point => {
      const q = onChair(tile, point as AperiodicPoint);
      squares.add(key(Math.floor(q[0]), Math.floor(q[1])));
    });
    const center = onChair(tile, [1, 1]);
    inner.add(key(center[0], center[1]));
    addTrilobite(center, [tile.matrix[0] + tile.matrix[1], tile.matrix[2] + tile.matrix[3]]);
    out.addPath(chairsThin, [...CHAIR, CHAIR[0]].map(point => onChair(tile, point)));
  });
  const previous = chairTiles(4);
  previous.forEach(tile => out.addPath(chairsThick, [...CHAIR, CHAIR[0]].map(point => onChair(tile, point, 2))));
  squares.forEach(id => {
    const [x, y] = id.split(',').map(Number);
    if (
      inner.has(id)
      || !squares.has(key(x - 1, y))
      || !squares.has(key(x, y - 1))
      || !squares.has(key(x - 1, y - 1))
    ) return;
    addCrab([x, y]);
  });
  out.tileCount = out.polygons.length;
  return out.finish(
    'trilobite-crab',
    'Trilobite and crab',
    'The aperiodic pair is encoded on the chair tiling: each chair places one trilobite, with crabs completing the square grid.',
  );
}

function buildTaylorSocolar() {
  const cells = APERIODIC_PAIRS_DATA.taylorSocolar as readonly (readonly number[])[];
  const colorPattern = [1, 0, 1, 0, 0, 1];
  const T = 0.28;
  const vertices = Array.from({ length: 6 }, (_, index) => polar(1, (90 - 60 * index) * Math.PI / 180));
  const arc = (center: AperiodicPoint, from: number, to: number): AperiodicPoint[] =>
    Array.from({ length: 17 }, (_, index) => {
      const angle = (from + (to - from) * index / 16) * Math.PI / 180;
      return [center[0] + T * Math.cos(angle), center[1] + T * Math.sin(angle)];
    });
  const stripes = [
    arc(vertices[0], -30, -150),
    arc(vertices[3], 30, 150),
    [[vertices[4][0], vertices[5][1] - T], [vertices[1][0], vertices[1][1] - T]] as AperiodicPoint[],
  ];
  const out = new SceneBuilder();
  const fillA = out.layer('fill', 'a');
  const fillB = out.layer('fill', 'b');
  const red = out.layer('stroke', 'red', { widthMode: 'world', width: 0.1 });
  const blue = out.layer('stroke', 'blue', { widthMode: 'world', width: 0.1 });
  const stripeLayer = out.layer('stroke', 'line', { widthMode: 'world', width: 0.11 });
  const edges = out.layer('stroke', 'line', { widthMode: 'screen', width: 0.8 });
  const sqrt3 = Math.sqrt(3);
  cells.forEach(cell => {
    const [q, r, turn, mirror] = cell;
    const cx = q * sqrt3 + r * sqrt3 / 2;
    const cy = -1.5 * r;
    const angle = -60 * turn * Math.PI / 180;
    const cs = Math.cos(angle);
    const sn = Math.sin(angle);
    const place = (point: AperiodicPoint): AperiodicPoint => {
      const x = mirror ? -point[0] : point[0];
      const y = point[1];
      return [cx + cs * x - sn * y, cy + sn * x + cs * y];
    };
    const hex = vertices.map(place);
    out.addPolygon(mirror ? fillB : fillA, hex);
    out.addPolygon(edges, hex);
    vertices.forEach((point, index) => {
      const isRed = mirror ? !colorPattern[index] : !!colorPattern[index];
      out.addSegment(isRed ? red : blue, [cx, cy], place(point));
    });
    stripes.forEach(path => out.addPath(stripeLayer, path.map(place)));
  });
  out.tileCount = cells.length;
  return out.finish(
    'taylor-socolar',
    'Taylor–Socolar hexagon',
    'A 469-cell solved patch of the mirrored hexagon, with stripe matching and red/blue long-range diameter rules.',
  );
}

type SpectrePoint4 = [number, number, number, number];
function mulZ(v: SpectrePoint4): SpectrePoint4 {
  return [-v[3], v[0], v[1] + v[3], v[2]];
}
function spectrePoint(v: SpectrePoint4, a: number, b: number): AperiodicPoint {
  const A = v[0] / 2;
  const B = v[1] / 2;
  const C = v[2] / 2;
  const D = v[3] / 2;
  const h = Math.sqrt(3) / 2;
  return [a * (A + C / 2) + b * B * h, a * C * h + b * (B / 2 + D)];
}
function buildTwoShapeSpectre(stretchDegrees: number) {
  const data = APERIODIC_PAIRS_DATA.spectre;
  const angle = Math.max(6, Math.min(84, stretchDegrees)) * Math.PI / 180;
  const a = Math.cos(angle);
  const b = Math.sin(angle);
  const out = new SceneBuilder();
  const even = out.layer('fill', 'a');
  const odd = out.layer('fill', 'b');
  const edges = out.layer('stroke', 'line', { widthMode: 'screen', width: 0.7 });
  const conjugate = (v: SpectrePoint4): SpectrePoint4 => [v[0] + v[2], v[1], -v[2], -v[1] - v[3]];
  data.tiles.forEach(tile => {
    const [k, mirror, ...offset] = tile;
    const beta = offset as SpectrePoint4;
    const points = data.outline.map(source => {
      let v = (mirror ? conjugate(source as SpectrePoint4) : [...source]) as SpectrePoint4;
      for (let turn = 0; turn < k; turn++) v = mulZ(v);
      return spectrePoint(
        [v[0] + beta[0], v[1] + beta[1], v[2] + beta[2], v[3] + beta[3]],
        a,
        b,
      );
    });
    out.addPolygon(k % 2 ? odd : even, points);
    out.addPolygon(edges, points);
  });
  out.tileCount = data.tiles.length;
  return out.finish(
    'two-shape-spectre',
    'Two-shape Spectre tiling',
    `Level-4 Spectre supertile with 4,401 cells; edge ratio b:a = ${Math.tan(angle).toFixed(2)}.`,
  );
}

export const APERIODIC_PAIR_SYSTEMS: ReadonlyArray<{
  id: AperiodicPairSystem;
  label: string;
}> = [
  { id: 'kites-darts', label: 'Penrose kites and darts' },
  { id: 'penrose-rhombs', label: 'Penrose rhombs' },
  { id: 'ammann-a2', label: 'Ammann A2' },
  { id: 'trilobite-crab', label: 'Trilobite and crab' },
  { id: 'taylor-socolar', label: 'Taylor–Socolar hexagon' },
  { id: 'two-shape-spectre', label: 'Two-shape Spectre' },
];

export function buildAperiodicPairScene(
  system: AperiodicPairSystem,
  options: { showChairs?: boolean; spectreStretchDegrees?: number } = {},
): AperiodicPairScene {
  switch (system) {
    case 'kites-darts': return buildKitesAndDarts();
    case 'penrose-rhombs': return buildPenroseRhombs();
    case 'ammann-a2': return buildAmmannA2();
    case 'trilobite-crab': return buildTrilobitesAndCrabs(Boolean(options.showChairs));
    case 'taylor-socolar': return buildTaylorSocolar();
    case 'two-shape-spectre': return buildTwoShapeSpectre(options.spectreStretchDegrees ?? 31);
  }
}
