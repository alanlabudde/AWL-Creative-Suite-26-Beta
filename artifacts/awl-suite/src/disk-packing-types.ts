import type { PenroseRhombus } from '@/penrose-geometry';
import type { PolygonTile } from '@/tiling-family';
import {
  maxClearanceRadius,
  normalizedClearanceRadius,
  polygonClearanceRadius,
} from '@/disk-packing-sizing';

export type DiskPackingAnchorKind =
  | 'vertex'
  | 'tile-center'
  | 'edge-midpoint'
  | 'cell-center';

export type DiskPackingAnchor = {
  id: string;
  kind: DiskPackingAnchorKind;
  x: number;
  y: number;
  angle?: number;
  sourceSize?: number;
  sourceFamily?: string;
  sourceId?: string;
  generation?: number;
  sourceColor?: string;
  hierarchyLevel?: number;
  hierarchyRatio?: number;
  recursiveSize?: number;
  isHierarchy?: boolean;
  fitRadius?: number;
  fitRatio?: number;
};

export type DiskPackingBounds = {
  minX: number;
  maxX: number;
  minY: number;
  maxY: number;
};

export type DiskPackingSnapshot = {
  source: string;
  sourceLabel: string;
  displayFitScale: number;
  generation: number;
  anchors: DiskPackingAnchor[];
  totalAnchorCount: number;
  totalVertexCount: number;
  totalCenterCount: number;
  cap: number;
  truncated: boolean;
  includeVertices: boolean;
  includeCenters: boolean;
  sourceBounds: DiskPackingBounds;
  sourceTiles: DiskPackingSourceTile[];
  hierarchyAnchors?: DiskPackingAnchor[];
};

export type DiskPackingSourceTile = {
  id: string;
  kind: string;
  vertices: readonly { x: number; y: number }[];
  center: { x: number; y: number };
  orientation: number;
  generation?: number;
  parentId?: string;
  hand?: 0 | 1;
};

export const DISK_PACKING_STANDARD_CAP = 512;
export const DISK_PACKING_EXTREME_CAP = 4096;

function pointKey(x: number, y: number) {
  return `${Math.round(x * 100000)},${Math.round(y * 100000)}`;
}

function meanEdgeLength(tile: DiskPackingSourceTile) {
  return tile.vertices.reduce((sum, point, index) => {
    const next = tile.vertices[(index + 1) % tile.vertices.length];
    return sum + Math.hypot(next.x - point.x, next.y - point.y);
  }, 0) / tile.vertices.length;
}

function vertexLocalSize(tile: DiskPackingSourceTile, index: number) {
  const previous = tile.vertices[(index + tile.vertices.length - 1) % tile.vertices.length];
  const point = tile.vertices[index];
  const next = tile.vertices[(index + 1) % tile.vertices.length];
  return (
    Math.hypot(point.x - previous.x, point.y - previous.y)
    + Math.hypot(next.x - point.x, next.y - point.y)
  ) / 2;
}

function hierarchyRatioFromEdge(edgeLength: number, rootEdgeLength: number) {
  return Math.max(
    0.000001,
    Math.min(1, edgeLength / Math.max(rootEdgeLength, 0.000001)),
  );
}

function defaultSourceColor(kind: string, paletteColors: string[]) {
  if (paletteColors.length === 0) {
    if (kind === 'thick' || kind === 'T0') return '#38bdf8';
    if (kind === 'T2') return '#c084fc';
    return '#fbbf24';
  }
  const preferredIndex = kind === 'thick' || kind === 'T0'
    ? 0
    : kind === 'thin' || kind === 'T1'
      ? 1
      : kind === 'T2'
        ? 2
        : 0;
  const index = Math.min(preferredIndex, paletteColors.length - 1);
  return paletteColors[index];
}

function sampleAnchors(anchors: DiskPackingAnchor[], limit: number) {
  if (anchors.length <= limit) return anchors;
  if (limit <= 1) return anchors.slice(0, 1);
  return Array.from({ length: limit }, (_, index) => (
    anchors[Math.round(index * (anchors.length - 1) / (limit - 1))]
  ));
}

function boundsFromTiles(tiles: readonly DiskPackingSourceTile[]): DiskPackingBounds {
  let minX = Number.POSITIVE_INFINITY;
  let maxX = Number.NEGATIVE_INFINITY;
  let minY = Number.POSITIVE_INFINITY;
  let maxY = Number.NEGATIVE_INFINITY;
  for (const tile of tiles) {
    for (const point of tile.vertices) {
      minX = Math.min(minX, point.x);
      maxX = Math.max(maxX, point.x);
      minY = Math.min(minY, point.y);
      maxY = Math.max(maxY, point.y);
    }
    minX = Math.min(minX, tile.center.x);
    maxX = Math.max(maxX, tile.center.x);
    minY = Math.min(minY, tile.center.y);
    maxY = Math.max(maxY, tile.center.y);
  }
  return Number.isFinite(minX)
    ? { minX, maxX, minY, maxY }
    : { minX: -1, maxX: 1, minY: -1, maxY: 1 };
}

export function createPolygonDiskPackingSnapshot(
  tiles: readonly DiskPackingSourceTile[],
  source: string,
  sourceLabel: string,
  displayFitScale: number,
  generation: number,
  options: {
    cap?: number;
    includeVertices?: boolean;
    includeCenters?: boolean;
    paletteColors?: string[];
    forceDisplay?: boolean;
    capEnabled?: boolean;
    sourceColor?: (tile: DiskPackingSourceTile) => string;
    hierarchyTiles?: readonly (readonly DiskPackingSourceTile[])[];
  } = {},
): DiskPackingSnapshot {
  const cap = Math.max(1, Math.floor(options.cap ?? DISK_PACKING_STANDARD_CAP));
  const includeVertices = options.includeVertices ?? true;
  const includeCenters = options.includeCenters ?? true;
  const paletteColors = options.paletteColors ?? [];
  const sourceBounds = boundsFromTiles(tiles);
  const sourceEdgeUnit = tiles.length > 0
    ? tiles.reduce((sum, tile) => sum + meanEdgeLength(tile), 0) / tiles.length
    : 1;
  const rootEdgeUnit = options.hierarchyTiles?.[0]?.length
    ? options.hierarchyTiles[0].reduce((sum, tile) => sum + meanEdgeLength(tile), 0)
      / options.hierarchyTiles[0].length
    : sourceEdgeUnit;
  const fitRadii = new Map(
    tiles.map(tile => [tile.id, polygonClearanceRadius(tile.vertices, tile.center)]),
  );
  const hierarchyRootTiles = options.hierarchyTiles?.[0] ?? [];
  const rootFitRadius = hierarchyRootTiles.length > 0
    ? maxClearanceRadius(hierarchyRootTiles.map(tile => (
      polygonClearanceRadius(tile.vertices, tile.center)
    )))
    : maxClearanceRadius(Array.from(fitRadii.values()));
  const vertexSizes = new Map<string, { total: number; count: number }>();
  if (includeVertices) {
    tiles.forEach(tile => {
      tile.vertices.forEach((point, index) => {
        const key = pointKey(point.x, point.y);
        const metric = vertexSizes.get(key) ?? { total: 0, count: 0 };
        metric.total += vertexLocalSize(tile, index);
        metric.count += 1;
        vertexSizes.set(key, metric);
      });
    });
  }
  const vertices = new Map<string, DiskPackingAnchor>();

  if (includeVertices) {
    tiles.forEach(tile => {
      tile.vertices.forEach((point, index) => {
        const key = pointKey(point.x, point.y);
        if (vertices.has(key)) return;
        const metric = vertexSizes.get(key);
        vertices.set(key, {
          id: `vertex:${key}`,
          kind: 'vertex',
          x: point.x,
          y: point.y,
          angle: tile.orientation,
          sourceId: tile.id,
          sourceFamily: tile.kind,
          generation,
          hierarchyLevel: generation,
          hierarchyRatio: hierarchyRatioFromEdge(
            metric ? metric.total / metric.count : sourceEdgeUnit,
            rootEdgeUnit,
          ),
          recursiveSize: hierarchyRatioFromEdge(
            metric ? metric.total / metric.count : sourceEdgeUnit,
            rootEdgeUnit,
          ),
           sourceColor: options.sourceColor?.(tile)
             ?? defaultSourceColor(tile.kind, paletteColors),
           fitRadius: fitRadii.get(tile.id),
           fitRatio: normalizedClearanceRadius(
             fitRadii.get(tile.id) ?? 0,
             rootFitRadius,
           ),
            sourceSize: Math.max(
              0.01,
              (metric ? metric.total / metric.count : sourceEdgeUnit) / Math.max(sourceEdgeUnit, 0.000001),
            ),
        });
      });
    });
  }

  const centers: DiskPackingAnchor[] = includeCenters
    ? tiles.map(tile => ({
      id: `center:${tile.id}`,
      kind: 'tile-center' as const,
      x: tile.center.x,
      y: tile.center.y,
      angle: tile.orientation,
      sourceSize: Math.max(0.01, meanEdgeLength(tile) / Math.max(sourceEdgeUnit, 0.000001)),
      sourceFamily: tile.kind,
      sourceId: tile.id,
      generation,
      hierarchyLevel: generation,
      hierarchyRatio: hierarchyRatioFromEdge(meanEdgeLength(tile), rootEdgeUnit),
      recursiveSize: hierarchyRatioFromEdge(meanEdgeLength(tile), rootEdgeUnit),
       sourceColor: options.sourceColor?.(tile)
         ?? defaultSourceColor(tile.kind, paletteColors),
       fitRadius: fitRadii.get(tile.id),
       fitRatio: normalizedClearanceRadius(
         fitRadii.get(tile.id) ?? 0,
         rootFitRadius,
       ),
    }))
    : [];

  const vertexAnchors = Array.from(vertices.values());
  const totalVertexCount = vertexAnchors.length;
  const totalCenterCount = centers.length;
  const totalAnchorCount = vertexAnchors.length + centers.length;
  const capEnabled = (options.capEnabled ?? generation >= 6) && !options.forceDisplay;
  // Keep the two source families independent. A center toggle must never
  // change which vertices are transferred, and vice versa.
  const vertexCap = capEnabled ? cap : Number.POSITIVE_INFINITY;
  const centerCap = capEnabled ? cap : Number.POSITIVE_INFINITY;
  const anchors = [
    ...sampleAnchors(vertexAnchors, vertexCap),
    ...sampleAnchors(centers, centerCap),
  ];

  const hierarchyAnchors = options.hierarchyTiles?.flatMap((levelTiles, levelIndex) => {
    const levelVertices = new Map<string, DiskPackingAnchor>();
    const levelVertexSizes = new Map<string, { total: number; count: number }>();
    if (includeVertices) {
      levelTiles.forEach(tile => {
        tile.vertices.forEach((point, index) => {
          const key = pointKey(point.x, point.y);
          const metric = levelVertexSizes.get(key) ?? { total: 0, count: 0 };
          metric.total += vertexLocalSize(tile, index);
          metric.count += 1;
          levelVertexSizes.set(key, metric);
        });
      });
      levelTiles.forEach(tile => {
        tile.vertices.forEach(point => {
          const key = pointKey(point.x, point.y);
          if (levelVertices.has(key)) return;
          const metric = levelVertexSizes.get(key);
          levelVertices.set(key, {
            id: `hierarchy:${levelIndex}:vertex:${key}`,
            kind: 'vertex',
            x: point.x,
            y: point.y,
            angle: tile.orientation,
            sourceId: tile.id,
            sourceFamily: tile.kind,
            generation: levelIndex,
            hierarchyLevel: levelIndex,
            isHierarchy: true,
            hierarchyRatio: hierarchyRatioFromEdge(
              metric ? metric.total / metric.count : rootEdgeUnit,
              rootEdgeUnit,
            ),
            recursiveSize: hierarchyRatioFromEdge(
              metric ? metric.total / metric.count : rootEdgeUnit,
              rootEdgeUnit,
            ),
            sourceColor: options.sourceColor?.(tile)
              ?? defaultSourceColor(tile.kind, paletteColors),
            sourceSize: Math.max(
              0.01,
              (metric ? metric.total / metric.count : rootEdgeUnit) / Math.max(sourceEdgeUnit, 0.000001),
            ),
          });
        });
      });
    }
    const levelCenters = includeCenters ? levelTiles.map(tile => ({
      id: `hierarchy:${levelIndex}:center:${tile.id}`,
      kind: 'tile-center' as const,
      x: tile.center.x,
      y: tile.center.y,
      angle: tile.orientation,
      sourceSize: Math.max(0.01, meanEdgeLength(tile) / Math.max(sourceEdgeUnit, 0.000001)),
      sourceFamily: tile.kind,
      sourceId: tile.id,
      generation: levelIndex,
      hierarchyLevel: levelIndex,
      isHierarchy: true,
      hierarchyRatio: hierarchyRatioFromEdge(meanEdgeLength(tile), rootEdgeUnit),
      recursiveSize: hierarchyRatioFromEdge(meanEdgeLength(tile), rootEdgeUnit),
      sourceColor: options.sourceColor?.(tile)
        ?? defaultSourceColor(tile.kind, paletteColors),
      fitRadius: polygonClearanceRadius(tile.vertices, tile.center),
      fitRatio: normalizedClearanceRadius(
        polygonClearanceRadius(tile.vertices, tile.center),
        rootFitRadius,
      ),
    })) : [];
    return [
      ...Array.from(levelVertices.values()),
      ...levelCenters,
    ];
  });

  return {
    source,
    sourceLabel,
    displayFitScale,
    generation,
    anchors,
    totalAnchorCount,
    totalVertexCount,
    totalCenterCount,
    cap: capEnabled ? cap : totalAnchorCount,
    truncated: totalAnchorCount > anchors.length,
    includeVertices,
    includeCenters,
    sourceBounds,
    sourceTiles: [...tiles],
    hierarchyAnchors,
  };
}

export function createPenroseDiskPackingSnapshot(
  tiles: PenroseRhombus[],
  generation: number,
  options: {
    cap?: number;
    includeVertices?: boolean;
    includeCenters?: boolean;
    paletteColors?: string[];
    forceDisplay?: boolean;
  } = {},
): DiskPackingSnapshot {
  const sourceTiles: DiskPackingSourceTile[] = tiles.map(tile => ({
    id: tile.id,
    kind: tile.kind,
    vertices: tile.vertices,
    center: tile.center,
    orientation: tile.orientation,
  }));
  return createPolygonDiskPackingSnapshot(
    sourceTiles,
    'heisenberg-penrose',
    'Heisenberg · Penrose',
    82,
    generation,
    {
      ...options,
      capEnabled: generation >= 6,
    },
  );
}

export function createDanzerDiskPackingSnapshot(
  tiles: readonly PolygonTile[],
  generation: number,
  options: {
    cap?: number;
    includeVertices?: boolean;
    includeCenters?: boolean;
    paletteColors?: string[];
    forceDisplay?: boolean;
    hierarchyTiles?: readonly (readonly PolygonTile[])[];
  } = {},
): DiskPackingSnapshot {
  const sourceTiles: DiskPackingSourceTile[] = tiles.map(tile => ({
    id: tile.id,
    kind: tile.kind,
    vertices: tile.vertices,
    center: tile.center,
    orientation: tile.orientation,
    generation: tile.generation,
    parentId: tile.parentId,
    hand: tile.hand,
  }));
  return createPolygonDiskPackingSnapshot(
    sourceTiles,
    'heisenberg-danzer',
    'Heisenberg · Danzer',
     82,
    generation,
    {
      ...options,
      hierarchyTiles: options.hierarchyTiles?.map(levelTiles => levelTiles.map(tile => ({
        id: tile.id,
        kind: tile.kind,
        vertices: tile.vertices,
        center: tile.center,
        orientation: tile.orientation,
        generation: tile.generation,
        parentId: tile.parentId,
        hand: tile.hand,
      }))),
      capEnabled: generation >= 4,
    },
  );
}