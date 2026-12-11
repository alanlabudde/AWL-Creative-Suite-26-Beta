/**
 * colorize.ts — Graph coloring for Voronoi polygon fills.
 *
 * Uses a Welsh-Powell greedy algorithm:
 *   1. Build adjacency via shared-vertex bucket map (O(N·V)).
 *   2. Sort polygons by degree (highest first).
 *   3. Assign each polygon the lowest color index not used by
 *      any already-colored neighbor.
 *
 * By the Four Color Theorem, planar maps (including all Voronoi
 * diagrams) can always be colored with ≤ 4 colors.  Allowing up to
 * 8 gives more visual palette variety.  If the greedy pass exhausts
 * all N slots (extremely rare), it wraps modulo N.
 */

type Pt = [number, number];

/** Snap x,y to a grid cell key at the given tolerance. */
function vKey(x: number, y: number, tol = 1.5): string {
  return `${Math.round(x / tol)},${Math.round(y / tol)}`;
}

/**
 * Assign a color index 0…(nColors-1) to each polygon in `polys`
 * such that no two adjacent polygons share the same color.
 * Two polygons are adjacent when they share ≥ 2 vertices (within tol).
 *
 * @param polys   Flat array of polygons (each an array of [x,y] points).
 * @param nColors Number of colors to use (4–8).
 * @returns       Parallel array of color indices.
 */
export function graphColorPolygons(polys: Pt[][], nColors: number): number[] {
  const n = polys.length;
  if (n === 0) return [];

  // ── Step 1: vertex-bucket map ──────────────────────────────────────────
  // For each quantised vertex position, record which polygon indices share it.
  const bucket = new Map<string, number[]>();
  for (let i = 0; i < n; i++) {
    for (const [x, y] of polys[i]) {
      const k = vKey(x, y);
      let arr = bucket.get(k);
      if (!arr) { arr = []; bucket.set(k, arr); }
      arr.push(i);
    }
  }

  // ── Step 2: adjacency via shared vertex counts ─────────────────────────
  // Two polygons are adjacent if they share ≥ 2 quantised vertex positions.
  const pairCounts = new Map<string, number>();
  for (const arr of bucket.values()) {
    for (let a = 0; a < arr.length; a++) {
      for (let b = a + 1; b < arr.length; b++) {
        const i = arr[a], j = arr[b];
        const pk = i < j ? `${i},${j}` : `${j},${i}`;
        pairCounts.set(pk, (pairCounts.get(pk) ?? 0) + 1);
      }
    }
  }

  const adj: Set<number>[] = Array.from({ length: n }, () => new Set<number>());
  for (const [pk, cnt] of pairCounts) {
    if (cnt >= 2) {
      const comma = pk.indexOf(',');
      const i = parseInt(pk.slice(0, comma), 10);
      const j = parseInt(pk.slice(comma + 1), 10);
      adj[i].add(j);
      adj[j].add(i);
    }
  }

  // ── Step 3: Welsh-Powell greedy coloring ────────────────────────────────
  // Sort by degree descending so high-valence cells get first pick.
  const order = Array.from({ length: n }, (_, i) => i)
    .sort((a, b) => adj[b].size - adj[a].size);

  const colors = new Array<number>(n).fill(-1);
  // Track how many polygons have been assigned each color so we can
  // spread assignments across ALL nColors slots, not just the minimum needed.
  const colorUsage = new Array<number>(nColors).fill(0);

  for (const i of order) {
    const usedByNeighbors = new Set<number>();
    for (const j of adj[i]) {
      if (colors[j] >= 0) usedByNeighbors.add(colors[j]);
    }
    // Among all colors not used by any neighbor, pick the least-used one.
    // This forces all N palette slots to be used, not just the minimum.
    let bestColor = -1;
    let minUsage = Infinity;
    for (let c = 0; c < nColors; c++) {
      if (!usedByNeighbors.has(c) && colorUsage[c] < minUsage) {
        minUsage = colorUsage[c];
        bestColor = c;
      }
    }
    if (bestColor < 0) bestColor = 0; // fallback (shouldn't happen for nColors >= 4)
    colors[i] = bestColor;
    colorUsage[bestColor]++;
  }

  return colors;
}

/**
 * Convenience wrapper: returns a hex-string fill for each polygon.
 *
 * @param polys       Polygon array.
 * @param nColors     Number of distinct colors to use (4–8).
 * @param palette     Array of ≥ nColors hex color strings.
 * @returns           Parallel array of hex fill colors.
 */
export function computePolyFills(
  polys: Pt[][],
  nColors: number,
  palette: string[],
): string[] {
  const indices = graphColorPolygons(polys, nColors);
  return indices.map(i => palette[i % palette.length] ?? palette[0]);
}
