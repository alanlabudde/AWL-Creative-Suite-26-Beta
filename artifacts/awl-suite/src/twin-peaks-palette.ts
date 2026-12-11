import type { PolygonTile } from '@/tiling-family';

export type TwinPeaksPaletteName = 'fiveColor' | 'ancestry' | 'peakValley';

export const TWIN_PEAKS_PALETTE_OPTIONS: readonly {
  value: TwinPeaksPaletteName;
  label: string;
}[] = [
  { value: 'fiveColor', label: 'Five colors · no edge neighbors match' },
  { value: 'ancestry', label: 'Ancestry · parent color flows downward' },
  { value: 'peakValley', label: 'Peak & Valley · child role + depth' },
];

export const TWIN_PEAKS_PALETTE_DEFAULTS: Readonly<Record<TwinPeaksPaletteName, readonly string[]>> = {
  fiveColor: ['#174A7E', '#E76F51', '#2A9D8F', '#E9C46A', '#8A5FBF'],
  ancestry: ['#26364A', '#E76F51', '#2A9D8F', '#457B9D', '#E9C46A', '#9B6BB3'],
  peakValley: ['#EA6C4D', '#38A3A5', '#4361EE', '#6A994E', '#E9C46A'],
};

const LINE_KEY_PRECISION = 1e7;
const EDGE_OVERLAP_EPSILON = 1e-8;

type EdgeSegment = {
  tileId: string;
  start: number;
  end: number;
};

function edgeLineKey(a: { x: number; y: number }, b: { x: number; y: number }) {
  const dx = b.x - a.x;
  const dy = b.y - a.y;
  const length = Math.hypot(dx, dy);
  if (length < EDGE_OVERLAP_EPSILON) return null;

  let ux = dx / length;
  let uy = dy / length;
  if (ux < -EDGE_OVERLAP_EPSILON || (Math.abs(ux) < EDGE_OVERLAP_EPSILON && uy < 0)) {
    ux = -ux;
    uy = -uy;
  }
  const nx = -uy;
  const ny = ux;
  const offset = nx * a.x + ny * a.y;
  const start = a.x * ux + a.y * uy;
  const end = b.x * ux + b.y * uy;
  const key = [
    Math.round(nx * LINE_KEY_PRECISION),
    Math.round(ny * LINE_KEY_PRECISION),
    Math.round(offset * LINE_KEY_PRECISION),
  ].join(':');

  return { key, start: Math.min(start, end), end: Math.max(start, end) };
}

/**
 * Builds edge-neighbor relationships, including partial shared edges where
 * one tile edge meets multiple smaller edges (T-junctions).
 */
export function buildTwinPeaksNeighborGraph(tiles: readonly PolygonTile[]) {
  const adjacency = new Map<string, Set<string>>();
  const lineGroups = new Map<string, EdgeSegment[]>();
  tiles.forEach(tile => {
    adjacency.set(tile.id, new Set());
    tile.vertices.forEach((point, index) => {
      const next = tile.vertices[(index + 1) % tile.vertices.length];
      const segment = edgeLineKey(point, next);
      if (!segment) return;
      const segments = lineGroups.get(segment.key) ?? [];
      segments.push({ tileId: tile.id, start: segment.start, end: segment.end });
      lineGroups.set(segment.key, segments);
    });
  });

  lineGroups.forEach(segments => {
    segments.sort((left, right) => left.start - right.start || left.end - right.end);
    for (let first = 0; first < segments.length; first += 1) {
      const a = segments[first];
      for (
        let second = first + 1;
        second < segments.length && segments[second].start < a.end - EDGE_OVERLAP_EPSILON;
        second += 1
      ) {
        const b = segments[second];
        if (
          a.tileId === b.tileId
          || Math.min(a.end, b.end) - Math.max(a.start, b.start) <= EDGE_OVERLAP_EPSILON
        ) continue;
        adjacency.get(a.tileId)?.add(b.tileId);
        adjacency.get(b.tileId)?.add(a.tileId);
      }
    }
  });

  return adjacency;
}

function bitCount(value: number) {
  let count = 0;
  let remaining = value;
  while (remaining !== 0) {
    remaining &= remaining - 1;
    count += 1;
  }
  return count;
}

function stableHash(value: string) {
  let hash = 2166136261;
  for (let index = 0; index < value.length; index += 1) {
    hash ^= value.charCodeAt(index);
    hash = Math.imul(hash, 16777619);
  }
  return hash >>> 0;
}

type QueueEntry = { id: string; mask: number; degree: number; version: number };

function buildFiveColorAssignment(tiles: readonly PolygonTile[], colorCount: number) {
  const adjacency = buildTwinPeaksNeighborGraph(tiles);
  const colors = new Map<string, number>();
  const masks = new Map<string, number>();
  const versions = new Map<string, number>();
  const usage = Array.from({ length: colorCount }, () => 0);
  const queue: QueueEntry[] = [];
  const compare = (left: QueueEntry, right: QueueEntry) => (
    bitCount(left.mask) - bitCount(right.mask)
    || left.degree - right.degree
    || right.id.localeCompare(left.id)
  );

  const push = (entry: QueueEntry) => {
    queue.push(entry);
    let index = queue.length - 1;
    while (index > 0) {
      const parent = Math.floor((index - 1) / 2);
      if (compare(queue[parent], queue[index]) >= 0) break;
      [queue[parent], queue[index]] = [queue[index], queue[parent]];
      index = parent;
    }
  };

  const pop = () => {
    const first = queue[0];
    const last = queue.pop();
    if (queue.length > 0 && last) {
      queue[0] = last;
      let index = 0;
      while (true) {
        const left = index * 2 + 1;
        const right = left + 1;
        let largest = index;
        if (left < queue.length && compare(queue[left], queue[largest]) > 0) largest = left;
        if (right < queue.length && compare(queue[right], queue[largest]) > 0) largest = right;
        if (largest === index) break;
        [queue[index], queue[largest]] = [queue[largest], queue[index]];
        index = largest;
      }
    }
    return first;
  };

  tiles.forEach(tile => {
    masks.set(tile.id, 0);
    versions.set(tile.id, 0);
    push({ id: tile.id, mask: 0, degree: adjacency.get(tile.id)?.size ?? 0, version: 0 });
  });

  while (queue.length > 0) {
    const entry = pop();
    if (
      !entry
      || versions.get(entry.id) !== entry.version
      || masks.get(entry.id) !== entry.mask
    ) continue;

    const available: number[] = [];
    for (let color = 0; color < colorCount; color += 1) {
      if ((entry.mask & (1 << color)) === 0) available.push(color);
    }
    if (available.length === 0) {
      throw new Error(`Five-color Twin Peaks map could not color tile ${entry.id}.`);
    }
    const color = available.sort((left, right) => (
      usage[left] - usage[right]
      || ((stableHash(entry.id) + left) % colorCount) - ((stableHash(entry.id) + right) % colorCount)
    ))[0];
    colors.set(entry.id, color);
    usage[color] += 1;

    adjacency.get(entry.id)?.forEach(neighbor => {
      if (colors.has(neighbor)) return;
      const nextMask = (masks.get(neighbor) ?? 0) | (1 << color);
      masks.set(neighbor, nextMask);
      const version = (versions.get(neighbor) ?? 0) + 1;
      versions.set(neighbor, version);
      push({
        id: neighbor,
        mask: nextMask,
        degree: adjacency.get(neighbor)?.size ?? 0,
        version,
      });
    });
  }

  // The five root children are all non-adjacent to at least one available
  // color; use every swatch once the patch contains enough tiles.
  if (tiles.length >= colorCount) {
    for (let missing = 0; missing < colorCount; missing += 1) {
      if (usage[missing] > 0) continue;
      const source = Array.from(colors.entries())
        .filter(([, color]) => usage[color] > 1)
        .map(([id]) => id)
        .sort((left, right) => left.localeCompare(right))[0];
      if (!source) break;
      const oldColor = colors.get(source)!;
      colors.set(source, missing);
      usage[oldColor] -= 1;
      usage[missing] += 1;
    }
  }

  return { colors, adjacency };
}

export function buildTwinPeaksFiveColorIndices(tiles: readonly PolygonTile[]) {
  return buildFiveColorAssignment(tiles, 5).colors;
}

function mixHex(first: string, second: string, amount: number) {
  const parse = (color: string) => {
    const value = Number.parseInt(color.slice(1), 16);
    return [(value >> 16) & 255, (value >> 8) & 255, value & 255];
  };
  const a = parse(first);
  const b = parse(second);
  return `#${a.map((channel, index) => Math.round(channel + (b[index] - channel) * amount)
    .toString(16)
    .padStart(2, '0')).join('')}`;
}

function ancestryColor(tile: PolygonTile, colors: readonly string[]) {
  const rootColor = colors[0] ?? '#26364A';
  const path = tile.id
    .split('.')
    .map(part => Number.parseInt(part, 10) - 1)
    .filter(role => Number.isFinite(role));
  let color = rootColor;
  path.forEach(role => {
    const roleColor = colors[((role + 1) % Math.max(1, colors.length))] ?? rootColor;
    color = mixHex(color, roleColor, 0.42);
  });
  return color;
}

function peakValleyColor(tile: PolygonTile, colors: readonly string[]) {
  const parsedRole = Number.parseInt(tile.kind.split('-').at(-1) ?? '1', 10);
  const childRole = Number.isFinite(parsedRole) ? parsedRole - 1 : 0;
  const base = colors[((childRole + colors.length) % Math.max(1, colors.length))] ?? '#94a3b8';
  const generation = tile.generation ?? 0;
  if (generation === 0) return base;
  const depthCycle = (generation - 1) % 3;
  const depthTint = depthCycle === 0 ? '#FFF5DE' : depthCycle === 1 ? '#1D3557' : '#F7F7F2';
  const strength = depthCycle === 1 ? 0.13 : 0.12;
  return mixHex(base, depthTint, strength);
}

export function buildTwinPeaksPalette(
  tiles: readonly PolygonTile[],
  mode: TwinPeaksPaletteName,
  colors: readonly string[],
) {
  const result = new Map<string, string>();
  if (mode === 'fiveColor') {
    const assignment = buildTwinPeaksFiveColorIndices(tiles);
    assignment.forEach((color, id) => {
      result.set(id, colors[color] ?? '#94a3b8');
    });
    return result;
  }
  tiles.forEach(tile => {
    result.set(
      tile.id,
      mode === 'ancestry' ? ancestryColor(tile, colors) : peakValleyColor(tile, colors),
    );
  });
  return result;
}
