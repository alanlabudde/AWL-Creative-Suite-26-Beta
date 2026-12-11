import { normalizeSphinxPoint } from './center-hilbert-geometry';
import { createSphinxPatch } from './sphinx-geometry';
import { sphinxCenterSegments, sphinxTileEdgeNeighbors } from './sphinx-center-path';

type Point = { x: number; y: number };
export type SphinxFillPalette = 'op-art' | 'four-color' | 'natural';
export type SphinxFillLayer = {
  enabled: boolean;
  palette: SphinxFillPalette;
  opacity: number;
};
export type SphinxPathFillSettings = {
  regions: SphinxFillLayer;
  tiles: SphinxFillLayer;
  seed: number;
};
export type PathFillPolygon = { id: string; vertices: readonly Point[]; color: string; opacity: number };
type FillCell = { id: string; vertices: readonly Point[] };
type FillGeometry = { cells: FillCell[]; neighbors: number[][]; colors: number[] };

export const DEFAULT_SPHINX_PATH_FILLS: SphinxPathFillSettings = {
  regions: { enabled: true, palette: 'natural', opacity: 1 },
  tiles: { enabled: false, palette: 'four-color', opacity: 1 },
  seed: 1,
};
export const SPHINX_FILL_PALETTES: Record<SphinxFillPalette, { label: string; colors: readonly string[] }> = {
  'op-art': { label: 'Op Art · black & white', colors: ['#111111', '#ffffff'] },
  'four-color': { label: 'Four-color map · painterly', colors: ['#bd3d35', '#355a92', '#edc442', '#57916a'] },
  natural: { label: 'Natural · green & saffron', colors: ['#3c583b', '#728a55', '#b9c39a', '#e1ab36', '#bd793a', '#eee3bc'] },
};

const regionCache = new Map<number, FillGeometry>();
const tileCache = new Map<number, FillGeometry>();
const pointKey = (p: Point) => `${Math.round(p.x * 1e9)},${Math.round(p.y * 1e9)}`;
const edgeKey = (a: number, b: number) => a < b ? `${a}:${b}` : `${b}:${a}`;

/** Deterministic DSATUR with iterative backtracking; never silently reuse a forbidden color. */
export function fourColorSphinxMap(neighbors: readonly (readonly number[])[]): number[] {
  const colors = new Int8Array(neighbors.length).fill(-1);
  const usage = [0, 0, 0, 0];
  type Choice = { vertex: number; options: number[]; next: number };
  const choices: Choice[] = [];
  let depth = 0;
  while (depth < colors.length) {
    if (!choices[depth]) {
      let selected = -1;
      let bestSaturation = -1;
      let bestDegree = -1;
      let selectedMask = 0;
      neighbors.forEach((adjacent, vertex) => {
        if (colors[vertex] >= 0) return;
        let mask = 0;
        adjacent.forEach(other => { if (colors[other] >= 0) mask |= 1 << colors[other]; });
        const saturation = (mask & 1) + ((mask >> 1) & 1) + ((mask >> 2) & 1) + ((mask >> 3) & 1);
        if (saturation > bestSaturation || (saturation === bestSaturation && adjacent.length > bestDegree)) {
          selected = vertex;
          selectedMask = mask;
          bestSaturation = saturation;
          bestDegree = adjacent.length;
        }
      });
      choices[depth] = {
        vertex: selected,
        options: [0, 1, 2, 3].filter(color => !(selectedMask & (1 << color)))
          .sort((a, b) => usage[a] - usage[b] || a - b),
        next: 0,
      };
    }
    const choice = choices[depth];
    if (choice.next === choice.options.length) {
      choices.pop();
      depth -= 1;
      if (depth < 0) throw new Error('The Sphinx fill map could not be colored with four colors.');
      const previous = choices[depth].vertex;
      usage[colors[previous]] -= 1;
      colors[previous] = -1;
    } else {
      const color = choice.options[choice.next++];
      colors[choice.vertex] = color;
      usage[color] += 1;
      depth += 1;
    }
  }
  return Array.from(colors);
}

/**
 * Walk the exact embedded path graph's half-edges. Segments lie inside distinct
 * Sphinx cells, so intersections can occur only at gates or tile boundaries.
 * Positive-area faces are genuinely enclosed regions; the exterior and open
 * branches are excluded. No end-to-start edge or parent boundary is added.
 */
export function sphinxCurveRegions(level: number): FillGeometry {
  const cached = regionCache.get(level);
  if (cached) return cached;
  const points: Point[] = [];
  const nodes = new Map<string, number>();
  const edges = new Map<string, [number, number]>();
  const nodeFor = (point: Point) => {
    const key = pointKey(point);
    const found = nodes.get(key);
    if (found !== undefined) return found;
    const index = points.length;
    points.push(point);
    nodes.set(key, index);
    return index;
  };
  sphinxCenterSegments(level).forEach(segment => {
    const path = segment.vertices.map(normalizeSphinxPoint);
    path.slice(1).forEach((point, index) => {
      const a = nodeFor(path[index]);
      const b = nodeFor(point);
      if (a !== b) edges.set(edgeKey(a, b), [a, b]);
    });
  });
  // A center-to-gate arm can pass through a concave tile corner. Split at
  // those contacts and at all gates lying on an arm, without drawing any
  // extra tile boundary or artificially closing the curve.
  createSphinxPatch(level).forEach(tile => tile.vertices.forEach(point => nodeFor(normalizeSphinxPoint(point))));
  const cellSize = 1 / (2 ** Math.min(6, Math.max(0, level)));
  const buckets = new Map<string, number[]>();
  points.forEach((point, index) => {
    const key = `${Math.floor(point.x / cellSize)},${Math.floor(point.y / cellSize)}`;
    const bucket = buckets.get(key) ?? [];
    bucket.push(index);
    buckets.set(key, bucket);
  });
  const unsplit = Array.from(edges.values());
  edges.clear();
  unsplit.forEach(([a, b]) => {
    const first = points[a];
    const last = points[b];
    const dx = last.x - first.x;
    const dy = last.y - first.y;
    const length2 = dx * dx + dy * dy;
    const cuts = new Map<number, number>([[a, 0], [b, 1]]);
    for (let x = Math.floor((Math.min(first.x, last.x) - 1e-9) / cellSize);
      x <= Math.floor((Math.max(first.x, last.x) + 1e-9) / cellSize); x += 1) {
      for (let y = Math.floor((Math.min(first.y, last.y) - 1e-9) / cellSize);
        y <= Math.floor((Math.max(first.y, last.y) + 1e-9) / cellSize); y += 1) {
        (buckets.get(`${x},${y}`) ?? []).forEach(index => {
          if (cuts.has(index)) return;
          const p = points[index];
          const t = ((p.x - first.x) * dx + (p.y - first.y) * dy) / length2;
          const distance = Math.abs((p.x - first.x) * dy - (p.y - first.y) * dx) / Math.sqrt(length2);
          if (t > 1e-9 && t < 1 - 1e-9 && distance < 1e-9) cuts.set(index, t);
        });
      }
    }
    const ordered = Array.from(cuts).sort((u, v) => u[1] - v[1]);
    ordered.slice(1).forEach(([vertex], index) => {
      const previous = ordered[index][0];
      edges.set(edgeKey(previous, vertex), [previous, vertex]);
    });
  });
  const outgoing: number[][] = points.map(() => []);
  edges.forEach(([a, b]) => { outgoing[a].push(b); outgoing[b].push(a); });
  outgoing.forEach((adjacent, vertex) => adjacent.sort((a, b) =>
    Math.atan2(points[a].y - points[vertex].y, points[a].x - points[vertex].x)
      - Math.atan2(points[b].y - points[vertex].y, points[b].x - points[vertex].x)));
  const visited = new Set<string>();
  const faceOwners = new Map<string, number[]>();
  const cells: FillCell[] = [];
  edges.forEach(([a, b]) => {
    for (const [start, next] of [[a, b], [b, a]]) {
      if (visited.has(`${start}:${next}`)) continue;
      const boundary: number[] = [];
      let from = start;
      let to = next;
      do {
        visited.add(`${from}:${to}`);
        boundary.push(from);
        const around = outgoing[to];
        const reverse = around.indexOf(from);
        const following = around[(reverse + around.length - 1) % around.length];
        from = to;
        to = following;
      } while (from !== start || to !== next);
      const area = boundary.reduce((sum, vertex, index) => {
        const p = points[vertex];
        const q = points[boundary[(index + 1) % boundary.length]];
        return sum + p.x * q.y - q.x * p.y;
      }, 0) / 2;
      if (area <= 1e-12) continue;
      const face = cells.length;
      cells.push({ id: `sphinx-region-${level}-${face}`, vertices: boundary.map(vertex => points[vertex]) });
      boundary.forEach((vertex, index) => {
        const key = edgeKey(vertex, boundary[(index + 1) % boundary.length]);
        const owners = faceOwners.get(key) ?? [];
        if (!owners.includes(face)) owners.push(face);
        faceOwners.set(key, owners);
      });
    }
  });
  const adjacent = cells.map(() => new Set<number>());
  faceOwners.forEach(owners => {
    if (owners.length === 2) {
      adjacent[owners[0]].add(owners[1]);
      adjacent[owners[1]].add(owners[0]);
    }
  });
  const neighbors = adjacent.map(set => Array.from(set));
  const result = { cells, neighbors, colors: fourColorSphinxMap(neighbors) };
  regionCache.set(level, result);
  return result;
}

export function sphinxTileFillGeometry(level: number): FillGeometry {
  const cached = tileCache.get(level);
  if (cached) return cached;
  const cells = createSphinxPatch(level).map(tile => ({
    id: tile.id,
    vertices: tile.vertices.map(normalizeSphinxPoint),
  }));
  const neighbors = sphinxTileEdgeNeighbors(level);
  const result = { cells, neighbors, colors: fourColorSphinxMap(neighbors) };
  tileCache.set(level, result);
  return result;
}

function stableHash(text: string, seed: number) {
  let value = (seed ^ 2166136261) >>> 0;
  for (let index = 0; index < text.length; index += 1) {
    value = Math.imul(value ^ text.charCodeAt(index), 16777619) >>> 0;
  }
  return value >>> 0;
}

export function sphinxPathFills(level: number, settings: SphinxPathFillSettings): PathFillPolygon[] {
  const output: PathFillPolygon[] = [];
  const addLayer = (layer: SphinxFillLayer, geometry: FillGeometry) => {
    const colors = SPHINX_FILL_PALETTES[layer.palette].colors;
    geometry.cells.forEach((cell, index) => {
      const slot = layer.palette === 'four-color'
        ? (geometry.colors[index] + settings.seed) % 4
        : layer.palette === 'op-art'
          ? (geometry.colors[index] + settings.seed) % 2
          : stableHash(cell.id, settings.seed) % colors.length;
      output.push({ ...cell, color: colors[slot], opacity: layer.opacity });
    });
  };
  // Real tiles go underneath the independently colored enclosed regions.
  if (settings.tiles.enabled) addLayer(settings.tiles, sphinxTileFillGeometry(level));
  if (settings.regions.enabled) addLayer(settings.regions, sphinxCurveRegions(level));
  return output;
}
