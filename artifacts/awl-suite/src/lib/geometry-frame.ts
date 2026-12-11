export type CenteredSquareFrame = {
  width: number;
  height: number;
  size: number;
  offsetX: number;
  offsetY: number;
};

export function getCenteredSquareFrame(width: number, height: number): CenteredSquareFrame {
  const size = Math.min(width, height);
  return {
    width,
    height,
    size,
    offsetX: (width - size) / 2,
    offsetY: (height - size) / 2,
  };
}

export function toCenteredSquarePoint(
  frame: CenteredSquareFrame,
  point: { x: number; y: number },
) {
  return {
    x: frame.offsetX + point.x / 100 * frame.size,
    y: frame.offsetY + point.y / 100 * frame.size,
  };
}

export function fromCenteredSquarePoint(
  frame: CenteredSquareFrame,
  point: { x: number; y: number },
) {
  return {
    x: (point.x - frame.offsetX) / Math.max(frame.size, 1) * 100,
    y: (point.y - frame.offsetY) / Math.max(frame.size, 1) * 100,
  };
}