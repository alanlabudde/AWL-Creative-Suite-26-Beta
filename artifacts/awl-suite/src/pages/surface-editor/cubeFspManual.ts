import {
  createCubeFspCandidate,
  type CubeFspCandidate,
  type CubeFspOptions,
  type CubeFspPlacement,
} from './cubeFsp';

const wrap = (value: number, side: number) => ((value % side) + side) % side;

function make(seed: CubeFspCandidate, pieces: CubeFspPlacement[]): CubeFspCandidate | null {
  try {
    return createCubeFspCandidate(pieces, seed.requestedCount, seed.gridSize, seed.toroidal, 'fsp');
  } catch {
    return null;
  }
}

function intersect(a: CubeFspPlacement, b: CubeFspPlacement): boolean {
  return a.x < b.x + b.size && a.x + a.size > b.x
    && a.y < b.y + b.size && a.y + a.size > b.y;
}

export function movePackingSelection(
  seed: CubeFspCandidate,
  indices: number[],
  dx: number,
  dy: number,
): CubeFspCandidate | null {
  const chosen = new Set(indices);
  const pieces = seed.placements.map((piece, index) => {
    if (!chosen.has(index)) return { ...piece };
    const x = piece.x + Math.round(dx);
    const y = piece.y + Math.round(dy);
    return { ...piece, x: seed.toroidal ? wrap(x, seed.gridSize) : x,
      y: seed.toroidal ? wrap(y, seed.gridSize) : y };
  });
  return make(seed, pieces);
}

/** Push neighboring pieces along a grid axis; locked/selected pieces stay fixed.
 * A failed trial is discarded completely. On the torus, simple collision tests
 * need periodic copies, so reject pushing there rather than pretending it works.
 */
function pushNeighbors(
  seed: CubeFspCandidate,
  pieces: CubeFspPlacement[],
  protectedIndices: Set<number>,
  direction: [number, number],
): CubeFspCandidate | null {
  if (seed.toroidal) return null;
  const [dx, dy] = direction;
  for (let pass = 0; pass < pieces.length * 2; pass += 1) {
    let changed = false;
    for (let i = 0; i < pieces.length; i += 1) {
      for (let j = i + 1; j < pieces.length; j += 1) {
        if (!intersect(pieces[i], pieces[j])) continue;
        const fixedI = protectedIndices.has(i);
        const fixedJ = protectedIndices.has(j);
        if (fixedI && fixedJ) return null;
        let moving = j;
        let obstacle = i;
        if (fixedJ || !fixedI && (dx > 0 ? pieces[i].x > pieces[j].x
          : dx < 0 ? pieces[i].x < pieces[j].x
            : dy > 0 ? pieces[i].y > pieces[j].y : pieces[i].y < pieces[j].y)) {
          moving = i;
          obstacle = j;
        }
        const piece = pieces[moving];
        const other = pieces[obstacle];
        if (dx > 0) piece.x = other.x + other.size;
        else if (dx < 0) piece.x = other.x - piece.size;
        else if (dy > 0) piece.y = other.y + other.size;
        else piece.y = other.y - piece.size;
        if (piece.x < 0 || piece.y < 0 || piece.x + piece.size > seed.gridSize
          || piece.y + piece.size > seed.gridSize) return null;
        changed = true;
      }
    }
    if (!changed) return make(seed, pieces);
  }
  return null;
}

export function resizePackingSelection(
  seed: CubeFspCandidate,
  indices: number[],
  delta: number,
  options: CubeFspOptions,
  locked: number[] = [],
  settle = false,
): CubeFspCandidate | null {
  const selected = indices.filter(index => seed.placements[index]);
  if (!selected.length || selected.some(index => locked.includes(index))) return null;
  const minimum = Math.max(1, Math.round(seed.gridSize * options.minSizePercent / 100));
  const maximum = Math.min(seed.gridSize, Math.max(minimum,
    Math.round(seed.gridSize * options.maxSizePercent / 100)));
  let left = Infinity, top = Infinity, right = -Infinity, bottom = -Infinity;
  let largest = 0;
  selected.forEach(index => {
    const piece = seed.placements[index];
    left = Math.min(left, piece.x); top = Math.min(top, piece.y);
    right = Math.max(right, piece.x + piece.size); bottom = Math.max(bottom, piece.y + piece.size);
    largest = Math.max(largest, piece.size);
  });
  const centerX = (left + right) / 2;
  const centerY = (top + bottom) / 2;
  const scale = selected.length > 1 ? Math.max(0.05, (largest + delta) / largest) : 1;
  const chosen = new Set(selected);
  let invalid = false;
  const pieces = seed.placements.map((piece, index) => {
    if (!chosen.has(index)) return { ...piece };
    // Existing presets can sit outside the artistic size sliders. Permit
    // resizing toward the allowed interval rather than trapping them there.
    const size = selected.length === 1 ? piece.size + delta
      : piece.size + (delta < 0 ? -1 : 1) * Math.max(1, Math.round(piece.size * Math.abs(scale - 1)));
    if (size < 1 || size > seed.gridSize || size < minimum && size <= piece.size
      || size > maximum && size >= piece.size) invalid = true;
    const x = selected.length === 1 ? piece.x
      : Math.round(centerX + (piece.x + piece.size / 2 - centerX) * scale - size / 2);
    const y = selected.length === 1 ? piece.y
      : Math.round(centerY + (piece.y + piece.size / 2 - centerY) * scale - size / 2);
    return { x: seed.toroidal ? wrap(x, seed.gridSize) : x,
      y: seed.toroidal ? wrap(y, seed.gridSize) : y, size };
  });
  if (invalid) return null;
  const direct = make(seed, pieces);
  if (direct || !settle) return direct;
  const protectedIndices = new Set([...locked, ...selected]);
  for (const direction of [[1, 0], [0, 1], [-1, 0], [0, -1]] as Array<[number, number]>) {
    const pushed = pushNeighbors(seed, pieces.map(piece => ({ ...piece })), protectedIndices, direction);
    if (pushed) return pushed;
  }
  return null;
}

/** Compact unlocked pieces toward a corner, with unchanged sizes. */
export function settlePacking(
  seed: CubeFspCandidate,
  locked: number[] = [],
): CubeFspCandidate {
  if (seed.toroidal) return seed;
  const pieces = seed.placements.map(piece => ({ ...piece }));
  const order = pieces.map((_, index) => index).filter(index => !locked.includes(index))
    .sort((a, b) => pieces[a].x + pieces[a].y - pieces[b].x - pieces[b].y);
  for (let pass = 0; pass < 3; pass += 1) {
    for (const index of order) {
      const piece = pieces[index];
      let x = 0;
      for (let j = 0; j < pieces.length; j += 1) {
        const other = pieces[j];
        if (j !== index && other.x + other.size <= piece.x
          && piece.y < other.y + other.size && piece.y + piece.size > other.y) {
          x = Math.max(x, other.x + other.size);
        }
      }
      piece.x = x;
      let y = 0;
      for (let j = 0; j < pieces.length; j += 1) {
        const other = pieces[j];
        if (j !== index && other.y + other.size <= piece.y
          && piece.x < other.x + other.size && piece.x + piece.size > other.x) {
          y = Math.max(y, other.y + other.size);
        }
      }
      piece.y = y;
    }
  }
  return make(seed, pieces) ?? seed;
}
