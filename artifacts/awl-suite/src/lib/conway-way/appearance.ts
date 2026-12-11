import type { Graph } from './geometry';
import { palettes } from './coloring';
import { mixLineColors } from './line-colors';

export type LineColorMode = 'source' | 'invert' | 'contrast' | 'palette' | 'single' | 'neutral' | 'gold';
export type LineAppearance = {
  width: number; opacity: number; brightness: number; mode: LineColorMode;
  paletteId: string; color: string; outline: boolean;
};
export type VertexAppearance = {
  size: number; opacity: number; mode: 'source' | 'custom' | 'contrast'; color: string;
};
export const MAX_ORIGINAL_LINE_WIDTH = 111;
export const originalLineDefaults: LineAppearance = {
  width: 1.6, opacity: 1, brightness: 1, mode: 'source', paletteId: 'vivid', color: '#ffffff', outline: false,
};
export const conwayLineDefaults: LineAppearance = {
  width: 1.5, opacity: 1, brightness: 1.25, mode: 'source', paletteId: 'vivid', color: '#ffffff', outline: false,
};
export const originalVertexDefaults: VertexAppearance = { size: 2, opacity: 1, mode: 'contrast', color: '#ffffff' };
export const conwayVertexDefaults: VertexAppearance = { size: 1.6, opacity: 1, mode: 'contrast', color: '#ffffff' };
export const drawingBackground = (dark: boolean) => dark ? '#0c1724' : '#f7f3ea';
const clamp = (n: number, lo = 0, hi = 1) => Math.max(lo, Math.min(hi, n));
const rgb = (hex: string) => [1, 3, 5].map(i => parseInt(hex.slice(i, i + 2), 16) / 255);
const hex = (channels: number[]) => '#' + channels.map(c => Math.round(clamp(c) * 255).toString(16).padStart(2, '0')).join('');
const linear = (c: number) => c <= .04045 ? c / 12.92 : ((c + .055) / 1.055) ** 2.4;
const luminance = (color: string) => rgb(color).reduce((sum, c, i) => sum + linear(c) * [.2126, .7152, .0722][i], 0);
export const contrastRatio = (a: string, b: string) => {
  const x = luminance(a), y = luminance(b);
  return (Math.max(x, y) + .05) / (Math.min(x, y) + .05);
};
export const automaticContrast = (background: string) =>
  contrastRatio('#ffffff', background) >= contrastRatio('#101010', background) ? '#ffffff' : '#101010';
export const invertColor = (color: string) => hex(rgb(color).map(c => 1 - c));

export function toHsl(color: string): [number, number, number] {
  const [r, g, b] = rgb(color), max = Math.max(r, g, b), min = Math.min(r, g, b);
  const l = (max + min) / 2, d = max - min;
  if (!d) return [0, 0, l];
  const s = d / (1 - Math.abs(2 * l - 1));
  const h = (max === r ? ((g - b) / d + (g < b ? 6 : 0)) : max === g ? (b - r) / d + 2 : (r - g) / d + 4) / 6;
  return [h, s, l];
}
export function fromHsl(h: number, s: number, l: number): string {
  const a = s * Math.min(l, 1 - l);
  return hex([0, 8, 4].map(n => {
    const k = (n + h * 12) % 12;
    return l - a * Math.max(-1, Math.min(k - 3, 9 - k, 1));
  }));
}
/** Lightness control: 100% preserves input exactly; 0% black, 300% white. */
export function brightenColor(color: string, brightness: number): string {
  if (brightness === 1) return color.toLowerCase();
  const [h, s, l] = toHsl(color), b = clamp(brightness, 0, 3);
  return fromHsl(h, s, b <= 1 ? l * b : l + (1 - l) * (b - 1) / 2);
}
/** Keep hue/saturation while finding a readable lightness against the canvas. */
export function highContrastColor(color: string, background: string): string {
  if (contrastRatio(color, background) >= 3) return color;
  const [h, s, l] = toHsl(color);
  const target = automaticContrast(background) === '#ffffff' ? 1 : 0;
  let lo = 0, hi = 1;
  for (let i = 0; i < 16; i++) {
    const t = (lo + hi) / 2;
    if (contrastRatio(fromHsl(h, s, l + (target - l) * t), background) >= 3.02) hi = t; else lo = t;
  }
  return fromHsl(h, s, l + (target - l) * hi);
}

export function displayLineColor(base: string, style: LineAppearance, background: string): string {
  let color = base;
  if (style.mode === 'invert') color = invertColor(base);
  if (style.mode === 'single') color = style.color;
  if (style.mode === 'neutral') color = automaticContrast(background) === '#ffffff' ? '#c9d2dc' : '#5b6474';
  if (style.mode === 'gold') color = '#e0a422';
  color = brightenColor(color, style.brightness);
  return style.mode === 'contrast' ? highContrastColor(color, background) : color;
}

function familyPalette(graph: Graph, paletteId: string): Map<string, string> {
  const palette = palettes.find(p => p.id === paletteId) ?? palettes[0];
  const families = [...new Set(graph.edges.filter(e => e.kind === 'grid').map(e => e.family))].sort();
  return new Map(families.map((family, i) => [family, palette.colors[i % palette.colors.length]]));
}
/** Apply the same line-palette family mapping to multi-generation ancestry. */
export function derivedLineColor(graph: Graph, edge: Graph['edges'][number], style: LineAppearance, background: string, families?: Map<string, string>): string {
  let base = edge.color;
  if (style.mode === 'palette' && edge.sourceFamilies) {
    const mapping = families ?? familyPalette(graph, style.paletteId);
    base = mixLineColors(edge.sourceFamilies.map(source => mapping.get(source.family) ?? source.color));
  }
  return displayLineColor(base, style, background);
}
export function prepareDerivedLineColors(original: Graph, result: Graph, style: LineAppearance, background: string): string[] {
  const families = style.mode === 'palette' ? familyPalette(original, style.paletteId) : undefined;
  return result.edges.map(edge => derivedLineColor(original, edge, style, background, families));
}
/** Style caches never alter source graph colors or source mixing metadata. */
export function prepareAppearance(graph: Graph, original: LineAppearance, conway: LineAppearance, background: string) {
  const originalPalette = familyPalette(graph, original.paletteId), conwayPalette = familyPalette(graph, conway.paletteId);
  const raw = graph.vertices.map(() => new Set<string>());
  const remapped = graph.vertices.map(() => new Set<string>());
  const originalColors = graph.edges.map(edge => {
    const source = edge.sourceColors ?? (edge.kind === 'grid' ? [edge.color] : []);
    for (const color of source) { raw[edge.a].add(color); raw[edge.b].add(color); }
    for (const color of source) {
      const mapped = conwayPalette.get(edge.family) ?? color;
      remapped[edge.a].add(mapped); remapped[edge.b].add(mapped);
    }
    if (edge.kind === 'frame') return automaticContrast(background);
    const base = original.mode === 'palette' ? originalPalette.get(edge.family) ?? edge.color : edge.color;
    return displayLineColor(base, original, background);
  });
  const sourceVertexColors = raw.map(mixLineColors);
  const kisVertexColors = (conway.mode === 'palette' ? remapped : raw)
    .map(colors => displayLineColor(mixLineColors(colors), conway, background));
  const centerColors = graph.faces.map(face => mixLineColors(face.flatMap(id => [...raw[id]])));
  return { originalColors, kisVertexColors, sourceVertexColors, centerColors };
}
export function displayVertexColor(source: string, style: VertexAppearance, background: string): string {
  return style.mode === 'custom' ? style.color : style.mode === 'contrast' ? automaticContrast(background) : source;
}
