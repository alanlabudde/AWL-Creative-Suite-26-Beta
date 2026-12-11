import { perlinNoiseValue, type PerlinNoiseSettings } from '@/spectre-palette';
import {
  getVerifiedKrinkleArmIndex,
  type KrinkleInfo,
  type KrinklePoint,
  type KrinkleTileRecord,
} from './krinkle-tiling-core';

export type KrinkleColorStructure =
  | 'spiralArms'
  | 'verifiedArms'
  | 'spiralGradient'
  | 'armAndRing'
  | 'hierarchical'
  | 'rings'
  | 'copies'
  | 'lattice'
  | 'wedges'
  | 'single';
export type KrinkleSpiralSource = 'publishedCount' | 'experimental';
export type KrinkleSpiralDirection = 'counterclockwise' | 'clockwise' | 'crossed';

export const KRINKLE_COLOR_STRUCTURES: Array<{ value: KrinkleColorStructure; label: string }> = [
  { value: 'verifiedArms', label: 'Verified fan arms' },
  { value: 'spiralArms', label: 'Spiral field bands · visual' },
  { value: 'spiralGradient', label: 'Continuous spiral field' },
  { value: 'armAndRing', label: 'Spiral field × rings' },
  { value: 'hierarchical', label: 'Visual hierarchy · copy → arm → ring' },
  { value: 'rings', label: 'Radial rings' },
  { value: 'copies', label: 'Fan copies' },
  { value: 'lattice', label: 'Lattice rows and columns' },
  { value: 'wedges', label: 'Wedges · optional' },
  { value: 'single', label: 'One color' },
];

export type KrinkleColorInput = {
  tile: KrinkleTileRecord;
  info: KrinkleInfo;
  structure: KrinkleColorStructure;
  colors: readonly string[];
  perlin?: PerlinNoiseSettings;
  perlinEnabled?: boolean;
  spiralTightness?: number;
  spiralSource?: KrinkleSpiralSource;
  spiralDirection?: KrinkleSpiralDirection;
  spiralArmCount?: number;
};

function positiveModulo(value: number, divisor: number) {
  return ((value % divisor) + divisor) % divisor;
}

function parseHex(color: string): [number, number, number] {
  const clean = color.replace('#', '');
  const expanded = clean.length === 3 ? clean.split('').map(char => char + char).join('') : clean;
  const value = Number.parseInt(expanded, 16);
  return Number.isFinite(value)
    ? [(value >> 16) & 255, (value >> 8) & 255, value & 255]
    : [148, 163, 184];
}

function channelsToHex([r, g, b]: [number, number, number]) {
  return `#${[r, g, b].map(value => Math.max(0, Math.min(255, Math.round(value))).toString(16).padStart(2, '0')).join('')}`;
}

function interpolatePalette(colors: readonly string[], phase: number) {
  if (colors.length <= 1) return colors[0] ?? '#94a3b8';
  const wrapped = positiveModulo(phase, 1);
  const position = wrapped * colors.length;
  const index = Math.floor(position) % colors.length;
  const mix = position - Math.floor(position);
  const first = parseHex(colors[index]);
  const second = parseHex(colors[(index + 1) % colors.length]);
  return channelsToHex([
    first[0] + (second[0] - first[0]) * mix,
    first[1] + (second[1] - first[1]) * mix,
    first[2] + (second[2] - first[2]) * mix,
  ]);
}

function samplePalette(colors: readonly string[], value: number) {
  if (colors.length <= 1) return colors[0] ?? '#94a3b8';
  const position = Math.max(0, Math.min(1, value)) * (colors.length - 1);
  const index = Math.min(colors.length - 2, Math.floor(position));
  const mix = position - index;
  const first = parseHex(colors[index]);
  const second = parseHex(colors[index + 1]);
  return channelsToHex([
    first[0] + (second[0] - first[0]) * mix,
    first[1] + (second[1] - first[1]) * mix,
    first[2] + (second[2] - first[2]) * mix,
  ]);
}

/**
 * A repeatable logarithmic spiral field over the actual tile centers. Unlike
 * wedge coloring, its phase is computed in source-plane coordinates, so a
 * color band continues across wedge seams and remains fixed while panning.
 * It is an artistic color field, not a claim about an individual tile's arm.
 */
export function krinkleSpiralPhase(
  tile: KrinkleTileRecord,
  info: KrinkleInfo,
  tightness = 0.38,
  direction: KrinkleSpiralDirection = 'counterclockwise',
) {
  const dx = tile.center.x - info.center.x;
  const dy = tile.center.y - info.center.y;
  const radial = Math.log1p(Math.hypot(dx, dy) / Math.max(info.tileLength, 1e-9));
  const angle = Math.atan2(dy, dx) / (2 * Math.PI);
  const pitch = 0.12 + Math.max(0, Math.min(1, tightness)) * (0.22 + info.m / Math.max(1, info.k) * 0.42);
  if (direction === 'clockwise') return -angle - radial * pitch;
  if (direction === 'crossed') {
    // A deliberately synthetic, counter-rotating field; it is not a Krinkle
    // substitution invariant or a claim about the tile adjacency graph.
    return Math.sin(angle * Math.PI * 4) * 0.5 - radial * pitch;
  }
  return angle - radial * pitch;
}

function colorFromIndex(colors: readonly string[], index: number) {
  if (!colors.length) return '#64748b';
  return colors[positiveModulo(index, colors.length)];
}

function ringIndex(tile: KrinkleTileRecord, info: KrinkleInfo) {
  const radius = Math.hypot(tile.center.x - info.center.x, tile.center.y - info.center.y);
  return Math.floor(Math.log1p(radius / Math.max(info.tileLength, 1e-9)) * 3.2);
}

export function getKrinkleTileColor({
  tile,
  info,
  structure,
  colors,
  perlin,
  perlinEnabled = false,
  spiralTightness = 0.38,
  spiralSource = 'publishedCount',
  spiralDirection = 'counterclockwise',
  spiralArmCount = 8,
}: KrinkleColorInput) {
  if (!colors.length) return '#64748b';
  const phase = krinkleSpiralPhase(tile, info, spiralTightness, spiralDirection);
  const publishedArms = info.armCounts
    ? info.armCounts.counterclockwise + info.armCounts.clockwise
    : Math.max(2, info.t);
  const armCount = spiralSource === 'experimental'
    ? Math.max(2, Math.min(32, Math.round(spiralArmCount)))
    : publishedArms;
  const arm = Math.floor(positiveModulo(phase, 1) * armCount);
  const ring = ringIndex(tile, info);
  let group = 0;
  let base: string | undefined;
  switch (structure) {
    case 'spiralArms':
      group = arm;
      break;
    case 'verifiedArms':
      // Exact fan-turn lineage is used only for the supported published
      // construction. Other arrangements retain the visual field bands.
      group = getVerifiedKrinkleArmIndex(tile, info) ?? arm;
      break;
    case 'spiralGradient':
      base = interpolatePalette(colors, phase * armCount);
      break;
    case 'armAndRing':
      group = arm + ring * armCount;
      break;
    case 'hierarchical': {
      // This is a visible hierarchy over existing tile metadata:
      // fan copy (parent-like grouping) → spiral band → radial ring.
      // It is intentionally not described as recursive ancestry.
      const copyColor = parseHex(colorFromIndex(colors, tile.copy));
      const armColor = parseHex(colorFromIndex(colors, tile.copy + arm + 1));
      const ringColor = parseHex(colorFromIndex(colors, tile.copy + arm + ring + 2));
      const armMix = copyColor.map((value, index) => value * 0.62 + armColor[index] * 0.38) as [number, number, number];
      base = channelsToHex(armMix.map((value, index) => value * 0.78 + ringColor[index] * 0.22) as [number, number, number]);
      break;
    }
    case 'rings':
      group = ring;
      break;
    case 'copies':
      group = tile.copy;
      break;
    case 'lattice':
      group = positiveModulo(tile.row, 2) + 2 * positiveModulo(tile.column, 2);
      break;
    case 'wedges':
      group = tile.wedge;
      break;
    case 'single':
      group = 0;
      break;
  }
  base ??= colorFromIndex(colors, group);
  if (!perlinEnabled) return base;

  // Keep noise coordinates anchored to the mathematical plane, not to the
  // currently visible tile set. Panning therefore never recolors the image.
  const settings = perlin ?? {
    scale: 3.2, octaves: 4, persistence: 0.52, contrast: 1.15, seed: 17,
  };
  const point: KrinklePoint = {
    x: tile.center.x / Math.max(info.tileLength, 1e-9),
    y: tile.center.y / Math.max(info.tileLength, 1e-9),
  };
  const value = perlinNoiseValue(point.x, point.y, settings);
  return samplePalette([base, ...colors], value);
}
