import {
  SPECTRE_PATCH_POLYGON,
  transformSpectreTilePoint,
  type SpectrePatchTile,
} from './spectre-geometry';

export type SpectrePaletteMode = 'angle' | 'sphinxAngle' | 'sphinxNestedFourColor' | 'sphinxNestedLineWeight' | 'sphinxNestedPenroseEightColor' | 'silverChairHierarchy' | 'danzerAngle' | 'danzerPhaseFlip' | 'danzerAngleFlip' | 'danzerScaleHierarchy' | 'danzerFourColorHierarchy' | 'danzerNestedFourColor' | 'penroseAngle' | 'penroseStructuralHierarchy' | 'random' | 'fourColor' | 'grayscale' | 'grayscaleEight' | 'coherent' | 'localEight' | 'perlinNoise';
export type PalettePoint = { x: number; y: number };
export type PaletteBounds = { minX: number; maxX: number; minY: number; maxY: number };
export type PerlinNoiseSettings = {
  scale: number;
  octaves: number;
  persistence: number;
  contrast: number;
  seed: number;
};
export type PerlinColorway = 'organic' | 'grayscale' | 'painterly' | 'custom';

export const PERLIN_COLORWAY_PRESETS: Record<Exclude<PerlinColorway, 'custom'>, string[]> = {
  // Custom Fractal's Kelp palette: deep teal, green, sage, and warm cream.
  organic: ['#0a1f1f', '#0c3c36', '#116748', '#368551', '#8cb55c', '#ddd3a0'],
  grayscale: ['#111111', '#414141', '#777777', '#aaaaaa', '#d5d5d5', '#f7f7f3'],
  painterly: ['#171717', '#244f9b', '#c9342d', '#e9c83f', '#f5f0df'],
};

export const PERLIN_COLORWAY_LABELS: Record<PerlinColorway, string> = {
  organic: 'ORGANIC · KELP',
  grayscale: 'GRAYSCALE',
  painterly: 'PAINTERLY PRIMARIES · WHITE + BLACK',
  custom: 'CUSTOM · EDIT COLOR STOPS',
};

export const DEFAULT_PERLIN_NOISE_SETTINGS: PerlinNoiseSettings = {
  scale: 3.2,
  octaves: 4,
  persistence: 0.52,
  contrast: 1.15,
  seed: 17,
};
export type SpectreBlendMode =
  | 'source-over'
  | 'lighter'
  | 'screen'
  | 'multiply'
  | 'overlay'
  | 'soft-light'
  | 'hard-light'
  | 'darken'
  | 'lighten'
  | 'color-dodge'
  | 'color-burn'
  | 'difference'
  | 'invert'
  | 'exclusion'
  | 'hue'
  | 'saturation'
  | 'color'
  | 'luminosity';
export type VertexOverlayBlendMode = SpectreBlendMode | 'xor';

export const SPECTRE_PALETTE_MODES: SpectrePaletteMode[] = [
  'angle',
  'sphinxAngle',
  'sphinxNestedFourColor',
  'sphinxNestedLineWeight',
  'sphinxNestedPenroseEightColor',
  'silverChairHierarchy',
  'danzerAngle',
  'danzerPhaseFlip',
  'danzerAngleFlip',
  'danzerScaleHierarchy',
  'danzerFourColorHierarchy',
  'danzerNestedFourColor',
  'penroseAngle',
  'penroseStructuralHierarchy',
  'random',
  'fourColor',
  'grayscale',
  'grayscaleEight',
  'coherent',
  'localEight',
  'perlinNoise',
];

export const SPECTRE_PALETTE_DEFAULTS: Record<SpectrePaletteMode, string[]> = {
  angle: [
    '#2563eb',
    '#0891b2',
    '#0d9488',
    '#16a34a',
    '#65a30d',
    '#ca8a04',
    '#f59e0b',
    '#ea580c',
    '#dc2626',
    '#db2777',
    '#9333ea',
    '#7c3aed',
  ],
  sphinxAngle: [
    '#2563eb', '#60a5fa',
    '#0891b2', '#67e8f9',
    '#16a34a', '#86efac',
    '#ca8a04', '#fde047',
    '#ea580c', '#fdba74',
    '#db2777', '#f9a8d4',
  ],
  sphinxNestedFourColor: ['#facc15', '#111827', '#dc2626', '#2563eb'],
  sphinxNestedLineWeight: ['#facc15', '#111827', '#dc2626', '#2563eb'],
  sphinxNestedPenroseEightColor: [
    '#111827',
    '#f8fafc',
    '#dc2626',
    '#64748b',
    '#334155',
    '#d1d5db',
    '#f59e0b',
    '#2563eb',
  ],
  silverChairHierarchy: ['#d97706', '#fef3c7', '#1e293b', '#38bdf8'],
  danzerAngle: [
    '#312e81',
    '#7c3aed',
    '#c026d3',
    '#e11d48',
    '#ea580c',
    '#d97706',
    '#84cc16',
    '#16a34a',
    '#0f766e',
    '#0891b2',
    '#0284c7',
    '#2563eb',
    '#4f46e5',
    '#6d28d9',
  ],
  danzerPhaseFlip: [
    '#075985', '#ea580c',
    '#3730a3', '#dc2626',
    '#0f766e', '#d97706',
    '#0369a1', '#be123c',
    '#4338ca', '#f97316',
    '#0e7490', '#ca8a04',
    '#6d28d9', '#e11d48',
  ],
  danzerAngleFlip: [
    '#075985', '#ea580c',
    '#0c4a6e', '#f97316',
    '#155e75', '#dc2626',
    '#0f766e', '#d97706',
    '#0369a1', '#be123c',
    '#1d4ed8', '#c2410c',
    '#3730a3', '#e11d48',
    '#4338ca', '#f59e0b',
    '#6d28d9', '#db2777',
    '#5b21b6', '#ea580c',
    '#4c1d95', '#f97316',
    '#164e63', '#b91c1c',
    '#075985', '#c2410c',
    '#1e40af', '#dc2626',
    '#312e81', '#f97316',
  ],
  danzerScaleHierarchy: [
    '#b91c1c', '#ea580c', '#c2410c', '#ca8a04',
    '#9a3412', '#e11d48', '#d97706', '#f59e0b',
    '#075985', '#0e7490', '#1d4ed8', '#6d28d9',
  ],
  danzerFourColorHierarchy: ['#2563eb', '#dc2626', '#facc15', '#111827'],
  danzerNestedFourColor: [
    '#2563eb', '#06b6d4', '#4f46e5', '#1e3a8a',
    '#dc2626', '#f97316', '#db2777', '#991b1b',
    '#facc15', '#f59e0b', '#84cc16', '#ca8a04',
    '#111827', '#334155', '#64748b', '#9ca3af',
  ],
  penroseAngle: [
    '#264653',
    '#a8dadc',
    '#2a9d8f',
    '#b7e4c7',
    '#8ab17d',
    '#d9ed92',
    '#e9c46a',
    '#f6bd60',
    '#e76f51',
    '#f1a7a7',
  ],
  penroseStructuralHierarchy: [
    '#1d4ed8', '#38bdf8', '#6366f1', '#172554',
    '#dc2626', '#fb923c', '#ec4899', '#7f1d1d',
    '#ca8a04', '#facc15', '#84cc16', '#713f12',
    '#111827', '#475569', '#94a3b8', '#e2e8f0',
  ],
  random: [
    '#f472b6',
    '#60a5fa',
    '#fb7185',
    '#fb923c',
    '#facc15',
    '#22d3ee',
    '#a78bfa',
    '#4ade80',
  ],
  fourColor: ['#2563eb', '#dc2626', '#facc15', '#111827'],
  grayscale: ['#ffffff', '#cbd5e1', '#94a3b8', '#475569', '#0f172a'],
  grayscaleEight: [
    '#ffffff',
    '#e5e7eb',
    '#cbd5e1',
    '#94a3b8',
    '#64748b',
    '#475569',
    '#1f2937',
    '#0f172a',
  ],
  coherent: [
    '#264653',
    '#2a9d8f',
    '#8ab17d',
    '#e9c46a',
    '#f4a261',
    '#e76f51',
    '#b56576',
    '#6d597a',
  ],
  localEight: [
    '#111827',
    '#f8fafc',
    '#dc2626',
    '#64748b',
    '#334155',
    '#d1d5db',
    '#f59e0b',
    '#2563eb',
  ],
  perlinNoise: [...PERLIN_COLORWAY_PRESETS.organic],
};

export const SPECTRE_PALETTE_LABELS: Record<SpectrePaletteMode, string> = {
  angle: 'ANGLE / ORIENTATION · 12×30°',
  sphinxAngle: 'SPHINX ANGLE × HAND · 6×2',
  sphinxNestedFourColor: 'SPHINX NESTED FOUR-COLOR · INHERITED MAP',
  sphinxNestedLineWeight: 'NESTED FAMILY · INHERITED COLOR + LINE WEIGHT',
  sphinxNestedPenroseEightColor: 'SPHINX NESTED PENROSE · COLOR + OPACITY HIERARCHY',
  silverChairHierarchy: 'SILVER CHAIR · RECURSIVE FAMILY PALETTE',
  danzerAngle: 'DANZER 7-FOLD ANGLE · 14×25.7°',
  danzerPhaseFlip: 'DANZER 7-FOLD PHASE × FLIP · 7×2',
  danzerAngleFlip: 'DANZER FULL ORIENTATION × FLIP · 14×2',
  danzerScaleHierarchy: 'DANZER SCALE HIERARCHY · WARM LARGE / COOL SMALL',
  danzerFourColorHierarchy: 'DANZER HIERARCHY · FOUR-COLOR MAP',
  danzerNestedFourColor: 'DANZER NESTED FOUR-COLOR · FAMILY MAP',
  penroseAngle: 'PENROSE 5-FOLD · THICK / THIN · 10 COLORS',
  penroseStructuralHierarchy: 'PENROSE STRUCTURAL HIERARCHY · LATTICE FAMILIES',
  random: 'STABLE RANDOM',
  fourColor: 'FOUR-COLOR MAP · BLUE / RED / YELLOW / BLACK',
  grayscale: 'TWO-TONE GRAYSCALE',
  grayscaleEight: 'PENROSE BALANCED GRAYSCALE · 8 TONES',
  coherent: 'COHERENT 8',
  localEight: 'PENROSE BALANCED STRUCTURE · 8 COLORS',
  perlinNoise: 'PERLIN NOISE · SPATIAL COLOR FIELD',
};

export const SPECTRE_BLEND_MODES: SpectreBlendMode[] = [
  'source-over',
  'lighter',
  'screen',
  'multiply',
  'overlay',
  'soft-light',
  'hard-light',
  'darken',
  'lighten',
  'color-dodge',
  'color-burn',
  'difference',
  'invert',
  'exclusion',
  'hue',
  'saturation',
  'color',
  'luminosity',
];

export const SPECTRE_BLEND_LABELS: Record<SpectreBlendMode, string> = {
  'source-over': 'NORMAL',
  lighter: 'LIGHTER / ADD',
  screen: 'SCREEN',
  multiply: 'MULTIPLY',
  overlay: 'OVERLAY',
  'soft-light': 'SOFT LIGHT',
  'hard-light': 'HARD LIGHT',
  darken: 'DARKEN',
  lighten: 'LIGHTEN',
  'color-dodge': 'COLOR DODGE',
  'color-burn': 'COLOR BURN',
  difference: 'DIFFERENCE',
  invert: 'INVERT',
  exclusion: 'EXCLUSION',
  hue: 'HUE',
  saturation: 'SATURATION',
  color: 'COLOR',
  luminosity: 'LUMINOSITY',
};

/** Canvas has no native "invert" composite operation. The suite implements it
 * as a white source mask composited with difference, matching the drawing tools.
 */
export function spectreCompositeOperation(mode: VertexOverlayBlendMode): GlobalCompositeOperation {
  return mode === 'invert' ? 'difference' : mode;
}

/** Use white geometry for invert so opacity controls how strongly destination
 * pixels are inverted; retain alpha embedded in rgba/8-digit hex paint values.
 */
export function spectreBlendSourceColor(color: string, mode: VertexOverlayBlendMode): string {
  if (mode !== 'invert') return color;
  const rgba = color.match(/^rgba?\(([^)]+)\)$/i);
  if (rgba) {
    const parts = rgba[1].split(',');
    const alpha = parts.length > 3 ? parts[3].trim() : '1';
    return `rgba(255, 255, 255, ${alpha})`;
  }
  const hex = color.match(/^#([0-9a-f]{8})$/i);
  if (hex) {
    const alpha = Number.parseInt(hex[1].slice(6, 8), 16) / 255;
    return `rgba(255, 255, 255, ${alpha})`;
  }
  return '#ffffff';
}

function hashString(value: string) {
  let hash = 2166136261;
  for (let index = 0; index < value.length; index += 1) {
    hash ^= value.charCodeAt(index);
    hash = Math.imul(hash, 16777619);
  }
  return hash >>> 0;
}

function colorIndexForTile(tile: SpectrePatchTile, colorCount: number) {
  return hashString(tile.id) % Math.max(1, colorCount);
}

export function getPaletteBounds(points: PalettePoint[]): PaletteBounds {
  if (points.length === 0) return { minX: -0.5, maxX: 0.5, minY: -0.5, maxY: 0.5 };
  return points.reduce<PaletteBounds>((bounds, point) => ({
    minX: Math.min(bounds.minX, point.x),
    maxX: Math.max(bounds.maxX, point.x),
    minY: Math.min(bounds.minY, point.y),
    maxY: Math.max(bounds.maxY, point.y),
  }), {
    minX: Number.POSITIVE_INFINITY,
    maxX: Number.NEGATIVE_INFINITY,
    minY: Number.POSITIVE_INFINITY,
    maxY: Number.NEGATIVE_INFINITY,
  });
}

function gradientHash(x: number, y: number, seed: number) {
  let value = Math.imul(x, 374761393)
    + Math.imul(y, 668265263)
    + Math.imul(seed, 69069);
  value = Math.imul(value ^ (value >>> 13), 1274126177);
  return (value ^ (value >>> 16)) >>> 0;
}

function fade(value: number) {
  return value * value * value * (value * (value * 6 - 15) + 10);
}

function gradientDot(x: number, y: number, dx: number, dy: number, seed: number) {
  const angle = (gradientHash(x, y, seed) / 0x100000000) * Math.PI * 2;
  return Math.cos(angle) * dx + Math.sin(angle) * dy;
}

function perlin2D(x: number, y: number, seed: number) {
  const x0 = Math.floor(x);
  const y0 = Math.floor(y);
  const x1 = x0 + 1;
  const y1 = y0 + 1;
  const dx = x - x0;
  const dy = y - y0;
  const nx0 = gradientDot(x0, y0, dx, dy, seed);
  const nx1 = gradientDot(x1, y0, dx - 1, dy, seed);
  const ny0 = gradientDot(x0, y1, dx, dy - 1, seed);
  const ny1 = gradientDot(x1, y1, dx - 1, dy - 1, seed);
  const u = fade(dx);
  const v = fade(dy);
  const top = nx0 + (nx1 - nx0) * u;
  const bottom = ny0 + (ny1 - ny0) * u;
  return top + (bottom - top) * v;
}

export function perlinNoiseValue(
  x: number,
  y: number,
  settings: PerlinNoiseSettings = DEFAULT_PERLIN_NOISE_SETTINGS,
) {
  const octaveCount = Math.max(1, Math.min(8, Math.round(settings.octaves)));
  const persistence = Math.max(0.05, Math.min(0.95, settings.persistence));
  let amplitude = 1;
  let frequency = Math.max(0.05, Math.min(24, settings.scale));
  let total = 0;
  let totalAmplitude = 0;
  for (let octave = 0; octave < octaveCount; octave += 1) {
    total += perlin2D(x * frequency, y * frequency, settings.seed + octave * 1013) * amplitude;
    totalAmplitude += amplitude;
    frequency *= 2;
    amplitude *= persistence;
  }
  const normalized = totalAmplitude > 0 ? total / totalAmplitude : 0;
  return Math.max(0, Math.min(1, 0.5 + normalized * 0.85 * settings.contrast));
}

function hexChannels(color: string): [number, number, number] | null {
  const hex = color.replace('#', '');
  if (!/^[0-9a-fA-F]{6}$/.test(hex)) return null;
  return [
    Number.parseInt(hex.slice(0, 2), 16),
    Number.parseInt(hex.slice(2, 4), 16),
    Number.parseInt(hex.slice(4, 6), 16),
  ];
}

function hexColor(red: number, green: number, blue: number) {
  return `#${[red, green, blue].map(value =>
    Math.round(Math.max(0, Math.min(255, value))).toString(16).padStart(2, '0'),
  ).join('')}`;
}

export function getPerlinNoiseColor(
  point: PalettePoint,
  colors: string[],
  settings: PerlinNoiseSettings = DEFAULT_PERLIN_NOISE_SETTINGS,
  bounds?: PaletteBounds,
) {
  if (colors.length === 0) return '#94a3b8';
  if (colors.length === 1) return colors[0];
  const frame = bounds ?? { minX: 0, maxX: 1, minY: 0, maxY: 1 };
  const spanX = Math.max(1e-9, frame.maxX - frame.minX);
  const spanY = Math.max(1e-9, frame.maxY - frame.minY);
  const x = (point.x - frame.minX) / spanX - 0.5;
  const y = (point.y - frame.minY) / spanY - 0.5;
  const value = perlinNoiseValue(x, y, settings);
  const palettePosition = value * (colors.length - 1);
  const firstIndex = Math.min(colors.length - 2, Math.floor(palettePosition));
  const mix = palettePosition - firstIndex;
  const first = hexChannels(colors[firstIndex]);
  const second = hexChannels(colors[firstIndex + 1]);
  if (!first || !second) return colors[Math.round(palettePosition)];
  return hexColor(
    first[0] + (second[0] - first[0]) * mix,
    first[1] + (second[1] - first[1]) * mix,
    first[2] + (second[2] - first[2]) * mix,
  );
}

export function getSpectreTileColor(
  tile: SpectrePatchTile,
  mode: SpectrePaletteMode,
  colors: string[],
  rotationDeg = 0,
  perlinSettings: PerlinNoiseSettings = DEFAULT_PERLIN_NOISE_SETTINGS,
  perlinBounds?: PaletteBounds,
) {
  if (colors.length === 0) return '#94a3b8';
  if (mode === 'perlinNoise') {
    const center = SPECTRE_PATCH_POLYGON.reduce<PalettePoint>(
      (result, point) => ({ x: result.x + point.x / SPECTRE_PATCH_POLYGON.length, y: result.y + point.y / SPECTRE_PATCH_POLYGON.length }),
      { x: 0, y: 0 },
    );
    return getPerlinNoiseColor(
      transformSpectreTilePoint(tile, center),
      colors,
      perlinSettings,
      perlinBounds,
    );
  }
  if (
    mode !== 'angle'
    && mode !== 'sphinxAngle'
    && mode !== 'danzerAngle'
    && mode !== 'danzerPhaseFlip'
    && mode !== 'danzerAngleFlip'
    && mode !== 'danzerScaleHierarchy'
    && mode !== 'danzerFourColorHierarchy'
    && mode !== 'danzerNestedFourColor'
    && mode !== 'fourColor'
  ) {
    return colors[colorIndexForTile(tile, colors.length)];
  }

  const tileAngle = Math.atan2(tile.transform[3], tile.transform[0])
    + rotationDeg * Math.PI / 180;
  const normalizedAngle = ((tileAngle % (Math.PI * 2)) + Math.PI * 2) % (Math.PI * 2);
  const angleIndex = Math.round(normalizedAngle / (Math.PI * 2) * colors.length) % colors.length;
  return colors[angleIndex];
}

function edgeKey(a: { x: number; y: number }, b: { x: number; y: number }) {
  const pointKey = (point: { x: number; y: number }) =>
    `${Math.round(point.x * 100000)},${Math.round(point.y * 100000)}`;
  const first = pointKey(a);
  const second = pointKey(b);
  return first < second ? `${first}|${second}` : `${second}|${first}`;
}

function buildFourColorIndices(tiles: SpectrePatchTile[]) {
  const adjacency = new Map<string, Set<string>>();
  const edgeOwners = new Map<string, string[]>();
  tiles.forEach(tile => {
    adjacency.set(tile.id, new Set());
    const points = SPECTRE_PATCH_POLYGON.map(point => transformSpectreTilePoint(tile, point));
    points.forEach((point, index) => {
      const next = points[(index + 1) % points.length];
      const owners = edgeOwners.get(edgeKey(point, next)) ?? [];
      owners.push(tile.id);
      edgeOwners.set(edgeKey(point, next), owners);
    });
  });

  edgeOwners.forEach(owners => {
    const uniqueOwners = Array.from(new Set(owners));
    for (let index = 0; index < uniqueOwners.length; index += 1) {
      for (let other = index + 1; other < uniqueOwners.length; other += 1) {
        adjacency.get(uniqueOwners[index])?.add(uniqueOwners[other]);
        adjacency.get(uniqueOwners[other])?.add(uniqueOwners[index]);
      }
    }
  });

  const colorIndices = new Map<string, number>();
  const neighborMasks = new Map<string, number>();
  const versions = new Map<string, number>();
  type QueueEntry = { id: string; mask: number; degree: number; version: number };
  const queue: QueueEntry[] = [];
  const compare = (left: QueueEntry, right: QueueEntry) => (
    (left.mask.toString(2).split('1').length - right.mask.toString(2).split('1').length)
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
    neighborMasks.set(tile.id, 0);
    versions.set(tile.id, 0);
    push({
      id: tile.id,
      mask: 0,
      degree: adjacency.get(tile.id)?.size ?? 0,
      version: 0,
    });
  });

  while (queue.length > 0) {
    const entry = pop();
    if (!entry || versions.get(entry.id) !== entry.version || neighborMasks.get(entry.id) !== entry.mask) continue;
    let color = 0;
    while (color < 4 && (entry.mask & (1 << color)) !== 0) color += 1;
    if (color >= 4) color = 0;
    colorIndices.set(entry.id, color);
    adjacency.get(entry.id)?.forEach(neighbor => {
      if (colorIndices.has(neighbor)) return;
      const nextMask = (neighborMasks.get(neighbor) ?? 0) | (1 << color);
      neighborMasks.set(neighbor, nextMask);
      const nextVersion = (versions.get(neighbor) ?? 0) + 1;
      versions.set(neighbor, nextVersion);
      push({
        id: neighbor,
        mask: nextMask,
        degree: adjacency.get(neighbor)?.size ?? 0,
        version: nextVersion,
      });
    });
  }
  return colorIndices;
}

export function buildSpectrePalette(
  tiles: SpectrePatchTile[],
  mode: SpectrePaletteMode,
  colors: string[],
  rotationDeg = 0,
  perlinSettings: PerlinNoiseSettings = DEFAULT_PERLIN_NOISE_SETTINGS,
) {
  const result = new Map<string, string>();
  if (colors.length === 0) return result;
  const perlinBounds = mode === 'perlinNoise'
    ? getPaletteBounds(tiles.map(tile => {
      const center = SPECTRE_PATCH_POLYGON.reduce<PalettePoint>(
        (result, point) => ({
          x: result.x + point.x / SPECTRE_PATCH_POLYGON.length,
          y: result.y + point.y / SPECTRE_PATCH_POLYGON.length,
        }),
        { x: 0, y: 0 },
      );
      return transformSpectreTilePoint(tile, center);
    }))
    : undefined;
  const fourColorIndices = mode === 'fourColor' ? buildFourColorIndices(tiles) : null;
  tiles.forEach(tile => {
    if (fourColorIndices) {
      result.set(tile.id, colors[(fourColorIndices.get(tile.id) ?? 0) % Math.min(4, colors.length)]);
    } else {
      result.set(tile.id, getSpectreTileColor(
        tile,
        mode,
        colors,
        rotationDeg,
        perlinSettings,
        perlinBounds,
      ));
    }
  });
  return result;
}

function hexToRgb(hex: string) {
  let clean = hex.replace('#', '');
  if (clean.length === 3) clean = clean.split('').map(char => char + char).join('');
  const value = Number.parseInt(clean, 16);
  if (!Number.isFinite(value)) return { r: 148, g: 163, b: 184 };
  return { r: (value >> 16) & 255, g: (value >> 8) & 255, b: value & 255 };
}

export function getVividSpectreColor(hex: string, vividness: number) {
  const { r, g, b } = hexToRgb(hex);
  const red = r / 255;
  const green = g / 255;
  const blue = b / 255;
  const max = Math.max(red, green, blue);
  const min = Math.min(red, green, blue);
  const lightness = (max + min) / 2;
  const delta = max - min;
  if (delta === 0) return hex;

  let hue = 0;
  if (max === red) hue = ((green - blue) / delta + (green < blue ? 6 : 0)) / 6;
  else if (max === green) hue = ((blue - red) / delta + 2) / 6;
  else hue = ((red - green) / delta + 4) / 6;
  const saturation = delta / (1 - Math.abs(2 * lightness - 1));
  const amount = Math.max(0, Math.min(1, vividness));
  const vividSaturation = Math.min(1, saturation * (0.35 + amount * 1.65));
  const hueToRgb = (p: number, q: number, t: number) => {
    let adjusted = t;
    if (adjusted < 0) adjusted += 1;
    if (adjusted > 1) adjusted -= 1;
    if (adjusted < 1 / 6) return p + (q - p) * 6 * adjusted;
    if (adjusted < 1 / 2) return q;
    if (adjusted < 2 / 3) return p + (q - p) * (2 / 3 - adjusted) * 6;
    return p;
  };
  const q = lightness < 0.5
    ? lightness * (1 + vividSaturation)
    : lightness + vividSaturation - lightness * vividSaturation;
  const p = 2 * lightness - q;
  const vividRed = hueToRgb(p, q, hue + 1 / 3);
  const vividGreen = hueToRgb(p, q, hue);
  const vividBlue = hueToRgb(p, q, hue - 1 / 3);
  return `#${Math.round(vividRed * 255).toString(16).padStart(2, '0')}${Math.round(vividGreen * 255).toString(16).padStart(2, '0')}${Math.round(vividBlue * 255).toString(16).padStart(2, '0')}`;
}