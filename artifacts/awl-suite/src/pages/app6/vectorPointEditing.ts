import type { DrawingDocument } from '../../lib/conway-way/drawing/types';

export type VectorPointMove = {
  strokeId: string;
  pointIndex: number;
  x: number;
  y: number;
  /**
   * Master-point indexes of the neighboring visible vertices. Master points between
   * them follow the drag with a linear falloff, so dragging one visible vertex bends
   * the line instead of pulling out a one-sample spike from a dense path.
   */
  influenceStart?: number;
  influenceEnd?: number;
};

export type VectorPointMoveResult = {
  document: DrawingDocument;
  moved: boolean;
  snappedTo?: { strokeId: string; pointIndex: number };
  closed?: boolean;
};

/** Dropping one end of a line this close to its other end closes it into a polygon. */
export const CLOSE_LOOP_RADIUS = 18;

function nearestImage(value: number, reference: number, period: number): number {
  return value + Math.round((reference - value) / period) * period;
}

function torusDistance(
  ax: number, ay: number, bx: number, by: number, width: number, height: number,
): number {
  const dx = ax - bx, dy = ay - by;
  const wrappedX = dx - Math.round(dx / width) * width;
  const wrappedY = dy - Math.round(dy / height) * height;
  return Math.hypot(wrappedX, wrappedY);
}

/** Move one retained master vertex and snap it onto a nearby vertex on the torus. */
export function moveVectorPoint(
  document: DrawingDocument,
  move: VectorPointMove,
  snapRadius = 10,
): VectorPointMoveResult {
  const sourceStroke = document.strokes.find(stroke => stroke.id === move.strokeId);
  if (!sourceStroke || !Number.isInteger(move.pointIndex) ||
      move.pointIndex < 0 || move.pointIndex >= (sourceStroke.masterPoints ?? sourceStroke.points).length ||
      !Number.isFinite(move.x) || !Number.isFinite(move.y)) {
    return { document, moved: false };
  }

  const sourceMaster = sourceStroke.masterPoints ?? sourceStroke.points;
  const lastIndex = sourceMaster.length - 1;
  const isEndpoint = move.pointIndex === 0 || move.pointIndex === lastIndex;
  let x = move.x;
  let y = move.y;
  let snappedTo: VectorPointMoveResult['snappedTo'];
  let closed = false;

  // Closing a loop takes priority: an end dropped near the same line's other end.
  if (isEndpoint && lastIndex >= 2) {
    const otherIndex = move.pointIndex === 0 ? lastIndex : 0;
    const other = sourceMaster[otherIndex];
    if (torusDistance(x, y, other.x, other.y, document.width, document.height) <= CLOSE_LOOP_RADIUS) {
      x = nearestImage(other.x, x, document.width);
      y = nearestImage(other.y, y, document.height);
      snappedTo = { strokeId: sourceStroke.id, pointIndex: otherIndex };
      closed = true;
    }
  }

  if (!closed) {
    let closest = snapRadius;
    for (const candidateStroke of document.strokes) {
      const candidatePoints = candidateStroke.masterPoints ?? candidateStroke.points;
      for (let pointIndex = 0; pointIndex < candidatePoints.length; pointIndex++) {
        if (candidateStroke.id === move.strokeId && Math.abs(pointIndex - move.pointIndex) <= 1) continue;
        const candidate = candidatePoints[pointIndex];
        const distance = torusDistance(
          move.x, move.y, candidate.x, candidate.y, document.width, document.height,
        );
        if (distance > closest) continue;
        closest = distance;
        x = nearestImage(candidate.x, move.x, document.width);
        y = nearestImage(candidate.y, move.y, document.height);
        snappedTo = { strokeId: candidateStroke.id, pointIndex };
      }
    }
  }

  const previous = sourceMaster[move.pointIndex];
  const dx = x - previous.x;
  const dy = y - previous.y;
  if (Math.abs(dx) < 1e-9 && Math.abs(dy) < 1e-9 && !(closed && !sourceStroke.closed)) {
    return { document, moved: false };
  }

  const start = Math.max(0, Math.min(move.pointIndex, move.influenceStart ?? move.pointIndex));
  const end = Math.min(lastIndex, Math.max(move.pointIndex, move.influenceEnd ?? move.pointIndex));
  const masterPoints = sourceMaster.map((point, index) => {
    if (index === move.pointIndex) return { ...point, x, y };
    if (index < start || index > end) return { ...point };
    const weight = index < move.pointIndex
      ? (index - start) / Math.max(1, move.pointIndex - start)
      : (end - index) / Math.max(1, end - move.pointIndex);
    return { ...point, x: point.x + dx * weight, y: point.y + dy * weight };
  });
  const strokes = document.strokes.map(stroke => stroke.id === move.strokeId
    ? {
      ...stroke,
      points: masterPoints.map(point => ({ ...point })),
      masterPoints,
      ...(closed ? { closed: true } : {}),
    }
    : stroke);
  return {
    document: { ...document, strokes },
    moved: true,
    ...(snappedTo ? { snappedTo } : {}),
    ...(closed ? { closed } : {}),
  };
}
