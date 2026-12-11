import type { DrawingDocument, DrawingPoint } from '../../lib/conway-way/drawing/types';

export type TorusSize = { width: number; height: number };
export type JoinableEndpoint = {
  strokeId: string;
  side: 'start' | 'end';
  point: DrawingPoint;
  distance: number;
};

const isMasterStroke = (source: string) =>
  source === 'live-pointer-master' || source === 'pointer-master';

function nearestPeriodicImage(
  point: DrawingPoint,
  reference: Pick<DrawingPoint, 'x' | 'y'>,
  torus: TorusSize,
): DrawingPoint {
  return {
    ...point,
    x: point.x + Math.round((reference.x - point.x) / torus.width) * torus.width,
    y: point.y + Math.round((reference.y - point.y) / torus.height) * torus.height,
  };
}

/** Find the closest retained pen-stroke endpoint using the shortest torus distance. */
export function findNearbyStrokeEndpoint(
  document: DrawingDocument,
  pointer: Pick<DrawingPoint, 'x' | 'y'>,
  radius: number,
  torus: TorusSize = document,
  excludedStrokeIds: ReadonlySet<string> = new Set(),
): JoinableEndpoint | null {
  if (!Number.isFinite(radius) || radius <= 0 ||
      ![torus.width, torus.height].every(value => Number.isFinite(value) && value > 0)) {
    return null;
  }

  let nearest: JoinableEndpoint | null = null;
  for (const stroke of document.strokes) {
    if (!isMasterStroke(stroke.source) || excludedStrokeIds.has(stroke.id) || stroke.points.length < 2) continue;
    const endpoints: Array<{ side: JoinableEndpoint['side']; point: DrawingPoint }> = [
      { side: 'start', point: stroke.points[0] },
      { side: 'end', point: stroke.points[stroke.points.length - 1] },
    ];
    for (const endpoint of endpoints) {
      const point = nearestPeriodicImage(endpoint.point, pointer, torus);
      const distance = Math.hypot(pointer.x - point.x, pointer.y - point.y);
      if (distance > radius) continue;
      if (!nearest || distance < nearest.distance ||
          (distance === nearest.distance &&
            `${stroke.id}:${endpoint.side}` < `${nearest.strokeId}:${nearest.side}`)) {
        nearest = { strokeId: stroke.id, side: endpoint.side, point, distance };
      }
    }
  }
  return nearest;
}

/** Convert an on-screen snap radius to drawing coordinates without assuming DPR. */
export function screenRadiusToDrawingUnits(
  radiusCssPixels: number,
  logicalWidth: number,
  displayedWidthCssPixels: number,
): number {
  if (![radiusCssPixels, logicalWidth, displayedWidthCssPixels].every(Number.isFinite) ||
      radiusCssPixels <= 0 || logicalWidth <= 0 || displayedWidthCssPixels <= 0) return 0;
  return radiusCssPixels * logicalWidth / displayedWidthCssPixels;
}

/** Convert a snap target back to the nearest periodic image of the original point. */
export function pointAtNearestTorusImage(
  target: DrawingPoint,
  reference: Pick<DrawingPoint, 'x' | 'y'>,
  torus: TorusSize,
): DrawingPoint {
  return nearestPeriodicImage(target, reference, torus);
}
