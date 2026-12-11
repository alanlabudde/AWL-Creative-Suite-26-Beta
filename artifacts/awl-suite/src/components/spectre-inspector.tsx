import { useHeisenbergVectorSource } from './heisenberg-conway-export';
import { projectedGridPacket, type ProjectedPolygon } from '@/lib/conway-way/heisenberg-export';
import React, { useEffect, useMemo, useRef } from 'react';
import { DEFAULT_VERTEX_RING_STYLE, vertexGeometryFromPolygons, type VertexRingStyle, type RingPoint } from '@/vertex-rings';
import { useVertexRingAnalysis } from '@/hooks/use-vertex-ring-analysis';
import { drawVertexRings } from '@/vertex-ring-drawing';
import { quatRotateVector, type Quat } from '@/lib/quaternion';
import {
  fromCenteredSquarePoint,
  getCenteredSquareFrame,
} from '@/lib/geometry-frame';
import {
  SCD_BIPRISM_DEFAULT,
  createSCDWaffleStack,
} from '@/biprism-geometry';
import {
  createSpectrePatch,
  getCentroid,
  getSpectrePatchBounds,
  SPECTRE_PATCH_MIN_ZOOM,
  SPECTRE_PATCH_POLYGON,
  SPECTRE_PATCH_MAX_ZOOM,
  transformSpectreTilePoint,
  type Point2,
  type SpectrePatchTile,
} from '@/spectre-geometry';
import {
  DEFAULT_PERLIN_NOISE_SETTINGS,
  buildSpectrePalette,
  getPerlinNoiseColor,
  getVividSpectreColor,
  type PaletteBounds,
  type PalettePoint,
  type PerlinNoiseSettings,
  type SpectreBlendMode,
  type SpectrePaletteMode,
  spectreBlendSourceColor,
  spectreCompositeOperation,
} from '@/spectre-palette';
import {
  createSpaceFillingScene,
  RHOMBIC_DODECAHEDRON,
  type SpaceFillingLatticeLink,
} from '@/space-filling-solids';
import {
  CONTOUR_OVERLAY_POINT_STRIDE,
  captureVisibleContourSource,
  drawContourOverlay,
  type ContourOverlay,
  type HeisenbergContourSource,
} from '@/pages/contour-helper/contour-overlay';
type SpectreInspectorProps = {
  geometryMode: 'spectre' | 'biprism' | 'waffle' | 'stack' | 'registered' | 'rhombic';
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
  patchLevel: number;
  zoom: number;
  centerViewToken?: number;
  cameraTravel: number;
  telephotoOptical: number;
  cameraPosition: CameraPosition;
  clusterPosition: CameraPosition;
  clusterOrientation: Quat;
  interactionMode: 'cluster' | 'camera';
  panX: number;
  panY: number;
  cameraOrientation: Quat;
  projection: number;
  lineWidth: number;
  knockoutOutline: number;
  knockoutOutlineColor: string;
  showVertices: boolean;
  vertexStyle?: VertexRingStyle;
  showLabels: boolean;
  showHudText: boolean;
  showCrosshair: boolean;
  showAxes: boolean;
  motionTrailAmount: number;
  lineColor: string;
  backgroundColor: string;
  paletteMode: SpectrePaletteMode;
  paletteColors: string[];
  perlinSettings?: PerlinNoiseSettings;
  paletteOpacity: number;
  paletteVividness: number;
  blendMode: SpectreBlendMode;
  lineOpacity: number;
  atmosphere: number;
  focusDepth: number;
  focusWidth: number;
  focusEffect: number;
  contourOverlay?: ContourOverlay | null;
  contourSourceEnabled?: boolean;
  onContourSourceChange?: (source: HeisenbergContourSource | null) => void;
  externalCanvasRef?: React.MutableRefObject<HTMLCanvasElement | null>;
  exportBlobRef?: React.MutableRefObject<(() => Promise<Blob | null>) | null>;
  extruded: boolean;
  extrusionDepth: number;
  onZoomChange: (zoom: number) => void;
  onPanChange: (panX: number, panY: number) => void;
  onCameraDrag: (dx: number, dy: number) => void;
  onClusterDrag: (dx: number, dy: number) => void;
};

type GraphEdge = { a: Point2; b: Point2 };
export type CameraPosition = [number, number, number];
export type ClusterCenter = Point2 & { z: number };
export type ProjectedPoint = Point2 & {
  depthFactor: number;
  z: number;
  viewDepth: number;
  cameraDistance: number;
  cameraDistance3D: number;
  targetDistance3D: number;
  relativeDepth: number;
  visible: boolean;
};

const clampZoom = (zoom: number) => Math.max(SPECTRE_PATCH_MIN_ZOOM, Math.min(SPECTRE_PATCH_MAX_ZOOM, zoom));

function rotateAround(point: Point2, angleRad: number, center: Point2): Point2 {
  const x = point.x - center.x;
  const y = point.y - center.y;
  const c = Math.cos(angleRad);
  const s = Math.sin(angleRad);
  return {
    x: center.x + x * c - y * s,
    y: center.y + x * s + y * c,
  };
}

function midpoint(a: Point2, b: Point2): Point2 {
  return { x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 };
}

function distance(a: Point2, b: Point2) {
  return Math.hypot(a.x - b.x, a.y - b.y);
}

function projectionLabel(projection: number) {
  if (projection < 0.5) return 'ORTHO';
  if (projection < 1.5) return 'NARROW';
  if (projection < 2.5) return 'PERSPECTIVE';
  if (projection < 3.5) return 'WIDE';
  return 'FISHEYE';
}

export function projectPoint3D(
  point: Point2 & { z?: number },
  rotationDeg: number,
  center: Point2,
  scale: number,
  zoom: number,
  panX: number,
  panY: number,
  cameraOrientation: Quat,
  projection: number,
  cameraTravel = 0,
  telephotoOptical = 0,
  cameraPosition: CameraPosition = [0, 0, 18],
  clusterOrientation: Quat = { x: 0, y: 0, z: 0, w: 1 },
  clusterPosition: CameraPosition = [0, 0, 0],
  clusterCenter: ClusterCenter = { x: center.x, y: center.y, z: 0 },
): ProjectedPoint {
  const modelAngle = (rotationDeg * Math.PI) / 180;
  const model = rotateAround(point, modelAngle, center);
  const clusterRelative = quatRotateVector(clusterOrientation, [
    model.x - clusterCenter.x,
    model.y - clusterCenter.y,
    (point.z ?? 0) - clusterCenter.z,
  ]);
  const relativeWorld: [number, number, number] = [
    clusterRelative[0] + clusterPosition[0] - cameraPosition[0],
    clusterRelative[1] + clusterPosition[1] - cameraPosition[1],
    clusterRelative[2] + clusterPosition[2] - cameraPosition[2],
  ];
  let [x, y, z] = quatRotateVector(cameraOrientation, relativeWorld);
  const targetCamera = quatRotateVector(cameraOrientation, [
    clusterPosition[0] - cameraPosition[0],
    clusterPosition[1] - cameraPosition[1],
    clusterPosition[2] - cameraPosition[2],
  ]);

  const projectionAmount = Math.max(0, Math.min(4, projection));
  const perspectiveAmount = projectionAmount <= 0.05
    ? 0
    : Math.min(1, projectionAmount / 2);
  // Camera position is now world-space. Travel is retained as a compatibility
  // fallback for callers, but the supplied position is authoritative.
  const lensDistance = 28 - projectionAmount * 5;
  const targetDepth = -targetCamera[2];
  const fullDepth = -z;
  const cameraDepth = targetDepth * (1 - perspectiveAmount) + fullDepth * perspectiveAmount;
  const nearClip = Math.max(0.35, Math.abs(targetDepth) * 0.08);
  const visible = projectionAmount <= 0.05 || cameraDepth > nearClip;
  const safeDepth = Math.max(nearClip, cameraDepth);
  // This is the former Dolly look, retained as an optical-only adjustment:
  // it changes the visual perspective distance without moving cameraTravel.
  const opticalDistance = Math.max(3.5, lensDistance - telephotoOptical);
  const opticalDepth = Math.max(nearClip, cameraDepth - telephotoOptical);
  const depthFactor = perspectiveAmount === 0 ? 1 : opticalDistance / opticalDepth;
  x *= depthFactor;
  y *= depthFactor;

  const fisheyeAmount = Math.max(0, Math.min(1, projection - 3));
  const normalizedRadius = Math.min(1.4, Math.hypot(x, y) / 12);
  const fisheyeFactor = 1 + fisheyeAmount * 0.85 * normalizedRadius * normalizedRadius;
  x *= fisheyeFactor;
  y *= fisheyeFactor;

  return {
    x: 50 + x * scale * zoom + panX,
    y: 50 - y * scale * zoom + panY,
    depthFactor,
    z,
    viewDepth: cameraDepth,
    cameraDistance: Math.abs(targetDepth),
    cameraDistance3D: Math.hypot(relativeWorld[0], relativeWorld[1], relativeWorld[2]),
    targetDistance3D: Math.hypot(targetCamera[0], targetCamera[1], targetCamera[2]),
    relativeDepth: fullDepth - targetDepth,
    visible,
  };
}

function projectPoint(
  point: Point2,
  rotationDeg: number,
  center: Point2,
  scale: number,
  zoom: number,
  panX: number,
  panY: number,
  cameraOrientation: Quat,
  projection: number,
  cameraTravel = 0,
  telephotoOptical = 0,
  cameraPosition: CameraPosition = [0, 0, 18],
  clusterOrientation: Quat = { x: 0, y: 0, z: 0, w: 1 },
  clusterPosition: CameraPosition = [0, 0, 0],
  clusterCenter: ClusterCenter = { x: center.x, y: center.y, z: 0 },
) {
  return projectPoint3D(
    point,
    rotationDeg,
    center,
    scale,
    zoom,
    panX,
    panY,
    cameraOrientation,
    projection,
    cameraTravel,
    telephotoOptical,
    cameraPosition,
    clusterOrientation,
    clusterPosition,
    clusterCenter,
  );
}

function hexToRgba(hex: string, alpha: number) {
  const clean = hex.replace('#', '');
  const value = clean.length === 3
    ? clean.split('').map(char => char + char).join('')
    : clean;
  const number = Number.parseInt(value, 16);
  if (!Number.isFinite(number)) return `rgba(148,163,184,${alpha})`;
  return `rgba(${(number >> 16) & 255},${(number >> 8) & 255},${number & 255},${alpha})`;
}

function mixHexColors(first: string, second: string, amount: number) {
  const parse = (hex: string) => {
    const clean = hex.replace('#', '');
    const value = Number.parseInt(clean.length === 3
      ? clean.split('').map(char => char + char).join('')
      : clean, 16);
    return Number.isFinite(value)
      ? { r: (value >> 16) & 255, g: (value >> 8) & 255, b: value & 255 }
      : { r: 148, g: 163, b: 184 };
  };
  const a = parse(first);
  const b = parse(second);
  const t = Math.max(0, Math.min(1, amount));
  const channel = (start: number, end: number) => Math.round(start + (end - start) * t).toString(16).padStart(2, '0');
  return `#${channel(a.r, b.r)}${channel(a.g, b.g)}${channel(a.b, b.b)}`;
}

function atmosphericFade(points: ProjectedPoint[], strength: number) {
  if (points.length === 0) return 0;
  const viewDepth = points.reduce((sum, point) => sum + point.viewDepth, 0) / points.length;
  const targetDepth = points.reduce((sum, point) => sum + point.cameraDistance, 0) / points.length;
  // Atmosphere follows camera-space depth, not radial distance from the patch
  // centre. This keeps the fade aligned with the camera's view direction.
  const fadeRange = Math.max(1, targetDepth * 0.7);
  const normalized = Math.max(0, Math.min(1, (viewDepth - targetDepth) / fadeRange));
  const smooth = normalized * normalized * (3 - 2 * normalized);
  return smooth * Math.max(0, Math.min(1, strength));
}

function depthBandBlur(points: ProjectedPoint[], focusDepth: number, focusWidth: number) {
  if (points.length === 0) return 0;
  const radialDistance = points.reduce(
    (sum, point) => sum + point.cameraDistance3D,
    0,
  ) / points.length;
  const targetDistance = points.reduce(
    (sum, point) => sum + point.targetDistance3D,
    0,
  ) / points.length;
  const sphereScale = Math.max(1, targetDistance, radialDistance * 0.82);
  // Focus is a spherical shell centred on the moving camera:
  // 0 = farther shell, 0.5 = scene-centred shell, 1 = near shell.
  const focusRadius = sphereScale * (1.5 - Math.max(0, Math.min(1, focusDepth)));
  const halfBand = Math.max(0.08, sphereScale * Math.max(0.05, Math.min(1, focusWidth)) * 0.5);
  const distanceOutsideBand = Math.max(0, Math.abs(radialDistance - focusRadius) - halfBand);
  return Math.max(0, Math.min(1, distanceOutsideBand / Math.max(0.25, sphereScale)));
}

function depthStrutWidthFactor(points: ProjectedPoint[], projection: number) {
  if (projection <= 0.05 || points.length === 0) return 1;
  const meanDepthFactor = points.reduce((sum, point) => sum + point.depthFactor, 0) / points.length;
  return Math.max(0.22, Math.min(6.5, Math.pow(Math.max(0.01, meanDepthFactor), 2.2)));
}

function strokePathWithKnockout(
  context: CanvasRenderingContext2D,
  color: string,
  width: number,
  alpha: number,
  knockoutOutline: number,
  knockoutOutlineColor: string,
  blendMode: SpectreBlendMode = 'source-over',
) {
  context.lineCap = 'round';
  context.lineJoin = 'round';
  if (knockoutOutline > 0) {
    context.strokeStyle = spectreBlendSourceColor(knockoutOutlineColor, blendMode);
    context.globalAlpha = Math.max(0, Math.min(1, alpha));
    context.lineWidth = width + knockoutOutline * 2;
    context.stroke();
  }
  context.strokeStyle = spectreBlendSourceColor(color, blendMode);
  context.globalAlpha = Math.max(0, Math.min(1, alpha));
  context.lineWidth = width;
  context.stroke();
  context.globalAlpha = 1;
}

function deterministicTileColor(layer: number, u: number, v: number, vividness: number) {
  const key = `${layer}:${u}:${v}`;
  let hash = 2166136261;
  for (let index = 0; index < key.length; index += 1) {
    hash ^= key.charCodeAt(index);
    hash = Math.imul(hash, 16777619);
  }
  const unsigned = hash >>> 0;
  const hue = unsigned % 360;
  const saturation = 68 + ((unsigned >>> 8) % 24);
  const lightness = 48 + ((unsigned >>> 16) % 15);
  const chroma = (1 - Math.abs((2 * lightness) / 100 - 1)) * saturation / 100;
  const section = hue / 60;
  const second = chroma * (1 - Math.abs((section % 2) - 1));
  const offset = lightness / 100 - chroma / 2;
  const [red, green, blue] = section < 1
    ? [chroma, second, 0]
    : section < 2
      ? [second, chroma, 0]
      : section < 3
        ? [0, chroma, second]
        : section < 4
          ? [0, second, chroma]
          : section < 5
            ? [second, 0, chroma]
            : [chroma, 0, second];
  const channel = (value: number) => Math.round((value + offset) * 255)
    .toString(16)
    .padStart(2, '0');
  return getVividSpectreColor(`#${channel(red)}${channel(green)}${channel(blue)}`, vividness);
}

function transformedTilePoints(
  tile: SpectrePatchTile,
  rotationDeg: number,
  center: Point2,
  scale: number,
  zoom: number,
  panX: number,
  panY: number,
  cameraOrientation: Quat,
  projection: number,
  cameraTravel = 0,
  telephotoOptical = 0,
  cameraPosition: CameraPosition = [0, 0, 18],
  clusterOrientation: Quat = { x: 0, y: 0, z: 0, w: 1 },
  clusterPosition: CameraPosition = [0, 0, 0],
  clusterCenter: ClusterCenter = { x: center.x, y: center.y, z: 0 },
) {
  return SPECTRE_PATCH_POLYGON.map(point => projectPoint(
    transformSpectreTilePoint(tile, point),
    rotationDeg,
    center,
    scale,
    zoom,
    panX,
    panY,
    cameraOrientation,
    projection,
    cameraTravel,
    telephotoOptical,
    cameraPosition,
    clusterOrientation,
    clusterPosition,
    clusterCenter,
  ));
}

function transformedTilePoints3D(
  tile: SpectrePatchTile,
  z: number,
  rotationDeg: number,
  center: Point2,
  scale: number,
  zoom: number,
  panX: number,
  panY: number,
  cameraOrientation: Quat,
  projection: number,
  cameraTravel = 0,
  telephotoOptical = 0,
  cameraPosition: CameraPosition = [0, 0, 18],
  clusterOrientation: Quat = { x: 0, y: 0, z: 0, w: 1 },
  clusterPosition: CameraPosition = [0, 0, 0],
  clusterCenter: ClusterCenter = { x: center.x, y: center.y, z: 0 },
) {
  return SPECTRE_PATCH_POLYGON.map(point => projectPoint3D(
    { ...transformSpectreTilePoint(tile, point), z },
    rotationDeg,
    center,
    scale,
    zoom,
    panX,
    panY,
    cameraOrientation,
    projection,
    cameraTravel,
    telephotoOptical,
    cameraPosition,
    clusterOrientation,
    clusterPosition,
    clusterCenter,
  ));
}

export function SpectreInspector({
  geometryMode,
  biprismRadius,
  biprismLayerCount,
  visibleBiprismCount,
  visibleRhombicCellCount,
  rhombicClusterLayers,
  showRhombicLattice,
  showRhombicVoronoiGrid,
  rhombicVoronoiColor,
  rhombicVoronoiOpacity,
  rhombicVoronoiNodeSize,
  rhombicVoronoiStrutWidth,
  rhombicFaceOpacity,
  rhombicStrutsOnly,
  biprismColorMode,
  rotationDeg,
  patchLevel,
  zoom,
  centerViewToken,
  cameraTravel,
  telephotoOptical,
  cameraPosition,
  clusterPosition,
  clusterOrientation,
  interactionMode,
  panX,
  panY,
  cameraOrientation,
  projection,
  lineWidth,
  knockoutOutline,
  knockoutOutlineColor,
  showVertices,
  vertexStyle = DEFAULT_VERTEX_RING_STYLE,
  showLabels,
  showHudText,
  showCrosshair,
  showAxes,
  motionTrailAmount,
  lineColor,
  backgroundColor,
  paletteMode,
  paletteColors,
  perlinSettings = DEFAULT_PERLIN_NOISE_SETTINGS,
  paletteOpacity,
  paletteVividness,
  blendMode,
  lineOpacity,
  atmosphere,
  focusDepth,
  focusWidth,
  focusEffect,
  contourOverlay,
  contourSourceEnabled = false,
  onContourSourceChange,
  externalCanvasRef,
  exportBlobRef,
  extruded,
  extrusionDepth,
  onZoomChange,
  onPanChange,
  onCameraDrag,
  onClusterDrag,
}: SpectreInspectorProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const vectorCapture = useHeisenbergVectorSource();
  const contourCaptureRef = useRef<(() => HeisenbergContourSource) | null>(null);
  const pointersRef = useRef(new Map<number, Point2>());
  const blurLayersRef = useRef<Array<{ canvas: HTMLCanvasElement; ctx: CanvasRenderingContext2D }>>([]);
  const motionTrailLayersRef = useRef<HTMLCanvasElement[]>([]);
  const exportCleanRef = useRef(false);
  const redrawRef = useRef<(() => void) | null>(null);
  const gestureRef = useRef<{
    kind: 'orbit' | 'pan' | 'twoFinger';
    startX: number;
    startY: number;
    startPanX: number;
    startPanY: number;
    startZoom: number;
    startDistance?: number;
    startMidpoint?: Point2;
  } | null>(null);

  const patch = useMemo(() => {
    const tiles = createSpectrePatch(patchLevel);
    const focusTiles = createSpectrePatch(1);
    return {
      tiles,
      bounds: getSpectrePatchBounds(tiles),
      focusBounds: getSpectrePatchBounds(focusTiles),
      centroid: getCentroid(SPECTRE_PATCH_POLYGON),
    };
  }, [patchLevel]);
  useEffect(() => {
    if (!contourSourceEnabled || !onContourSourceChange || geometryMode !== 'spectre') return;
    onContourSourceChange({
      sourceLabel: `Spectre tiles · L${patchLevel}`,
      captureVisible: () => contourCaptureRef.current?.() ?? null,
      polygons: patch.tiles.map(tile => ({
        id: tile.id,
        vertices: SPECTRE_PATCH_POLYGON.map(point => transformSpectreTilePoint(tile, point)),
      })),
    });
  }, [contourSourceEnabled, geometryMode, onContourSourceChange, patch.tiles, patchLevel]);

  const focusCenter = {
    x: (patch.focusBounds.minX + patch.focusBounds.maxX) / 2,
    y: (patch.focusBounds.minY + patch.focusBounds.maxY) / 2,
  };
  const patchCenter = {
    x: (patch.bounds.minX + patch.bounds.maxX) / 2,
    y: (patch.bounds.minY + patch.bounds.maxY) / 2,
  };
  const biprismScene = useMemo(() => createSCDWaffleStack({
    radius: geometryMode === 'registered' ? 3 : geometryMode === 'biprism' ? 0 : biprismRadius,
    layerCount: geometryMode === 'registered' ? 7 : geometryMode === 'stack' ? biprismLayerCount : 1,
  }), [biprismLayerCount, biprismRadius, geometryMode]);
  const rhombicScene = useMemo(
    () => createSpaceFillingScene('rhombic-dodecahedron', { layers: rhombicClusterLayers }),
    [rhombicClusterLayers],
  );
  const visibleRhombicCells = useMemo(
    () => rhombicScene.cells.slice(
      0,
      Math.max(1, Math.min(rhombicScene.cells.length, visibleRhombicCellCount)),
    ),
    [rhombicScene, visibleRhombicCellCount],
  );
  const visibleBiprismInstances = useMemo(() => {
    const ordered = [...biprismScene.instances].sort((first, second) => {
      if (first.layer !== second.layer) return first.layer - second.layer;
      const firstDistance = Math.abs(first.u) + Math.abs(first.v);
      const secondDistance = Math.abs(second.u) + Math.abs(second.v);
      if (firstDistance !== secondDistance) return firstDistance - secondDistance;
      const firstAngle = Math.atan2(first.v, first.u);
      const secondAngle = Math.atan2(second.v, second.u);
      if (firstAngle !== secondAngle) return firstAngle - secondAngle;
      if (first.u !== second.u) return first.u - second.u;
      return first.v - second.v;
    });
    return ordered.slice(0, Math.max(1, Math.min(ordered.length, visibleBiprismCount)));
  }, [biprismScene, visibleBiprismCount]);
  const biprismBounds = biprismScene.bounds;
  const rhombicBounds = rhombicScene.bounds;
  const biprismCenter = {
    x: (biprismBounds.minX + biprismBounds.maxX) / 2,
    y: (biprismBounds.minY + biprismBounds.maxY) / 2,
  };
  const rhombicCenter = {
    x: (rhombicBounds.minX + rhombicBounds.maxX) / 2,
    y: (rhombicBounds.minY + rhombicBounds.maxY) / 2,
  };
  const clusterCenter: ClusterCenter = geometryMode === 'spectre'
    ? { ...patchCenter, z: 0 }
    : geometryMode === 'rhombic'
      ? { ...rhombicCenter, z: (rhombicBounds.minZ + rhombicBounds.maxZ) / 2 }
      : { ...biprismCenter, z: (biprismBounds.minZ + biprismBounds.maxZ) / 2 };
  const fitBounds = geometryMode === 'spectre'
    ? patch.bounds
    : geometryMode === 'rhombic'
      ? rhombicBounds
      : biprismBounds;
  const depthSpan = geometryMode === 'spectre'
    ? 0
    : geometryMode === 'rhombic'
      ? rhombicBounds.maxZ - rhombicBounds.minZ
      : biprismBounds.maxZ - biprismBounds.minZ;
  const fitScale = Math.min(
    74 / Math.max(fitBounds.maxX - fitBounds.minX, depthSpan * 0.7),
    74 / Math.max(fitBounds.maxY - fitBounds.minY, depthSpan * 0.7),
  );
  const tileColors = useMemo(
    () => buildSpectrePalette(patch.tiles, paletteMode, paletteColors, rotationDeg, perlinSettings),
    [paletteColors, paletteMode, patch.tiles, perlinSettings, rotationDeg],
  );

  const graph = useMemo(() => {
    const vertices = new Map<string, Point2>();
    const edges = new Map<string, GraphEdge>();
    const keyFor = (point: Point2) => `${Math.round(point.x * 100000)},${Math.round(point.y * 100000)}`;
    const edgeKeyFor = (a: Point2, b: Point2) => {
      const first = keyFor(a);
      const second = keyFor(b);
      return first < second ? `${first}|${second}` : `${second}|${first}`;
    };

    patch.tiles.forEach(tile => {
      const points = SPECTRE_PATCH_POLYGON.map(point => transformSpectreTilePoint(tile, point));
      points.forEach(point => vertices.set(keyFor(point), point));
      points.forEach((point, index) => {
        const next = points[(index + 1) % points.length];
        const key = edgeKeyFor(point, next);
        if (!edges.has(key)) edges.set(key, { a: point, b: next });
      });
    });

    return { edges: Array.from(edges.values()), vertices: Array.from(vertices.values()) };
  }, [patch.tiles]);

  const vertexOverlayActive = showVertices || vertexStyle.secondaryVertices || vertexStyle.rings;
  const vertexGeometry = useMemo(() => {
    if (!vertexOverlayActive) return vertexGeometryFromPolygons([]);
    if (geometryMode === 'rhombic') {
      return vertexGeometryFromPolygons(visibleRhombicCells.flatMap(cell => (
        cell.faces.map(face => face.vertices.map(index => cell.vertices[index]))
      )));
    }
    if (geometryMode !== 'spectre') {
      return vertexGeometryFromPolygons(visibleBiprismInstances.flatMap(instance => (
        SCD_BIPRISM_DEFAULT.faces.filter(face => face.boundary === 'external')
          .map(face => face.vertices.map(index => instance.vertices[index]))
      )));
    }
    return vertexGeometryFromPolygons(graph.edges.map(edge => [edge.a, edge.b]));
  }, [vertexOverlayActive, geometryMode, visibleRhombicCells, visibleBiprismInstances, graph]);
  const vertexRingAnalysis = useVertexRingAnalysis(vertexGeometry, vertexStyle);
  const [cameraPivot, setCameraPivot] = React.useState<Point2>(patchCenter);

  useEffect(() => {
    setCameraPivot(
      geometryMode === 'spectre'
        ? patchCenter
        : geometryMode === 'rhombic'
          ? rhombicCenter
          : biprismCenter,
    );
  }, [
    geometryMode,
    biprismRadius,
    biprismLayerCount,
    centerViewToken,
    patchCenter.x,
    patchCenter.y,
    rhombicClusterLayers,
    rhombicCenter.x,
    rhombicCenter.y,
  ]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;

    const draw = () => {
      const rect = canvas.getBoundingClientRect();
      if (rect.width <= 0 || rect.height <= 0) return;
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const width = Math.round(rect.width * dpr);
      const height = Math.round(rect.height * dpr);
      if (canvas.width !== width || canvas.height !== height) {
        canvas.width = width;
        canvas.height = height;
      }
      const ctx = canvas.getContext('2d');
      if (!ctx) return;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, rect.width, rect.height);
      ctx.globalCompositeOperation = 'source-over';
      ctx.fillStyle = backgroundColor;
      ctx.fillRect(0, 0, rect.width, rect.height);

      const motionTrailLayers = motionTrailLayersRef.current;
      const motionTrailLayerCount = 12;
      if (motionTrailAmount > 0 && !exportCleanRef.current) {
        for (let index = 0; index < motionTrailLayerCount; index += 1) {
          let layer = motionTrailLayers[index];
          if (!layer) {
            layer = document.createElement('canvas');
            motionTrailLayers[index] = layer;
          }
          if (layer.width !== width || layer.height !== height) {
            layer.width = width;
            layer.height = height;
          }
          ctx.save();
          ctx.globalCompositeOperation = 'source-over';
          const age = index / Math.max(1, motionTrailLayerCount - 1);
          ctx.globalAlpha = Math.max(
            0.01,
            Math.min(0.46, motionTrailAmount * (0.045 + (1 - age) * 0.32)),
          );
          ctx.drawImage(layer, 0, 0, rect.width, rect.height);
          ctx.restore();
        }
      }

       const frame = getCenteredSquareFrame(rect.width, rect.height);
       const unit = frame.size / 100;
       const offsetX = frame.offsetX;
       const offsetY = frame.offsetY;
      const toCanvas = (point: Point2) => ({
        x: offsetX + point.x * unit,
        y: offsetY + point.y * unit,
      });
      const vectorPolygons: ProjectedPolygon[] = [];

      const blurScale = 0.5;
      const blurLayers = blurLayersRef.current;
      for (let index = 0; index < 6; index += 1) {
        let layer = blurLayers[index];
        if (!layer) {
          const layerCanvas = document.createElement('canvas');
          const layerContext = layerCanvas.getContext('2d');
          if (!layerContext) return;
          layer = { canvas: layerCanvas, ctx: layerContext };
          blurLayers[index] = layer;
        }
        const layerWidth = Math.max(1, Math.ceil(rect.width * blurScale));
        const layerHeight = Math.max(1, Math.ceil(rect.height * blurScale));
        if (layer.canvas.width !== layerWidth || layer.canvas.height !== layerHeight) {
          layer.canvas.width = layerWidth;
          layer.canvas.height = layerHeight;
        }
        layer.ctx.setTransform(blurScale, 0, 0, blurScale, 0, 0);
        layer.ctx.clearRect(0, 0, rect.width, rect.height);
        layer.ctx.globalCompositeOperation = spectreCompositeOperation(blendMode);
        layer.ctx.globalAlpha = 1;
        layer.ctx.filter = 'none';
      }
      const depthBlurLayer = (blur: number) => {
        const effectiveBlur = Math.max(0, Math.min(1, geometryMode === 'registered' ? 0 : blur))
          * Math.max(0, Math.min(1, focusEffect));
        if (effectiveBlur <= 0.02) return ctx;
        const index = Math.min(5, Math.max(0, Math.ceil(effectiveBlur * 6) - 1));
        return blurLayers[index].ctx;
      };

      if (!exportCleanRef.current && showCrosshair) {
        const axisColor = backgroundColor.toLowerCase() === '#ffffff'
          ? 'rgba(100,116,139,0.22)'
          : 'rgba(148,163,184,0.22)';
        ctx.strokeStyle = axisColor;
        ctx.lineWidth = Math.max(0.5, unit * 0.18);
        const axisLeft = toCanvas({ x: 7, y: 50 });
        const axisRight = toCanvas({ x: 93, y: 50 });
        const axisTop = toCanvas({ x: 50, y: 7 });
        const axisBottom = toCanvas({ x: 50, y: 93 });
        ctx.beginPath();
        ctx.moveTo(axisLeft.x, axisLeft.y);
        ctx.lineTo(axisRight.x, axisRight.y);
        ctx.moveTo(axisTop.x, axisTop.y);
        ctx.lineTo(axisBottom.x, axisBottom.y);
        ctx.stroke();
      }
      ctx.globalCompositeOperation = spectreCompositeOperation(blendMode);

      const projectedTiles = patch.tiles.map(tile => ({
        tile,
        color: getVividSpectreColor(tileColors.get(tile.id) ?? '#94a3b8', paletteVividness),
        points: transformedTilePoints(
          tile,
          rotationDeg,
          cameraPivot,
          fitScale,
          zoom,
          panX,
          panY,
          cameraOrientation,
          projection,
          cameraTravel,
          telephotoOptical,
          cameraPosition,
          clusterOrientation,
           clusterPosition,
           clusterCenter,
        ),
      }));

      if (geometryMode === 'rhombic') {
        const pointKey = (point: { x: number; y: number; z: number }) => (
          `${Math.round(point.x * 1e6)},${Math.round(point.y * 1e6)},${Math.round(point.z * 1e6)}`
        );
        const projectedCells = visibleRhombicCells.map(cell => ({
          cell,
          projectedVertices: cell.vertices.map(point => projectPoint3D(
            point,
            rotationDeg,
            rhombicCenter,
            fitScale,
            zoom,
            panX,
            panY,
            cameraOrientation,
            projection,
            cameraTravel,
            telephotoOptical,
            cameraPosition,
            clusterOrientation,
             clusterPosition,
             clusterCenter,
          )),
        }));
        const uniqueFaces = new Map<string, {
          face: typeof RHOMBIC_DODECAHEDRON.faces[number];
          points: ProjectedPoint[];
          center: PalettePoint;
          faceIndex: number;
          cellIndex: number;
          count: number;
        }>();
        const uniqueEdges = new Map<string, {
          a: ProjectedPoint;
          b: ProjectedPoint;
          faceIndex: number;
        }>();
        const visibleVertexPoints = new Map<string, ProjectedPoint>();

        projectedCells.forEach(({ cell, projectedVertices }, cellIndex) => {
          cell.faces.forEach((face, faceIndex) => {
            const worldKey = face.vertices
              .map(index => pointKey(cell.vertices[index]))
              .sort()
              .join('|');
            const existing = uniqueFaces.get(worldKey);
            if (existing) {
              existing.count += 1;
            } else {
              uniqueFaces.set(worldKey, {
                face,
                points: face.vertices.map(index => projectedVertices[index]),
                center: face.vertices.reduce<PalettePoint>((result, index) => ({
                  x: result.x + cell.vertices[index].x / face.vertices.length,
                  y: result.y + cell.vertices[index].y / face.vertices.length,
                }), { x: 0, y: 0 }),
                faceIndex,
                cellIndex,
                count: 1,
              });
            }
            face.vertices.forEach((vertexIndex, index) => {
              const nextVertexIndex = face.vertices[(index + 1) % face.vertices.length];
              const firstPoint = cell.vertices[vertexIndex];
              const secondPoint = cell.vertices[nextVertexIndex];
              const firstKey = pointKey(firstPoint);
              const secondKey = pointKey(secondPoint);
              const edgeKey = firstKey < secondKey
                ? `${firstKey}|${secondKey}`
                : `${secondKey}|${firstKey}`;
              if (!uniqueEdges.has(edgeKey)) {
                uniqueEdges.set(edgeKey, {
                  a: projectedVertices[vertexIndex],
                  b: projectedVertices[nextVertexIndex],
                  faceIndex,
                });
              }
            });
          });
          cell.vertices.forEach((_, index) => {
            const key = pointKey(cell.vertices[index]);
            if (!visibleVertexPoints.has(key)) visibleVertexPoints.set(key, projectedVertices[index]);
          });
        });

        const rhombicAtmosphereStrength = Math.min(
          1,
          atmosphere * (rhombicStrutsOnly ? 1.35 : 1),
        );
        const drawRhombicStrut = (
          projectedA: ProjectedPoint,
          projectedB: ProjectedPoint,
          color: string,
          alpha: number,
          fadeStrength = 0.65,
          widthScale = 1,
        ) => {
          if (!projectedA.visible || !projectedB.visible) return;
          const points = [projectedA, projectedB];
          const a = toCanvas(projectedA);
          const b = toCanvas(projectedB);
          const fade = atmosphericFade(points, rhombicAtmosphereStrength);
          const target = depthBlurLayer(depthBandBlur(points, focusDepth, focusWidth));
          target.filter = 'none';
          target.beginPath();
          target.moveTo(a.x, a.y);
          target.lineTo(b.x, b.y);
          strokePathWithKnockout(
            target,
            mixHexColors(color, backgroundColor, fade * (rhombicStrutsOnly ? 0.95 : 0.8)),
            Math.max(
              0.01,
              unit * lineWidth * widthScale * depthStrutWidthFactor(points, projection)
                * (1 - fade * (rhombicStrutsOnly ? 0.85 : fadeStrength)),
            ),
            alpha * (1 - fade * (rhombicStrutsOnly ? 0.85 : fadeStrength)),
            knockoutOutline,
            knockoutOutlineColor,
            blendMode,
          );
        };

        const projectedFaces = Array.from(uniqueFaces.values()).sort((first, second) => {
          const averageDepth = (points: ProjectedPoint[]) => (
            points.reduce((sum, point) => sum + point.viewDepth, 0) / points.length
          );
          return averageDepth(second.points) - averageDepth(first.points);
        });
        const rhombicPerlinBounds: PaletteBounds = {
          minX: rhombicBounds.minX,
          maxX: rhombicBounds.maxX,
          minY: rhombicBounds.minY,
          maxY: rhombicBounds.maxY,
        };
        if (showRhombicLattice) projectedFaces.forEach(({ points, center, faceIndex, cellIndex, count }) => {
          if (!points.every(point => point.visible)) return;
          const canvasPoints = points.map(toCanvas);
          const paletteLength = Math.max(1, paletteColors.length);
          const paletteIndex = ((cellIndex * 3 + faceIndex) % paletteLength + paletteLength) % paletteLength;
          const color = paletteMode === 'perlinNoise'
            ? getVividSpectreColor(
              getPerlinNoiseColor(center, paletteColors, perlinSettings, rhombicPerlinBounds),
              paletteVividness,
            )
            : biprismColorMode === 'surface'
              ? getVividSpectreColor(paletteColors[paletteIndex] ?? lineColor, paletteVividness)
              : deterministicTileColor(2, cellIndex, faceIndex, paletteVividness);
          vectorPolygons.push({ vertices: points.map(toCanvas), fill: { color,
            opacity: Math.max(0, Math.min(1, paletteOpacity * (rhombicStrutsOnly ? 0 : rhombicFaceOpacity) * .42 * (count > 1 ? .52 : 1))) } });
           const fade = atmosphericFade(points, rhombicAtmosphereStrength);
          const target = depthBlurLayer(depthBandBlur(points, focusDepth, focusWidth));
          target.filter = 'none';
          target.globalAlpha = 1;
          target.beginPath();
          target.moveTo(canvasPoints[0].x, canvasPoints[0].y);
          canvasPoints.slice(1).forEach(point => target.lineTo(point.x, point.y));
          target.closePath();
           target.fillStyle = spectreBlendSourceColor(hexToRgba(
             mixHexColors(color, backgroundColor, fade * 0.9),
             paletteOpacity * (rhombicStrutsOnly ? 0 : rhombicFaceOpacity) * 0.42 * (count > 1 ? 0.52 : 1) * (1 - fade * 0.9),
           ), blendMode);
          target.fill();
          const first = points[0];
          const second = points[1];
          const edgeWidth = Math.max(
            0.01,
            unit * lineWidth * 0.88 * depthStrutWidthFactor([first, second], projection)
              * (1 - fade * 0.65),
          );
          target.beginPath();
          target.moveTo(canvasPoints[0].x, canvasPoints[0].y);
          canvasPoints.slice(1).forEach(point => target.lineTo(point.x, point.y));
          target.closePath();
          strokePathWithKnockout(
            target,
             mixHexColors(color, backgroundColor, fade * 0.85),
            edgeWidth,
             lineOpacity * (1 - fade * 0.8),
            knockoutOutline,
            knockoutOutlineColor,
             blendMode,
          );
        });

        if (showRhombicVoronoiGrid) {
          const visibleSiteIds = new Set(visibleRhombicCells.map(cell => cell.id));
          const projectedLinks = rhombicScene.links
            .filter(link => visibleSiteIds.has(link.siteAId) && visibleSiteIds.has(link.siteBId))
            .map((link: SpaceFillingLatticeLink) => ({
              link,
              a: projectPoint3D(
                link.a,
                rotationDeg,
                rhombicCenter,
                fitScale,
                zoom,
                panX,
                panY,
                cameraOrientation,
                projection,
                cameraTravel,
                telephotoOptical,
                cameraPosition,
                clusterOrientation,
                clusterPosition,
                clusterCenter,
              ),
              b: projectPoint3D(
                link.b,
                rotationDeg,
                rhombicCenter,
                fitScale,
                zoom,
                panX,
                panY,
                cameraOrientation,
                projection,
                cameraTravel,
                telephotoOptical,
                cameraPosition,
                clusterOrientation,
                clusterPosition,
                clusterCenter,
              ),
            }))
            .sort((first, second) => (
              (second.a.viewDepth + second.b.viewDepth) - (first.a.viewDepth + first.b.viewDepth)
            ));
          projectedLinks.forEach(({ a, b }) => {
            drawRhombicStrut(
              a,
              b,
              rhombicVoronoiColor,
              lineOpacity * rhombicVoronoiOpacity,
              0.4,
            rhombicVoronoiStrutWidth,
            );
          });
        }

        if (showRhombicLattice) Array.from(uniqueEdges.values())
          .sort((first, second) => (
            (second.a.viewDepth + second.b.viewDepth) - (first.a.viewDepth + first.b.viewDepth)
          ))
          .forEach(({ a, b, faceIndex }) => {
            drawRhombicStrut(
              a,
              b,
              rhombicStrutsOnly
                ? lineColor
                : deterministicTileColor(2, faceIndex, 0, paletteVividness),
              lineOpacity,
            );
          });

        if (showRhombicVoronoiGrid) {
          const visibleSiteIds = new Set(visibleRhombicCells.map(cell => cell.id));
          rhombicScene.sites
            .filter(site => visibleSiteIds.has(site.id))
            .map(site => ({
              site,
              projected: projectPoint3D(
                site.center,
                rotationDeg,
                rhombicCenter,
                fitScale,
                zoom,
                panX,
                panY,
                cameraOrientation,
                projection,
                cameraTravel,
                telephotoOptical,
                cameraPosition,
                clusterOrientation,
                clusterPosition,
                clusterCenter,
              ),
            }))
            .forEach(({ projected }) => {
              if (!projected.visible) return;
              const point = toCanvas(projected);
              const target = depthBlurLayer(depthBandBlur([projected], focusDepth, focusWidth));
              target.filter = 'none';
              const fade = atmosphericFade([projected], rhombicAtmosphereStrength);
              target.fillStyle = spectreBlendSourceColor(
                mixHexColors(rhombicVoronoiColor, backgroundColor, fade * 0.9),
                blendMode,
              );
              target.globalAlpha = rhombicVoronoiOpacity * (1 - fade * 0.85);
              target.beginPath();
              target.arc(point.x, point.y, Math.max(1.4, unit * rhombicVoronoiNodeSize), 0, Math.PI * 2);
              target.fill();
              target.globalAlpha = 1;
            });
        }

      } else if (geometryMode !== 'spectre') {
        const pointKey = (point: { x: number; y: number; z: number }) => (
          `${Math.round(point.x * 1e6)},${Math.round(point.y * 1e6)},${Math.round(point.z * 1e6)}`
        );
        const projectedInstances = visibleBiprismInstances.map(instance => ({
          instance,
          projectedVertices: instance.vertices.map(point => projectPoint3D(
            point,
            rotationDeg,
            cameraPivot,
            fitScale,
            zoom,
            panX,
            panY,
            cameraOrientation,
            projection,
            cameraTravel,
          telephotoOptical,
          cameraPosition,
          clusterOrientation,
           clusterPosition,
           clusterCenter,
          )),
        }));
        const uniqueFaces = new Map<string, {
          face: typeof SCD_BIPRISM_DEFAULT.faces[number];
          points: ProjectedPoint[];
          center: PalettePoint;
          layer: number;
          u: number;
          v: number;
          count: number;
        }>();

        projectedInstances.forEach(({ instance, projectedVertices }) => {
          SCD_BIPRISM_DEFAULT.faces
            .filter(face => face.boundary === 'external')
            .forEach(face => {
              const key = face.vertices
                .map(index => pointKey(instance.vertices[index]))
                .sort()
                .join('|');
              const existing = uniqueFaces.get(key);
              if (existing) {
                existing.count += 1;
                return;
              }
              uniqueFaces.set(key, {
                face,
                points: face.vertices.map(index => projectedVertices[index]),
                center: face.vertices.reduce<PalettePoint>((result, index) => ({
                  x: result.x + instance.vertices[index].x / face.vertices.length,
                  y: result.y + instance.vertices[index].y / face.vertices.length,
                }), { x: 0, y: 0 }),
                layer: instance.layer,
                u: instance.u,
                v: instance.v,
                count: 1,
              });
            });
        });

        const projectedFaces = Array.from(uniqueFaces.values()).sort((a, b) => {
          const averageDepth = (points: ProjectedPoint[]) => (
            points.reduce((sum, point) => sum + point.viewDepth, 0) / points.length
          );
          return averageDepth(b.points) - averageDepth(a.points);
        });
        const faceOpacityScale = geometryMode === 'biprism'
          ? 1
          : geometryMode === 'waffle'
            ? 0.32
            : 0.18;

        const biprismPerlinBounds: PaletteBounds = {
          minX: biprismBounds.minX,
          maxX: biprismBounds.maxX,
          minY: biprismBounds.minY,
          maxY: biprismBounds.maxY,
        };
        projectedFaces.forEach(({ face, points, center, layer, u, v, count }) => {
          if (!points.every(point => point.visible)) return;
          const canvasPoints = points.map(toCanvas);
          const faceIndex = SCD_BIPRISM_DEFAULT.faces.indexOf(face);
          const paletteLength = Math.max(1, paletteColors.length);
          const rawPaletteIndex = faceIndex + layer * 3 + u * 2 - v;
          const paletteIndex = ((rawPaletteIndex % paletteLength) + paletteLength) % paletteLength;
          const color = paletteMode === 'perlinNoise'
            ? getVividSpectreColor(
              getPerlinNoiseColor(center, paletteColors, perlinSettings, biprismPerlinBounds),
              paletteVividness,
            )
            : biprismColorMode === 'tile'
              ? deterministicTileColor(layer, u, v, paletteVividness)
              : getVividSpectreColor(
                paletteColors[paletteIndex] ?? lineColor,
                paletteVividness,
              );
          vectorPolygons.push({ vertices: points.map(toCanvas), fill: { color,
            opacity: Math.max(0, Math.min(1, paletteOpacity)) } });
          const fade = atmosphericFade(
            points,
            geometryMode === 'registered' ? atmosphere * 0.25 : atmosphere,
          );
          const blur = depthBandBlur(points, focusDepth, focusWidth);
          const target = depthBlurLayer(blur);
          target.filter = 'none';
          target.globalAlpha = 1;
          target.beginPath();
          target.moveTo(canvasPoints[0].x, canvasPoints[0].y);
          canvasPoints.slice(1).forEach(point => target.lineTo(point.x, point.y));
          target.closePath();
          target.fillStyle = spectreBlendSourceColor(hexToRgba(
            mixHexColors(color, backgroundColor, fade * 0.7),
            paletteOpacity
              * (biprismColorMode === 'tile' ? 0.78 : face.kind === 'triangle' ? 0.34 : 0.24)
              * faceOpacityScale
              * (count > 1 ? 0.55 : 1)
              * (1 - fade * 0.7),
          ), blendMode);
          target.fill();
          target.strokeStyle = spectreBlendSourceColor(
            mixHexColors(color, backgroundColor, fade * 0.5),
            blendMode,
          );
          target.globalAlpha = lineOpacity
            * (geometryMode === 'biprism' ? 1 : 0.6)
            * (1 - fade * 0.65);
          target.lineWidth = Math.max(
            0.01,
            unit * lineWidth * (geometryMode === 'biprism' ? 1 : 0.72) * (1 - fade * 0.65),
          );
          target.stroke();
          target.globalAlpha = 1;
        });

        const uniqueEdges = new Map<string, {
          a: ProjectedPoint;
          b: ProjectedPoint;
          layer: number;
          u: number;
          v: number;
        }>();
        projectedInstances.forEach(({ instance, projectedVertices }) => {
          SCD_BIPRISM_DEFAULT.edges.forEach(edge => {
            const firstKey = pointKey(instance.vertices[edge.a]);
            const secondKey = pointKey(instance.vertices[edge.b]);
            const key = firstKey < secondKey
              ? `${firstKey}|${secondKey}`
              : `${secondKey}|${firstKey}`;
            if (!uniqueEdges.has(key)) {
              uniqueEdges.set(key, {
                a: projectedVertices[edge.a],
                b: projectedVertices[edge.b],
                layer: instance.layer,
                u: instance.u,
                v: instance.v,
              });
            }
          });
        });
        Array.from(uniqueEdges.values())
          .sort((first, second) => (
            (second.a.viewDepth + second.b.viewDepth) - (first.a.viewDepth + first.b.viewDepth)
          ))
          .forEach(({ a: projectedA, b: projectedB, layer, u, v }) => {
          if (!projectedA.visible || !projectedB.visible) return;
          const a = toCanvas(projectedA);
          const b = toCanvas(projectedB);
           const edgeFade = atmosphericFade(
             [projectedA, projectedB],
            geometryMode === 'registered' ? atmosphere * 0.25 : atmosphere,
           );
          const edgeBlur = depthBandBlur([projectedA, projectedB], focusDepth, focusWidth);
          const target = depthBlurLayer(edgeBlur);
          target.filter = 'none';
          const widthFactor = depthStrutWidthFactor([projectedA, projectedB], projection);
          const strutWidth = Math.max(
            0.01,
            unit
              * lineWidth
              * widthFactor
              * (geometryMode === 'biprism' ? 1 : 0.72)
              * (1 - edgeFade * 0.7),
          );
          target.beginPath();
          target.moveTo(a.x, a.y);
          target.lineTo(b.x, b.y);
          strokePathWithKnockout(
            target,
            mixHexColors(
              biprismColorMode === 'tile'
                ? deterministicTileColor(layer, u, v, paletteVividness)
                : lineColor,
              backgroundColor,
              edgeFade * 0.5,
            ),
            strutWidth,
            lineOpacity * (1 - edgeFade * 0.7),
            knockoutOutline,
            knockoutOutlineColor,
            blendMode,
          );
        });

        if (showVertices && showHudText && showLabels && geometryMode === 'biprism') {
          const uniqueVertices = new Map<string, { projected: ProjectedPoint; index: number }>();
          projectedInstances.forEach(({ instance, projectedVertices }) => {
            instance.vertices.forEach((point, index) => {
              const key = pointKey(point);
              if (!uniqueVertices.has(key)) {
                uniqueVertices.set(key, { projected: projectedVertices[index], index });
              }
            });
          });
          uniqueVertices.forEach(({ projected, index }) => {
            if (!projected.visible) return;
            const point = toCanvas(projected);
            const target = depthBlurLayer(depthBandBlur([projected], focusDepth, focusWidth));
            target.filter = 'none';
            target.fillStyle = spectreBlendSourceColor(vertexStyle.color, blendMode);
            target.globalAlpha = Math.max(0, Math.min(1, vertexStyle.opacity));
            if (showHudText && showLabels && geometryMode === 'biprism') {
              target.font = `${Math.max(8, unit * 2.1)}px ui-monospace, SFMono-Regular, Menlo, monospace`;
              target.textAlign = 'left';
              target.textBaseline = 'middle';
              target.fillText(`v${index}`, point.x + unit * 1.1, point.y - unit * 0.8);
            }
          });
        }
      } else if (extruded) {
        const halfDepth = Math.max(0.05, extrusionDepth) / 2;
        const extrudedTiles = patch.tiles.map(tile => ({
          tile,
          color: getVividSpectreColor(tileColors.get(tile.id) ?? '#94a3b8', paletteVividness),
          front: transformedTilePoints3D(tile, halfDepth, rotationDeg, cameraPivot, fitScale, zoom, panX, panY, cameraOrientation, projection, cameraTravel, telephotoOptical, cameraPosition, clusterOrientation, clusterPosition, clusterCenter),
          back: transformedTilePoints3D(tile, -halfDepth, rotationDeg, cameraPivot, fitScale, zoom, panX, panY, cameraOrientation, projection, cameraTravel, telephotoOptical, cameraPosition, clusterOrientation, clusterPosition, clusterCenter),
        })).sort((a, b) => {
          const averageZ = (points: ProjectedPoint[]) => points.reduce((sum, point) => sum + point.z, 0) / points.length;
          return averageZ(a.back) - averageZ(b.back);
        });
        extrudedTiles.forEach(({ color, front, back }) => {
          const drawFace = (points: ProjectedPoint[], alpha: number) => {
            if (!points.every(point => point.visible)) return;
            const canvasPoints = points.map(toCanvas);
            const fade = atmosphericFade(points, atmosphere);
            const blur = depthBandBlur(points, focusDepth, focusWidth);
            const target = depthBlurLayer(blur);
            target.filter = 'none';
            target.globalAlpha = 1;
            target.beginPath();
            target.moveTo(canvasPoints[0].x, canvasPoints[0].y);
            canvasPoints.slice(1).forEach(point => target.lineTo(point.x, point.y));
            target.closePath();
            target.fillStyle = spectreBlendSourceColor(
              hexToRgba(mixHexColors(color, backgroundColor, fade * 0.7), alpha * (1 - fade * 0.7)),
              blendMode,
            );
            target.fill();
            strokePathWithKnockout(
              target,
              mixHexColors(color, backgroundColor, fade * 0.5),
              Math.max(
                0.01,
                unit * lineWidth * 0.8 * depthStrutWidthFactor(points, projection) * (1 - fade * 0.65),
              ),
              lineOpacity * (1 - fade * 0.65),
              knockoutOutline,
              knockoutOutlineColor,
              blendMode,
            );
          };

          drawFace(back, paletteOpacity * 0.2);
          const connectorFade = atmosphericFade(
            [...front, ...back],
            atmosphere,
          );
          const connectorBlur = depthBandBlur([...front, ...back], focusDepth, focusWidth);
          const connectorTarget = depthBlurLayer(connectorBlur);
          connectorTarget.filter = 'none';
          for (let index = 0; index < front.length; index += 1) {
            const frontPoint = front[index];
            const backPoint = back[index];
            if (!frontPoint.visible || !backPoint.visible) continue;
            const a = toCanvas(backPoint);
            const b = toCanvas(frontPoint);
            connectorTarget.beginPath();
            connectorTarget.moveTo(a.x, a.y);
            connectorTarget.lineTo(b.x, b.y);
            strokePathWithKnockout(
              connectorTarget,
              mixHexColors(color, backgroundColor, connectorFade * 0.5),
              Math.max(
                0.01,
                unit
                  * lineWidth
                  * 0.7
                  * depthStrutWidthFactor([frontPoint, backPoint], projection)
                  * (1 - connectorFade * 0.7),
              ),
              lineOpacity * (1 - connectorFade * 0.7),
              knockoutOutline,
              knockoutOutlineColor,
              blendMode,
            );
          }
          drawFace(front, paletteOpacity * 0.42);
        });
        ctx.globalAlpha = 1;
      } else {
        projectedTiles.forEach(({ color, points }) => {
          if (!points.every(point => point.visible)) return;
          const canvasPoints = points.map(toCanvas);
          if (canvasPoints.length === 0) return;
          const fade = atmosphericFade(points, atmosphere);
          const blur = depthBandBlur(points, focusDepth, focusWidth);
          const target = depthBlurLayer(blur);
          target.filter = 'none';
          target.globalAlpha = 1;
          target.beginPath();
          target.moveTo(canvasPoints[0].x, canvasPoints[0].y);
          canvasPoints.slice(1).forEach(point => target.lineTo(point.x, point.y));
          target.closePath();
          target.fillStyle = spectreBlendSourceColor(
            hexToRgba(mixHexColors(color, backgroundColor, fade * 0.7), paletteOpacity),
            blendMode,
          );
          target.fill();
          target.globalAlpha = 1;
        });

        const lineSegments = projection >= 3.5 ? 6 : 1;
        graph.edges.forEach(edge => {
          for (let segment = 0; segment < lineSegments; segment++) {
            const t0 = segment / lineSegments;
            const t1 = (segment + 1) / lineSegments;
            const worldA = {
              x: edge.a.x + (edge.b.x - edge.a.x) * t0,
              y: edge.a.y + (edge.b.y - edge.a.y) * t0,
            };
            const worldB = {
              x: edge.a.x + (edge.b.x - edge.a.x) * t1,
              y: edge.a.y + (edge.b.y - edge.a.y) * t1,
            };
            const projectedA = projectPoint(worldA, rotationDeg, cameraPivot, fitScale, zoom, panX, panY, cameraOrientation, projection, cameraTravel, telephotoOptical, cameraPosition, clusterOrientation, clusterPosition, clusterCenter);
            const projectedB = projectPoint(worldB, rotationDeg, cameraPivot, fitScale, zoom, panX, panY, cameraOrientation, projection, cameraTravel, telephotoOptical, cameraPosition, clusterOrientation, clusterPosition, clusterCenter);
            if (!projectedA.visible || !projectedB.visible) continue;
            const a = toCanvas(projectedA);
            const b = toCanvas(projectedB);
            const edgeFade = atmosphericFade([projectedA, projectedB], atmosphere);
            const edgeBlur = depthBandBlur([projectedA, projectedB], focusDepth, focusWidth);
            const target = depthBlurLayer(edgeBlur);
            target.filter = 'none';
            const widthFactor = depthStrutWidthFactor([projectedA, projectedB], projection);
            target.beginPath();
            target.moveTo(a.x, a.y);
            target.lineTo(b.x, b.y);
            strokePathWithKnockout(
              target,
              mixHexColors(lineColor, backgroundColor, edgeFade * 0.5),
              Math.max(0.01, unit * lineWidth * widthFactor * (1 - edgeFade * 0.7)),
              lineOpacity * (1 - edgeFade * 0.7) * 0.85,
              knockoutOutline,
              knockoutOutlineColor,
            );
          }
        });
        ctx.globalAlpha = 1;

      }

      const blurRadii = [2, 14, 38, 96, 230, 480];
      blurLayers.forEach((layer, index) => {
        ctx.save();
        ctx.globalCompositeOperation = 'source-over';
        ctx.globalAlpha = 1;
        ctx.filter = `blur(${blurRadii[index]}px)`;
        ctx.drawImage(layer.canvas, 0, 0, rect.width, rect.height);
        ctx.restore();
      });
      ctx.globalCompositeOperation = 'source-over';
      const projectOverlay = (point: RingPoint, zOffset = 0) => {
        const projected = projectPoint3D(
          { ...point, z: (point.z ?? 0) + zOffset }, rotationDeg,
          geometryMode === 'rhombic' ? rhombicCenter : cameraPivot,
          fitScale, zoom, panX, panY, cameraOrientation, projection, cameraTravel,
          telephotoOptical, cameraPosition, clusterOrientation, clusterPosition, clusterCenter,
        );
        return { ...toCanvas(projected), visible: projected.visible };
      };
      const overlayDepth = geometryMode === 'spectre' && extruded ? Math.max(0.05, extrusionDepth) / 2 : 0;
      if (overlayDepth && showVertices) drawVertexRings(
        ctx, vertexGeometry, point => projectOverlay(point, -overlayDepth),
        { ...vertexStyle, rings: false, secondaryVertices: false }, true, vertexRingAnalysis, rect.width, rect.height, exportCleanRef.current,
        blendMode,
      );
      drawVertexRings(ctx, vertexGeometry, point => projectOverlay(point, overlayDepth),
        vertexStyle, showVertices, vertexRingAnalysis, rect.width, rect.height, exportCleanRef.current, blendMode);
      if (!exportCleanRef.current && showAxes) {
        const pivotWorld = { x: clusterCenter.x, y: clusterCenter.y, z: clusterCenter.z };
        const triadLength = Math.max(1.6, Math.min(4.5, 3.2 / Math.max(0.6, fitScale * zoom)));
        const projectTriadPoint = (point: ClusterCenter) => projectPoint3D(
          point,
          rotationDeg,
          cameraPivot,
          fitScale,
          zoom,
          panX,
          panY,
          cameraOrientation,
          projection,
          cameraTravel,
          telephotoOptical,
          cameraPosition,
          clusterOrientation,
          clusterPosition,
          clusterCenter,
        );
        const pivot = projectTriadPoint(pivotWorld);
        const axes = [
          { label: 'X', color: '#f87171', end: { x: pivotWorld.x + triadLength, y: pivotWorld.y, z: pivotWorld.z } },
          { label: 'Y', color: '#4ade80', end: { x: pivotWorld.x, y: pivotWorld.y + triadLength, z: pivotWorld.z } },
          { label: 'Z', color: '#38bdf8', end: { x: pivotWorld.x, y: pivotWorld.y, z: pivotWorld.z + triadLength } },
        ];
        if (pivot.visible) {
          const pivotCanvas = toCanvas(pivot);
          ctx.save();
          ctx.lineCap = 'round';
          ctx.lineJoin = 'round';
          ctx.globalAlpha = 0.92;
          axes.forEach(axis => {
            const projected = projectTriadPoint(axis.end);
            if (!projected.visible) return;
            const endpoint = toCanvas(projected);
            const angle = Math.atan2(endpoint.y - pivotCanvas.y, endpoint.x - pivotCanvas.x);
            const headLength = Math.max(5, unit * 1.35);
            ctx.strokeStyle = axis.color;
            ctx.fillStyle = axis.color;
            ctx.lineWidth = Math.max(1.1, unit * 0.32);
            ctx.beginPath();
            ctx.moveTo(pivotCanvas.x, pivotCanvas.y);
            ctx.lineTo(endpoint.x, endpoint.y);
            ctx.stroke();
            ctx.beginPath();
            ctx.moveTo(endpoint.x, endpoint.y);
            ctx.lineTo(
              endpoint.x - Math.cos(angle - Math.PI / 7) * headLength,
              endpoint.y - Math.sin(angle - Math.PI / 7) * headLength,
            );
            ctx.lineTo(
              endpoint.x - Math.cos(angle + Math.PI / 7) * headLength,
              endpoint.y - Math.sin(angle + Math.PI / 7) * headLength,
            );
            ctx.closePath();
            ctx.fill();
            ctx.font = `${Math.max(9, unit * 2.2)}px ui-monospace, SFMono-Regular, Menlo, monospace`;
            ctx.textAlign = 'center';
            ctx.textBaseline = 'middle';
            ctx.fillText(axis.label, endpoint.x + Math.cos(angle) * headLength * 1.5, endpoint.y + Math.sin(angle) * headLength * 1.5);
          });
          ctx.fillStyle = '#f8fafc';
          ctx.strokeStyle = '#0f172a';
          ctx.lineWidth = Math.max(1, unit * 0.28);
          ctx.beginPath();
          ctx.arc(pivotCanvas.x, pivotCanvas.y, Math.max(3, unit * 1.15), 0, Math.PI * 2);
          ctx.fill();
          ctx.stroke();
          ctx.restore();
        }
      }
      if (!exportCleanRef.current && showHudText && geometryMode === 'spectre' && !extruded && showLabels && (zoom >= 1.22 || patch.tiles.length < 120)) {
        ctx.font = `${Math.max(8, unit * 1.9)}px ui-monospace, SFMono-Regular, Menlo, monospace`;
        ctx.textAlign = 'center';
        ctx.textBaseline = 'middle';
        projectedTiles.forEach(({ tile, color }) => {
          const projected = projectPoint(
            transformSpectreTilePoint(tile, patch.centroid),
            rotationDeg,
            cameraPivot,
            fitScale,
            zoom,
            panX,
            panY,
            cameraOrientation,
            projection,
            cameraTravel,
            telephotoOptical,
            cameraPosition,
            clusterOrientation,
            clusterPosition,
            clusterCenter,
          );
          if (!projected.visible) return;
          const point = toCanvas(projected);
          ctx.fillStyle = color;
          ctx.fillText(tile.label, point.x, point.y);
        });
      }

      if (!exportCleanRef.current && showHudText) {
        ctx.fillStyle = backgroundColor.toLowerCase() === '#ffffff' ? '#334155' : '#cbd5e1';
        ctx.font = `${Math.max(9, unit * 2.65)}px ui-monospace, SFMono-Regular, Menlo, monospace`;
        ctx.textAlign = 'left';
        ctx.textBaseline = 'alphabetic';
        ctx.fillText(
          geometryMode === 'biprism'
            ? `SCD BIPRISM · 8 VERTICES · 8 FACES · φ ${SCD_BIPRISM_DEFAULT.parameters.acuteAngleDeg.toFixed(2)}° · ${projectionLabel(projection)}`
            : geometryMode === 'waffle'
              ? `SCD WAFFLE · ${biprismScene.instances.length} TILES · 1 PERIODIC LAYER · ${projectionLabel(projection)}`
              : geometryMode === 'stack'
                ? `SCD STACK · ${biprismScene.instances.length} TILES · ${biprismScene.layerCount} LAYERS · φ ${SCD_BIPRISM_DEFAULT.parameters.acuteAngleDeg.toFixed(2)}°`
                : geometryMode === 'registered'
                  ? `SCD REGISTERED · ${visibleBiprismInstances.length}/${biprismScene.instances.length} · LAST L${visibleBiprismInstances[visibleBiprismInstances.length - 1]?.layer ?? 0} U${visibleBiprismInstances[visibleBiprismInstances.length - 1]?.u ?? 0} V${visibleBiprismInstances[visibleBiprismInstances.length - 1]?.v ?? 0} · φ ${SCD_BIPRISM_DEFAULT.parameters.acuteAngleDeg.toFixed(2)}°`
                  : geometryMode === 'rhombic'
                    ? `RHOMBIC HONEYCOMB · ${visibleRhombicCells.length}/${rhombicScene.cells.length} CELLS · FCC GRID ${showRhombicVoronoiGrid ? 'ON' : 'OFF'} · ${projectionLabel(projection)}`
                  : `SPECTRE PATCH · L${patchLevel} · ${graph.edges.length.toLocaleString()} EDGES · ${projectionLabel(projection)} · ${zoom.toFixed(2)}×`,
          offsetX + unit * 7,
          rect.height - Math.max(8, unit * 6.3),
        );
      }

      if (contourOverlay && geometryMode === 'spectre') {
        drawContourOverlay(ctx, contourOverlay, point => {
          const projected = projectPoint3D(
            { ...point, z: overlayDepth },
            rotationDeg,
            cameraPivot,
            fitScale,
            zoom,
            panX,
            panY,
            cameraOrientation,
            projection,
            cameraTravel,
            telephotoOptical,
            cameraPosition,
            clusterOrientation,
            clusterPosition,
            clusterCenter,
          );
          return { ...toCanvas(projected), visible: projected.visible };
        });
      }
      vectorCapture.current = () => {
        if (geometryMode !== 'spectre') return projectedGridPacket(
          `${geometryMode} · projected wireframe (3D depth flattened)`, vectorPolygons,
          point => ({ ...point, visible: true }), rect.width, rect.height, lineColor);
        return projectedGridPacket(`Spectre · L${patchLevel}`,
          patch.tiles.map(tile => ({ vertices: SPECTRE_PATCH_POLYGON.map(point => transformSpectreTilePoint(tile, point)),
            fill: { color: getVividSpectreColor(tileColors.get(tile.id) ?? '#94a3b8', paletteVividness),
              opacity: Math.max(0, Math.min(1, paletteOpacity)) } })),
          point => {
            const projected = projectPoint3D({ ...point, z: overlayDepth }, rotationDeg, cameraPivot,
              fitScale, zoom, panX, panY, cameraOrientation, projection, cameraTravel,
              telephotoOptical, cameraPosition, clusterOrientation, clusterPosition, clusterCenter);
            return { ...toCanvas(projected), visible: projected.visible };
          }, rect.width, rect.height, lineColor);
      };
      if (geometryMode === 'spectre') contourCaptureRef.current = () => captureVisibleContourSource(
        `Spectre tiles · L${patchLevel}`,
        patch.tiles.map(tile => ({
          id: tile.id,
          vertices: SPECTRE_PATCH_POLYGON.map(point => transformSpectreTilePoint(tile, point)),
        })),
        point => {
          const projected = projectPoint3D({ ...point, z: overlayDepth }, rotationDeg, cameraPivot,
            fitScale, zoom, panX, panY, cameraOrientation, projection, cameraTravel,
            telephotoOptical, cameraPosition, clusterOrientation, clusterPosition, clusterCenter);
          return { ...toCanvas(projected), visible: projected.visible };
        }, rect.width, rect.height,
      );

      if (!exportCleanRef.current && motionTrailAmount > 0) {
        for (let index = motionTrailLayers.length - 1; index >= 1; index -= 1) {
          const target = motionTrailLayers[index];
          const source = motionTrailLayers[index - 1];
          if (!target || !source) continue;
          const targetContext = target.getContext('2d');
          if (!targetContext) continue;
          targetContext.setTransform(1, 0, 0, 1, 0, 0);
          targetContext.clearRect(0, 0, width, height);
          targetContext.drawImage(source, 0, 0);
        }
        const newest = motionTrailLayers[0];
        const newestContext = newest?.getContext('2d');
        if (newestContext && newest) {
          newestContext.setTransform(1, 0, 0, 1, 0, 0);
          newestContext.clearRect(0, 0, width, height);
          newestContext.drawImage(canvas, 0, 0);
        }
      } else if (motionTrailAmount <= 0) {
        motionTrailLayers.forEach(layer => {
          const layerContext = layer.getContext('2d');
          if (!layerContext) return;
          layerContext.setTransform(1, 0, 0, 1, 0, 0);
          layerContext.clearRect(0, 0, layer.width, layer.height);
        });
      }
    };
    redrawRef.current = draw;

    // Pointer events can arrive faster than React can commit camera state.
    // Coalesce redraws so a large L3 graph is painted at most once per frame.
    const frame = requestAnimationFrame(draw);
    const observer = new ResizeObserver(draw);
    observer.observe(canvas);
    return () => {
      cancelAnimationFrame(frame);
      observer.disconnect();
      if (redrawRef.current === draw) redrawRef.current = null;
    };
  }, [
    cameraOrientation,
    clusterOrientation,
    clusterPosition,
    clusterCenter.x,
    clusterCenter.y,
    clusterCenter.z,
    fitScale,
    cameraPivot.x,
    cameraPivot.y,
    graph.edges,
    graph.vertices,
    rhombicScene,
    visibleRhombicCells,
    rhombicCenter.x,
    rhombicCenter.y,
    backgroundColor,
    biprismColorMode,
    blendMode,
    lineColor,
    lineOpacity,
    lineWidth,
    knockoutOutline,
    knockoutOutlineColor,
    atmosphere,
    focusDepth,
    focusWidth,
    focusEffect,
    contourOverlay,
    paletteColors,
    paletteMode,
    perlinSettings,
    paletteOpacity,
    paletteVividness,
    panX,
    panY,
    patch.centroid,
    patch.tiles,
    patchLevel,
    projection,
    rotationDeg,
    showLabels,
    showHudText,
    showCrosshair,
    showAxes,
    motionTrailAmount,
    showVertices,
    vertexStyle,
    vertexGeometry,
    vertexRingAnalysis,
    extruded,
    extrusionDepth,
    zoom,
    cameraTravel,
    cameraPosition,
    telephotoOptical,
    visibleBiprismInstances,
    visibleRhombicCellCount,
    rhombicClusterLayers,
    showRhombicVoronoiGrid,
    rhombicVoronoiColor,
    rhombicVoronoiOpacity,
    rhombicVoronoiNodeSize,
    rhombicVoronoiStrutWidth,
    showRhombicLattice,
    rhombicFaceOpacity,
    rhombicStrutsOnly,
  ]);

  useEffect(() => {
    if (!exportBlobRef) return;
    exportBlobRef.current = async () => {
      await vertexRingAnalysis.waitUntilReady();
      return new Promise<Blob | null>(resolve => {
      const canvas = canvasRef.current;
      if (!canvas || canvas.width === 0 || canvas.height === 0 || !redrawRef.current) {
        resolve(null);
        return;
      }

      exportCleanRef.current = true;
      redrawRef.current();
      canvas.toBlob(blob => {
        exportCleanRef.current = false;
        redrawRef.current?.();
        resolve(blob);
      }, 'image/jpeg', 1.0);
      });
    };

    return () => {
      exportBlobRef.current = null;
    };
  }, [exportBlobRef, vertexRingAnalysis.waitUntilReady]);

  const canvasUnitsPerPixel = (event: React.PointerEvent<HTMLCanvasElement>) => {
    const rect = event.currentTarget.getBoundingClientRect();
    return rect.width > 0 ? 25 / rect.width : 0.25;
  };

  const viewportPoint = (canvas: HTMLCanvasElement, point: Point2): Point2 => {
    const rect = canvas.getBoundingClientRect();
    const frame = getCenteredSquareFrame(rect.width, rect.height);
    return fromCenteredSquarePoint(frame, {
      x: point.x - rect.left,
      y: point.y - rect.top,
    });
  };

  const startSinglePointer = (point: Point2, kind: 'orbit' | 'pan' = 'orbit') => {
    gestureRef.current = {
      kind,
      startX: point.x,
      startY: point.y,
      startPanX: panX,
      startPanY: panY,
      startZoom: zoom,
    };
  };

  const handlePointerDown = (event: React.PointerEvent<HTMLCanvasElement>) => {
    event.preventDefault();
    event.currentTarget.setPointerCapture?.(event.pointerId);
    pointersRef.current.set(event.pointerId, { x: event.clientX, y: event.clientY });
    const pointers = Array.from(pointersRef.current.values());
    if (pointers.length === 1) {
      startSinglePointer(pointers[0], event.button === 1 || event.shiftKey ? 'pan' : 'orbit');
    } else if (pointers.length >= 2) {
      const [a, b] = pointers;
      gestureRef.current = {
        kind: 'twoFinger',
        startX: 0,
        startY: 0,
        startPanX: panX,
        startPanY: panY,
        startZoom: zoom,
        startDistance: distance(a, b),
        startMidpoint: midpoint(a, b),
      };
    }
  };

  const handlePointerMove = (event: React.PointerEvent<HTMLCanvasElement>) => {
    if (!pointersRef.current.has(event.pointerId)) return;
    event.preventDefault();
    pointersRef.current.set(event.pointerId, { x: event.clientX, y: event.clientY });
    const pointers = Array.from(pointersRef.current.values());
    const gesture = gestureRef.current;
    if (!gesture) return;

    if (pointers.length >= 2 && gesture.kind === 'twoFinger') {
      const currentMidpoint = midpoint(pointers[0], pointers[1]);
      const currentDistance = distance(pointers[0], pointers[1]);
      const scale = currentDistance / Math.max(gesture.startDistance ?? 1, 1);
      const canvas = event.currentTarget;
      const startMidpoint = gesture.startMidpoint ?? currentMidpoint;
      const startScreen = viewportPoint(canvas, startMidpoint);
      const currentScreen = viewportPoint(canvas, currentMidpoint);
      const nextZoom = clampZoom(gesture.startZoom * scale);
      const anchorX = (startScreen.x - 50 - gesture.startPanX) / Math.max(gesture.startZoom, 0.0001);
      const anchorY = (startScreen.y - 50 - gesture.startPanY) / Math.max(gesture.startZoom, 0.0001);

      // Keep the world point that was under the initial finger midpoint under
      // the live midpoint while zooming and translating together.
      onZoomChange(nextZoom);
      onPanChange(
        currentScreen.x - 50 - anchorX * nextZoom,
        currentScreen.y - 50 - anchorY * nextZoom,
      );
      return;
    }

    if (pointers.length === 1 && gesture.kind === 'pan') {
      const units = canvasUnitsPerPixel(event);
      onPanChange(
        gesture.startPanX + (event.clientX - gesture.startX) * units,
        gesture.startPanY + (event.clientY - gesture.startY) * units,
      );
    } else if (pointers.length === 1 && gesture.kind === 'orbit') {
      const dragHandler = interactionMode === 'cluster' ? onClusterDrag : onCameraDrag;
      dragHandler(
        event.clientX - gesture.startX,
        event.clientY - gesture.startY,
      );
      gesture.startX = event.clientX;
      gesture.startY = event.clientY;
    }
  };

  const endPointer = (event: React.PointerEvent<HTMLCanvasElement>) => {
    const wasTwoFinger = gestureRef.current?.kind === 'twoFinger';
    pointersRef.current.delete(event.pointerId);
    if (wasTwoFinger) {
      if (pointersRef.current.size === 1) {
        // Re-latch the current view center before continuing with one-finger
        // rotation so the new orbit target follows the visible pose.
        const remaining = Array.from(pointersRef.current.values())[0];
        startSinglePointer(remaining, 'orbit');
      } else {
        gestureRef.current = null;
      }
      return;
    }
    if (pointersRef.current.size === 1) {
      const remaining = Array.from(pointersRef.current.values())[0];
      startSinglePointer(remaining, 'orbit');
    } else if (pointersRef.current.size === 0) {
      gestureRef.current = null;
    }
  };

  const handleWheel = (event: React.WheelEvent<HTMLCanvasElement>) => {
    event.preventDefault();
    onZoomChange(clampZoom(zoom * Math.exp(-event.deltaY * 0.0015)));
  };

  return (
    <canvas
      ref={node => {
        canvasRef.current = node;
        if (externalCanvasRef) externalCanvasRef.current = node;
      }}
      data-heisenberg-contour-canvas="true"
      data-contour-source-polygons={contourSourceEnabled && geometryMode === 'spectre' ? patch.tiles.length : 0}
      data-contour-overlay-points={contourOverlay?.points.length
        ? contourOverlay.points.length / CONTOUR_OVERLAY_POINT_STRIDE
        : 0}
      tabIndex={0}
      role="img"
      aria-label="Spectre explicit graph plane camera preview"
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
      onPointerUp={endPointer}
      onPointerCancel={endPointer}
      onLostPointerCapture={() => {
        pointersRef.current.clear();
        gestureRef.current = null;
      }}
      onWheel={handleWheel}
      style={{
        position: 'absolute',
        inset: 20,
        width: 'calc(100% - 40px)',
        height: 'calc(100% - 40px)',
        display: 'block',
        background: backgroundColor,
        touchAction: 'none',
        overflow: 'hidden',
        cursor: pointersRef.current.size > 0 ? 'grabbing' : 'grab',
      }}
    />
  );
}
