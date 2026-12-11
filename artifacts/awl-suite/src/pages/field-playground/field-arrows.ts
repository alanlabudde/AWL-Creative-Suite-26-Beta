type Point = { x: number; y: number };
type Bounds = { minX: number; minY: number; maxX: number; maxY: number };

/** Include every periodic image intersecting the tile, even for marks larger than it. */
export function periodicOffsets(bounds: Bounds, width: number, height: number, toroidal: boolean): Point[] {
  if (!toroidal) return [{ x: 0, y: 0 }];
  const offsets: Point[] = [];
  for (let y = Math.ceil(-bounds.maxY / height); y <= Math.floor((height - bounds.minY) / height); y++) {
    for (let x = Math.ceil(-bounds.maxX / width); x <= Math.floor((width - bounds.minX) / width); x++) {
      offsets.push({ x: x * width, y: y * height });
    }
  }
  return offsets;
}

export function arrowGeometry(
  center: Point, direction: Point, length: number, lineWidth: number, headSize: number,
) {
  const tip = { x: center.x + direction.x * length / 2, y: center.y + direction.y * length / 2 };
  const tail = { x: center.x - direction.x * length / 2, y: center.y - direction.y * length / 2 };
  // Head dimensions are independent of shaft length AND width.
  const base = { x: tip.x - direction.x * headSize, y: tip.y - direction.y * headSize };
  const left = { x: base.x - direction.y * headSize * 0.42, y: base.y + direction.x * headSize * 0.42 };
  const right = { x: base.x + direction.y * headSize * 0.42, y: base.y - direction.x * headSize * 0.42 };
  const vertices = headSize > 0 ? [tail, tip, left, right] : [tail, tip];
  const margin = lineWidth / 2 + 1;
  return {
    tip, tail, left, right,
    bounds: {
      minX: Math.min(...vertices.map(point => point.x)) - margin,
      minY: Math.min(...vertices.map(point => point.y)) - margin,
      maxX: Math.max(...vertices.map(point => point.x)) + margin,
      maxY: Math.max(...vertices.map(point => point.y)) + margin,
    },
  };
}

export function drawFieldArrow(
  ctx: CanvasRenderingContext2D, width: number, height: number, toroidal: boolean,
  center: Point, direction: Point, length: number, lineWidth: number, headSize: number, color: string,
) {
  const { tip, tail, left, right, bounds } = arrowGeometry(center, direction, length, lineWidth, headSize);
  ctx.strokeStyle = color;
  ctx.fillStyle = color;
  ctx.lineWidth = lineWidth;
  for (const offset of periodicOffsets(bounds, width, height, toroidal)) {
    ctx.beginPath();
    ctx.moveTo(tail.x + offset.x, tail.y + offset.y);
    ctx.lineTo(tip.x + offset.x, tip.y + offset.y);
    ctx.stroke();
    if (headSize > 0) {
      ctx.beginPath();
      ctx.moveTo(tip.x + offset.x, tip.y + offset.y);
      ctx.lineTo(left.x + offset.x, left.y + offset.y);
      ctx.lineTo(right.x + offset.x, right.y + offset.y);
      ctx.closePath();
      ctx.fill();
    }
  }
}
