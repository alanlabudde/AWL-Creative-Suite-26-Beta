export type CollatzFieldParams = {
  seedLimit: number;
  maxSteps: number;
  turnWobble: number;
  fieldInfluence: number;
};

export const DEFAULT_COLLATZ_FIELD_PARAMS: CollatzFieldParams = {
  seedLimit: 96,
  maxSteps: 192,
  turnWobble: 5,
  fieldInfluence: 0.24,
};

function clamp(value: number, minimum: number, maximum: number) {
  return Math.max(minimum, Math.min(maximum, value));
}

export function nextCollatzNumber(value: number) {
  if (!Number.isSafeInteger(value) || value < 1) {
    throw new RangeError("Collatz values must be positive safe integers.");
  }
  const next = value % 2 === 0 ? value / 2 : 3 * value + 1;
  if (!Number.isSafeInteger(next)) {
    throw new RangeError("The next Collatz value exceeds JavaScript's safe integer range.");
  }
  return next;
}

type Point = { x: number; y: number; step: number };
type OrbitPath = { points: Point[]; maxSteps: number };

export function buildCollatzField(
  width: number,
  height: number,
  params: CollatzFieldParams = DEFAULT_COLLATZ_FIELD_PARAMS,
) {
  const fieldWidth = Math.max(1, Math.floor(width));
  const fieldHeight = Math.max(1, Math.floor(height));
  const field = new Float32Array(fieldWidth * fieldHeight);
  const seedLimit = Math.round(clamp(params.seedLimit, 2, 512));
  const maxSteps = Math.round(clamp(params.maxSteps, 16, 512));
  const turnWobble = clamp(params.turnWobble, 0, 24) * Math.PI / 180;
  const paths: OrbitPath[] = [];
  let minX = 0, maxX = 0, minY = 0, maxY = 0;

  for (let seed = 2; seed <= seedLimit; seed += 1) {
    let value = seed;
    let angle = -Math.PI / 2;
    let x = 0, y = 0, step = 0;
    const points: Point[] = [{ x, y, step }];
    while (value !== 1 && step < maxSteps) {
      const isEven = value % 2 === 0;
      const modulation = turnWobble * Math.sin(Math.log2(value + 1) * 1.7);
      angle += ((isEven ? 8.65 : -16) * Math.PI / 180) + modulation;
      x += Math.cos(angle);
      y += Math.sin(angle);
      step += 1;
      value = nextCollatzNumber(value);
      points.push({ x, y, step });
      minX = Math.min(minX, x);
      maxX = Math.max(maxX, x);
      minY = Math.min(minY, y);
      maxY = Math.max(maxY, y);
    }
    paths.push({ points, maxSteps: step });
  }

  const margin = Math.max(1, Math.min(fieldWidth, fieldHeight) * 0.06);
  const spanX = Math.max(1, maxX - minX);
  const spanY = Math.max(1, maxY - minY);
  const scale = Math.max(0.001, Math.min(
    (fieldWidth - 2 * margin) / spanX,
    (fieldHeight - 2 * margin) / spanY,
  ));
  const centerX = (minX + maxX) / 2;
  const centerY = (minY + maxY) / 2;

  const stamp = (x: number, y: number, strength: number) => {
    const centerCellX = Math.round(x);
    const centerCellY = Math.round(y);
    const neighbors = [
      [0, 0, 1],
      [-1, 0, 0.34],
      [1, 0, 0.34],
      [0, -1, 0.34],
      [0, 1, 0.34],
    ] as const;
    for (const [dx, dy, falloff] of neighbors) {
      const cellX = centerCellX + dx, cellY = centerCellY + dy;
      if (cellX < 0 || cellX >= fieldWidth || cellY < 0 || cellY >= fieldHeight) continue;
      const index = cellY * fieldWidth + cellX;
      field[index] = Math.max(field[index], strength * falloff);
    }
  };

  for (const path of paths) {
    for (let index = 1; index < path.points.length; index += 1) {
      const previous = path.points[index - 1];
      const current = path.points[index];
      const x1 = (previous.x - centerX) * scale + fieldWidth / 2;
      const y1 = (previous.y - centerY) * scale + fieldHeight / 2;
      const x2 = (current.x - centerX) * scale + fieldWidth / 2;
      const y2 = (current.y - centerY) * scale + fieldHeight / 2;
      const samples = Math.max(1, Math.ceil(Math.max(Math.abs(x2 - x1), Math.abs(y2 - y1)) * 1.5));
      const progress = path.maxSteps > 0 ? current.step / path.maxSteps : 1;
      const strength = 0.34 + 0.66 * progress;
      for (let sample = 0; sample <= samples; sample += 1) {
        const t = sample / samples;
        stamp(x1 + (x2 - x1) * t, y1 + (y2 - y1) * t, strength);
      }
    }
  }

  return field;
}
