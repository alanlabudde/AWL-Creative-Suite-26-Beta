export type SurfaceKind = 'dini' | 'pseudosphere' | 'klein';
export type Vec3Tuple = [number, number, number];

export interface SurfaceParameters {
  pitch: number;
  revolutions: number;
  vMin: number;
  vMax: number;
}

export interface SurfaceSample {
  position: Vec3Tuple;
  du: Vec3Tuple;
  dv: Vec3Tuple;
}

export interface BranchFrame {
  depth: number;
  parentIndex: number;
  scale: number;
  position: Vec3Tuple;
  tangent: Vec3Tuple;
  bitangent: Vec3Tuple;
  normal: Vec3Tuple;
}

const TAU = Math.PI * 2;
const DIFFERENCE_STEP = 0.0001;
const BRANCH_PATCH_LIMIT = 32;

function clamp(value: number, low: number, high: number): number {
  return Math.max(low, Math.min(high, value));
}

function finiteTuple(value: Vec3Tuple): Vec3Tuple {
  return value.map(component => Number.isFinite(component) ? component : 0) as Vec3Tuple;
}

/** Evaluate an independently implemented surface formula in its native parameter space. */
export function evaluateSurface(
  kind: SurfaceKind,
  u: number,
  v: number,
  pitch = 0.2,
): Vec3Tuple {
  if (kind === 'dini') {
    const safeV = clamp(v, 0.025, Math.PI - 0.025);
    const radial = Math.sin(safeV);
    return finiteTuple([
      Math.cos(u) * radial,
      Math.sin(u) * radial,
      Math.cos(safeV) + Math.log(Math.tan(safeV / 2)) + pitch * u,
    ]);
  }

  if (kind === 'pseudosphere') {
    const safeV = clamp(v, 0, 7);
    const radius = 1 / Math.cosh(safeV);
    return finiteTuple([
      radius * Math.cos(u),
      radius * Math.sin(u),
      safeV - Math.tanh(safeV),
    ]);
  }

  // Standard figure-eight immersion of the Klein bottle. Its self-intersection
  // is an expected property of this 3D representation.
  const radial = 2 + Math.cos(u / 2) * Math.sin(v) - Math.sin(u / 2) * Math.sin(2 * v);
  return finiteTuple([
    radial * Math.cos(u),
    radial * Math.sin(u),
    Math.sin(u / 2) * Math.sin(v) + Math.cos(u / 2) * Math.sin(2 * v),
  ]);
}

export function surfaceParameterBounds(
  kind: SurfaceKind,
  parameters: SurfaceParameters,
): { uMin: number; uMax: number; vMin: number; vMax: number } {
  const revolutions = clamp(parameters.revolutions, 0.25, 8);
  const uMax = TAU * revolutions;
  let vMin = parameters.vMin;
  let vMax = parameters.vMax;

  if (kind === 'dini') {
    vMin = clamp(vMin, 0.025, 1.5);
    vMax = clamp(vMax, vMin + 0.1, Math.PI - 0.025);
  } else if (kind === 'pseudosphere') {
    vMin = clamp(vMin, 0, 3.4);
    vMax = clamp(vMax, vMin + 0.1, 7);
  } else {
    vMin = clamp(vMin, 0, TAU - 0.1);
    vMax = clamp(vMax, vMin + 0.1, TAU);
  }

  return { uMin: 0, uMax, vMin, vMax };
}

function normalize(vector: Vec3Tuple, fallback: Vec3Tuple): Vec3Tuple {
  const magnitude = Math.hypot(...vector);
  if (!Number.isFinite(magnitude) || magnitude < 1e-9) return fallback;
  return vector.map(component => component / magnitude) as Vec3Tuple;
}

function cross(a: Vec3Tuple, b: Vec3Tuple): Vec3Tuple {
  return [
    a[1] * b[2] - a[2] * b[1],
    a[2] * b[0] - a[0] * b[2],
    a[0] * b[1] - a[1] * b[0],
  ];
}

export function sampleSurface(
  kind: SurfaceKind,
  u: number,
  v: number,
  pitch = 0.2,
): SurfaceSample {
  const position = evaluateSurface(kind, u, v, pitch);
  const beforeU = evaluateSurface(kind, u - DIFFERENCE_STEP, v, pitch);
  const afterU = evaluateSurface(kind, u + DIFFERENCE_STEP, v, pitch);
  const beforeV = evaluateSurface(kind, u, v - DIFFERENCE_STEP, pitch);
  const afterV = evaluateSurface(kind, u, v + DIFFERENCE_STEP, pitch);
  const inverseStep = 1 / (2 * DIFFERENCE_STEP);
  const du = finiteTuple(afterU.map((value, index) =>
    (value - beforeU[index]) * inverseStep,
  ) as Vec3Tuple);
  const dv = finiteTuple(afterV.map((value, index) =>
    (value - beforeV[index]) * inverseStep,
  ) as Vec3Tuple);
  return { position, du, dv };
}

function makeBranchFrame(
  kind: SurfaceKind,
  u: number,
  v: number,
  pitch: number,
  depth: number,
  parentIndex: number,
  parent: BranchFrame | null,
  center: Vec3Tuple,
): BranchFrame {
  const sample = sampleSurface(kind, u, v, pitch);
  const localTangent = normalize(sample.du, [1, 0, 0]);
  let localNormal = normalize(cross(sample.du, sample.dv), [0, 0, 1]);
  let localBitangent = normalize(cross(localNormal, localTangent), [0, 1, 0]);
  localNormal = normalize(cross(localTangent, localBitangent), localNormal);
  const axes = parent
    ? [parent.tangent, parent.bitangent, parent.normal] as const
    : [[1, 0, 0], [0, 1, 0], [0, 0, 1]] as const;
  const parentScale = parent?.scale ?? 1;
  const transform = (vector: Vec3Tuple): Vec3Tuple => [
    axes[0][0] * vector[0] + axes[1][0] * vector[1] + axes[2][0] * vector[2],
    axes[0][1] * vector[0] + axes[1][1] * vector[1] + axes[2][1] * vector[2],
    axes[0][2] * vector[0] + axes[1][2] * vector[1] + axes[2][2] * vector[2],
  ];
  const localPosition: Vec3Tuple = [
    sample.position[0] - center[0],
    sample.position[1] - center[1],
    sample.position[2] - center[2],
  ];
  const transformedPosition = transform(localPosition);
  const parentPosition = parent?.position ?? [0, 0, 0];
  const tangent = normalize(transform(localTangent), [1, 0, 0]);
  const bitangentCandidate = normalize(transform(localBitangent), [0, 1, 0]);
  const normal = normalize(cross(tangent, bitangentCandidate), [0, 0, 1]);
  const bitangent = normalize(cross(normal, tangent), bitangentCandidate);
  const scale = parentScale * 0.38;
  return {
    depth,
    parentIndex,
    scale,
    position: [
      parentPosition[0] + transformedPosition[0] * parentScale,
      parentPosition[1] + transformedPosition[1] * parentScale,
      parentPosition[2] + transformedPosition[2] * parentScale,
    ],
    tangent,
    bitangent,
    normal,
  };
}

/**
 * Create a deterministic, surface-agnostic branch layout. The patch cap is
 * enforced even if callers pass extreme depth/count values.
 */
export function buildBranchFrames(
  kind: SurfaceKind,
  parameters: SurfaceParameters,
  requestedDepth: number,
  requestedCount: number,
  maxPatches = BRANCH_PATCH_LIMIT,
  surfaceCenter?: Vec3Tuple,
): BranchFrame[] {
  const depthLimit = clamp(Math.floor(requestedDepth), 0, 3);
  const count = clamp(Math.floor(requestedCount), 0, 4);
  const patchLimit = clamp(Math.floor(maxPatches), 1, BRANCH_PATCH_LIMIT);
  const bounds = surfaceParameterBounds(kind, parameters);
  const frames: BranchFrame[] = [];
  let remaining = patchLimit - 1;
  const centerSample = surfaceCenter ?? evaluateSurface(
    kind,
    (bounds.uMin + bounds.uMax) / 2,
    (bounds.vMin + bounds.vMax) / 2,
    parameters.pitch,
  );

  const addChildren = (depth: number, parentIndex: number, parent: BranchFrame | null) => {
    if (depth >= depthLimit || count === 0 || remaining <= 0) return;
    for (let index = 0; index < count && remaining > 0; index++) {
      const fraction = (index + 1) / (count + 1);
      const u = bounds.uMin + (bounds.uMax - bounds.uMin) * fraction;
      const alternating = index % 2 === 0 ? 0.37 : 0.63;
      const v = bounds.vMin + (bounds.vMax - bounds.vMin) * alternating;
      const frame = makeBranchFrame(
        kind, u, v, parameters.pitch, depth + 1, parentIndex, parent, centerSample,
      );
      const frameIndex = frames.length;
      frames.push(frame);
      remaining -= 1;
      addChildren(depth + 1, frameIndex, frame);
    }
  };

  addChildren(0, -1, null);
  return frames;
}

export const SURFACE_MAX_BRANCH_PATCHES = BRANCH_PATCH_LIMIT;
