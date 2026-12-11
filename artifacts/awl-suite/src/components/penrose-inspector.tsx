import { useHeisenbergVectorSource } from './heisenberg-conway-export';
import { projectedGridPacket } from '@/lib/conway-way/heisenberg-export';
import React, { useEffect, useMemo, useRef } from 'react';
import { DEFAULT_VERTEX_RING_STYLE, vertexGeometryFromPolygons, type VertexRingStyle } from '@/vertex-rings';
import { useVertexRingAnalysis } from '@/hooks/use-vertex-ring-analysis';
import { drawVertexRings } from '@/vertex-ring-drawing';
import { quatRotateVector, type Quat } from '@/lib/quaternion';
import {
  fromCenteredSquarePoint,
  getCenteredSquareFrame,
} from '@/lib/geometry-frame';
import {
  createPenroseRhombusPatch,
  type PenroseRhombus,
} from '@/penrose-geometry';
import {
  DEFAULT_PERLIN_NOISE_SETTINGS,
  getPaletteBounds,
  getPerlinNoiseColor,
  type PaletteBounds,
  type PerlinNoiseSettings,
  type SpectreBlendMode,
  type SpectrePaletteMode,
  spectreBlendSourceColor,
  spectreCompositeOperation,
} from '@/spectre-palette';
import {
  CONTOUR_OVERLAY_POINT_STRIDE,
  captureVisibleContourSource,
  drawContourOverlay,
  type ContourOverlay,
  type HeisenbergContourSource,
} from '@/pages/contour-helper/contour-overlay';

type CameraPosition = [number, number, number];

type PenroseInspectorProps = {
  generation: number;
  rotationDeg: number;
  zoom: number;
  cameraTravel: number;
  telephotoOptical: number;
  cameraPosition: CameraPosition;
  clusterPosition: CameraPosition;
  clusterOrientation: Quat;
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
  onZoomChange: (zoom: number) => void;
  onPanChange: (panX: number, panY: number) => void;
  onCameraDrag: (dx: number, dy: number) => void;
  onClusterDrag: (dx: number, dy: number) => void;
};

function vividColor(color: string, amount: number) {
  const clean = color.replace('#', '');
  if (clean.length !== 6) return color;
  const channels = [0, 2, 4].map(index => parseInt(clean.slice(index, index + 2), 16));
  const average = channels.reduce((sum, value) => sum + value, 0) / 3;
  const factor = 1 + Math.max(0, amount - 1) * 0.32;
  return `rgb(${channels.map(value => Math.max(0, Math.min(255, Math.round(average + (value - average) * factor)))).join(',')})`;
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
  const start = parse(first);
  const end = parse(second);
  const t = Math.max(0, Math.min(1, amount));
  const channel = (from: number, to: number) =>
    Math.round(from + (to - from) * t).toString(16).padStart(2, '0');
  return `#${channel(start.r, end.r)}${channel(start.g, end.g)}${channel(start.b, end.b)}`;
}

function projectPoint(
  point: { x: number; y: number },
  center: { x: number; y: number },
  scale: number,
  zoom: number,
  panX: number,
  panY: number,
  rotationDeg: number,
  cameraOrientation: Quat,
  projection: number,
  cameraPosition: CameraPosition,
  clusterOrientation: Quat,
  clusterPosition: CameraPosition,
) {
  const angle = rotationDeg * Math.PI / 180;
  const cos = Math.cos(angle);
  const sin = Math.sin(angle);
  const local = {
    x: (point.x - center.x) * cos - (point.y - center.y) * sin,
    y: (point.x - center.x) * sin + (point.y - center.y) * cos,
  };
  const rotated = quatRotateVector(clusterOrientation, [local.x, local.y, 0]);
  const relativeWorld: [number, number, number] = [
    rotated[0] + clusterPosition[0] - cameraPosition[0],
    rotated[1] + clusterPosition[1] - cameraPosition[1],
    rotated[2] + clusterPosition[2] - cameraPosition[2],
  ];
  const [x0, y0, z] = quatRotateVector(cameraOrientation, relativeWorld);
  const target = quatRotateVector(cameraOrientation, [
    clusterPosition[0] - cameraPosition[0],
    clusterPosition[1] - cameraPosition[1],
    clusterPosition[2] - cameraPosition[2],
  ]);
  const perspective = projection <= 0.05 ? 0 : Math.min(1, projection / 2);
  const targetDepth = -target[2];
  const depth = targetDepth * (1 - perspective) + (-z) * perspective;
  const nearClip = Math.max(0.35, Math.abs(targetDepth) * 0.08);
  const opticalDistance = Math.max(3.5, 28 - projection * 5);
  const opticalDepth = Math.max(nearClip, depth);
  const depthFactor = perspective === 0 ? 1 : opticalDistance / opticalDepth;
  const fisheye = Math.max(0, Math.min(1, projection - 3));
  const radius = Math.min(1.4, Math.hypot(x0, y0) / 12);
  const fisheyeFactor = 1 + fisheye * 0.85 * radius * radius;
  const x = x0 * depthFactor * fisheyeFactor;
  const y = y0 * depthFactor * fisheyeFactor;
  return {
    x: 50 + x * scale * zoom + panX,
    y: 50 - y * scale * zoom + panY,
    z,
    visible: projection <= 0.05 || depth > nearClip,
    depthFactor,
    viewDepth: depth,
    targetViewDepth: targetDepth,
    cameraDistance3D: Math.hypot(relativeWorld[0], relativeWorld[1], relativeWorld[2]),
    targetDistance3D: Math.hypot(target[0], target[1], target[2]),
  };
}

type PenroseProjectedPoint = ReturnType<typeof projectPoint>;

function atmosphericFade(points: PenroseProjectedPoint[], strength: number) {
  if (points.length === 0) return 0;
  const viewDepth = points.reduce((sum, point) => sum + point.viewDepth, 0) / points.length;
  const targetDepth = points.reduce((sum, point) => sum + point.targetViewDepth, 0) / points.length;
  const fadeRange = Math.max(1, Math.abs(targetDepth) * 0.7);
  const normalized = Math.max(0, Math.min(1, (viewDepth - targetDepth) / fadeRange));
  const smooth = normalized * normalized * (3 - 2 * normalized);
  return smooth * Math.max(0, Math.min(1, strength));
}

function depthBandBlur(points: PenroseProjectedPoint[], focusDepth: number, focusWidth: number) {
  if (points.length === 0) return 0;
  const viewDepth = points.reduce((sum, point) => sum + point.viewDepth, 0) / points.length;
  const targetDepth = points.reduce((sum, point) => sum + point.targetViewDepth, 0) / points.length;
  const sphereScale = Math.max(1, Math.abs(targetDepth));
  const focusRadius = sphereScale * (1.5 - Math.max(0, Math.min(1, focusDepth)));
  const halfBand = Math.max(0.08, sphereScale * Math.max(0.05, Math.min(1, focusWidth)) * 0.5);
  const distanceOutsideBand = Math.max(0, Math.abs(viewDepth - focusRadius) - halfBand);
  return Math.max(0, Math.min(1, distanceOutsideBand / Math.max(0.25, sphereScale)));
}

function depthStrutWidthFactor(points: PenroseProjectedPoint[], projection: number) {
  if (projection <= 0.05 || points.length === 0) return 1;
  const meanDepthFactor = points.reduce((sum, point) => sum + point.depthFactor, 0) / points.length;
  // Match Spectre's bounded perspective curve: nearby geometry gets thicker,
  // distant geometry tapers down, but never becomes unreadably thin.
  return Math.max(0.22, Math.min(6.5, Math.pow(Math.max(0.01, meanDepthFactor), 2.2)));
}

function stableTileHash(value: string) {
  let hash = 2166136261;
  for (let index = 0; index < value.length; index += 1) {
    hash ^= value.charCodeAt(index);
    hash = Math.imul(hash, 16777619);
  }
  return hash >>> 0;
}

function penroseEdgeKey(a: { x: number; y: number }, b: { x: number; y: number }) {
  const pointKey = (point: { x: number; y: number }) =>
    `${Math.round(point.x * 100000)},${Math.round(point.y * 100000)}`;
  const first = pointKey(a);
  const second = pointKey(b);
  return first < second ? `${first}|${second}` : `${second}|${first}`;
}

function buildPenroseAdjacency(tiles: PenroseRhombus[]) {
  const adjacency = new Map<string, Set<string>>();
  const edgeOwners = new Map<string, string[]>();
  tiles.forEach(tile => {
    adjacency.set(tile.id, new Set());
    tile.vertices.forEach((point, index) => {
      const next = tile.vertices[(index + 1) % tile.vertices.length];
      const key = penroseEdgeKey(point, next);
      const owners = edgeOwners.get(key) ?? [];
      owners.push(tile.id);
      edgeOwners.set(key, owners);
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
  return adjacency;
}

function colorPenroseGraph(
  nodes: string[],
  adjacency: Map<string, Set<string>>,
  colorCount: number,
) {
  const orderedNodes = [...nodes].sort((left, right) => (
    (adjacency.get(right)?.size ?? 0) - (adjacency.get(left)?.size ?? 0)
    || stableTileHash(left) - stableTileHash(right)
    || left.localeCompare(right)
  ));
  const colors = new Map<string, number>();
  const usage = Array.from({ length: colorCount }, () => 0);
  orderedNodes.forEach(node => {
    const used = new Set<number>();
    adjacency.get(node)?.forEach(neighbor => {
      const color = colors.get(neighbor);
      if (color !== undefined) used.add(color);
    });
    const available = Array.from({ length: colorCount }, (_, color) => color)
      .filter(color => !used.has(color));
    const color = (available.length > 0 ? available : Array.from({ length: colorCount }, (_, index) => index))
      .sort((left, right) => usage[left] - usage[right] || left - right)[0] ?? 0;
    colors.set(node, color);
    usage[color] += 1;
  });
  return colors;
}

function buildPenroseLocalColorIndices(tiles: PenroseRhombus[], colorCount: number) {
  const adjacency = buildPenroseAdjacency(tiles);
  return colorPenroseGraph(tiles.map(tile => tile.id), adjacency, colorCount);
}

function buildPenroseStructuralHierarchyIndices(tiles: PenroseRhombus[]) {
  const tileAdjacency = buildPenroseAdjacency(tiles);
  const tilesById = new Map(tiles.map(tile => [tile.id, tile]));
  const bucketSize = tiles.length > 10000 ? 6 : tiles.length > 1000 ? 4 : 3;
  const parentKeyForTile = (tile: PenroseRhombus) => {
    const latticePart = tile.id.split(':')[0];
    const coordinates = latticePart.split(',').map(Number);
    if (coordinates.length !== 5 || coordinates.some(value => !Number.isFinite(value))) {
      return `fallback:${Math.floor(tile.center.x / bucketSize)}:${Math.floor(tile.center.y / bucketSize)}`;
    }
    return coordinates.map(value => Math.floor(value / bucketSize)).join(',');
  };
  const parentTiles = new Map<string, string[]>();
  tiles.forEach(tile => {
    const key = parentKeyForTile(tile);
    const members = parentTiles.get(key) ?? [];
    members.push(tile.id);
    parentTiles.set(key, members);
  });

  const parentAdjacency = new Map<string, Set<string>>();
  parentTiles.forEach((_members, key) => parentAdjacency.set(key, new Set()));
  tileAdjacency.forEach((neighbors, tileId) => {
    const tile = tilesById.get(tileId);
    if (!tile) return;
    const parentKey = parentKeyForTile(tile);
    neighbors.forEach(neighborId => {
      const neighbor = tilesById.get(neighborId);
      if (!neighbor) return;
      const neighborKey = parentKeyForTile(neighbor);
      if (parentKey === neighborKey) return;
      parentAdjacency.get(parentKey)?.add(neighborKey);
      parentAdjacency.get(neighborKey)?.add(parentKey);
    });
  });

  const parentColors = colorPenroseGraph(Array.from(parentTiles.keys()), parentAdjacency, 4);
  const tileColors = new Map<string, number>();
  parentTiles.forEach((members, parentKey) => {
    const localColors = colorPenroseGraph(members, tileAdjacency, 4);
    const family = parentColors.get(parentKey) ?? 0;
    members.forEach(tileId => {
      tileColors.set(tileId, family * 4 + (localColors.get(tileId) ?? 0));
    });
  });
  return tileColors;
}

function buildPenroseBalancedToneIndices(tiles: PenroseRhombus[], toneCount: number) {
  const orderedTiles = [...tiles].sort((left, right) => (
    stableTileHash(left.id) - stableTileHash(right.id)
    || left.id.localeCompare(right.id)
  ));
  const toneIndices = new Map<string, number>();
  orderedTiles.forEach((tile, index) => {
    toneIndices.set(tile.id, index % toneCount);
  });
  return toneIndices;
}

function tileColor(
  tile: PenroseRhombus,
  mode: SpectrePaletteMode,
  colors: string[],
  localColorIndices?: Map<string, number>,
  rotationDeg = 0,
  perlinSettings: PerlinNoiseSettings = DEFAULT_PERLIN_NOISE_SETTINGS,
  perlinBounds?: PaletteBounds,
) {
  if (colors.length === 0) return '#94a3b8';
  if (mode === 'perlinNoise') {
    return getPerlinNoiseColor(tile.center, colors, perlinSettings, perlinBounds);
  }
  if (mode === 'grayscale') return colors[(tile.kind === 'thick' ? 1 : 3) % colors.length];
  if (mode === 'coherent') return colors[(tile.kind === 'thick' ? 2 : 5) % colors.length];
  if (mode === 'penroseAngle') {
    const normalized = (
      ((tile.orientation + rotationDeg * Math.PI / 180) % Math.PI) + Math.PI
    ) % Math.PI;
    const orientationIndex = Math.round(normalized / Math.PI * 5) % 5;
    const kindOffset = tile.kind === 'thin' ? 1 : 0;
    return colors[(orientationIndex * 2 + kindOffset) % Math.min(10, colors.length)];
  }
  if (
    mode === 'danzerAngle'
    || mode === 'danzerPhaseFlip'
    || mode === 'danzerAngleFlip'
    || mode === 'danzerScaleHierarchy'
  ) {
    const normalized = (
      ((tile.orientation + rotationDeg * Math.PI / 180) % (Math.PI * 2)) + Math.PI * 2
    ) % (Math.PI * 2);
    return colors[Math.round(normalized / (Math.PI * 2) * colors.length) % colors.length];
  }
  if (
    mode === 'grayscaleEight'
    || mode === 'fourColor'
    || mode === 'localEight'
    || mode === 'penroseStructuralHierarchy'
  ) {
    const colorCount = mode === 'grayscaleEight'
      ? 8
      : mode === 'fourColor'
        ? 4
        : mode === 'localEight'
          ? 8
          : 16;
    return colors[(localColorIndices?.get(tile.id) ?? 0) % Math.min(colorCount, colors.length)];
  }
  if (mode === 'angle') {
    const normalized = ((tile.orientation % Math.PI) + Math.PI) % Math.PI;
    return colors[Math.round(normalized / Math.PI * colors.length) % colors.length];
  }
  return colors[stableTileHash(tile.id) % colors.length];
}

function drawStroke(
  context: CanvasRenderingContext2D,
  color: string,
  lineWidth: number,
  opacity: number,
  knockout: number,
  knockoutColor: string,
  blendMode: SpectreBlendMode = 'source-over',
) {
  context.lineJoin = 'round';
  context.lineCap = 'round';
  if (knockout > 0) {
    context.strokeStyle = spectreBlendSourceColor(knockoutColor, blendMode);
    context.globalAlpha = opacity;
    context.lineWidth = lineWidth + knockout * 2;
    context.stroke();
  }
  context.strokeStyle = spectreBlendSourceColor(color, blendMode);
  context.globalAlpha = opacity;
  context.lineWidth = lineWidth;
  context.stroke();
  context.globalAlpha = 1;
}

export function PenroseInspector({
  generation,
  rotationDeg,
  zoom,
  cameraTravel,
  telephotoOptical,
  cameraPosition,
  clusterPosition,
  clusterOrientation,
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
  onZoomChange,
  onPanChange,
  onCameraDrag,
  onClusterDrag,
}: PenroseInspectorProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const vectorCapture = useHeisenbergVectorSource();
  const previousFramesRef = useRef<HTMLCanvasElement[]>([]);
  const blurLayersRef = useRef<Array<{ canvas: HTMLCanvasElement; context: CanvasRenderingContext2D }>>([]);
  const redrawRef = useRef<(() => void) | null>(null);
  const exportCleanRef = useRef(false);
  const initializedViewRef = useRef(false);
  const fittedViewCacheRef = useRef<{
    key: string;
    scale: number;
    center: { x: number; y: number };
  } | null>(null);
  const pointersRef = useRef(new Map<number, { x: number; y: number }>());
  const gestureRef = useRef<{
    kind: 'orbit' | 'twoFinger';
    startX: number;
    startY: number;
    startDistance?: number;
    startMidpoint?: { x: number; y: number };
    startZoom: number;
    startPanX: number;
    startPanY: number;
  } | null>(null);
  const tiles = useMemo(() => createPenroseRhombusPatch(generation), [generation]);
  const contourCaptureRef = useRef<(() => HeisenbergContourSource) | null>(null);
  useEffect(() => {
    if (!contourSourceEnabled || !onContourSourceChange) return;
    onContourSourceChange({
      sourceLabel: `Penrose rhombs · L${generation}`,
      polygons: tiles,
      captureVisible: () => contourCaptureRef.current?.() ?? null,
    });
  }, [contourSourceEnabled, generation, onContourSourceChange, tiles]);
  const perlinBounds = useMemo(
    () => getPaletteBounds(tiles.map(tile => tile.center)),
    [tiles],
  );
  const vertexOverlayActive = showVertices || vertexStyle.secondaryVertices || vertexStyle.rings;
  const vertexGeometry = useMemo(
    () => vertexGeometryFromPolygons(vertexOverlayActive ? tiles.map(tile => tile.vertices) : []),
    [tiles, vertexOverlayActive],
  );
  const vertexRingAnalysis = useVertexRingAnalysis(vertexGeometry, vertexStyle);
  const localColorIndices = useMemo(
    () => paletteMode === 'grayscaleEight'
      ? buildPenroseBalancedToneIndices(tiles, 8)
      : paletteMode === 'fourColor'
      ? buildPenroseLocalColorIndices(tiles, 4)
      : paletteMode === 'localEight'
        ? buildPenroseLocalColorIndices(tiles, 8)
        : paletteMode === 'penroseStructuralHierarchy'
          ? buildPenroseStructuralHierarchyIndices(tiles)
        : undefined,
    [paletteMode, tiles],
  );

  useEffect(() => {
    if (initializedViewRef.current) return;
    initializedViewRef.current = true;
    onZoomChange(1);
    onPanChange(0, 0);
  }, [onPanChange, onZoomChange]);

  useEffect(() => {
    if (externalCanvasRef) externalCanvasRef.current = canvasRef.current;
    return () => {
      if (externalCanvasRef) externalCanvasRef.current = null;
    };
  }, [externalCanvasRef]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const draw = () => {
      const rect = canvas.getBoundingClientRect();
      if (rect.width <= 0 || rect.height <= 0) return;
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const width = Math.max(1, Math.round(rect.width * dpr));
      const height = Math.max(1, Math.round(rect.height * dpr));
      if (canvas.width !== width || canvas.height !== height) {
        canvas.width = width;
        canvas.height = height;
      }
      const context = canvas.getContext('2d');
      if (!context) return;
      context.setTransform(dpr, 0, 0, dpr, 0, 0);
      context.clearRect(0, 0, rect.width, rect.height);
      context.fillStyle = backgroundColor;
      context.fillRect(0, 0, rect.width, rect.height);

      const blurLayers = blurLayersRef.current;
      for (let index = 0; index < 6; index += 1) {
        let layer = blurLayers[index];
        if (!layer) {
          const layerCanvas = document.createElement('canvas');
          const layerContext = layerCanvas.getContext('2d');
          if (!layerContext) return;
          layer = { canvas: layerCanvas, context: layerContext };
          blurLayers[index] = layer;
        }
        const layerWidth = Math.max(1, Math.ceil(rect.width * 0.5));
        const layerHeight = Math.max(1, Math.ceil(rect.height * 0.5));
        if (layer.canvas.width !== layerWidth || layer.canvas.height !== layerHeight) {
          layer.canvas.width = layerWidth;
          layer.canvas.height = layerHeight;
        }
        layer.context.setTransform(0.5, 0, 0, 0.5, 0, 0);
        layer.context.clearRect(0, 0, rect.width, rect.height);
        layer.context.globalCompositeOperation = spectreCompositeOperation(blendMode);
        layer.context.globalAlpha = 1;
        layer.context.filter = 'none';
      }
      const depthBlurLayer = (blur: number) => {
        const effectiveBlur = Math.max(0, Math.min(1, blur))
          * Math.max(0, Math.min(1, focusEffect));
        if (effectiveBlur <= 0.02) return context;
        const index = Math.min(5, Math.max(0, Math.ceil(effectiveBlur * 6) - 1));
        const layer = blurLayers[index];
        layer.context.filter = `blur(${Math.max(0.5, effectiveBlur * 3.5)}px)`;
        return layer.context;
      };

      if (motionTrailAmount > 0) {
        for (let index = 0; index < previousFramesRef.current.length; index += 1) {
          const frame = previousFramesRef.current[index];
          context.save();
          context.globalAlpha = Math.max(0.01, motionTrailAmount * (0.28 - index * 0.018));
          context.drawImage(frame, 0, 0, rect.width, rect.height);
          context.restore();
        }
      }

      let minX = Infinity;
      let maxX = -Infinity;
      let minY = Infinity;
      let maxY = -Infinity;
      tiles.forEach(tile => {
        tile.vertices.forEach(point => {
          minX = Math.min(minX, point.x);
          maxX = Math.max(maxX, point.x);
          minY = Math.min(minY, point.y);
          maxY = Math.max(maxY, point.y);
        });
      });
      const computedCenter = { x: (minX + maxX) / 2, y: (minY + maxY) / 2 };
      const fittedScale = 72 / Math.max(maxX - minX, maxY - minY, 1);
      const scaleKey = `penrose:${rect.width}:${rect.height}`;
      if (fittedViewCacheRef.current?.key !== scaleKey) {
        fittedViewCacheRef.current = { key: scaleKey, scale: fittedScale, center: computedCenter };
      }
      const { scale, center } = fittedViewCacheRef.current;
       const frame = getCenteredSquareFrame(rect.width, rect.height);
      const toCanvasPoint = (point: PenroseProjectedPoint) => ({
         x: frame.offsetX + point.x / 100 * frame.size,
         y: frame.offsetY + point.y / 100 * frame.size,
      });
      contourCaptureRef.current = () => captureVisibleContourSource(
        `Penrose rhombs · L${generation}`, tiles, point => {
          const projected = projectPoint(point, center, scale, zoom, panX, panY, rotationDeg,
            cameraOrientation, projection, cameraPosition, clusterOrientation, clusterPosition);
          return { ...toCanvasPoint(projected), visible: projected.visible };
        }, rect.width, rect.height,
      );
      vectorCapture.current = () => projectedGridPacket(`Penrose · L${generation}`, tiles.map(tile => ({
        ...tile, fill: { color: vividColor(tileColor(tile, paletteMode, paletteColors, localColorIndices,
          rotationDeg, perlinSettings, perlinBounds), paletteVividness), opacity: Math.max(0, Math.min(1, paletteOpacity)) },
      })), point => {
        const projected = projectPoint(point, center, scale, zoom, panX, panY, rotationDeg,
          cameraOrientation, projection, cameraPosition, clusterOrientation, clusterPosition);
        return { ...toCanvasPoint(projected), visible: projected.visible };
      }, rect.width, rect.height, lineColor);
      const projectedTiles = tiles.map(tile => ({
        tile,
        points: tile.vertices.map(point => projectPoint(
          point,
          center,
          scale,
          zoom,
          panX,
          panY,
          rotationDeg,
          cameraOrientation,
          projection,
          cameraPosition,
          clusterOrientation,
          clusterPosition,
        )),
      })).sort((a, b) => (
        a.points.reduce((sum, point) => sum + point.z, 0) / 4
        - b.points.reduce((sum, point) => sum + point.z, 0) / 4
      ));

      context.globalCompositeOperation = spectreCompositeOperation(blendMode);
      projectedTiles.forEach(({ tile, points }) => {
        if (points.every(point => !point.visible)) return;
        const fade = atmosphericFade(points, atmosphere);
        const target = depthBlurLayer(depthBandBlur(points, focusDepth, focusWidth));
        const baseColor = tileColor(
          tile,
          paletteMode,
          paletteColors,
          localColorIndices,
          rotationDeg,
          perlinSettings,
          perlinBounds,
        );
        const fill = vividColor(
          mixHexColors(baseColor, backgroundColor, fade * 0.7),
          paletteVividness,
        );
        target.beginPath();
        points.forEach((point, pointIndex) => {
          const { x, y } = toCanvasPoint(point);
          if (pointIndex === 0) target.moveTo(x, y);
          else target.lineTo(x, y);
        });
        target.closePath();
        target.globalAlpha = paletteOpacity * (1 - fade * 0.7);
        target.fillStyle = spectreBlendSourceColor(fill, blendMode);
        target.fill();
        target.beginPath();
        points.forEach((point, pointIndex) => {
          const { x, y } = toCanvasPoint(point);
          if (pointIndex === 0) target.moveTo(x, y);
          else target.lineTo(x, y);
        });
        target.closePath();
        drawStroke(
          target,
          mixHexColors(lineColor, backgroundColor, fade * 0.5),
          Math.max(
            0.01,
            lineWidth * depthStrutWidthFactor(points, projection) * (1 - fade * 0.65),
          ),
          lineOpacity * (1 - fade * 0.65),
          knockoutOutline,
          knockoutOutlineColor,
          blendMode,
        );

        if (showLabels && !exportCleanRef.current) {
          const point = points[0];
          const { x, y } = toCanvasPoint(point);
          context.fillStyle = lineColor;
          context.font = '9px monospace';
          context.fillText(tile.kind === 'thick' ? 'T' : 't', x + 3, y - 3);
        }
      });
      context.save();
      context.globalCompositeOperation = spectreCompositeOperation(blendMode);
      blurLayers.forEach(layer => {
        context.drawImage(layer.canvas, 0, 0, rect.width, rect.height);
      });
      context.restore();
      context.globalCompositeOperation = 'source-over';

      drawVertexRings(context, vertexGeometry, point => {
        const projected = projectPoint(point, center, scale, zoom, panX, panY, rotationDeg,
          cameraOrientation, projection, cameraPosition, clusterOrientation, clusterPosition);
        return { ...toCanvasPoint(projected), visible: projected.visible };
      }, vertexStyle, showVertices, vertexRingAnalysis, rect.width, rect.height, exportCleanRef.current, blendMode);

      if (!exportCleanRef.current && showCrosshair) {
        context.strokeStyle = 'rgba(100,116,139,0.22)';
        context.lineWidth = Math.max(0.5, dpr * 0.4);
        context.beginPath();
        context.moveTo(rect.width * 0.08, rect.height * 0.5);
        context.lineTo(rect.width * 0.92, rect.height * 0.5);
        context.moveTo(rect.width * 0.5, rect.height * 0.08);
        context.lineTo(rect.width * 0.5, rect.height * 0.92);
        context.stroke();
      }
      if (!exportCleanRef.current && showAxes) {
        context.strokeStyle = '#ef4444';
        context.lineWidth = 1.5;
        context.beginPath();
        context.moveTo(rect.width * 0.5, rect.height * 0.5);
        context.lineTo(rect.width * 0.5 + 18, rect.height * 0.5);
        context.stroke();
        context.strokeStyle = '#22c55e';
        context.beginPath();
        context.moveTo(rect.width * 0.5, rect.height * 0.5);
        context.lineTo(rect.width * 0.5, rect.height * 0.5 - 18);
        context.stroke();
      }
      if (!exportCleanRef.current && showHudText) {
        context.fillStyle = lineColor;
        context.globalAlpha = 0.88;
        context.font = '10px monospace';
        context.fillText(`PENROSE RHOMBS · G${generation} · ${tiles.length} TILES · 5-FOLD · ${projection < 0.5 ? 'ORTHO' : 'PERSPECTIVE'}`, rect.width * 0.08, rect.height * 0.92);
        context.globalAlpha = 1;
      }

      if (contourOverlay) {
        drawContourOverlay(context, contourOverlay, point => {
          const projected = projectPoint(point, center, scale, zoom, panX, panY, rotationDeg,
            cameraOrientation, projection, cameraPosition, clusterOrientation, clusterPosition);
          return { ...toCanvasPoint(projected), visible: projected.visible };
        });
      }

      if (motionTrailAmount > 0) {
        const snapshot = document.createElement('canvas');
        snapshot.width = width;
        snapshot.height = height;
        snapshot.getContext('2d')?.drawImage(canvas, 0, 0);
        previousFramesRef.current.unshift(snapshot);
        previousFramesRef.current = previousFramesRef.current.slice(0, 12);
      } else {
        previousFramesRef.current = [];
      }
    };
    redrawRef.current = draw;
    const frame = requestAnimationFrame(draw);
    const observer = new ResizeObserver(draw);
    observer.observe(canvas);
    return () => {
      cancelAnimationFrame(frame);
      observer.disconnect();
      if (redrawRef.current === draw) redrawRef.current = null;
    };
  }, [
    backgroundColor,
    blendMode,
    atmosphere,
    focusDepth,
    focusWidth,
    focusEffect,
    cameraOrientation,
    cameraPosition,
    clusterOrientation,
    clusterPosition,
    contourOverlay,
    generation,
    knockoutOutline,
    knockoutOutlineColor,
    lineColor,
    lineOpacity,
    lineWidth,
    motionTrailAmount,
    paletteColors,
    paletteMode,
    perlinBounds,
    perlinSettings,
    paletteOpacity,
    paletteVividness,
    panX,
    panY,
    projection,
    rotationDeg,
    showAxes,
    showCrosshair,
    showHudText,
    showLabels,
    showVertices,
    vertexStyle,
    vertexGeometry,
    vertexRingAnalysis,
    tiles,
    zoom,
  ]);

  useEffect(() => {
    if (!exportBlobRef) return;
    exportBlobRef.current = async () => {
      await vertexRingAnalysis.waitUntilReady();
      return new Promise(resolve => {
      const canvas = canvasRef.current;
      if (!canvas || !redrawRef.current) {
        resolve(null);
        return;
      }
      exportCleanRef.current = true;
      redrawRef.current();
      canvas.toBlob(blob => {
        exportCleanRef.current = false;
        redrawRef.current?.();
        resolve(blob);
      }, 'image/jpeg', 1);
      });
    };
    return () => {
      exportBlobRef.current = null;
    };
  }, [exportBlobRef, vertexRingAnalysis.waitUntilReady]);

  const viewportPoint = (canvas: HTMLCanvasElement, point: { x: number; y: number }) => {
    const rect = canvas.getBoundingClientRect();
    const frame = getCenteredSquareFrame(rect.width, rect.height);
    return fromCenteredSquarePoint(frame, {
      x: point.x - rect.left,
      y: point.y - rect.top,
    });
  };

  return (
    <canvas
      ref={canvasRef}
      data-heisenberg-contour-canvas="true"
      data-contour-source-polygons={contourSourceEnabled ? tiles.length : 0}
      data-contour-overlay-points={contourOverlay?.points.length
        ? contourOverlay.points.length / CONTOUR_OVERLAY_POINT_STRIDE
        : 0}
      onPointerDown={event => {
        pointersRef.current.set(event.pointerId, { x: event.clientX, y: event.clientY });
        event.currentTarget.setPointerCapture(event.pointerId);
        const pointers = Array.from(pointersRef.current.values());
        if (pointers.length >= 2) {
          const [first, second] = pointers;
          gestureRef.current = {
            kind: 'twoFinger',
            startX: 0,
            startY: 0,
            startDistance: Math.hypot(second.x - first.x, second.y - first.y),
            startMidpoint: {
              x: (first.x + second.x) / 2,
              y: (first.y + second.y) / 2,
            },
            startZoom: zoom,
            startPanX: panX,
            startPanY: panY,
          };
        } else {
          gestureRef.current = {
            kind: 'orbit',
            startX: event.clientX,
            startY: event.clientY,
            startZoom: zoom,
            startPanX: panX,
            startPanY: panY,
          };
        }
      }}
      onPointerMove={event => {
        const previous = pointersRef.current.get(event.pointerId);
        if (!previous) return;
        event.preventDefault();
        const dx = event.clientX - previous.x;
        const dy = event.clientY - previous.y;
        pointersRef.current.set(event.pointerId, { x: event.clientX, y: event.clientY });
        const pointers = Array.from(pointersRef.current.values());
        const gesture = gestureRef.current;
        if (pointers.length >= 2 && gesture?.kind === 'twoFinger') {
          const [first, second] = pointers;
          const distance = Math.hypot(second.x - first.x, second.y - first.y);
          const scale = distance / Math.max(gesture.startDistance ?? 1, 1);
          const currentMidpoint = {
            x: (first.x + second.x) / 2,
            y: (first.y + second.y) / 2,
          };
          const startMidpoint = gesture.startMidpoint ?? currentMidpoint;
          const startScreen = viewportPoint(event.currentTarget, startMidpoint);
          const currentScreen = viewportPoint(event.currentTarget, currentMidpoint);
          const nextZoom = Math.max(0.05, Math.min(30, gesture.startZoom * scale));
          const anchorX = (startScreen.x - 50 - gesture.startPanX) / Math.max(gesture.startZoom, 0.0001);
          const anchorY = (startScreen.y - 50 - gesture.startPanY) / Math.max(gesture.startZoom, 0.0001);
          onZoomChange(nextZoom);
          onPanChange(
            currentScreen.x - 50 - anchorX * nextZoom,
            currentScreen.y - 50 - anchorY * nextZoom,
          );
          return;
        }
        if (pointers.length === 1 && gesture?.kind === 'orbit') {
          if (event.shiftKey) onClusterDrag(dx, dy);
          else onCameraDrag(dx, dy);
          gesture.startX = event.clientX;
          gesture.startY = event.clientY;
        }
      }}
      onPointerUp={event => {
        const wasTwoFinger = gestureRef.current?.kind === 'twoFinger';
        pointersRef.current.delete(event.pointerId);
        if (pointersRef.current.size === 1) {
          const remaining = Array.from(pointersRef.current.values())[0];
          gestureRef.current = {
            kind: 'orbit',
            startX: remaining.x,
            startY: remaining.y,
            startZoom: zoom,
            startPanX: panX,
            startPanY: panY,
          };
        } else if (wasTwoFinger || pointersRef.current.size === 0) {
          gestureRef.current = null;
        }
      }}
      onPointerCancel={event => {
        pointersRef.current.delete(event.pointerId);
        gestureRef.current = pointersRef.current.size === 1
          ? {
            kind: 'orbit',
            startX: Array.from(pointersRef.current.values())[0].x,
            startY: Array.from(pointersRef.current.values())[0].y,
            startZoom: zoom,
            startPanX: panX,
            startPanY: panY,
          }
          : null;
      }}
      style={{
        position: 'absolute',
        inset: 20,
        width: 'calc(100% - 40px)',
        height: 'calc(100% - 40px)',
        display: 'block',
        background: backgroundColor,
        touchAction: 'none',
        overflow: 'hidden',
        cursor: 'grab',
      }}
      aria-label="Penrose rhombus inspector"
    />
  );
}