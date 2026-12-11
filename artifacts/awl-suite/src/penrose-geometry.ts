import type { Point2 } from '@/spectre-geometry';
import {
  PENROSE_L5_SEED_BASE64,
  PENROSE_L6_SEED_BASE64,
  PENROSE_L7_SEED_BASE64,
} from '@/penrose-baked';

export type PenroseRhombusKind = 'thick' | 'thin';

export type PenroseRhombus = {
  id: string;
  kind: PenroseRhombusKind;
  vertices: [Point2, Point2, Point2, Point2];
  center: Point2;
  orientation: number;
};

type Point3 = [number, number, number];
type Vector5 = [number, number, number, number, number];

const EPSILON = 1e-7;
const PHI = (1 + Math.sqrt(5)) / 2;
const ACCEPTANCE_SHIFT = [0.137, 0.137 + (PHI - 1) * 0.071, 0.291, 0.413, 0.557] as Vector5;
const DIRECTIONS = Array.from({ length: 5 }, (_, index) => {
  const angle = (index * Math.PI * 2) / 5;
  return { x: Math.cos(angle), y: Math.sin(angle) };
});
const INTERNAL_BASIS: Vector5[] = (() => {
  const physicalBasis: Vector5[] = [
    DIRECTIONS.map(direction => direction.x) as Vector5,
    DIRECTIONS.map(direction => direction.y) as Vector5,
  ];
  const result: Vector5[] = [];
  for (let sourceIndex = 0; sourceIndex < 5 && result.length < 3; sourceIndex += 1) {
    let vector = [0, 0, 0, 0, 0] as Vector5;
    vector[sourceIndex] = 1;
    physicalBasis.forEach(basis => {
      const amount = vector.reduce((sum, value, index) => sum + value * basis[index], 0)
        / basis.reduce((sum, value) => sum + value * value, 0);
      vector = vector.map((value, index) => value - basis[index] * amount) as Vector5;
    });
    result.forEach(basis => {
      const amount = vector.reduce((sum, value, index) => sum + value * basis[index], 0);
      vector = vector.map((value, index) => value - basis[index] * amount) as Vector5;
    });
    const length = Math.hypot(...vector);
    if (length > EPSILON) result.push(vector.map(value => value / length) as Vector5);
  }
  return result;
})();

function projectPhysical(vector: Vector5): Point2 {
  return vector.reduce(
    (point, value, index) => ({
      x: point.x + value * DIRECTIONS[index].x,
      y: point.y + value * DIRECTIONS[index].y,
    }),
    { x: 0, y: 0 },
  );
}

function projectInternal(vector: Vector5): Point3 {
  return INTERNAL_BASIS.map(basis => (
    vector.reduce((sum, value, index) => sum + value * basis[index], 0)
  )) as Point3;
}

function cross(a: Point3, b: Point3): Point3 {
  return [
    a[1] * b[2] - a[2] * b[1],
    a[2] * b[0] - a[0] * b[2],
    a[0] * b[1] - a[1] * b[0],
  ];
}

function dot(a: Point3, b: Point3) {
  return a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
}

function subtract3(a: Point3, b: Point3): Point3 {
  return [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
}

function buildWindowFacets() {
  const vertices: Point3[] = [];
  for (let mask = 0; mask < 32; mask += 1) {
    vertices.push(projectInternal(Array.from({ length: 5 }, (_, index) => (
      (mask & (1 << index)) === 0 ? 0 : 1
    )) as Vector5));
  }
  const facets: Array<{ normal: Point3; offset: number }> = [];
  const seen = new Set<string>();
  for (let first = 0; first < vertices.length; first += 1) {
    for (let second = first + 1; second < vertices.length; second += 1) {
      for (let third = second + 1; third < vertices.length; third += 1) {
        const normal = cross(
          subtract3(vertices[second], vertices[first]),
          subtract3(vertices[third], vertices[first]),
        );
        const length = Math.hypot(...normal);
        if (length < EPSILON) continue;
        const unit = normal.map(value => value / length) as Point3;
        const values = vertices.map(vertex => dot(unit, subtract3(vertex, vertices[first])));
        const minimum = Math.min(...values);
        const maximum = Math.max(...values);
        if (minimum < -EPSILON && maximum > EPSILON) continue;
        const oriented = maximum <= EPSILON
          ? unit.map(value => -value) as Point3
          : unit;
        const offset = dot(oriented, vertices[first]);
        const key = [...oriented.map(value => Math.round(value * 100000)), Math.round(offset * 100000)].join(',');
        if (!seen.has(key)) {
          seen.add(key);
          facets.push({ normal: oriented, offset });
        }
      }
    }
  }
  return facets;
}

const WINDOW_FACETS = buildWindowFacets();

function isInsideAcceptanceWindow(point: Point3) {
  return WINDOW_FACETS.every(facet => dot(facet.normal, point) >= facet.offset - 1e-6);
}

function latticeKey(index: Vector5) {
  return index.join(',');
}

function addBasis(index: Vector5, basisIndex: number): Vector5 {
  const next = [...index] as Vector5;
  next[basisIndex] += 1;
  return next;
}

/**
 * Generates a finite Penrose rhombus patch from a 5D cut-and-project model
 * set. The accepted vertices and their unit-basis links produce the exact
 * fivefold rhombus adjacency rather than an interference approximation.
 */
/**
 * Reference generator retained for intentional asset regeneration and future
 * families. The runtime path below uses the generated L5 seed instead.
 */
export function createGeneratedPenroseRhombusPatch(radius = 7): PenroseRhombus[] {
  const range = Math.ceil(radius * 0.9) + 4;
  const vertices = new Map<string, { index: Vector5; point: Point2 }>();

  for (let a = -range; a <= range; a += 1) {
    for (let b = -range; b <= range; b += 1) {
      for (let c = -range; c <= range; c += 1) {
        for (let d = -range; d <= range; d += 1) {
          for (let e = -range; e <= range; e += 1) {
            const index = [a, b, c, d, e] as Vector5;
      const shifted = index.map((value, position) => value + ACCEPTANCE_SHIFT[position]) as Vector5;
            const physical = projectPhysical(shifted);
            if (Math.hypot(physical.x, physical.y) > radius + 1.5) continue;
            if (!isInsideAcceptanceWindow(projectInternal(shifted))) continue;
            vertices.set(latticeKey(index), { index, point: physical });
          }
        }
      }
    }
  }

  const tiles: PenroseRhombus[] = [];
  vertices.forEach(({ index, point: origin }) => {
    for (let first = 0; first < 5; first += 1) {
      for (let second = first + 1; second < 5; second += 1) {
        const firstIndex = addBasis(index, first);
        const secondIndex = addBasis(index, second);
        const oppositeIndex = addBasis(firstIndex, second);
        const firstVertex = vertices.get(latticeKey(firstIndex));
        const secondVertex = vertices.get(latticeKey(secondIndex));
        const oppositeVertex = vertices.get(latticeKey(oppositeIndex));
        if (!firstVertex || !secondVertex || !oppositeVertex) continue;
        const center = {
          x: (origin.x + firstVertex.point.x + secondVertex.point.x + oppositeVertex.point.x) / 4,
          y: (origin.y + firstVertex.point.y + secondVertex.point.y + oppositeVertex.point.y) / 4,
        };
        if (Math.hypot(center.x, center.y) > radius) continue;
        const edge = {
          x: firstVertex.point.x - origin.x,
          y: firstVertex.point.y - origin.y,
        };
        const edgeAngle = Math.atan2(edge.y, edge.x);
        const directionStep = second - first;
        const kind: PenroseRhombusKind = directionStep === 1 || directionStep === 4 ? 'thick' : 'thin';
        tiles.push({
          id: `${latticeKey(index)}:${first}-${second}`,
          kind,
          vertices: [origin, firstVertex.point, oppositeVertex.point, secondVertex.point],
          center,
          orientation: edgeAngle,
        });
      }
    }
  });

  return tiles.sort((a, b) => (
    Math.hypot(a.center.x, a.center.y) - Math.hypot(b.center.x, b.center.y)
  ));
}

export const PENROSE_GENERATION_MAX = 7;
export const PENROSE_GENERATION_RADII = [4, 6, 8, 10, 12, 14, 33, 95] as const;
export const PENROSE_GENERATION_TILE_COUNTS = [61, 139, 247, 387, 561, 755, 4215, 34909] as const;

type BakedSeedRecord = {
  index: Vector5;
  first: number;
  second: number;
};

function decodeSignedByte(value: number) {
  return value > 127 ? value - 256 : value;
}

function decodeBakedSeed(base64: string): BakedSeedRecord[] {
  const bytes = Uint8Array.from(atob(base64), character => character.charCodeAt(0));
  const records: BakedSeedRecord[] = [];
  for (let offset = 0; offset + 5 < bytes.length; offset += 6) {
    const packedPair = bytes[offset + 5];
    records.push({
      index: [
        decodeSignedByte(bytes[offset]),
        decodeSignedByte(bytes[offset + 1]),
        decodeSignedByte(bytes[offset + 2]),
        decodeSignedByte(bytes[offset + 3]),
        decodeSignedByte(bytes[offset + 4]),
      ],
      first: packedPair >> 4,
      second: packedPair & 0x0f,
    });
  }
  return records;
}

const BAKED_SEEDS = [
  decodeBakedSeed(PENROSE_L5_SEED_BASE64),
  decodeBakedSeed(PENROSE_L6_SEED_BASE64),
  decodeBakedSeed(PENROSE_L7_SEED_BASE64),
];
const BAKED_L5_SEED = BAKED_SEEDS[0];
const bakedPatchCache = new Map<number, PenroseRhombus[]>();

function shiftedIndex(index: Vector5): Vector5 {
  return index.map((value, position) => value + ACCEPTANCE_SHIFT[position]) as Vector5;
}

function stepIndex(index: Vector5, basisIndex: number, direction: -1 | 1): Vector5 {
  const next = [...index] as Vector5;
  next[basisIndex] += direction;
  return next;
}

/**
 * Expands from the shipped accepted lattice instead of scanning a radius-sized
 * five-dimensional box. This keeps dense offline asset generation practical
 * while preserving the same cut-and-project acceptance window.
 */
export function createExpandedPenroseRhombusPatch(radius = 30): PenroseRhombus[] {
  const vertices = new Map<string, { index: Vector5; point: Point2 }>();
  const queue: Vector5[] = [];
  const searchRadius = radius + 1.5;
  const enqueue = (index: Vector5) => {
    const key = latticeKey(index);
    if (vertices.has(key)) return;
    const shifted = shiftedIndex(index);
    const point = projectPhysical(shifted);
    if (Math.hypot(point.x, point.y) > searchRadius) return;
    if (!isInsideAcceptanceWindow(projectInternal(shifted))) return;
    vertices.set(key, { index, point });
    queue.push(index);
  };

  BAKED_L5_SEED.forEach(({ index, first, second }) => {
    enqueue(index);
    enqueue(addBasis(index, first));
    enqueue(addBasis(index, second));
    enqueue(addBasis(addBasis(index, first), second));
  });

  for (let cursor = 0; cursor < queue.length; cursor += 1) {
    const index = queue[cursor];
    for (let basisIndex = 0; basisIndex < 5; basisIndex += 1) {
      enqueue(stepIndex(index, basisIndex, -1));
      enqueue(stepIndex(index, basisIndex, 1));
    }
  }

  const tiles: PenroseRhombus[] = [];
  vertices.forEach(({ index, point: origin }) => {
    for (let first = 0; first < 5; first += 1) {
      for (let second = first + 1; second < 5; second += 1) {
        const firstVertex = vertices.get(latticeKey(addBasis(index, first)));
        const secondVertex = vertices.get(latticeKey(addBasis(index, second)));
        const oppositeVertex = vertices.get(latticeKey(addBasis(addBasis(index, first), second)));
        if (!firstVertex || !secondVertex || !oppositeVertex) continue;
        const center = {
          x: (origin.x + firstVertex.point.x + secondVertex.point.x + oppositeVertex.point.x) / 4,
          y: (origin.y + firstVertex.point.y + secondVertex.point.y + oppositeVertex.point.y) / 4,
        };
        if (Math.hypot(center.x, center.y) > radius + EPSILON) continue;
        const edgeAngle = Math.atan2(firstVertex.point.y - origin.y, firstVertex.point.x - origin.x);
        const directionStep = second - first;
        const kind: PenroseRhombusKind = directionStep === 1 || directionStep === 4 ? 'thick' : 'thin';
        tiles.push({
          id: `${latticeKey(index)}:${first}-${second}`,
          kind,
          vertices: [origin, firstVertex.point, oppositeVertex.point, secondVertex.point],
          center,
          orientation: edgeAngle,
        });
      }
    }
  });

  return tiles.sort((a, b) => (
    Math.hypot(a.center.x, a.center.y) - Math.hypot(b.center.x, b.center.y)
  ));
}

/**
 * Runtime Penrose source. The largest built-in seed is shipped with the app,
 * so selecting any built-in generation only filters and reconstructs a small
 * subset of already-generated positions. Kites and darts can provide another
 * seed asset and reuse this same family boundary without changing the
 * inspector or camera.
 */
export function createPenroseRhombusPatch(generation = 2): PenroseRhombus[] {
  const level = Math.max(0, Math.min(PENROSE_GENERATION_MAX, Math.round(generation)));
  const cached = bakedPatchCache.get(level);
  if (cached) return cached;

  const radius = PENROSE_GENERATION_RADII[level];
  const seed = level >= 6 ? BAKED_SEEDS[level - 5] : BAKED_L5_SEED;
  const tiles = seed.flatMap(({ index, first, second }) => {
    const shifted = shiftedIndex(index);
    const origin = projectPhysical(shifted);
    const firstVertex = projectPhysical(addBasis(shifted, first));
    const secondVertex = projectPhysical(addBasis(shifted, second));
    const oppositeVertex = projectPhysical(addBasis(addBasis(shifted, first), second));
    const center = {
      x: (origin.x + firstVertex.x + secondVertex.x + oppositeVertex.x) / 4,
      y: (origin.y + firstVertex.y + secondVertex.y + oppositeVertex.y) / 4,
    };
    if (Math.hypot(center.x, center.y) > radius + EPSILON) return [];
    const edgeAngle = Math.atan2(firstVertex.y - origin.y, firstVertex.x - origin.x);
    const directionStep = second - first;
    const kind: PenroseRhombusKind = directionStep === 1 || directionStep === 4 ? 'thick' : 'thin';
    return [{
      id: `${latticeKey(index)}:${first}-${second}`,
      kind,
      vertices: [origin, firstVertex, oppositeVertex, secondVertex] as [Point2, Point2, Point2, Point2],
      center,
      orientation: edgeAngle,
    }];
  });

  bakedPatchCache.set(level, tiles);
  return tiles;
}

/**
 * Fallback for future generations or alternate families that are not shipped
 * as baked assets. Built-in L0–L5 callers should use createPenroseRhombusPatch
 * so they remain synchronous and instant.
 */
export function generatePenroseRhombusPatchInWorker(radius = 16): Promise<PenroseRhombus[]> {
  return new Promise((resolve, reject) => {
    const worker = new Worker(new URL('./penrose-generation.worker.ts', import.meta.url), {
      type: 'module',
    });
    worker.onmessage = event => {
      worker.terminate();
      resolve(event.data.tiles as PenroseRhombus[]);
    };
    worker.onerror = event => {
      worker.terminate();
      reject(event.error ?? new Error(event.message || 'Penrose generation worker failed'));
    };
    worker.postMessage({ radius });
  });
}