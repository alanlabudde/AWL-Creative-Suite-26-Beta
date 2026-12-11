/**
 * Standalone toroidal Physarum simulation.
 *
 * The engine knows nothing about App 37's harmonograph or attractor. Inputs,
 * simulation state, velocity metrics, and rendering are kept separate so
 * future photo/tile/field providers can plug in without changing the engine.
 */

export type PhysarumSeedMode = 'sparse-uniform' | 'uniform' | 'center' | 'clusters' | 'ring' | 'drawing' | 'image';
export type PhysarumLook = 'field' | 'ink' | 'glow' | 'velocity';
export type PhysarumMetric = 'speed' | 'accel' | 'angular' | 'sensitivity';
export type PhysarumQuality = 'draft' | 'standard' | 'high';
export type PhysarumAngleMode =
  | 'free'
  | 'orthogonal'
  | 'hexagonal'
  | 'fivefold'
  | 'eightfold'
  | 'custom';

/** Global line orientations are expressed in degrees by the UI, but stored as radians. */
export const PHYSARUM_ANGLE_PRESETS: Record<
  Exclude<PhysarumAngleMode, 'custom'>,
  readonly number[]
> = {
  free: [],
  orthogonal: [0, Math.PI / 2],
  hexagonal: [0, Math.PI / 3, (2 * Math.PI) / 3],
  fivefold: [0, Math.PI / 5, (2 * Math.PI) / 5, (3 * Math.PI) / 5, (4 * Math.PI) / 5],
  eightfold: Array.from({ length: 8 }, (_, index) => (index * Math.PI) / 8),
};

export const PHYSARUM_SPARSE_AGENT_RATIO = 0.25;

export function physarumAgentCountForSeedMode(
  agentCount: number,
  seedMode: PhysarumSeedMode,
): number {
  const count = Math.max(1, Math.floor(agentCount));
  return seedMode === 'sparse-uniform'
    ? Math.max(1, Math.round(count * PHYSARUM_SPARSE_AGENT_RATIO))
    : count;
}

export interface PhysarumConfig {
  width: number;
  height: number;
  agentCount: number;
  seedMode: PhysarumSeedMode;
  randomSeed: number;
  quality: PhysarumQuality;
  stepsPerFrame: number;
  speed: number;
  sensorDistance: number;
  sensorAngle: number;
  angleMode: PhysarumAngleMode;
  angleSet: readonly number[];
  turnStrength: number;
  deposit: number;
  trailWidth: number;
  diffusion: number;
  diffusionEnabled: boolean;
  collisionEnabled: boolean;
  bounceSensitivity: number;
  decay: number;
  maxTrail: number;
  initialDeposit: number;
  sourceInfluence: number;
  imageInfluence: number;
  imageContrast: number;
  imageInvert: boolean;
  imageEdgeEnabled: boolean;
  imageEdgeInfluence: number;
  look: PhysarumLook;
  metric: PhysarumMetric;
  baseColor: string;
  backgroundColor: string;
  opacity: number;
  contrast: number;
  inkThreshold: number;
  velocityMix: number;
  velocityStops: readonly string[];
  velocityPaletteId?: PhysarumVelocityPaletteId;
  accumulate: boolean;
}

export type PhysarumVelocityPaletteKind = 'smooth' | 'bands' | 'zebra';

export interface PhysarumVelocityPalette {
  id: PhysarumVelocityPaletteId;
  label: string;
  kind: PhysarumVelocityPaletteKind;
  stops: readonly string[];
  bands?: number;
}

export type PhysarumVelocityPaletteId =
  | 'mono-smooth'
  | 'mono-inverted'
  | 'zebra'
  | 'slate-bands'
  | 'ice-blue'
  | 'teal-current'
  | 'violet-magenta'
  | 'rose-ink'
  | 'forest-emerald'
  | 'ember-coral'
  | 'original-spectrum'
  | 'tibetan-saffron'
  | 'subdued-earth'
  | 'lichen-stone';

export const PHYSARUM_VELOCITY_PALETTES: readonly PhysarumVelocityPalette[] = [
  { id: 'mono-smooth', label: 'Mono Smooth', kind: 'smooth', stops: ['#050505', '#606060', '#d0d0d0', '#ffffff'] },
  { id: 'mono-inverted', label: 'Mono Inverted', kind: 'smooth', stops: ['#ffffff', '#d0d0d0', '#606060', '#050505'] },
  { id: 'zebra', label: 'Zebra · hard bands', kind: 'zebra', bands: 10, stops: ['#050505', '#f5f5f5'] },
  { id: 'slate-bands', label: 'Slate · stepped', kind: 'bands', stops: ['#081018', '#233746', '#486273', '#8aa6b5', '#e3edf0'] },
  { id: 'ice-blue', label: 'Ice Blue', kind: 'smooth', stops: ['#071426', '#164e8a', '#29b6d1', '#c9f3f5'] },
  { id: 'teal-current', label: 'Teal Current', kind: 'smooth', stops: ['#061b1d', '#0f625d', '#35c9af', '#c5f6d7'] },
  { id: 'violet-magenta', label: 'Violet Magenta', kind: 'smooth', stops: ['#12091f', '#4c1d95', '#c026d3', '#f0abfc'] },
  { id: 'rose-ink', label: 'Rose Ink', kind: 'smooth', stops: ['#1b080e', '#7f1d35', '#e54867', '#ffc1cb'] },
  { id: 'forest-emerald', label: 'Forest Emerald', kind: 'smooth', stops: ['#06130d', '#14532d', '#10a66a', '#b8f2c8'] },
  { id: 'ember-coral', label: 'Ember Coral', kind: 'smooth', stops: ['#140707', '#7f1d1d', '#e04444', '#ff9a7a'] },
  { id: 'original-spectrum', label: 'Original · Spectrum', kind: 'smooth', stops: ['#16324f', '#00aaff', '#ff6600', '#fff08a'] },
  { id: 'tibetan-saffron', label: 'Tibetan · Saffron', kind: 'smooth', stops: ['#171533', '#285d79', '#8f2f35', '#e58b2c'] },
  { id: 'subdued-earth', label: 'Subdued · Earth', kind: 'smooth', stops: ['#171719', '#4f5146', '#8b7660', '#c8b59c'] },
  { id: 'lichen-stone', label: 'Lichen · Stone', kind: 'smooth', stops: ['#101a18', '#3d5b4d', '#819477', '#d4d0b8'] },
];

export function getPhysarumVelocityPalette(
  id: string | undefined,
): PhysarumVelocityPalette | undefined {
  return PHYSARUM_VELOCITY_PALETTES.find(palette => palette.id === id);
}

export interface PhysarumAgent {
  x: number;
  y: number;
  angle: number;
  previousSpeed: number;
  previousTurn: number;
  directionRun: number;
  lineCarry: number;
  recentPathX: Float32Array;
  recentPathY: Float32Array;
  recentPathCursor: number;
  recentPathCount: number;
}

export interface PhysarumState {
  width: number;
  height: number;
  agents: PhysarumAgent[];
  trail: Float32Array;
  nextTrail: Float32Array;
  sourceField: Float32Array;
  imageField: Float32Array;
  lineMemory: Float32Array;
  speedMetric: Float32Array;
  accelMetric: Float32Array;
  angularMetric: Float32Array;
  sensitivityMetric: Float32Array;
  accumTrail: Float32Array;
  accumSpeedMetric: Float32Array;
  accumAccelMetric: Float32Array;
  accumAngularMetric: Float32Array;
  accumSensitivityMetric: Float32Array;
  randomState: number;
  frame: number;
}

const TWO_PI = Math.PI * 2;
const ANGLE_EPSILON = 1e-6;
const LINE_MEMORY_RETENTION = 0.99996;
const LINE_MEMORY_VISUAL_SCALE = 0.84;
const CONSTRAINED_LIVE_VISUAL_SCALE = 0.72;
const SELF_PATH_HISTORY_LENGTH = 18;
const COLLISION_PROBE_RADIUS = 1.5;
const SELF_PATH_EXCLUSION_RADIUS = COLLISION_PROBE_RADIUS;
const physarumImageCache = new WeakMap<HTMLCanvasElement, ImageData>();

function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}

function wrap(value: number, size: number): number {
  return ((value % size) + size) % size;
}

function createRecentPath(): { x: Float32Array; y: Float32Array } {
  return {
    x: new Float32Array(SELF_PATH_HISTORY_LENGTH),
    y: new Float32Array(SELF_PATH_HISTORY_LENGTH),
  };
}

function rememberAgentPath(agent: PhysarumAgent, x: number, y: number): void {
  const index = agent.recentPathCursor;
  agent.recentPathX[index] = x;
  agent.recentPathY[index] = y;
  agent.recentPathCursor = (index + 1) % agent.recentPathX.length;
  agent.recentPathCount = Math.min(agent.recentPathCount + 1, agent.recentPathX.length);
}

function isNearRecentAgentPath(
  state: PhysarumState,
  agent: PhysarumAgent | undefined,
  x: number,
  y: number,
): boolean {
  if (!agent || agent.recentPathCount === 0) return false;
  const wrappedX = wrap(x, state.width);
  const wrappedY = wrap(y, state.height);
  const radiusSquared = SELF_PATH_EXCLUSION_RADIUS * SELF_PATH_EXCLUSION_RADIUS;
  for (let offset = 0; offset < agent.recentPathCount; offset++) {
    const pathIndex = (
      agent.recentPathCursor - 1 - offset + agent.recentPathX.length
    ) % agent.recentPathX.length;
    const rawDx = Math.abs(wrappedX - agent.recentPathX[pathIndex]);
    const rawDy = Math.abs(wrappedY - agent.recentPathY[pathIndex]);
    const dx = Math.min(rawDx, state.width - rawDx);
    const dy = Math.min(rawDy, state.height - rawDy);
    if (dx * dx + dy * dy <= radiusSquared) return true;
  }
  return false;
}

function normaliseLineAngle(angle: number): number {
  return ((angle % Math.PI) + Math.PI) % Math.PI;
}

function angularDistance(a: number, b: number): number {
  const delta = ((a - b + Math.PI) % TWO_PI + TWO_PI) % TWO_PI - Math.PI;
  return Math.abs(delta);
}

function signedAngularDistance(a: number, b: number): number {
  return ((a - b + Math.PI) % TWO_PI + TWO_PI) % TWO_PI - Math.PI;
}

export function normalisePhysarumAngles(angles: readonly number[]): number[] {
  const unique: number[] = [];
  for (const angle of angles) {
    if (!Number.isFinite(angle)) continue;
    const normalised = normaliseLineAngle(angle);
    if (!unique.some(existing => Math.abs(existing - normalised) < ANGLE_EPSILON)) {
      unique.push(normalised);
    }
  }
  return unique.slice(0, 24);
}

export function parsePhysarumAngles(text: string): number[] {
  const degrees = text
    .split(/[,;\s]+/)
    .map(value => Number(value.trim()))
    .filter(Number.isFinite);
  return normalisePhysarumAngles(degrees.map(value => (value * Math.PI) / 180));
}

export function formatPhysarumAngles(angles: readonly number[]): string {
  return normalisePhysarumAngles(angles)
    .map(angle => {
      const degrees = (angle * 180) / Math.PI;
      const rounded = Math.round(degrees * 10) / 10;
      return Number.isInteger(rounded) ? String(rounded) : rounded.toFixed(1);
    })
    .join(', ');
}

function travelAngles(config: PhysarumConfig): number[] {
  if (config.angleMode === 'free') return [];
  const lineAngles = normalisePhysarumAngles(config.angleSet);
  return lineAngles.flatMap(angle => [angle, angle + Math.PI]);
}

function nearestTravelAngle(angle: number, angles: readonly number[]): number {
  let nearest = angles[0] ?? angle;
  let nearestDistance = angularDistance(angle, nearest);
  for (let index = 1; index < angles.length; index++) {
    const distance = angularDistance(angle, angles[index]);
    if (distance < nearestDistance) {
      nearest = angles[index];
      nearestDistance = distance;
    }
  }
  return nearest;
}

function nearestTravelAngleOnSide(
  angle: number,
  angles: readonly number[],
  side: -1 | 1,
): number | null {
  let nearest: number | null = null;
  let nearestDistance = Infinity;
  for (const candidate of angles) {
    const delta = signedAngularDistance(candidate, angle);
    if ((side < 0 && delta >= -ANGLE_EPSILON) || (side > 0 && delta <= ANGLE_EPSILON)) continue;
    const distance = Math.abs(delta);
    if (distance < nearestDistance) {
      nearest = candidate;
      nearestDistance = distance;
    }
  }
  return nearest;
}

function appendUniqueAngle(
  angles: Float64Array,
  count: number,
  candidate: number | null,
): number {
  if (candidate === null) return count;
  for (let index = 0; index < count; index++) {
    if (angularDistance(angles[index], candidate) < ANGLE_EPSILON) return count;
  }
  angles[count] = candidate;
  return count + 1;
}

/**
 * Read only generated Physarum material for collision purposes. Source
 * drawing and imported image fields deliberately stay out of this signal:
 * they are attractors, not walls.
 */
function collisionFieldAt(
  state: PhysarumState,
  x: number,
  y: number,
  maxTrail: number,
  includeAccumulated: boolean,
): number {
  const px = Math.floor(wrap(x, state.width));
  const py = Math.floor(wrap(y, state.height));
  const index = py * state.width + px;
  const liveTrail = includeAccumulated
    ? Math.max(state.trail[index], state.accumTrail[index])
    : state.trail[index];
  return clamp(
    Math.max(liveTrail / Math.max(0.01, maxTrail), state.lineMemory[index]),
    0,
    1,
  );
}

/**
 * Simple raster collision response for constrained angle modes. Every grid
 * cell touched by the proposed movement segment is inspected, so a line
 * cannot be skipped between floating-point samples.
 */
function findCollisionBounceAngle(
  state: PhysarumState,
  config: PhysarumConfig,
  agent: PhysarumAgent,
  allowedAngles: readonly number[],
): number | null {
  if (!config.collisionEnabled || allowedAngles.length === 0) {
    return null;
  }

  const sensitivity = clamp(config.bounceSensitivity, 0, 1);
  const threshold = 0.22 - sensitivity * 0.20;
  const currentAngle = nearestTravelAngle(agent.angle, allowedAngles);
  const movementDistance = Math.max(1, config.speed * 1.25);
  const collisionRadius = clamp(config.trailWidth * 0.5, 0.25, 6);
  const pathCost = (angle: number): { strongest: number; occupied: number } => {
    let strongest = 0;
    let occupied = 0;
    const x0 = agent.x;
    const y0 = agent.y;
    const x1 = x0 + Math.cos(angle) * movementDistance;
    const y1 = y0 + Math.sin(angle) * movementDistance;
    const deltaX = x1 - x0;
    const deltaY = y1 - y0;
    const stepX = deltaX > 0 ? 1 : deltaX < 0 ? -1 : 0;
    const stepY = deltaY > 0 ? 1 : deltaY < 0 ? -1 : 0;
    let cellX = Math.floor(x0);
    let cellY = Math.floor(y0);
    const endCellX = Math.floor(x1);
    const endCellY = Math.floor(y1);
    const absDeltaX = Math.abs(deltaX);
    const absDeltaY = Math.abs(deltaY);
    const deltaTMaxX = absDeltaX > 0 ? 1 / absDeltaX : Infinity;
    const deltaTMaxY = absDeltaY > 0 ? 1 / absDeltaY : Infinity;
    let tMaxX = absDeltaX > 0
      ? (stepX > 0 ? (cellX + 1 - x0) : (x0 - cellX)) / absDeltaX
      : Infinity;
    let tMaxY = absDeltaY > 0
      ? (stepY > 0 ? (cellY + 1 - y0) : (y0 - cellY)) / absDeltaY
      : Infinity;
    let isStartCell = true;
    const inspected = new Set<number>();
    const inspect = (candidateX: number, candidateY: number) => {
      // The agent is already standing in this cell, which contains its own
      // previous deposit. Only cells entered after the start can collide.
      if (isStartCell) {
        isStartCell = false;
        return;
      }
      const reach = Math.ceil(collisionRadius);
      for (let offsetY = -reach; offsetY <= reach; offsetY++) {
        for (let offsetX = -reach; offsetX <= reach; offsetX++) {
          if (Math.hypot(offsetX, offsetY) > collisionRadius) continue;
          const px = Math.floor(wrap(candidateX + offsetX, state.width));
          const py = Math.floor(wrap(candidateY + offsetY, state.height));
          const index = py * state.width + px;
          if (inspected.has(index)) continue;
          inspected.add(index);
          const value = collisionFieldAt(
            state,
            px,
            py,
            config.maxTrail,
            config.accumulate,
          );
          strongest = Math.max(strongest, value);
          if (value >= threshold) occupied++;
        }
      }
    };

    inspect(cellX, cellY);
    while (cellX !== endCellX || cellY !== endCellY) {
      if (Math.abs(tMaxX - tMaxY) < 1e-9) {
        // Supercover behavior: a corner touch enters both adjacent cells.
        inspect(cellX + stepX, cellY);
        inspect(cellX, cellY + stepY);
        cellX += stepX;
        cellY += stepY;
        tMaxX += deltaTMaxX;
        tMaxY += deltaTMaxY;
      } else if (tMaxX < tMaxY) {
        cellX += stepX;
        tMaxX += deltaTMaxX;
        inspect(cellX, cellY);
      } else {
        cellY += stepY;
        tMaxY += deltaTMaxY;
        inspect(cellX, cellY);
      }
    }
    return { strongest, occupied };
  };

  const currentPath = pathCost(currentAngle);
  if (currentPath.strongest < threshold) return null;

  const candidates: number[] = [];
  const addCandidate = (candidate: number | null): void => {
    if (candidate === null) return;
    if (angularDistance(candidate, currentAngle) < ANGLE_EPSILON) return;
    if (angularDistance(candidate, currentAngle) > (3 * Math.PI) / 4) return;
    if (candidates.some(existing => angularDistance(existing, candidate) < ANGLE_EPSILON)) return;
    candidates.push(candidate);
  };

  // Try the nearest legal side directions first, then any other non-reverse
  // heading in the active angle family.
  addCandidate(nearestTravelAngleOnSide(currentAngle, allowedAngles, -1));
  addCandidate(nearestTravelAngleOnSide(currentAngle, allowedAngles, 1));
  for (const candidate of allowedAngles) addCandidate(candidate);

  let bestAngle: number | null = null;
  let bestCost = Infinity;
  for (const candidate of candidates) {
    const cost = pathCost(candidate);
    if (cost.occupied === 0) return candidate;
    if (cost.occupied < bestCost) {
      bestCost = cost.occupied;
      bestAngle = candidate;
    }
  }
  return bestAngle;
}

/** Align an existing population immediately when the user switches angle modes. */
export function alignPhysarumAgents(state: PhysarumState, config: PhysarumConfig): void {
  const angles = travelAngles(config);
  if (angles.length === 0) return;
  for (const agent of state.agents) {
    agent.angle = nearestTravelAngle(agent.angle, angles);
    agent.previousTurn = 0;
    agent.directionRun = 0;
    agent.lineCarry = 0;
  }
}

/**
 * Stable, toroidally seamless microtexture for hand-painted source strokes.
 * The periodic components create small nutrient pockets without making the
 * source flicker or turning it into unstructured per-pixel static.
 */
function drawingTexture(x: number, y: number, width: number, height: number): number {
  const u = (x / width) * TWO_PI;
  const v = (y / height) * TWO_PI;
  return clamp(
    0.5
      + Math.sin(17 * u + 11 * v) * 0.24
      + Math.sin(29 * u - 23 * v) * 0.16
      + Math.sin(47 * u + 37 * v) * 0.1,
    0,
    1,
  );
}

/**
 * Sparse stable highlights layered into painted strokes. Integer spatial
 * frequencies keep the pattern continuous across both toroidal seams.
 */
function drawingSpeckle(x: number, y: number, width: number, height: number): number {
  const u = (x / width) * TWO_PI;
  const v = (y / height) * TWO_PI;
  const mixed = clamp(
    0.5
      + Math.sin(31 * u + 47 * v) * 0.28
      + Math.sin(59 * u - 37 * v) * 0.22,
    0,
    1,
  );
  return Math.pow(mixed, 5);
}

/**
 * Build an image source field from RGBA pixels that have already been
 * rasterized to the target simulation size.
 *
 * Keeping this calculation independent from Canvas makes the toroidal edge
 * contract testable and ensures preview and export use the same luminance and
 * Sobel behavior.
 */
export function buildPhysarumImageFieldFromPixels(
  pixels: ArrayLike<number>,
  width: number,
  height: number,
  invert: boolean,
  contrast: number,
  edgeEnabled: boolean,
  edgeInfluence: number,
): Float32Array {
  const rawField = new Float32Array(width * height);
  for (let i = 0; i < rawField.length; i++) {
    const offset = i * 4;
    rawField[i] = (
      0.299 * pixels[offset]
      + 0.587 * pixels[offset + 1]
      + 0.114 * pixels[offset + 2]
    ) / 255;
  }

  // Match a narrow border band to its opposite edge. This keeps a wrapped
  // source continuous without blurring the central image detail.
  const seamBand = Math.max(2, Math.floor(Math.min(width, height) * 0.06));
  const horizontal = rawField.slice();
  for (let y = 0; y < height; y++) {
    const row = y * width;
    const left = rawField[row];
    const right = rawField[row + width - 1];
    const edge = (left + right) * 0.5;
    for (let x = 0; x < Math.min(seamBand, width); x++) {
      const t = seamBand <= 1 ? 1 : x / (seamBand - 1);
      horizontal[row + x] = left + (rawField[row + x] - left) * t + (edge - left) * (1 - t);
      const rightX = width - 1 - x;
      horizontal[row + rightX] = right + (rawField[row + rightX] - right) * t + (edge - right) * (1 - t);
    }
  }
  const seamless = horizontal.slice();
  for (let x = 0; x < width; x++) {
    const top = horizontal[x];
    const bottom = horizontal[(height - 1) * width + x];
    const edge = (top + bottom) * 0.5;
    for (let y = 0; y < Math.min(seamBand, height); y++) {
      const t = seamBand <= 1 ? 1 : y / (seamBand - 1);
      seamless[y * width + x] = top + (horizontal[y * width + x] - top) * t + (edge - top) * (1 - t);
      const bottomY = height - 1 - y;
      seamless[bottomY * width + x] = bottom + (horizontal[bottomY * width + x] - bottom) * t + (edge - bottom) * (1 - t);
    }
  }

  const field = new Float32Array(width * height);
  const imageContrast = Math.max(0.01, contrast);
  const sobelInfluence = edgeEnabled ? Math.max(0, edgeInfluence) : 0;
  const sampleToroidal = (x: number, y: number): number => {
    const wrappedX = (x + width) % width;
    const wrappedY = (y + height) % height;
    return seamless[wrappedY * width + wrappedX];
  };
  for (let i = 0; i < field.length; i++) {
    const offset = i * 4;
    const alpha = pixels[offset + 3] / 255;
    const luma = seamless[i];
    const oriented = invert ? 1 - luma : luma;
    const luminanceLevel = clamp((oriented - 0.5) * imageContrast + 0.5, 0, 1);
    let edgeLevel = 0;
    if (sobelInfluence > 0) {
      const x = i % width;
      const y = Math.floor(i / width);
      const topLeft = sampleToroidal(x - 1, y - 1);
      const top = sampleToroidal(x, y - 1);
      const topRight = sampleToroidal(x + 1, y - 1);
      const left = sampleToroidal(x - 1, y);
      const right = sampleToroidal(x + 1, y);
      const bottomLeft = sampleToroidal(x - 1, y + 1);
      const bottom = sampleToroidal(x, y + 1);
      const bottomRight = sampleToroidal(x + 1, y + 1);
      const gradientX = -topLeft - 2 * left - bottomLeft + topRight + 2 * right + bottomRight;
      const gradientY = -topLeft - 2 * top - topRight + bottomLeft + 2 * bottom + bottomRight;
      // A unit luminance step produces a Sobel magnitude of 4 on an axis;
      // clamp it to keep the edge contribution a stable [0, 1] signal.
      edgeLevel = clamp(Math.hypot(gradientX, gradientY) / 4, 0, 1);
    }
    field[i] = clamp((luminanceLevel + edgeLevel * sobelInfluence) * alpha, 0, 1);
  }
  return field;
}

function random01(state: PhysarumState): number {
  // Small deterministic LCG: reproducible seeds without relying on Math.random.
  state.randomState = (1664525 * state.randomState + 1013904223) >>> 0;
  return state.randomState / 0x100000000;
}

function sampleChemical(
  state: PhysarumState,
  x: number,
  y: number,
  sourceInfluence: number,
  imageInfluence: number,
): number {
  const px = Math.floor(wrap(x, state.width));
  const py = Math.floor(wrap(y, state.height));
  const index = py * state.width + px;
  return state.trail[index]
    + state.sourceField[index] * sourceInfluence
    + state.imageField[index] * imageInfluence;
}

function sampleChemicalRay(
  state: PhysarumState,
  x: number,
  y: number,
  angle: number,
  distance: number,
  sourceInfluence: number,
  imageInfluence: number,
): number {
  const reach = Math.max(1, distance) * 0.45;
  const dx = Math.cos(angle) * reach;
  const dy = Math.sin(angle) * reach;
  return sampleChemicalRayWithDirection(
    state,
    x,
    y,
    dx,
    dy,
    sourceInfluence,
    imageInfluence,
  );
}

function sampleChemicalRayWithDirection(
  state: PhysarumState,
  x: number,
  y: number,
  dx: number,
  dy: number,
  sourceInfluence: number,
  imageInfluence: number,
): number {
  return (
    sampleChemical(state, x - dx, y - dy, sourceInfluence, imageInfluence)
    + sampleChemical(state, x, y, sourceInfluence, imageInfluence)
    + sampleChemical(state, x + dx, y + dy, sourceInfluence, imageInfluence)
  ) / 3;
}

function sampleTrailRay(
  state: PhysarumState,
  x: number,
  y: number,
  angle: number,
  distance: number,
): number {
  const reach = Math.max(1, distance) * 0.45;
  const dx = Math.cos(angle) * reach;
  const dy = Math.sin(angle) * reach;
  return sampleTrailRayWithDirection(state, x, y, dx, dy);
}

function sampleTrailRayWithDirection(
  state: PhysarumState,
  x: number,
  y: number,
  dx: number,
  dy: number,
): number {
  const x0 = Math.floor(wrap(x - dx, state.width));
  const y0 = Math.floor(wrap(y - dy, state.height));
  const x1 = Math.floor(wrap(x, state.width));
  const y1 = Math.floor(wrap(y, state.height));
  const x2 = Math.floor(wrap(x + dx, state.width));
  const y2 = Math.floor(wrap(y + dy, state.height));
  return (
    state.trail[y0 * state.width + x0]
    + state.trail[y1 * state.width + x1]
    + state.trail[y2 * state.width + x2]
  ) / 3;
}

function seedPosition(
  state: PhysarumState,
  mode: PhysarumSeedMode,
): { x: number; y: number } {
  const cx = state.width * 0.5;
  const cy = state.height * 0.5;

  if (mode === 'center') {
    return {
      x: wrap(cx + (random01(state) - 0.5) * state.width * 0.18, state.width),
      y: wrap(cy + (random01(state) - 0.5) * state.height * 0.18, state.height),
    };
  }

  if (mode === 'clusters') {
    const cluster = Math.floor(random01(state) * 4);
    const clusterX = cluster % 2 === 0 ? 0.28 : 0.72;
    const clusterY = cluster < 2 ? 0.28 : 0.72;
    return {
      x: wrap((clusterX + (random01(state) - 0.5) * 0.18) * state.width, state.width),
      y: wrap((clusterY + (random01(state) - 0.5) * 0.18) * state.height, state.height),
    };
  }

  if (mode === 'ring') {
    const a = random01(state) * TWO_PI;
    const radius = Math.min(state.width, state.height) * (0.25 + random01(state) * 0.08);
    return {
      x: wrap(cx + Math.cos(a) * radius, state.width),
      y: wrap(cy + Math.sin(a) * radius, state.height),
    };
  }

  return {
    x: random01(state) * state.width,
    y: random01(state) * state.height,
  };
}

export function createPhysarumState(config: PhysarumConfig): PhysarumState {
  const width = Math.max(8, Math.floor(config.width));
  const height = Math.max(8, Math.floor(config.height));
  const state: PhysarumState = {
    width,
    height,
    agents: [],
    trail: new Float32Array(width * height),
    nextTrail: new Float32Array(width * height),
    sourceField: new Float32Array(width * height),
    imageField: new Float32Array(width * height),
    lineMemory: new Float32Array(width * height),
    speedMetric: new Float32Array(width * height),
    accelMetric: new Float32Array(width * height),
    angularMetric: new Float32Array(width * height),
    sensitivityMetric: new Float32Array(width * height),
    accumTrail: new Float32Array(width * height),
    accumSpeedMetric: new Float32Array(width * height),
    accumAccelMetric: new Float32Array(width * height),
    accumAngularMetric: new Float32Array(width * height),
    accumSensitivityMetric: new Float32Array(width * height),
    randomState: (Math.floor(config.randomSeed) >>> 0) || 1,
    frame: 0,
  };

  const count = physarumAgentCountForSeedMode(config.agentCount, config.seedMode);
  const lockedAngles = travelAngles(config);
  for (let i = 0; i < count; i++) {
    const { x, y } = seedPosition(state, config.seedMode);
    const angle = lockedAngles.length
      ? lockedAngles[Math.floor(random01(state) * lockedAngles.length)]
      : random01(state) * TWO_PI;
    const recentPath = createRecentPath();
    state.agents.push({
      x,
      y,
      angle,
      previousSpeed: config.speed,
      previousTurn: 0,
      directionRun: 0,
      lineCarry: 0,
      recentPathX: recentPath.x,
      recentPathY: recentPath.y,
      recentPathCursor: 0,
      recentPathCount: 0,
    });
    const index = Math.floor(y) * width + Math.floor(x);
    state.trail[index] = Math.min(config.maxTrail, state.trail[index] + config.initialDeposit);
    if (lockedAngles.length > 0) {
      state.lineMemory[index] = Math.min(1, state.lineMemory[index] + config.initialDeposit * 0.08);
    }
  }

  return state;
}

function depositMetric(array: Float32Array, index: number, value: number): void {
  array[index] = Math.max(array[index] * 0.985, value);
}

/**
 * Deposit a trail along the movement segment, including a segment that wraps
 * over a toroidal edge. Sampling the short wrapped path avoids leaving gaps
 * when an agent moves diagonally or faster than one pixel per step.
 */
function depositTrailSegment(
  state: PhysarumState,
  startX: number,
  startY: number,
  endX: number,
  endY: number,
  amount: number,
  maxTrail: number,
  speedMetric: number,
  accelMetric: number,
  angularMetric: number,
  sensitivityMetric: number,
  trailWidth: number,
): void {
  const segmentLength = Math.hypot(endX - startX, endY - startY);
  const sampleCount = Math.max(1, Math.ceil(segmentLength * 1.5));
  const width = clamp(trailWidth, 0.5, 8);
  const brushRadius = width * 0.5;
  const coverageRadius = brushRadius + 0.45;
  const brushReach = Math.ceil(coverageRadius);
  const brushWeights = new Map<number, number>();

  for (let sample = 0; sample <= sampleCount; sample++) {
    const t = sample / sampleCount;
    const x = startX + (endX - startX) * t;
    const y = startY + (endY - startY) * t;
    const sampleWeights: { index: number; weight: number }[] = [];
    let sampleWeightTotal = 0;
    for (let offsetY = -brushReach; offsetY <= brushReach; offsetY++) {
      for (let offsetX = -brushReach; offsetX <= brushReach; offsetX++) {
        const distance = Math.hypot(offsetX, offsetY);
        if (distance > coverageRadius) continue;
        const weight = Math.max(0, 1 - distance / coverageRadius);
        if (weight <= 0) continue;
        const px = Math.floor(wrap(x + offsetX, state.width));
        const py = Math.floor(wrap(y + offsetY, state.height));
        const index = py * state.width + px;
        sampleWeights.push({ index, weight });
        sampleWeightTotal += weight;
      }
    }
    const targetBrushMass = Math.max(1, width * 0.85);
    for (const { index, weight } of sampleWeights) {
      const normalizedWeight = (weight / Math.max(0.01, sampleWeightTotal)) * targetBrushMass;
      brushWeights.set(index, (brushWeights.get(index) ?? 0) + normalizedWeight);
    }
  }

  const perSampleAmount = amount / Math.max(1, sampleCount + 1);
  for (const [index, brushWeight] of Array.from(brushWeights.entries())) {
    const row = Math.floor(index / state.width);
    const column = index - row * state.width;
    const left = row * state.width + (column - 1 + state.width) % state.width;
    const right = row * state.width + (column + 1) % state.width;
    const up = ((row - 1 + state.height) % state.height) * state.width + column;
    const down = ((row + 1) % state.height) * state.width + column;
    const neighbourhood = (
      state.trail[left]
      + state.trail[right]
      + state.trail[up]
      + state.trail[down]
    ) * 0.25;
    const occupancy = clamp(
      (state.trail[index] * 0.7 + neighbourhood * 0.3) / Math.max(0.01, maxTrail),
      0,
      1,
    );
    // Leave a small amount of reinforcement at a node, but give thin edges
    // most of the available deposit so they can catch up.
    const edgeRelief = 0.18 + Math.pow(1 - occupancy, 1.6) * 0.82;
    const effectiveDeposit = perSampleAmount * brushWeight * edgeRelief;
    state.trail[index] = Math.min(maxTrail, state.trail[index] + effectiveDeposit);

    // Slow memory is a visual scaffold for generated constrained lines. It
    // brightens through repeated use, with less reinforcement at hot nodes.
    const memoryGain = perSampleAmount * brushWeight * 0.025 * (0.35 + (1 - occupancy) * 0.65);
    state.lineMemory[index] = Math.min(
      1,
      state.lineMemory[index] + memoryGain * (1 - state.lineMemory[index]),
    );
    depositMetric(state.speedMetric, index, speedMetric);
    depositMetric(state.accelMetric, index, accelMetric);
    depositMetric(state.angularMetric, index, angularMetric);
    depositMetric(state.sensitivityMetric, index, sensitivityMetric);
  }
}

export function clearPhysarumState(state: PhysarumState): void {
  state.trail.fill(0);
  state.nextTrail.fill(0);
  state.lineMemory.fill(0);
  state.speedMetric.fill(0);
  state.accelMetric.fill(0);
  state.angularMetric.fill(0);
  state.sensitivityMetric.fill(0);
  state.accumTrail.fill(0);
  state.accumSpeedMetric.fill(0);
  state.accumAccelMetric.fill(0);
  state.accumAngularMetric.fill(0);
  state.accumSensitivityMetric.fill(0);
  state.frame = 0;
  for (const agent of state.agents) {
    agent.previousSpeed = 0;
    agent.previousTurn = 0;
    agent.directionRun = 0;
    agent.lineCarry = 0;
    agent.recentPathX.fill(0);
    agent.recentPathY.fill(0);
    agent.recentPathCursor = 0;
    agent.recentPathCount = 0;
  }
}

export function clearPhysarumSource(state: PhysarumState): void {
  state.sourceField.fill(0);
}

/**
 * Resize a state while retaining its agents and historical artwork. This is
 * used when switching draft/standard preview quality and for final export.
 * The live trail and accumulated field are nearest-neighbour resampled; the
 * simulation remains independent of the source state's buffers afterwards.
 */
export function resamplePhysarumState(
  source: PhysarumState,
  config: PhysarumConfig,
): PhysarumState {
  const target = createPhysarumState(config);
  const sx = source.width / target.width;
  const sy = source.height / target.height;
  const copyField = (from: Float32Array, to: Float32Array) => {
    for (let y = 0; y < target.height; y++) {
      const sourceY = Math.min(source.height - 1, Math.floor(y * sy));
      for (let x = 0; x < target.width; x++) {
        const sourceX = Math.min(source.width - 1, Math.floor(x * sx));
        to[y * target.width + x] = from[sourceY * source.width + sourceX];
      }
    }
  };

  copyField(source.trail, target.trail);
  copyField(source.sourceField, target.sourceField);
  copyField(source.imageField, target.imageField);
  copyField(source.lineMemory, target.lineMemory);
  copyField(source.speedMetric, target.speedMetric);
  copyField(source.accelMetric, target.accelMetric);
  copyField(source.angularMetric, target.angularMetric);
  copyField(source.sensitivityMetric, target.sensitivityMetric);
  copyField(source.accumTrail, target.accumTrail);
  copyField(source.accumSpeedMetric, target.accumSpeedMetric);
  copyField(source.accumAccelMetric, target.accumAccelMetric);
  copyField(source.accumAngularMetric, target.accumAngularMetric);
  copyField(source.accumSensitivityMetric, target.accumSensitivityMetric);
  target.agents = source.agents.map(agent => {
    const recentPath = createRecentPath();
    return {
      ...agent,
      x: wrap(agent.x * target.width / source.width, target.width),
      y: wrap(agent.y * target.height / source.height, target.height),
      recentPathX: recentPath.x,
      recentPathY: recentPath.y,
      recentPathCursor: 0,
      recentPathCount: 0,
    };
  });
  target.randomState = source.randomState;
  target.frame = source.frame;
  return target;
}

/** Copy only the historical visual layer when creating a fresh agent run. */
export function copyPhysarumAccumulation(
  source: PhysarumState,
  target: PhysarumState,
): void {
  const sx = source.width / target.width;
  const sy = source.height / target.height;
  const fields: [Float32Array, Float32Array][] = [
    [source.accumTrail, target.accumTrail],
    [source.accumSpeedMetric, target.accumSpeedMetric],
    [source.accumAccelMetric, target.accumAccelMetric],
    [source.accumAngularMetric, target.accumAngularMetric],
    [source.accumSensitivityMetric, target.accumSensitivityMetric],
  ];
  for (let y = 0; y < target.height; y++) {
    const sourceY = Math.min(source.height - 1, Math.floor(y * sy));
    for (let x = 0; x < target.width; x++) {
      const sourceX = Math.min(source.width - 1, Math.floor(x * sx));
      const targetIndex = y * target.width + x;
      const sourceIndex = sourceY * source.width + sourceX;
      for (const [from, to] of fields) to[targetIndex] = from[sourceIndex];
    }
  }
}

/** Preserve the user's hand-drawn source when reseeding the agents. */
export function copyPhysarumSource(
  source: PhysarumState,
  target: PhysarumState,
): void {
  const sx = source.width / target.width;
  const sy = source.height / target.height;
  for (let y = 0; y < target.height; y++) {
    const sourceY = Math.min(source.height - 1, Math.floor(y * sy));
    for (let x = 0; x < target.width; x++) {
      const sourceX = Math.min(source.width - 1, Math.floor(x * sx));
      target.sourceField[y * target.width + x] =
        source.sourceField[sourceY * source.width + sourceX];
    }
  }
}

/** Preserve the imported image field when creating a fresh agent run. */
export function copyPhysarumImage(
  source: PhysarumState,
  target: PhysarumState,
): void {
  const sx = source.width / target.width;
  const sy = source.height / target.height;
  for (let y = 0; y < target.height; y++) {
    const sourceY = Math.min(source.height - 1, Math.floor(y * sy));
    for (let x = 0; x < target.width; x++) {
      const sourceX = Math.min(source.width - 1, Math.floor(x * sx));
      target.imageField[y * target.width + x] =
        source.imageField[sourceY * source.width + sourceX];
    }
  }
}

export function clearPhysarumImage(state: PhysarumState): void {
  state.imageField.fill(0);
}

/**
 * Reposition agents over the user's source field. Weighted sampling keeps
 * dense brush strokes populated while still allowing faint source marks to
 * participate. Returns false when the field is empty.
 */
function seedPhysarumAgentsFromField(
  state: PhysarumState,
  config: PhysarumConfig,
  field: Float32Array,
): boolean {
  const cumulative = new Float64Array(field.length);
  let total = 0;
  for (let i = 0; i < field.length; i++) {
    total += Math.max(0, field[i]);
    cumulative[i] = total;
  }
  if (total <= 0) return false;

  const count = physarumAgentCountForSeedMode(config.agentCount, config.seedMode);
  state.agents = [];
  state.trail.fill(0);
  state.nextTrail.fill(0);
  state.lineMemory.fill(0);
  state.speedMetric.fill(0);
  state.accelMetric.fill(0);
  state.angularMetric.fill(0);
  state.sensitivityMetric.fill(0);
  state.randomState = (Math.floor(config.randomSeed) >>> 0) || 1;
  const lockedAngles = travelAngles(config);
  for (let i = 0; i < count; i++) {
    const target = random01(state) * total;
    let low = 0;
    let high = cumulative.length - 1;
    while (low < high) {
      const mid = Math.floor((low + high) / 2);
      if (cumulative[mid] >= target) high = mid;
      else low = mid + 1;
    }
    const x = low % state.width;
    const y = Math.floor(low / state.width);
    const recentPath = createRecentPath();
    state.agents.push({
      x: x + random01(state),
      y: y + random01(state),
      angle: lockedAngles.length
        ? lockedAngles[Math.floor(random01(state) * lockedAngles.length)]
        : random01(state) * TWO_PI,
      previousSpeed: config.speed,
      previousTurn: 0,
      directionRun: 0,
      lineCarry: 0,
      recentPathX: recentPath.x,
      recentPathY: recentPath.y,
      recentPathCursor: 0,
      recentPathCount: 0,
    });
    const index = Math.floor(y) * state.width + Math.floor(x);
    state.trail[index] = Math.min(config.maxTrail, state.trail[index] + config.initialDeposit);
    if (lockedAngles.length > 0) {
      state.lineMemory[index] = Math.min(1, state.lineMemory[index] + config.initialDeposit * 0.08);
    }
  }
  return true;
}

export function seedPhysarumAgentsFromSource(
  state: PhysarumState,
  config: PhysarumConfig,
): boolean {
  return seedPhysarumAgentsFromField(state, config, state.sourceField);
}

/** Reposition agents over the imported image's luminance field. */
export function seedPhysarumAgentsFromImage(
  state: PhysarumState,
  config: PhysarumConfig,
): boolean {
  return seedPhysarumAgentsFromField(state, config, state.imageField);
}

export type PhysarumBrushMode = 'paint' | 'erase';

/**
 * Deposit one toroidal brush stamp into the persistent source field.
 * The brush is wrapped in both axes, so edge pixels receive the same
 * continuous stroke as the opposite edge without drawing a screen-spanning
 * segment.
 */
export function stampPhysarumSource(
  state: PhysarumState,
  x: number,
  y: number,
  radius: number,
  strength: number,
  mode: PhysarumBrushMode = 'paint',
): void {
  const brushRadius = Math.max(0.5, radius);
  const amount = Math.max(0, Math.min(1, strength));
  // Keep the reaction just wider than the painted mark so nearby agents can
  // detect a small brush stroke, while the persistent source stays crisp.
  const reactionRadius = brushRadius + Math.max(2, brushRadius * 0.28);
  const reach = Math.ceil(reactionRadius);
  for (let dy = -reach; dy <= reach; dy++) {
    for (let dx = -reach; dx <= reach; dx++) {
      const distance = Math.hypot(dx, dy);
      if (distance > reactionRadius) continue;
      const px = Math.floor(wrap(x + dx, state.width));
      const py = Math.floor(wrap(y + dy, state.height));
      const index = py * state.width + px;
      const speckle = drawingSpeckle(px, py, state.width, state.height);
      const centerDistance = Math.min(distance / brushRadius, 1);
      const centerEnvelope = Math.pow(1 - centerDistance, 1.6);
      // Keep the noise concentrated near the center of each brush stamp.
      // Large brushes should read as textured ink, not as a field of white
      // static extending uniformly to their edge.
      const texture = 0.78
        + drawingTexture(px, py, state.width, state.height) * 0.28
        + speckle * centerEnvelope * 0.16;
      const reactionFalloff = Math.pow(1 - distance / reactionRadius, 1.35);
      if (distance <= brushRadius) {
        const sourceFalloff = Math.pow(1 - distance / brushRadius, 1.35);
        const delta = amount * sourceFalloff * 0.24 * texture;
        state.sourceField[index] = mode === 'erase'
          ? Math.max(0, state.sourceField[index] - delta * 2.5)
          : Math.min(1, state.sourceField[index] + delta);
      }
      if (mode === 'paint') {
        // Painting also drops a short-lived nutrient impulse into the live
        // trail. It creates an immediate reaction without moving or spawning
        // agents, while the normal trail decay makes it temporary.
        const impulse = amount * reactionFalloff * (0.12 + texture * 0.16);
        state.trail[index] = Math.min(1.5, state.trail[index] + impulse);
      }
    }
  }
}

export function stepPhysarum(
  state: PhysarumState,
  config: PhysarumConfig,
  stepCount = 1,
): void {
  const count = Math.max(1, Math.floor(stepCount));
  const sensorAngle = clamp(config.sensorAngle, 0.02, Math.PI);
  const turnAmount = clamp(config.turnStrength, 0, 1) * 0.45;
  const lockedAngles = travelAngles(config);
  const lockedCosines = lockedAngles.map(angle => Math.cos(angle));
  const lockedSines = lockedAngles.map(angle => Math.sin(angle));
  // Reuse these four slots for every constrained agent instead of allocating
  // angle/sample objects inside the hot loop.
  const localAngles = new Float64Array(4);
  const localValues = new Float64Array(4);
  const localTrails = new Float64Array(4);

  for (let step = 0; step < count; step++) {
    for (const agent of state.agents) {
      let signal = 0;
      let turn = 0;
      let sensitivity = 0;
      let directionChanged = false;
      const bounceAngle = lockedAngles.length > 0 && config.collisionEnabled
        ? findCollisionBounceAngle(state, config, agent, lockedAngles)
        : null;

      if (bounceAngle !== null) {
        turn = signedAngularDistance(bounceAngle, agent.angle);
        agent.angle = bounceAngle;
        signal = 1;
        sensitivity = 1;
        directionChanged = true;
        agent.directionRun = 0;
        agent.lineCarry = 0;
      } else if (lockedAngles.length > 0) {
        const currentAngle = nearestTravelAngle(agent.angle, lockedAngles);
        localAngles[0] = currentAngle;
        let sampleCount = 1;
        const leftAngle = nearestTravelAngleOnSide(currentAngle, lockedAngles, -1);
        const rightAngle = nearestTravelAngleOnSide(currentAngle, lockedAngles, 1);
        const reverseAngle = nearestTravelAngle(currentAngle + Math.PI, lockedAngles);
        sampleCount = appendUniqueAngle(localAngles, sampleCount, leftAngle);
        sampleCount = appendUniqueAngle(localAngles, sampleCount, rightAngle);
        sampleCount = appendUniqueAngle(localAngles, sampleCount, reverseAngle);

        const reach = Math.max(1, config.sensorDistance) * 0.45;
        let localMin = Infinity;
        let localMax = -Infinity;
        let sampleSum = 0;
        for (let index = 0; index < sampleCount; index++) {
          const angle = localAngles[index];
          const angleIndex = lockedAngles.indexOf(angle);
          const directionX = lockedCosines[angleIndex];
          const directionY = lockedSines[angleIndex];
          const sensorX = agent.x + directionX * config.sensorDistance;
          const sensorY = agent.y + directionY * config.sensorDistance;
          const value = sampleChemicalRayWithDirection(
            state,
            sensorX,
            sensorY,
            directionX * reach,
            directionY * reach,
            config.sourceInfluence,
            config.imageInfluence,
          );
          localValues[index] = value;
          localTrails[index] = sampleTrailRayWithDirection(
            state,
            sensorX,
            sensorY,
            directionX * reach,
            directionY * reach,
          );
          localMin = Math.min(localMin, value);
          localMax = Math.max(localMax, value);
          sampleSum += value;
        }
        const carryBefore = clamp(agent.lineCarry, 0, 1);
        const forwardSupport = clamp(
          localValues[0] * 0.8 + Math.max(0, localValues[0] - localMin) * 0.4,
          0,
          1,
        );

        // Treat the current direction as the default. A permitted turn has to
        // beat it by a clear chemical margin, which lets an agent travel along
        // a line instead of reacting to every single-pixel fluctuation.
        const turnControl = clamp(config.turnStrength, 0, 1);
        const baseMinimumRun = Math.max(2.5, Math.min(config.sensorDistance * 0.85, 8));
        const minimumRun = baseMinimumRun + carryBefore * 12;
        const canTurn = agent.directionRun >= minimumRun;
        const turnMargin = 0.02 + (1 - turnControl) * 0.045 + carryBefore * 0.07;
        const turnPenalty = 0.02 + (1 - turnControl) * 0.1;
        const reversePenalty = 0.16 + (1 - turnControl) * 0.18;
        const continuationBonus = carryBefore * 0.16;
        const congestionPenalty = 0.22;
        const trailScale = Math.max(0.01, config.maxTrail);
        const currentScore = localValues[0]
          - clamp(localTrails[0] / trailScale, 0, 1) * congestionPenalty
          + continuationBonus;
        let bestIndex = 0;
        let bestScore = currentScore;
        for (let index = 1; index < sampleCount; index++) {
          const delta = signedAngularDistance(localAngles[index], currentAngle);
          const isReverse = Math.abs(Math.abs(delta) - Math.PI) < ANGLE_EPSILON;
          const score = localValues[index]
            - clamp(localTrails[index] / trailScale, 0, 1) * congestionPenalty
            - (Math.abs(delta) / Math.PI) * turnPenalty
            - (isReverse ? reversePenalty : 0);
          if (score > bestScore) {
            bestIndex = index;
            bestScore = score;
          }
        }

        const selectedIndex = canTurn && bestScore > currentScore + turnMargin ? bestIndex : 0;
        const selectedValue = localValues[selectedIndex];
        const otherMean = sampleCount > 1
          ? (sampleSum - selectedValue) / (sampleCount - 1)
          : selectedValue;
        signal = clamp((localMax - localMin) * 7 + Math.abs(selectedValue - otherMean) * 4, 0, 1);
        sensitivity = clamp(
          Math.abs(selectedValue - otherMean) * 8
            + Math.abs(selectedValue - (localMin + localMax) * 0.5) * 5,
          0,
          1,
        );
        turn = signedAngularDistance(localAngles[selectedIndex], agent.angle);
        directionChanged = Math.abs(turn) >= ANGLE_EPSILON;
        agent.angle = localAngles[selectedIndex];
        agent.lineCarry = directionChanged
          ? clamp(carryBefore * 0.35 + forwardSupport * 0.25, 0, 1)
          : clamp(carryBefore * 0.985 + forwardSupport * 0.18, 0, 1);
      } else {
        const forward = sampleChemical(
          state,
          agent.x + Math.cos(agent.angle) * config.sensorDistance,
          agent.y + Math.sin(agent.angle) * config.sensorDistance,
          config.sourceInfluence,
          config.imageInfluence,
        );
        const leftAngle = agent.angle - sensorAngle;
        const rightAngle = agent.angle + sensorAngle;
        const left = sampleChemical(
          state,
          agent.x + Math.cos(leftAngle) * config.sensorDistance,
          agent.y + Math.sin(leftAngle) * config.sensorDistance,
          config.sourceInfluence,
          config.imageInfluence,
        );
        const right = sampleChemical(
          state,
          agent.x + Math.cos(rightAngle) * config.sensorDistance,
          agent.y + Math.sin(rightAngle) * config.sensorDistance,
          config.sourceInfluence,
          config.imageInfluence,
        );

        const localMin = Math.min(left, forward, right);
        const localMax = Math.max(left, forward, right);
        signal = clamp((localMax - localMin) * 7 + Math.abs(left - right) * 4, 0, 1);
        if (left > forward && left >= right) turn = -turnAmount;
        else if (right > forward && right > left) turn = turnAmount;
        else if (forward < localMin + 0.0005) turn = (random01(state) - 0.5) * turnAmount;
        sensitivity = clamp(
          Math.abs(left - right) * 8 + Math.abs(forward - (left + right) * 0.5) * 5,
          0,
          1,
        );
        agent.angle = (agent.angle + turn + TWO_PI) % TWO_PI;
      }

      // A small signal-dependent speed change gives Speed and Accel meaningful
      // visual ranges while retaining the user's main speed control.
      const actualSpeed = Math.max(
        0.05,
        config.speed * (0.62 + signal * 0.48 + (random01(state) - 0.5) * 0.04),
      );
      const acceleration = Math.abs(actualSpeed - agent.previousSpeed);
      const angular = lockedAngles.length
        ? Math.min(1, Math.abs(turn) / Math.PI)
        : Math.min(1, Math.abs(turn - agent.previousTurn) / 0.45);
      const startX = agent.x;
      const startY = agent.y;
      // Keep the endpoint unwrapped for segment interpolation. The deposit
      // helper wraps each sample, so a seam crossing remains a short local
      // path instead of becoming a line across the whole canvas.
      const movementAngleIndex = lockedAngles.length > 0
        ? lockedAngles.indexOf(agent.angle)
        : -1;
      const movementCosine = movementAngleIndex >= 0
        ? lockedCosines[movementAngleIndex]
        : Math.cos(agent.angle);
      const movementSine = movementAngleIndex >= 0
        ? lockedSines[movementAngleIndex]
        : Math.sin(agent.angle);
      const endX = startX + movementCosine * actualSpeed;
      const endY = startY + movementSine * actualSpeed;
      agent.x = endX;
      agent.y = endY;
      agent.x = wrap(agent.x, state.width);
      agent.y = wrap(agent.y, state.height);

      const amount = config.deposit * (0.7 + signal * 0.7);
      const speedMetric = clamp(actualSpeed / Math.max(config.speed, 0.05), 0, 1);
      const accelMetric = clamp(acceleration / Math.max(config.speed, 0.05) * 3, 0, 1);
      if (lockedAngles.length > 0) {
        depositTrailSegment(
          state,
          startX,
          startY,
          endX,
          endY,
          amount,
          config.maxTrail,
          speedMetric,
          accelMetric,
          angular,
          sensitivity,
          config.trailWidth,
        );
      } else {
        depositTrailSegment(
          state,
          startX,
          startY,
          endX,
          endY,
          amount,
          config.maxTrail,
          speedMetric,
          accelMetric,
          angular,
          sensitivity,
          config.trailWidth,
        );
      }
      rememberAgentPath(agent, agent.x, agent.y);

      if (lockedAngles.length > 0) {
        agent.directionRun = directionChanged ? actualSpeed : agent.directionRun + actualSpeed;
      } else {
        agent.directionRun = 0;
        agent.lineCarry = 0;
      }

      agent.previousSpeed = actualSpeed;
      agent.previousTurn = turn;
    }

    const diffusion = config.diffusionEnabled ? clamp(config.diffusion, 0, 1) : 0;
    const effectiveDecay = clamp(config.decay, 0, 0.99);
    const retained = 1 - effectiveDecay;
    // At true zero decay, the generated constrained-line scaffold is
    // permanent too. Otherwise it can visually fade even while the live
    // chemical trail is being retained.
    const lineMemoryRetention = effectiveDecay === 0 ? 1 : LINE_MEMORY_RETENTION;
    const { width, height } = state;

    if (diffusion === 0) {
      for (let index = 0; index < state.trail.length; index++) {
        state.nextTrail[index] = Math.min(config.maxTrail, state.trail[index] * retained);
        state.speedMetric[index] *= 0.985;
        state.accelMetric[index] *= 0.985;
        state.angularMetric[index] *= 0.985;
        state.sensitivityMetric[index] *= 0.985;
        state.lineMemory[index] *= lineMemoryRetention;
      }
    } else {
      const retainedTrail = 1 - diffusion;
      for (let y = 0; y < height; y++) {
        const up = ((y - 1 + height) % height) * width;
        const row = y * width;
        const down = ((y + 1) % height) * width;
        for (let x = 0; x < width; x++) {
          const leftIndex = row + (x - 1 + width) % width;
          const index = row + x;
          const rightIndex = row + (x + 1) % width;
          const neighbourAverage = (
            state.trail[leftIndex]
            + state.trail[rightIndex]
            + state.trail[up + x]
            + state.trail[down + x]
          ) * 0.25;
          state.nextTrail[index] = Math.min(
            config.maxTrail,
            (state.trail[index] * retainedTrail + neighbourAverage * diffusion) * retained,
          );
          state.speedMetric[index] *= 0.985;
          state.accelMetric[index] *= 0.985;
          state.angularMetric[index] *= 0.985;
          state.sensitivityMetric[index] *= 0.985;
          state.lineMemory[index] *= lineMemoryRetention;
        }
      }
    }

    const oldTrail = state.trail;
    state.trail = state.nextTrail;
    state.nextTrail = oldTrail;
    state.frame++;
  }
}

function parseHex(hex: string): [number, number, number] {
  const value = hex.replace('#', '').padStart(6, '0');
  return [
    parseInt(value.slice(0, 2), 16) || 0,
    parseInt(value.slice(2, 4), 16) || 0,
    parseInt(value.slice(4, 6), 16) || 0,
  ];
}

function gradientInto(
  stops: readonly (readonly [number, number, number])[],
  t: number,
  output: Float32Array,
): void {
  if (stops.length === 0) {
    output[0] = 255;
    output[1] = 255;
    output[2] = 255;
    return;
  }
  if (stops.length === 1) {
    output[0] = stops[0][0];
    output[1] = stops[0][1];
    output[2] = stops[0][2];
    return;
  }
  const position = clamp(t, 0, 1) * (stops.length - 1);
  const index = Math.min(Math.floor(position), stops.length - 2);
  const fraction = position - index;
  const a = stops[index];
  const b = stops[index + 1];
  output[0] = a[0] + (b[0] - a[0]) * fraction;
  output[1] = a[1] + (b[1] - a[1]) * fraction;
  output[2] = a[2] + (b[2] - a[2]) * fraction;
}

function velocityPaletteInto(
  palette: PhysarumVelocityPalette | undefined,
  stops: readonly (readonly [number, number, number])[],
  t: number,
  output: Float32Array,
): void {
  if (!palette || palette.kind === 'smooth') {
    gradientInto(stops, t, output);
    return;
  }

  const paletteBands = Math.max(
    1,
    Math.floor(palette.bands ?? stops.length),
  );
  const band = Math.min(
    paletteBands - 1,
    Math.floor(clamp(t, 0, 1) * paletteBands),
  );
  const stopIndex = palette.kind === 'zebra'
    ? band % Math.max(1, stops.length)
    : Math.min(stops.length - 1, band);
  const color = stops[stopIndex] ?? stops[stops.length - 1];
  if (!color) {
    gradientInto(stops, t, output);
    return;
  }
  output[0] = color[0];
  output[1] = color[1];
  output[2] = color[2];
}

function metricBuffer(state: PhysarumState, metric: PhysarumMetric): Float32Array {
  switch (metric) {
    case 'speed': return state.speedMetric;
    case 'accel': return state.accelMetric;
    case 'angular': return state.angularMetric;
    case 'sensitivity': return state.sensitivityMetric;
  }
}

function accumulatedMetricBuffer(state: PhysarumState, metric: PhysarumMetric): Float32Array {
  switch (metric) {
    case 'speed': return state.accumSpeedMetric;
    case 'accel': return state.accumAccelMetric;
    case 'angular': return state.accumAngularMetric;
    case 'sensitivity': return state.accumSensitivityMetric;
  }
}

export function renderPhysarum(
  canvas: HTMLCanvasElement,
  state: PhysarumState,
  config: PhysarumConfig,
): void {
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  if (canvas.width !== state.width || canvas.height !== state.height) {
    canvas.width = state.width;
    canvas.height = state.height;
  }

  let image = physarumImageCache.get(canvas);
  if (!image || image.width !== state.width || image.height !== state.height) {
    image = ctx.createImageData(state.width, state.height);
    physarumImageCache.set(canvas, image);
  }
  const base = parseHex(config.baseColor);
  const velocityPalette = getPhysarumVelocityPalette(config.velocityPaletteId);
  const velocityStops = (velocityPalette?.stops ?? config.velocityStops).map(parseHex);
  const velocityColor = new Float32Array(3);
  const metrics = metricBuffer(state, config.metric);
  const accumulatedMetrics = accumulatedMetricBuffer(state, config.metric);
  const opacity = clamp(config.opacity, 0, 1);
  const contrast = Math.max(0.01, config.contrast);
  const threshold = clamp(config.inkThreshold, 0, 1);
  const mix = clamp(config.velocityMix, 0, 1);

  if (config.accumulate) {
    for (let i = 0; i < state.trail.length; i++) {
      if (state.trail[i] > state.accumTrail[i]) {
        state.accumTrail[i] = state.trail[i];
        state.accumSpeedMetric[i] = state.speedMetric[i];
        state.accumAccelMetric[i] = state.accelMetric[i];
        state.accumAngularMetric[i] = state.angularMetric[i];
        state.accumSensitivityMetric[i] = state.sensitivityMetric[i];
      }
    }
  }

  let x = 0;
  let y = 0;
  for (let i = 0; i < state.trail.length; i++) {
    const useAccumulated = config.accumulate && state.accumTrail[i] > state.trail[i];
    const sourceDensity = config.accumulate ? Math.max(state.trail[i], state.accumTrail[i]) : state.trail[i];
    const generatedMemory = config.angleMode === 'free'
      ? 0
      : state.lineMemory[i] * LINE_MEMORY_VISUAL_SCALE;
    const liveVisualDensity = config.angleMode === 'free'
      ? sourceDensity * contrast
      : sourceDensity * CONSTRAINED_LIVE_VISUAL_SCALE * contrast;
    const drawingLevel = clamp(state.sourceField[i], 0, 1);
    const imageLevel = clamp(state.imageField[i] * config.imageInfluence, 0, 1);
    const inputLevel = Math.max(drawingLevel, imageLevel);
    const drawingSignal = clamp(drawingLevel * 2.4, 0, 1);
     const speckleSignal = drawingSignal * drawingSpeckle(x, y, state.width, state.height) * 0.28;
    const density = clamp(
      Math.max(liveVisualDensity, generatedMemory, inputLevel * (0.78 + drawingSignal * 0.16)),
      0,
      1,
    );
    let alpha = density * opacity;
    let red = base[0];
    let green = base[1];
    let blue = base[2];

    if (drawingLevel > 0.001) {
      const inputMix = clamp(0.12 + drawingSignal * 0.82, 0, 0.92);
      red = base[0] + (58 - base[0]) * inputMix;
      green = base[1] + (218 - base[1]) * inputMix;
      blue = base[2] + (193 - base[2]) * inputMix;
      alpha = Math.max(alpha, drawingSignal * 0.72 * opacity);
    }
    if (imageLevel > 0.001) {
      const imageMix = clamp(imageLevel * 0.58, 0, 0.58);
      red += (244 - red) * imageMix;
      green += (169 - green) * imageMix;
      blue += (79 - blue) * imageMix;
      alpha = Math.max(alpha, imageLevel * 0.42 * opacity);
    }

    if (config.look === 'ink') {
      alpha = clamp((density - threshold) / Math.max(0.01, 1 - threshold), 0, 1) * opacity;
    } else if (config.look === 'glow') {
      alpha = Math.pow(density, 0.62) * opacity;
      red = Math.min(255, base[0] + 35);
      green = Math.min(255, base[1] + 35);
      blue = Math.min(255, base[2] + 35);
    } else if (config.look === 'velocity') {
      const metricValue = useAccumulated ? accumulatedMetrics[i] : metrics[i];
      velocityPaletteInto(velocityPalette, velocityStops, metricValue, velocityColor);
      red = base[0] + (velocityColor[0] - base[0]) * mix;
      green = base[1] + (velocityColor[1] - base[1]) * mix;
      blue = base[2] + (velocityColor[2] - base[2]) * mix;
    }

    // Keep painted source visibly distinct even when the selected look (most
    // notably velocity color) replaces the normal trail color.
    if (drawingSignal > 0.001) {
      const sourceTint = drawingSignal * 0.3;
      red += (58 - red) * sourceTint;
      green += (218 - green) * sourceTint;
      blue += (193 - blue) * sourceTint;
      alpha = Math.max(alpha, drawingSignal * 0.72 * opacity);
    }

    if (speckleSignal > 0.02) {
      const highlight = clamp((speckleSignal - 0.02) * 1.1, 0, 0.32);
      red += (244 - red) * highlight;
      green += (255 - green) * highlight;
      blue += (250 - blue) * highlight;
      alpha = Math.max(alpha, speckleSignal * 0.35 * opacity);
    }

    const offset = i * 4;
    image.data[offset] = red;
    image.data[offset + 1] = green;
    image.data[offset + 2] = blue;
    image.data[offset + 3] = Math.round(clamp(alpha, 0, 1) * 255);
    x++;
    if (x === state.width) {
      x = 0;
      y++;
    }
  }

  ctx.putImageData(image, 0, 0);
}