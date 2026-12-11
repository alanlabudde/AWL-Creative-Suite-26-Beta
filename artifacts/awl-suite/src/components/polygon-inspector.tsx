import { useHeisenbergVectorSource } from './heisenberg-conway-export';
import { projectedGridPacket, type ProjectedPath, type ProjectedPolygon } from '@/lib/conway-way/heisenberg-export';
import React, { useDeferredValue, useEffect, useMemo, useRef } from 'react';
import { quatRotateVector, type Quat } from '@/lib/quaternion';
import { getCenteredSquareFrame } from '@/lib/geometry-frame';
import type { PolygonTile, PolygonTilingFamily } from '@/tiling-family';
import {
  DEFAULT_PERLIN_NOISE_SETTINGS,
  getPaletteBounds,
  getPerlinNoiseColor,
  type PaletteBounds,
  type PerlinNoiseSettings,
  type SpectreBlendMode,
  spectreCompositeOperation,
  spectreBlendSourceColor,
  type SpectrePaletteMode,
} from '@/spectre-palette';
import { DEFAULT_VERTEX_RING_STYLE, vertexGeometryFromPolygons, type VertexRingStyle } from '@/vertex-rings';
import { useVertexRingAnalysis } from '@/hooks/use-vertex-ring-analysis';
import { drawVertexRings } from '@/vertex-ring-drawing';
import { createSilverChairDiagonalSubdivision } from '@/silver-chair-geometry';
import type { PathFillPolygon } from '@/sphinx-path-fills';
import {
  CONTOUR_OVERLAY_POINT_STRIDE,
  captureVisibleContourSource,
  drawContourOverlay,
  type ContourOverlay,
  type HeisenbergContourSource,
} from '@/pages/contour-helper/contour-overlay';
import {
  TWIN_PEAKS_TRI_GRID,
  type TwinPeaksSearchVisualFrame,
} from '@/twin-peaks-lattice-search';

type CameraPosition = [number, number, number];
export type PolygonImageSource = ImageBitmap | HTMLImageElement;

export type PolygonInspectorProps = {
  family: PolygonTilingFamily;
  generation: number;
  danzerScaleDepth?: number;
  danzerNestedDepth?: number;
  danzerParentColorStrength?: number;
  sphinxColorInheritance?: number;
  sphinxInheritedOutlineColors?: boolean;
  sphinxComplementaryOutlines?: boolean;
  imageSource?: PolygonImageSource | null;
  imageWarpAmount?: number;
  imageOpacity?: number;
  imagePaletteOverlay?: boolean;
  imagePaletteOverlayOpacity?: number;
  fitScale?: number;
  fitFrameAspect?: boolean;
  fitBounds?: Readonly<{ minX: number; maxX: number; minY: number; maxY: number }>;
  silverChairTriangulation?: boolean;
  silverChairOverlapDiagonals?: boolean;
  silverChairDiagonalsOnly?: boolean;
  silverChairRecursiveDepthWidth?: boolean;
  silverChairRecursiveLighten?: boolean;
  centerPathOnly?: boolean;
  centerPathFills?: readonly PathFillPolygon[];
  tileColorOverride?: (tile: PolygonTile) => string;
  forceTileColorOverride?: boolean;
  tileFaceTreatment?: {
    enabled: boolean;
    lineWidth: number;
    lineColor: string;
    diagonalForTile: (tile: PolygonTile) => 0 | 1;
    colorForFace: (tile: PolygonTile, faceIndex: number, baseColor: string) => string;
  };
  sharedEdgeRendering?: boolean;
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
  sourceOnly?: boolean;
  preserveViewOnMount?: boolean;
  twinPeaksSearchOverlay?: {
    gridResolution: 'coarse' | 'medium' | 'fine';
    frame: TwinPeaksSearchVisualFrame;
  };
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

type ProjectedPoint = {
  x: number;
  y: number;
  z: number;
  visible: boolean;
  depthFactor: number;
  viewDepth: number;
  targetViewDepth: number;
};

function stableHash(value: string) {
  let hash = 2166136261;
  for (let index = 0; index < value.length; index += 1) {
    hash ^= value.charCodeAt(index);
    hash = Math.imul(hash, 16777619);
  }
  return hash >>> 0;
}

function vividColor(color: string, amount: number) {
  const clean = color.replace('#', '');
  if (clean.length !== 6) return color;
  const channels = [0, 2, 4].map(index => parseInt(clean.slice(index, index + 2), 16));
  const average = channels.reduce((sum, value) => sum + value, 0) / 3;
  const factor = 1 + Math.max(0, amount - 1) * 0.32;
  return `rgb(${channels.map(value => Math.max(
    0,
    Math.min(255, Math.round(average + (value - average) * factor)),
  )).join(',')})`;
}

function mixHexColors(first: string, second: string, amount: number) {
  const parse = (hex: string) => {
    const clean = hex.replace('#', '');
    const expanded = clean.length === 3
      ? clean.split('').map(char => char + char).join('')
      : clean;
    const value = Number.parseInt(expanded, 16);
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

function complementaryHexColor(color: string) {
  const clean = color.replace('#', '');
  if (clean.length !== 6) return color;
  const value = Number.parseInt(clean, 16);
  if (!Number.isFinite(value)) return color;
  const red = ((value >> 16) & 255) / 255;
  const green = ((value >> 8) & 255) / 255;
  const blue = (value & 255) / 255;
  const max = Math.max(red, green, blue);
  const min = Math.min(red, green, blue);
  const lightness = (max + min) / 2;
  const delta = max - min;
  if (delta < 0.0001) return color;
  const saturation = delta / (1 - Math.abs(2 * lightness - 1));
  let hue = 0;
  if (max === red) hue = ((green - blue) / delta) % 6;
  else if (max === green) hue = (blue - red) / delta + 2;
  else hue = (red - green) / delta + 4;
  hue = ((hue / 6) + 0.5 + 1) % 1;
  const chroma = (1 - Math.abs(2 * lightness - 1)) * saturation;
  const secondary = chroma * (1 - Math.abs((hue * 6) % 2 - 1));
  const match = lightness - chroma / 2;
  const sector = Math.floor(hue * 6);
  const [r, g, b] = sector === 0
    ? [chroma, secondary, 0]
    : sector === 1
      ? [secondary, chroma, 0]
      : sector === 2
        ? [0, chroma, secondary]
        : sector === 3
          ? [0, secondary, chroma]
          : sector === 4
            ? [secondary, 0, chroma]
            : [chroma, 0, secondary];
  return `#${[r, g, b].map(channel => Math.round((channel + match) * 255)
    .toString(16).padStart(2, '0')).join('')}`;
}

function deterministicPaletteOrder(seed: string, count: number) {
  return Array.from({ length: count }, (_, index) => index)
    .sort((left, right) => (
      stableHash(`${seed}:${left}`) - stableHash(`${seed}:${right}`)
      || left - right
    ));
}

/**
 * Gives every Sphinx branch a stable local color identity from the eight-color
 * Penrose palette. Each parent gets a deterministic permutation of the palette,
 * and its four children use distinct colors that avoid the parent's color.
 * This keeps the apparent randomness stable while preserving hierarchy at
 * every recursive level instead of hashing only the final leaf.
 */
function sphinxNestedPenroseColor(
  branchPath: number[],
  colors: string[],
  inheritance: number,
) {
  const colorCount = Math.min(8, colors.length);
  if (colorCount === 0) return '#94a3b8';

  let parentSlot = -1;
  let parentPath: string[] = [];
  let inheritedColor = colors[0];

  if (branchPath.length === 0) {
    const rootOrder = deterministicPaletteOrder('sphinx-nested-penrose:root', colorCount);
    return colors[rootOrder[0] ?? 0];
  }

  branchPath.forEach((childIndex, level) => {
    const parentKey = parentPath.length > 0 ? parentPath.join('.') : 'root';
    const order = deterministicPaletteOrder(
      `sphinx-nested-penrose:${level}:${parentKey}`,
      colorCount,
    );
    const available = parentSlot < 0
      ? order
      : order.filter(slot => slot !== parentSlot);
    const localSlot = available[childIndex % Math.max(1, available.length)] ?? 0;
    const localColor = colors[localSlot];
    const effectiveInheritance = Math.pow(
      Math.max(0, Math.min(1, inheritance)),
      1.45,
    );
    inheritedColor = mixHexColors(localColor, inheritedColor, effectiveInheritance);
    parentSlot = localSlot;
    parentPath = [...parentPath, String(childIndex)];
  });

  return inheritedColor;
}

function sphinxHierarchyOpacity(tile: PolygonTile, level: number) {
  const branchPath = tile.id
    .split('.')
    .slice(1)
    .map(value => Number.parseInt(value, 10))
    .filter(value => Number.isFinite(value));
  const branchOpacity = [0.96, 0.78, 0.60, 0.42][
    (branchPath[branchPath.length - 1] ?? 0) % 4
  ];
  const depthOpacity = Math.max(0.5, 0.9 - Math.max(0, level - 1) * 0.08);
  return branchOpacity * depthOpacity;
}

function sphinxBranchDepth(tile: PolygonTile) {
  return tile.id
    .split('.')
    .slice(1)
    .map(value => Number.parseInt(value, 10))
    .filter(value => Number.isFinite(value))
    .length;
}

function sphinxRecursiveLineWidth(tile: PolygonTile, generation: number, maximum: number) {
  const maxWidth = Math.max(0.01, maximum);
  const maxDepth = Math.max(1, generation);
  const depth = Math.min(maxDepth, sphinxBranchDepth(tile));
  const minimum = Math.min(maxWidth, Math.max(0.45, Math.min(1.1, maxWidth * 0.18)));
  const progress = depth / maxDepth;
  return maxWidth * Math.pow(minimum / maxWidth, progress);
}

function sphinxOutlineColor(
  baseColor: string,
  globalColor: string,
  inherited: boolean,
  complementary: boolean,
) {
  if (!inherited) return globalColor;
  return complementary ? complementaryHexColor(baseColor) : baseColor;
}

function isRecursiveLineWeightMode(
  family: PolygonTilingFamily,
  paletteMode: SpectrePaletteMode,
) {
  return paletteMode === 'sphinxNestedLineWeight'
    && (family.id === 'sphinx-rep4' || family.id === 'danzer-sevenfold');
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
): ProjectedPoint {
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
  return {
    x: 50 + x0 * depthFactor * fisheyeFactor * scale * zoom + panX,
    y: 50 - y0 * depthFactor * fisheyeFactor * scale * zoom + panY,
    z,
    visible: projection <= 0.05 || depth > nearClip,
    depthFactor,
    viewDepth: depth,
    targetViewDepth: targetDepth,
  };
}

function atmosphericFade(points: ProjectedPoint[], strength: number) {
  if (points.length === 0) return 0;
  const viewDepth = points.reduce((sum, point) => sum + point.viewDepth, 0) / points.length;
  const targetDepth = points.reduce((sum, point) => sum + point.targetViewDepth, 0) / points.length;
  const fadeRange = Math.max(1, Math.abs(targetDepth) * 0.7);
  const normalized = Math.max(0, Math.min(1, (viewDepth - targetDepth) / fadeRange));
  const smooth = normalized * normalized * (3 - 2 * normalized);
  return smooth * Math.max(0, Math.min(1, strength));
}

function depthBandBlur(points: ProjectedPoint[], focusDepth: number, focusWidth: number) {
  if (points.length === 0) return 0;
  const viewDepth = points.reduce((sum, point) => sum + point.viewDepth, 0) / points.length;
  const targetDepth = points.reduce((sum, point) => sum + point.targetViewDepth, 0) / points.length;
  const sphereScale = Math.max(1, Math.abs(targetDepth));
  const focusRadius = sphereScale * (1.5 - Math.max(0, Math.min(1, focusDepth)));
  const halfBand = Math.max(0.08, sphereScale * Math.max(0.05, Math.min(1, focusWidth)) * 0.5);
  const distanceOutsideBand = Math.max(0, Math.abs(viewDepth - focusRadius) - halfBand);
  return Math.max(0, Math.min(1, distanceOutsideBand / Math.max(0.25, sphereScale)));
}

function depthWidthFactor(points: ProjectedPoint[], projection: number) {
  if (projection <= 0.05 || points.length === 0) return 1;
  const meanDepthFactor = points.reduce((sum, point) => sum + point.depthFactor, 0) / points.length;
  return Math.max(0.22, Math.min(6.5, Math.pow(Math.max(0.01, meanDepthFactor), 2.2)));
}

function imageDimensions(source: PolygonImageSource) {
  if (source instanceof HTMLImageElement) {
    return { width: source.naturalWidth || source.width, height: source.naturalHeight || source.height };
  }
  return { width: source.width, height: source.height };
}

function drawCoverImage(
  context: CanvasRenderingContext2D,
  source: PolygonImageSource,
  width: number,
  height: number,
) {
  const { width: sourceWidth, height: sourceHeight } = imageDimensions(source);
  if (!sourceWidth || !sourceHeight) return;
  const scale = Math.max(width / sourceWidth, height / sourceHeight);
  const drawWidth = sourceWidth * scale;
  const drawHeight = sourceHeight * scale;
  context.drawImage(
    source,
    (width - drawWidth) / 2,
    (height - drawHeight) / 2,
    drawWidth,
    drawHeight,
  );
}

function drawDanzerImageFragment(
  context: CanvasRenderingContext2D,
  source: PolygonImageSource,
  tile: PolygonTile,
  points: ProjectedPoint[],
  toCanvasPoint: (point: ProjectedPoint) => { x: number; y: number },
  width: number,
  height: number,
  warpAmount: number,
  opacity: number,
) {
  if (warpAmount <= 0 || opacity <= 0 || points.length < 3) return;
  const canvasPoints = points.map(toCanvasPoint);
  const center = canvasPoints.reduce(
    (sum, point) => ({ x: sum.x + point.x, y: sum.y + point.y }),
    { x: 0, y: 0 },
  );
  center.x /= canvasPoints.length;
  center.y /= canvasPoints.length;
  const phase = tile.orientation * Math.PI / 7;
  const hand = danzerHand(tile);
  context.save();
  context.beginPath();
  canvasPoints.forEach((point, index) => {
    if (index === 0) context.moveTo(point.x, point.y);
    else context.lineTo(point.x, point.y);
  });
  context.closePath();
  context.clip();
  context.globalAlpha = opacity * Math.min(1, warpAmount);
  context.translate(center.x, center.y);
  context.rotate(phase * warpAmount);
  if (hand === 1) context.scale(-1, 1);
  const localScale = 1 + Math.min(0.18, warpAmount * 0.18);
  context.scale(localScale, localScale);
  context.translate(-center.x, -center.y);
  drawCoverImage(context, source, width, height);
  context.restore();
}

function danzerHand(tile: PolygonTile): 0 | 1 {
  if (tile.hand === 0 || tile.hand === 1) return tile.hand;
  const [a, b, c] = tile.vertices;
  const area = (b.x - a.x) * (c.y - a.y) - (b.y - a.y) * (c.x - a.x);
  return area < 0 ? 1 : 0;
}

function triangleArea(tile: PolygonTile) {
  const [a, b, c] = tile.vertices;
  return Math.abs(
    (b.x - a.x) * (c.y - a.y) - (b.y - a.y) * (c.x - a.x),
  ) / 2;
}

function ancestorKey(tile: PolygonTile, depth: number) {
  const parts = tile.id.split('.');
  return parts.slice(
    0,
    Math.min(parts.length, Math.max(0, Math.round(depth)) + 1),
  ).join('.');
}

function hierarchyEdgeKey(
  first: { x: number; y: number },
  second: { x: number; y: number },
) {
  const pointKey = (point: { x: number; y: number }) =>
    `${Math.round(point.x * 100000000)},${Math.round(point.y * 100000000)}`;
  const firstKey = pointKey(first);
  const secondKey = pointKey(second);
  return firstKey < secondKey ? `${firstKey}|${secondKey}` : `${secondKey}|${firstKey}`;
}

/**
 * Colors exact Danzer ancestor regions with the same deterministic four-color
 * map used by the primary palette. The leaves inherit their region color so
 * the depth control reveals the substitution hierarchy without recoloring
 * individual triangles independently.
 */
type DanzerColorGroups = Map<string, number>;

function buildDanzerFourColorGroups(
  tiles: readonly PolygonTile[],
  groupKeyForTile: (tile: PolygonTile) => string,
  balanceFourColors = false,
): DanzerColorGroups {
  const groups = new Map<string, PolygonTile[]>();
  tiles.forEach(tile => {
    const key = groupKeyForTile(tile);
    const group = groups.get(key) ?? [];
    group.push(tile);
    groups.set(key, group);
  });

  const groupStats = new Map<string, { area: number; cell: string }>();
  let minX = Infinity;
  let maxX = -Infinity;
  let minY = Infinity;
  let maxY = -Infinity;
  tiles.forEach(tile => tile.vertices.forEach(point => {
    minX = Math.min(minX, point.x);
    maxX = Math.max(maxX, point.x);
    minY = Math.min(minY, point.y);
    maxY = Math.max(maxY, point.y);
  }));
  const rangeX = Math.max(1e-9, maxX - minX);
  const rangeY = Math.max(1e-9, maxY - minY);
  const cellForPoint = (x: number, y: number) => {
    const column = Math.max(0, Math.min(2, Math.floor(((x - minX) / rangeX) * 3)));
    const row = Math.max(0, Math.min(2, Math.floor(((y - minY) / rangeY) * 3)));
    return `${column}:${row}`;
  };
  const spatialAreaTotals = new Map<string, number>();
  groups.forEach((group, key) => {
    let area = 0;
    let weightedX = 0;
    let weightedY = 0;
    group.forEach(tile => {
      const tileArea = triangleArea(tile);
      area += tileArea;
      weightedX += tile.center.x * tileArea;
      weightedY += tile.center.y * tileArea;
    });
    const centerX = area > 0 ? weightedX / area : group[0]?.center.x ?? 0;
    const centerY = area > 0 ? weightedY / area : group[0]?.center.y ?? 0;
    const cell = cellForPoint(centerX, centerY);
    groupStats.set(key, { area, cell });
    spatialAreaTotals.set(cell, (spatialAreaTotals.get(cell) ?? 0) + area);
  });

  const adjacency = new Map<string, Set<string>>();
  groups.forEach((_group, key) => adjacency.set(key, new Set()));
  const edgeOwners = new Map<string, Set<string>>();
  groups.forEach((group, groupKey) => {
    group.forEach(tile => {
      tile.vertices.forEach((point, index) => {
        const next = tile.vertices[(index + 1) % tile.vertices.length];
        const owners = edgeOwners.get(hierarchyEdgeKey(point, next)) ?? new Set<string>();
        owners.add(groupKey);
        edgeOwners.set(hierarchyEdgeKey(point, next), owners);
      });
    });
  });

  edgeOwners.forEach(owners => {
    const uniqueOwners = Array.from(owners);
    for (let index = 0; index < uniqueOwners.length; index += 1) {
      for (let other = index + 1; other < uniqueOwners.length; other += 1) {
        adjacency.get(uniqueOwners[index])?.add(uniqueOwners[other]);
        adjacency.get(uniqueOwners[other])?.add(uniqueOwners[index]);
      }
    }
  });

  const groupColors = new Map<string, number>();
  const neighborMasks = new Map<string, number>();
  const versions = new Map<string, number>();
  const areaTotals = [0, 0, 0, 0];
  const spatialColorTotals = new Map<string, [number, number, number, number]>();
  const totalArea = Array.from(groupStats.values()).reduce((sum, stats) => sum + stats.area, 0);
  const targetArea = Math.max(1e-9, totalArea / 4);
  type QueueEntry = { key: string; mask: number; degree: number; version: number };
  const queue: QueueEntry[] = [];
  const bitCount = (value: number) => {
    let count = 0;
    let remaining = value;
    while (remaining !== 0) {
      remaining &= remaining - 1;
      count += 1;
    }
    return count;
  };
  const compare = (left: QueueEntry, right: QueueEntry) => (
    bitCount(left.mask) - bitCount(right.mask)
    || left.degree - right.degree
    || right.key.localeCompare(left.key)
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

  groups.forEach((_group, key) => {
    neighborMasks.set(key, 0);
    versions.set(key, 0);
    push({
      key,
      mask: 0,
      degree: adjacency.get(key)?.size ?? 0,
      version: 0,
    });
  });

  while (queue.length > 0) {
    const entry = pop();
    if (
      !entry
      || versions.get(entry.key) !== entry.version
      || neighborMasks.get(entry.key) !== entry.mask
    ) continue;
    const availableColors = [0, 1, 2, 3].filter(color => (entry.mask & (1 << color)) === 0);
    let color = availableColors[0] ?? 0;
    if (balanceFourColors && availableColors.length > 1) {
      const stats = groupStats.get(entry.key);
      const cellTotals = stats
        ? (spatialColorTotals.get(stats.cell) ?? [0, 0, 0, 0])
        : [0, 0, 0, 0];
      const cellArea = stats ? (spatialAreaTotals.get(stats.cell) ?? targetArea) : targetArea;
      const targetCellArea = Math.max(1e-9, cellArea / 4);
      color = availableColors.sort((left, right) => {
        const leftScore = (areaTotals[left] + (stats?.area ?? 0)) / targetArea
          + 0.35 * (cellTotals[left] + (stats?.area ?? 0)) / targetCellArea;
        const rightScore = (areaTotals[right] + (stats?.area ?? 0)) / targetArea
          + 0.35 * (cellTotals[right] + (stats?.area ?? 0)) / targetCellArea;
        return leftScore - rightScore
          || ((stableHash(entry.key) + left) % 4) - ((stableHash(entry.key) + right) % 4);
      })[0];
    }
    groupColors.set(entry.key, color);
    const assignedStats = groupStats.get(entry.key);
    if (assignedStats) {
      areaTotals[color] += assignedStats.area;
      const cellTotals = spatialColorTotals.get(assignedStats.cell) ?? [0, 0, 0, 0];
      cellTotals[color] += assignedStats.area;
      spatialColorTotals.set(assignedStats.cell, cellTotals);
    }
    adjacency.get(entry.key)?.forEach(neighbor => {
      if (groupColors.has(neighbor)) return;
      const nextMask = (neighborMasks.get(neighbor) ?? 0) | (1 << color);
      neighborMasks.set(neighbor, nextMask);
      const nextVersion = (versions.get(neighbor) ?? 0) + 1;
      versions.set(neighbor, nextVersion);
      push({
        key: neighbor,
        mask: nextMask,
        degree: adjacency.get(neighbor)?.size ?? 0,
        version: nextVersion,
      });
    });
  }

  if (balanceFourColors && groups.size >= 4) {
    const counts = [0, 0, 0, 0];
    groupColors.forEach(color => {
      counts[color] += 1;
    });
    for (let missing = 0; missing < 4; missing += 1) {
      if (counts[missing] > 0) continue;
      const source = [0, 1, 2, 3]
        .filter(color => counts[color] > 1)
        .sort((left, right) => (
          (areaTotals[right] - targetArea) - (areaTotals[left] - targetArea)
          || counts[right] - counts[left]
          || left - right
        ))[0];
      if (source === undefined) break;
      const sourceKey = Array.from(groupColors.keys())
        .filter(key => (
          groupColors.get(key) === source
          && Array.from(adjacency.get(key) ?? []).every(
            neighbor => groupColors.get(neighbor) !== missing,
          )
        ))
        .sort((left, right) => (
          (groupStats.get(right)?.area ?? 0) - (groupStats.get(left)?.area ?? 0)
          || left.localeCompare(right)
        ))[0];
      if (!sourceKey) break;
      groupColors.set(sourceKey, missing);
      counts[source] -= 1;
      counts[missing] += 1;
      const movedArea = groupStats.get(sourceKey)?.area ?? 0;
      areaTotals[source] -= movedArea;
      areaTotals[missing] += movedArea;
    }
  }

  return groupColors;
}

function buildDanzerFourColorHierarchy(
  tiles: readonly PolygonTile[],
  depth: number,
) {
  const groupColors = buildDanzerFourColorGroups(
    tiles,
    tile => ancestorKey(tile, depth),
  );
  const tileColors = new Map<string, number>();
  tiles.forEach(tile => {
    tileColors.set(tile.id, groupColors.get(ancestorKey(tile, depth)) ?? 0);
  });
  return tileColors;
}

export type DanzerNestedColor = {
  parentColor: number;
  localColor: number;
};

export function buildDanzerNestedFourColorMap(
  tiles: readonly PolygonTile[],
  parentDepth: number,
  nestedDepth: number,
) {
  const parentKeyForTile = (tile: PolygonTile) => ancestorKey(tile, parentDepth);
  const parentColors = buildDanzerFourColorGroups(tiles, parentKeyForTile, true);
  const tilesByParent = new Map<string, PolygonTile[]>();
  tiles.forEach(tile => {
    const parentKey = parentKeyForTile(tile);
    const group = tilesByParent.get(parentKey) ?? [];
    group.push(tile);
    tilesByParent.set(parentKey, group);
  });

  const nestedColors = new Map<string, DanzerNestedColor>();
  tilesByParent.forEach((parentTiles, parentKey) => {
    const localColors = buildDanzerFourColorGroups(
      parentTiles,
      tile => ancestorKey(tile, nestedDepth),
      true,
    );
    parentTiles.forEach(tile => {
      nestedColors.set(tile.id, {
        parentColor: parentColors.get(parentKey) ?? 0,
        localColor: localColors.get(ancestorKey(tile, nestedDepth)) ?? 0,
      });
    });
  });
  return nestedColors;
}

function tileColor(
  tile: PolygonTile,
  family: PolygonTilingFamily,
  mode: SpectrePaletteMode,
  colors: string[],
  scaleBand = 1,
  scaleDepth = 0,
  danzerFourColorIndices?: Map<string, number>,
  danzerNestedColors?: Map<string, DanzerNestedColor>,
  danzerParentColorStrength = 0.65,
  sphinxColorInheritance = 0.65,
  perlinSettings: PerlinNoiseSettings = DEFAULT_PERLIN_NOISE_SETTINGS,
  perlinBounds?: PaletteBounds,
) {
  if (colors.length === 0) return '#94a3b8';
  if (mode === 'perlinNoise') {
    return getPerlinNoiseColor(tile.center, colors, perlinSettings, perlinBounds);
  }
  const kinds = Object.keys(family.kindLabels);
  const kindIndex = Math.max(0, kinds.indexOf(tile.kind));
  if (mode === 'grayscale') return colors[kindIndex % Math.min(colors.length, 5)];
  if (mode === 'coherent') return colors[(kindIndex + 2) % colors.length];
  if (mode === 'fourColor' || mode === 'localEight' || mode === 'grayscaleEight') {
    const count = mode === 'grayscaleEight' || mode === 'localEight' ? 8 : 4;
    return colors[stableHash(tile.id) % Math.min(count, colors.length)];
  }
  if (mode === 'danzerAngle') {
    const tileAngle = family.id === 'danzer-sevenfold'
      ? tile.orientation * Math.PI / 7
      : tile.orientation;
    const normalized = ((tileAngle % (Math.PI * 2)) + Math.PI * 2) % (Math.PI * 2);
    return colors[Math.round(normalized / (Math.PI * 2) * colors.length) % colors.length];
  }
  if (mode === 'sphinxAngle') {
    const normalized = ((tile.orientation % (Math.PI * 2)) + Math.PI * 2) % (Math.PI * 2);
    const orientationIndex = Math.round(normalized / (Math.PI * 2) * 6) % 6;
    const handIndex = tile.hand ?? 0;
    return colors[(orientationIndex * 2 + handIndex) % colors.length];
  }
    if (
      (mode === 'sphinxNestedFourColor' || mode === 'sphinxNestedLineWeight')
      && (family.id === 'sphinx-rep4' || family.id === 'danzer-sevenfold')
    ) {
    const branchPath = tile.id
      .split('.')
      .slice(1)
      .map(value => Number.parseInt(value, 10))
      .filter(value => Number.isFinite(value));
    const colorCount = Math.min(4, colors.length);
    if (colorCount === 0) return '#94a3b8';
    let inheritedColor = colors[(branchPath[0] ?? 0) % colorCount];
    const inheritance = Math.max(0, Math.min(1, sphinxColorInheritance));
    for (let index = 1; index < branchPath.length; index += 1) {
      const localColor = colors[branchPath[index] % colorCount];
      inheritedColor = mixHexColors(localColor, inheritedColor, inheritance);
    }
    return inheritedColor;
  }
  if (mode === 'sphinxNestedPenroseEightColor') {
    const branchPath = tile.id
      .split('.')
      .slice(1)
      .map(value => Number.parseInt(value, 10))
      .filter(value => Number.isFinite(value));
    return sphinxNestedPenroseColor(branchPath, colors, sphinxColorInheritance);
  }
  if (mode === 'silverChairHierarchy' && family.id.startsWith('silver-chair-')) {
    const branchPath = tile.id
      .split('.')
      .slice(1)
      .map(value => Number.parseInt(value, 10))
      .filter(value => Number.isFinite(value));
    const colorCount = Math.min(4, colors.length);
    if (colorCount === 0) return '#94a3b8';
    const variantOffset = family.id === 'silver-chair-b' ? 2 : 0;
    let inheritedColor = colors[(variantOffset + (branchPath[0] ?? 0)) % colorCount];
    const inheritance = Math.max(0, Math.min(1, sphinxColorInheritance));
    for (let index = 1; index < branchPath.length; index += 1) {
      const localColor = colors[(variantOffset + branchPath[index]) % colorCount];
      inheritedColor = mixHexColors(localColor, inheritedColor, inheritance);
    }
    return inheritedColor;
  }
  if (mode === 'danzerPhaseFlip' || mode === 'danzerAngleFlip') {
    const phase = ((Math.round(tile.orientation) % 14) + 14) % 14;
    const phaseIndex = mode === 'danzerPhaseFlip' ? phase % 7 : phase;
    return colors[(phaseIndex * 2 + danzerHand(tile)) % colors.length];
  }
  if (mode === 'danzerScaleHierarchy') {
    const bandCount = Math.max(1, Math.floor(colors.length / 3));
    const bandStart = Math.min(colors.length - 1, scaleBand * bandCount);
    const localIndex = stableHash(ancestorKey(tile, scaleDepth)) % bandCount;
    return colors[(bandStart + localIndex) % colors.length];
  }
  if (mode === 'danzerFourColorHierarchy') {
    return colors[(danzerFourColorIndices?.get(tile.id) ?? 0) % Math.min(4, colors.length)];
  }
  if (mode === 'danzerNestedFourColor') {
    const assignment = danzerNestedColors?.get(tile.id);
    const familySize = Math.max(1, Math.floor(colors.length / 4));
    const parentColor = assignment?.parentColor ?? 0;
    const localColor = assignment?.localColor ?? 0;
    const familyStart = Math.min(colors.length - 1, parentColor * familySize);
    const local = colors[Math.min(colors.length - 1, familyStart + (localColor % familySize))];
    const anchor = colors[familyStart];
    return mixHexColors(local, anchor, Math.max(0, Math.min(1, danzerParentColorStrength)));
  }
  if (mode === 'penroseAngle' || mode === 'angle') {
    const normalized = ((tile.orientation % Math.PI) + Math.PI) % Math.PI;
    return colors[Math.round(normalized / Math.PI * colors.length) % colors.length];
  }
  return colors[stableHash(tile.kind + tile.id) % colors.length];
}

function drawStroke(
  context: CanvasRenderingContext2D,
  color: string,
  lineWidth: number,
  opacity: number,
  knockout: number,
  knockoutColor: string,
  lineCap: CanvasLineCap = 'round',
  lineJoin: CanvasLineJoin = 'round',
  blendMode: SpectreBlendMode = 'source-over',
) {
  context.lineJoin = lineJoin;
  context.lineCap = lineCap;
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

function fillTilePath(
  context: CanvasRenderingContext2D,
  closeRasterSeams: boolean,
  dpr: number,
) {
  context.fill();
  // Opaque adjacent Canvas paths otherwise leave partially covered edge pixels.
  // This is raster underpaint only; source coordinates and final outlines stay exact.
  if (
    closeRasterSeams
    && context.globalAlpha >= 0.9999
    && context.globalCompositeOperation === 'source-over'
    && context.filter === 'none'
  ) {
    context.save();
    context.strokeStyle = context.fillStyle;
    context.lineWidth = 1.5 / dpr;
    context.lineJoin = 'round';
    context.stroke();
    context.restore();
  }
}

export function PolygonInspector({
  family,
  generation,
  danzerScaleDepth = 0,
  danzerNestedDepth = 0,
  danzerParentColorStrength = 0.65,
  sphinxColorInheritance = 0.65,
  sphinxInheritedOutlineColors = true,
  sphinxComplementaryOutlines = false,
  imageSource = null,
  imageWarpAmount = 0,
  imageOpacity = 1,
  imagePaletteOverlay = false,
  imagePaletteOverlayOpacity = 0.35,
  fitScale = 72,
  fitFrameAspect = false,
  fitBounds,
  silverChairTriangulation = false,
  silverChairOverlapDiagonals = false,
  silverChairDiagonalsOnly = false,
  silverChairRecursiveDepthWidth = false,
  silverChairRecursiveLighten = false,
  centerPathOnly = false,
  centerPathFills,
  tileColorOverride,
  forceTileColorOverride = false,
  tileFaceTreatment,
  sharedEdgeRendering = false,
  rotationDeg,
  zoom,
  cameraTravel: _cameraTravel,
  telephotoOptical: _telephotoOptical,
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
  sourceOnly = false,
  preserveViewOnMount = false,
  twinPeaksSearchOverlay,
  contourOverlay,
  contourSourceEnabled = false,
  onContourSourceChange,
  externalCanvasRef,
  exportBlobRef,
  onZoomChange,
  onPanChange,
  onCameraDrag,
  onClusterDrag,
}: PolygonInspectorProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const vectorCapture = useHeisenbergVectorSource();
  const previousFramesRef = useRef<HTMLCanvasElement[]>([]);
  const blurLayersRef = useRef<Array<{ canvas: HTMLCanvasElement; context: CanvasRenderingContext2D }>>([]);
  const redrawRef = useRef<(() => void) | null>(null);
  const exportCleanRef = useRef(false);
  const initializedViewRef = useRef(false);
  const searchGridCacheRef = useRef<{ key: string; canvas: HTMLCanvasElement } | null>(null);
  const searchAttemptTrailRef = useRef<Array<{ vertices: readonly { x: number; y: number }[]; valid: boolean }>>([]);
  const searchLastProgressRef = useRef(0);
  const pointersRef = useRef(new Map<number, { x: number; y: number }>());
  const gestureRef = useRef<{
    kind: 'orbit' | 'twoFinger';
    startDistance?: number;
    startMidpoint?: { x: number; y: number };
    startZoom: number;
    startPanX: number;
    startPanY: number;
  } | null>(null);
  const nestedColorCacheRef = useRef(new Map<string, Map<string, DanzerNestedColor>>());
  const fittedViewCacheRef = useRef<{
    key: string;
    scale: number;
    center: { x: number; y: number };
  } | null>(null);
  const tiles = useMemo(() => family.createPatch(generation), [family, generation]);
  const contourCaptureRef = useRef<(() => HeisenbergContourSource) | null>(null);
  useEffect(() => {
    if (!contourSourceEnabled || !onContourSourceChange) return;
    onContourSourceChange({
      sourceLabel: `${family.name} · L${generation}`,
      polygons: tiles,
      captureVisible: () => contourCaptureRef.current?.() ?? null,
    });
  }, [contourSourceEnabled, family.name, generation, onContourSourceChange, tiles]);
  const silverChairDiagonalLevels = useMemo(() => {
    if (
      !(silverChairOverlapDiagonals || silverChairDiagonalsOnly)
      || !family.id.startsWith('silver-chair-')
    ) return [];
    return Array.from(
      { length: generation + 1 },
      (_, level) => ({ level, tiles: family.createPatch(level) }),
    );
  }, [family, generation, silverChairDiagonalsOnly, silverChairOverlapDiagonals]);
  const perlinBounds = useMemo(
    () => getPaletteBounds(tiles.map(tile => tile.center)),
    [tiles],
  );
  const vertexOverlayActive = !sourceOnly
    && !silverChairDiagonalsOnly
    && (showVertices || vertexStyle.secondaryVertices || vertexStyle.rings);
  const vertexGeometry = useMemo(
    () => vertexGeometryFromPolygons(vertexOverlayActive ? tiles.map(tile => tile.markerVertices ?? tile.vertices) : []),
    [tiles, vertexOverlayActive],
  );
  const vertexRingAnalysis = useVertexRingAnalysis(vertexGeometry, vertexStyle);
  const overrideColors = useMemo(
    () => (paletteMode === 'perlinNoise' && !forceTileColorOverride) || !tileColorOverride
      ? undefined
      : new Map(tiles.map(tile => [tile.id, tileColorOverride(tile)])),
    [forceTileColorOverride, paletteMode, tiles, tileColorOverride],
  );
  const recursiveLineWeightMode = isRecursiveLineWeightMode(family, paletteMode);
  const sphinxHierarchyLevels = useMemo(
    () => {
      const lineWeightMode = isRecursiveLineWeightMode(family, paletteMode);
      const startLevel = lineWeightMode ? 0 : 1;
      if (
        (family.id !== 'sphinx-rep4' && family.id !== 'danzer-sevenfold')
        || (paletteMode !== 'sphinxNestedPenroseEightColor' && !lineWeightMode)
      ) return [];
      return Array.from(
        { length: Math.max(0, generation - startLevel) },
        (_, index) => family.createPatch(index + startLevel),
      );
    },
    [family, generation, paletteMode],
  );
  const deferredScaleDepth = useDeferredValue(danzerScaleDepth);
  const deferredNestedDepth = useDeferredValue(danzerNestedDepth);
  const scaleBands = useMemo(() => {
    if (centerPathOnly) return new Map(tiles.map(tile => [tile.id, 0]));
    const areas = tiles.map(triangleArea);
    const distinctAreas = Array.from(new Set(areas.map(area => area.toPrecision(12))))
      .map(Number)
      .sort((left, right) => right - left);
    const bands = new Map<string, number>();
    tiles.forEach((tile, index) => {
      const band = Math.max(
        0,
        distinctAreas.indexOf(Number(areas[index].toPrecision(12))),
      );
      bands.set(tile.id, Math.min(2, band));
    });
    return bands;
  }, [centerPathOnly, tiles]);
  const danzerFourColorIndices = useMemo(
    () => !centerPathOnly && paletteMode === 'danzerFourColorHierarchy'
      ? buildDanzerFourColorHierarchy(tiles, danzerScaleDepth)
      : null,
    [centerPathOnly, danzerScaleDepth, paletteMode, tiles],
  );
  const danzerNestedColors = useMemo(
    () => {
      if (centerPathOnly) return null;
      if (paletteMode !== 'danzerNestedFourColor') return null;
      const parentDepth = Math.min(deferredScaleDepth, Math.max(0, generation - 1));
      const nestedMinimum = Math.min(generation, parentDepth + 1);
      const nestedDepth = Math.max(
        nestedMinimum,
        Math.min(generation, deferredNestedDepth),
      );
      const cacheKey = `${generation}:${parentDepth}:${nestedDepth}`;
      const cached = nestedColorCacheRef.current.get(cacheKey);
      if (cached) return cached;
      const result = buildDanzerNestedFourColorMap(tiles, parentDepth, nestedDepth);
      nestedColorCacheRef.current.set(cacheKey, result);
      if (nestedColorCacheRef.current.size > 10) {
        const oldestKey = nestedColorCacheRef.current.keys().next().value;
        if (oldestKey) nestedColorCacheRef.current.delete(oldestKey);
      }
      return result;
    },
    [centerPathOnly, deferredNestedDepth, deferredScaleDepth, generation, paletteMode, tiles],
  );

  useEffect(() => {
    if (initializedViewRef.current) return;
    initializedViewRef.current = true;
    if (preserveViewOnMount) return;
    onZoomChange(1);
    onPanChange(0, 0);
  }, [preserveViewOnMount, onPanChange, onZoomChange]);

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
      if (imageSource) {
        context.save();
        context.globalAlpha = Math.max(0, Math.min(1, imageOpacity));
        drawCoverImage(context, imageSource, rect.width, rect.height);
        context.restore();
      }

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
        if (layer.canvas.width !== width || layer.canvas.height !== height) {
          layer.canvas.width = width;
          layer.canvas.height = height;
        }
        layer.context.setTransform(dpr, 0, 0, dpr, 0, 0);
        layer.context.clearRect(0, 0, rect.width, rect.height);
        layer.context.globalAlpha = 1;
        layer.context.filter = 'none';
      }

      if (motionTrailAmount > 0 && !silverChairDiagonalsOnly) {
        previousFramesRef.current.forEach((frame, index) => {
          context.save();
          context.globalAlpha = Math.max(0.01, motionTrailAmount * (0.28 - index * 0.018));
          context.drawImage(frame, 0, 0, rect.width, rect.height);
          context.restore();
        });
      }

      let minX = Infinity;
      let maxX = -Infinity;
      let minY = Infinity;
      let maxY = -Infinity;
      tiles.forEach(tile => tile.vertices.forEach(point => {
        minX = Math.min(minX, point.x);
        maxX = Math.max(maxX, point.x);
        minY = Math.min(minY, point.y);
        maxY = Math.max(maxY, point.y);
      }));
      if (fitBounds) {
        ({ minX, maxX, minY, maxY } = fitBounds);
      }
      const computedCenter = {
        x: Number.isFinite(minX + maxX) ? (minX + maxX) / 2 : 0,
        y: Number.isFinite(minY + maxY) ? (minY + maxY) / 2 : 0,
      };
      const frame = getCenteredSquareFrame(rect.width, rect.height);
      const frameAspect = fitFrameAspect
        ? Math.max(1, rect.width / Math.max(1, rect.height))
        : 1;
      const fittedScale = fitScale / Math.max(
        (maxX - minX) / frameAspect,
        maxY - minY,
        fitBounds ? 1e-9 : 1,
      );
      const scaleKey = `${family.id}:${rect.width}:${rect.height}:${fitScale}:${frameAspect}`;
      if (fittedViewCacheRef.current?.key !== scaleKey) {
        fittedViewCacheRef.current = { key: scaleKey, scale: fittedScale, center: computedCenter };
      }
      const { scale, center } = fittedViewCacheRef.current;
      const toCanvasPoint = (point: ProjectedPoint) => ({
         x: frame.offsetX + point.x / 100 * frame.size,
         y: frame.offsetY + point.y / 100 * frame.size,
      });
      contourCaptureRef.current = () => captureVisibleContourSource(
        `${family.name} · L${generation}`, tiles, point => {
          const projected = projectPoint(point, center, scale, zoom, panX, panY, rotationDeg,
            cameraOrientation, projection, cameraPosition, clusterOrientation, clusterPosition);
          return { ...toCanvasPoint(projected), visible: projected.visible };
        }, rect.width, rect.height,
      );
      const vectorPaths: ProjectedPath[] = [];
      const vectorPolygons: ProjectedPolygon[] = [];
      vectorCapture.current = () => projectedGridPacket(`${family.name} · L${generation}${centerPathOnly ? ' · open paths' : ''}`,
        centerPathOnly ? [] : vectorPolygons, point => {
        const projected = projectPoint(point, center, scale, zoom, panX, panY, rotationDeg,
          cameraOrientation, projection, cameraPosition, clusterOrientation, clusterPosition);
        return { ...toCanvasPoint(projected), visible: projected.visible };
      }, rect.width, rect.height, lineColor, vectorPaths);
      const projectedUnsorted = (silverChairDiagonalsOnly ? [] : tiles.map(tile => ({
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
      })));
      const projectedTiles = projectedUnsorted.slice().sort((left, right) => (
        left.points.reduce((sum, point) => sum + point.z, 0) / left.points.length
        - right.points.reduce((sum, point) => sum + point.z, 0) / right.points.length
      ));
      const projectedHierarchyLevels = sphinxHierarchyLevels.map((levelTiles, levelIndex) => ({
        level: recursiveLineWeightMode ? levelIndex : levelIndex + 1,
        tiles: levelTiles.map(tile => ({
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
        })).sort((left, right) => (
          left.points.reduce((sum, point) => sum + point.z, 0) / left.points.length
          - right.points.reduce((sum, point) => sum + point.z, 0) / right.points.length
        )),
      }));

      context.globalCompositeOperation = spectreCompositeOperation(blendMode);
      if (centerPathOnly && centerPathFills) centerPathFills.forEach(fill => {
        const points = fill.vertices.map(point => projectPoint(
          point, center, scale, zoom, panX, panY, rotationDeg,
          cameraOrientation, projection, cameraPosition, clusterOrientation, clusterPosition,
        ));
        if (points.length < 3 || points.every(point => !point.visible) || fill.opacity <= 0) return;
        const fade = atmosphericFade(points, atmosphere);
        const blur = depthBandBlur(points, focusDepth, focusWidth) * Math.max(0, Math.min(1, focusEffect));
        const target = blur <= 0.02
          ? context
          : blurLayers[Math.min(5, Math.ceil(blur * 6) - 1)].context;
        target.save();
        if (target !== context) target.filter = `blur(${Math.max(0.5, blur * 3.5)}px)`;
        const first = toCanvasPoint(points[0]);
        target.beginPath();
        target.moveTo(first.x, first.y);
        points.slice(1).forEach(point => {
          const next = toCanvasPoint(point);
          target.lineTo(next.x, next.y);
        });
        target.closePath();
        target.fillStyle = spectreBlendSourceColor(
          vividColor(mixHexColors(fill.color, backgroundColor, fade * 0.7), paletteVividness),
          blendMode,
        );
        target.globalAlpha = Math.max(0, Math.min(1, fill.opacity)) * paletteOpacity * (1 - fade * 0.7);
        target.fill();
        target.restore();
      });
      if (!silverChairDiagonalsOnly) projectedHierarchyLevels.forEach(({ level, tiles: levelTiles }) => {
        levelTiles.forEach(({ tile, points }) => {
          if (points.every(point => !point.visible)) return;
          const fade = atmosphericFade(points, atmosphere);
          const blur = depthBandBlur(points, focusDepth, focusWidth) * Math.max(0, Math.min(1, focusEffect));
          const target = blur <= 0.02 ? context : blurLayers[Math.min(5, Math.ceil(blur * 6) - 1)].context;
          if (target !== context) target.filter = `blur(${Math.max(0.5, blur * 3.5)}px)`;
          const baseColor = overrideColors?.get(tile.id) ?? tileColor(
            tile,
            family,
            paletteMode,
            paletteColors,
            1,
            danzerScaleDepth,
            danzerFourColorIndices ?? undefined,
            danzerNestedColors ?? undefined,
            danzerParentColorStrength,
            sphinxColorInheritance,
            perlinSettings,
            perlinBounds,
          );
          target.beginPath();
          points.forEach((point, pointIndex) => {
            const { x, y } = toCanvasPoint(point);
            if (pointIndex === 0) target.moveTo(x, y);
            else target.lineTo(x, y);
          });
          target.closePath();
          target.fillStyle = spectreBlendSourceColor(vividColor(
            mixHexColors(baseColor, backgroundColor, fade * 0.7),
            paletteVividness,
          ), blendMode);
           target.globalAlpha = paletteOpacity
             * (paletteMode === 'sphinxNestedPenroseEightColor'
               ? sphinxHierarchyOpacity(tile, level)
               : 1)
            * (1 - fade * 0.7);
          target.fill();
          target.filter = 'none';
        });
      });
      const matchedEdges = sharedEdgeRendering
        ? new Map<string, [ProjectedPoint, ProjectedPoint]>()
        : null;
      const interiorEdges: Array<{
        points: [ProjectedPoint, ProjectedPoint];
        color: string;
        width: number;
      }> = [];
      if (!silverChairDiagonalsOnly) projectedTiles.forEach(({ tile, points }) => {
        if (points.every(point => !point.visible)) return;
        if (centerPathOnly) {
          vectorPaths.push({ vertices: tile.vertices, color: lineColor, closed: false });
          if (points.length >= 2 && lineWidth > 0) {
            const fade = atmosphericFade(points, atmosphere);
            const requestedWidth = lineWidth * depthWidthFactor(points, projection) * (1 - fade * 0.65);
            const displayedWidth = requestedWidth;
            if (!(displayedWidth > 0)) return;
            const blur = depthBandBlur(points, focusDepth, focusWidth)
              * Math.max(0, Math.min(1, focusEffect));
            const target = blur <= 0.02
              ? context
              : blurLayers[Math.min(5, Math.ceil(blur * 6) - 1)].context;
            if (target !== context) target.filter = `blur(${Math.max(0.5, blur * 3.5)}px)`;
            const first = toCanvasPoint(points[0]);
            target.beginPath();
            target.moveTo(first.x, first.y);
            points.slice(1).forEach(point => {
              const next = toCanvasPoint(point);
              target.lineTo(next.x, next.y);
            });
            drawStroke(
              target,
              spectreBlendSourceColor(mixHexColors(lineColor, backgroundColor, fade * 0.5), blendMode),
              displayedWidth,
              lineOpacity * (1 - fade * 0.65),
              knockoutOutline,
              knockoutOutlineColor,
              undefined,
              undefined,
              blendMode,
            );
            target.filter = 'none';
          }
          return;
        }
        if (matchedEdges) {
          tile.vertices.forEach((point, index) => {
            const next = (index + 1) % tile.vertices.length;
            const key = hierarchyEdgeKey(point, tile.vertices[next]);
            if (!matchedEdges.has(key)) matchedEdges.set(key, [points[index], points[next]]);
          });
        }
        const fade = atmosphericFade(points, atmosphere);
        const blur = depthBandBlur(points, focusDepth, focusWidth) * Math.max(0, Math.min(1, focusEffect));
        const target = blur <= 0.02 ? context : blurLayers[Math.min(5, Math.ceil(blur * 6) - 1)].context;
        if (target !== context) target.filter = `blur(${Math.max(0.5, blur * 3.5)}px)`;
        const baseColor = overrideColors?.get(tile.id) ?? tileColor(
          tile,
          family,
          paletteMode,
          paletteColors,
          scaleBands.get(tile.id) ?? 1,
          danzerScaleDepth,
          danzerFourColorIndices ?? undefined,
          danzerNestedColors ?? undefined,
          danzerParentColorStrength,
          sphinxColorInheritance,
          perlinSettings,
          perlinBounds,
        );
        vectorPaths.push({ vertices: tile.vertices, closed: true, color: recursiveLineWeightMode
          ? sphinxOutlineColor(baseColor, lineColor, sphinxInheritedOutlineColors, sphinxComplementaryOutlines)
          : lineColor });
        const fill = spectreBlendSourceColor(
          vividColor(mixHexColors(baseColor, backgroundColor, fade * 0.7), paletteVividness),
          blendMode,
        );
        const path = () => {
          target.beginPath();
          points.forEach((point, pointIndex) => {
            const { x, y } = toCanvasPoint(point);
            if (pointIndex === 0) target.moveTo(x, y);
            else target.lineTo(x, y);
          });
          target.closePath();
        };
        if (imageSource) {
          drawDanzerImageFragment(
            target,
            imageSource,
            tile,
            points,
            toCanvasPoint,
            rect.width,
            rect.height,
            imageWarpAmount,
            imageOpacity * (1 - fade * 0.7),
          );
        }
        path();
         const hierarchyOpacity = paletteMode === 'sphinxNestedPenroseEightColor'
          ? sphinxHierarchyOpacity(tile, generation)
          : 1;
        vectorPolygons.push({ vertices: tile.vertices, fill: {
          color: vividColor(baseColor, paletteVividness),
          opacity: Math.max(0, Math.min(1, (imageSource ? imagePaletteOverlay ? imagePaletteOverlayOpacity : 0 : paletteOpacity) * hierarchyOpacity)),
        } });
        target.globalAlpha = imageSource && !imagePaletteOverlay
          ? 0
          : (imageSource ? imagePaletteOverlayOpacity : paletteOpacity)
            * hierarchyOpacity
            * (1 - fade * 0.7);
        const silverChairSubdivision = silverChairTriangulation
          && family.id.startsWith('silver-chair-')
          && !imageSource
          ? createSilverChairDiagonalSubdivision(tile.vertices)
          : null;
        const splitQuad = tileFaceTreatment?.enabled && tile.vertices.length === 4 && !imageSource;
        if (silverChairSubdivision) {
          // Keep a base underpaint so the shared outer chair edges remain raster-seam safe.
          target.fillStyle = fill;
          fillTilePath(target, sharedEdgeRendering, dpr);

          silverChairSubdivision.regions.forEach((region, regionIndex) => {
            const regionPoints = region.map(point => projectPoint(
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
            ));
            target.beginPath();
            regionPoints.forEach((point, pointIndex) => {
              const { x, y } = toCanvasPoint(point);
              if (pointIndex === 0) target.moveTo(x, y);
              else target.lineTo(x, y);
            });
            target.closePath();

            // Region 3 is the parent-color L. The triangles branch from that
            // color with related light/dark variations, not independent palette picks.
            const regionColor = regionIndex === 3
              ? baseColor
              : regionIndex === 0
                ? mixHexColors(baseColor, '#ffffff', 0.22)
                : regionIndex === 1
                  ? mixHexColors(baseColor, '#111827', 0.2)
                  : mixHexColors(baseColor, '#ffffff', 0.42);
            target.fillStyle = regionIndex === 3
              ? fill
              : spectreBlendSourceColor(vividColor(
                mixHexColors(regionColor, backgroundColor, fade * 0.7),
                paletteVividness,
              ), blendMode);
            target.fill();
          });

          if (!silverChairOverlapDiagonals) silverChairSubdivision.diagonals.forEach(([start, end]) => {
            const diagonalPoints: [ProjectedPoint, ProjectedPoint] = [
              projectPoint(
                start, center, scale, zoom, panX, panY, rotationDeg,
                cameraOrientation, projection, cameraPosition, clusterOrientation, clusterPosition,
              ),
              projectPoint(
                end, center, scale, zoom, panX, panY, rotationDeg,
                cameraOrientation, projection, cameraPosition, clusterOrientation, clusterPosition,
              ),
            ];
            const levelLineColor = silverChairRecursiveLighten
              ? mixHexColors(lineColor, '#ffffff', 1 - Math.pow(0.8, generation))
              : lineColor;
            if (matchedEdges) {
              interiorEdges.push({
                points: diagonalPoints,
                color: levelLineColor,
                width: silverChairRecursiveDepthWidth
                  ? 12 * Math.pow(0.7, generation)
                  : lineWidth,
              });
            } else {
              const first = toCanvasPoint(diagonalPoints[0]);
              const second = toCanvasPoint(diagonalPoints[1]);
              target.beginPath();
              target.moveTo(first.x, first.y);
              target.lineTo(second.x, second.y);
              drawStroke(
                target,
                mixHexColors(levelLineColor, backgroundColor, fade * 0.5),
                Math.max(
                  0.01,
                  (silverChairRecursiveDepthWidth
                    ? 12 * Math.pow(0.7, generation)
                    : lineWidth)
                    * depthWidthFactor(diagonalPoints, projection)
                    * (1 - fade * 0.65),
                ),
                lineOpacity * (1 - fade * 0.65),
                0,
                knockoutOutlineColor,
                undefined,
                undefined,
                blendMode,
              );
            }
          });
        } else if (splitQuad) {
          const diagonal = tileFaceTreatment.diagonalForTile(tile);
          const faceIndices = diagonal === 0
            ? [[0, 1, 2], [0, 2, 3]]
            : [[1, 2, 3], [1, 3, 0]];
          faceIndices.forEach((indices, faceIndex) => {
            target.beginPath();
            indices.forEach((pointIndex, index) => {
              const { x, y } = toCanvasPoint(points[pointIndex]);
              if (index === 0) target.moveTo(x, y);
              else target.lineTo(x, y);
            });
            target.closePath();
            const faceColor = tileFaceTreatment.colorForFace(tile, faceIndex, baseColor);
            target.fillStyle = spectreBlendSourceColor(vividColor(
              mixHexColors(faceColor, backgroundColor, fade * 0.7),
              paletteVividness,
            ), blendMode);
            fillTilePath(target, sharedEdgeRendering, dpr);
          });
          if (tileFaceTreatment.lineWidth > 0) {
            const endpoints = diagonal === 0 ? [0, 2] : [1, 3];
            if (matchedEdges) {
              interiorEdges.push({
                points: [points[endpoints[0]], points[endpoints[1]]],
                color: tileFaceTreatment.lineColor,
                width: tileFaceTreatment.lineWidth,
              });
            } else {
              const first = toCanvasPoint(points[endpoints[0]]);
              const second = toCanvasPoint(points[endpoints[1]]);
              target.beginPath();
              target.moveTo(first.x, first.y);
              target.lineTo(second.x, second.y);
              target.strokeStyle = spectreBlendSourceColor(
                mixHexColors(tileFaceTreatment.lineColor, backgroundColor, fade * 0.5),
                blendMode,
              );
              target.lineWidth = Math.max(
                0.01,
                tileFaceTreatment.lineWidth
                  * depthWidthFactor(points, projection)
                  * (1 - fade * 0.65),
              );
              target.globalAlpha *= lineOpacity * (1 - fade * 0.65);
              target.stroke();
            }
          }
        } else {
          target.fillStyle = fill;
          fillTilePath(target, sharedEdgeRendering, dpr);
        }
        if (!matchedEdges) {
          path();
          drawStroke(
          target,
            recursiveLineWeightMode
             ? sphinxOutlineColor(
               baseColor,
               lineColor,
               sphinxInheritedOutlineColors,
               sphinxComplementaryOutlines,
             )
             : mixHexColors(lineColor, backgroundColor, fade * 0.5),
           Math.max(
             0.01,
              (recursiveLineWeightMode
               ? sphinxRecursiveLineWidth(tile, generation, lineWidth)
               : lineWidth)
               * depthWidthFactor(points, projection)
               * (1 - fade * 0.65),
           ),
          lineOpacity * (1 - fade * 0.65),
          knockoutOutline,
           knockoutOutlineColor,
            recursiveLineWeightMode ? 'butt' : undefined,
            recursiveLineWeightMode ? 'miter' : undefined,
             blendMode,
          );
        }
        target.filter = 'none';

        if (showLabels && !exportCleanRef.current) {
          const point = points[0];
          context.fillStyle = lineColor;
          context.globalAlpha = lineOpacity;
          context.font = '9px monospace';
          const { x, y } = toCanvasPoint(point);
          context.fillText(
            family.kindLabels[tile.kind] ?? tile.kind,
            x + 3,
            y - 3,
          );
        }
      });

      if (matchedEdges) {
        const strokeSegment = (
          points: [ProjectedPoint, ProjectedPoint],
          color: string,
          width: number,
          knockout: number,
        ) => {
          const fade = atmosphericFade(points, atmosphere);
          const blur = depthBandBlur(points, focusDepth, focusWidth)
            * Math.max(0, Math.min(1, focusEffect));
          const target = blur <= 0.02 ? context : blurLayers[Math.min(5, Math.ceil(blur * 6) - 1)].context;
          if (target !== context) target.filter = `blur(${Math.max(0.5, blur * 3.5)}px)`;
          const first = toCanvasPoint(points[0]);
          const second = toCanvasPoint(points[1]);
          target.beginPath();
          target.moveTo(first.x, first.y);
          target.lineTo(second.x, second.y);
          drawStroke(
            target,
            mixHexColors(color, backgroundColor, fade * 0.5),
            Math.max(0.01, width * depthWidthFactor(points, projection) * (1 - fade * 0.65)),
            lineOpacity * (1 - fade * 0.65),
            knockout,
            knockoutOutlineColor,
                undefined,
                undefined,
                blendMode,
          );
          target.filter = 'none';
        };
        // All colors are down before either the new diagonals or the exact shared edges.
        interiorEdges.forEach(edge => strokeSegment(edge.points, edge.color, edge.width, 0));
        matchedEdges.forEach(points => strokeSegment(points, lineColor, lineWidth, knockoutOutline));
      }

      if (silverChairDiagonalLevels.length > 0) {
        type DiagonalStrokeBucket = {
          target: CanvasRenderingContext2D;
          blurLayerIndex: number;
          blurTotal: number;
          color: string;
          widthTotal: number;
          opacity: number;
          count: number;
          segments: Array<[{ x: number; y: number }, { x: number; y: number }]>;
        };
        const strokeBuckets = new Map<string, DiagonalStrokeBucket>();
        const queueSilverChairDiagonal = (
          start: { x: number; y: number },
          end: { x: number; y: number },
          level: number,
        ) => {
          vectorPaths.push({ vertices: [start, end], color: silverChairRecursiveLighten
            ? mixHexColors(lineColor, '#ffffff', 1 - Math.pow(0.8, level)) : lineColor });
          const points: [ProjectedPoint, ProjectedPoint] = [
            projectPoint(
              start, center, scale, zoom, panX, panY, rotationDeg,
              cameraOrientation, projection, cameraPosition, clusterOrientation, clusterPosition,
            ),
            projectPoint(
              end, center, scale, zoom, panX, panY, rotationDeg,
              cameraOrientation, projection, cameraPosition, clusterOrientation, clusterPosition,
            ),
          ];
          if (points.every(point => !point.visible)) return;
          const fadeLevel = Math.round(atmosphericFade(points, atmosphere) * 8);
          const fade = fadeLevel / 8;
          const rawBlur = depthBandBlur(points, focusDepth, focusWidth)
            * Math.max(0, Math.min(1, focusEffect));
          const blurLayerIndex = rawBlur <= 0.02 ? -1 : Math.min(5, Math.ceil(rawBlur * 6) - 1);
          const target = blurLayerIndex < 0
            ? context
            : blurLayers[blurLayerIndex].context;
          const first = toCanvasPoint(points[0]);
          const second = toCanvasPoint(points[1]);
          const levelLineColor = silverChairRecursiveLighten
            ? mixHexColors(lineColor, '#ffffff', 1 - Math.pow(0.8, level))
            : lineColor;
          const color = mixHexColors(levelLineColor, backgroundColor, fade * 0.5);
          const levelWidth = silverChairRecursiveDepthWidth
            ? 12 * Math.pow(0.7, level)
            : lineWidth;
          const width = Math.max(0.01, levelWidth * depthWidthFactor(points, projection) * (1 - fade * 0.65));
          const opacity = Math.round(lineOpacity * (1 - fade * 0.65) * 100) / 100;
          if (opacity <= 0) return;
          const depthBucket = silverChairRecursiveDepthWidth || silverChairRecursiveLighten ? level : -1;
          const key = `${blurLayerIndex}:${fadeLevel}:${depthBucket}`;
          let bucket = strokeBuckets.get(key);
          if (!bucket) {
            bucket = {
              target,
              blurLayerIndex,
              blurTotal: 0,
              color,
              widthTotal: 0,
              opacity,
              count: 0,
              segments: [],
            };
            strokeBuckets.set(key, bucket);
          }
          bucket.blurTotal += rawBlur;
          bucket.widthTotal += width;
          bucket.count += 1;
          bucket.segments.push([first, second]);
        };
        silverChairDiagonalLevels.forEach(({ level, tiles: levelTiles }) => {
          levelTiles.forEach(tile => {
            const subdivision = createSilverChairDiagonalSubdivision(tile.vertices);
            subdivision?.diagonals.forEach(([start, end]) => {
              queueSilverChairDiagonal(start, end, level);
            });
          });
        });
        strokeBuckets.forEach(bucket => {
          const averageBlur = bucket.blurTotal / Math.max(1, bucket.count);
          if (bucket.blurLayerIndex >= 0) {
            bucket.target.filter = `blur(${Math.max(0.5, averageBlur * 3.5)}px)`;
          }
          bucket.target.beginPath();
          bucket.segments.forEach(([first, second]) => {
            bucket.target.moveTo(first.x, first.y);
            bucket.target.lineTo(second.x, second.y);
          });
          drawStroke(
            bucket.target,
            bucket.color,
            bucket.widthTotal / Math.max(1, bucket.count),
            bucket.opacity,
            0,
            knockoutOutlineColor,
            'butt',
            'miter',
            blendMode,
          );
          bucket.target.filter = 'none';
        });
      }

        if (recursiveLineWeightMode) {
         projectedHierarchyLevels.forEach(({ level: _level, tiles: levelTiles }) => {
           levelTiles.forEach(({ tile, points }) => {
             if (points.every(point => !point.visible)) return;
             const fade = atmosphericFade(points, atmosphere);
             const blur = depthBandBlur(points, focusDepth, focusWidth)
               * Math.max(0, Math.min(1, focusEffect));
             const target = blur <= 0.02
               ? context
               : blurLayers[Math.min(5, Math.ceil(blur * 6) - 1)].context;
             if (target !== context) target.filter = `blur(${Math.max(0.5, blur * 3.5)}px)`;
             const baseColor = overrideColors?.get(tile.id) ?? tileColor(
               tile,
               family,
               paletteMode,
               paletteColors,
               1,
               danzerScaleDepth,
               danzerFourColorIndices ?? undefined,
               danzerNestedColors ?? undefined,
               danzerParentColorStrength,
               sphinxColorInheritance,
               perlinSettings,
               perlinBounds,
             );
             target.beginPath();
             points.forEach((point, pointIndex) => {
               const { x, y } = toCanvasPoint(point);
               if (pointIndex === 0) target.moveTo(x, y);
               else target.lineTo(x, y);
             });
             target.closePath();
             drawStroke(
               target,
               sphinxOutlineColor(
                 baseColor,
                 lineColor,
                 sphinxInheritedOutlineColors,
                 sphinxComplementaryOutlines,
               ),
               Math.max(
                 0.01,
                 sphinxRecursiveLineWidth(tile, generation, lineWidth)
                   * depthWidthFactor(points, projection)
                   * (1 - fade * 0.65),
               ),
               lineOpacity * (1 - fade * 0.65),
               knockoutOutline,
               knockoutOutlineColor,
               'butt',
               'miter',
                blendMode,
             );
             target.filter = 'none';
           });
         });
       }

      context.save();
           context.globalCompositeOperation = spectreCompositeOperation(blendMode);
      blurLayers.forEach(layer => context.drawImage(layer.canvas, 0, 0, rect.width, rect.height));
      context.restore();
      context.globalCompositeOperation = 'source-over';

       if (twinPeaksSearchOverlay && !exportCleanRef.current) {
         const parentGridPolygon = TWIN_PEAKS_TRI_GRID.map(point => ({
           x: point.u + point.v / 2,
           y: point.v * Math.sqrt(3) / 2,
         }));
         const insideParent = (point: { x: number; y: number }) => {
           let inside = false;
           for (let i = 0, j = parentGridPolygon.length - 1; i < parentGridPolygon.length; j = i, i += 1) {
             const a = parentGridPolygon[i];
             const b = parentGridPolygon[j];
             if (
               (a.y > point.y) !== (b.y > point.y)
               && point.x < ((b.x - a.x) * (point.y - a.y)) / (b.y - a.y) + a.x
             ) inside = !inside;
           }
           return inside;
         };
         const projectSearchPoint = (point: { x: number; y: number }) => {
           const projected = projectPoint(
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
           );
           return { ...toCanvasPoint(projected), visible: projected.visible };
         };
         const gridKey = JSON.stringify([
           width, height, dpr, twinPeaksSearchOverlay.gridResolution, center, scale, zoom,
           panX, panY, rotationDeg, cameraOrientation, cameraPosition,
           clusterOrientation, clusterPosition, projection, backgroundColor,
         ]);
         let gridLayer = searchGridCacheRef.current;
         if (!gridLayer || gridLayer.key !== gridKey) {
           const gridCanvas = document.createElement('canvas');
           gridCanvas.width = width;
           gridCanvas.height = height;
           const gridContext = gridCanvas.getContext('2d');
           if (gridContext) {
             gridContext.setTransform(dpr, 0, 0, dpr, 0, 0);
             const projectedParent = parentGridPolygon.map(projectSearchPoint);
             gridContext.save();
             gridContext.beginPath();
             gridContext.moveTo(projectedParent[0].x, projectedParent[0].y);
             projectedParent.slice(1).forEach(point => gridContext.lineTo(point.x, point.y));
             gridContext.closePath();
             gridContext.clip();

             const gridStep = twinPeaksSearchOverlay.gridResolution === 'coarse'
               ? 1 / 4
               : twinPeaksSearchOverlay.gridResolution === 'medium'
                 ? 1 / 8
                 : 1 / 16;
             const minU = Math.min(...TWIN_PEAKS_TRI_GRID.map(point => point.u));
             const maxU = Math.max(...TWIN_PEAKS_TRI_GRID.map(point => point.u));
             const minV = Math.min(...TWIN_PEAKS_TRI_GRID.map(point => point.v));
             const maxV = Math.max(...TWIN_PEAKS_TRI_GRID.map(point => point.v));
             const color = backgroundColor.match(/^#([0-9a-f]{6})$/i)?.[1];
             const red = color ? Number.parseInt(color.slice(0, 2), 16) : 0;
             const green = color ? Number.parseInt(color.slice(2, 4), 16) : 0;
             const blue = color ? Number.parseInt(color.slice(4, 6), 16) : 0;
             const isLightBackground = 0.2126 * red + 0.7152 * green + 0.0722 * blue > 140;
             gridContext.fillStyle = isLightBackground
               ? 'rgba(15, 23, 42, 0.58)'
               : 'rgba(125, 211, 252, 0.72)';
             gridContext.beginPath();
             for (let v = minV; v <= maxV + 1e-8; v += gridStep) {
               for (let u = minU; u <= maxU + 1e-8; u += gridStep) {
                 const point = { x: u + v / 2, y: v * Math.sqrt(3) / 2 };
                 if (!insideParent(point)) continue;
                 const screen = projectSearchPoint(point);
                 if (screen.visible) gridContext.rect(screen.x - 0.8, screen.y - 0.8, 1.6, 1.6);
               }
             }
             gridContext.fill();
             gridContext.restore();
           }
           gridLayer = { key: gridKey, canvas: gridCanvas };
           searchGridCacheRef.current = gridLayer;
           }
         context.drawImage(gridLayer.canvas, 0, 0, rect.width, rect.height);

          const searchFrame = twinPeaksSearchOverlay.frame;
          if (searchFrame.phase === 'scan') {
            if (searchFrame.placementsTried < searchLastProgressRef.current) {
              searchAttemptTrailRef.current = [];
            }
            if (searchFrame.current && searchFrame.placementsTried > searchLastProgressRef.current) {
              searchAttemptTrailRef.current.push({
                vertices: searchFrame.current,
                valid: searchFrame.outcome === 'valid',
              });
              if (searchAttemptTrailRef.current.length > 24) {
                searchAttemptTrailRef.current.splice(0, searchAttemptTrailRef.current.length - 24);
              }
            }
            searchLastProgressRef.current = searchFrame.placementsTried;
          }
          context.save();
          searchAttemptTrailRef.current.forEach((attempt, index) => {
            const projected = attempt.vertices.map(projectSearchPoint);
            if (projected.length < 3) return;
            context.beginPath();
            context.moveTo(projected[0].x, projected[0].y);
            projected.slice(1).forEach(point => context.lineTo(point.x, point.y));
            context.closePath();
            context.globalAlpha = 0.06 + 0.30 * (index / Math.max(1, searchAttemptTrailRef.current.length - 1));
            context.strokeStyle = attempt.valid ? '#10b981' : '#f97316';
            context.lineWidth = 1.2;
            context.stroke();
          });
          context.globalAlpha = 1;
          context.restore();

         const drawSearchPolygon = (
           points: readonly { x: number; y: number }[],
           fill: string,
           stroke: string,
           width: number,
         ) => {
           const projected = points.map(projectSearchPoint);
           if (projected.length < 3) return;
           context.beginPath();
           context.moveTo(projected[0].x, projected[0].y);
           projected.slice(1).forEach(point => context.lineTo(point.x, point.y));
           context.closePath();
           context.fillStyle = fill;
           context.fill();
           context.lineWidth = width;
           context.strokeStyle = stroke;
           context.stroke();
         };
         twinPeaksSearchOverlay.frame.selected.forEach((points, index) => {
           drawSearchPolygon(
             points,
             index % 2 ? 'rgba(56, 189, 248, 0.30)' : 'rgba(52, 211, 153, 0.30)',
             index % 2 ? '#38bdf8' : '#34d399',
             2,
           );
         });
         if (twinPeaksSearchOverlay.frame.current) {
           const overlap = twinPeaksSearchOverlay.frame.outcome === 'overlap';
           const valid = twinPeaksSearchOverlay.frame.outcome === 'valid';
           drawSearchPolygon(
             twinPeaksSearchOverlay.frame.current,
             overlap ? 'rgba(248, 113, 113, 0.24)' : valid ? 'rgba(251, 191, 36, 0.30)' : 'rgba(251, 146, 60, 0.20)',
             overlap ? '#f87171' : valid ? '#fbbf24' : '#fb923c',
             3,
           );
         }
         context.fillStyle = backgroundColor.match(/^#([0-9a-f]{6})$/i)
           ? (() => {
             const hex = backgroundColor.slice(1);
             const r = Number.parseInt(hex.slice(0, 2), 16);
             const g = Number.parseInt(hex.slice(2, 4), 16);
             const b = Number.parseInt(hex.slice(4, 6), 16);
             return 0.2126 * r + 0.7152 * g + 0.0722 * b > 140 ? '#0f172a' : '#e0f2fe';
           })()
           : '#e0f2fe';
         context.font = 'bold 12px system-ui, sans-serif';
         context.fillText(
           `TRIANGULAR GRID · ${twinPeaksSearchOverlay.gridResolution.toUpperCase()} · ${twinPeaksSearchOverlay.frame.placementsTried.toLocaleString()} TRIED`,
           rect.width * 0.06,
           rect.height * 0.09,
         );
       }

      if (!sourceOnly && !silverChairDiagonalsOnly) drawVertexRings(context, vertexGeometry, point => {
        const projected = projectPoint(point, center, scale, zoom, panX, panY, rotationDeg,
          cameraOrientation, projection, cameraPosition, clusterOrientation, clusterPosition);
        return { ...toCanvasPoint(projected), visible: projected.visible };
       }, vertexStyle, showVertices, vertexRingAnalysis, rect.width, rect.height, exportCleanRef.current, blendMode);

      if (!exportCleanRef.current && showCrosshair && !silverChairDiagonalsOnly) {
        context.strokeStyle = 'rgba(100,116,139,0.22)';
        context.lineWidth = Math.max(0.5, dpr * 0.4);
        context.beginPath();
        context.moveTo(rect.width * 0.08, rect.height * 0.5);
        context.lineTo(rect.width * 0.92, rect.height * 0.5);
        context.moveTo(rect.width * 0.5, rect.height * 0.08);
        context.lineTo(rect.width * 0.5, rect.height * 0.92);
        context.stroke();
      }
      if (!exportCleanRef.current && showAxes && !silverChairDiagonalsOnly) {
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
      if (!exportCleanRef.current && showHudText && !silverChairDiagonalsOnly) {
        context.fillStyle = lineColor;
        context.globalAlpha = 0.88;
        context.font = '10px monospace';
        context.fillText(
          `${family.name.toUpperCase()} · L${generation} · ${centerPathOnly ? `${generation === 0 ? 1 : tiles.length + 1} CENTERS` : `${tiles.length.toLocaleString()} TILES`} · ${family.symmetryOrder}-FOLD · ${projection < 0.5 ? 'ORTHO' : 'PERSPECTIVE'}`,
          rect.width * 0.08,
          rect.height * 0.92,
        );
        context.globalAlpha = 1;
      }

      if (contourOverlay && !sourceOnly) {
        drawContourOverlay(context, contourOverlay, point => {
          const projected = projectPoint(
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
          );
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
    contourOverlay,
    cameraOrientation,
    cameraPosition,
    clusterOrientation,
    clusterPosition,
    centerPathOnly,
    centerPathFills,
    family,
    focusDepth,
    focusEffect,
    focusWidth,
    fitScale,
    fitFrameAspect,
    fitBounds,
    silverChairTriangulation,
    silverChairOverlapDiagonals,
    silverChairDiagonalsOnly,
    silverChairRecursiveDepthWidth,
    silverChairRecursiveLighten,
    silverChairDiagonalLevels,
    twinPeaksSearchOverlay,
    overrideColors,
    tileFaceTreatment,
    sharedEdgeRendering,
    generation,
    danzerScaleDepth,
    danzerNestedColors,
    danzerParentColorStrength,
    sphinxColorInheritance,
     sphinxInheritedOutlineColors,
     sphinxComplementaryOutlines,
    danzerNestedDepth,
    imageOpacity,
    imagePaletteOverlay,
    imagePaletteOverlayOpacity,
    imageSource,
    imageWarpAmount,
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
    scaleBands,
    tiles,
    zoom,
    atmosphere,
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
    return {
      x: rect.width > 0 ? ((point.x - rect.left) / rect.width) * 100 : 50,
      y: rect.height > 0 ? ((point.y - rect.top) / rect.height) * 100 : 50,
    };
  };

  return (
    <canvas
      ref={canvasRef}
      data-heisenberg-contour-canvas="true"
      data-contour-source-polygons={contourSourceEnabled ? tiles.length : 0}
      data-contour-overlay-points={contourOverlay?.points.length
        ? contourOverlay.points.length / CONTOUR_OVERLAY_POINT_STRIDE
        : 0}
      data-testid={twinPeaksSearchOverlay ? 'twin-peaks-search-main-canvas' : undefined}
      onPointerDown={event => {
        pointersRef.current.set(event.pointerId, { x: event.clientX, y: event.clientY });
        event.currentTarget.setPointerCapture(event.pointerId);
        const pointers = Array.from(pointersRef.current.values());
        if (pointers.length >= 2) {
          const [first, second] = pointers;
          gestureRef.current = {
            kind: 'twoFinger',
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
        }
      }}
      onPointerUp={event => {
        const wasTwoFinger = gestureRef.current?.kind === 'twoFinger';
        pointersRef.current.delete(event.pointerId);
        if (pointersRef.current.size === 1) {
          gestureRef.current = {
            kind: 'orbit',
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
        gestureRef.current = null;
      }}
      style={{
        position: 'absolute',
        inset: 20,
        width: 'calc(100% - 40px)',
        height: 'calc(100% - 40px)',
        display: 'block',
        background: backgroundColor,
        zIndex: sourceOnly ? 1 : undefined,
        touchAction: 'none',
        overflow: 'hidden',
        cursor: 'grab',
        pointerEvents: sourceOnly ? 'none' : 'auto',
      }}
      aria-label={`${family.name} polygon inspector`}
    />
  );
}