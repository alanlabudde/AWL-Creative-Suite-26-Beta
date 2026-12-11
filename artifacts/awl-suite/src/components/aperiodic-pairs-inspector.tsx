import { useHeisenbergVectorSource } from './heisenberg-conway-export';
import { projectedGridPacket } from '@/lib/conway-way/heisenberg-export';
import React, { useEffect, useMemo, useRef } from 'react';
import { DEFAULT_VERTEX_RING_STYLE, vertexGeometryFromPolygons, type RingPoint, type VertexRingStyle } from '@/vertex-rings';
import { useVertexRingAnalysis } from '@/hooks/use-vertex-ring-analysis';
import { drawVertexRings } from '@/vertex-ring-drawing';
import { fromCenteredSquarePoint, getCenteredSquareFrame } from '@/lib/geometry-frame';
import { type Quat } from '@/lib/quaternion';
import {
  projectPoint3D,
  type CameraPosition,
  type ClusterCenter,
  type ProjectedPoint,
} from '@/components/spectre-inspector';
import {
  getVividSpectreColor,
  spectreBlendSourceColor,
  spectreCompositeOperation,
  type SpectreBlendMode,
} from '@/spectre-palette';
import { buildAperiodicPairScene, type AperiodicColorRole, type AperiodicPairSystem, type AperiodicPoint } from '@/aperiodic-pairs/aperiodic-pairs-geometry';
import { SPECTRE_PATCH_MAX_ZOOM, SPECTRE_PATCH_MIN_ZOOM, type Point2 } from '@/spectre-geometry';
import {
  CONTOUR_OVERLAY_POINT_STRIDE,
  captureVisibleContourSource,
  drawContourOverlay,
  type ContourOverlay,
  type HeisenbergContourSource,
} from '@/pages/contour-helper/contour-overlay';

type PointerPoint = { x: number; y: number };
type Gesture = {
  kind: 'orbit' | 'pan' | 'twoFinger';
  startX: number;
  startY: number;
  startPanX: number;
  startPanY: number;
  startZoom: number;
  startDistance?: number;
  startMidpoint?: PointerPoint;
};

export type AperiodicPairsInspectorProps = {
  system: AperiodicPairSystem;
  showChairs: boolean;
  spectreStretchDegrees: number;
  rotationDeg: number;
  zoom: number;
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
  vertexSizeScale?: number;
  showLabels: boolean;
  showHudText: boolean;
  showCrosshair: boolean;
  showAxes: boolean;
  lineColor: string;
  backgroundColor: string;
  paletteColors: string[];
  paletteOpacity: number;
  paletteVividness: number;
  blendMode: SpectreBlendMode;
  lineOpacity: number;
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

const clampZoom = (value: number) => Math.max(SPECTRE_PATCH_MIN_ZOOM, Math.min(SPECTRE_PATCH_MAX_ZOOM, value));
const midpoint = (a: PointerPoint, b: PointerPoint): PointerPoint => ({ x: (a.x + b.x) / 2, y: (a.y + b.y) / 2 });
const distance = (a: PointerPoint, b: PointerPoint) => Math.hypot(a.x - b.x, a.y - b.y);

function roleColor(role: AperiodicColorRole, colors: string[], lineColor: string) {
  switch (role) {
    case 'a': return colors[0] ?? '#9db4dc';
    case 'b': return colors[1] ?? '#ecc680';
    case 'c':
    case 'chair':
    case 'red': return colors[2] ?? '#b8cc9f';
    case 'd':
    case 'mark':
    case 'blue': return colors[3] ?? '#e2ada0';
    case 'line': return lineColor;
  }
}

function canvasPoint(point: ProjectedPoint, frame: ReturnType<typeof getCenteredSquareFrame>) {
  const unit = frame.size / 100;
  return {
    x: frame.offsetX + point.x * unit,
    y: frame.offsetY + point.y * unit,
  };
}

function hexToRgba(hex: string, alpha: number) {
  const clean = hex.replace('#', '');
  const value = clean.length === 3 ? clean.split('').map(char => char + char).join('') : clean;
  const number = Number.parseInt(value, 16);
  if (!Number.isFinite(number)) return `rgba(148,163,184,${alpha})`;
  return `rgba(${(number >> 16) & 255},${(number >> 8) & 255},${number & 255},${alpha})`;
}

export function AperiodicPairsInspector(props: AperiodicPairsInspectorProps) {
  const {
    system, showChairs, spectreStretchDegrees, rotationDeg, zoom, cameraTravel, telephotoOptical,
    cameraPosition, clusterPosition, clusterOrientation, interactionMode, panX, panY,
    cameraOrientation, projection, lineWidth, knockoutOutline, knockoutOutlineColor,
    showVertices, vertexStyle = DEFAULT_VERTEX_RING_STYLE, vertexSizeScale = 1, showLabels, showHudText,
    showCrosshair, showAxes, lineColor, backgroundColor, paletteColors, paletteOpacity,
    paletteVividness, blendMode, lineOpacity, externalCanvasRef, exportBlobRef,
    contourOverlay, contourSourceEnabled, onContourSourceChange,
    onZoomChange, onPanChange, onCameraDrag, onClusterDrag,
  } = props;
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const contourCaptureRef = useRef<(() => HeisenbergContourSource) | null>(null);
  const vectorCapture = useHeisenbergVectorSource();
  const pointersRef = useRef(new Map<number, PointerPoint>());
  const gestureRef = useRef<Gesture | null>(null);
  const exportCleanRef = useRef(false);
  const redrawRef = useRef<(() => void) | null>(null);

  const scene = useMemo(
    () => buildAperiodicPairScene(system, { showChairs, spectreStretchDegrees }),
    [showChairs, spectreStretchDegrees, system],
  );
  useEffect(() => {
    if (!contourSourceEnabled || !onContourSourceChange) return;
    onContourSourceChange({
      sourceLabel: scene.label,
      captureVisible: () => contourCaptureRef.current?.() ?? null,
      polygons: scene.polygons.map((polygon, index) => ({
        id: `${system}-${index}`,
        vertices: polygon.map(([x, y]) => ({ x, y })),
      })),
    });
  }, [contourSourceEnabled, onContourSourceChange, scene, system]);
  const center = useMemo<Point2>(() => ({
    x: (scene.bounds.minX + scene.bounds.maxX) / 2,
    y: (scene.bounds.minY + scene.bounds.maxY) / 2,
  }), [scene]);
  const clusterCenter: ClusterCenter = { ...center, z: 0 };
  const fitScale = Math.min(
    74 / Math.max(scene.bounds.maxX - scene.bounds.minX, 1e-9),
    74 / Math.max(scene.bounds.maxY - scene.bounds.minY, 1e-9),
  );

  const overlayActive = showVertices || vertexStyle.secondaryVertices || vertexStyle.rings;
  const vertexGeometry = useMemo(
    () => vertexGeometryFromPolygons(
      overlayActive
        ? scene.polygons.map(polygon => polygon.map(([x, y]) => ({ x, y })))
        : [],
    ),
    [overlayActive, scene],
  );
  const vertexAnalysis = useVertexRingAnalysis(vertexGeometry, vertexStyle);
  const renderedVertexStyle = useMemo(
    () => ({
      ...vertexStyle,
      diameter: vertexStyle.diameter * vertexSizeScale,
      secondaryDiameter: vertexStyle.secondaryDiameter * vertexSizeScale,
    }),
    [vertexSizeScale, vertexStyle],
  );

  useEffect(() => {
    if (externalCanvasRef) externalCanvasRef.current = canvasRef.current;
    return () => {
      if (externalCanvasRef) externalCanvasRef.current = null;
    };
  }, [externalCanvasRef]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext('2d');
    if (!ctx) return;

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
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.clearRect(0, 0, rect.width, rect.height);
      ctx.fillStyle = backgroundColor;
      ctx.fillRect(0, 0, rect.width, rect.height);

      const frame = getCenteredSquareFrame(rect.width, rect.height);
      const unit = frame.size / 100;
      const project = (point: AperiodicPoint): ProjectedPoint => projectPoint3D(
        { x: point[0], y: point[1], z: 0 },
        rotationDeg,
        center,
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

      ctx.save();
      ctx.globalCompositeOperation = spectreCompositeOperation(blendMode);
      scene.layers.forEach(layer => {
        if (layer.when === 'chairs' && !showChairs) return;
        const path = new Path2D();
        let hasPath = false;
        layer.paths.forEach(points => {
          const projected = points.map(project);
          if (!projected.every(point => point.visible)) return;
          const screen = projected.map(point => canvasPoint(point, frame));
          if (screen.length < 2) return;
          path.moveTo(screen[0].x, screen[0].y);
          screen.slice(1).forEach(point => path.lineTo(point.x, point.y));
          if (layer.kind === 'fill') path.closePath();
          hasPath = true;
        });
        if (!hasPath) return;
        if (layer.kind === 'fill') {
          ctx.globalAlpha = Math.max(0, Math.min(1, paletteOpacity));
          ctx.fillStyle = spectreBlendSourceColor(
            getVividSpectreColor(roleColor(layer.role, paletteColors, lineColor), paletteVividness),
            blendMode,
          );
          ctx.fill(path);
          return;
        }
        const widthScale = Math.max(0, lineWidth / 0.1);
        const widthPx = layer.widthMode === 'world'
          ? (layer.width ?? 0.1) * unit * fitScale * zoom * widthScale
          : (layer.width ?? 0.8) * widthScale;
        if (lineWidth <= 0) return;
        ctx.lineCap = 'round';
        ctx.lineJoin = 'round';
        ctx.strokeStyle = spectreBlendSourceColor(roleColor(layer.role, paletteColors, lineColor), blendMode);
        ctx.globalAlpha = Math.max(0, Math.min(1, lineOpacity));
        if (knockoutOutline > 0) {
          ctx.strokeStyle = spectreBlendSourceColor(knockoutOutlineColor, blendMode);
          ctx.lineWidth = widthPx + knockoutOutline * 2;
          ctx.stroke(path);
          ctx.strokeStyle = spectreBlendSourceColor(roleColor(layer.role, paletteColors, lineColor), blendMode);
        }
        ctx.lineWidth = widthPx;
        ctx.stroke(path);
      });
      ctx.restore();
      ctx.globalAlpha = 1;
      ctx.globalCompositeOperation = 'source-over';

      const projectOverlay = (point: RingPoint) => {
        const projected = projectPoint3D(
          point,
          rotationDeg,
          center,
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
        return { ...canvasPoint(projected, frame), visible: projected.visible };
      };
      drawVertexRings(
        ctx,
        vertexGeometry,
        projectOverlay,
        renderedVertexStyle,
        showVertices,
        vertexAnalysis,
        rect.width,
        rect.height,
        exportCleanRef.current,
        blendMode,
      );

      if (!exportCleanRef.current && showCrosshair) {
        ctx.save();
        ctx.strokeStyle = backgroundColor.toLowerCase() === '#ffffff'
          ? 'rgba(100,116,139,0.28)'
          : 'rgba(203,213,225,0.22)';
        ctx.lineWidth = 1;
        ctx.beginPath();
        ctx.moveTo(frame.offsetX + frame.size * 0.08, frame.offsetY + frame.size / 2);
        ctx.lineTo(frame.offsetX + frame.size * 0.92, frame.offsetY + frame.size / 2);
        ctx.moveTo(frame.offsetX + frame.size / 2, frame.offsetY + frame.size * 0.08);
        ctx.lineTo(frame.offsetX + frame.size / 2, frame.offsetY + frame.size * 0.92);
        ctx.stroke();
        ctx.restore();
      }
      if (!exportCleanRef.current && showAxes) {
        const origin = projectPoint3D(
          { ...center, z: 0 },
          rotationDeg,
          center,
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
        const originCanvas = canvasPoint(origin, frame);
        const axes = [
          { label: 'X', color: '#f87171', end: { x: center.x + 2, y: center.y, z: 0 } },
          { label: 'Y', color: '#4ade80', end: { x: center.x, y: center.y + 2, z: 0 } },
          { label: 'Z', color: '#38bdf8', end: { x: center.x, y: center.y, z: 2 } },
        ];
        axes.forEach(axis => {
          const projected = projectPoint3D(
            axis.end, rotationDeg, center, fitScale, zoom, panX, panY,
            cameraOrientation, projection, cameraTravel, telephotoOptical,
            cameraPosition, clusterOrientation, clusterPosition, clusterCenter,
          );
          if (!projected.visible || !origin.visible) return;
          const end = canvasPoint(projected, frame);
          ctx.strokeStyle = axis.color;
          ctx.fillStyle = axis.color;
          ctx.lineWidth = 1.5;
          ctx.beginPath();
          ctx.moveTo(originCanvas.x, originCanvas.y);
          ctx.lineTo(end.x, end.y);
          ctx.stroke();
          ctx.font = '12px ui-monospace, monospace';
          ctx.fillText(axis.label, end.x + 3, end.y - 3);
        });
      }
      if (!exportCleanRef.current && showHudText) {
        ctx.fillStyle = backgroundColor.toLowerCase() === '#ffffff' ? '#334155' : '#cbd5e1';
        ctx.font = '11px ui-monospace, SFMono-Regular, Menlo, monospace';
        ctx.textAlign = 'left';
        ctx.fillText(
          `${scene.label.toUpperCase()} · ${scene.tileCount.toLocaleString()} FILL SHAPES · ${projection.toFixed(1)} PROJECTION · ${zoom.toFixed(2)}×`,
          frame.offsetX + 8,
          rect.height - 9,
        );
        if (showLabels) {
          ctx.textAlign = 'right';
          ctx.fillText(scene.label, frame.offsetX + frame.size - 8, frame.offsetY + 18);
        }
      }
      if (contourOverlay) {
        drawContourOverlay(ctx, contourOverlay, point => {
          const projected = project([point.x, point.y]);
          return { ...canvasPoint(projected, frame), visible: projected.visible };
        });
      }
      contourCaptureRef.current = () => captureVisibleContourSource(
        scene.label,
        scene.polygons.map((polygon, index) => ({
          id: `${system}-${index}`, vertices: polygon.map(([x, y]) => ({ x, y })),
        })),
        point => {
          const projected = project([point.x, point.y]);
          return { ...canvasPoint(projected, frame), visible: projected.visible };
        }, rect.width, rect.height,
      );
      vectorCapture.current = () => projectedGridPacket(scene.label,
        [...scene.polygons.map(polygon => ({ vertices: polygon.map(([x, y]) => ({ x, y })),
          fill: { color: '#000000', opacity: 0 } })),
        ...scene.layers.filter(layer => layer.kind === 'fill' && (layer.when !== 'chairs' || showChairs))
          .flatMap(layer => layer.paths.map(path => ({ vertices: path.map(([x, y]) => ({ x, y })),
            fill: { color: getVividSpectreColor(roleColor(layer.role, paletteColors, lineColor), paletteVividness),
              opacity: Math.max(0, Math.min(1, paletteOpacity)) } })))],
        point => {
          const projected = project([point.x, point.y]);
          return { ...canvasPoint(projected, frame), visible: projected.visible };
        }, rect.width, rect.height, lineColor,
        scene.layers.filter(layer => layer.kind !== 'fill' && (layer.when !== 'chairs' || showChairs))
          .flatMap(layer => layer.paths.map(path => ({
            vertices: path.map(([x, y]) => ({ x, y })),
            color: roleColor(layer.role, paletteColors, lineColor),
          }))));
    };
    redrawRef.current = draw;
    draw();
    const observer = new ResizeObserver(draw);
    observer.observe(canvas);
    return () => {
      observer.disconnect();
      redrawRef.current = null;
    };
  }, [
    cameraOrientation, cameraPosition, cameraTravel, center, clusterCenter, clusterOrientation,
    clusterPosition, fitScale, backgroundColor, blendMode, cameraPosition, lineColor,
    lineOpacity, lineWidth, knockoutOutline, knockoutOutlineColor, paletteColors, paletteOpacity,
    paletteVividness, panX, panY, projection, rotationDeg, scene, showAxes, showChairs,
    showCrosshair, showHudText, showLabels, showVertices, telephotoOptical, vertexAnalysis,
    renderedVertexStyle, vertexGeometry, zoom, contourOverlay,
  ]);

  useEffect(() => {
    if (!exportBlobRef) return;
    exportBlobRef.current = async () => new Promise(resolve => {
      const canvas = canvasRef.current;
      if (!canvas) {
        resolve(null);
        return;
      }
      exportCleanRef.current = true;
      redrawRef.current?.();
      canvas.toBlob(blob => {
        exportCleanRef.current = false;
        redrawRef.current?.();
        resolve(blob);
      }, 'image/jpeg', 1);
    });
    return () => { exportBlobRef.current = null; };
  }, [exportBlobRef, vertexAnalysis.waitUntilReady]);

  const viewportPoint = (canvas: HTMLCanvasElement, point: PointerPoint): Point2 => {
    const rect = canvas.getBoundingClientRect();
    const frame = getCenteredSquareFrame(rect.width, rect.height);
    return fromCenteredSquarePoint(frame, { x: point.x - rect.left, y: point.y - rect.top });
  };
  const startPointer = (point: PointerPoint, kind: 'orbit' | 'pan') => {
    gestureRef.current = {
      kind, startX: point.x, startY: point.y, startPanX: panX, startPanY: panY, startZoom: zoom,
    };
  };
  const handlePointerDown = (event: React.PointerEvent<HTMLCanvasElement>) => {
    event.preventDefault();
    event.currentTarget.setPointerCapture?.(event.pointerId);
    pointersRef.current.set(event.pointerId, { x: event.clientX, y: event.clientY });
    const points = Array.from(pointersRef.current.values());
    if (points.length === 1) {
      startPointer(points[0], event.button === 1 || event.shiftKey ? 'pan' : 'orbit');
    } else if (points.length >= 2) {
      gestureRef.current = {
        kind: 'twoFinger',
        startX: 0,
        startY: 0,
        startPanX: panX,
        startPanY: panY,
        startZoom: zoom,
        startDistance: distance(points[0], points[1]),
        startMidpoint: midpoint(points[0], points[1]),
      };
    }
  };
  const handlePointerMove = (event: React.PointerEvent<HTMLCanvasElement>) => {
    if (!pointersRef.current.has(event.pointerId)) return;
    event.preventDefault();
    pointersRef.current.set(event.pointerId, { x: event.clientX, y: event.clientY });
    const points = Array.from(pointersRef.current.values());
    const gesture = gestureRef.current;
    if (!gesture) return;
    if (points.length >= 2 && gesture.kind === 'twoFinger') {
      const mid = midpoint(points[0], points[1]);
      const startMid = gesture.startMidpoint ?? mid;
      const nextZoom = clampZoom(gesture.startZoom * distance(points[0], points[1]) / Math.max(gesture.startDistance ?? 1, 1));
      const startScreen = viewportPoint(event.currentTarget, startMid);
      const currentScreen = viewportPoint(event.currentTarget, mid);
      const anchorX = (startScreen.x - 50 - gesture.startPanX) / Math.max(gesture.startZoom, 0.0001);
      const anchorY = (startScreen.y - 50 - gesture.startPanY) / Math.max(gesture.startZoom, 0.0001);
      onZoomChange(nextZoom);
      onPanChange(currentScreen.x - 50 - anchorX * nextZoom, currentScreen.y - 50 - anchorY * nextZoom);
      return;
    }
    if (points.length === 1 && gesture.kind === 'pan') {
      const rect = event.currentTarget.getBoundingClientRect();
      const scale = rect.width > 0 ? 25 / rect.width : 0.25;
      onPanChange(
        gesture.startPanX + (event.clientX - gesture.startX) * scale,
        gesture.startPanY + (event.clientY - gesture.startY) * scale,
      );
    } else if (points.length === 1) {
      const drag = interactionMode === 'cluster' ? onClusterDrag : onCameraDrag;
      drag(event.clientX - gesture.startX, event.clientY - gesture.startY);
      gesture.startX = event.clientX;
      gesture.startY = event.clientY;
    }
  };
  const releasePointer = (event: React.PointerEvent<HTMLCanvasElement>) => {
    pointersRef.current.delete(event.pointerId);
    if (pointersRef.current.size === 0) gestureRef.current = null;
    else {
      const point = Array.from(pointersRef.current.values())[0];
      startPointer(point, 'orbit');
    }
  };
  const handleWheel = (event: React.WheelEvent<HTMLCanvasElement>) => {
    if (!event.ctrlKey && !event.metaKey) return;
    event.preventDefault();
    onZoomChange(clampZoom(zoom * Math.exp(-event.deltaY * 0.01)));
  };

  return (
    <canvas
      ref={canvasRef}
      data-heisenberg-contour-canvas="true"
      data-contour-source-polygons={contourSourceEnabled ? scene.polygons.length : 0}
      data-contour-overlay-points={contourOverlay?.points.length
        ? contourOverlay.points.length / CONTOUR_OVERLAY_POINT_STRIDE
        : 0}
      tabIndex={0}
      aria-label={`${scene.label} patch`}
      role="img"
      style={{
        position: 'absolute',
        inset: 20,
        width: 'calc(100% - 40px)',
        height: 'calc(100% - 40px)',
        display: 'block',
        touchAction: 'none',
        overflow: 'hidden',
        cursor: 'grab',
      }}
      onPointerDown={handlePointerDown}
      onPointerMove={handlePointerMove}
      onPointerUp={releasePointer}
      onPointerCancel={releasePointer}
      onLostPointerCapture={() => {
        pointersRef.current.clear();
        gestureRef.current = null;
      }}
      onWheel={handleWheel}
    />
  );
}
