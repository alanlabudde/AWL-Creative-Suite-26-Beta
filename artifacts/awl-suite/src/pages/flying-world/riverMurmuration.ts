import type { GiraffeTier } from "../../shared/giraffeMode";
import {
  getMurmurationParentScale, getMurmurationShipContact, MURMURATION_IDENTITY_ROTATION,
  type MurmurationShipRotation,
} from "./riverMurmurationPursuit";

export const MURMURATION_CENTER = { x: 0, y: 56, z: 250 } as const;
export const MURMURATION_RADII = { x: 260, y: 36, z: 240 } as const;
export const MURMURATION_SHIP_FIELD_REACH = 10;
export const MURMURATION_TRAIL_FIELD_REACH = (MURMURATION_RADII.x + MURMURATION_RADII.z) / 2;
export const MURMURATION_MAX_PARENT_SPEED = 40;
export const MURMURATION_WATER_SURFACE_Y = -5.1767;
export const MURMURATION_MAX_CHILDREN = 2_800;
export const MURMURATION_CHILDREN_PER_PARENT = 24;
export const MURMURATION_MAX_PARENTS = Math.ceil(MURMURATION_MAX_CHILDREN / MURMURATION_CHILDREN_PER_PARENT);
export const MURMURATION_MIN_GRID_RESOLUTION = 4;
export const MURMURATION_MAX_GRID_RESOLUTION = 16;
export const MURMURATION_DEFAULT_GRID_RESOLUTION = 8;
export const MURMURATION_MAX_TRAIL_SECONDS = 30;
export const MURMURATION_DEFAULT_TRAIL_SECONDS = MURMURATION_MAX_TRAIL_SECONDS;
export const MURMURATION_DEFAULT_PULSE_DURATION_SECONDS = 10;
export const MURMURATION_SHIP_SHELL_RADIUS = 1.18;
export const MURMURATION_TRAIL_CAPTURE_RADIUS = 0.55;
export const MURMURATION_DEFAULT_TRAIL_DOT_SIZE = 0.85;
export const MURMURATION_MIN_TRAIL_DOT_SIZE = 0.2;
export const MURMURATION_MAX_TRAIL_DOT_SIZE = 2.5;
export const MURMURATION_TRAIL_SAMPLE_INTERVAL_SECONDS = 0.25;
export const MURMURATION_TRAIL_SAMPLE_CAPACITY = 128;

export type MurmurationPulseMode = "attract" | "repel" | null;

export interface MurmurationTrailSample extends MurmurationVector {
  time: number;
}

interface NearestMurmurationTrailPoint extends MurmurationVector {
  leadX: number;
  leadY: number;
  leadZ: number;
  distance: number;
  age: number;
  tangentX: number;
  tangentY: number;
  tangentZ: number;
  tangentSpeed: number;
}

interface MurmurationTrailFieldResponse {
  force: MurmurationVector;
  proximity: number;
  followVelocity: MurmurationVector;
  followWeight: number;
}

const GRID_EXTENTS = MURMURATION_RADII;
const PARENT_CAPACITY = MURMURATION_MAX_PARENTS;
const COLLISION_CELL_SIZE = 30;
export const MURMURATION_PARENT_TINTS = {
  cross: [1, 1, 1],
  octahedron: [1, 0.62, 0.08],
} as const;
export const MURMURATION_CHILD_BRIGHTNESS = 0.6;
export const MURMURATION_DEFAULT_PARENT_STROBE_COLOR = "#82dcff";

export interface MurmurationDistributionSettings {
  swarmSpread: number;
  groupDistribution: number;
  childSpread: number;
  collisionStrength: number;
  objectSize: number;
  sizeVariation: number;
  objectBlur: number;
  attractRepel: number;
}

export const MURMURATION_DEFAULT_DISTRIBUTION: MurmurationDistributionSettings = {
  swarmSpread: 100,
  groupDistribution: 100,
  childSpread: 100,
  collisionStrength: 100,
  objectSize: 100,
  sizeVariation: 0,
  objectBlur: 0,
  attractRepel: 0,
};

const MURMURATION_DISTRIBUTION_BOUNDS = {
  swarmSpread: [60, 150],
  groupDistribution: [50, 150],
  childSpread: [30, 200],
  collisionStrength: [0, 200],
  objectSize: [10, 1_000],
  sizeVariation: [0, 100],
  objectBlur: [0, 100],
  attractRepel: [-500, 500],
} as const;

export function clampMurmurationDistribution(
  settings: Partial<MurmurationDistributionSettings>,
): MurmurationDistributionSettings {
  const clampValue = (value: number | undefined, key: keyof MurmurationDistributionSettings) => {
    const [min, max] = MURMURATION_DISTRIBUTION_BOUNDS[key];
    const finiteValue = typeof value === "number" && Number.isFinite(value)
      ? value
      : MURMURATION_DEFAULT_DISTRIBUTION[key];
    return Math.round(Math.min(max, Math.max(min, finiteValue)));
  };
  return {
    swarmSpread: clampValue(settings.swarmSpread, "swarmSpread"),
    groupDistribution: clampValue(settings.groupDistribution, "groupDistribution"),
    childSpread: clampValue(settings.childSpread, "childSpread"),
    collisionStrength: clampValue(settings.collisionStrength, "collisionStrength"),
    objectSize: clampValue(settings.objectSize, "objectSize"),
    sizeVariation: clampValue(settings.sizeVariation, "sizeVariation"),
    objectBlur: clampValue(settings.objectBlur, "objectBlur"),
    attractRepel: clampValue(settings.attractRepel, "attractRepel"),
  };
}

export interface MurmurationVector {
  x: number;
  y: number;
  z: number;
}

export interface MurmurationTierSettings {
  childCount: number;
  parentCount: number;
  instanceCount: number;
  maxRaymarchSteps: number;
}

export function getMurmurationTierSettings(tier: GiraffeTier): MurmurationTierSettings {
  switch (tier) {
    case "full":
      return { childCount: 2_688, parentCount: 112, instanceCount: 2_800, maxRaymarchSteps: 28 };
    case "turbo":
      return { childCount: 384, parentCount: 16, instanceCount: 400, maxRaymarchSteps: 14 };
    case "balanced":
      return { childCount: 1_152, parentCount: 48, instanceCount: 1_200, maxRaymarchSteps: 20 };
  }
}

export function clampMurmurationGridResolution(value: number): number {
  if (!Number.isFinite(value)) return MURMURATION_DEFAULT_GRID_RESOLUTION;
  return Math.round(Math.min(MURMURATION_MAX_GRID_RESOLUTION, Math.max(MURMURATION_MIN_GRID_RESOLUTION, value)));
}

export function smoothMurmurationFade(distance: number, outerDistance: number, innerDistance: number): number {
  if (!Number.isFinite(distance) || !Number.isFinite(outerDistance) || !Number.isFinite(innerDistance)) return 0;
  if (distance <= innerDistance) return 1;
  if (distance >= outerDistance) return 0;
  const t = (outerDistance - distance) / Math.max(1e-6, outerDistance - innerDistance);
  return t * t * (3 - 2 * t);
}

export function evaluateMurmurationFlow(
  position: MurmurationVector,
  time: number,
  windStrength: number,
  thermalStrength: number,
): MurmurationVector {
  const wind = Number.isFinite(windStrength) ? Math.min(1, Math.max(0, windStrength / 100)) : 0;
  const thermal = Number.isFinite(thermalStrength) ? Math.min(1, Math.max(0, thermalStrength / 100)) : 0;
  const dx = position.x - MURMURATION_CENTER.x;
  const dy = position.y - MURMURATION_CENTER.y;
  const dz = position.z - MURMURATION_CENTER.z;
  const normalizedRadius = Math.hypot(
    dx / MURMURATION_RADII.x,
    dy / MURMURATION_RADII.y,
    dz / MURMURATION_RADII.z,
  );
  const envelope = Math.max(0, 1 - normalizedRadius * normalizedRadius);
  const thermalCore = Math.exp(-((dx * dx + dz * dz) / 18_000));

  if (wind <= 1e-5 && thermal <= 1e-5) return { x: 0, y: 0, z: 0 };

  const swirl = wind * envelope * 0.0016;
  const eddy = thermal > 1e-5
    ? Math.sin(position.x * 0.018 + time * 0.52) * 0.18 * thermal
    : 0;
  return {
    x: wind * (1.5 + Math.sin(position.z * 0.012 + time * 0.24) * 0.45) - dz * swirl,
    y: thermal * 2.2 * thermalCore + eddy,
    z: wind * (0.45 + Math.cos(position.x * 0.014 - time * 0.2) * 0.3) + dx * swirl,
  };
}

export function sampleMurmurationGrid(
  field: Float32Array,
  resolution: number,
  point: MurmurationVector,
): MurmurationVector {
  const n = clampMurmurationGridResolution(resolution);
  if (field.length < n * n * n * 3) return { x: 0, y: 0, z: 0 };
  const fx = Math.min(n - 1, Math.max(0, ((point.x - (MURMURATION_CENTER.x - GRID_EXTENTS.x)) / (GRID_EXTENTS.x * 2)) * (n - 1)));
  const fy = Math.min(n - 1, Math.max(0, ((point.y - (MURMURATION_CENTER.y - GRID_EXTENTS.y)) / (GRID_EXTENTS.y * 2)) * (n - 1)));
  const fz = Math.min(n - 1, Math.max(0, ((point.z - (MURMURATION_CENTER.z - GRID_EXTENTS.z)) / (GRID_EXTENTS.z * 2)) * (n - 1)));
  const x0 = Math.floor(fx);
  const y0 = Math.floor(fy);
  const z0 = Math.floor(fz);
  const x1 = Math.min(n - 1, x0 + 1);
  const y1 = Math.min(n - 1, y0 + 1);
  const z1 = Math.min(n - 1, z0 + 1);
  const tx = fx - x0;
  const ty = fy - y0;
  const tz = fz - z0;
  const plane = n * n;
  const at = (x: number, y: number, z: number, axis: number) => field[(z * plane + y * n + x) * 3 + axis];
  const lerp = (a: number, b: number, t: number) => a + (b - a) * t;
  const sampleAxis = (axis: number) => {
    const x00 = lerp(at(x0, y0, z0, axis), at(x1, y0, z0, axis), tx);
    const x10 = lerp(at(x0, y1, z0, axis), at(x1, y1, z0, axis), tx);
    const x01 = lerp(at(x0, y0, z1, axis), at(x1, y0, z1, axis), tx);
    const x11 = lerp(at(x0, y1, z1, axis), at(x1, y1, z1, axis), tx);
    return lerp(lerp(x00, x10, ty), lerp(x01, x11, ty), tz);
  };
  return { x: sampleAxis(0), y: sampleAxis(1), z: sampleAxis(2) };
}

function makeRandom(seed: number): () => number {
  let state = seed >>> 0 || 1;
  return () => {
    state = (Math.imul(state, 1_664_525) + 1_013_904_223) >>> 0;
    return state / 0x1_0000_0000;
  };
}

function writeVector(array: Float32Array, index: number, x: number, y: number, z: number): void {
  const offset = index * 3;
  array[offset] = x;
  array[offset + 1] = y;
  array[offset + 2] = z;
}

export class RiverMurmurationSimulation {
  readonly childParent = new Uint16Array(MURMURATION_MAX_CHILDREN);
  readonly childOffsets = new Float32Array(MURMURATION_MAX_CHILDREN * 3);
  readonly childSizes = new Float32Array(MURMURATION_MAX_CHILDREN);
  readonly childAxisScales = new Float32Array(MURMURATION_MAX_CHILDREN * 3);
  readonly childShapeKinds = new Float32Array(MURMURATION_MAX_CHILDREN);
  readonly childTints = new Float32Array(MURMURATION_MAX_CHILDREN * 3);
  readonly childPhases = new Float32Array(MURMURATION_MAX_CHILDREN * 3);
  readonly parentHomes = new Float32Array(PARENT_CAPACITY * 3);
  readonly parentPositions = new Float32Array(PARENT_CAPACITY * 3);
  readonly parentVelocities = new Float32Array(PARENT_CAPACITY * 3);
  readonly parentAngles = new Float32Array(PARENT_CAPACITY * 3);
  readonly parentAngularVelocities = new Float32Array(PARENT_CAPACITY * 3);
  readonly parentPhases = new Float32Array(PARENT_CAPACITY);
  readonly parentShapeKinds = new Float32Array(PARENT_CAPACITY);
  readonly parentSizes = new Float32Array(PARENT_CAPACITY);
  readonly parentFieldProximity = new Float32Array(PARENT_CAPACITY);
  readonly parentShipProximity = new Float32Array(PARENT_CAPACITY);
  readonly parentContactSeconds = new Float32Array(PARENT_CAPACITY);
  private readonly parentReleased = new Uint8Array(PARENT_CAPACITY);
  readonly parentTints = new Float32Array(PARENT_CAPACITY * 3);
  readonly parentShapeScales = new Float32Array(PARENT_CAPACITY * 3);
  readonly parentShapePhases = new Float32Array(PARENT_CAPACITY * 3);

  private flowField = new Float32Array(MURMURATION_DEFAULT_GRID_RESOLUTION ** 3 * 3);
  private gridResolution = MURMURATION_DEFAULT_GRID_RESOLUTION;
  private activeChildCount = getMurmurationTierSettings("balanced").childCount;
  private activeParentCount = getMurmurationTierSettings("balanced").parentCount;
  private distribution = { ...MURMURATION_DEFAULT_DISTRIBUTION };
  private lastGridUpdate = -Infinity;
  private readonly random: () => number;
  private readonly shipTrail: MurmurationTrailSample[] = [];
  private trailLengthSeconds = MURMURATION_DEFAULT_TRAIL_SECONDS;
  private pulseMode: MurmurationPulseMode = null;

  constructor(seed = 0x51f15e) {
    this.random = makeRandom(seed);
    this.initializeParents();
    this.initializeChildren();
    this.rebuildGrid(this.gridResolution);
  }

  get resolution(): number {
    return this.gridResolution;
  }

  get childCount(): number {
    return this.activeChildCount;
  }

  get parentCount(): number {
    return this.activeParentCount;
  }

  get instanceCount(): number {
    return this.activeChildCount + this.activeParentCount;
  }

  get distributionSettings(): MurmurationDistributionSettings {
    return { ...this.distribution };
  }

  get grid(): Float32Array {
    return this.flowField;
  }

  get trailSamples(): readonly MurmurationTrailSample[] {
    return this.shipTrail;
  }

  get trailDurationSeconds(): number {
    return this.trailLengthSeconds;
  }

  get activeFieldMode(): MurmurationPulseMode {
    if (this.pulseMode) return this.pulseMode;
    if (this.distribution.attractRepel < 0) return "attract";
    if (this.distribution.attractRepel > 0) return "repel";
    return null;
  }

  /** Captured groups remain active near the ship after leaving the original cloud. */
  getFollowingVisibility(ship: MurmurationVector): number {
    let visibility = 0;
    for (let parent = 0; parent < this.activeParentCount; parent++) {
      if (!this.parentReleased[parent]) continue;
      const offset = parent * 3;
      const distance = Math.hypot(this.parentPositions[offset] - ship.x,
        this.parentPositions[offset + 1] - ship.y, this.parentPositions[offset + 2] - ship.z);
      visibility = Math.max(visibility, smoothMurmurationFade(distance, 250, 80));
    }
    return visibility;
  }

  setTier(tier: GiraffeTier): void {
    const settings = getMurmurationTierSettings(tier);
    this.activeChildCount = settings.childCount;
    this.activeParentCount = settings.parentCount;
  }

  setDistribution(settings: Partial<MurmurationDistributionSettings>): MurmurationDistributionSettings {
    this.distribution = clampMurmurationDistribution({ ...this.distribution, ...settings });
    return this.distributionSettings;
  }

  setTrailLengthSeconds(value: number): number {
    this.trailLengthSeconds = Number.isFinite(value)
      ? Math.min(MURMURATION_MAX_TRAIL_SECONDS, Math.max(0, value))
      : MURMURATION_DEFAULT_TRAIL_SECONDS;
    if (this.trailLengthSeconds === 0) this.clearTrail();
    return this.trailLengthSeconds;
  }

  setPulseMode(mode: MurmurationPulseMode): void {
    this.pulseMode = mode;
  }

  clearTrail(): void {
    this.shipTrail.length = 0;
  }

  resetDistribution(): MurmurationDistributionSettings {
    this.distribution = { ...MURMURATION_DEFAULT_DISTRIBUTION };
    return this.distributionSettings;
  }

  setGridResolution(value: number): number {
    const next = clampMurmurationGridResolution(value);
    if (next !== this.gridResolution) this.rebuildGrid(next);
    return this.gridResolution;
  }

  step(
    delta: number,
    time: number,
    windStrength: number,
    thermalStrength: number,
    shipPosition: MurmurationVector,
    shipVelocity: MurmurationVector,
    motionScale = 1,
    trailTime = time,
    trailPosition = shipPosition,
    shipRotation: MurmurationShipRotation = MURMURATION_IDENTITY_ROTATION,
  ): void {
    const dt = Math.min(0.05, Math.max(0, Number.isFinite(delta) ? delta : 0));
    const activity = Math.min(1, Math.max(0, Number.isFinite(motionScale) ? motionScale : 0));
    if (dt <= 0) return;
    this.recordShipTrail(trailTime, trailPosition);
    if (activity <= 0) return;
    if (time - this.lastGridUpdate >= 0.05) {
      this.updateGrid(time, windStrength, thermalStrength);
      this.lastGridUpdate = time;
    }
    const scaledDt = dt * activity;
    const damping = Math.exp(-scaledDt * 0.92);
    const collisions = this.calculateParentCollisions();
    for (let parent = 0; parent < this.activeParentCount; parent += 1) {
      const offset = parent * 3;
      const x = this.parentPositions[offset];
      const y = this.parentPositions[offset + 1];
      const z = this.parentPositions[offset + 2];
      const flow = sampleMurmurationGrid(this.flowField, this.gridResolution, { x, y, z });
      const phase = this.parentPhases[parent];
      const bobX = Math.sin(time * 0.42 + phase) * 0.55;
      const bobY = Math.cos(time * 0.31 + phase * 1.3) * 0.62;
      const bobZ = Math.sin(time * 0.36 + phase * 0.7) * 0.55;
      const home = this.distributedHome(parent);
      const homeX = home.x + bobX;
      const homeY = home.y + bobY;
      const homeZ = home.z + bobZ;
      let ax = flow.x + (homeX - x) * 0.36 + collisions.acceleration[offset];
      let ay = flow.y + (homeY - y) * 0.36 + collisions.acceleration[offset + 1];
      let az = flow.z + (homeZ - z) * 0.36 + collisions.acceleration[offset + 2];

      const dx = x - shipPosition.x;
      const dy = y - shipPosition.y;
      const dz = z - shipPosition.z;
      const distanceSq = dx * dx + dy * dy + dz * dz;
      const activeMode = this.activeFieldMode;
      const attractionStrength = activeMode === "attract"
        ? this.pulseMode ? 1 : Math.abs(this.distribution.attractRepel) / 500
        : 0;
      const shipInfluenceRadius = (MURMURATION_SHIP_FIELD_REACH
        + (MURMURATION_TRAIL_FIELD_REACH - MURMURATION_SHIP_FIELD_REACH) * attractionStrength)
        * this.distribution.swarmSpread / 100;
      const trailInfluenceRadius = MURMURATION_TRAIL_FIELD_REACH * this.distribution.swarmSpread / 100;
      const localPassRadius = 14;
      const distance = Math.max(0.001, Math.sqrt(distanceSq));
      const fallbackAngle = this.parentPhases[parent];
      const outwardX = distanceSq > 1e-6 ? dx / distance : Math.cos(fallbackAngle);
      const outwardY = distanceSq > 1e-6 ? dy / distance : Math.sin(fallbackAngle);
      const outwardZ = distanceSq > 1e-6 ? dz / distance : 0;
      const parentRadius = getMurmurationParentScale(parent, this.parentSizes[parent],
        this.distribution.objectSize, this.distribution.sizeVariation) * .5;
      const contact = getMurmurationShipContact(dx, dy, dz, parentRadius, shipRotation);
      const catchSpeed = Math.min(24, Math.max(-8, (distance - contact.radius - .08) * 2.5));
      const shipFollowX = shipVelocity.x - outwardX * catchSpeed;
      const shipFollowY = shipVelocity.y - outwardY * catchSpeed;
      const shipFollowZ = shipVelocity.z - outwardZ * catchSpeed;
      const shipFollowPriority = 1 + 3 * smoothMurmurationFade(Math.max(0, distance - contact.radius), 25, 0);
      let fieldProximity = smoothMurmurationFade(distance, shipInfluenceRadius, 0);
      let shipAttractionWeight = 0;
      let followTargetX = 0;
      let followTargetY = 0;
      let followTargetZ = 0;
      let followTargetWeight = 0;
      const baselineShipProximity = this.pulseMode === null
        ? this.applyBaselineShipField(
          this.distribution.attractRepel,
          distance,
          outwardX,
          outwardY,
          outwardZ,
          shipInfluenceRadius,
          force => {
            ax += force.x;
            ay += force.y;
            az += force.z;
          },
          contact.radius + .08,
        )
        : 0;
      fieldProximity = Math.max(fieldProximity, baselineShipProximity);
      if (activeMode === "attract" && this.pulseMode === null) {
        shipAttractionWeight = baselineShipProximity;
        const weight = baselineShipProximity * shipFollowPriority;
        followTargetX += shipFollowX * weight;
        followTargetY += shipFollowY * weight;
        followTargetZ += shipFollowZ * weight;
        followTargetWeight += weight;
      }
      const baselineMode = this.pulseMode ?? (this.distribution.attractRepel < 0
        ? "attract"
        : this.distribution.attractRepel > 0
          ? "repel"
          : null);
      const nearestTrailPoint = this.trailLengthSeconds > 0
        ? this.findNearestTrailPoint(x, y, z, trailTime, trailInfluenceRadius, baselineMode)
        : null;
      if (nearestTrailPoint) {
        const distanceFromTrailTarget = baselineMode === "attract"
          ? Math.max(0, nearestTrailPoint.distance - MURMURATION_TRAIL_CAPTURE_RADIUS)
          : nearestTrailPoint.distance;
        const trailDistanceFade = smoothMurmurationFade(distanceFromTrailTarget, trailInfluenceRadius, 0);
        const trailAgeFade = Math.max(0, 1 - nearestTrailPoint.age / this.trailLengthSeconds);
        fieldProximity = Math.max(fieldProximity, trailDistanceFade * trailAgeFade * trailAgeFade);
      }
      if (this.distribution.attractRepel !== 0 && this.pulseMode === null) {
        const activeBaselineMode = this.distribution.attractRepel < 0 ? "attract" : "repel";
        const baselineMagnitude = 70 * (1 - Math.exp(-Math.abs(this.distribution.attractRepel) / 200));
        const trailResponse = this.getTrailForce(
          x, y, z,
          nearestTrailPoint,
          activeBaselineMode,
          parent,
          trailInfluenceRadius,
          baselineMagnitude,
        );
        ax += trailResponse.force.x;
        ay += trailResponse.force.y;
        az += trailResponse.force.z;
        fieldProximity = Math.max(fieldProximity, trailResponse.proximity);
        if (activeBaselineMode === "attract" && trailResponse.followWeight > 0) {
          followTargetX += trailResponse.followVelocity.x * trailResponse.followWeight;
          followTargetY += trailResponse.followVelocity.y * trailResponse.followWeight;
          followTargetZ += trailResponse.followVelocity.z * trailResponse.followWeight;
          followTargetWeight += trailResponse.followWeight;
        }
      }
      if (this.pulseMode) {
        const pulseShipProximity = this.applyPulseShipField(
          this.pulseMode,
          distance,
          outwardX,
          outwardY,
          outwardZ,
          shipInfluenceRadius,
          force => {
            ax += force.x;
            ay += force.y;
            az += force.z;
          },
          contact.radius + .08,
        );
        fieldProximity = Math.max(fieldProximity, pulseShipProximity);
        if (this.pulseMode === "attract") {
          shipAttractionWeight = Math.max(shipAttractionWeight, pulseShipProximity);
          const weight = pulseShipProximity * shipFollowPriority;
          followTargetX += shipFollowX * weight;
          followTargetY += shipFollowY * weight;
          followTargetZ += shipFollowZ * weight;
          followTargetWeight += weight;
        }
        const trailResponse = this.getTrailForce(
          x, y, z,
          nearestTrailPoint,
          this.pulseMode,
          parent,
          trailInfluenceRadius,
          70,
        );
        ax += trailResponse.force.x;
        ay += trailResponse.force.y;
        az += trailResponse.force.z;
        fieldProximity = Math.max(fieldProximity, trailResponse.proximity);
        if (this.pulseMode === "attract" && trailResponse.followWeight > 0) {
          followTargetX += trailResponse.followVelocity.x * trailResponse.followWeight;
          followTargetY += trailResponse.followVelocity.y * trailResponse.followWeight;
          followTargetZ += trailResponse.followVelocity.z * trailResponse.followWeight;
          followTargetWeight += trailResponse.followWeight;
        }
      }
      this.parentFieldProximity[parent] = fieldProximity;
      // Strong pursuit must not be cancelled by the original home spring.
      // Keep parent/parent separation and collision tumble intact.
      const pursuit = Math.min(1, followTargetWeight * attractionStrength * 3);
      ax -= (flow.x + (homeX - x) * .36) * pursuit;
      ay -= (flow.y + (homeY - y) * .36) * pursuit;
      az -= (flow.z + (homeZ - z) * .36) * pursuit;
      let shipInfluence = shipAttractionWeight;
      if (
        this.distribution.attractRepel === 0
        && this.pulseMode === null
        && distanceSq < localPassRadius * localPassRadius
      ) {
        const distance = Math.max(0.001, Math.sqrt(distanceSq));
        shipInfluence = 1 - distance / localPassRadius;
        const push = shipInfluence * shipInfluence * 12;
        ax += dx / distance * push;
        ay += dy / distance * push * 0.28;
        az += dz / distance * push;
      }

      let vx = (this.parentVelocities[offset] + ax * scaledDt) * damping;
      let vy = (this.parentVelocities[offset + 1] + ay * scaledDt) * damping;
      let vz = (this.parentVelocities[offset + 2] + az * scaledDt) * damping;
      if (followTargetWeight > 1e-4) {
        const inverseWeight = 1 / followTargetWeight;
        const followBlend = 1 - Math.exp(-scaledDt * 5 * Math.min(1, followTargetWeight) * Math.sqrt(attractionStrength));
        vx += (followTargetX * inverseWeight - vx) * followBlend;
        vy += (followTargetY * inverseWeight - vy) * followBlend;
        vz += (followTargetZ * inverseWeight - vz) * followBlend;
      }
      const speed = Math.hypot(vx, vy, vz);
      const maxSpeed = followTargetWeight > 0.1
        ? 13 + (MURMURATION_MAX_PARENT_SPEED - 13) * attractionStrength
        : activeMode === "repel" && fieldProximity > 0.01
          ? MURMURATION_MAX_PARENT_SPEED
        : 13;
      if (speed > maxSpeed) {
        const scale = maxSpeed / speed;
        vx *= scale;
        vy *= scale;
        vz *= scale;
      }
      this.parentVelocities[offset] = vx;
      this.parentVelocities[offset + 1] = vy;
      this.parentVelocities[offset + 2] = vz;
      this.parentPositions[offset] = x + vx * scaledDt;
      this.parentPositions[offset + 1] = y + vy * scaledDt;
      this.parentPositions[offset + 2] = z + vz * scaledDt;
      const spin = 0.12 + Math.min(1, windStrength / 100) * 0.34
        + Math.min(1, thermalStrength / 100) * 0.22
        + shipInfluence * 1.1;
      const angularDamping = Math.exp(-scaledDt * 1.15);
      this.parentAngularVelocities[offset] = (this.parentAngularVelocities[offset] + collisions.tumble[offset] * scaledDt) * angularDamping;
      this.parentAngularVelocities[offset + 1] = (this.parentAngularVelocities[offset + 1] + collisions.tumble[offset + 1] * scaledDt) * angularDamping;
      this.parentAngularVelocities[offset + 2] = (this.parentAngularVelocities[offset + 2] + collisions.tumble[offset + 2] * scaledDt) * angularDamping;
      this.parentAngles[offset] += (spin + this.parentAngularVelocities[offset]) * scaledDt;
      this.parentAngles[offset + 1] += (spin * 0.7 + this.parentAngularVelocities[offset + 1]) * scaledDt;
      this.parentAngles[offset + 2] += (spin * 0.53 + this.parentAngularVelocities[offset + 2]) * scaledDt;
      this.containParent(parent, pursuit > .02 || (activeMode === "repel" && fieldProximity > .02));
      const newDx = this.parentPositions[offset] - shipPosition.x;
      const newDy = this.parentPositions[offset + 1] - shipPosition.y;
      const newDz = this.parentPositions[offset + 2] - shipPosition.z;
      const newContact = getMurmurationShipContact(newDx, newDy, newDz, parentRadius, shipRotation);
      this.parentShipProximity[parent] = smoothMurmurationFade(
        Math.max(0, Math.hypot(newDx, newDy, newDz) - newContact.radius), 80, 0,
      );
      this.parentContactSeconds[parent] = contact.touching || newContact.touching
        ? .6 : Math.max(0, this.parentContactSeconds[parent] - dt);
    }
  }

  private recordShipTrail(time: number, position: MurmurationVector): void {
    if (this.trailLengthSeconds <= 0) {
      this.shipTrail.length = 0;
      return;
    }
    const latest = this.shipTrail[this.shipTrail.length - 1];
    const distance = latest
      ? Math.hypot(position.x - latest.x, position.y - latest.y, position.z - latest.z)
      : Infinity;
    if (
      !latest
      || (time - latest.time >= MURMURATION_TRAIL_SAMPLE_INTERVAL_SECONDS && distance >= 1.25)
    ) {
      this.shipTrail.push({ x: position.x, y: position.y, z: position.z, time });
    }
    const earliestTime = time - this.trailLengthSeconds;
    while (this.shipTrail.length > 0 && this.shipTrail[0].time < earliestTime) this.shipTrail.shift();
    while (this.shipTrail.length > MURMURATION_TRAIL_SAMPLE_CAPACITY) this.shipTrail.shift();
  }

  private applyBaselineShipField(
    strength: number,
    distance: number,
    outwardX: number,
    outwardY: number,
    outwardZ: number,
    influenceRadius: number,
    apply: (force: MurmurationVector) => void,
    shellRadius = MURMURATION_SHIP_SHELL_RADIUS,
  ): number {
    if (strength === 0) return 0;
    const shellOffset = distance - shellRadius;
    const pull = strength < 0;
    const distanceFromTarget = pull ? Math.abs(shellOffset) : distance;
    const falloff = smoothMurmurationFade(distanceFromTarget, influenceRadius, 0);
    const magnitude = 70 * (1 - Math.exp(-Math.abs(strength) / 200)) * falloff;
    const direction = pull && shellOffset > 0 ? -1 : 1;
    apply({
      x: outwardX * magnitude * direction,
      y: outwardY * magnitude * direction,
      z: outwardZ * magnitude * direction,
    });
    return falloff;
  }

  private applyPulseShipField(
    mode: Exclude<MurmurationPulseMode, null>,
    distance: number,
    outwardX: number,
    outwardY: number,
    outwardZ: number,
    influenceRadius: number,
    apply: (force: MurmurationVector) => void,
    shellRadius = MURMURATION_SHIP_SHELL_RADIUS,
  ): number {
    const shellOffset = distance - shellRadius;
    const isAttract = mode === "attract";
    const distanceFromTarget = isAttract ? Math.abs(shellOffset) : distance;
    const falloff = smoothMurmurationFade(distanceFromTarget, influenceRadius, 0);
    const direction = isAttract && shellOffset > 0 ? -1 : 1;
    const magnitude = 70 * falloff;
    apply({
      x: outwardX * magnitude * direction,
      y: outwardY * magnitude * direction,
      z: outwardZ * magnitude * direction,
    });
    return falloff;
  }

  private findNearestTrailPoint(
    x: number,
    y: number,
    z: number,
    time: number,
    influenceRadius: number,
    mode: MurmurationPulseMode,
  ): NearestMurmurationTrailPoint | null {
    if (this.shipTrail.length === 0 || this.trailLengthSeconds <= 0) return null;
    let strongestScore = -1;
    let nearestDistance = Infinity;
    let nearestX = 0;
    let nearestY = 0;
    let nearestZ = 0;
    let nearestAge = Infinity;
    let nearestTangentX = 0;
    let nearestTangentY = 0;
    let nearestTangentZ = 0;
    let nearestTangentSpeed = 0;
    let nearestSegment = 0;
    if (this.shipTrail.length === 1) {
      const point = this.shipTrail[0];
      const dx = x - point.x;
      const dy = y - point.y;
      const dz = z - point.z;
      nearestDistance = Math.hypot(dx, dy, dz);
      nearestX = point.x;
      nearestY = point.y;
      nearestZ = point.z;
      nearestAge = Math.max(0, time - point.time);
    } else {
      for (let index = 1; index < this.shipTrail.length; index += 1) {
        const start = this.shipTrail[index - 1];
        const end = this.shipTrail[index];
        const segmentX = end.x - start.x;
        const segmentY = end.y - start.y;
        const segmentZ = end.z - start.z;
        const segmentLengthSq = segmentX * segmentX + segmentY * segmentY + segmentZ * segmentZ;
        const projection = segmentLengthSq > 1e-6
          ? Math.min(1, Math.max(0, (
            (x - start.x) * segmentX
            + (y - start.y) * segmentY
            + (z - start.z) * segmentZ
          ) / segmentLengthSq))
          : 0;
        const closestX = start.x + segmentX * projection;
        const closestY = start.y + segmentY * projection;
        const closestZ = start.z + segmentZ * projection;
        const distanceX = x - closestX;
        const distanceY = y - closestY;
        const distanceZ = z - closestZ;
        const distanceSq = distanceX * distanceX + distanceY * distanceY + distanceZ * distanceZ;
        const distance = Math.sqrt(distanceSq);
        const distanceFromTarget = mode === "attract"
          ? Math.max(0, distance - MURMURATION_TRAIL_CAPTURE_RADIUS)
          : distance;
        const distanceWeight = smoothMurmurationFade(distanceFromTarget, influenceRadius, 0);
        const closestTime = start.time + (end.time - start.time) * projection;
        const age = Math.max(0, time - closestTime);
        const ageWeight = Math.max(0, 1 - age / this.trailLengthSeconds);
        // Local route segments guide travel; recency breaks ties at a crossing.
        // A broad detection radius must not make every parent cut to the newest
        // endpoint while ignoring the nearby 3-D path.
        const routeLocality = mode === "attract" ? 1 / (1 + (distanceFromTarget / 12) ** 2) : 1;
        const score = distanceWeight * ageWeight * ageWeight * routeLocality;
        if (score > strongestScore || (score === strongestScore && age < nearestAge)) {
          strongestScore = score;
          nearestDistance = distance;
          nearestX = closestX;
          nearestY = closestY;
          nearestZ = closestZ;
          nearestAge = age;
          nearestSegment = index;
          const segmentLength = Math.sqrt(segmentLengthSq);
          const segmentDuration = end.time - start.time;
          if (segmentLength > 1e-6 && segmentDuration > 1e-6) {
            nearestTangentX = segmentX / segmentLength;
            nearestTangentY = segmentY / segmentLength;
            nearestTangentZ = segmentZ / segmentLength;
            nearestTangentSpeed = Math.min(MURMURATION_MAX_PARENT_SPEED, segmentLength / segmentDuration);
          } else {
            nearestTangentX = 0;
            nearestTangentY = 0;
            nearestTangentZ = 0;
            nearestTangentSpeed = 0;
          }
        }
      }
    }
    // Walk forward along the actual 3-D polyline, including bends and crossings.
    // This invisible look-ahead point supplies direction even on a slow/old trail.
    let leadX = nearestX, leadY = nearestY, leadZ = nearestZ;
    let ahead = 14;
    for (let index = Math.max(1, nearestSegment); index < this.shipTrail.length && ahead > 0; index++) {
      const target = this.shipTrail[index];
      const sx = target.x - leadX, sy = target.y - leadY, sz = target.z - leadZ;
      const length = Math.hypot(sx, sy, sz);
      const fraction = length > 1e-6 ? Math.min(1, ahead / length) : 1;
      leadX += sx * fraction; leadY += sy * fraction; leadZ += sz * fraction;
      ahead -= length;
    }
    return {
      leadX, leadY, leadZ,
      x: nearestX,
      y: nearestY,
      z: nearestZ,
      distance: nearestDistance,
      age: nearestAge,
      tangentX: nearestTangentX,
      tangentY: nearestTangentY,
      tangentZ: nearestTangentZ,
      tangentSpeed: nearestTangentSpeed,
    };
  }

  private getTrailForce(
    x: number,
    y: number,
    z: number,
    nearest: NearestMurmurationTrailPoint | null,
    mode: Exclude<MurmurationPulseMode, null>,
    parent: number,
    influenceRadius: number,
    baseMagnitude: number,
  ): MurmurationTrailFieldResponse {
    if (!nearest || this.trailLengthSeconds <= 0) {
      return {
        force: { x: 0, y: 0, z: 0 },
        proximity: 0,
        followVelocity: { x: 0, y: 0, z: 0 },
        followWeight: 0,
      };
    }
    const { distance } = nearest;
    const distanceFromTarget = mode === "attract"
      ? Math.max(0, distance - MURMURATION_TRAIL_CAPTURE_RADIUS)
      : distance;
    const distanceFalloff = smoothMurmurationFade(distanceFromTarget, influenceRadius, 0);
    const ageFalloff = Math.max(0, 1 - nearest.age / this.trailLengthSeconds);
    const proximity = distanceFalloff * ageFalloff * ageFalloff;
    const magnitude = baseMagnitude * proximity;
    if (magnitude <= 1e-4) {
      return {
        force: { x: 0, y: 0, z: 0 },
        proximity,
        followVelocity: { x: 0, y: 0, z: 0 },
        followWeight: 0,
      };
    }
    const dx = x - nearest.x;
    const dy = y - nearest.y;
    const dz = z - nearest.z;
    const normalLength = Math.hypot(dx, dy, dz);
    const normalX = normalLength > 1e-5 ? dx / normalLength : Math.cos(this.parentPhases[parent]);
    const normalY = normalLength > 1e-5 ? dy / normalLength : Math.sin(this.parentPhases[parent]);
    const normalZ = normalLength > 1e-5 ? dz / normalLength : 0;
    const direction = mode === "attract" ? -Math.min(1, distanceFromTarget / 4) : 1;
    const leadDx = nearest.leadX - x, leadDy = nearest.leadY - y, leadDz = nearest.leadZ - z;
    const leadDistance = Math.hypot(leadDx, leadDy, leadDz);
    const guideSpeed = Math.min(MURMURATION_MAX_PARENT_SPEED, Math.max(14, nearest.tangentSpeed + 8), leadDistance * 3);
    const guideScale = leadDistance > 1e-6 ? guideSpeed / leadDistance : 0;
    return {
      force: {
        x: normalX * magnitude * direction
          + (mode === "attract" ? nearest.tangentX * magnitude * 0.35 : 0),
        y: normalY * magnitude * direction
          + (mode === "attract" ? nearest.tangentY * magnitude * 0.35 : 0),
        z: normalZ * magnitude * direction
          + (mode === "attract" ? nearest.tangentZ * magnitude * 0.35 : 0),
      },
      proximity,
      followVelocity: mode === "attract"
        ? {
          x: leadDx * guideScale,
          y: leadDy * guideScale,
          z: leadDz * guideScale,
        }
        : { x: 0, y: 0, z: 0 },
      followWeight: mode === "attract" ? proximity : 0,
    };
  }

  private distributedHome(parent: number): MurmurationVector {
    const offset = parent * 3;
    const dx = this.parentHomes[offset] - MURMURATION_CENTER.x;
    const dy = this.parentHomes[offset + 1] - MURMURATION_CENTER.y;
    const dz = this.parentHomes[offset + 2] - MURMURATION_CENTER.z;
    const normalizedRadius = Math.hypot(
      dx / MURMURATION_RADII.x,
      dy / MURMURATION_RADII.y,
      dz / MURMURATION_RADII.z,
    );
    if (normalizedRadius < 1e-6) return { ...MURMURATION_CENTER };
    const groupExponent = 100 / this.distribution.groupDistribution;
    const originalEnvelopeRadius = 0.76;
    const groupRadius = originalEnvelopeRadius
      * Math.pow(normalizedRadius / originalEnvelopeRadius, groupExponent);
    const scale = groupRadius / normalizedRadius * this.distribution.swarmSpread / 100;
    return {
      x: MURMURATION_CENTER.x + dx * scale,
      y: MURMURATION_CENTER.y + dy * scale,
      z: MURMURATION_CENTER.z + dz * scale,
    };
  }

  private calculateParentCollisions(): { acceleration: Float32Array; tumble: Float32Array } {
    const acceleration = new Float32Array(this.activeParentCount * 3);
    const tumble = new Float32Array(this.activeParentCount * 3);
    const cells = new Map<string, number[]>();
    const cellCoordinate = (value: number) => Math.floor(value / COLLISION_CELL_SIZE);
    for (let parent = 0; parent < this.activeParentCount; parent += 1) {
      const offset = parent * 3;
      const cx = cellCoordinate(this.parentPositions[offset]);
      const cy = cellCoordinate(this.parentPositions[offset + 1]);
      const cz = cellCoordinate(this.parentPositions[offset + 2]);
      const key = `${cx},${cy},${cz}`;
      const bucket = cells.get(key);
      if (bucket) bucket.push(parent);
      else cells.set(key, [parent]);
    }

    const collisionStrength = this.distribution.collisionStrength / 100;
    if (collisionStrength <= 0) return { acceleration, tumble };
    const radius = 26;
    const radiusSq = radius * radius;
    for (let parent = 0; parent < this.activeParentCount; parent += 1) {
      const offset = parent * 3;
      const x = this.parentPositions[offset];
      const y = this.parentPositions[offset + 1];
      const z = this.parentPositions[offset + 2];
      const cx = cellCoordinate(x);
      const cy = cellCoordinate(y);
      const cz = cellCoordinate(z);
      for (let dz = -1; dz <= 1; dz += 1) {
        for (let dy = -1; dy <= 1; dy += 1) {
          for (let dx = -1; dx <= 1; dx += 1) {
            const bucket = cells.get(`${cx + dx},${cy + dy},${cz + dz}`);
            if (!bucket) continue;
            for (const neighbor of bucket) {
              if (neighbor <= parent) continue;
              const neighborOffset = neighbor * 3;
              let sx = x - this.parentPositions[neighborOffset];
              let sy = y - this.parentPositions[neighborOffset + 1];
              let sz = z - this.parentPositions[neighborOffset + 2];
              let distanceSq = sx * sx + sy * sy + sz * sz;
              if (distanceSq >= radiusSq) continue;
              if (distanceSq < 1e-6) {
                const phase = this.parentPhases[parent] - this.parentPhases[neighbor];
                sx = Math.cos(phase);
                sy = Math.sin(phase * 0.73) * 0.35;
                sz = Math.sin(phase);
                distanceSq = sx * sx + sy * sy + sz * sz;
              }
              const distance = Math.sqrt(distanceSq);
              const nx = sx / distance;
              const ny = sy / distance;
              const nz = sz / distance;
              const overlap = (radius - distance) / radius;
              const push = Math.min(18, overlap * 18) * collisionStrength;
              const relativeVx = this.parentVelocities[offset] - this.parentVelocities[neighborOffset];
              const relativeVy = this.parentVelocities[offset + 1] - this.parentVelocities[neighborOffset + 1];
              const relativeVz = this.parentVelocities[offset + 2] - this.parentVelocities[neighborOffset + 2];
              const tangentX = -nz;
              const tangentY = 0;
              const tangentZ = nx;
              const swirl = Math.min(4, overlap * 3.5) * collisionStrength
                * Math.sign(relativeVx * tangentX + relativeVy * tangentY + relativeVz * tangentZ || (parent % 2 ? 1 : -1));
              const fx = nx * push + tangentX * swirl;
              const fy = ny * push;
              const fz = nz * push + tangentZ * swirl;
              acceleration[offset] += fx;
              acceleration[offset + 1] += fy;
              acceleration[offset + 2] += fz;
              acceleration[neighborOffset] -= fx;
              acceleration[neighborOffset + 1] -= fy;
              acceleration[neighborOffset + 2] -= fz;
              const torqueX = (ny * fz - nz * fy) * 0.035;
              const torqueY = (nz * fx - nx * fz) * 0.035;
              const torqueZ = (nx * fy - ny * fx) * 0.035;
              tumble[offset] += torqueX;
              tumble[offset + 1] += torqueY;
              tumble[offset + 2] += torqueZ;
              tumble[neighborOffset] -= torqueX;
              tumble[neighborOffset + 1] -= torqueY;
              tumble[neighborOffset + 2] -= torqueZ;
            }
          }
        }
      }
    }
    for (let parent = 0; parent < this.activeParentCount; parent += 1) {
      const offset = parent * 3;
      const accelerationLength = Math.hypot(
        acceleration[offset],
        acceleration[offset + 1],
        acceleration[offset + 2],
      );
      if (accelerationLength > 32) {
        const scale = 32 / accelerationLength;
        acceleration[offset] *= scale;
        acceleration[offset + 1] *= scale;
        acceleration[offset + 2] *= scale;
      }
      const tumbleLength = Math.hypot(tumble[offset], tumble[offset + 1], tumble[offset + 2]);
      if (tumbleLength > 8) {
        const scale = 8 / tumbleLength;
        tumble[offset] *= scale;
        tumble[offset + 1] *= scale;
        tumble[offset + 2] *= scale;
      }
    }
    return { acceleration, tumble };
  }

  private initializeParents(): void {
    const random = this.random;
    for (let parent = 0; parent < PARENT_CAPACITY; parent += 1) {
      let x = 0;
      let y = 0;
      let z = 0;
      let radius = 0;
      do {
        const u = random() * 2 - 1;
        const v = random() * 2 - 1;
        const w = random() * 2 - 1;
        radius = Math.hypot(u, v, w);
        if (radius > 1 || radius < 1e-4) continue;
        const inside = Math.cbrt(random()) * 0.76;
        x = MURMURATION_CENTER.x + u / radius * inside * MURMURATION_RADII.x;
        y = MURMURATION_CENTER.y + v / radius * inside * MURMURATION_RADII.y;
        z = MURMURATION_CENTER.z + w / radius * inside * MURMURATION_RADII.z;
        break;
      } while (true);
      writeVector(this.parentHomes, parent, x, y, z);
      writeVector(this.parentPositions, parent, x, y, z);
      this.parentPhases[parent] = random() * Math.PI * 2;
      const shapeKind = random() < 0.72 ? 0 : 1;
      this.parentShapeKinds[parent] = shapeKind;
      this.parentSizes[parent] = 3.5 + random() * 1.25;
      const tint = shapeKind === 0 ? MURMURATION_PARENT_TINTS.cross : MURMURATION_PARENT_TINTS.octahedron;
      const shapeOffset = parent * 3;
      this.parentTints[shapeOffset] = tint[0];
      this.parentTints[shapeOffset + 1] = tint[1];
      this.parentTints[shapeOffset + 2] = tint[2];
      this.parentShapeScales[shapeOffset] = 1;
      this.parentShapeScales[shapeOffset + 1] = 1;
      this.parentShapeScales[shapeOffset + 2] = 1;
      this.parentShapePhases[shapeOffset] = random() * Math.PI * 2;
      this.parentShapePhases[shapeOffset + 1] = random() * Math.PI * 2;
      this.parentShapePhases[shapeOffset + 2] = random() * Math.PI * 2;
    }
  }

  private initializeChildren(): void {
    const random = this.random;
    for (let child = 0; child < MURMURATION_MAX_CHILDREN; child += 1) {
      this.childParent[child] = Math.floor(child / MURMURATION_CHILDREN_PER_PARENT);
      const offset = child * 3;
      const direction = this.randomDirection();
      const clusterRadius = 3.5 + random() * 8.5;
      this.childOffsets[offset] = direction.x * clusterRadius;
      this.childOffsets[offset + 1] = direction.y * clusterRadius;
      this.childOffsets[offset + 2] = direction.z * clusterRadius;
      this.childSizes[child] = 1.2 + random() * 1.25;
      this.childAxisScales[offset] = 0.55 + random() * 1.1;
      this.childAxisScales[offset + 1] = 0.55 + random() * 1.1;
      this.childAxisScales[offset + 2] = 0.55 + random() * 1.1;
      const shapeKind = random() < 0.73 ? 0 : 1;
      this.childShapeKinds[child] = shapeKind;
      const parentTint = shapeKind === 0
        ? MURMURATION_PARENT_TINTS.cross
        : MURMURATION_PARENT_TINTS.octahedron;
      this.childTints[offset] = parentTint[0] * MURMURATION_CHILD_BRIGHTNESS;
      this.childTints[offset + 1] = parentTint[1] * MURMURATION_CHILD_BRIGHTNESS;
      this.childTints[offset + 2] = parentTint[2] * MURMURATION_CHILD_BRIGHTNESS;
      this.childPhases[offset] = random() * Math.PI * 2;
      this.childPhases[offset + 1] = random() * Math.PI * 2;
      this.childPhases[offset + 2] = random() * Math.PI * 2;
    }
  }

  private randomDirection(): MurmurationVector {
    const angle = this.random() * Math.PI * 2;
    const vertical = this.random() * 2 - 1;
    const horizontal = Math.sqrt(Math.max(0, 1 - vertical * vertical));
    return {
      x: horizontal * Math.cos(angle),
      y: vertical,
      z: horizontal * Math.sin(angle),
    };
  }

  private rebuildGrid(resolution: number): void {
    this.gridResolution = clampMurmurationGridResolution(resolution);
    this.flowField = new Float32Array(this.gridResolution ** 3 * 3);
    this.lastGridUpdate = -Infinity;
  }

  private updateGrid(time: number, windStrength: number, thermalStrength: number): void {
    const n = this.gridResolution;
    const wind = Number.isFinite(windStrength) ? Math.min(1, Math.max(0, windStrength / 100)) : 0;
    const thermal = Number.isFinite(thermalStrength) ? Math.min(1, Math.max(0, thermalStrength / 100)) : 0;
    let index = 0;
    for (let zIndex = 0; zIndex < n; zIndex += 1) {
      const z = MURMURATION_CENTER.z - GRID_EXTENTS.z + zIndex / (n - 1) * GRID_EXTENTS.z * 2;
      for (let yIndex = 0; yIndex < n; yIndex += 1) {
        const y = MURMURATION_CENTER.y - GRID_EXTENTS.y + yIndex / (n - 1) * GRID_EXTENTS.y * 2;
        for (let xIndex = 0; xIndex < n; xIndex += 1) {
          const x = MURMURATION_CENTER.x - GRID_EXTENTS.x + xIndex / (n - 1) * GRID_EXTENTS.x * 2;
          const flow = evaluateMurmurationFlow({ x, y, z }, time, wind * 100, thermal * 100);
          this.flowField[index++] = flow.x;
          this.flowField[index++] = flow.y;
          this.flowField[index++] = flow.z;
        }
      }
    }
  }

  private containParent(parent: number, interacting = false): void {
    if (interacting) {
      this.parentReleased[parent] = 1;
      return;
    }
    const offset = parent * 3;
    const dx = (this.parentPositions[offset] - MURMURATION_CENTER.x) / MURMURATION_RADII.x;
    const dy = (this.parentPositions[offset + 1] - MURMURATION_CENTER.y) / MURMURATION_RADII.y;
    const dz = (this.parentPositions[offset + 2] - MURMURATION_CENTER.z) / MURMURATION_RADII.z;
    const radius = Math.hypot(dx, dy, dz);
    if (radius <= 1.18 || radius < 1e-6) {
      this.parentReleased[parent] = 0;
      return;
    }
    // Previously-following parents return under the home spring, never teleport.
    if (this.parentReleased[parent]) return;
    const scale = 1.18 / radius;
    this.parentPositions[offset] = MURMURATION_CENTER.x + dx * scale * MURMURATION_RADII.x;
    this.parentPositions[offset + 1] = MURMURATION_CENTER.y + dy * scale * MURMURATION_RADII.y;
    this.parentPositions[offset + 2] = MURMURATION_CENTER.z + dz * scale * MURMURATION_RADII.z;
    this.parentVelocities[offset] *= 0.35;
    this.parentVelocities[offset + 1] *= 0.35;
    this.parentVelocities[offset + 2] *= 0.35;
  }
}
