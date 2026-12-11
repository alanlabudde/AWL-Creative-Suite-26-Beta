import * as React from 'react';
import { useEffect, useId, useMemo, useRef, useState, type RefObject, type PointerEvent as ReactPointerEvent } from 'react';
import { buildSvgLayerGeometry, type SvgGeometryBounds, type SvgLayerGeometry } from '../lib/ltcc/svgExport';
import { createCurveEngine } from '../lib/ltcc/curveEngines';
import type { BoundaryMode, CurveEngineKind, HalfEdgeMesh, TorusDomain } from '../lib/ltcc/types';
import { automaticContrast } from '../lib/conway-way/appearance';
import {
  fitCropToAspect, lockCropToAspect, moveNormalizedCrop, normalizedBoundsWithin, normalizedCropToSvg,
  resizeNormalizedCropFromCenter, scaleNormalizedCrop, sourceFrameBounds, cropPresetForFrame,
  type CropBounds, type CropPreset, type NormalizedCrop, type SvgCropRect,
} from '../lib/ltcc/crop';

type Props = {
  mesh: HalfEdgeMesh | null;
  sourceMesh: HalfEdgeMesh | null;
  /** Open lines for the result layer and the source layer. */
  strands?: readonly { points: readonly { x: number; y: number }[]; color: string }[];
  sourceStrands?: readonly { points: readonly { x: number; y: number }[]; color: string }[];
  viewMode: 'source' | 'overlay' | 'result';
  engineKind: CurveEngineKind;
  boundary: BoundaryMode;
  tilePreview: boolean;
  frameWidth?: number;
  frameHeight?: number;
  baseOpacity: number;
  sourceBlur: number;
  resultOpacity: number;
  resultBlur: number;
  showFills: boolean;
  lineWidth: number;
  sourceLineWidth: number;
  sourceColorMode: 'source' | 'single';
  sourceStrokeColor: string;
  sourceOutline: boolean;
  sourceOutlineWidth: number;
  sourceOutlineColorMode: 'contrast' | 'single';
  sourceOutlineColor: string;
  resultColorMode: 'source' | 'single';
  resultStrokeColor: string;
  resultOutline: boolean;
  resultOutlineWidth: number;
  resultOutlineColorMode: 'contrast' | 'single';
  resultOutlineColor: string;
  backgroundColor: string;
  svgRef: RefObject<SVGSVGElement | null>;
  onCropChange: (crop: SvgCropRect | null) => void;
};

type PointerPoint = { x: number; y: number };
type CropGesture =
  | { kind: 'move' | 'resize'; pointerId: number; start: PointerPoint; crop: NormalizedCrop }
  | { kind: 'pinch'; pointerIds: [number, number]; startDistance: number; crop: NormalizedCrop };

const DEFAULT_STROKE = '#e8dfd0';

function clampUnit(value: number) {
  return Math.max(0, Math.min(1, value));
}

function normalizedPointer(svg: SVGSVGElement, clientX: number, clientY: number): PointerPoint | null {
  const matrix = svg.getScreenCTM();
  if (!matrix) return null;
  const point = svg.createSVGPoint();
  point.x = clientX;
  point.y = clientY;
  const transformed = point.matrixTransform(matrix.inverse());
  const box = svg.viewBox.baseVal;
  return {
    x: clampUnit((transformed.x - box.x) / box.width),
    y: clampUnit((transformed.y - box.y) / box.height),
  };
}

function mergeBounds(...bounds: SvgGeometryBounds[]): SvgGeometryBounds {
  return bounds.reduce((merged, item) => ({
    minX: Math.min(merged.minX, item.minX),
    minY: Math.min(merged.minY, item.minY),
    maxX: Math.max(merged.maxX, item.maxX),
    maxY: Math.max(merged.maxY, item.maxY),
  }));
}

function viewBoxBounds(
  content: SvgGeometryBounds,
  viewport: { width: number; height: number },
  blurPx: number,
): SvgGeometryBounds {
  const contentWidth = Math.max(content.maxX - content.minX, 1);
  const contentHeight = Math.max(content.maxY - content.minY, 1);
  const span = Math.max(contentWidth, contentHeight);
  const screenScale = viewport.width > 0 && viewport.height > 0
    ? Math.min(viewport.width / contentWidth, viewport.height / contentHeight)
    : 1;
  const pad = Math.max(span * 0.035, blurPx > 0 ? blurPx * 4 / Math.max(screenScale, 1e-4) : 0);
  return {
    minX: content.minX - pad,
    minY: content.minY - pad,
    maxX: content.maxX + pad,
    maxY: content.maxY + pad,
  };
}

function fitFrameCrop(
  frame: CropBounds | null,
  view: SvgGeometryBounds,
  outputAspect: number,
): NormalizedCrop {
  const viewWidth = Math.max(view.maxX - view.minX, 1);
  const viewHeight = Math.max(view.maxY - view.minY, 1);
  if (!frame) return fitCropToAspect(viewWidth, viewHeight, outputAspect);
  return lockCropToAspect(
    normalizedBoundsWithin(frame, view),
    viewWidth,
    viewHeight,
    outputAspect,
  );
}

function LayerPaths({ geometry, showFills, strokeWidth, strokeColorMode, strokeColor,
  outline, outlineWidth, outlineColorMode, outlineColor, backgroundColor }: {
  geometry: SvgLayerGeometry;
  showFills: boolean;
  strokeWidth: number;
  strokeColorMode: 'source' | 'single';
  strokeColor: string;
  outline: boolean;
  outlineWidth: number;
  outlineColorMode: 'contrast' | 'single';
  outlineColor: string;
  backgroundColor: string;
}) {
  const negativeMaskId = `ltcc-negative-${useId().replace(/[^a-zA-Z0-9_-]/g, '')}`;
  const strokeGroups = useMemo(() => {
    const groups = new Map<string, { color: string; paths: string[] }>();
    for (const edge of geometry.strokes) {
      const color = strokeColorMode === 'single' ? strokeColor : edge.color || DEFAULT_STROKE;
      const group = groups.get(color) ?? { color, paths: [] };
      group.paths.push(edge.d);
      groups.set(color, group);
    }
    return [...groups.values()];
  }, [geometry.strokes, strokeColorMode, strokeColor]);

  return <>
    {showFills && geometry.negativeSpace && <>
      <defs>
        <mask id={negativeMaskId} maskUnits="userSpaceOnUse" x={geometry.bounds.minX}
          y={geometry.bounds.minY} width={geometry.bounds.maxX - geometry.bounds.minX}
          height={geometry.bounds.maxY - geometry.bounds.minY}>
          <rect x={geometry.bounds.minX} y={geometry.bounds.minY}
            width={geometry.bounds.maxX - geometry.bounds.minX}
            height={geometry.bounds.maxY - geometry.bounds.minY} fill="#fff" />
          {geometry.negativeSpace.holes.map((d, index) =>
            <path key={`negative-hole-${index}`} d={d} fill="#000" fillRule="evenodd" />)}
        </mask>
      </defs>
      <rect x={geometry.bounds.minX} y={geometry.bounds.minY}
        width={geometry.bounds.maxX - geometry.bounds.minX}
        height={geometry.bounds.maxY - geometry.bounds.minY}
        fill={geometry.negativeSpace.color} fillOpacity={geometry.negativeSpace.opacity}
        mask={`url(#${negativeMaskId})`} data-testid="ltcc-negative-space-fill" />
    </>}
    {showFills && geometry.faces.map((face, index) => (
      <path key={`fill-${face.id}-${index}`} d={face.d} fill={face.color}
        fillOpacity={face.opacity} fillRule="evenodd" stroke="none" />
    ))}
    {outline && outlineWidth > 0 && strokeWidth > 0 && strokeGroups.map(group => (
      <path key={`outline-${group.color}`} d={group.paths.join(' ')} fill="none"
        stroke={outlineColorMode === 'single' ? outlineColor : automaticContrast(group.color || backgroundColor)}
        strokeWidth={strokeWidth + outlineWidth} vectorEffect="non-scaling-stroke"
        strokeLinecap="round" strokeLinejoin="round" />
    ))}
    {strokeWidth > 0 && strokeGroups.map(group => (
      <path key={`stroke-${group.color}`} d={group.paths.join(' ')} fill="none"
        stroke={group.color}
        strokeWidth={strokeWidth} vectorEffect="non-scaling-stroke"
        strokeLinecap="round" strokeLinejoin="round" />
    ))}
  </>;
}

export default function ConwayLtccSvgPreview(props: Props) {
  const [viewport, setViewport] = useState({ width: 0, height: 0 });
  const [cropPreset, setCropPreset] = useState<CropPreset>(() =>
    cropPresetForFrame(props.frameWidth, props.frameHeight));
  const [cropRect, setCropRect] = useState<NormalizedCrop | null>(null);
  const cropRectRef = useRef<NormalizedCrop | null>(cropRect);
  const pointersRef = useRef(new Map<number, PointerPoint>());
  const gestureRef = useRef<CropGesture | null>(null);
  const filterPrefix = `ltcc-${useId().replace(/[^a-zA-Z0-9_-]/g, '')}`;
  const engine = useMemo(() => createCurveEngine(props.engineKind), [props.engineKind]);
  const activeTorusDomain = props.boundary === 'toroidal'
    ? props.mesh?.toroidalDomain ?? props.sourceMesh?.toroidalDomain
    : undefined;
  const activeTorusWidth = activeTorusDomain?.width;
  const activeTorusHeight = activeTorusDomain?.height;
  const geometryOptions = useMemo(() => ({
    torusDomain: activeTorusDomain,
    repeat3x3: !!activeTorusDomain && props.tilePreview,
    defaultStroke: DEFAULT_STROKE,
    segmentsPerCurve: 12,
  }), [activeTorusDomain, props.tilePreview]);
  const sourceGeometry = useMemo(() => props.sourceMesh
    ? buildSvgLayerGeometry(props.sourceMesh, engine, { ...geometryOptions, strands: props.sourceStrands }) : null,
  [props.sourceMesh, engine, geometryOptions, props.sourceStrands]);
  const resultGeometry = useMemo(() => props.mesh
    ? buildSvgLayerGeometry(props.mesh, engine, { ...geometryOptions, strands: props.strands }) : null,
  [props.mesh, engine, geometryOptions, props.strands]);

  useEffect(() => {
    const svg = props.svgRef.current;
    if (!svg) return;
    const measure = () => {
      const rect = svg.getBoundingClientRect();
      if (rect.width > 0 && rect.height > 0) {
        setViewport(current => current.width === rect.width && current.height === rect.height
          ? current : { width: rect.width, height: rect.height });
      }
    };
    measure();
    const observer = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(measure);
    if (observer) observer.observe(svg.parentElement ?? svg);
    window.addEventListener('resize', measure);
    return () => {
      observer?.disconnect();
      window.removeEventListener('resize', measure);
    };
  }, [props.svgRef]);

  const contentBounds = useMemo(() => {
    if (sourceGeometry && resultGeometry) return mergeBounds(sourceGeometry.bounds, resultGeometry.bounds);
    return sourceGeometry?.bounds ?? resultGeometry?.bounds ?? { minX: 0, minY: 0, maxX: 1, maxY: 1 };
  }, [sourceGeometry, resultGeometry]);
  const singleFrameBounds = useMemo(() => {
    if (!props.frameWidth || !props.frameHeight) return null;
    return {
      minX: activeTorusDomain ? -props.frameWidth / 2 : 0,
      minY: activeTorusDomain ? -props.frameHeight / 2 : 0,
      maxX: activeTorusDomain ? props.frameWidth / 2 : props.frameWidth,
      maxY: activeTorusDomain ? props.frameHeight / 2 : props.frameHeight,
    };
  }, [props.frameWidth, props.frameHeight, activeTorusWidth, activeTorusHeight]);
  const fixedViewBounds = useMemo(() => {
    if (!props.frameWidth || !props.frameHeight) return null;
    return sourceFrameBounds(
      props.frameWidth, props.frameHeight, !!activeTorusDomain,
      !!activeTorusDomain && props.tilePreview,
    );
  }, [props.frameWidth, props.frameHeight, activeTorusWidth, activeTorusHeight, props.tilePreview]);
  const maxBlur = Math.max(props.sourceBlur, props.resultBlur);
  const viewBounds = useMemo(() => viewBoxBounds(fixedViewBounds ?? contentBounds, viewport, maxBlur),
    [fixedViewBounds, contentBounds, viewport, maxBlur]);
  const viewWidth = Math.max(viewBounds.maxX - viewBounds.minX, 1);
  const viewHeight = Math.max(viewBounds.maxY - viewBounds.minY, 1);
  const displayScale = viewport.width > 0 && viewport.height > 0
    ? Math.min(viewport.width / viewWidth, viewport.height / viewHeight)
    : 1;
  const unitsPerScreenPixel = 1 / Math.max(displayScale, 1e-4);
  const sourceFilterId = `${filterPrefix}-source-blur`;
  const resultFilterId = `${filterPrefix}-result-blur`;
  const filterRegion = {
    x: viewBounds.minX,
    y: viewBounds.minY,
    width: viewWidth,
    height: viewHeight,
  };
  const effectiveCrop = useMemo(() => cropPreset === 'off' || !cropRect
    ? null
    : lockCropToAspect(cropRect, viewWidth, viewHeight, cropPreset === 'square' ? 1 : 16 / 9),
  [cropPreset, cropRect, viewWidth, viewHeight]);
  cropRectRef.current = effectiveCrop;
  useEffect(() => {
    setCropPreset(cropPresetForFrame(props.frameWidth, props.frameHeight));
    setCropRect(null);
  }, [props.frameWidth, props.frameHeight, activeTorusWidth, activeTorusHeight, props.tilePreview]);
  const absoluteCrop = useMemo(() => !effectiveCrop
    ? null : normalizedCropToSvg(effectiveCrop, viewBounds),
  [effectiveCrop, viewBounds]);
  useEffect(() => props.onCropChange(absoluteCrop), [absoluteCrop, props.onCropChange]);
  useEffect(() => {
    if (cropPreset !== 'off' && !cropRect && viewport.width > 0 && viewport.height > 0)
      setCropRect(fitFrameCrop(singleFrameBounds, viewBounds, cropPreset === 'square' ? 1 : 16 / 9));
  }, [cropPreset, cropRect, singleFrameBounds, viewBounds, viewport.width, viewport.height]);

  const selectCrop = (preset: CropPreset) => {
    setCropPreset(preset);
    if (preset === 'off') {
      setCropRect(null);
      gestureRef.current = null;
      pointersRef.current.clear();
      return;
    }
    const aspect = preset === 'square' ? 1 : 16 / 9;
    setCropRect(fitFrameCrop(singleFrameBounds, viewBounds, aspect));
  };

  const handlePointerDown = (event: ReactPointerEvent<SVGSVGElement>) => {
    if (cropPreset === 'off') return;
    const point = normalizedPointer(event.currentTarget, event.clientX, event.clientY);
    if (!point) return;
    event.preventDefault();
    event.currentTarget.setPointerCapture(event.pointerId);
    const pointers = pointersRef.current;
    pointers.set(event.pointerId, point);
    const crop = effectiveCrop ?? fitFrameCrop(singleFrameBounds, viewBounds, cropPreset === 'square' ? 1 : 16 / 9);
    if (pointers.size === 1) {
      const target = event.target;
      const isCorner = target instanceof SVGElement && target.hasAttribute('data-crop-handle');
      gestureRef.current = {
        kind: isCorner ? 'resize' : 'move',
        pointerId: event.pointerId,
        start: point,
        crop,
      };
    } else {
      const pointerIds = [...pointers.keys()].slice(0, 2) as [number, number];
      const first = pointers.get(pointerIds[0])!;
      const second = pointers.get(pointerIds[1])!;
      gestureRef.current = {
        kind: 'pinch',
        pointerIds,
        startDistance: Math.max(Math.hypot(first.x - second.x, first.y - second.y), 1e-4),
        crop,
      };
    }
  };

  const handlePointerMove = (event: ReactPointerEvent<SVGSVGElement>) => {
    if (cropPreset === 'off' || !pointersRef.current.has(event.pointerId)) return;
    const point = normalizedPointer(event.currentTarget, event.clientX, event.clientY);
    if (!point) return;
    pointersRef.current.set(event.pointerId, point);
    const gesture = gestureRef.current;
    if (!gesture) return;
    if (gesture.kind === 'move' && gesture.pointerId === event.pointerId) {
      setCropRect(moveNormalizedCrop(gesture.crop, point.x - gesture.start.x, point.y - gesture.start.y));
    } else if (gesture.kind === 'resize' && gesture.pointerId === event.pointerId) {
      setCropRect(resizeNormalizedCropFromCenter(gesture.crop, point.x, point.y));
    } else if (gesture.kind === 'pinch') {
      const first = pointersRef.current.get(gesture.pointerIds[0]);
      const second = pointersRef.current.get(gesture.pointerIds[1]);
      if (!first || !second) return;
      const distance = Math.hypot(first.x - second.x, first.y - second.y);
      setCropRect(scaleNormalizedCrop(gesture.crop, distance / gesture.startDistance));
    }
  };

  const handlePointerEnd = (event: ReactPointerEvent<SVGSVGElement>) => {
    pointersRef.current.delete(event.pointerId);
    const remaining = [...pointersRef.current.entries()];
    if (remaining.length === 1) {
      const [pointerId, start] = remaining[0];
      const crop = cropRectRef.current;
      gestureRef.current = crop ? { kind: 'move', pointerId, start, crop } : null;
    } else {
      gestureRef.current = null;
    }
  };

  if (!sourceGeometry || !resultGeometry) {
    return <div className="cw-empty" data-testid="state-ltcc-empty">
      <h2>LTCC is waiting for valid geometry</h2>
      <p>Choose an imported drawing or a built-in seed. A failed transform keeps the last valid preview.</p>
    </div>;
  }

  return (
    <>
      <div className="cw-ltcc-crop-controls" role="group" aria-label="Export crop">
        <span>Crop for export</span>
        <div className="cw-seg">
          <button type="button" aria-pressed={cropPreset === 'off'} onClick={() => selectCrop('off')}>Off</button>
          <button type="button" aria-pressed={cropPreset === 'square'} onClick={() => selectCrop('square')}>Square</button>
          <button type="button" aria-pressed={cropPreset === 'hdtv'} onClick={() => selectCrop('hdtv')}>HDTV 16:9</button>
        </div>
        {cropPreset !== 'off' && <span className="cw-ltcc-crop-hint">Pinch to resize from center · drag to move</span>}
      </div>
      <svg
        ref={props.svgRef}
        className="cw-ltcc-svg"
        viewBox={`${viewBounds.minX} ${viewBounds.minY} ${viewWidth} ${viewHeight}`}
        preserveAspectRatio="xMidYMid meet"
        role="img"
        aria-label="LTCC layered vector preview"
        data-testid="svg-ltcc-preview"
        style={{ touchAction: cropPreset === 'off' ? 'auto' : 'none' }}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={handlePointerEnd}
        onPointerCancel={handlePointerEnd}
      >
        <defs>
          {activeTorusDomain && <clipPath id={`${filterPrefix}-torus-clip`}>
            <rect
              x={contentBounds.minX}
              y={contentBounds.minY}
              width={Math.max(contentBounds.maxX - contentBounds.minX, 1e-6)}
              height={Math.max(contentBounds.maxY - contentBounds.minY, 1e-6)}
            />
          </clipPath>}
          {props.sourceBlur > 0 && <filter id={sourceFilterId} filterUnits="userSpaceOnUse"
            x={filterRegion.x} y={filterRegion.y} width={filterRegion.width} height={filterRegion.height}
            colorInterpolationFilters="sRGB">
            <feGaussianBlur stdDeviation={props.sourceBlur * unitsPerScreenPixel} />
          </filter>}
          {props.resultBlur > 0 && <filter id={resultFilterId} filterUnits="userSpaceOnUse"
            x={filterRegion.x} y={filterRegion.y} width={filterRegion.width} height={filterRegion.height}
            colorInterpolationFilters="sRGB">
            <feGaussianBlur stdDeviation={props.resultBlur * unitsPerScreenPixel} />
          </filter>}
        </defs>
        <rect x={viewBounds.minX} y={viewBounds.minY} width={viewWidth} height={viewHeight}
          fill={props.backgroundColor} />
        {props.viewMode !== 'result' && <g data-testid="svg-ltcc-layer-source"
          opacity={Math.max(0, Math.min(1, props.baseOpacity))}
          clipPath={activeTorusDomain ? `url(#${filterPrefix}-torus-clip)` : undefined}
          filter={props.sourceBlur > 0 ? `url(#${sourceFilterId})` : undefined}>
          <LayerPaths geometry={sourceGeometry} showFills={props.showFills}
            strokeWidth={props.sourceLineWidth} strokeColorMode={props.sourceColorMode}
            strokeColor={props.sourceStrokeColor} outline={props.sourceOutline}
            outlineWidth={props.sourceOutlineWidth} outlineColorMode={props.sourceOutlineColorMode}
            outlineColor={props.sourceOutlineColor} backgroundColor={props.backgroundColor} />
        </g>}
        {props.viewMode !== 'source' && <g data-testid="svg-ltcc-layer-result"
          opacity={Math.max(0, Math.min(1, props.resultOpacity))}
          clipPath={activeTorusDomain ? `url(#${filterPrefix}-torus-clip)` : undefined}
          filter={props.resultBlur > 0 ? `url(#${resultFilterId})` : undefined}>
          <LayerPaths geometry={resultGeometry} showFills={props.showFills}
            strokeWidth={props.lineWidth} strokeColorMode={props.resultColorMode}
            strokeColor={props.resultStrokeColor} outline={props.resultOutline}
            outlineWidth={props.resultOutlineWidth} outlineColorMode={props.resultOutlineColorMode}
            outlineColor={props.resultOutlineColor} backgroundColor={props.backgroundColor} />
        </g>}
        {cropPreset !== 'off' && cropRect && absoluteCrop && <>
          <path
            data-export-exclude="true"
            d={`M ${viewBounds.minX} ${viewBounds.minY} H ${viewBounds.maxX} V ${viewBounds.maxY} H ${viewBounds.minX} Z
              M ${absoluteCrop.x} ${absoluteCrop.y} H ${absoluteCrop.x + absoluteCrop.width} V ${absoluteCrop.y + absoluteCrop.height} H ${absoluteCrop.x} Z`}
            fill="#07111c" fillOpacity=".58" fillRule="evenodd" pointerEvents="none" />
          <rect data-export-exclude="true" x={absoluteCrop.x} y={absoluteCrop.y}
            width={absoluteCrop.width} height={absoluteCrop.height} fill="none"
            stroke="#fff9e9" strokeWidth={2} vectorEffect="non-scaling-stroke" pointerEvents="none" />
          {[
            [absoluteCrop.x, absoluteCrop.y],
            [absoluteCrop.x + absoluteCrop.width, absoluteCrop.y],
            [absoluteCrop.x + absoluteCrop.width, absoluteCrop.y + absoluteCrop.height],
            [absoluteCrop.x, absoluteCrop.y + absoluteCrop.height],
          ].map(([cx, cy], index) => (
            <circle key={index} data-export-exclude="true" data-crop-handle="true"
              cx={cx} cy={cy} r={7 * unitsPerScreenPixel} fill="#e2b84f"
              stroke="#fff9e9" strokeWidth={1.5 * unitsPerScreenPixel} />
          ))}
        </>}
      </svg>
    </>
  );
}
