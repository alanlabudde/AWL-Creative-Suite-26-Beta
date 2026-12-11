export type PureLeniaParams = {
  kernelRadius: number;
  kernelRing: number;
  kernelWidth: number;
  growthCenter: number;
  growthWidth: number;
  timeStep: number;
};

export type PureLeniaSeedProfile = "random" | "nursery";

export type PureLeniaPreset = {
  name: string;
  description: string;
  params: PureLeniaParams;
  seedProfile?: PureLeniaSeedProfile;
};

export const DEFAULT_PURE_LENIA_PARAMS: PureLeniaParams = {
  kernelRadius: 6,
  kernelRing: 0.5,
  kernelWidth: 0.2,
  growthCenter: 0.42,
  growthWidth: 0.2,
  timeStep: 0.12,
};

export const PURE_LENIA_PRESETS: PureLeniaPreset[] = [
  {
    name: "Balanced rings",
    description: "A stable starting point with visible annular activity and room for orbiting forms.",
    params: { ...DEFAULT_PURE_LENIA_PARAMS },
  },
  {
    name: "Halo garden",
    description: "Broad rings and a slower step favor larger, softer structures.",
    params: {
      kernelRadius: 9,
      kernelRing: 0.62,
      kernelWidth: 0.2,
      growthCenter: 0.48,
      growthWidth: 0.25,
      timeStep: 0.07,
    },
  },
  {
    name: "Turbulent bloom",
    description: "A tighter kernel and faster step create more active turnover.",
    params: {
      kernelRadius: 5,
      kernelRing: 0.36,
      kernelWidth: 0.24,
      growthCenter: 0.56,
      growthWidth: 0.34,
      timeStep: 0.16,
    },
  },
  {
    name: "Quiet orbit",
    description: "A narrow preferred band favors slower, persistent travelling structures.",
    params: {
      kernelRadius: 11,
      kernelRing: 0.56,
      kernelWidth: 0.12,
      growthCenter: 0.46,
      growthWidth: 0.18,
      timeStep: 0.07,
    },
  },
  {
    name: "Creature nursery",
    description: "A slower, narrower growth band with an asymmetric starter body for testing persistent moving organisms.",
    seedProfile: "nursery",
    params: {
      kernelRadius: 10,
      kernelRing: 0.58,
      kernelWidth: 0.14,
      growthCenter: 0.44,
      growthWidth: 0.14,
      timeStep: 0.055,
    },
  },
];

type KernelOffset = {
  dx: number;
  dy: number;
  weight: number;
};

export type PureLeniaWorkspace = {
  nextField: Float32Array;
  potentialField: Float32Array;
  growthField: Float32Array;
};

const KERNEL_CACHE = new Map<string, KernelOffset[]>();

function clamp(value: number, min: number, max: number) {
  return Math.max(min, Math.min(max, value));
}

function wrap(value: number, size: number) {
  return (value + size) % size;
}

function kernelFor(params: PureLeniaParams) {
  const radius = clamp(Math.round(params.kernelRadius), 1, 16);
  const ring = clamp(params.kernelRing, 0, 1);
  const width = Math.max(0.02, params.kernelWidth);
  const key = `${radius}:${ring.toFixed(4)}:${width.toFixed(4)}`;
  const cached = KERNEL_CACHE.get(key);
  if (cached) return cached;

  const offsets: KernelOffset[] = [];
  let totalWeight = 0;
  for (let dy = -radius; dy <= radius; dy += 1) {
    for (let dx = -radius; dx <= radius; dx += 1) {
      const distance = Math.hypot(dx, dy) / radius;
      if (distance > 1) continue;
      const ringDistance = (distance - ring) / width;
      const weight = Math.exp(-0.5 * ringDistance * ringDistance);
      if (weight < 0.002) continue;
      offsets.push({ dx, dy, weight });
      totalWeight += weight;
    }
  }

  const normalized = offsets.map(offset => ({
    ...offset,
    weight: offset.weight / Math.max(0.0001, totalWeight),
  }));
  if (KERNEL_CACHE.size >= 48) {
    const oldestKey = KERNEL_CACHE.keys().next().value;
    if (oldestKey) KERNEL_CACHE.delete(oldestKey);
  }
  KERNEL_CACHE.set(key, normalized);
  return normalized;
}

export function makePureLeniaRandom(seed: number) {
  let value = (seed >>> 0) || 1;
  return () => {
    value += 0x6d2b79f5;
    let t = value;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

export function seedPureLeniaField(
  width: number,
  height: number,
  seed: number,
  profile: PureLeniaSeedProfile = "random",
) {
  const field = new Float32Array(Math.max(0, width * height));
  if (field.length === 0) return field;
  const random = makePureLeniaRandom(seed);
  if (profile === "nursery") {
    const centerX = width * (0.46 + random() * 0.08);
    const centerY = height * (0.46 + random() * 0.08);
    const angle = random() * Math.PI * 2;
    const cosAngle = Math.cos(angle);
    const sinAngle = Math.sin(angle);
    const scale = Math.max(2, Math.min(width, height));
    const bodyLength = scale * 0.24;
    const bodyWidth = scale * 0.095;
    const lobeOffset = bodyLength * 0.58;

    for (let y = 0; y < height; y += 1) {
      for (let x = 0; x < width; x += 1) {
        const rawDx = x + 0.5 - centerX;
        const rawDy = y + 0.5 - centerY;
        const dx = Math.sin(angle) * rawDy + Math.cos(angle) * rawDx;
        const dy = Math.cos(angle) * rawDy - Math.sin(angle) * rawDx;
        const body = Math.exp(-0.5 * ((dx / bodyLength) ** 2 + (dy / bodyWidth) ** 2));
        const front = Math.exp(-0.5 * (((dx - lobeOffset) / (bodyWidth * 1.35)) ** 2 + (dy / (bodyWidth * 1.25)) ** 2));
        const rear = Math.exp(-0.5 * (((dx + lobeOffset * 0.8) / (bodyWidth * 1.7)) ** 2 + (dy / (bodyWidth * 1.55)) ** 2));
        const asymmetry = 0.08 * Math.sin(dx / Math.max(1, bodyWidth * 0.8)) * Math.exp(-0.5 * (dy / bodyWidth) ** 2);
        field[y * width + x] = clamp(0.01 + body * 0.58 + front * 0.34 + rear * 0.2 + asymmetry, 0, 1);
      }
    }
    return field;
  }
  const blobCount = clamp(Math.round((width * height) / 900), 3, 12);
  const blobs = Array.from({ length: blobCount }, () => ({
    x: random() * width,
    y: random() * height,
    radius: Math.max(1.5, Math.min(width, height) * (0.035 + random() * 0.055)),
    amplitude: 0.45 + random() * 0.45,
  }));

  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      let value = 0.015 + random() * 0.025;
      for (const blob of blobs) {
        const dx = Math.abs(x + 0.5 - blob.x);
        const dy = Math.abs(y + 0.5 - blob.y);
        const toroidalDx = Math.min(dx, width - dx);
        const toroidalDy = Math.min(dy, height - dy);
        const distance = Math.hypot(toroidalDx, toroidalDy);
        const influence = Math.exp(-0.5 * (distance / blob.radius) ** 2);
        value += blob.amplitude * influence;
      }
      field[y * width + x] = clamp(value, 0, 1);
    }
  }
  return field;
}

export function createPureLeniaWorkspace(length: number): PureLeniaWorkspace {
  return {
    nextField: new Float32Array(length),
    potentialField: new Float32Array(length),
    growthField: new Float32Array(length),
  };
}

function ensureWorkspace(workspace: PureLeniaWorkspace, length: number) {
  if (workspace.nextField.length !== length) workspace.nextField = new Float32Array(length);
  if (workspace.potentialField.length !== length) workspace.potentialField = new Float32Array(length);
  if (workspace.growthField.length !== length) workspace.growthField = new Float32Array(length);
}

export function analyzePureLeniaField(
  field: Float32Array,
  width: number,
  height: number,
  params: PureLeniaParams,
  workspace?: PureLeniaWorkspace,
) {
  if (field.length === 0 || width <= 0 || height <= 0) return field;
  const scratch = workspace ?? createPureLeniaWorkspace(field.length);
  ensureWorkspace(scratch, field.length);
  const kernel = kernelFor(params);
  const growthWidth = Math.max(0.02, params.growthWidth);

  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      let potential = 0;
      for (const offset of kernel) {
        potential += field[
          wrap(y + offset.dy, height) * width + wrap(x + offset.dx, width)
        ] * offset.weight;
      }
      const bandDistance = (potential - params.growthCenter) / growthWidth;
      const growth = 2 * Math.exp(-0.5 * bandDistance * bandDistance) - 1;
      const index = y * width + x;
      scratch.potentialField[index] = potential;
      scratch.growthField[index] = growth;
    }
  }
  return scratch;
}

export function stepPureLenia(
  field: Float32Array,
  width: number,
  height: number,
  params: PureLeniaParams,
  workspace?: PureLeniaWorkspace,
) {
  if (field.length === 0 || width <= 0 || height <= 0) return field;
  const scratch = workspace ?? createPureLeniaWorkspace(field.length);
  const analysis = analyzePureLeniaField(field, width, height, params, scratch);
  if (analysis === field) return field;
  const timestep = clamp(params.timeStep, 0.001, 0.5);

  for (let index = 0; index < field.length; index += 1) {
    scratch.nextField[index] = clamp(
      field[index] + timestep * scratch.growthField[index],
      0,
      1,
    );
  }
  field.set(scratch.nextField);
  return field;
}

export function fieldMean(field: Float32Array) {
  if (field.length === 0) return 0;
  let total = 0;
  for (let index = 0; index < field.length; index += 1) total += field[index];
  return total / field.length;
}

export function fieldPeak(field: Float32Array) {
  let peak = 0;
  for (let index = 0; index < field.length; index += 1) {
    peak = Math.max(peak, field[index]);
  }
  return peak;
}