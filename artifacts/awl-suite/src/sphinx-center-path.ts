import { createSphinxPatch, SPHINX_GENERATION_MAX, type SphinxTile } from './sphinx-geometry';

type Bridge = { from: number; to: number };
type Piece = { child: number; start: number; end: number };
type Plan = { pieces: Piece[] };
type Interval = { low: number; high: number; tile: number };
type SphinxGraph = {
  tiles: SphinxTile[];
  neighbors: Set<number>[];
  bridges: Bridge[][][];
  contacts: Map<number, { x: number; y: number; length: number }>;
};

const EPSILON = 1e-8;
const graphs = new Map<number, SphinxGraph>();
const plans = new Map<number, Map<number, Plan | null>>();
const traversals = new Map<number, readonly SphinxTile[]>();

/**
 * Match collinear overlapping edges, including T-junctions where one long
 * Sphinx edge borders two shorter edges. Equal-endpoint edge hashing misses
 * these neighbors. Corner contacts are also valid gates for this custom
 * recursive traversal. All edges lie along the three triangular-lattice axes.
 */
function sphinxGraph(level: number): SphinxGraph {
  const cached = graphs.get(level);
  if (cached) return cached;
  const tiles = createSphinxPatch(level);
  const neighbors = tiles.map(() => new Set<number>());
  const lines = new Map<string, { dx: number; dy: number; offset: number; intervals: Interval[] }>();
  tiles.forEach((tile, tileIndex) => {
    tile.vertices.forEach((point, index) => {
      const next = tile.vertices[(index + 1) % tile.vertices.length];
      const angle = (Math.atan2(next.y - point.y, next.x - point.x) + 2 * Math.PI) % Math.PI;
      const axis = Math.round(angle / (Math.PI / 3)) % 3;
      const dx = Math.cos(axis * Math.PI / 3);
      const dy = Math.sin(axis * Math.PI / 3);
      const offset = -dy * point.x + dx * point.y;
      const a = dx * point.x + dy * point.y;
      const b = dx * next.x + dy * next.y;
      const key = `${axis}:${Math.round(offset / EPSILON)}`;
      const line = lines.get(key) ?? { dx, dy, offset, intervals: [] };
      line.intervals.push({ low: Math.min(a, b), high: Math.max(a, b), tile: tileIndex });
      lines.set(key, line);
    });
  });
  const contacts = new Map<number, { x: number; y: number; length: number }>();
  for (const { dx, dy, offset, intervals } of Array.from(lines.values())) {
    intervals.sort((a, b) => a.low - b.low);
    for (let a = 0; a < intervals.length; a += 1) {
      for (let b = a + 1; b < intervals.length && intervals[b].low <= intervals[a].high + EPSILON; b += 1) {
        const first = intervals[a];
        const second = intervals[b];
        if (first.tile === second.tile) continue;
        const low = Math.max(first.low, second.low);
        const high = Math.min(first.high, second.high);
        if (high < low - EPSILON) continue;
        neighbors[first.tile].add(second.tile);
        neighbors[second.tile].add(first.tile);
        const contactKey = Math.min(first.tile, second.tile) * tiles.length + Math.max(first.tile, second.tile);
        if (!contacts.has(contactKey) || contacts.get(contactKey)!.length < high - low) {
          const along = (low + high) / 2;
          contacts.set(contactKey, {
            x: dx * along - dy * offset,
            y: dy * along + dx * offset,
            length: Math.max(0, high - low),
          });
        }
      }
    }
  }
  const childSize = level ? 4 ** (level - 1) : 1;
  const bridges: Bridge[][][] = Array.from({ length: 4 }, () =>
    Array.from({ length: 4 }, () => []));
  neighbors.forEach((adjacent, index) => {
    const child = Math.floor(index / childSize);
    adjacent.forEach(other => {
      const otherChild = Math.floor(other / childSize);
      if (child !== otherChild) {
        bridges[child][otherChild].push({ from: index % childSize, to: other % childSize });
      }
    });
  });
  bridges.forEach((destinations, fromChild) => destinations.forEach((choices, toChild) => {
    const contactLength = (bridge: Bridge) => {
      const a = fromChild * childSize + bridge.from;
      const b = toChild * childSize + bridge.to;
      return contacts.get(Math.min(a, b) * tiles.length + Math.max(a, b))!.length;
    };
    // Prefer an edge gate over a corner gate whenever the recursive states permit it.
    choices.sort((a, b) => contactLength(b) - contactLength(a) || a.from - b.from || a.to - b.to);
  }));
  const graph = { tiles, neighbors, bridges, contacts };
  graphs.set(level, graph);
  return graph;
}

/**
 * A recursive Hamilton path: visit the four child regions exactly once and
 * completely finish each child before entering the next. Entry/exit states
 * are solved in the canonical Sphinx, so the exact reflected/rotated child
 * transforms automatically carry the same rule into every descendant.
 */
function findPlan(level: number, start: number, end: number): Plan | null {
  if (level === 0) return { pieces: [] };
  const size = 4 ** level;
  const key = start * size + end;
  const cache = plans.get(level) ?? new Map<number, Plan | null>();
  plans.set(level, cache);
  if (cache.has(key)) return cache.get(key)!;
  const reverse = cache.get(end * size + start);
  if (reverse) {
    const plan = {
      pieces: reverse.pieces.slice().reverse().map(piece => ({
        child: piece.child, start: piece.end, end: piece.start,
      })),
    };
    cache.set(key, plan);
    return plan;
  }
  const childSize = size / 4;
  const first = Math.floor(start / childSize);
  const last = Math.floor(end / childSize);
  if (first === last) {
    cache.set(key, null);
    return null;
  }
  const middle = [0, 1, 2, 3].filter(child => child !== first && child !== last);
  const { bridges } = sphinxGraph(level);
  for (const order of [
    [first, middle[0], middle[1], last],
    [first, middle[1], middle[0], last],
  ]) {
    if (order.slice(1).some((child, index) => bridges[order[index]][child].length === 0)) continue;
    const failed = order.map(() => new Set<number>());
    const pieces: Piece[] = [];
    const connect = (position: number, entry: number): boolean => {
      if (failed[position].has(entry)) return false;
      const child = order[position];
      if (position === 3) {
        const exit = end % childSize;
        if (!findPlan(level - 1, entry, exit)) {
          failed[position].add(entry);
          return false;
        }
        pieces.push({ child, start: entry, end: exit });
        return true;
      }
      for (const bridge of bridges[child][order[position + 1]]) {
        if (!findPlan(level - 1, entry, bridge.from)) continue;
        pieces.push({ child, start: entry, end: bridge.from });
        if (connect(position + 1, bridge.to)) return true;
        pieces.pop();
      }
      failed[position].add(entry);
      return false;
    };
    if (connect(0, start % childSize)) {
      const plan = { pieces };
      cache.set(key, plan);
      return plan;
    }
  }
  cache.set(key, null);
  return null;
}

function flattenPlan(level: number, start: number, end: number, offset: number, output: number[]) {
  if (level === 0) {
    output.push(offset);
    return;
  }
  const plan = findPlan(level, start, end);
  if (!plan) throw new Error('Sphinx center path has no recursive entry/exit plan.');
  const childSize = 4 ** (level - 1);
  plan.pieces.forEach(piece => {
    flattenPlan(level - 1, piece.start, piece.end, offset + piece.child * childSize, output);
  });
}

export function sphinxCenterTraversal(level: number): readonly SphinxTile[] {
  const depth = Math.max(0, Math.min(SPHINX_GENERATION_MAX, Math.floor(level)));
  const cached = traversals.get(depth);
  if (cached) return cached;
  // Entry/exit plans reuse reversed solutions. Populate them in one canonical
  // depth order, not the order in which the user happens to visit levels.
  // Otherwise identical levels could produce different enclosed fill regions.
  if (depth > 0) sphinxCenterTraversal(depth - 1);
  const { tiles, neighbors } = sphinxGraph(depth);
  if (depth === 0) {
    traversals.set(depth, tiles);
    return tiles;
  }
  const candidates = tiles.map((_, index) => index).sort((a, b) =>
    neighbors[a].size - neighbors[b].size || tiles[b].center.x - tiles[a].center.x || a - b);
  const tips = candidates.filter(index => neighbors[index].size === 1);
  const starts = tips.length ? [tips[0]] : candidates;
  for (const start of starts) {
    const ends = tips.length === 2 ? [tips[1]] : candidates;
    for (const end of ends) {
      if (start === end || !findPlan(depth, start, end)) continue;
      const order: number[] = [];
      flattenPlan(depth, start, end, 0, order);
      const ordered = order.map(index => tiles[index]);
      traversals.set(depth, ordered);
      return ordered;
    }
  }
  throw new Error(`No adjacent recursive Sphinx center path exists at level ${depth}.`);
}

export function sphinxPathHasAdjacentSteps(level: number, tiles: readonly SphinxTile[]): boolean {
  const graph = sphinxGraph(Math.max(0, Math.min(SPHINX_GENERATION_MAX, Math.floor(level))));
  const indices = new Map(graph.tiles.map((tile, index) => [tile.id, index]));
  return tiles.slice(1).every((tile, index) => {
    const previous = indices.get(tiles[index].id);
    const current = indices.get(tile.id);
    return previous !== undefined && current !== undefined && graph.neighbors[previous].has(current);
  });
}

/** Route through the actual shared edge/corner, never across an empty gap. */
export function sphinxCenterSegments(level: number) {
  const depth = Math.max(0, Math.min(SPHINX_GENERATION_MAX, Math.floor(level)));
  const ordered = sphinxCenterTraversal(depth);
  const { tiles, contacts } = sphinxGraph(depth);
  const indices = new Map(tiles.map((tile, index) => [tile.id, index]));
  return ordered.slice(1).map((tile, index) => {
    const previous = ordered[index];
    const a = indices.get(previous.id)!;
    const b = indices.get(tile.id)!;
    const contact = contacts.get(Math.min(a, b) * tiles.length + Math.max(a, b));
    if (!contact) throw new Error('Sphinx path contains a disconnected step.');
    return {
      vertices: [previous.center, { x: contact.x, y: contact.y }, tile.center],
      markerVertices: [previous.center, tile.center],
    };
  });
}

/** Shared edges (including partial edges), not corner-only contacts, define map neighbors. */
export function sphinxTileEdgeNeighbors(level: number): number[][] {
  const depth = Math.max(0, Math.min(SPHINX_GENERATION_MAX, Math.floor(level)));
  const { tiles, neighbors, contacts } = sphinxGraph(depth);
  return neighbors.map((adjacent, a) => Array.from(adjacent).filter(b =>
    contacts.get(Math.min(a, b) * tiles.length + Math.max(a, b))!.length > EPSILON));
}
