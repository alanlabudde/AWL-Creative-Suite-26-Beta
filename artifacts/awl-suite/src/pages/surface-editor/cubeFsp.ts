export interface CubeFspOptions {
  gridSize: number;
  minPieces: number;
  maxPieces: number;
  minSizePercent: number;
  maxSizePercent: number;
  favorLarge: number;
  distinctSizes: boolean;
  toroidal: boolean;
}

export interface CubeFspPlacement {
  x: number;
  y: number;
  size: number;
}

export interface CubeFspCandidate {
  placements: CubeFspPlacement[];
  requestedCount: number;
  coverage: number;
  occupied: Uint8Array;
  negativeLabels: Int32Array;
  negativeRegionCount: number;
  gridSize: number;
  toroidal: boolean;
  source: 'fsp' | 'exact' | 'known';
}

function randomInteger(random: () => number, min: number, max: number): number {
  return min + Math.floor(random() * (max - min + 1));
}

function weightedIndex(
  weights: number[],
  random: () => number,
): number {
  const total = weights.reduce((sum, weight) => sum + weight, 0);
  let target = random() * total;
  for (let index = 0; index < weights.length; index++) {
    target -= weights[index];
    if (target <= 0) return index;
  }
  return Math.max(0, weights.length - 1);
}

function pickSize(
  sizes: number[],
  favorLarge: number,
  random: () => number,
): number | null {
  if (!sizes.length) return null;
  const minimum = sizes[0];
  const maximum = sizes[sizes.length - 1];
  const bias = Math.max(0, Math.min(100, favorLarge)) / 100;
  const weights = sizes.map((size) => {
    const range = Math.max(1, maximum - minimum);
    const normalized = (size - minimum) / range;
    return Math.exp((bias - 0.5) * normalized * 4);
  });
  return sizes.splice(weightedIndex(weights, random), 1)[0] ?? null;
}

function placementFits(
  occupied: Uint8Array,
  gridSize: number,
  placement: CubeFspPlacement,
  toroidal: boolean,
): boolean {
  const { x, y, size } = placement;
  if (!toroidal && (x + size > gridSize || y + size > gridSize)) return false;
  for (let row = 0; row < size; row++) {
    const cellY = toroidal ? (y + row) % gridSize : y + row;
    for (let column = 0; column < size; column++) {
      const cellX = toroidal ? (x + column) % gridSize : x + column;
      if (occupied[cellY * gridSize + cellX]) return false;
    }
  }
  return true;
}

export function buildOccupiedMask(
  placements: CubeFspPlacement[],
  gridSize: number,
  toroidal: boolean,
): Uint8Array {
  if (!Number.isInteger(gridSize) || gridSize < 1) {
    throw new Error('The packing grid must have a positive whole-number side length.');
  }
  const occupied = new Uint8Array(gridSize * gridSize);
  for (const placement of placements) {
    if (![placement.x, placement.y, placement.size].every(Number.isInteger)
      || placement.x < 0 || placement.y < 0 || placement.size < 1
      || placement.size > gridSize || placement.x >= gridSize || placement.y >= gridSize) {
      throw new Error('Cube placements require valid whole-number coordinates and sizes.');
    }
    if (!placementFits(occupied, gridSize, placement, toroidal)) {
      throw new Error('Cube placements overlap or extend beyond the square boundary.');
    }
    for (let row = 0; row < placement.size; row++) {
      const y = toroidal ? (placement.y + row) % gridSize : placement.y + row;
      for (let column = 0; column < placement.size; column++) {
        const x = toroidal ? (placement.x + column) % gridSize : placement.x + column;
        occupied[y * gridSize + x] = 1;
      }
    }
  }
  return occupied;
}

export function findNegativeRegions(
  occupied: Uint8Array,
  gridSize: number,
  toroidal: boolean,
): { labels: Int32Array; count: number } {
  const labels = new Int32Array(gridSize * gridSize);
  const queue = new Int32Array(gridSize * gridSize);
  let regionCount = 0;

  for (let start = 0; start < occupied.length; start++) {
    if (occupied[start] || labels[start]) continue;
    regionCount++;
    let head = 0;
    let tail = 0;
    queue[tail++] = start;
    labels[start] = regionCount;

    while (head < tail) {
      const cell = queue[head++];
      const x = cell % gridSize;
      const y = Math.floor(cell / gridSize);
      const neighbors = [
        x > 0 ? cell - 1 : toroidal ? cell + gridSize - 1 : -1,
        x + 1 < gridSize ? cell + 1 : toroidal ? cell - gridSize + 1 : -1,
        y > 0 ? cell - gridSize : toroidal ? cell + gridSize * (gridSize - 1) : -1,
        y + 1 < gridSize ? cell + gridSize : toroidal ? cell - gridSize * (gridSize - 1) : -1,
      ];
      for (const neighbor of neighbors) {
        if (neighbor < 0 || occupied[neighbor] || labels[neighbor]) continue;
        labels[neighbor] = regionCount;
        queue[tail++] = neighbor;
      }
    }
  }
  return { labels, count: regionCount };
}

function makeCandidate(
  placements: CubeFspPlacement[],
  requestedCount: number,
  options: CubeFspOptions,
): CubeFspCandidate {
  return createCubeFspCandidate(
    placements,
    requestedCount,
    options.gridSize,
    options.toroidal,
    'fsp',
  );
}

export function createCubeFspCandidate(
  placements: CubeFspPlacement[],
  requestedCount: number,
  gridSize: number,
  toroidal = false,
  source: CubeFspCandidate['source'] = 'exact',
): CubeFspCandidate {
  const occupied = buildOccupiedMask(placements, gridSize, toroidal);
  const negative = findNegativeRegions(occupied, gridSize, toroidal);
  const coverage = occupied.reduce((sum, cell) => sum + cell, 0)
    / (gridSize * gridSize);
  return {
    placements,
    requestedCount,
    coverage,
    occupied,
    negativeLabels: negative.labels,
    negativeRegionCount: negative.count,
    gridSize,
    toroidal,
    source,
  };
}

export function updateCubeFspPlacement(
  candidate: CubeFspCandidate,
  index: number,
  update: Partial<CubeFspPlacement>,
): CubeFspCandidate | null {
  if (!candidate.placements[index]) return null;
  const placements = candidate.placements.map((placement, placementIndex) =>
    placementIndex === index ? { ...placement, ...update } : { ...placement },
  );
  try {
    return createCubeFspCandidate(
      placements,
      candidate.requestedCount,
      candidate.gridSize,
      candidate.toroidal,
      'fsp',
    );
  } catch {
    return null;
  }
}

/** Adds the largest remaining axis-aligned square at each row-major gap. */
export function fillCubeFspGaps(
  candidate: CubeFspCandidate,
  options: CubeFspOptions,
): CubeFspCandidate {
  const gridSize = candidate.gridSize;
  const minimumSize = Math.max(1, Math.round(gridSize * options.minSizePercent / 100));
  const maximumSize = Math.max(minimumSize, Math.min(
    gridSize,
    Math.round(gridSize * options.maxSizePercent / 100),
  ));
  const maxPieces = Math.max(candidate.placements.length, Math.floor(options.maxPieces));
  const placements = candidate.placements.map(placement => ({ ...placement }));
  const occupied = buildOccupiedMask(placements, gridSize, candidate.toroidal);
  const mark = (x: number, y: number, size: number, value: number) => {
    for (let dy = 0; dy < size; dy += 1) {
      for (let dx = 0; dx < size; dx += 1) {
        const px = candidate.toroidal ? (x + dx) % gridSize : x + dx;
        const py = candidate.toroidal ? (y + dy) % gridSize : y + dy;
        occupied[py * gridSize + px] = value;
      }
    }
  };
  const fits = (x: number, y: number, size: number) => {
    if (!candidate.toroidal && (x + size > gridSize || y + size > gridSize)) return false;
    for (let dy = 0; dy < size; dy += 1) {
      for (let dx = 0; dx < size; dx += 1) {
        const px = candidate.toroidal ? (x + dx) % gridSize : x + dx;
        const py = candidate.toroidal ? (y + dy) % gridSize : y + dy;
        if (occupied[py * gridSize + px]) return false;
      }
    }
    return true;
  };
  while (placements.length < maxPieces) {
    let added = false;
    for (let y = 0; y < gridSize && !added; y += 1) {
      for (let x = 0; x < gridSize && !added; x += 1) {
        if (occupied[y * gridSize + x]) continue;
        const used = new Set(placements.map(placement => placement.size));
        const sizes = Array.from(
          { length: maximumSize - minimumSize + 1 },
          (_, index) => maximumSize - index,
        ).sort((a, b) => {
          if (!options.distinctSizes) return b - a;
          return Number(used.has(a)) - Number(used.has(b)) || b - a;
        });
        const size = sizes.find(value => fits(x, y, value));
        if (size === undefined) continue;
        placements.push({ x, y, size });
        mark(x, y, size, 1);
        added = true;
      }
    }
    if (!added) break;
  }
  return createCubeFspCandidate(
    placements,
    candidate.requestedCount,
    gridSize,
    candidate.toroidal,
    'fsp',
  );
}

function tryPack(
  options: CubeFspOptions,
  requestedCount: number,
  random: () => number,
): CubeFspCandidate {
  const gridSize = options.gridSize;
  const minimumSize = Math.max(1, Math.round(gridSize * options.minSizePercent / 100));
  const maximumSize = Math.max(minimumSize, Math.min(
    Math.floor(gridSize / 2),
    Math.round(gridSize * options.maxSizePercent / 100),
  ));
  const sizes = Array.from(
    { length: maximumSize - minimumSize + 1 },
    (_, index) => minimumSize + index,
  );
  const target = options.distinctSizes
    ? Math.min(requestedCount, sizes.length)
    : requestedCount;
  const occupied = new Uint8Array(gridSize * gridSize);
  const placements: CubeFspPlacement[] = [];
  const unusedSizes = [...sizes];

  for (let index = 0; index < target; index++) {
    const sizePool = options.distinctSizes ? unusedSizes : [...sizes];
    const size = pickSize(sizePool, options.favorLarge, random);
    if (size === null) break;
    const maxX = options.toroidal ? gridSize - 1 : gridSize - size;
    const maxY = options.toroidal ? gridSize - 1 : gridSize - size;
    let placed: CubeFspPlacement | null = null;
    for (let attempt = 0; attempt < 260; attempt++) {
      const placement = {
        x: randomInteger(random, 0, maxX),
        y: randomInteger(random, 0, maxY),
        size,
      };
      if (placementFits(occupied, gridSize, placement, options.toroidal)) {
        placed = placement;
        break;
      }
    }
    if (!placed) {
      if (options.distinctSizes) unusedSizes.push(size);
      continue;
    }
    placements.push(placed);
    for (let row = 0; row < size; row++) {
      const y = options.toroidal ? (placed.y + row) % gridSize : placed.y + row;
      for (let column = 0; column < size; column++) {
        const x = options.toroidal ? (placed.x + column) % gridSize : placed.x + column;
        occupied[y * gridSize + x] = 1;
      }
    }
  }
  return makeCandidate(placements, target, options);
}

function candidateQuality(candidate: CubeFspCandidate): number {
  return candidate.placements.length * 100 + candidate.coverage;
}

export function generateCubeFspCandidates(
  options: CubeFspOptions,
  candidateCount = 4,
  random: () => number = Math.random,
): CubeFspCandidate[] {
  const gridSize = Math.max(8, Math.floor(options.gridSize));
  const minSizePercent = Math.max(2, Math.min(45, options.minSizePercent));
  const maxSizePercent = Math.max(minSizePercent, Math.min(49, options.maxSizePercent));
  const safeOptions = {
    ...options,
    gridSize,
    minPieces: Math.max(1, Math.floor(options.minPieces)),
    maxPieces: Math.max(Math.max(1, Math.floor(options.minPieces)), Math.floor(options.maxPieces)),
    minSizePercent,
    maxSizePercent,
    favorLarge: Math.max(0, Math.min(100, options.favorLarge)),
  };
  const attempts = Math.max(12, candidateCount * 6);
  const candidates: CubeFspCandidate[] = [];
  for (let attempt = 0; attempt < attempts; attempt++) {
    const requestedCount = randomInteger(random, safeOptions.minPieces, safeOptions.maxPieces);
    const candidate = tryPack(safeOptions, requestedCount, random);
    if (!candidates.some((existing) =>
      existing.placements.length === candidate.placements.length
      && existing.placements.every((placement, index) => {
        const other = candidate.placements[index];
        return placement.x === other.x && placement.y === other.y && placement.size === other.size;
      })
    )) {
      candidates.push(candidate);
    }
  }
  candidates.sort((left, right) => candidateQuality(right) - candidateQuality(left));
  return candidates.slice(0, Math.max(1, candidateCount));
}
