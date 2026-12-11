import { z } from 'zod';

export const packingPlacementSchema = z.object({
  x: z.number().int().min(0).max(255),
  y: z.number().int().min(0).max(255),
  size: z.number().int().min(1).max(256),
}).strict();
const optionsSchema = z.object({
  gridSize: z.number().int().min(8).max(256),
  minPieces: z.number().int().min(1).max(256),
  maxPieces: z.number().int().min(1).max(256),
  minSizePercent: z.number().min(1).max(49),
  maxSizePercent: z.number().min(1).max(49),
  favorLarge: z.number().min(0).max(100),
  distinctSizes: z.boolean(),
  toroidal: z.boolean(),
}).strict();
export const packingSearchSchema = z.object({
  options: optionsSchema,
  locked: z.array(packingPlacementSchema).max(256).default([]),
  seed: z.number().int().min(0).max(0xffffffff),
  timeLimitSeconds: z.number().int().min(1).max(20).default(15),
}).strict();
export type PackingSearchRequest = z.infer<typeof packingSearchSchema>;
export type PackingPlacement = z.infer<typeof packingPlacementSchema>;
export interface PackingSolution {
  placements: PackingPlacement[];
  coverage: number;
  count: number;
}
export type PackingSearchEvent =
  | { type: 'status'; message: string }
  | { type: 'solution'; solution: PackingSolution; trial: number }
  | { type: 'done'; solution: PackingSolution | null; trials: number }
  | { type: 'error'; message: string };

export function packingSizeRange(request: PackingSearchRequest) {
  const o = request.options;
  return {
    min: Math.max(1, Math.round(o.gridSize * o.minSizePercent / 100)),
    max: Math.max(1, Math.round(o.gridSize * o.maxSizePercent / 100)),
  };
}

export function validatePackingPlacements(placements: PackingPlacement[], board: number): number {
  const occupied = new Uint8Array(board * board);
  let area = 0;
  for (const piece of placements) {
    if (![piece.x, piece.y, piece.size].every(Number.isInteger) || piece.size < 1
      || piece.x < 0 || piece.y < 0 || piece.x + piece.size > board || piece.y + piece.size > board)
      throw new Error('A cube crosses the packing boundary.');
    for (let y = piece.y; y < piece.y + piece.size; y++)
      for (let x = piece.x; x < piece.x + piece.size; x++) {
        const cell = y * board + x;
        if (occupied[cell]) throw new Error('Cubes overlap.');
        occupied[cell] = 1;
        area++;
      }
  }
  return area / occupied.length;
}

export function validatePackingRequest(request: PackingSearchRequest) {
  const o = request.options;
  if (o.toroidal) throw new Error('PackingSolver currently supports bounded squares. Turn off toroidal wrapping, or use the original fuzzy size method.');
  if (o.minPieces > o.maxPieces || o.minSizePercent > o.maxSizePercent)
    throw new Error('Minimum limits cannot exceed maximum limits.');
  if (request.locked.length > o.maxPieces)
    throw new Error('There are more locked cubes than Maximum cubes. Raise the maximum or unlock cubes.');
  const { min, max } = packingSizeRange(request);
  const coverage = validatePackingPlacements(request.locked, o.gridSize);
  const lockedSizes = new Set(request.locked.map(piece => piece.size));
  if (o.distinctSizes && lockedSizes.size !== request.locked.length)
    throw new Error('Locked cubes repeat sizes. Unlock them or turn off different sizes.');
  const available = Array.from({ length: max - min + 1 }, (_, index) => min + index)
    .filter(size => !o.distinctSizes || !lockedSizes.has(size));
  const needed = Math.max(0, o.minPieces - request.locked.length);
  if (needed && (!available.length || (o.distinctSizes && needed > available.length)))
    throw new Error('Too few different sizes for the minimum count. Widen the size range or lower Minimum cubes.');
  const minimumArea = o.distinctSizes
    ? available.slice(0, needed).reduce((sum, size) => sum + size * size, 0)
    : needed * min * min;
  if (minimumArea > Math.round((1 - coverage) * o.gridSize * o.gridSize))
    throw new Error('The minimum cube count and sizes need more area than is available. Lower the minimum count or smallest size.');
}

/** Dimension selection is ours; all geometric packing is done by PackingSolver. */
export function packingInstance(request: PackingSearchRequest, trial: number) {
  const o = request.options;
  const { min, max } = packingSizeRange(request);
  const lockedArea = request.locked.reduce((sum, piece) => sum + piece.size ** 2, 0);
  const freeArea = o.gridSize ** 2 - lockedArea;
  const remainingCount = o.maxPieces - request.locked.length;
  const needed = Math.max(0, o.minPieces - request.locked.length);
  const lockedSizes = new Set(request.locked.map(piece => piece.size));
  const sizes = Array.from({ length: max - min + 1 }, (_, i) => i + min)
    .filter(size => !o.distinctSizes || !lockedSizes.has(size));
  let state = (request.seed + trial * 2654435761) >>> 0;
  const random = () => ((state = (1664525 * state + 1013904223) >>> 0) / 0x100000000);
  const jitter = new Map(sizes.map(size => [size, random()]));
  const target = Math.max(0, Math.min(100,
    o.favorLarge + (trial === 0 ? 0 : ((trial * 29) % 61) - 30))) / 100;
  const biasedOrder = [...sizes].sort((a, b) => {
    const score = (size: number) => {
      const normalized = (size - min) / Math.max(1, max - min);
      return Math.abs(normalized - target) + (jitter.get(size) ?? 0) * 0.16;
    };
    return score(a) - score(b);
  });
  const required = new Map<number, number>();
  let areaLeft = freeArea;
  for (let index = 0; index < needed; index++) {
    const slotsAfter = needed - index - 1;
    const pool = biasedOrder.filter(size =>
      (!o.distinctSizes || !required.has(size))
      && size * size + slotsAfter * min * min <= areaLeft);
    if (!pool.length) return null;
    const size = pool[index % pool.length];
    required.set(size, (required.get(size) ?? 0) + 1);
    areaLeft -= size * size;
  }
  const copiesBySize = new Map(required);
  let optionalCopies = remainingCount - needed;
  const optionalTypeLimit = o.distinctSizes
    ? Math.min(optionalCopies, sizes.length - required.size)
    : Math.min(optionalCopies, Math.max(2, Math.ceil(Math.sqrt(remainingCount))));
  const optionalPool = biasedOrder.filter(size => !o.distinctSizes || !required.has(size))
    .slice(0, optionalTypeLimit);
  for (let index = 0; index < Math.min(optionalCopies, optionalPool.length); index++) {
    const size = optionalPool[index];
    copiesBySize.set(size, (copiesBySize.get(size) ?? 0) + 1);
    optionalCopies--;
  }
  while (optionalCopies > 0 && optionalPool.length) {
    const pool = optionalPool.filter(size =>
      (copiesBySize.get(size) ?? 0) < Math.floor(freeArea / (size * size)));
    if (!pool.length) break;
    const size = pool[Math.min(pool.length - 1, Math.floor(random() * pool.length))];
    copiesBySize.set(size, (copiesBySize.get(size) ?? 0) + 1);
    optionalCopies--;
  }
  const item_types = Array.from(copiesBySize.entries()).map(([size, copies]) => ({
    x: size, y: size, oriented: true, copies,
    copies_min: required.get(size) ?? 0,
    profit: size * size,
  })).filter(item => item.copies > 0);
  if (item_types.reduce((sum, item) => sum + item.copies, 0) > remainingCount) return null;
  return {
    objective: 'knapsack',
    bin_types: [{
      x: o.gridSize, y: o.gridSize, copies: 1,
      defects: request.locked.map(p => ({ x: p.x, y: p.y, width: p.size, height: p.size })),
    }],
    item_types,
  };
}

export function packingSolution(certificate: string, request: PackingSearchRequest): PackingSolution {
  if (certificate.length > 100_000) throw new Error('PackingSolver returned an oversized certificate.');
  const lines = certificate.trim().split(/\r?\n/).map(line => line.split(','));
  const header = lines.shift()!;
  const column = (row: string[], key: string) => Number(row[header.indexOf(key)]);
  const binRows = lines.filter(row => row[0] === 'BIN');
  if (binRows.length > 1 || binRows.some(row => column(row, 'COPIES') !== 1
    || column(row, 'LX') !== request.options.gridSize || column(row, 'LY') !== request.options.gridSize))
    throw new Error('PackingSolver returned a different container.');
  const inserted = lines.filter(row => row[0] === 'ITEM').map(row => {
    if (column(row, 'LX') !== column(row, 'LY') || column(row, 'COPIES') !== 1 || column(row, 'BIN') !== 0)
      throw new Error('PackingSolver returned invalid square data.');
    return { x: column(row, 'X'), y: column(row, 'Y'), size: column(row, 'LX') };
  });
  const placements = [...request.locked, ...inserted];
  if (placements.length < request.options.minPieces || placements.length > request.options.maxPieces)
    throw new Error('The search has not met the requested cube count.');
  const range = packingSizeRange(request);
  if (inserted.some(p => p.size < range.min || p.size > range.max))
    throw new Error('PackingSolver returned a size outside the requested range.');
  if (request.options.distinctSizes && new Set(placements.map(p => p.size)).size !== placements.length)
    throw new Error('PackingSolver returned repeated sizes.');
  const coverage = validatePackingPlacements(placements, request.options.gridSize);
  return { placements, coverage, count: placements.length };
}
