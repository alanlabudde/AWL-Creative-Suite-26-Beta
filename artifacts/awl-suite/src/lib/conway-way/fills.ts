import type { Graph } from './geometry';
import { palettes, colorFaces, faceAdjacency } from './coloring';
import { fromHsl, toHsl } from './appearance';

export const fillPalettes = [
  ...palettes,
  { id: 'monochrome', name: 'Monochromatic · chosen color', colors: [] as string[] },
  { id: 'black-white', name: 'Black & white', colors: ['#000000', '#ffffff'] },
  { id: 'grayscale', name: 'Grayscale', colors: ['#111111', '#3b3b3b', '#666666', '#949494', '#c5c5c5', '#f5f5f5'] },
  { id: 'tibetan', name: 'Organic Tibetan-inspired', colors: ['#b83426', '#d9a334', '#284c91', '#278d88', '#6f203b', '#f2dfaf'] },
  { id: 'earth', name: 'Organic earth', colors: ['#9f4f35', '#65452f', '#c29a45', '#697c43', '#89805a', '#e6d5ae'] },
  { id: 'ocean', name: 'Organic ocean landscape', colors: ['#123c65', '#126c85', '#239b94', '#7bbcab', '#cbb581', '#e9e5ce'] },
  { id: 'primaries', name: 'Painterly primaries · RYB', colors: ['#ce3038', '#edc433', '#2856a1'] },
  { id: 'primaries-neutrals', name: 'Painterly + white, black & gray', colors: ['#ce3038', '#edc433', '#2856a1', '#ffffff', '#101010', '#8a8a8a'] },
];
export type FillStyle = {
  enabled: boolean; opacity: number; mode: 'single' | 'palette' | 'gradient' | 'inherit' | 'source';
  color: string; paletteId: string; assignment: 'adjacent' | 'random'; colorSeed: number;
  direction: 'horizontal' | 'vertical' | 'diagonal' | 'diagonal-up' | 'random';
  directionSeed: number; strength: number;
};
export const originalFillDefaults: FillStyle = {
  enabled: true, opacity: .6, mode: 'palette', color: '#238d88', paletteId: 'painterly',
  assignment: 'adjacent', colorSeed: 1, direction: 'random', directionSeed: 1, strength: .65,
};
export const conwayFillDefaults: FillStyle = { ...originalFillDefaults, mode: 'inherit', directionSeed: 7 };
export type FillPaint = { color: string; opacity?: number; gradient?: { x1: number; y1: number; x2: number; y2: number; stops: string[] } };
export type PreparedFills = { paints: FillPaint[]; conflicts: number; error?: string };
const random = (id: number, seed: number) => {
  let x = Math.imul(id + 1, 0x45d9f3b) ^ Math.imul(seed + 1, 0x27d4eb2d);
  x = Math.imul(x ^ (x >>> 16), 0x45d9f3b);
  return ((x ^ (x >>> 16)) >>> 0) / 4294967296;
};
export function monochromePalette(color: string): string[] {
  const [h, s, l] = toHsl(color);
  let levels = [l * .25, l * .55, l, l + (1 - l) * .25, l + (1 - l) * .5, l + (1 - l) * .75];
  if (l < .04 || l > .96) levels = [.04, .21, .38, .55, .72, .89];
  return levels.map(level => fromHsl(h, s, level));
}
export function fillPalette(style: FillStyle): string[] {
  return style.paletteId === 'monochrome' ? monochromePalette(style.color)
    : (fillPalettes.find(p => p.id === style.paletteId) ?? fillPalettes[0]).colors;
}
function interpolate(a: string, b: string, t: number) {
  const [sourceHue, s, l] = toHsl(a), [targetHue, ss, ll] = toHsl(b);
  // White/gray have no meaningful hue: fade saturation, not through an arbitrary red.
  const h = s < 1e-8 ? targetHue : sourceHue, hh = ss < 1e-8 ? h : targetHue;
  const delta = ((hh - h + 1.5) % 1) - .5;
  return fromHsl((h + delta * t + 1) % 1, s + (ss - s) * t, l + (ll - l) * t);
}
export function prepareFills(graph: Graph, style: FillStyle, inherited?: PreparedFills): PreparedFills {
  if (style.mode === 'source') {
    if (!graph.sourceFills) throw new Error('This older export has no original fill colors. Export again from Heisenberg, or choose a fill palette.');
    return { paints: graph.faces.map((_, i) => graph.sourceFills![i] ?? { color: '#000000', opacity: 0 }), conflicts: 0 };
  }
  if (style.mode === 'inherit' && inherited) {
    return { paints: graph.faces.map((_, id) => inherited.paints[graph.faceParents?.[id] ?? 0] ?? { color: style.color }), conflicts: 0, error: inherited.error };
  }
  const palette = fillPalette(style);
  const colors = style.mode === 'single' ? graph.faces.map(() => style.color)
    : colorFaces(graph, style.assignment, palette, style.colorSeed);
  let conflicts = 0;
  if (style.mode !== 'single' && style.assignment === 'adjacent') {
    faceAdjacency(graph).forEach((neighbors, id) => {
      for (const other of neighbors) if (other > id && colors[other] === colors[id]) conflicts++;
    });
  }
  const paints = graph.faces.map((face, id): FillPaint => {
    const color = colors[id];
    if (style.mode !== 'gradient') return { color };
    const p = palette.indexOf(color);
    const end = palette[(p + 1 + palette.length) % palette.length];
    const angle = style.direction === 'random' ? random(id, style.directionSeed) * Math.PI * 2
      : style.direction === 'vertical' ? Math.PI / 2 : style.direction === 'diagonal' ? Math.PI / 4
      : style.direction === 'diagonal-up' ? -Math.PI / 4 : 0;
    const points = face.map(v => graph.vertices[v]);
    const minX = Math.min(...points.map(v => v.x)), maxX = Math.max(...points.map(v => v.x));
    const minY = Math.min(...points.map(v => v.y)), maxY = Math.max(...points.map(v => v.y));
    const cx = (minX + maxX) / 2, cy = (minY + maxY) / 2, dx = Math.cos(angle), dy = Math.sin(angle);
    const extent = Math.max(1e-6, (Math.abs(dx) * (maxX - minX) + Math.abs(dy) * (maxY - minY)) / 2);
    return { color, gradient: {
      x1: cx - dx * extent, y1: cy - dy * extent, x2: cx + dx * extent, y2: cy + dy * extent,
      stops: [0, .25, .5, .75, 1].map(t => interpolate(color, end, t * style.strength)),
    } };
  });
  return { paints, conflicts };
}
export function safePrepareFills(graph: Graph | null, style: FillStyle, inherited?: PreparedFills): PreparedFills {
  if (!graph) return { paints: [], conflicts: 0 };
  try { return prepareFills(graph, style, inherited); }
  catch (error) { return { paints: [], conflicts: 0, error: `Fill coloring failed: ${(error as Error).message}` }; }
}
