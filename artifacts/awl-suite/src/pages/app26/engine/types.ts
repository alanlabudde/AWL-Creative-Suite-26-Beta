// Core types for the cell-packing engine.
// The engine is lattice-agnostic: the same backtracking packer
// drives both TriangularSystem and SquareSystem.

export interface Vertex { x: number; y: number; }

/** A single valid child placement: the child is the parent scaled by
 *  childScale, optionally reflected (x → −x), rotated by angleDeg, then
 *  translated so its centroid is at (dx, dy). */
export interface Placement {
  angleDeg: number;
  reflected: boolean;  // true = flip x before rotation (mirror image)
  dx: number;   // pixel x of child centroid after transform
  dy: number;   // pixel y of child centroid after transform
}

export interface PackingResult {
  found: boolean;
  placements: Placement[];
  childrenVerts: Vertex[][];
  /** Deepest partial solution reached during backtracking (empty when found or no progress). */
  bestPartial: Vertex[][];
  /** Placements corresponding to bestPartial — allows IFS depth recursion on partial results. */
  bestPartialPlacements: Placement[];
}

export interface CanvasBounds {
  cx: number;
  cy: number;
  width: number;
  height: number;
}

export type GridResolution = 'coarse' | 'medium' | 'fine';

export const GRID_RESOLUTION_FACTORS: Readonly<Record<GridResolution, number>> = {
  coarse: 2,
  medium: 1,
  fine: 0.5,
};

/** Interface every lattice system must implement so the packer can use it. */
export interface LatticeSystem {
  id: string;
  /** Rotation angles (degrees) valid for child shapes on this lattice. */
  validRotations: number[];

  /** Generate fine-scale lattice nodes for candidate placement enumeration.
   *  Fine scale = parentScale × childScale (e.g. 32 px for rep-4 on SCALE=64). */
  generateFineNodes(
    bounds: CanvasBounds,
    parentScale: number,
    childScale: number,
    gridResolutionFactor?: number,
  ): Vertex[];

  /** Find all distinct valid single-child placements of the half-scale parent
   *  inside the parent itself.  A placement is valid when:
   *   1. Every child vertex is within 2 px of a fine node.
   *   2. Every child vertex is inside or on the boundary of parent. */
  findValidPlacements(
    parent: Vertex[],
    childScale: number,
    fineNodes: Vertex[],
    allowMirroring?: boolean,
  ): Placement[];

  /** Build the child polygon from parent + placement. */
  applyPlacement(parent: Vertex[], childScale: number, placement: Placement): Vertex[];
}
