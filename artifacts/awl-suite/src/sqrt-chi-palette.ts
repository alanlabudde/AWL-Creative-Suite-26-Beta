import type { PolygonTile } from '@/tiling-family';

export const SQRT_CHI_PALETTE_PRESETS = {
  Mosaic: ['#266d91', '#d27b46', '#3e8c68', '#a35e91', '#d4ad36', '#53a9ae', '#c95057', '#6555a2'],
  Mineral: ['#0d6872', '#c99b45', '#665482', '#a65f70', '#738347', '#b77a4a', '#358f98', '#a982a3'],
  Jewel: ['#2456a6', '#8a3eb1', '#078d73', '#d34667', '#ed8b31', '#d4b329', '#15749a', '#6b3679'],
  Earth: ['#5e7665', '#b09b70', '#a9684f', '#79705c', '#9b7181', '#597e8b', '#c2ad75', '#826540'],
  Arctic: ['#125e8a', '#2986a6', '#51a6a8', '#84c9c1', '#41708f', '#a6c3bf', '#37878a', '#1e4466'],
  Ember: ['#762d56', '#b23e4a', '#df6844', '#f19b38', '#c75b22', '#e5b953', '#8c4e73', '#532e66'],
} as const satisfies Record<string, readonly string[]>;

export type SqrtChiPaletteName = keyof typeof SQRT_CHI_PALETTE_PRESETS;
export type SqrtChiColorMode = 'ancestry' | 'recursive' | 'depth' | 'family';

export const SQRT_CHI_COLOR_MODES: readonly {
  value: SqrtChiColorMode;
  label: string;
}[] = [
  { value: 'ancestry', label: 'Hierarchical ancestry' },
  { value: 'recursive', label: 'Recursive branches' },
  { value: 'depth', label: 'Substitution depth bands' },
  { value: 'family', label: 'Eight source-triangle families' },
];

export type SqrtChiColorConfig = {
  mode: SqrtChiColorMode;
  colors: readonly string[];
  anchorDepth: number;
  inheritance: number;
};

function clamp(value: number, min: number, max: number) {
  return Math.min(max, Math.max(min, value));
}

function colorIndex(tile: PolygonTile, count: number) {
  const kindIndex = Number(tile.kind.match(/(\d+)$/)?.[1]);
  if (Number.isFinite(kindIndex)) return ((kindIndex % count) + count) % count;
  const seedIndex = Number(tile.id.split('.')[1]);
  return Number.isFinite(seedIndex) ? ((seedIndex % count) + count) % count : 0;
}

function branchPath(tile: PolygonTile) {
  return tile.id.split('.').slice(1)
    .map(value => Number.parseInt(value, 10))
    .filter(Number.isFinite);
}

function mixHex(first: string, second: string, amount: number) {
  const safeAmount = clamp(amount, 0, 1);
  const a = Number.parseInt(first.slice(1), 16);
  const b = Number.parseInt(second.slice(1), 16);
  return `#${[16, 8, 0].map(shift => Math.round(
    ((a >> shift) & 255) * (1 - safeAmount) + ((b >> shift) & 255) * safeAmount,
  ).toString(16).padStart(2, '0')).join('')}`;
}

function anchorPaletteIndex(path: readonly number[], count: number) {
  return path.reduce(
    (sum, branch, depth) => (sum + (branch + 1) * (depth + 1)) % count,
    0,
  );
}

function hierarchicalColor(tile: PolygonTile, config: SqrtChiColorConfig) {
  const path = branchPath(tile);
  if (path.length === 0) return config.colors[0];
  const seedIndex = path[0];
  const anchorDepth = config.mode === 'recursive'
    ? 0
    : Math.max(0, Math.round(config.anchorDepth));
  const anchorPath = path.slice(0, Math.min(path.length, anchorDepth + 1));
  const anchor = config.colors[anchorPaletteIndex(anchorPath, config.colors.length)];
  let inherited = anchor;

  for (let pathIndex = anchorPath.length; pathIndex < path.length; pathIndex += 1) {
    const childIndex = path[pathIndex];
    const localIndex = (seedIndex + childIndex + pathIndex) % config.colors.length;
    inherited = mixHex(inherited, config.colors[localIndex], 0.34);
  }

  return mixHex(anchor, inherited, config.inheritance);
}

/** Color is derived only from the substitution ID and family metadata, never from camera position. */
export function sqrtChiTileColor(tile: PolygonTile, config: SqrtChiColorConfig) {
  if (config.colors.length === 0) {
    throw new Error('The √χ palette needs at least one color.');
  }

  const family = colorIndex(tile, config.colors.length);
  if (config.mode === 'family') return config.colors[family];
  if (config.mode === 'depth') {
    const depth = Math.max(0, Math.round(tile.generation ?? 0));
    return config.colors[(family + depth) % config.colors.length];
  }
  return hierarchicalColor(tile, config);
}
