import { getFaceColorGroups } from './faceColorGroups';
export type PolyhedronPaletteMode =
  | 'primaries'
  | 'black-white'
  | 'organic'
  | 'tibetan'
  | 'four-color';

export type PolyhedronColorMode = 'source' | 'conway' | 'size' | 'adjacency';

export const POLYHEDRON_PALETTES: Record<PolyhedronPaletteMode, string[]> = {
  primaries: ['#ef3340', '#f6c700', '#1769aa'],
  'black-white': ['#f4f1e9', '#202326'],
  organic: ['#42634c', '#78946a', '#c0a878', '#ce7951', '#5d8490', '#d9c9a8'],
  tibetan: [
    '#7a1732', '#c33436', '#e47b28', '#e9b839',
    '#315d96', '#498f9d', '#4b7550', '#e8d9b9',
    '#542c55', '#a34845', '#d39a52', '#789a8a',
    '#263f62', '#b97866', '#e8c78f', '#f1e9d7',
  ],
  'four-color': ['#2878b5', '#ed9845', '#55a36d', '#cf5860'],
};

function hexToHsl(hex: string): [number, number, number] {
  const value = Number.parseInt(hex.slice(1), 16);
  const r = ((value >> 16) & 255) / 255;
  const g = ((value >> 8) & 255) / 255;
  const b = (value & 255) / 255;
  const max = Math.max(r, g, b);
  const min = Math.min(r, g, b);
  const delta = max - min;
  let hue = 0;
  const lightness = (max + min) / 2;
  let saturation = 0;
  if (delta > 0) {
    saturation = delta / (1 - Math.abs(2 * lightness - 1));
    if (max === r) hue = ((g - b) / delta) % 6;
    else if (max === g) hue = (b - r) / delta + 2;
    else hue = (r - g) / delta + 4;
    hue *= 60;
  }
  return [(hue + 360) % 360, saturation, lightness];
}

function hslToHex(hue: number, saturation: number, lightness: number): string {
  const chroma = (1 - Math.abs(2 * lightness - 1)) * saturation;
  const section = ((hue % 360) + 360) % 360 / 60;
  const secondary = chroma * (1 - Math.abs((section % 2) - 1));
  const [r, g, b] = section < 1 ? [chroma, secondary, 0]
    : section < 2 ? [secondary, chroma, 0]
      : section < 3 ? [0, chroma, secondary]
        : section < 4 ? [0, secondary, chroma]
          : section < 5 ? [secondary, 0, chroma]
            : [chroma, 0, secondary];
  const offset = lightness - chroma / 2;
  return `#${[r, g, b].map(value => Math.round((value + offset) * 255)
    .toString(16).padStart(2, '0')).join('')}`;
}

export function getPaletteSwatches(
  palette: PolyhedronPaletteMode,
  overrides: string[] | undefined,
  hueShift: number,
  vivid = false,
): string[] {
  const defaults = POLYHEDRON_PALETTES[palette];
  return defaults.map((color, index) => {
    const selected = overrides?.[index] ?? color;
    const [hue, sourceSaturation, sourceLightness] = hexToHsl(selected);
    const saturation = vivid
      ? Math.min(1, sourceSaturation * 1.3 + 0.04)
      : sourceSaturation;
    const lightness = vivid
      ? Math.max(0.08, Math.min(0.92, 0.5 + (sourceLightness - 0.5) * 1.16))
      : sourceLightness;
    return hslToHex(hue + hueShift, saturation, lightness);
  });
}

function buildFaceAdjacency(faces: number[][], groups?: Uint32Array): Set<number>[] {
  const count = groups ? groups.reduce((max, group) => Math.max(max, group + 1), 0) : faces.length;
  const neighbors = Array.from({ length: count }, () => new Set<number>());
  const edgeFaces = new Map<string, number[]>();
  faces.forEach((face, faceIndex) => {
    for (let index = 0; index < face.length; index += 1) {
      const a = face[index];
      const b = face[(index + 1) % face.length];
      const key = a < b ? `${a}:${b}` : `${b}:${a}`;
      const attached = edgeFaces.get(key) ?? [];
      const group = groups?.[faceIndex] ?? faceIndex;
      if (!attached.includes(group)) attached.push(group);
      edgeFaces.set(key, attached);
    }
  });
  edgeFaces.forEach(attached => {
    for (let a = 0; a < attached.length; a += 1) {
      for (let b = a + 1; b < attached.length; b += 1) {
        neighbors[attached[a]].add(attached[b]);
        neighbors[attached[b]].add(attached[a]);
      }
    }
  });
  return neighbors;
}

function pickVertex(colors: number[], neighbors: Set<number>[]): { index: number; used: Set<number> } {
  let bestIndex = -1;
  let bestUsed = new Set<number>();
  for (let index = 0; index < colors.length; index += 1) {
    if (colors[index] !== -1) continue;
    const used = new Set<number>();
    neighbors[index].forEach(neighbor => {
      if (colors[neighbor] !== -1) used.add(colors[neighbor]);
    });
    if (
      used.size > bestUsed.size
      || (used.size === bestUsed.size && neighbors[index].size > (neighbors[bestIndex]?.size ?? -1))
    ) {
      bestIndex = index;
      bestUsed = used;
    }
  }
  return { index: bestIndex, used: bestUsed };
}

function exactFourColor(neighbors: Set<number>[]): number[] | null {
  if (neighbors.length > 300) return null;
  const colors = Array(neighbors.length).fill(-1) as number[];
  let visits = 0;
  const search = (remaining: number): boolean => {
    if (remaining === 0) return true;
    visits += 1;
    if (visits > 30_000) return false;
    const { index, used } = pickVertex(colors, neighbors);
    if (index < 0) return false;
    for (let color = 0; color < 4; color += 1) {
      if (used.has(color)) continue;
      colors[index] = color;
      if (search(remaining - 1)) return true;
      colors[index] = -1;
    }
    return false;
  };
  return search(colors.length) ? colors : null;
}

function greedyFaceColors(neighbors: Set<number>[], colorCount: number): number[] {
  const colors = Array(neighbors.length).fill(-1) as number[];
  const order = neighbors.map((_, index) => index)
    .sort((a, b) => neighbors[b].size - neighbors[a].size || a - b);
  order.forEach(index => {
    const used = new Set<number>();
    neighbors[index].forEach(neighbor => {
      if (colors[neighbor] !== -1) used.add(colors[neighbor]);
    });
    if (used.size < colorCount) {
      let color = 0;
      while (used.has(color)) color += 1;
      colors[index] = color;
      return;
    }
    const conflicts = Array(colorCount).fill(0) as number[];
    neighbors[index].forEach(neighbor => {
      if (colors[neighbor] !== -1) conflicts[colors[neighbor]] += 1;
    });
    colors[index] = conflicts.indexOf(Math.min(...conflicts));
  });
  return colors;
}

/** Returns a stable face color for each source face; null means use the fill texture. */
export function getPolyhedronFaceColors(
  faces: number[][],
  mode: PolyhedronPaletteMode,
  swatches: string[] = POLYHEDRON_PALETTES[mode],
  groups?: Uint32Array,
): string[] | null {
  const palette = swatches.length ? swatches : POLYHEDRON_PALETTES[mode];
  const neighbors = buildFaceAdjacency(faces, groups);
  const colors = mode === 'four-color'
    ? exactFourColor(neighbors) ?? greedyFaceColors(neighbors, 4)
    : greedyFaceColors(neighbors, palette.length);
  return groups
    ? Array.from(groups, group => palette[colors[group]] ?? palette[0])
    : colors.map(color => palette[color] ?? palette[0]);
}

export interface PolyhedronFaceColorData {
  faces: number[][];
  vertices: Float32Array;
  faceBirthStages: Uint8Array;
  faceColorGroups?: Uint32Array;
  conwayStageLabels?: string[];
}

function computeFaceAreas({ faces, vertices }: PolyhedronFaceColorData): number[] {
  return faces.map(face => {
    if (face.length < 3) return 0;
    const origin = face[0] * 3;
    let area = 0;
    for (let index = 1; index < face.length - 1; index += 1) {
      const a = face[index] * 3;
      const b = face[index + 1] * 3;
      const ax = vertices[a] - vertices[origin];
      const ay = vertices[a + 1] - vertices[origin + 1];
      const az = vertices[a + 2] - vertices[origin + 2];
      const bx = vertices[b] - vertices[origin];
      const by = vertices[b + 1] - vertices[origin + 1];
      const bz = vertices[b + 2] - vertices[origin + 2];
      area += Math.hypot(
        ay * bz - az * by,
        az * bx - ax * bz,
        ax * by - ay * bx,
      ) / 2;
    }
    return area;
  });
}

function faceSizeColors(faceAreas: number[], swatches: string[]): string[] {
  const sorted = faceAreas.map((area, index) => ({ area, index })).sort((a, b) => a.area - b.area);
  const groups: Array<{ area: number; indices: number[] }> = [];
  sorted.forEach(({ area, index }) => {
    const previous = groups[groups.length - 1];
    if (previous && Math.abs(area - previous.area) <= Math.max(1e-9, Math.abs(previous.area)) * 0.002) {
      previous.indices.push(index);
    } else {
      groups.push({ area, indices: [index] });
    }
  });
  const colors = Array(faceAreas.length).fill(swatches[0]) as string[];
  groups.forEach((group, groupIndex) => {
    const swatchIndex = groups.length <= 1
      ? 0
      : Math.min(swatches.length - 1, Math.floor(groupIndex / (groups.length - 1) * swatches.length));
    group.indices.forEach(faceIndex => { colors[faceIndex] = swatches[swatchIndex]; });
  });
  return colors;
}

export function colorPolyhedronFaces(
  data: PolyhedronFaceColorData,
  mode: PolyhedronColorMode,
  palette: PolyhedronPaletteMode,
  overrides?: string[],
  hueShift = 0,
  vivid = false,
): string[] | null {
  if (mode === 'source') return null;
  const swatches = getPaletteSwatches(palette, overrides, hueShift, vivid);
  if (mode === 'adjacency') {
    return getPolyhedronFaceColors(data.faces, palette, swatches, getFaceColorGroups(data));
  }
  if (mode === 'size') {
    const groups = getFaceColorGroups(data);
    const areas: number[] = [];
    computeFaceAreas(data).forEach((area, face) => {
      const group = groups[face]; areas[group] = (areas[group] ?? 0) + area;
    });
    const colors = faceSizeColors(areas, swatches);
    return Array.from(groups, group => colors[group]);
  }
  return data.faces.map((_, faceIndex) => {
    const stage = data.faceBirthStages[faceIndex] ?? 0;
    return swatches[stage % swatches.length] ?? swatches[0];
  });
}

export function buildFaceColorAttribute(
  faceColors: string[],
  fillFaceIndices: Uint32Array,
): Float32Array {
  const rgbByFace = faceColors.map(hex => {
    const value = Number.parseInt(hex.slice(1), 16);
    return [
      srgbToLinear(((value >> 16) & 255) / 255),
      srgbToLinear(((value >> 8) & 255) / 255),
      srgbToLinear((value & 255) / 255),
    ];
  });
  const colors = new Float32Array(fillFaceIndices.length * 3);
  fillFaceIndices.forEach((faceIndex, index) => {
    const rgb = rgbByFace[faceIndex] ?? [1, 1, 1];
    colors[index * 3] = rgb[0];
    colors[index * 3 + 1] = rgb[1];
    colors[index * 3 + 2] = rgb[2];
  });
  return colors;
}

/** CSS/palette colors are sRGB; Three's vertex-color attributes use linear light. */
function srgbToLinear(value: number): number {
  return value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4;
}

export function paletteTextColor(hex: string): '#071117' | '#ffffff' {
  const value = Number.parseInt(hex.slice(1), 16);
  const luminance = .2126 * srgbToLinear(((value >> 16) & 255) / 255)
    + .7152 * srgbToLinear(((value >> 8) & 255) / 255)
    + .0722 * srgbToLinear((value & 255) / 255);
  return luminance > .179 ? '#071117' : '#ffffff';
}

/** Count displayed polygons once, not each of their duplicated drawing vertices. */
export function getConwayGenerationSummary(data: {
  faceBirthStages: Uint8Array;
  conwayStageLabels: string[];
  fillFaceIndices: Uint32Array;
}): { stage: number; label: string; faceCount: number }[] {
  const counts = new Map<number, number>();
  new Set(data.fillFaceIndices).forEach(face => {
    const stage = data.faceBirthStages[face] ?? 0;
    counts.set(stage, (counts.get(stage) ?? 0) + 1);
  });
  const stages = new Set([...data.conwayStageLabels.keys(), ...counts.keys()]);
  return [...stages].sort((a, b) => a - b).map(stage => ({
    stage, label: data.conwayStageLabels[stage] ?? `Generation ${stage + 1}`,
    faceCount: counts.get(stage) ?? 0,
  }));
}
