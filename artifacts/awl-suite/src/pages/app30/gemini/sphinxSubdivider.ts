import type { Vertex } from './types';

export interface SubdividedSphinx {
  outerBoundary: Vertex[];   // M=2 scaled Sphinx boundary
  subTiles: Vertex[][];      // 4 inner sub-tile shapes
}

/**
 * Applies a 180-degree rotation plus reflection to a triangular axial vertex.
 * Step 1: Reflect (q,r,s) -> (r,q,s)
 * Step 2: 180° rotate (q,r,s) -> (-q,-r,-s)
 */
function transformSubTile3(v: Vertex): Vertex {
  const q = v.coords[0] || 0;
  const r = v.coords[1] || 0;
  const s = v.coords[2] || 0;
  // Step 1: reflect
  const rq = r, rr = q, rs = s;
  // Step 2: 180° rotate
  return { coords: [-rq, -rr, -rs] };
}

function translateVerts(verts: Vertex[], offset: number[]): Vertex[] {
  return verts.map(v => ({
    coords: v.coords.map((c, i) => c + (offset[i] || 0)),
  }));
}

/**
 * Hardcoded Sphinx M=2 inflation/subdivision.
 *
 * Given the base Sphinx prototile, returns:
 *   - outerBoundary: the M=2 scaled Sphinx (all coords × 2)
 *   - subTiles[0]: base right — original shape, offset [0,0,0]
 *   - subTiles[1]: top peak  — original shape, offset [1,1,-2]
 *   - subTiles[2]: base left — original shape, offset [2,-2,0]
 *   - subTiles[3]: interlocking core — reflected + 180° rotated + offset [3,-1,-2]
 */
export function subdivideSphinx(baseShape: Vertex[]): SubdividedSphinx {
  const outerBoundary: Vertex[] = baseShape.map(v => ({
    coords: v.coords.map(c => c * 2),
  }));

  // Exact offsets from Gemini Sphinx Inflation/Subdivision Protocol.
  // Sub-Tile 0 (Base Right - 0° Orientation): offset [0,0,0]
  const sub0 = translateVerts(baseShape, [0, 0, 0]);
  // Sub-Tile 1 (Top Peak - 0° Orientation): offset [1,1,-2]
  const sub1 = translateVerts(baseShape, [1, 1, -2]);
  // Sub-Tile 2 (Base Left - 0° Orientation): offset [2,-2,0]
  const sub2 = translateVerts(baseShape, [2, -2, 0]);
  // Sub-Tile 3 (Interlocking Core): reflect (q,r,s)->(r,q,s), 180° rotate (-q,-r,-s), translate [3,-1,-2]
  const transformedForSub3 = baseShape.map(transformSubTile3);
  const sub3 = translateVerts(transformedForSub3, [3, -1, -2]);

  return {
    outerBoundary,
    subTiles: [sub0, sub1, sub2, sub3],
  };
}

/**
 * Recursively subdivides to any depth.
 * Depth 0 = single Sphinx, Depth 1 = 4 sub-tiles, Depth 2 = 16, etc.
 */
export function subdivideRecursive(baseShape: Vertex[], depth: number): Vertex[][] {
  if (depth === 0) return [baseShape];

  const { subTiles } = subdivideSphinx(baseShape);
  const result: Vertex[][] = [];

  for (const tile of subTiles) {
    const children = subdivideRecursive(tile, depth - 1);
    result.push(...children);
  }

  return result;
}
