/**
 * The classic order-21 perfect squared square (side 112), distributed by
 * tetunori/minimalPerfectSquaredSquares under the MIT License.
 * Coordinates are copied from mPSS.getSquares(); see vendor/cube-fsp/NOTICE.md.
 */
import type { CubeFspPlacement } from './cubeFsp';

export const PERFECT_21_SQUARE: readonly CubeFspPlacement[] = [
  { x: 0, y: 0, size: 50 },
  { x: 50, y: 0, size: 35 },
  { x: 85, y: 0, size: 27 },
  { x: 85, y: 27, size: 8 },
  { x: 93, y: 27, size: 19 },
  { x: 50, y: 35, size: 15 },
  { x: 65, y: 35, size: 17 },
  { x: 82, y: 35, size: 11 },
  { x: 82, y: 46, size: 6 },
  { x: 88, y: 46, size: 24 },
  { x: 0, y: 50, size: 29 },
  { x: 29, y: 50, size: 25 },
  { x: 54, y: 50, size: 9 },
  { x: 63, y: 50, size: 2 },
  { x: 63, y: 52, size: 7 },
  { x: 70, y: 52, size: 18 },
  { x: 54, y: 59, size: 16 },
  { x: 70, y: 70, size: 42 },
  { x: 29, y: 75, size: 4 },
  { x: 33, y: 75, size: 37 },
  { x: 0, y: 79, size: 33 },
];

export const PERFECT_21_SIDE = 112;
