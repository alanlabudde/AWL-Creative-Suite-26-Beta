import { type Quat, quatNormalize } from '@/lib/quaternion';
import {
  type PerlinColorway,
  type SpectreBlendMode,
  type SpectrePaletteMode,
} from '@/spectre-palette';

export type SpectreGeometryMode =
  | 'spectre'
  | 'biprism'
  | 'waffle'
  | 'stack'
  | 'registered'
  | 'rhombic'
  | 'plastic'
  | 'sqrt-chi'
  | 'miki-supergolden'
  | 'silver-chair-a'
  | 'silver-chair-b'
  | 'twin-peaks'
  | 'hilbert'
  | 'krinkle';

export type SpectreCameraMode = 'orbit' | 'fly';
export type SpectreInteractionMode = 'cluster' | 'camera';

export type SpectreKeyframe = {
  name: string;
  geometryMode: SpectreGeometryMode;
  biprismRadius: number;
  biprismLayerCount: number;
  visibleBiprismCount: number;
  visibleRhombicCellCount: number;
  rhombicClusterLayers: number;
  showRhombicLattice: boolean;
  showRhombicVoronoiGrid: boolean;
  rhombicVoronoiColor: string;
  rhombicVoronoiOpacity: number;
  rhombicVoronoiNodeSize: number;
  rhombicVoronoiStrutWidth: number;
  rhombicFaceOpacity: number;
  rhombicStrutsOnly: boolean;
  biprismColorMode: 'surface' | 'tile';
  rotationDeg: number;
  clusterOrientation: Quat;
  clusterPosition: [number, number, number];
  patchLevel: number;
  zoom: number;
  cameraTravel: number;
  cameraPosition: [number, number, number];
  cameraMode: SpectreCameraMode;
  interactionMode: SpectreInteractionMode;
  telephotoOptical: number;
  panX: number;
  panY: number;
  cameraOrientation: Quat;
  projection: number;
  lineWidth: number;
  knockoutOutline: number;
  knockoutOutlineColor?: string;
  showVertices: boolean;
  showLabels: boolean;
  lineColor: string;
  backgroundColor: string;
  paletteMode: SpectrePaletteMode;
  paletteColors: string[];
  perlinColorway?: PerlinColorway;
  paletteOpacity: number;
  paletteVividness: number;
  blendMode: SpectreBlendMode;
  lineOpacity: number;
  atmosphere: number;
  focusDepth: number;
  focusWidth: number;
  focusEffect: number;
  extruded: boolean;
  extrusionDepth: number;
};

export type SpectreCameraPathState = Pick<
  SpectreKeyframe,
  | 'zoom'
  | 'cameraTravel'
  | 'cameraPosition'
  | 'telephotoOptical'
  | 'panX'
  | 'panY'
  | 'cameraOrientation'
  | 'projection'
  | 'clusterOrientation'
  | 'clusterPosition'
>;

function clamp01(value: number) {
  return Math.max(0, Math.min(1, value));
}

function mixNumber(a: number, b: number, amount: number) {
  return a + (b - a) * amount;
}

function discrete<T>(a: T, b: T, amount: number) {
  return amount < 0.5 ? a : b;
}

function hexToRgb(hex: string): [number, number, number] {
  const clean = hex.replace('#', '').trim();
  const expanded = clean.length === 3
    ? clean.split('').map(char => `${char}${char}`).join('')
    : clean;
  const value = Number.parseInt(expanded, 16);
  return Number.isFinite(value)
    ? [(value >> 16) & 255, (value >> 8) & 255, value & 255]
    : [128, 128, 128];
}

function rgbToHex(rgb: [number, number, number]) {
  return `#${rgb.map(channel => Math.round(Math.max(0, Math.min(255, channel))).toString(16).padStart(2, '0')).join('')}`;
}

function mixColor(a: string, b: string, amount: number) {
  const first = hexToRgb(a);
  const second = hexToRgb(b);
  return rgbToHex([
    mixNumber(first[0], second[0], amount),
    mixNumber(first[1], second[1], amount),
    mixNumber(first[2], second[2], amount),
  ]);
}

function mixColorArray(a: string[], b: string[], amount: number) {
  const length = Math.max(a.length, b.length);
  return Array.from({ length }, (_, index) => mixColor(
    a[index] ?? a[a.length - 1] ?? '#808080',
    b[index] ?? b[b.length - 1] ?? '#808080',
    amount,
  ));
}

function slerpQuat(a: Quat, b: Quat, amount: number): Quat {
  let bx = b.x;
  let by = b.y;
  let bz = b.z;
  let bw = b.w;
  let dot = a.x * bx + a.y * by + a.z * bz + a.w * bw;

  if (dot < 0) {
    dot = -dot;
    bx = -bx;
    by = -by;
    bz = -bz;
    bw = -bw;
  }

  if (dot > 0.9995) {
    return quatNormalize({
      x: mixNumber(a.x, bx, amount),
      y: mixNumber(a.y, by, amount),
      z: mixNumber(a.z, bz, amount),
      w: mixNumber(a.w, bw, amount),
    });
  }

  const theta = Math.acos(Math.max(-1, Math.min(1, dot)));
  const sinTheta = Math.sin(theta);
  const firstWeight = Math.sin((1 - amount) * theta) / sinTheta;
  const secondWeight = Math.sin(amount * theta) / sinTheta;
  return quatNormalize({
    x: a.x * firstWeight + bx * secondWeight,
    y: a.y * firstWeight + by * secondWeight,
    z: a.z * firstWeight + bz * secondWeight,
    w: a.w * firstWeight + bw * secondWeight,
  });
}

export function cloneSpectreKeyframe(frame: SpectreKeyframe): SpectreKeyframe {
  return {
    ...frame,
    clusterOrientation: { ...frame.clusterOrientation },
    clusterPosition: [...frame.clusterPosition] as [number, number, number],
    cameraPosition: [...frame.cameraPosition] as [number, number, number],
    cameraOrientation: { ...frame.cameraOrientation },
    paletteColors: [...frame.paletteColors],
  };
}

export function interpolateSpectreKeyframes(
  first: SpectreKeyframe,
  second: SpectreKeyframe,
  amount: number,
): SpectreKeyframe {
  const t = clamp01(amount);
  return {
    name: t < 0.5 ? first.name : second.name,
    geometryMode: discrete(first.geometryMode, second.geometryMode, t),
    biprismRadius: mixNumber(first.biprismRadius, second.biprismRadius, t),
    biprismLayerCount: Math.round(mixNumber(first.biprismLayerCount, second.biprismLayerCount, t)),
    visibleBiprismCount: Math.round(mixNumber(first.visibleBiprismCount, second.visibleBiprismCount, t)),
    visibleRhombicCellCount: Math.round(mixNumber(first.visibleRhombicCellCount, second.visibleRhombicCellCount, t)),
    rhombicClusterLayers: Math.round(mixNumber(first.rhombicClusterLayers, second.rhombicClusterLayers, t)),
    showRhombicLattice: discrete(first.showRhombicLattice, second.showRhombicLattice, t),
    showRhombicVoronoiGrid: discrete(first.showRhombicVoronoiGrid, second.showRhombicVoronoiGrid, t),
    rhombicVoronoiColor: mixColor(first.rhombicVoronoiColor, second.rhombicVoronoiColor, t),
    rhombicVoronoiOpacity: mixNumber(first.rhombicVoronoiOpacity, second.rhombicVoronoiOpacity, t),
    rhombicVoronoiNodeSize: mixNumber(first.rhombicVoronoiNodeSize, second.rhombicVoronoiNodeSize, t),
    rhombicVoronoiStrutWidth: mixNumber(first.rhombicVoronoiStrutWidth, second.rhombicVoronoiStrutWidth, t),
    rhombicFaceOpacity: mixNumber(first.rhombicFaceOpacity, second.rhombicFaceOpacity, t),
    rhombicStrutsOnly: discrete(first.rhombicStrutsOnly, second.rhombicStrutsOnly, t),
    biprismColorMode: discrete(first.biprismColorMode, second.biprismColorMode, t),
    rotationDeg: mixNumber(first.rotationDeg, second.rotationDeg, t),
    clusterOrientation: slerpQuat(first.clusterOrientation, second.clusterOrientation, t),
    clusterPosition: [
      mixNumber(first.clusterPosition[0], second.clusterPosition[0], t),
      mixNumber(first.clusterPosition[1], second.clusterPosition[1], t),
      mixNumber(first.clusterPosition[2], second.clusterPosition[2], t),
    ],
    patchLevel: Math.round(mixNumber(first.patchLevel, second.patchLevel, t)),
    zoom: mixNumber(first.zoom, second.zoom, t),
    cameraTravel: mixNumber(first.cameraTravel, second.cameraTravel, t),
    cameraPosition: [
      mixNumber(first.cameraPosition[0], second.cameraPosition[0], t),
      mixNumber(first.cameraPosition[1], second.cameraPosition[1], t),
      mixNumber(first.cameraPosition[2], second.cameraPosition[2], t),
    ],
    cameraMode: discrete(first.cameraMode, second.cameraMode, t),
    interactionMode: discrete(first.interactionMode, second.interactionMode, t),
    telephotoOptical: mixNumber(first.telephotoOptical, second.telephotoOptical, t),
    panX: mixNumber(first.panX, second.panX, t),
    panY: mixNumber(first.panY, second.panY, t),
    cameraOrientation: slerpQuat(first.cameraOrientation, second.cameraOrientation, t),
    projection: mixNumber(first.projection, second.projection, t),
    lineWidth: mixNumber(first.lineWidth, second.lineWidth, t),
    knockoutOutline: mixNumber(first.knockoutOutline, second.knockoutOutline, t),
    knockoutOutlineColor: mixColor(
      first.knockoutOutlineColor ?? '#ffffff',
      second.knockoutOutlineColor ?? '#ffffff',
      t,
    ),
    showVertices: discrete(first.showVertices, second.showVertices, t),
    showLabels: discrete(first.showLabels, second.showLabels, t),
    lineColor: mixColor(first.lineColor, second.lineColor, t),
    backgroundColor: mixColor(first.backgroundColor, second.backgroundColor, t),
    paletteMode: discrete(first.paletteMode, second.paletteMode, t),
    paletteColors: mixColorArray(first.paletteColors, second.paletteColors, t),
    perlinColorway: discrete(first.perlinColorway ?? 'organic', second.perlinColorway ?? 'organic', t),
    paletteOpacity: mixNumber(first.paletteOpacity, second.paletteOpacity, t),
    paletteVividness: mixNumber(first.paletteVividness, second.paletteVividness, t),
    blendMode: discrete(first.blendMode, second.blendMode, t),
    lineOpacity: mixNumber(first.lineOpacity, second.lineOpacity, t),
    atmosphere: mixNumber(first.atmosphere, second.atmosphere, t),
    focusDepth: mixNumber(first.focusDepth, second.focusDepth, t),
    focusWidth: mixNumber(first.focusWidth, second.focusWidth, t),
    focusEffect: mixNumber(first.focusEffect, second.focusEffect, t),
    extruded: discrete(first.extruded, second.extruded, t),
    extrusionDepth: mixNumber(first.extrusionDepth, second.extrusionDepth, t),
  };
}

export function interpolateSpectreCameraPath(
  first: SpectreKeyframe,
  second: SpectreKeyframe,
  amount: number,
): SpectreCameraPathState {
  const t = clamp01(amount);
  return {
    zoom: mixNumber(first.zoom, second.zoom, t),
    cameraTravel: mixNumber(first.cameraTravel, second.cameraTravel, t),
    cameraPosition: [
      mixNumber(first.cameraPosition[0], second.cameraPosition[0], t),
      mixNumber(first.cameraPosition[1], second.cameraPosition[1], t),
      mixNumber(first.cameraPosition[2], second.cameraPosition[2], t),
    ],
    telephotoOptical: mixNumber(first.telephotoOptical, second.telephotoOptical, t),
    panX: mixNumber(first.panX, second.panX, t),
    panY: mixNumber(first.panY, second.panY, t),
    cameraOrientation: slerpQuat(first.cameraOrientation, second.cameraOrientation, t),
    projection: mixNumber(first.projection, second.projection, t),
    clusterOrientation: slerpQuat(first.clusterOrientation, second.clusterOrientation, t),
    clusterPosition: [
      mixNumber(first.clusterPosition[0], second.clusterPosition[0], t),
      mixNumber(first.clusterPosition[1], second.clusterPosition[1], t),
      mixNumber(first.clusterPosition[2], second.clusterPosition[2], t),
    ],
  };
}