/**
 * Tiles Array Utility
 * Manage the 9-tile (3x3 grid) image data for Truchet pattern generation
 */

export type TileImageData = ImageData | null;

export interface TilesArray {
  tiles: TileImageData[];
  activeTiles: Set<number>;
  selectedTile: number;
}

/**
 * Create empty tiles array
 * Indices 0-8 map to 3x3 grid:
 * [0] [1] [2]
 * [3] [4] [5]
 * [6] [7] [8]
 */
export function createEmptyTilesArray(): TilesArray {
  return {
    tiles: Array(9).fill(null),
    activeTiles: new Set(),
    selectedTile: 0,
  };
}

/**
 * Get tile by index (0-8)
 */
export function getTile(tiles: TileImageData[], index: number): TileImageData {
  if (index < 0 || index > 8) throw new Error("Tile index must be 0-8");
  return tiles[index];
}

/**
 * Save tile at index
 */
export function saveTile(tiles: TileImageData[], index: number, imageData: ImageData): TileImageData[] {
  if (index < 0 || index > 8) throw new Error("Tile index must be 0-8");
  const newTiles = [...tiles];
  newTiles[index] = imageData;
  return newTiles;
}

/**
 * Clear tile at index
 */
export function clearTile(tiles: TileImageData[], index: number): TileImageData[] {
  if (index < 0 || index > 8) throw new Error("Tile index must be 0-8");
  const newTiles = [...tiles];
  newTiles[index] = null;
  return newTiles;
}

/**
 * Toggle tile active status
 */
export function toggleActiveTile(activeTiles: Set<number>, index: number): Set<number> {
  if (index < 0 || index > 8) throw new Error("Tile index must be 0-8");
  const newActive = new Set(activeTiles);
  if (newActive.has(index)) {
    newActive.delete(index);
  } else {
    newActive.add(index);
  }
  return newActive;
}

/**
 * Get all active tiles as array
 */
export function getActiveTilesArray(
  tiles: TileImageData[],
  activeTiles: Set<number>
): ImageData[] {
  return Array.from(activeTiles)
    .map((index) => tiles[index])
    .filter((tile): tile is ImageData => tile !== null);
}

/**
 * Grid position to tile index
 */
export function gridToTileIndex(x: number, y: number): number {
  if (x < 0 || x > 2 || y < 0 || y > 2) {
    throw new Error("Grid position must be 0-2 for x and y");
  }
  return y * 3 + x;
}

/**
 * Tile index to grid position
 */
export function tileIndexToGrid(index: number): { x: number; y: number } {
  if (index < 0 || index > 8) throw new Error("Tile index must be 0-8");
  return {
    x: index % 3,
    y: Math.floor(index / 3),
  };
}
