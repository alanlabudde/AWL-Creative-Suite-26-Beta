import {
  buildOccupiedMask,
  createCubeFspCandidate,
  fillCubeFspGaps,
  type CubeFspCandidate,
  type CubeFspOptions,
  type CubeFspPlacement,
} from './cubeFsp';

export interface CubeFspRelaxProgress {
  cycles: number;
  bestCoverage: number;
  bestCount: number;
}

function randomInt(random: () => number, min: number, max: number): number {
  return min + Math.floor(random() * Math.max(1, max - min + 1));
}

function shuffle<T>(items: T[], random: () => number): T[] {
  const result = [...items];
  for (let index = result.length - 1; index > 0; index -= 1) {
    const target = randomInt(random, 0, index);
    [result[index], result[target]] = [result[target], result[index]];
  }
  return result;
}

function measure(candidate: CubeFspCandidate): number {
  const usedCells = candidate.occupied.reduce((sum, value) => sum + value, 0);
  // Coverage dominates. Cube count is a useful tie-breaker; fewer isolated
  // leftover regions is a smaller, secondary preference.
  return usedCells * 1_000_000
    + candidate.placements.length * 100
    - candidate.negativeRegionCount;
}

function occupiedExcept(candidate: CubeFspCandidate, index: number): Uint8Array {
  const occupied = new Uint8Array(candidate.gridSize * candidate.gridSize);
  for (let pieceIndex = 0; pieceIndex < candidate.placements.length; pieceIndex += 1) {
    if (pieceIndex === index) continue;
    const { x, y, size } = candidate.placements[pieceIndex];
    for (let dy = 0; dy < size; dy += 1) {
      for (let dx = 0; dx < size; dx += 1) {
        const px = candidate.toroidal ? (x + dx) % candidate.gridSize : x + dx;
        const py = candidate.toroidal ? (y + dy) % candidate.gridSize : y + dy;
        occupied[py * candidate.gridSize + px] = 1;
      }
    }
  }
  return occupied;
}

function fitsMask(
  occupied: Uint8Array,
  gridSize: number,
  toroidal: boolean,
  x: number,
  y: number,
  size: number,
): boolean {
  if (toroidal) {
    x = ((x % gridSize) + gridSize) % gridSize;
    y = ((y % gridSize) + gridSize) % gridSize;
  } else if (x < 0 || y < 0 || x + size > gridSize || y + size > gridSize) {
    return false;
  }
  for (let dy = 0; dy < size; dy += 1) {
    const py = toroidal ? (y + dy) % gridSize : y + dy;
    for (let dx = 0; dx < size; dx += 1) {
      const px = toroidal ? (x + dx) % gridSize : x + dx;
      if (occupied[py * gridSize + px]) return false;
    }
  }
  return true;
}

function largestAt(
  occupied: Uint8Array,
  gridSize: number,
  toroidal: boolean,
  x: number,
  y: number,
  currentSize: number,
  maxSize: number,
): CubeFspPlacement {
  let best: CubeFspPlacement = { x, y, size: currentSize };
  for (let size = currentSize + 1; size <= maxSize; size += 1) {
    const delta = size - currentSize;
    const offsets = [
      [0, 0], [-delta, 0], [0, -delta], [-delta, -delta],
      [-Math.floor(delta / 2), 0], [0, -Math.floor(delta / 2)],
      [-Math.floor(delta / 2), -Math.floor(delta / 2)],
    ];
    for (const [dx, dy] of offsets) {
      const nextX = x + dx;
      const nextY = y + dy;
      if (fitsMask(occupied, gridSize, toroidal, nextX, nextY, size)) {
        best = { x: toroidal ? nextX % gridSize : nextX, y: toroidal ? nextY % gridSize : nextY, size };
      }
    }
  }
  return best;
}

function growAt(
  seed: CubeFspCandidate,
  index: number,
  maxSize: number,
): CubeFspCandidate {
  const original = seed.placements[index];
  const occupied = occupiedExcept(seed, index);
  let bestPlacement = original;
  for (let size = original.size + 1; size <= maxSize; size += 1) {
    const delta = size - original.size;
    const offsets = [
      [0, 0], [-delta, 0], [0, -delta], [-delta, -delta],
      [-Math.floor(delta / 2), 0], [0, -Math.floor(delta / 2)],
      [-Math.floor(delta / 2), -Math.floor(delta / 2)],
    ];
    for (const [dx, dy] of offsets) {
      const x = original.x + dx;
      const y = original.y + dy;
      if (fitsMask(occupied, seed.gridSize, seed.toroidal, x, y, size)) {
        bestPlacement = {
          x: seed.toroidal ? x % seed.gridSize : x,
          y: seed.toroidal ? y % seed.gridSize : y,
          size,
        };
      }
    }
  }
  if (bestPlacement === original) return seed;
  const placements = seed.placements.map(piece => ({ ...piece }));
  placements[index] = bestPlacement;
  return createCubeFspCandidate(placements, placements.length, seed.gridSize, seed.toroidal, 'fsp');
}

function settlePiece(
  seed: CubeFspCandidate,
  index: number,
  radius: number,
  maxSize: number,
  random: () => number,
): CubeFspCandidate {
  const original = seed.placements[index];
  const occupied = occupiedExcept(seed, index);
  let bestPlacement = largestAt(
    occupied, seed.gridSize, seed.toroidal,
    original.x, original.y, original.size, maxSize,
  );
  let bestPotential = bestPlacement.size * bestPlacement.size;
  const directions: Array<[number, number]> = [
    [1, 0], [-1, 0], [0, 1], [0, -1],
  ];
  const offsets: Array<[number, number]> = [[0, 0]];
  for (let distance = 1; distance <= radius; distance += 1) {
    for (const [dx, dy] of directions) offsets.push([dx * distance, dy * distance]);
  }
  // A few diagonal destinations are useful as the result of successive
  // horizontal/vertical shoves, while every accepted move remains grid-aligned.
  for (let attempt = 0; attempt < 8; attempt += 1) {
    offsets.push([
      randomInt(random, -radius, radius),
      randomInt(random, -radius, radius),
    ]);
  }
  for (const [dx, dy] of shuffle(offsets, random)) {
    if (dx === 0 && dy === 0) continue;
    const x = original.x + dx;
    const y = original.y + dy;
    if (!fitsMask(occupied, seed.gridSize, seed.toroidal, x, y, original.size)) continue;
    const growable = largestAt(
      occupied, seed.gridSize, seed.toroidal, x, y, original.size, maxSize,
    );
    const potential = growable.size * growable.size;
    if (potential > bestPotential || potential === bestPotential && random() < 0.08) {
      bestPlacement = growable;
      bestPotential = potential;
    }
  }
  if (bestPlacement.x === original.x && bestPlacement.y === original.y
    && bestPlacement.size === original.size) return growAt(seed, index, maxSize);
  const placements = seed.placements.map(piece => ({ ...piece }));
  placements[index] = bestPlacement;
  return createCubeFspCandidate(placements, placements.length, seed.gridSize, seed.toroidal, 'fsp');
}

function shrinkAroundCenters(
  seed: CubeFspCandidate,
  factor: number,
  minimumSize: number,
  random: () => number,
  locked: Set<number>,
): CubeFspCandidate {
  const placements = seed.placements.map((piece, index) => {
    if (locked.has(index)) return { ...piece };
    const randomizedFactor = factor * (0.94 + random() * 0.12);
    const size = Math.max(minimumSize, Math.min(piece.size, Math.floor(piece.size * randomizedFactor)));
    const reduction = piece.size - size;
    return {
      x: piece.x + Math.floor(reduction / 2),
      y: piece.y + Math.floor(reduction / 2),
      size,
    };
  });
  try {
    return createCubeFspCandidate(
      placements, placements.length, seed.gridSize, seed.toroidal, 'fsp',
    );
  } catch {
    return seed;
  }
}

/**
 * A bounded anytime heuristic inspired by the user's enlarge/shrink method.
 * It deliberately keeps all accepted layouts integral, in-bounds, and
 * non-overlapping. It does not claim global optimality.
 */
export async function searchCubeFspByRelaxation(
  initial: CubeFspCandidate,
  options: CubeFspOptions,
  config: {
    shouldCancel?: () => boolean;
    onProgress?: (progress: CubeFspRelaxProgress, candidate: CubeFspCandidate) => void;
    maxCycles?: number;
    random?: () => number;
    lockedIndices?: number[];
  } = {},
): Promise<CubeFspCandidate> {
  const random = config.random ?? Math.random;
  const gridSize = initial.gridSize;
  const minSize = Math.max(1, Math.round(gridSize * options.minSizePercent / 100));
  const maxSize = Math.max(minSize, Math.min(
    gridSize,
    Math.round(gridSize * options.maxSizePercent / 100),
  ));
  let best = fillCubeFspGaps(initial, options);
  const locked = new Set(config.lockedIndices ?? []);
  let cycle = 0;
  const factors = [0.88, 0.68, 0.44, 0.78, 0.56, 0.94, 0.32];
  while (!config.shouldCancel?.() && cycle < (config.maxCycles ?? Number.POSITIVE_INFINITY)) {
    cycle += 1;
    const factor = factors[(cycle - 1) % factors.length];
    let current = shrinkAroundCenters(best, factor, minSize, random, locked);
    const span = Math.max(1, Math.round((1 - factor) * gridSize * 0.35));
    const order = shuffle(current.placements.map((_, index) => index).filter(index => !locked.has(index)), random);
    for (const index of order) {
      if (config.shouldCancel?.()) break;
      current = settlePiece(current, index, span, maxSize, random);
    }
    current = fillCubeFspGaps(current, options);
    try {
      buildOccupiedMask(current.placements, gridSize, current.toroidal);
    } catch {
      current = best;
    }
    const improved = measure(current) > measure(best);
    if (improved) best = current;
    if (cycle === 1 || cycle % 3 === 0 || improved) config.onProgress?.({
      cycles: cycle,
      bestCoverage: best.coverage,
      bestCount: best.placements.length,
    }, best);
    // Yield so a dedicated worker can receive cancellation and report status.
    await new Promise<void>(resolve => setTimeout(resolve, 0));
  }
  return best;
}
