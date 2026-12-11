import {
  useEffect, useLayoutEffect, useRef, useState,
  type PointerEvent as ReactPointerEvent, type RefObject,
} from 'react';
import { createPortal } from 'react-dom';

type Point = { x: number; y: number };
export type LiveVectorPreview = {
  id: string;
  source: string;
  color: string;
  width: number;
  opacity: number;
  masterPoints: readonly Point[];
  simplifiedPoints: readonly Point[];
  tolerance: number;
  pending: boolean;
  closed?: boolean;
};

type Props = {
  previews: readonly LiveVectorPreview[];
  width: number;
  height: number;
  offsetX: number;
  offsetY: number;
  reduction: number;
  showVectorPreview: boolean;
  vectorModeBackground?: string;
  activeStroke?: {
    points: readonly Point[];
    color: string;
    width: number;
    opacity: number;
  } | null;
  /** Edit dots mode: the overlay takes touches so dots can be dragged and drawing pauses. */
  editing: boolean;
  canvasRef: RefObject<HTMLCanvasElement | null>;
  onMoveVertex: (
    strokeId: string, masterPointIndex: number, x: number, y: number,
    influenceStart?: number, influenceEnd?: number,
  ) => void;
};

const MAX_PATH_POINTS = 5000;
const MAX_SELECTABLE_VERTICES = 2400;
const MAX_MASTER_MARKERS = 1200;
const TILE_SHIFTS = [-1, 0, 1];

function sampleIndexes(length: number, maximum: number): number[] {
  if (length <= maximum) return Array.from({ length }, (_, index) => index);
  const stride = (length - 1) / (maximum - 1);
  return Array.from({ length: maximum }, (_, index) => Math.round(index * stride));
}

function polyline(points: readonly Point[], dx: number, dy: number, closed = false): string {
  const indexes = sampleIndexes(points.length, MAX_PATH_POINTS);
  if (closed && points.length > 2) indexes.push(0);
  return indexes
    .map(index => `${points[index].x + dx},${points[index].y + dy}`)
    .join(' ');
}

function wrap(value: number, size: number): number {
  return value - Math.floor(value / size) * size;
}

function sourceLabel(source: string): string {
  if (source.startsWith('pendulum-')) return 'Pendulum';
  if (source.startsWith('gravity')) return 'Gravity pen';
  if (source.startsWith('sun')) return 'Sun pen';
  if (source.startsWith('moon')) return 'Moon pen';
  return 'Hand line';
}

function torusDistance(a: Point, b: Point, width: number, height: number): number {
  const dx = a.x - b.x, dy = a.y - b.y;
  return Math.hypot(dx - Math.round(dx / width) * width, dy - Math.round(dy / height) * height);
}

function nearestMasterIndex(points: readonly Point[], point: Point, width: number, height: number): number {
  let nearest = 0, distance = Infinity;
  points.forEach((candidate, index) => {
    const next = torusDistance(candidate, point, width, height);
    if (next < distance) {
      nearest = index;
      distance = next;
    }
  });
  return nearest;
}

function pointBounds(points: readonly Point[], offsetX: number, offsetY: number) {
  let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
  for (const point of points) {
    minX = Math.min(minX, point.x + offsetX);
    minY = Math.min(minY, point.y + offsetY);
    maxX = Math.max(maxX, point.x + offsetX);
    maxY = Math.max(maxY, point.y + offsetY);
  }
  return { minX, minY, maxX, maxY };
}

export default function LiveSimplificationOverlay({
  previews, width, height, offsetX, offsetY, reduction, showVectorPreview, vectorModeBackground, editing, activeStroke,
  canvasRef, onMoveVertex,
}: Props) {
  const [selectedStrokeId, setSelectedStrokeId] = useState<string | null>(null);
  const [selected, setSelected] = useState(true);
  const [selectedVertex, setSelectedVertex] = useState<number | null>(null);
  const [selectedHandle, setSelectedHandle] = useState<string | null>(null);
  const [viewport, setViewport] = useState({ left: 0, top: 0, width: 0, height: 0 });
  const [draggingPoint, setDraggingPoint] = useState<{
    masterIndex: number; previewIndex: number; x: number; y: number;
    influenceStart: number; influenceEnd: number;
    startX: number; startY: number; startClientX: number; startClientY: number;
  } | null>(null);
  const dragRef = useRef<typeof draggingPoint>(null);
  const svgRef = useRef<SVGSVGElement | null>(null);

  const usablePreviews = previews.filter(item =>
    item.masterPoints.length >= 2 && item.simplifiedPoints.length >= 2);
  const previewIds = usablePreviews.map(item => item.id).join('|');
  const activePreview = usablePreviews.find(item => item.id === selectedStrokeId) ??
    usablePreviews.at(-1) ?? null;

  useEffect(() => {
    if (!usablePreviews.length) {
      setSelectedStrokeId(null);
      setSelectedVertex(null);
      setDraggingPoint(null);
      dragRef.current = null;
      return;
    }
    if (!usablePreviews.some(item => item.id === selectedStrokeId)) {
      setSelectedStrokeId(usablePreviews.at(-1)!.id);
      setSelected(true);
      setSelectedVertex(null);
      setSelectedHandle(null);
      setDraggingPoint(null);
      dragRef.current = null;
    }
  }, [previewIds]);

  useEffect(() => {
    setSelectedVertex(null);
    setSelectedHandle(null);
    setDraggingPoint(null);
    dragRef.current = null;
  }, [activePreview?.id]);

  useLayoutEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const measure = () => {
      const rect = canvas.getBoundingClientRect();
      const scaleX = rect.width / Math.max(canvas.width, 1);
      const scaleY = rect.height / Math.max(canvas.height, 1);
      const torusViewport = {
        left: rect.left + offsetX * scaleX,
        top: rect.top + offsetY * scaleY,
        width: width * scaleX,
        height: height * scaleY,
      };
      setViewport(previous =>
        previous.left === torusViewport.left && previous.top === torusViewport.top &&
        previous.width === torusViewport.width && previous.height === torusViewport.height
          ? previous
          : torusViewport,
      );
    };
    measure();
    const observer = typeof ResizeObserver === 'undefined' ? null : new ResizeObserver(measure);
    observer?.observe(canvas);
    window.addEventListener('resize', measure);
    window.addEventListener('scroll', measure, true);
    return () => {
      observer?.disconnect();
      window.removeEventListener('resize', measure);
      window.removeEventListener('scroll', measure, true);
    };
  }, [canvasRef, width, height, offsetX, offsetY]);

  if (viewport.width <= 0 || viewport.height <= 0) return null;

  const hasPreview = !!activePreview && activePreview.masterPoints.length >= 2 &&
    activePreview.simplifiedPoints.length >= 2;
  const preview = hasPreview ? activePreview : null;
  const masterPoints = hasPreview ? preview!.masterPoints : [];
  const simplifiedPoints = hasPreview ? preview!.simplifiedPoints : [];
  const activeMasterPoints = draggingPoint && preview && draggingPoint.masterIndex < masterPoints.length
    ? masterPoints.map((point, index) => index === draggingPoint.masterIndex
      ? { ...point, x: draggingPoint.x, y: draggingPoint.y }
      : point)
    : masterPoints;
  const activeSimplifiedPoints = draggingPoint
    ? simplifiedPoints.map((point, index) => index === draggingPoint.previewIndex
      ? { ...point, x: draggingPoint.x, y: draggingPoint.y }
      : point)
    : simplifiedPoints;
  // The portal SVG already occupies only the torus rectangle. Its path coordinates
  // therefore use torus-local points, not the full-window canvas offset.
  const masterBounds = pointBounds(activeMasterPoints, 0, 0);
  const centerX = (masterBounds.minX + masterBounds.maxX) / 2;
  const centerY = (masterBounds.minY + masterBounds.maxY) / 2;
  const tileX = -Math.floor(centerX / width) * width;
  const tileY = -Math.floor(centerY / height) * height;
  const originX = tileX;
  const originY = tileY;
  const bounds = pointBounds(activeSimplifiedPoints, originX, originY);
  const nodeIndexes = sampleIndexes(activeSimplifiedPoints.length, MAX_SELECTABLE_VERTICES);
  const masterNodeIndexes = sampleIndexes(activeMasterPoints.length, MAX_MASTER_MARKERS);
  const selectedPoint = selectedVertex === null ? null : activeSimplifiedPoints[selectedVertex];
  const handles = [
    ['nw', bounds.minX, bounds.minY], ['n', (bounds.minX + bounds.maxX) / 2, bounds.minY],
    ['ne', bounds.maxX, bounds.minY], ['e', bounds.maxX, (bounds.minY + bounds.maxY) / 2],
    ['se', bounds.maxX, bounds.maxY], ['s', (bounds.minX + bounds.maxX) / 2, bounds.maxY],
    ['sw', bounds.minX, bounds.maxY], ['w', bounds.minX, (bounds.minY + bounds.maxY) / 2],
  ] as const;

  const selectObject = (event: ReactPointerEvent<SVGElement>) => {
    event.stopPropagation();
    setSelected(true);
    setSelectedVertex(null);
    setSelectedHandle(null);
  };

  const beginVertexDrag = (event: ReactPointerEvent<SVGCircleElement>, previewIndex: number) => {
    if (!editing || !preview || !activeSimplifiedPoints.length || !activeMasterPoints.length) return;
    event.preventDefault();
    event.stopPropagation();
    const point = activeSimplifiedPoints[previewIndex];
    const masterIndex = nearestMasterIndex(activeMasterPoints, point, width, height);
    const before = activeSimplifiedPoints[previewIndex - 1];
    const after = activeSimplifiedPoints[previewIndex + 1];
    const next = {
      masterIndex,
      previewIndex,
      x: point.x,
      y: point.y,
      startX: point.x,
      startY: point.y,
      startClientX: event.clientX,
      startClientY: event.clientY,
      // Master samples between the neighboring dots bend with this one.
      influenceStart: before
        ? Math.min(masterIndex, nearestMasterIndex(activeMasterPoints, before, width, height))
        : masterIndex,
      influenceEnd: after
        ? Math.max(masterIndex, nearestMasterIndex(activeMasterPoints, after, width, height))
        : masterIndex,
    };
    dragRef.current = next;
    setDraggingPoint(next);
    setSelected(true);
    setSelectedVertex(previewIndex);
    setSelectedHandle(null);
    event.currentTarget.setPointerCapture(event.pointerId);
  };

  const moveVertexDrag = (event: ReactPointerEvent<SVGCircleElement>) => {
    const drag = dragRef.current;
    const svg = svgRef.current;
    const masterPoint = drag && activeMasterPoints[drag.masterIndex];
    if (!drag || !svg || !masterPoint) return;
    const rect = svg.getBoundingClientRect();
    if (rect.width <= 0 || rect.height <= 0) return;
    // Follow the finger continuously from where the drag began. Choosing the
    // "nearest torus copy" every frame made long drags jump half a frame.
    const next = {
      ...drag,
      x: drag.startX + (event.clientX - drag.startClientX) * width / rect.width,
      y: drag.startY + (event.clientY - drag.startClientY) * height / rect.height,
    };
    dragRef.current = next;
    setDraggingPoint(next);
  };

  const finishVertexDrag = (event: ReactPointerEvent<SVGCircleElement>) => {
    const drag = dragRef.current;
    if (drag && preview) {
      onMoveVertex(
        preview.id, drag.masterIndex, drag.x, drag.y, drag.influenceStart, drag.influenceEnd,
      );
    }
    dragRef.current = null;
    setDraggingPoint(null);
    if (event.currentTarget.hasPointerCapture(event.pointerId)) {
      event.currentTarget.releasePointerCapture(event.pointerId);
    }
  };

  return createPortal((
    <svg
      ref={svgRef}
      aria-label="Live vector line with selectable vertices"
      data-testid="overlay-live-simplification"
      data-preview-source={hasPreview ? preview!.source : ''}
      data-master-count={hasPreview ? masterPoints.length : 0}
      data-simplified-count={hasPreview ? simplifiedPoints.length : 0}
      data-tolerance={hasPreview ? preview!.tolerance : ''}
      viewBox={`0 0 ${width} ${height}`}
      preserveAspectRatio="none"
      style={{
        position: 'fixed', left: viewport.left, top: viewport.top,
        zIndex: 30, width: viewport.width, height: viewport.height,
        overflow: 'hidden', pointerEvents: showVectorPreview && editing ? 'all' : 'none',
        touchAction: showVectorPreview && editing ? 'none' : undefined,
      }}
      onPointerDown={event => {
        // In Edit dots mode, a touch on empty space must not start a painted stroke.
        if (!editing) return;
        event.preventDefault();
        event.stopPropagation();
      }}
    >
      <defs>
        <clipPath id="live-vector-frame-clip">
          <rect x="0" y="0" width={width} height={height} />
        </clipPath>
      </defs>
      {vectorModeBackground && (
        <rect
          data-testid="vector-mode-frame-background"
          x="0"
          y="0"
          width={width}
          height={height}
          fill={vectorModeBackground}
          pointerEvents="none"
        />
      )}
      {showVectorPreview && editing && !hasPreview && (
        <g pointerEvents="none">
          <rect x={width - 252} y="47" width="246" height="19" rx="4" fill="rgba(7, 16, 27, .86)" stroke="#fbbf24" />
          <text x={width - 246} y="60" fill="#fff" fontSize="10" fontFamily="ui-monospace, monospace">
            No vector points yet — draw a new line
          </text>
        </g>
      )}
      {showVectorPreview && hasPreview && preview && (
        <>
          <g clipPath="url(#live-vector-frame-clip)">
            {usablePreviews.map(item => {
                const isActive = item.id === preview.id;
                const points = isActive ? activeSimplifiedPoints : item.simplifiedPoints;
                const master = isActive ? activeMasterPoints : item.masterPoints;
                const itemBounds = pointBounds(master, 0, 0);
                const itemCenterX = (itemBounds.minX + itemBounds.maxX) / 2;
                const itemCenterY = (itemBounds.minY + itemBounds.maxY) / 2;
                const itemOriginX = -Math.floor(itemCenterX / width) * width;
                const itemOriginY = -Math.floor(itemCenterY / height) * height;
                return (
                  <g
                    key={item.id}
                    onPointerDown={event => {
                      if (isActive || !editing) return;
                      event.stopPropagation();
                      setSelectedStrokeId(item.id);
                      setSelected(true);
                      setSelectedVertex(null);
                      setSelectedHandle(null);
                    }}
                  >
                    {TILE_SHIFTS.flatMap(tileXShift => TILE_SHIFTS.map(tileYShift => {
                      const dx = itemOriginX + tileXShift * width;
                      const dy = itemOriginY + tileYShift * height;
                      return (
                        <g key={`${item.id}-${tileXShift}-${tileYShift}`}>
                          <polyline
                            points={polyline(master, dx, dy, item.closed)}
                            fill="none"
                            stroke={isActive ? '#e2e8f0' : item.color}
                            strokeWidth={isActive ? 1.2 : 1}
                            strokeDasharray="3 4"
                            strokeOpacity={isActive ? 0.72 : Math.min(0.45, item.opacity)}
                            vectorEffect="non-scaling-stroke"
                          />
                          <polyline
                            points={polyline(points, dx, dy, item.closed)}
                            fill="none"
                            stroke={isActive ? '#ffd166' : item.color}
                            strokeWidth={isActive ? 2 : Math.max(1, item.width)}
                            strokeOpacity={item.opacity}
                            strokeLinejoin="round"
                            strokeLinecap="round"
                            vectorEffect="non-scaling-stroke"
                            style={{ pointerEvents: editing ? 'stroke' : 'none', cursor: 'pointer' }}
                            onPointerDown={event => {
                              if (isActive || !editing) return;
                              event.stopPropagation();
                              setSelectedStrokeId(item.id);
                              setSelected(true);
                              setSelectedVertex(null);
                              setSelectedHandle(null);
                            }}
                          />
                          {points.length <= 400 && points.map((point, index) => (
                            <circle key={`dot-${index}`} cx={point.x + dx} cy={point.y + dy} r={2.2}
                              fill={item.color} stroke="#0b1220" strokeWidth={0.8} pointerEvents="none" />
                          ))}
                        </g>
                      );
                    }))}
                    {isActive && (
                      <>
                        <g pointerEvents="none" aria-hidden="true">
                          {editing && masterNodeIndexes.map(index => {
                            const point = activeMasterPoints[index];
                            return (
                              <circle
                                key={`master-vertex-${index}`}
                                cx={wrap(point.x + itemOriginX, width)}
                                cy={wrap(point.y + itemOriginY, height)}
                                r={1.6}
                                fill="#38bdf8"
                                fillOpacity={0.82}
                              />
                            );
                          })}
                        </g>
                        {selected && editing && (
                          <>
                            <rect
                              x={bounds.minX}
                              y={bounds.minY}
                              width={Math.max(bounds.maxX - bounds.minX, 1)}
                              height={Math.max(bounds.maxY - bounds.minY, 1)}
                              fill="none"
                              stroke="#38bdf8"
                              strokeWidth={1.4}
                              strokeDasharray="5 3"
                              vectorEffect="non-scaling-stroke"
                              style={{ pointerEvents: 'stroke', cursor: 'pointer' }}
                              onPointerDown={selectObject}
                            />
                            {handles.map(([name, x, y]) => (
                              <rect
                                key={name}
                                x={x - 5}
                                y={y - 5}
                                width={10}
                                height={10}
                                rx={1}
                                fill={selectedHandle === name ? '#fb7185' : '#f8fafc'}
                                stroke="#0284c7"
                                strokeWidth={1.5}
                                vectorEffect="non-scaling-stroke"
                                style={{ pointerEvents: 'all', cursor: 'pointer' }}
                                aria-label={`Select ${name} bounding handle`}
                                onPointerDown={event => {
                                  event.stopPropagation();
                                  setSelected(true);
                                  setSelectedVertex(null);
                                  setSelectedHandle(name);
                                }}
                              />
                            ))}
                          </>
                        )}
                        {nodeIndexes.map(index => {
                              const point = activeSimplifiedPoints[index];
                              const x = wrap(point.x + itemOriginX, width);
                              const y = wrap(point.y + itemOriginY, height);
                              const isSelected = selectedVertex === index;
                              return (
                                <circle
                                  key={`vertex-${index}`}
                                  cx={x}
                                  cy={y}
                                  r={isSelected ? 6 : 4}
                                  fill={isSelected ? '#fb7185' : '#f8fafc'}
                                  stroke="#d97706"
                                  strokeWidth={1.6}
                                  vectorEffect="non-scaling-stroke"
                                  style={{ pointerEvents: editing ? 'all' : 'none', cursor: 'grab', touchAction: 'none' }}
                                  aria-label={`Move vector vertex ${index + 1}`}
                                  onPointerDown={event => beginVertexDrag(event, index)}
                                  onPointerMove={moveVertexDrag}
                                  onPointerUp={finishVertexDrag}
                                  onPointerCancel={finishVertexDrag}
                                />
                              );
                            })}
                      </>
                    )}
                  </g>
                );
              })}
          </g>
          <g pointerEvents="none">
            <rect x={width - 236} y="6" width="230" height="31" rx="4" fill="rgba(7, 16, 27, .86)" stroke="#fbbf24" />
            <text x={width - 230} y="19" fill="#fff" fontSize="10" fontFamily="ui-monospace, monospace">
              {sourceLabel(preview.source)} · {Math.round(reduction)}% · {previews.length} lines
            </text>
            <text x={width - 230} y="31" fill="#cbd5e1" fontSize="9" fontFamily="ui-monospace, monospace">
              {simplifiedPoints.length} / {masterPoints.length} vertices
              {preview.pending ? ' · updating' : ''}
              {selectedPoint ? ` · #${selectedVertex! + 1} (${selectedPoint.x.toFixed(1)}, ${selectedPoint.y.toFixed(1)})` : ''}
            </text>
          </g>
        </>
      )}
      {showVectorPreview && activeStroke && activeStroke.points.length > 0 && (
        <g clipPath="url(#live-vector-frame-clip)" pointerEvents="none" data-testid="live-active-stroke">
          {TILE_SHIFTS.flatMap(tileXShift => TILE_SHIFTS.map(tileYShift => {
            const first = activeStroke.points[0];
            const baseOriginX = -Math.floor(first.x / width) * width;
            const baseOriginY = -Math.floor(first.y / height) * height;
            const dx = baseOriginX + tileXShift * width;
            const dy = baseOriginY + tileYShift * height;
            return (
              <g key={`active-${tileXShift}-${tileYShift}`}>
                {activeStroke.points.length >= 2 && (
                  <polyline
                    points={polyline(activeStroke.points, dx, dy, false)}
                    fill="none"
                    stroke={activeStroke.color}
                    strokeWidth={Math.max(1.5, activeStroke.width)}
                    strokeOpacity={activeStroke.opacity}
                    strokeLinejoin="round"
                    strokeLinecap="round"
                    vectorEffect="non-scaling-stroke"
                  />
                )}
                <circle
                  cx={first.x + dx}
                  cy={first.y + dy}
                  r={5}
                  fill="rgba(74, 222, 128, 0.25)"
                  stroke="#4ade80"
                  strokeWidth={1.6}
                  vectorEffect="non-scaling-stroke"
                />
              </g>
            );
          }))}
        </g>
      )}
    </svg>
  ), document.body);
}
