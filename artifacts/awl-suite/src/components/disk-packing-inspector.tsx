import { useHeisenbergVectorSource } from './heisenberg-conway-export';
import { projectedGridPacket } from '@/lib/conway-way/heisenberg-export';
import React, { useEffect, useRef, useMemo } from 'react';
import { DEFAULT_VERTEX_RING_STYLE, vertexGeometryFromPolygons, type VertexRingStyle } from '@/vertex-rings';
import { useVertexRingAnalysis } from '@/hooks/use-vertex-ring-analysis';
import { drawVertexRings } from '@/vertex-ring-drawing';
import { quatRotateVector, type Quat } from '@/lib/quaternion';
import {
  fromCenteredSquarePoint,
  getCenteredSquareFrame,
  toCenteredSquarePoint,
} from '@/lib/geometry-frame';
import type { DiskPackingAnchor, DiskPackingSnapshot } from '@/disk-packing-types';
import type { DiskPackingSizingMode } from '@/disk-packing-sizing';
import {
  DEFAULT_PERLIN_NOISE_SETTINGS,
  getPaletteBounds,
  getPerlinNoiseColor,
  type PerlinNoiseSettings,
  type SpectreBlendMode,
  type SpectrePaletteMode,
  spectreBlendSourceColor,
  spectreCompositeOperation,
} from '@/spectre-palette';
import type { DanzerNestedColor } from '@/components/polygon-inspector';

type CameraPosition = [number, number, number];

export type DiskPackingBlendMode = GlobalCompositeOperation | 'x-ray' | 'invert';

type DiskPackingInspectorProps = {
  snapshot: DiskPackingSnapshot | null;
  zoom: number;
  cameraPosition: CameraPosition;
  clusterPosition: CameraPosition;
  clusterOrientation: Quat;
  panX: number;
  panY: number;
  cameraOrientation: Quat;
  projection: number;
  rotationDeg: number;
  backgroundColor: string;
  lineColor: string;
  lineWidth: number;
  knockoutOutline: number;
  knockoutOutlineColor: string;
  showVertices?: boolean;
  vertexStyle?: VertexRingStyle;
  vertexDiameter: number;
  centerDiameter: number;
  overallSize: number;
  hierarchyCurve: number;
  hierarchyFloor: number;
  vertexOutlineWidth: number;
  centerOutlineWidth: number;
  sourceRingWidth: number;
  sourceRingDiameter: number;
  sourceRingColor: string;
  bringSourceRingsForward: boolean;
  recursiveSizing: boolean;
  hierarchySizingMode: DiskPackingSizingMode;
  boundaryWidth: number;
  paletteMode: SpectrePaletteMode;
  paletteColors: string[];
  perlinSettings?: PerlinNoiseSettings;
  blendMode: DiskPackingBlendMode;
  capacityOpacity: number;
  showSourceGeometry: boolean;
  showSourceUnderlay: boolean;
  showHierarchy: boolean;
  sourceCanvasRef?: React.MutableRefObject<HTMLCanvasElement | null>;
  danzerNestedColorMap?: ReadonlyMap<string, DanzerNestedColor>;
  danzerParentColorStrength: number;
  showLabels: boolean;
  externalCanvasRef?: React.MutableRefObject<HTMLCanvasElement | null>;
  exportBlobRef?: React.MutableRefObject<(() => Promise<Blob | null>) | null>;
  onZoomChange: (zoom: number) => void;
  onPanChange: (panX: number, panY: number) => void;
  onCameraDrag: (dx: number, dy: number) => void;
  onClusterDrag: (dx: number, dy: number) => void;
};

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
  return {
    x: 50 + x0 * depthFactor * fisheyeFactor * scale * zoom + panX,
    y: 50 - y0 * depthFactor * fisheyeFactor * scale * zoom + panY,
    z,
    depthFactor,
    visible: projection <= 0.05 || depth > nearClip,
  };
}

function stableColorIndex(value: string, length: number) {
  let hash = 2166136261;
  for (let index = 0; index < value.length; index += 1) {
    hash ^= value.charCodeAt(index);
    hash = Math.imul(hash, 16777619);
  }
  return Math.abs(hash) % Math.max(length, 1);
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

function colorForAnchor(
  anchor: DiskPackingAnchor,
  paletteMode: SpectrePaletteMode,
  paletteColors: string[],
  rotationDeg: number,
  perlinSettings: PerlinNoiseSettings = DEFAULT_PERLIN_NOISE_SETTINGS,
  perlinBounds?: ReturnType<typeof getPaletteBounds>,
  danzerNestedColorMap?: ReadonlyMap<string, DanzerNestedColor>,
  danzerParentColorStrength = 0.65,
) {
  if (paletteColors.length === 0) return anchor.sourceColor ?? '#e2e8f0';
  if (paletteMode === 'perlinNoise') {
    return getPerlinNoiseColor(
      { x: anchor.x, y: anchor.y },
      paletteColors,
      perlinSettings,
      perlinBounds,
    );
  }
  const kindOffset = anchor.sourceFamily === 'thin' ? 1 : 0;
  if (paletteMode === 'grayscale') return paletteColors[(kindOffset ? 3 : 1) % paletteColors.length];
  if (paletteMode === 'coherent') return paletteColors[(kindOffset ? 5 : 2) % paletteColors.length];
  if (paletteMode === 'penroseAngle' && anchor.angle !== undefined) {
    const normalized = (
      ((anchor.angle + rotationDeg * Math.PI / 180) % Math.PI) + Math.PI
    ) % Math.PI;
    const orientationIndex = Math.round(normalized / Math.PI * 5) % 5;
    return paletteColors[(orientationIndex * 2 + kindOffset) % Math.min(10, paletteColors.length)];
  }
  if (paletteMode === 'angle' && anchor.angle !== undefined) {
    const normalized = ((anchor.angle % Math.PI) + Math.PI) % Math.PI;
    return paletteColors[Math.round(normalized / Math.PI * paletteColors.length) % paletteColors.length];
  }
  if (paletteMode === 'danzerNestedFourColor' && anchor.sourceId && danzerNestedColorMap) {
    const assignment = danzerNestedColorMap.get(anchor.sourceId);
    if (assignment) {
      const familySize = Math.max(1, Math.floor(paletteColors.length / 4));
      const parentStart = Math.min(
        paletteColors.length - 1,
        assignment.parentColor * familySize,
      );
      const localColor = paletteColors[
        Math.min(
          paletteColors.length - 1,
          parentStart + (assignment.localColor % familySize),
        )
      ];
      const parentColor = paletteColors[parentStart];
      return mixHexColors(
        localColor,
        parentColor,
        Math.max(0, Math.min(1, danzerParentColorStrength)),
      );
    }
  }
  if (
    paletteMode === 'grayscaleEight'
    || paletteMode === 'fourColor'
    || paletteMode === 'localEight'
    || paletteMode === 'penroseStructuralHierarchy'
  ) {
    const colorCount = paletteMode === 'grayscaleEight'
      ? 8
      : paletteMode === 'fourColor'
        ? 4
        : paletteMode === 'localEight'
          ? 8
          : 16;
    return paletteColors[stableColorIndex(anchor.id, Math.min(colorCount, paletteColors.length))];
  }
  return paletteColors[stableColorIndex(anchor.id, paletteColors.length)];
}

export function DiskPackingInspector({
  snapshot,
  zoom,
  cameraPosition,
  clusterPosition,
  clusterOrientation,
  panX,
  panY,
  cameraOrientation,
  projection,
  rotationDeg,
  backgroundColor,
  lineColor,
  lineWidth,
  knockoutOutline,
  knockoutOutlineColor,
  showVertices = false,
  vertexStyle = DEFAULT_VERTEX_RING_STYLE,
  vertexDiameter,
  centerDiameter,
  overallSize,
  hierarchyCurve,
  hierarchyFloor,
  vertexOutlineWidth,
  centerOutlineWidth,
  sourceRingWidth,
  sourceRingDiameter,
  sourceRingColor,
  bringSourceRingsForward,
  recursiveSizing,
  hierarchySizingMode,
  boundaryWidth,
  paletteMode,
  paletteColors,
  perlinSettings = DEFAULT_PERLIN_NOISE_SETTINGS,
  blendMode,
  capacityOpacity,
  showSourceGeometry,
  showSourceUnderlay,
  showHierarchy,
  sourceCanvasRef,
  danzerNestedColorMap,
  danzerParentColorStrength,
  showLabels,
  externalCanvasRef,
  exportBlobRef,
  onZoomChange,
  onPanChange,
  onCameraDrag,
  onClusterDrag,
}: DiskPackingInspectorProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const vectorCapture = useHeisenbergVectorSource();
  const foregroundCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const redrawRef = useRef<(() => void) | null>(null);
  const exportCleanRef = useRef(false);
  const sourceTiles = useMemo(() => snapshot?.sourceTiles ?? [], [snapshot]);
  const perlinBounds = useMemo(
    () => getPaletteBounds((snapshot?.anchors ?? []).map(anchor => ({ x: anchor.x, y: anchor.y }))),
    [snapshot],
  );
  const vertexOverlayActive = showVertices || vertexStyle.secondaryVertices || vertexStyle.rings;
  const vertexGeometry = useMemo(
    () => vertexGeometryFromPolygons(vertexOverlayActive ? sourceTiles.map(tile => tile.vertices) : []),
    [sourceTiles, vertexOverlayActive],
  );
  const vertexRingAnalysis = useVertexRingAnalysis(vertexGeometry, vertexStyle);
  const pointersRef = useRef(new Map<number, { x: number; y: number }>());
  const gestureRef = useRef<{
    kind: 'orbit' | 'twoFinger';
    startX: number;
    startY: number;
    startZoom: number;
    startPanX: number;
    startPanY: number;
    startDistance?: number;
    startMidpoint?: { x: number; y: number };
  } | null>(null);

  useEffect(() => {
    if (externalCanvasRef) externalCanvasRef.current = canvasRef.current;
    return () => {
      if (externalCanvasRef) externalCanvasRef.current = null;
    };
  }, [externalCanvasRef]);

  useEffect(() => {
    if (!exportBlobRef) return;
    exportBlobRef.current = async () => {
      await vertexRingAnalysis.waitUntilReady();
      return new Promise(resolve => {
      const canvas = canvasRef.current;
      if (!canvas || canvas.width === 0 || canvas.height === 0) {
        resolve(null);
        return;
      }
      exportCleanRef.current = true;
      redrawRef.current?.();
      canvas.toBlob(blob => {
        exportCleanRef.current = false;
        redrawRef.current?.();
        resolve(blob);
      }, 'image/jpeg', 0.95);
      });
    };
    return () => {
      exportBlobRef.current = null;
    };
  }, [exportBlobRef, vertexRingAnalysis.waitUntilReady]);
  const sourceFit = useMemo(() => {
    if (!snapshot || snapshot.anchors.length === 0) {
      return {
        center: { x: 0, y: 0 },
        minX: -1,
        maxX: 1,
        minY: -1,
        maxY: 1,
        scale: 1,
      };
    }
    const { minX, maxX, minY, maxY } = snapshot.sourceBounds;
    return {
      center: { x: (minX + maxX) / 2, y: (minY + maxY) / 2 },
      minX,
      maxX,
      minY,
      maxY,
      scale: snapshot.displayFitScale / Math.max(maxX - minX, maxY - minY, 1),
    };
  }, [snapshot]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const draw = () => {
      const rect = canvas.getBoundingClientRect();
      const dpr = Math.min(2, window.devicePixelRatio || 1);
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
      const liveSourceCanvas = sourceCanvasRef?.current;
      const useLiveSource = Boolean(
        showSourceUnderlay
        && liveSourceCanvas
        && liveSourceCanvas.width > 0
        && liveSourceCanvas.height > 0,
      );
      if (useLiveSource && liveSourceCanvas) {
        context.drawImage(liveSourceCanvas, 0, 0, rect.width, rect.height);
      } else {
        context.fillStyle = backgroundColor;
        context.fillRect(0, 0, rect.width, rect.height);
      }
       let foregroundCanvas = foregroundCanvasRef.current;
       if (!foregroundCanvas) {
         foregroundCanvas = document.createElement('canvas');
         foregroundCanvasRef.current = foregroundCanvas;
       }
       if (foregroundCanvas.width !== width || foregroundCanvas.height !== height) {
         foregroundCanvas.width = width;
         foregroundCanvas.height = height;
       }
       const foregroundContext = foregroundCanvas.getContext('2d');
       if (!foregroundContext) return;
       const xRayMode = blendMode === 'x-ray';
       const visualOpacity = (normalOpacity: number) => xRayMode ? 0.5 : normalOpacity;
       const globalStrokeWidth = Math.max(0.01, lineWidth);
        const strokeWithKnockout = (
          color: string,
          width: number,
          alpha: number,
          forceNormal = false,
        ) => {
          const effectiveAlpha = forceNormal ? alpha : visualOpacity(alpha);
         foregroundContext.lineCap = 'round';
         foregroundContext.lineJoin = 'round';
         if (knockoutOutline > 0) {
          foregroundContext.strokeStyle = spectreBlendSourceColor(knockoutOutlineColor, blendMode === 'x-ray' ? 'source-over' : blendMode as SpectreBlendMode);
            foregroundContext.globalAlpha = effectiveAlpha;
           foregroundContext.lineWidth = width + knockoutOutline * 2;
           foregroundContext.stroke();
         }
          foregroundContext.strokeStyle = spectreBlendSourceColor(color, blendMode === 'x-ray' ? 'source-over' : blendMode as SpectreBlendMode);
          foregroundContext.globalAlpha = effectiveAlpha;
         foregroundContext.lineWidth = width;
         foregroundContext.stroke();
         foregroundContext.globalAlpha = 1;
       };
       let visualCount = 0;
       const beginVisual = () => {
          foregroundContext.globalCompositeOperation = visualCount === 0 || xRayMode || blendMode === 'invert'
           ? 'source-over'
            : spectreCompositeOperation(blendMode as SpectreBlendMode);
         visualCount += 1;
       };
       foregroundContext.setTransform(dpr, 0, 0, dpr, 0, 0);
       foregroundContext.clearRect(0, 0, rect.width, rect.height);

      if (!snapshot) {
        context.fillStyle = '#94a3b8';
        context.font = '700 12px Inter, sans-serif';
        context.textAlign = 'center';
        context.fillText(
          `SEND ${sourceCanvasRef ? 'DANZER' : 'PENROSE'} VERTICES + CENTERS TO BEGIN`,
          rect.width / 2,
          rect.height / 2,
        );
        context.textAlign = 'start';
        return;
      }

        // The hierarchy layer is intentionally center-only, but it includes
        // every available recursive level. Higher-level vertices are useful
        // source metadata, but drawing them as discs creates points that do
        // not belong to the visible terminal anchor collection and can look
        // like unexplained extra circles.
        const hierarchyCenters = showHierarchy
          ? (snapshot.hierarchyAnchors ?? []).filter(anchor => (
            anchor.kind === 'tile-center'
          ))
          : [];
        const renderAnchors = [
          ...snapshot.anchors,
          ...hierarchyCenters,
        ].filter(anchor => (
          (anchor.kind === 'vertex' || anchor.kind === 'tile-center')
          && Number.isFinite(anchor.x)
          && Number.isFinite(anchor.y)
        ));
        const hierarchySizeForAnchor = (anchor: DiskPackingAnchor) => {
          if (!recursiveSizing) return 1;
          if (
            hierarchySizingMode === 'edge-fit'
            && anchor.kind === 'tile-center'
            && anchor.fitRatio !== undefined
          ) {
            const depth = snapshot.source === 'heisenberg-danzer'
              ? Math.max(
                0,
                Math.min(
                  1,
                  1 - (anchor.hierarchyLevel ?? snapshot.generation)
                    / Math.max(1, snapshot.generation),
                ),
              )
              : 1;
            const depthFactor = snapshot.source === 'heisenberg-danzer'
              ? Math.max(
                Math.min(0.95, hierarchyFloor),
                hierarchyFloor
                  + (1 - hierarchyFloor) * Math.pow(
                    depth,
                    Math.max(0.05, hierarchyCurve),
                  ),
              )
              : 1;
            // The fit ratio is the geometric collision limit. The depth
            // factor can only reduce it, never enlarge a disc beyond its tile.
            return Math.min(1, anchor.fitRatio * depthFactor);
          }
          if (snapshot.source !== 'heisenberg-danzer') return 1;
          const ratio = Math.max(
            0.000001,
            Math.min(1, anchor.hierarchyRatio ?? anchor.recursiveSize ?? anchor.sourceSize ?? 1),
          );
          const curvePosition = Math.pow(ratio, Math.max(0.05, hierarchyCurve));
          return Math.max(
            Math.min(0.95, hierarchyFloor),
            Math.min(1, hierarchyFloor + (1 - hierarchyFloor) * curvePosition),
          );
        };
        const sizeForAnchor = (anchor: DiskPackingAnchor) => (
          overallSize * hierarchySizeForAnchor(anchor)
        );
       const projected = renderAnchors.map(anchor => ({
        anchor,
        point: projectPoint(
          anchor,
          sourceFit.center,
          sourceFit.scale,
          zoom,
          panX,
          panY,
          rotationDeg,
          cameraOrientation,
          projection,
          cameraPosition,
          clusterOrientation,
          clusterPosition,
        ),
      }));
       // Match the source inspectors' centered square frame, including when
       // the shared HDTV canvas is wider than it is tall.
        const frame = getCenteredSquareFrame(rect.width, rect.height);
        const toCanvasPoint = (point: { x: number; y: number }) => (
          toCenteredSquarePoint(frame, point)
        );
       if (showSourceUnderlay && !useLiveSource && snapshot.sourceTiles.length > 0) {
         sourceTiles
           .map(tile => ({
             tile,
             points: tile.vertices.map(point => projectPoint(
               point,
               sourceFit.center,
               sourceFit.scale,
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
           }))
           .filter(({ points }) => points.some(point => point.visible))
           .forEach(({ tile, points }) => {
             beginVisual();
             foregroundContext.save();
             foregroundContext.beginPath();
             points.forEach((point, index) => {
               const canvasPoint = toCanvasPoint(point);
               if (index === 0) foregroundContext.moveTo(canvasPoint.x, canvasPoint.y);
               else foregroundContext.lineTo(canvasPoint.x, canvasPoint.y);
             });
             foregroundContext.closePath();
             const sourceAnchor: DiskPackingAnchor = {
               id: `source-tile:${tile.id}`,
               kind: 'tile-center',
               x: tile.center.x,
               y: tile.center.y,
               angle: tile.orientation,
               sourceFamily: tile.kind,
               sourceSize: 1,
             };
              foregroundContext.fillStyle = spectreBlendSourceColor(colorForAnchor(
                sourceAnchor,
                paletteMode,
                paletteColors,
                rotationDeg,
                perlinSettings,
                perlinBounds,
              ), blendMode === 'x-ray' ? 'source-over' : blendMode as SpectreBlendMode);
              foregroundContext.globalAlpha = visualOpacity(1);
             foregroundContext.fill();
              strokeWithKnockout(lineColor, globalStrokeWidth, 1);
             foregroundContext.restore();
           });
       }

      const boundary = [
        { x: sourceFit.minX, y: sourceFit.minY },
        { x: sourceFit.maxX, y: sourceFit.minY },
        { x: sourceFit.maxX, y: sourceFit.maxY },
        { x: sourceFit.minX, y: sourceFit.maxY },
      ].map(point => projectPoint(
        point,
        sourceFit.center,
        sourceFit.scale,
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
       if (boundaryWidth > 0) beginVisual();
       foregroundContext.save();
        foregroundContext.strokeStyle = spectreBlendSourceColor(lineColor.toLowerCase() === backgroundColor.toLowerCase()
         ? '#0f172a'
          : lineColor, blendMode === 'x-ray' ? 'source-over' : blendMode as SpectreBlendMode);
        const boundaryStrokeWidth = globalStrokeWidth * boundaryWidth;
        foregroundContext.globalAlpha = boundaryWidth > 0 ? visualOpacity(0.88) : 0;
       foregroundContext.setLineDash([7, 5]);
       foregroundContext.beginPath();
      boundary.forEach((point, index) => {
         const { x, y } = toCanvasPoint(point);
         if (index === 0) foregroundContext.moveTo(x, y);
         else foregroundContext.lineTo(x, y);
      });
       foregroundContext.closePath();
        if (boundaryWidth > 0) {
          strokeWithKnockout(
             spectreBlendSourceColor(
               lineColor.toLowerCase() === backgroundColor.toLowerCase() ? '#0f172a' : lineColor,
               blendMode === 'x-ray' ? 'source-over' : blendMode as SpectreBlendMode,
             ),
            boundaryStrokeWidth,
            0.88,
          );
        }
       foregroundContext.setLineDash([]);
       foregroundContext.globalAlpha = 1;
       foregroundContext.restore();

       const drawSourceRings = (forceNormal: boolean) => {
         if (!showSourceGeometry) return;
         foregroundContext.save();
         projected
           .filter(({ anchor }) => anchor.kind === 'tile-center')
           .forEach(({ anchor, point }) => {
             if (forceNormal) {
               foregroundContext.globalCompositeOperation = 'source-over';
             } else {
               beginVisual();
             }
              const radius = Math.max(
                0.5,
                Math.min(
                  frame.size * 0.45,
                  frame.size * 0.0065
                    * sizeForAnchor(anchor)
                    * zoom
                    * point.depthFactor
                    * 1.55
                    * sourceRingDiameter,
                ),
              );
             const { x, y } = toCanvasPoint(point);
             foregroundContext.beginPath();
              foregroundContext.arc(x, y, radius, 0, Math.PI * 2);
             strokeWithKnockout(
               sourceRingColor,
               globalStrokeWidth * sourceRingWidth,
               forceNormal ? 1 : 0.28,
               forceNormal,
             );
           });
         foregroundContext.restore();
       };

       if (!bringSourceRingsForward) drawSourceRings(false);

       const projectedAnchors = projected
         .filter(({ point }) => point.visible)
         .sort((left, right) => left.point.z - right.point.z);
       const drawAnchors = [
         ...projectedAnchors.filter(({ anchor }) => !(
           anchor.isHierarchy && anchor.kind === 'tile-center'
         )),
         ...projectedAnchors
           .filter(({ anchor }) => anchor.isHierarchy && anchor.kind === 'tile-center')
           .sort((left, right) => (
             (right.anchor.hierarchyLevel ?? 0) - (left.anchor.hierarchyLevel ?? 0)
           )),
       ];
       drawAnchors
        .forEach(({ anchor, point }) => {
           beginVisual();
           const { x, y } = toCanvasPoint(point);
          const isCenter = anchor.kind === 'tile-center';
            const baseRadius = frame.size
              * 0.0065
              * sizeForAnchor(anchor)
              * zoom
              * point.depthFactor;
            const radius = Math.max(
              0.15,
              Math.min(
                frame.size * 0.45,
                baseRadius * (isCenter ? 1.55 * centerDiameter : 0.52 * vertexDiameter),
              ),
            );
           foregroundContext.beginPath();
           foregroundContext.arc(x, y, radius, 0, Math.PI * 2);
           foregroundContext.globalAlpha = visualOpacity(anchor.kind === 'tile-center' ? 0.86 : 0.95);
            foregroundContext.fillStyle = spectreBlendSourceColor(colorForAnchor(
             anchor,
             paletteMode,
             paletteColors,
             rotationDeg,
             perlinSettings,
             perlinBounds,
             danzerNestedColorMap,
              danzerParentColorStrength,
            ), blendMode === 'x-ray' ? 'source-over' : blendMode as SpectreBlendMode);
           foregroundContext.fill();
            foregroundContext.strokeStyle = spectreBlendSourceColor(
              lineColor,
              blendMode === 'x-ray' ? 'source-over' : blendMode as SpectreBlendMode,
            );
          const outlineWidth = isCenter ? centerOutlineWidth : vertexOutlineWidth;
          if (outlineWidth > 0) {
              strokeWithKnockout(lineColor, globalStrokeWidth * outlineWidth, 0.95);
          }
           foregroundContext.globalAlpha = xRayMode ? 0.5 : 1;

          if (showLabels && anchor.kind === 'tile-center') {
             beginVisual();
             foregroundContext.globalAlpha = xRayMode ? 0.5 : 1;
             foregroundContext.fillStyle = '#cbd5e1';
             foregroundContext.font = '9px monospace';
             foregroundContext.fillText(anchor.sourceFamily === 'thick' ? 'T' : 't', x + radius + 2, y - radius - 2);
          }
        });

       if (bringSourceRingsForward) drawSourceRings(true);

       context.save();
       context.globalAlpha = Math.max(0, Math.min(1, capacityOpacity));
        context.globalCompositeOperation = xRayMode ? 'source-over' : spectreCompositeOperation(blendMode as SpectreBlendMode);
       context.drawImage(foregroundCanvas, 0, 0, rect.width, rect.height);
       context.restore();
       drawVertexRings(context, vertexGeometry, point => {
         const projectedPoint = projectPoint(point, sourceFit.center, sourceFit.scale, zoom,
           panX, panY, rotationDeg, cameraOrientation, projection,
           cameraPosition, clusterOrientation, clusterPosition);
         return { ...toCanvasPoint(projectedPoint), visible: projectedPoint.visible };
        }, vertexStyle, showVertices, vertexRingAnalysis, rect.width, rect.height, exportCleanRef.current,
          blendMode === 'x-ray' ? 'source-over' : blendMode === 'xor' ? 'xor' : blendMode as SpectreBlendMode);
       vectorCapture.current = () => {
         if (!showSourceGeometry && !showSourceUnderlay)
           throw new Error('The disks are curves, not polygon edges. Turn on source geometry/underlay to export its actual tiling.');
         return projectedGridPacket('Disk packing · source tiling', sourceTiles.map(tile => ({
           ...tile, fill: { color: colorForAnchor({ id: `source-tile:${tile.id}`, kind: 'tile-center',
             x: tile.center.x, y: tile.center.y, angle: tile.orientation, sourceFamily: tile.kind, sourceSize: 1 },
             paletteMode, paletteColors, rotationDeg, perlinSettings, perlinBounds),
           opacity: showSourceUnderlay && !useLiveSource ? visualOpacity(1) : 0 },
         })), point => {
           const p = projectPoint(point, sourceFit.center, sourceFit.scale, zoom, panX, panY, rotationDeg,
             cameraOrientation, projection, cameraPosition, clusterOrientation, clusterPosition);
           return { ...toCanvasPoint(p), visible: p.visible };
         }, rect.width, rect.height, lineColor);
       };
    };
     redrawRef.current = draw;
     let frameRequest: number | null = null;
     const scheduleDraw = () => {
       if (frameRequest !== null) return;
       frameRequest = window.requestAnimationFrame(() => {
         frameRequest = null;
         draw();
       });
     };
     const observer = new ResizeObserver(scheduleDraw);
     observer.observe(canvas);
     scheduleDraw();
     return () => {
       observer.disconnect();
       if (frameRequest !== null) window.cancelAnimationFrame(frameRequest);
       redrawRef.current = null;
     };
  }, [
    backgroundColor,
    cameraOrientation,
    cameraPosition,
    clusterOrientation,
    clusterPosition,
    panX,
    panY,
    projection,
    rotationDeg,
    lineColor,
     lineWidth,
     knockoutOutline,
     knockoutOutlineColor,
    vertexDiameter,
    showVertices,
    vertexStyle,
    vertexGeometry,
    vertexRingAnalysis,
    centerDiameter,
     overallSize,
     hierarchyCurve,
     hierarchyFloor,
     hierarchySizingMode,
    vertexOutlineWidth,
    centerOutlineWidth,
    sourceRingWidth,
     sourceRingDiameter,
     sourceRingColor,
     bringSourceRingsForward,
     recursiveSizing,
    boundaryWidth,
    paletteMode,
    paletteColors,
    perlinBounds,
    perlinSettings,
    danzerNestedColorMap,
    danzerParentColorStrength,
    blendMode,
    capacityOpacity,
    showLabels,
    showSourceGeometry,
      showSourceUnderlay,
      showHierarchy,
     sourceCanvasRef,
     sourceTiles,
    snapshot,
    sourceFit,
    zoom,
  ]);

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
      onPointerDown={event => {
        event.currentTarget.setPointerCapture(event.pointerId);
        pointersRef.current.set(event.pointerId, { x: event.clientX, y: event.clientY });
        const pointers = Array.from(pointersRef.current.values());
        if (pointers.length >= 2) {
          const [first, second] = pointers;
          gestureRef.current = {
            kind: 'twoFinger',
            startX: event.clientX,
            startY: event.clientY,
            startZoom: zoom,
            startPanX: panX,
            startPanY: panY,
            startDistance: Math.hypot(second.x - first.x, second.y - first.y),
            startMidpoint: {
              x: (first.x + second.x) / 2,
              y: (first.y + second.y) / 2,
            },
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
          const nextZoom = Math.max(0.001, Math.min(30, gesture.startZoom * scale));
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
          const dx = event.clientX - previous.x;
          const dy = event.clientY - previous.y;
          if (event.shiftKey) onClusterDrag(dx, dy);
          else onCameraDrag(dx, dy);
        }
      }}
      onPointerUp={event => {
        pointersRef.current.delete(event.pointerId);
        gestureRef.current = pointersRef.current.size === 0 ? null : gestureRef.current;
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
        background: sourceCanvasRef ? 'transparent' : backgroundColor,
        zIndex: sourceCanvasRef ? 2 : undefined,
        touchAction: 'none',
        cursor: 'grab',
      }}
      aria-label="Disc Packing preview"
    />
  );
}