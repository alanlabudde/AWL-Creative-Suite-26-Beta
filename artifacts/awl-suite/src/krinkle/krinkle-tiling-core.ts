/*
 * Adapted from the Modulo Krinkle tiling generator by David Ryan.
 * Copyright (c) David Ryan. MIT License; complete notice is included in
 * client/src/lib/library-notices.ts and the public third-party notices.
 * Source: https://github.com/davidryan59/davidryan59.github.io/tree/main/app/tiles/krinkle
 *
 * This module keeps the source construction's integer-lattice enumeration
 * and packed viewport chunks. It deliberately does not materialize the plane.
 */

export type KrinkleArrangement = 'fan' | 'repeat' | 'boundary';
export type KrinkleOptions = {
  m: number;
  k: number;
  t: number;
  offset: boolean;
  arrangement: KrinkleArrangement;
};
export type KrinklePoint = { x: number; y: number };
export type KrinkleBounds = { minX: number; maxX: number; minY: number; maxY: number };
export type KrinkleTileRecord = {
  turn: number;
  row: number;
  column: number;
  copy: number;
  wedge: number;
  onLowerBoundary: boolean;
  onUpperBoundary: boolean;
  center: KrinklePoint;
};
export type KrinkleChunk = {
  count: number;
  buffer: ArrayBuffer;
  origin: [number, number];
};
export type KrinkleInfo = {
  m: number;
  k: number;
  t: number;
  offset: boolean;
  arrangement: KrinkleArrangement;
  directions: number;
  wedgesPerCopy: number;
  center: KrinklePoint;
  outline: KrinklePoint[];
  qHalf: KrinklePoint;
  area: number;
  circumradius: number;
  tileLength: number;
  chunkSize: number;
  armCounts: { counterclockwise: number; clockwise: number } | null;
  symmetry: number | null;
};

/**
 * Return the published fan-arm lineage for a tile, when the construction
 * supports it. In an offset-free fan, each integer turn is one of the fan's
 * exact rotated sectors, and the sector count equals the published total arm
 * count. Repeating, boundary, and offset fans do not expose that lineage.
 */
export function getVerifiedKrinkleArmIndex(
  tile: KrinkleTileRecord,
  info: KrinkleInfo,
): number | null {
  if (info.arrangement !== 'fan' || info.offset || !info.armCounts) return null;
  if (info.armCounts.counterclockwise + info.armCounts.clockwise !== info.directions) return null;
  if (!Number.isInteger(tile.turn) || tile.turn < 0 || tile.turn >= info.directions) return null;
  return tile.turn;
}

const MAX_K = 120;
const MAX_DIRECTIONS = 240;
const TILES_PER_CHUNK = 2000;
const EPSILON = 1e-9;

export const KRINKLE_PRESETS: ReadonlyArray<{
  label: string;
  m: number;
  k: number;
  t: number;
  offset: boolean;
}> = [
  { label: '(3, 7, 22) · offset · 2025 Fig. 1b', m: 3, k: 7, t: 2, offset: true },
  { label: '(3, 7, 14) · 2025 Fig. 1a', m: 3, k: 7, t: 2, offset: false },
  { label: '(5, 16, 54) · offset · 2025 Fig. 5f', m: 5, k: 16, t: 2, offset: true },
  { label: '(1, 4, 20) · Bridges Fig. 6d', m: 1, k: 4, t: 5, offset: false },
  { label: '(2, 5, 10) · 2025 Fig. 5a', m: 2, k: 5, t: 2, offset: false },
  { label: '(1, 4, 14) · offset · 2025 Fig. 5b', m: 1, k: 4, t: 2, offset: true },
  { label: '(3, 8, 24) · 2025 Fig. 5c', m: 3, k: 8, t: 3, offset: false },
  { label: '(2, 9, 32) · offset · 2025 Fig. 5d', m: 2, k: 9, t: 2, offset: true },
  { label: '(7, 17, 34) · 2025 Fig. 5e', m: 7, k: 17, t: 2, offset: false },
  { label: '(3, 4, 28) · Bridges Fig. 6e', m: 3, k: 4, t: 7, offset: false },
  { label: '(2, 9, 27) · Bridges Fig. 6f', m: 2, k: 9, t: 3, offset: false },
  { label: '(9, 10, 20) · Bridges Fig. 6i', m: 9, k: 10, t: 2, offset: false },
  { label: '(1, 1, 30) · rhombus fan · Bridges Fig. 9a', m: 1, k: 1, t: 16, offset: true },
];

function gcd(a: number, b: number): number {
  while (b) [a, b] = [b, a % b];
  return a;
}

function modulo(value: number, divisor: number): number {
  return ((value % divisor) + divisor) % divisor;
}

export function validateKrinkleOptions(options: KrinkleOptions): string | null {
  const { m, k, t, offset, arrangement } = options;
  if (!Number.isInteger(k) || k < 1 || k > MAX_K) return `k must be a whole number from 1 to ${MAX_K}.`;
  if (!Number.isInteger(t) || t < 2) return 't must be a whole number, 2 or more.';
  if (k === 1) {
    if (m !== 1) return 'm must be 1 when k is 1.';
  } else if (!Number.isInteger(m) || m < 1 || m > k - 1 || gcd(m, k) !== 1) {
    return `m must be coprime to k and between 1 and k - 1.`;
  }
  if (typeof offset !== 'boolean') return 'Offset must be on or off.';
  const directions = offset ? 2 * (t * k - m) : t * k;
  if (directions < 3) return 'The number of directions must be at least 3.';
  if (directions > MAX_DIRECTIONS) return `The direction limit is ${MAX_DIRECTIONS}; reduce t or k.`;
  if (!['fan', 'repeat', 'boundary'].includes(arrangement)) return 'Choose Fan, Repeating, or Grain Boundary.';
  return null;
}

function modularInverse(value: number, modulus: number): number {
  for (let candidate = 1; candidate < modulus; candidate += 1) {
    if ((value * candidate) % modulus === 1) return candidate;
  }
  return 0;
}

export function buildKrinkleTiling(options: KrinkleOptions) {
  const validationError = validateKrinkleOptions(options);
  if (validationError) throw new Error(validationError);
  const { m, k, t, offset, arrangement } = options;
  const directionCount = offset ? 2 * (t * k - m) : t * k;
  const wedgeCount = offset ? directionCount / 2 : k;
  const inverse = k === 1 ? 0 : modularInverse(m, k);
  const cosines = new Float64Array(directionCount);
  const sines = new Float64Array(directionCount);
  for (let d = 0; d < directionCount; d += 1) {
    cosines[d] = Math.cos(2 * Math.PI * d / directionCount);
    sines[d] = Math.sin(2 * Math.PI * d / directionCount);
  }
  const vx = (d: number) => cosines[modulo(d, directionCount)];
  const vy = (d: number) => sines[modulo(d, directionCount)];
  const sequence = Array.from({ length: k }, (_, j) => (j * m) % k);
  const lower = [...sequence, k];
  const upper = [k, ...sequence.slice(1), 0];
  const lowerPath: KrinklePoint[] = [{ x: 0, y: 0 }];
  const upperPath: KrinklePoint[] = [{ x: 0, y: 0 }];
  for (let i = 0; i <= k; i += 1) {
    lowerPath.push({
      x: lowerPath[i].x + vx(lower[i]),
      y: lowerPath[i].y + vy(lower[i]),
    });
    upperPath.push({
      x: upperPath[i].x + vx(upper[i]),
      y: upperPath[i].y + vy(upper[i]),
    });
  }
  const Q = lowerPath[k + 1];
  const outline = [
    ...lowerPath,
    ...Array.from({ length: k }, (_, index) => upperPath[k - index]),
  ];
  let twiceArea = 0;
  outline.forEach((point, index) => {
    const next = outline[(index + 1) % outline.length];
    twiceArea += point.x * next.y - next.x * point.y;
  });
  const area = twiceArea / 2;
  const qHalf = { x: Q.x / 2, y: Q.y / 2 };

  const d0 = { x: 0, y: 0 };
  for (let d = 0; d < k; d += 1) {
    d0.x += vx(d);
    d0.y += vy(d);
  }
  const d1 = { x: vx(k) - vx(0), y: vy(k) - vy(0) };
  const determinant = d0.x * d1.y - d0.y * d1.x;
  if (Math.abs(determinant) < 1e-12 || Math.abs(area) < 1e-12) {
    throw new Error('These values do not make a usable Krinkle tile.');
  }
  const win = (i: number, x: number) => i + modulo(x - i, k);
  const apex: KrinklePoint[] = [];
  for (let i = 0; i < directionCount; i += 1) {
    if (i < wedgeCount) {
      const steps = k === 1 ? 0 : (i * inverse) % k;
      let x = 0;
      let y = 0;
      for (let j = 0; j < steps; j += 1) {
        const hour = win(i, sequence[j]);
        x += vx(hour);
        y += vy(hour);
      }
      apex.push({ x, y });
    } else if (!offset) {
      const base = apex[i % k];
      const turn = Math.floor(i / k) * k;
      const cosine = cosines[modulo(turn, directionCount)];
      const sine = sines[modulo(turn, directionCount)];
      apex.push({ x: cosine * base.x - sine * base.y, y: sine * base.x + cosine * base.y });
    } else {
      const base = apex[i - wedgeCount];
      apex.push({ x: vx(0) - base.x, y: vy(0) - base.y });
    }
  }

  const center = offset ? { x: vx(0) / 2, y: vy(0) / 2 } : { x: 0, y: 0 };
  const qLength = Math.hypot(Q.x, Q.y);
  let circumradius = 0;
  outline.forEach(point => {
    circumradius = Math.max(circumradius, Math.hypot(point.x - qHalf.x, point.y - qHalf.y));
  });
  const chunkSize = Math.sqrt(TILES_PER_CHUNK * Math.abs(area));
  const armCounts = arrangement === 'fan' && !offset && k > 1
    ? { counterclockwise: t * inverse, clockwise: t * (k - inverse) }
    : null;
  const viewCenter = arrangement === 'boundary'
    ? (() => {
      const left = makeFanTile(0, 0, 0);
      const right = makeFanTile(1, 0, 0);
      return { x: (left.x + right.x) / 2, y: (left.y + right.y) / 2 };
    })()
    : center;

  function makeFanTile(turn: number, row: number, column: number): KrinkleTileRecord & { x: number; y: number } {
    const lx = row * d0.x + column * d1.x;
    const ly = row * d0.y + column * d1.y;
    const cosine = cosines[turn];
    const sine = sines[turn];
    const A = apex[turn];
    const ox = A.x + cosine * lx - sine * ly;
    const oy = A.y + sine * lx + cosine * ly;
    return {
      turn,
      row,
      column,
      copy: Math.floor(turn / wedgeCount),
      wedge: turn % wedgeCount,
      onLowerBoundary: column === 0,
      onUpperBoundary: column === row,
      center: {
        x: ox + cosine * qHalf.x - sine * qHalf.y,
        y: oy + sine * qHalf.x + cosine * qHalf.y,
      },
      x: ox + cosine * qHalf.x - sine * qHalf.y,
      y: oy + sine * qHalf.x + cosine * qHalf.y,
    };
  }

  function makeTile(turn: number, row: number, column: number) {
    if (arrangement === 'repeat') {
      const x = row * d0.x + column * d1.x + qHalf.x;
      const y = row * d0.y + column * d1.y + qHalf.y;
      return {
        turn: 0, row, column, copy: 0, wedge: 0,
        onLowerBoundary: false, onUpperBoundary: false, center: { x, y }, x, y,
      };
    }
    const tile = makeFanTile(turn, row, column);
    return arrangement === 'boundary'
      ? { ...tile, copy: turn, wedge: turn, onLowerBoundary: false, onUpperBoundary: false }
      : tile;
  }

  function tilesInBox(box: KrinkleBounds, emit: (tile: ReturnType<typeof makeTile>) => void) {
    const corners = [
      [box.minX, box.minY], [box.maxX, box.minY],
      [box.maxX, box.maxY], [box.minX, box.maxY],
    ];
    let rMin: number;
    let rMax: number;
    let cMin: number;
    let cMax: number;
    let r: number;
    let c: number;
    if (arrangement === 'repeat') {
      const coords = corners.map(([x, y]) => {
        const lx = x - qHalf.x;
        const ly = y - qHalf.y;
        return {
          r: (lx * d1.y - ly * d1.x) / determinant,
          c: (d0.x * ly - d0.y * lx) / determinant,
        };
      });
      rMin = Math.min(...coords.map(point => point.r));
      rMax = Math.max(...coords.map(point => point.r));
      cMin = Math.min(...coords.map(point => point.c));
      cMax = Math.max(...coords.map(point => point.c));
      for (r = Math.ceil(rMin - EPSILON); r <= Math.floor(rMax + EPSILON); r += 1) {
        for (c = Math.ceil(cMin - EPSILON); c <= Math.floor(cMax + EPSILON); c += 1) {
          const tile = makeTile(0, r, c);
          if (tile.x >= box.minX && tile.x < box.maxX && tile.y >= box.minY && tile.y < box.maxY) emit(tile);
        }
      }
      return;
    }
    const lastTurn = arrangement === 'fan' ? directionCount - 1 : 1;
    for (let turn = 0; turn <= lastTurn; turn += 1) {
      const A = apex[turn];
      const cosine = cosines[turn];
      const sine = sines[turn];
      const coords = corners.map(([x, y]) => {
        const dx = x - A.x;
        const dy = y - A.y;
        const lx = cosine * dx + sine * dy - qHalf.x;
        const ly = -sine * dx + cosine * dy - qHalf.y;
        return {
          r: (lx * d1.y - ly * d1.x) / determinant,
          c: (d0.x * ly - d0.y * lx) / determinant,
        };
      });
      rMin = Math.min(...coords.map(point => point.r));
      rMax = Math.max(...coords.map(point => point.r));
      cMin = Math.min(...coords.map(point => point.c));
      cMax = Math.max(...coords.map(point => point.c));
      const r0 = arrangement === 'fan' ? Math.max(0, Math.ceil(rMin - EPSILON)) : Math.ceil(rMin - EPSILON);
      const r1 = Math.floor(rMax + EPSILON);
      const c0 = arrangement === 'fan' || turn === 1 ? Math.max(0, Math.ceil(cMin - EPSILON)) : Math.ceil(cMin - EPSILON);
      const c1 = Math.floor(cMax + EPSILON);
      for (r = r0; r <= r1; r += 1) {
        const cEnd = arrangement === 'fan' || turn === 0 ? Math.min(r, c1) : c1;
        for (c = c0; c <= cEnd; c += 1) {
          const tile = makeTile(turn, r, c);
          if (tile.x >= box.minX && tile.x < box.maxX && tile.y >= box.minY && tile.y < box.maxY) emit(tile);
        }
      }
    }
  }

  function makeChunk(chunkI: number, chunkJ: number, size = chunkSize): KrinkleChunk {
    const origin: [number, number] = [chunkI * size, chunkJ * size];
    const box = { minX: origin[0], minY: origin[1], maxX: origin[0] + size, maxY: origin[1] + size };
    const list: Array<ReturnType<typeof makeTile>> = [];
    tilesInBox(box, tile => list.push(tile));
    const buffer = new ArrayBuffer(list.length * 28);
    const floats = new Float32Array(buffer);
    const integers = new Int32Array(buffer);
    const flags = new Uint32Array(buffer);
    list.forEach((tile, index) => {
      const word = index * 7;
      floats[word] = tile.x - origin[0];
      floats[word + 1] = tile.y - origin[1];
      integers[word + 2] = tile.row;
      integers[word + 3] = tile.column;
      flags[word + 4] = (tile.turn & 255)
        | (tile.onLowerBoundary ? 256 : 0)
        | (tile.onUpperBoundary ? 512 : 0);
    });
    return { count: list.length, buffer, origin };
  }

  const info: KrinkleInfo = {
    m, k, t, offset, arrangement,
    directions: directionCount,
    wedgesPerCopy: wedgeCount,
    center: viewCenter,
    outline,
    qHalf,
    area,
    circumradius,
    tileLength: qLength || 1,
    chunkSize,
    armCounts,
    symmetry: arrangement === 'fan' ? (offset ? 2 : t) : null,
  };

  return { info, tilesInBox, makeChunk, makeTile };
}

