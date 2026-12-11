/**
 * Exact integer-grid square tiling, adapted from:
 * MIT-CompGeom/tiling-rectangles-with-squares
 * https://github.com/MIT-CompGeom/tiling-rectangles-with-squares
 *
 * This TypeScript version adds bounded piece-count search, distinct-size
 * handling, cancellation, and progress callbacks for the browser worker.
 * The upstream MIT license is retained in vendor/cube-fsp/.
 */
import {
  createCubeFspCandidate,
  type CubeFspCandidate,
  type CubeFspPlacement,
} from './cubeFsp';

export interface ExactSquareSearchConfig {
  boardSize: number;
  allowedSizes: number[];
  minPieces: number;
  maxPieces: number;
  distinctSizes: boolean;
  maxNodes?: number;
  maxLayouts?: number;
  yieldEvery?: number;
  shouldCancel?: () => boolean;
  onProgress?: (visitedNodes: number, targetPieces: number) => void;
}

export interface ExactSquareSearchResult {
  candidates: CubeFspCandidate[];
  visitedNodes: number;
  exhausted: boolean;
  cancelled: boolean;
}

const yieldToWorker = () => new Promise<void>((resolve) => setTimeout(resolve, 0));

export async function findExactSquareTilings(
  config: ExactSquareSearchConfig,
): Promise<ExactSquareSearchResult> {
  const boardSize = Math.floor(config.boardSize);
  const maxNodes = Math.max(1, Math.floor(config.maxNodes ?? 250_000));
  const maxLayouts = Math.max(1, Math.floor(config.maxLayouts ?? 4));
  const yieldEvery = Math.max(1, Math.floor(config.yieldEvery ?? 1200));
  const sizes = Array.from(new Set(config.allowedSizes
    .map(Math.floor)
    .filter((size) => size > 0 && size < boardSize)))
    .sort((a, b) => b - a);
  const minPieces = Math.max(1, Math.floor(config.minPieces));
  const maxPieces = Math.max(minPieces, Math.floor(config.maxPieces));
  const candidates: CubeFspCandidate[] = [];
  let visitedNodes = 0;
  let cancelled = false;
  let exhausted = true;

  if (boardSize < 2 || sizes.length === 0) {
    return { candidates, visitedNodes, exhausted, cancelled };
  }

  const boardArea = boardSize * boardSize;

  targetLoop: for (let targetPieces = minPieces; targetPieces <= maxPieces; targetPieces++) {
    if (config.shouldCancel?.()) {
      cancelled = true;
      exhausted = false;
      break;
    }
    if (config.distinctSizes && targetPieces > sizes.length) continue;
    const board = new Uint8Array(boardArea);
    const placements: CubeFspPlacement[] = [];
    const usedSizes = new Set<number>();
    const smallestSizes = [...sizes].sort((a, b) => a - b);

    const visit = async (firstEmpty: number, coveredArea: number): Promise<void> => {
      if (candidates.length >= maxLayouts || visitedNodes >= maxNodes || cancelled) return;
      visitedNodes++;
      if (visitedNodes % yieldEvery === 0) {
        config.onProgress?.(visitedNodes, targetPieces);
        await yieldToWorker();
        if (config.shouldCancel?.()) {
          cancelled = true;
          exhausted = false;
          return;
        }
      }
      if (visitedNodes >= maxNodes) {
        exhausted = false;
        return;
      }

      if (coveredArea === boardArea) {
        if (placements.length === targetPieces) {
          candidates.push(createCubeFspCandidate(
            placements.map((placement) => ({ ...placement })),
            targetPieces,
            boardSize,
            false,
            'exact',
          ));
        }
        return;
      }

      const piecesLeft = targetPieces - placements.length;
      if (piecesLeft <= 0) return;
      const areaLeft = boardArea - coveredArea;
      let availableSizes = sizes;
      if (config.distinctSizes) {
        availableSizes = sizes.filter((size) => !usedSizes.has(size));
        if (availableSizes.length < piecesLeft) return;
      }
      const ascendingSizes = config.distinctSizes
        ? availableSizes.slice().sort((a, b) => a - b)
        : smallestSizes;
      const lowArea = config.distinctSizes
        ? ascendingSizes.slice(0, piecesLeft).reduce((sum, size) => sum + size * size, 0)
        : piecesLeft * ascendingSizes[0] * ascendingSizes[0];
      const descendingSizes = config.distinctSizes
        ? availableSizes.slice().sort((a, b) => b - a)
        : sizes;
      const highArea = config.distinctSizes
        ? descendingSizes.slice(0, piecesLeft).reduce((sum, size) => sum + size * size, 0)
        : piecesLeft * descendingSizes[0] * descendingSizes[0];
      if (areaLeft < lowArea || areaLeft > highArea) return;

      let emptyIndex = firstEmpty;
      while (emptyIndex < boardArea && board[emptyIndex]) emptyIndex++;
      if (emptyIndex >= boardArea) return;
      const x = emptyIndex % boardSize;
      const y = Math.floor(emptyIndex / boardSize);

      for (const size of availableSizes) {
        if (x + size > boardSize || y + size > boardSize || size * size > areaLeft) continue;
        let fits = true;
        for (let row = 0; row < size && fits; row++) {
          const offset = (y + row) * boardSize + x;
          for (let column = 0; column < size; column++) {
            if (board[offset + column]) {
              fits = false;
              break;
            }
          }
        }
        if (!fits) continue;

        for (let row = 0; row < size; row++) {
          board.fill(1, (y + row) * boardSize + x, (y + row) * boardSize + x + size);
        }
        placements.push({ x, y, size });
        if (config.distinctSizes) usedSizes.add(size);

        await visit(emptyIndex + 1, coveredArea + size * size);

        if (config.distinctSizes) usedSizes.delete(size);
        placements.pop();
        for (let row = 0; row < size; row++) {
          board.fill(0, (y + row) * boardSize + x, (y + row) * boardSize + x + size);
        }
        if (candidates.length >= maxLayouts || visitedNodes >= maxNodes || cancelled) break;
      }
    };

    await visit(0, 0);
    config.onProgress?.(visitedNodes, targetPieces);
    if (candidates.length >= maxLayouts || cancelled || visitedNodes >= maxNodes) {
      if (visitedNodes >= maxNodes && candidates.length < maxLayouts) exhausted = false;
      break targetLoop;
    }
  }

  return { candidates, visitedNodes, exhausted, cancelled };
}
