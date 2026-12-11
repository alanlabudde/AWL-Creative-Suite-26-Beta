import * as THREE from "three";
import { ImprovedNoise } from "three/addons/math/ImprovedNoise.js";
import { LineMaterial } from "three/addons/lines/LineMaterial.js";
import { LineSegments2 } from "three/addons/lines/LineSegments2.js";
import { LineSegmentsGeometry } from "three/addons/lines/LineSegmentsGeometry.js";
import {
  readFlightPadAxes,
  computeAirSpeed,
  computeFlightAltitude,
  impactWiggleAmplitude,
  mapPausedJoystickLook,
  MAX_STICK_CLIMB,
  NUCLEAR_ACCELERATION_MULTIPLIER,
  ROCKET_ACCELERATION_MULTIPLIER,
  stepEasyFlight,
  type FlyingWorldFlightMode,
  type FlightAltitudeReference,
  type VerticalManeuverDirection,
} from "./flightModels";
import {
  getUltraNuclearAccelerationMultiplier,
  getUltraNuclearSpeedCap,
  MAX_ULTRA_NUCLEAR_LEVEL,
} from "./screenThrottle";
import { giraffeMode } from "../../shared/giraffeMode";
import { createFlightColorTarget, FLIGHT_SKY_DITHER_GLSL, getFlightBlurPrecision } from "./blurColorPipeline";
import type { GiraffeTier } from "../../shared/giraffeMode";
import {
  createCosmodialSkyAssets,
  createCosmodialConstellationSky,
  createNightSkyBackgroundCanvas,
  DEFAULT_NIGHT_SKY_BACKGROUND_COLOR,
  normalizeNightSkyColor,
  DEFAULT_OBSERVER_LOCATION,
  type CelestialObserverLocation,
  type CosmodialSkyAssets,
  type CosmodialConstellationSky,
} from "./cosmodialSky";
import {
  CelestialSession, computeAstronomicalSunlight, getCelestialSnapshot,
  resolveMoonPreview, resolveSunPreview, starSnapshotKey,
  type CelestialSnapshot, type SunPreset,
} from "./celestialModel";
import { CelestialRenderer } from "./celestialRenderer";
import { MoonHud } from "./moonHud";
import { normalizeMoonSize, readMoonSize, saveMoonSize } from "./moonAppearance";
import { normalizeReflectionBrightness, readReflectionBrightness, saveReflectionBrightness } from "./reflectionBrightness";
import {
  MURMURATION_CENTER,
  MURMURATION_RADII,
  RiverMurmurationSimulation,
  smoothMurmurationFade,
} from "./riverMurmuration";
import type { MurmurationDistributionSettings, MurmurationPulseMode } from "./riverMurmuration";
import { RiverMurmurationRenderer } from "./riverMurmurationRenderer";
import { suiteAudio } from "@/audio/engine/suiteAudioEngine";
import {
  createConstellationOverlay,
  createFlightHudReadout,
  createGroundTargetMarker,
  drawFlightHudReadout,
  placeFlightHudReadout,
  placeGroundTargetMarker,
  type FlightHudReadout,
} from "./flightHud";

export type FlyingWorldCameraMode = "chase" | "ride";
export type FlyingWorldFloorMode = "checker" | "image" | "solid";
export type FlyingWorldTerrainSource = "procedural" | "island-home" | "island-home-expanded";
export type FlyingWorldSkyMode = "panorama" | "photo";
export type FlyingWorldXrayGroundMode = "monochrome" | "grid";
export type { FlyingWorldFlightMode } from "./flightModels";

const ISLAND_HOME_GRID_WIDTH = 257;
const ISLAND_HOME_TERRAIN_SPAN = 12000;
const ISLAND_HOME_HEIGHT_SCALE = 0.1;
const ISLAND_HOME_DEM_URL = new URL("./terrain-data/island-home-dem.i16.bin", import.meta.url).href;
const ISLAND_HOME_HYDRO_URL = new URL("./terrain-data/island-home-hydro.json", import.meta.url).href;
const EXPANDED_ISLAND_HOME_GRID_WIDTH = 437;
const EXPANDED_ISLAND_HOME_TERRAIN_SPAN = 60000;
const EXPANDED_ISLAND_HOME_DEM_URL = new URL(
  "./terrain-data/expanded-island-home-mesh-dem.i16.bin",
  import.meta.url,
).href;
const EXPANDED_ISLAND_HOME_HYDRO_URL = new URL(
  "./terrain-data/expanded-island-home-hydro.json",
  import.meta.url,
).href;
const EXPANDED_ISLAND_HOME_OUTER_EDGE = 10_200;
const EXPANDED_ISLAND_HOME_TERRAIN_SEGMENTS = 436;

interface IslandHomeHydroData {
  width: number;
  height: number;
  spanMeters: number;
  heightScaleMeters: number;
  baseElevationMeters: number;
  waterSurfaceRelativeMeters: number;
  waterRings: number[][][];
}

interface IslandHomeTerrainData {
  heights: Float32Array;
  hydro: IslandHomeHydroData;
}

interface ExpandedWaterFeature {
  id: number;
  name: string;
  type: string;
  areaSqKm: number;
  polygons: number[][][][];
}

interface ExpandedIslandHomeHydroData {
  baseElevationMeters: number;
  innerSpanMeters: number;
  outerSpanMeters: number;
  meshGridWidth: number;
  meshHeightScaleMeters: number;
  terrainGridCoordinatesMeters: number[];
  innerWaterFeatures: ExpandedWaterFeature[];
  outerWaterFeatures: ExpandedWaterFeature[];
}

interface ExpandedIslandHomeTerrainData {
  meshHeights: Float32Array;
  hydro: ExpandedIslandHomeHydroData;
}

let islandHomeTerrainDataPromise: Promise<IslandHomeTerrainData> | null = null;
let expandedIslandHomeTerrainDataPromise: Promise<ExpandedIslandHomeTerrainData> | null = null;

function loadIslandHomeTerrainData(): Promise<IslandHomeTerrainData> {
  if (islandHomeTerrainDataPromise) return islandHomeTerrainDataPromise;
  islandHomeTerrainDataPromise = (async () => {
    const [demResponse, hydroResponse] = await Promise.all([
      fetch(ISLAND_HOME_DEM_URL),
      fetch(ISLAND_HOME_HYDRO_URL),
    ]);
    if (!demResponse.ok || !hydroResponse.ok) {
      throw new Error("The Island Home terrain sample could not be loaded.");
    }

    const [demBuffer, hydro] = await Promise.all([
      demResponse.arrayBuffer(),
      hydroResponse.json() as Promise<IslandHomeHydroData>,
    ]);
    const expectedSamples = ISLAND_HOME_GRID_WIDTH * ISLAND_HOME_GRID_WIDTH;
    if (demBuffer.byteLength !== expectedSamples * 2
      || hydro.width !== ISLAND_HOME_GRID_WIDTH
      || hydro.height !== ISLAND_HOME_GRID_WIDTH
      || hydro.spanMeters !== ISLAND_HOME_TERRAIN_SPAN
      || !Number.isFinite(hydro.baseElevationMeters)
      || !Array.isArray(hydro.waterRings)
      || hydro.waterRings.length === 0) {
      throw new Error("The Island Home terrain sample has invalid dimensions.");
    }

    const view = new DataView(demBuffer);
    const heights = new Float32Array(expectedSamples);
    for (let index = 0; index < expectedSamples; index += 1) {
      heights[index] = view.getInt16(index * 2, true) * hydro.heightScaleMeters;
    }
    return { heights, hydro };
  })().catch(error => {
    islandHomeTerrainDataPromise = null;
    throw error;
  });
  return islandHomeTerrainDataPromise;
}

function loadExpandedIslandHomeTerrainData(): Promise<ExpandedIslandHomeTerrainData> {
  if (expandedIslandHomeTerrainDataPromise) return expandedIslandHomeTerrainDataPromise;
  expandedIslandHomeTerrainDataPromise = (async () => {
    const [demResponse, hydroResponse] = await Promise.all([
      fetch(EXPANDED_ISLAND_HOME_DEM_URL),
      fetch(EXPANDED_ISLAND_HOME_HYDRO_URL),
    ]);
    if (!demResponse.ok || !hydroResponse.ok) {
      throw new Error("The expanded Island Home map could not be loaded.");
    }
    const [demBuffer, hydro] = await Promise.all([
      demResponse.arrayBuffer(),
      hydroResponse.json() as Promise<ExpandedIslandHomeHydroData>,
    ]);
    const expectedSamples = EXPANDED_ISLAND_HOME_GRID_WIDTH ** 2;
    if (demBuffer.byteLength !== expectedSamples * 2
      || hydro.meshGridWidth !== EXPANDED_ISLAND_HOME_GRID_WIDTH
      || hydro.outerSpanMeters !== EXPANDED_ISLAND_HOME_TERRAIN_SPAN
      || hydro.innerSpanMeters !== ISLAND_HOME_TERRAIN_SPAN
      || !Number.isFinite(hydro.baseElevationMeters)
      || !Number.isFinite(hydro.meshHeightScaleMeters)
      || !Array.isArray(hydro.terrainGridCoordinatesMeters)
      || hydro.terrainGridCoordinatesMeters.length !== EXPANDED_ISLAND_HOME_GRID_WIDTH
      || !Array.isArray(hydro.innerWaterFeatures)
      || !Array.isArray(hydro.outerWaterFeatures)) {
      throw new Error("The expanded Island Home map has invalid dimensions or origin.");
    }

    const view = new DataView(demBuffer);
    const meshHeights = new Float32Array(expectedSamples);
    for (let index = 0; index < expectedSamples; index += 1) {
      meshHeights[index] = view.getInt16(index * 2, true) * hydro.meshHeightScaleMeters;
    }
    return { meshHeights, hydro };
  })().catch(error => {
    expandedIslandHomeTerrainDataPromise = null;
    throw error;
  });
  return expandedIslandHomeTerrainDataPromise;
}

function createExpandedWaterGeometry(
  hydro: ExpandedIslandHomeHydroData,
): THREE.BufferGeometry {
  const positions: number[] = [];
  const indices: number[] = [];

  const appendFeatures = (features: ExpandedWaterFeature[]) => {
    for (const feature of features) {
      for (const polygon of feature.polygons) {
        const rawRings = polygon.map(ring => {
          const openRing = ring.length > 1
            && ring[0][0] === ring[ring.length - 1][0]
            && ring[0][1] === ring[ring.length - 1][1]
            ? ring.slice(0, -1)
            : ring;
          return openRing;
        });
        const contour = rawRings[0];
        const holeRings = rawRings.slice(1).filter(ring => ring.length >= 3);
        if (!contour || contour.length < 3) continue;
        const contour2d = contour.map(point => new THREE.Vector2(point[0], point[1]));
        const holes2d = holeRings.map(ring => ring.map(point => new THREE.Vector2(point[0], point[1])));
        const faces = THREE.ShapeUtils.triangulateShape(contour2d, holes2d);
        const baseVertex = positions.length / 3;
        for (const ring of [contour, ...holeRings]) {
          for (const point of ring) {
            positions.push(point[0], point[2], point[1]);
          }
        }
        for (const face of faces) {
          indices.push(baseVertex + face[0], baseVertex + face[1], baseVertex + face[2]);
        }
      }
    }
  };
  appendFeatures(hydro.innerWaterFeatures);
  appendFeatures(hydro.outerWaterFeatures);
  if (positions.length === 0 || indices.length === 0) {
    throw new Error("The expanded Island Home water polygons are empty.");
  }

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
  geometry.setIndex(new THREE.BufferAttribute(Uint32Array.from(indices), 1));
  geometry.computeVertexNormals();
  geometry.translate(0, 0.035, 0);
  geometry.computeBoundingSphere();
  return geometry;
}

function createExpandedIslandHomeTerrainGeometry(data: ExpandedIslandHomeTerrainData): {
  geometry: THREE.BufferGeometry;
  xCoordinates: Float32Array;
  zCoordinates: Float32Array;
} {
  const axis = Float32Array.from(data.hydro.terrainGridCoordinatesMeters);
  const side = axis.length;
  if (side !== EXPANDED_ISLAND_HOME_GRID_WIDTH || data.meshHeights.length !== side * side) {
    throw new Error("The expanded terrain mesh samples do not match their coordinate grid.");
  }
  const segments = side - 1;
  const outerHalf = EXPANDED_ISLAND_HOME_TERRAIN_SPAN / 2;
  const positions = new Float32Array(side * side * 3);
  const uvs = new Float32Array(side * side * 2);
  const indices = new Uint32Array(segments * segments * 6);
  let vertex = 0;
  for (let row = 0; row < side; row += 1) {
    const z = axis[row];
    for (let column = 0; column < side; column += 1) {
      const x = axis[column];
      positions[vertex * 3] = x;
      positions[vertex * 3 + 1] = data.meshHeights[vertex];
      positions[vertex * 3 + 2] = z;
      uvs[vertex * 2] = (x + outerHalf) / GROUND_SIZE;
      uvs[vertex * 2 + 1] = (outerHalf - z) / GROUND_SIZE;
      vertex += 1;
    }
  }

  let index = 0;
  for (let row = 0; row < segments; row += 1) {
    for (let column = 0; column < segments; column += 1) {
      const a = row * side + column;
      const b = a + 1;
      const c = a + side;
      const d = c + 1;
      indices[index++] = a;
      indices[index++] = c;
      indices[index++] = b;
      indices[index++] = b;
      indices[index++] = c;
      indices[index++] = d;
    }
  }

  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.BufferAttribute(positions, 3));
  geometry.setAttribute("uv", new THREE.BufferAttribute(uvs, 2));
  geometry.setIndex(new THREE.BufferAttribute(indices, 1));
  geometry.computeVertexNormals();
  geometry.computeBoundingSphere();
  return { geometry, xCoordinates: axis, zCoordinates: axis };
}

function locateTerrainCoordinate(
  coordinates: Float32Array,
  value: number,
): { index: number; fraction: number } {
  let low = 0;
  let high = coordinates.length - 1;
  while (high - low > 1) {
    const middle = Math.floor((low + high) / 2);
    if (coordinates[middle] <= value) low = middle;
    else high = middle;
  }
  const span = coordinates[high] - coordinates[low];
  return {
    index: low,
    fraction: span > 0 ? THREE.MathUtils.clamp((value - coordinates[low]) / span, 0, 1) : 0,
  };
}

function terrainCoordinateSpacing(coordinates: Float32Array, value: number): number {
  const location = locateTerrainCoordinate(coordinates, value);
  return coordinates[location.index + 1] - coordinates[location.index];
}

function createExpandedTerrainColliderArrays(
  geometry: THREE.BufferGeometry,
  axis: Float32Array,
): { vertices: Float32Array; indices: Uint32Array } {
  const position = geometry.getAttribute("position");
  const selected = Array.from({ length: axis.length }, (_, index) => index)
    .filter(index => Math.abs(axis[index]) <= EXPANDED_ISLAND_HOME_OUTER_EDGE || index % 2 === 0
      || index === axis.length - 1);
  const side = selected.length;
  const vertices = new Float32Array(side * side * 3);
  const sourceSide = axis.length;
  let vertex = 0;
  for (const row of selected) {
    for (const column of selected) {
      const sourceIndex = row * sourceSide + column;
      vertices[vertex * 3] = position.getX(sourceIndex);
      vertices[vertex * 3 + 1] = position.getY(sourceIndex);
      vertices[vertex * 3 + 2] = position.getZ(sourceIndex);
      vertex += 1;
    }
  }

  const indices = new Uint32Array((side - 1) * (side - 1) * 6);
  let index = 0;
  for (let row = 0; row < side - 1; row += 1) {
    for (let column = 0; column < side - 1; column += 1) {
      const a = row * side + column;
      const b = a + 1;
      const c = a + side;
      const d = c + 1;
      indices[index++] = a;
      indices[index++] = c;
      indices[index++] = b;
      indices[index++] = b;
      indices[index++] = c;
      indices[index++] = d;
    }
  }
  return { vertices, indices };
}

function createIslandHomeTerrainGeometry(data: IslandHomeTerrainData): THREE.BufferGeometry {
  const { heights } = data;
  const side = ISLAND_HOME_GRID_WIDTH;
  const segments = side - 1;
  const half = ISLAND_HOME_TERRAIN_SPAN / 2;
  const geometry = new THREE.BufferGeometry();
  const positions = new Float32Array(side * side * 3);
  const uvs = new Float32Array(side * side * 2);
  const indices = new Uint32Array(segments * segments * 6);

  let vertex = 0;
  for (let row = 0; row < side; row += 1) {
    const sourceRow = side - row - 1;
    const v = row / segments;
    const z = v * ISLAND_HOME_TERRAIN_SPAN - half;
    for (let column = 0; column < side; column += 1) {
      const u = column / segments;
      const x = u * ISLAND_HOME_TERRAIN_SPAN - half;
      positions[vertex * 3] = x;
      positions[vertex * 3 + 1] = heights[sourceRow * side + column];
      positions[vertex * 3 + 2] = z;
      uvs[vertex * 2] = u * TERRAIN_REPEAT_SCALE;
      uvs[vertex * 2 + 1] = v * TERRAIN_REPEAT_SCALE;
      vertex += 1;
    }
  }

  let index = 0;
  for (let row = 0; row < segments; row += 1) {
    for (let column = 0; column < segments; column += 1) {
      const a = row * side + column;
      const b = a + 1;
      const c = a + side;
      const d = c + 1;
      indices[index++] = a;
      indices[index++] = c;
      indices[index++] = b;
      indices[index++] = b;
      indices[index++] = c;
      indices[index++] = d;
    }
  }

  geometry.setAttribute("position", new THREE.BufferAttribute(positions, 3));
  geometry.setAttribute("uv", new THREE.BufferAttribute(uvs, 2));
  geometry.setIndex(new THREE.BufferAttribute(indices, 1));
  geometry.computeVertexNormals();
  geometry.computeBoundingSphere();
  return geometry;
}

function createIslandHomeWaterGeometry(hydro: IslandHomeHydroData): THREE.BufferGeometry {
  const rings = hydro.waterRings;
  const makePath = (points: number[][], path: THREE.Path) => {
    const openRing = points.length > 1 ? points.slice(0, -1) : points;
    if (openRing.length < 3) return false;
    path.moveTo(openRing[0][0], -openRing[0][1]);
    for (let index = 1; index < openRing.length; index += 1) {
      path.lineTo(openRing[index][0], -openRing[index][1]);
    }
    path.closePath();
    return true;
  };

  const shape = new THREE.Shape();
  if (!makePath(rings[0], shape)) {
    throw new Error("The Island Home water outline is empty.");
  }
  for (const ring of rings.slice(1)) {
    const hole = new THREE.Path();
    if (makePath(ring, hole)) shape.holes.push(hole);
  }

  const geometry = new THREE.ShapeGeometry(shape);
  geometry.rotateX(-Math.PI / 2);
  geometry.translate(0, hydro.waterSurfaceRelativeMeters + 0.035, 0);
  geometry.computeVertexNormals();
  geometry.computeBoundingSphere();
  return geometry;
}

export interface FlyingWorldSettings {
  flightMode: FlyingWorldFlightMode;
  thrust: number;
  rocketMode: boolean;
  nuclearMode: boolean;
  ultraNuclearLevel: number;
  rocketMotionBlurEnabled: boolean;
  magnetEnabled: boolean;
  magnetStrength: number;
  xrayEnabled: boolean;
  xrayBlurStrength: number;
  xrayFocusDistance: number;
  xrayFocusRange: number;
  xrayDofEnabled: boolean;
  xrayBlurTone: number;
  xrayWireBrightness: number;
  xrayWireColor: string;
  xrayWireWidth: number;
  xraySkyOpacity: number;
  xrayGroundMode: FlyingWorldXrayGroundMode;
  xrayGroundOpacity: number;
  xrayGroundGridSpacing: number;
  xrayWindEnabled: boolean;
  xrayDepthOpacityEnabled: boolean;
  xrayDepthNear: number;
  xrayDepthFar: number;
  xrayNearOpacity: number;
  xrayFarOpacity: number;
  xrayDepthTintEnabled: boolean;
  xrayNearTintColor: string;
  xrayFarTintColor: string;
  xrayDepthTintStrength: number;
  laserEnabled: boolean;
  fogAmount: number;
  sunAzimuth: number;
  sunElevation: number;
  sunIntensity: number;
  sunColor: string;
  objectShadows: boolean;
  collisionWiggleEnabled: boolean;
  collisionAudioEnabled: boolean;
  collisionWiggleStrength: number;
  tailWiggleStrength: number;
  collisionWiggleRecovery: number;
  collisionWiggleGround: boolean;
  collisionWiggleObjects: boolean;
  rideImpactRipple: boolean;
  objectImpactRipples: boolean;
  windStrength: number;
  thermalStrength: number;
  rudder: number;
  elevator: number;
  cameraMode: FlyingWorldCameraMode;
  paused: boolean;
}

export interface FlyingWorldTelemetry {
  altitude: number;
  altitudeReference: FlightAltitudeReference;
  airspeed: number;
  windSpeed: number;
  headingDegrees: number;
}

export interface WindSample {
  x: number;
  y: number;
  z: number;
}

export function sampleWindVector(
  position: { x: number; y: number; z: number },
  time: number,
  windStrength: number,
  thermalStrength: number,
): WindSample {
  const wind = THREE.MathUtils.clamp(windStrength, 0, 100) / 100;
  const thermal = THREE.MathUtils.clamp(thermalStrength, 0, 100) / 100;
  const dx = position.x - 14;
  const dz = position.z - 13;
  const thermalCore = Math.exp(-((dx * dx + dz * dz) / 150));
  const thermalFade = Math.exp(-Math.max(0, position.y) / 90);
  return {
    x: wind * (2.1 + Math.sin(position.z * 0.16 + time * 0.42) * 1.15),
    y: thermal * 5.2 * thermalCore * thermalFade
      + wind * Math.sin(position.x * 0.12 + time * 0.3) * 0.18,
    z: wind * (0.65 + Math.cos(position.x * 0.13 - time * 0.31) * 0.72),
  };
}

type RapierApi = typeof import("@dimforge/rapier3d-compat");

type MovingBody = {
  body: import("@dimforge/rapier3d-compat").RigidBody;
  mesh: THREE.Object3D;
  startPosition: THREE.Vector3;
  startRotation: THREE.Quaternion;
};

type ImpactWiggleUniformSet = {
  amplitude: { value: number };
  age: { value: number };
};

type SurfaceRippleUniformSet = {
  amplitude: { value: number };
  age: { value: number };
  origin: { value: THREE.Vector3 };
};

type ConvexFacePlane = {
  normal: THREE.Vector3;
  offset: number;
};

type XrayAppearanceUniforms = {
  depthNear: { value: number };
  depthFar: { value: number };
  opacityEnabled: { value: number };
  nearOpacity: { value: number };
  farOpacity: { value: number };
  tintEnabled: { value: number };
  tintStrength: { value: number };
  nearTint: { value: THREE.Color };
  farTint: { value: THREE.Color };
  wireBrightness: { value: number };
};

type GroundXrayUniforms = {
  enabled: { value: number };
  mode: { value: number };
  opacity: { value: number };
  gridSpacing: { value: number };
  lineWidth: { value: number };
  wireColor: { value: THREE.Color };
  wireBrightness: { value: number };
};

type RiverTintUniforms = {
  enabled: { value: number };
  color: { value: THREE.Color };
  opacity: { value: number };
};

type CollisionRippleTarget = {
  mesh: THREE.Mesh;
  body: import("@dimforge/rapier3d-compat").RigidBody;
  uniforms: SurfaceRippleUniformSet[];
  localRadius: number;
  syncFromPhysics: boolean;
  startedAt: number;
  strength: number;
};

function installImpactWiggle(material: THREE.Material): ImpactWiggleUniformSet {
  const uniforms: ImpactWiggleUniformSet = {
    amplitude: { value: 0 },
    age: { value: 0 },
  };
  material.onBeforeCompile = shader => {
    shader.uniforms.uImpactAmplitude = uniforms.amplitude;
    shader.uniforms.uImpactAge = uniforms.age;
    shader.vertexShader = shader.vertexShader.replace(
      "#include <common>",
      "#include <common>\nuniform float uImpactAmplitude;\nuniform float uImpactAge;",
    );
    shader.vertexShader = shader.vertexShader.replace(
      "#include <begin_vertex>",
      `#include <begin_vertex>
        float impactWaveA = sin(uImpactAge * 46.0 + dot(position, vec3(3.1, 2.3, 4.7)));
        float impactWaveB = sin(uImpactAge * 31.0 + dot(position, vec3(-2.4, 4.1, 1.6)));
        vec3 impactRadial = normalize(position + vec3(0.0001));
        transformed += impactRadial * impactWaveA * uImpactAmplitude * 0.42;
        transformed += vec3(impactWaveB, impactWaveA, -impactWaveB) * uImpactAmplitude * 0.08;`,
    );
  };
  material.customProgramCacheKey = () => "flying-world-impact-wiggle-v1";
  material.userData.fwImpactWiggleUniforms = uniforms;
  material.needsUpdate = true;
  return uniforms;
}

function installSurfaceRipple(material: THREE.Material): SurfaceRippleUniformSet {
  const uniforms: SurfaceRippleUniformSet = {
    amplitude: { value: 0 },
    age: { value: 0 },
    origin: { value: new THREE.Vector3() },
  };
  material.onBeforeCompile = shader => {
    shader.uniforms.uSurfaceRippleAmplitude = uniforms.amplitude;
    shader.uniforms.uSurfaceRippleAge = uniforms.age;
    shader.uniforms.uSurfaceRippleOrigin = uniforms.origin;
    shader.vertexShader = shader.vertexShader.replace(
      "#include <common>",
      "#include <common>\nuniform float uSurfaceRippleAmplitude;\nuniform float uSurfaceRippleAge;\nuniform vec3 uSurfaceRippleOrigin;",
    );
    shader.vertexShader = shader.vertexShader.replace(
      "#include <begin_vertex>",
      `#include <begin_vertex>
        float rippleDistance = distance(position, uSurfaceRippleOrigin);
        float rippleFront = uSurfaceRippleAge * 3.4;
        float rippleBand = exp(-pow((rippleDistance - rippleFront) * 13.0, 2.0));
        float rippleFade = exp(-uSurfaceRippleAge * 2.4);
        transformed += normal * rippleBand * rippleFade * uSurfaceRippleAmplitude * 0.16;`,
    );
  };
  material.customProgramCacheKey = () => "flying-world-surface-impact-ripple-v1";
  material.needsUpdate = true;
  return uniforms;
}

function installXrayLineAppearance(
  material: LineMaterial,
  appearance: XrayAppearanceUniforms,
  impact: ImpactWiggleUniformSet,
): void {
  material.onBeforeCompile = shader => {
    Object.assign(shader.uniforms, {
      uXrayDepthNear: appearance.depthNear,
      uXrayDepthFar: appearance.depthFar,
      uXrayDepthOpacityEnabled: appearance.opacityEnabled,
      uXrayNearOpacity: appearance.nearOpacity,
      uXrayFarOpacity: appearance.farOpacity,
      uXrayDepthTintEnabled: appearance.tintEnabled,
      uXrayDepthTintStrength: appearance.tintStrength,
      uXrayNearTint: appearance.nearTint,
      uXrayFarTint: appearance.farTint,
      uXrayWireBrightness: appearance.wireBrightness,
      uXrayImpactAmplitude: impact.amplitude,
      uXrayImpactAge: impact.age,
    });
    shader.vertexShader = shader.vertexShader
      .replace(
        "#include <common>",
        `#include <common>
uniform float uXrayImpactAmplitude;
uniform float uXrayImpactAge;
varying float vXrayViewDepth;`,
      )
      .replace(
        "vec4 end = modelViewMatrix * vec4( instanceEnd, 1.0 );",
        `vec4 end = modelViewMatrix * vec4( instanceEnd, 1.0 );
float xrayImpactWaveA = sin(uXrayImpactAge * 46.0 + dot(instanceStart, vec3(3.1, 2.3, 4.7)));
float xrayImpactWaveB = sin(uXrayImpactAge * 31.0 + dot(instanceEnd, vec3(-2.4, 4.1, 1.6)));
start.xyz += normalize(instanceStart + vec3(0.0001)) * xrayImpactWaveA * uXrayImpactAmplitude * 0.035;
end.xyz += normalize(instanceEnd + vec3(0.0001)) * xrayImpactWaveB * uXrayImpactAmplitude * 0.035;
`,
      );
    shader.vertexShader = shader.vertexShader.replace(
      "vec4 mvPosition = ( position.y < 0.5 ) ? start : end; // this is an approximation",
      `vec4 mvPosition = ( position.y < 0.5 ) ? start : end; // this is an approximation
vXrayViewDepth = -mvPosition.z;`,
    );
    shader.fragmentShader = shader.fragmentShader
      .replace(
        "#include <common>",
        `#include <common>
varying float vXrayViewDepth;
uniform float uXrayDepthNear;
uniform float uXrayDepthFar;
uniform float uXrayDepthOpacityEnabled;
uniform float uXrayNearOpacity;
uniform float uXrayFarOpacity;
uniform float uXrayDepthTintEnabled;
uniform float uXrayDepthTintStrength;
uniform vec3 uXrayNearTint;
uniform vec3 uXrayFarTint;
uniform float uXrayWireBrightness;`,
      )
      .replace(
        "#include <color_fragment>",
        `#include <color_fragment>
float xrayDepthT = clamp(
  (vXrayViewDepth - uXrayDepthNear) / max(uXrayDepthFar - uXrayDepthNear, 0.001),
  0.0,
  1.0
);
xrayDepthT = xrayDepthT * xrayDepthT * (3.0 - 2.0 * xrayDepthT);
float xrayDepthOpacity = mix(uXrayNearOpacity, uXrayFarOpacity, xrayDepthT);
alpha *= mix(1.0, xrayDepthOpacity, uXrayDepthOpacityEnabled);
diffuseColor.a = alpha;
vec3 xrayDepthTint = mix(uXrayNearTint, uXrayFarTint, xrayDepthT);
diffuseColor.rgb = mix(
  diffuseColor.rgb,
  xrayDepthTint,
  uXrayDepthTintEnabled * uXrayDepthTintStrength
);
diffuseColor.rgb *= uXrayWireBrightness;`,
      );
    shader.fragmentShader = shader.fragmentShader.replace(
      "gl_FragColor = vec4( diffuseColor.rgb, alpha );",
      "if (alpha < 0.002) discard;\ngl_FragColor = vec4( diffuseColor.rgb, alpha );",
    );
  };
  material.customProgramCacheKey = () => "flying-world-xray-line-appearance-v2";
  material.needsUpdate = true;
}

function installGroundXrayShader(
  material: THREE.MeshStandardMaterial,
  uniforms: GroundXrayUniforms,
  tintOverlay?: RiverTintUniforms,
): void {
  material.onBeforeCompile = shader => {
    Object.assign(shader.uniforms, {
      uFwXrayEnabled: uniforms.enabled,
      uFwXrayMode: uniforms.mode,
      uFwXrayOpacity: uniforms.opacity,
      uFwXrayGridSpacing: uniforms.gridSpacing,
      uFwXrayLineWidth: uniforms.lineWidth,
      uFwXrayWireColor: uniforms.wireColor,
      uFwXrayWireBrightness: uniforms.wireBrightness,
    });
    if (tintOverlay) {
      Object.assign(shader.uniforms, {
        uFwRiverTintEnabled: tintOverlay.enabled,
        uFwRiverTintColor: tintOverlay.color,
        uFwRiverTintOpacity: tintOverlay.opacity,
      });
    }
    shader.vertexShader = shader.vertexShader
      .replace("#include <common>", "#include <common>\nvarying vec3 vFwGroundWorld;")
      .replace(
        "#include <begin_vertex>",
        `#include <begin_vertex>
vFwGroundWorld = (modelMatrix * vec4(transformed, 1.0)).xyz;`,
      );
    shader.fragmentShader = shader.fragmentShader
      .replace(
        "#include <common>",
        `#include <common>
varying vec3 vFwGroundWorld;
uniform float uFwXrayEnabled;
uniform float uFwXrayMode;
uniform float uFwXrayOpacity;
uniform float uFwXrayGridSpacing;
uniform float uFwXrayLineWidth;
uniform vec3 uFwXrayWireColor;
uniform float uFwXrayWireBrightness;
${tintOverlay ? "uniform float uFwRiverTintEnabled;\nuniform vec3 uFwRiverTintColor;\nuniform float uFwRiverTintOpacity;" : ""}`,
      )
      .replace(
        "#include <map_fragment>",
        `#include <map_fragment>
if (uFwXrayEnabled > 0.5 && uFwXrayMode < 0.5) {
  float xrayLuminance = dot(diffuseColor.rgb, vec3(0.2126, 0.7152, 0.0722));
  vec3 invertedMint = uFwXrayWireColor * (1.0 - clamp(xrayLuminance, 0.0, 1.0));
  diffuseColor.rgb = invertedMint * uFwXrayWireBrightness;
  diffuseColor.a *= uFwXrayOpacity;
}`,
      )
      .replace(
        "#include <emissivemap_fragment>",
        `#include <emissivemap_fragment>
if (uFwXrayEnabled > 0.5 && uFwXrayMode > 0.5) {
  float gridSpacing = max(uFwXrayGridSpacing, 0.1);
  vec2 gridUv = vFwGroundWorld.xz / gridSpacing;
  vec2 pixelWidth = max(fwidth(gridUv), vec2(0.00001));
  vec2 gridDistance = abs(fract(gridUv - 0.5) - 0.5) / pixelWidth;
  float nearestGridLine = min(gridDistance.x, gridDistance.y);
  float gridLine = 1.0 - smoothstep(uFwXrayLineWidth, uFwXrayLineWidth + 1.0, nearestGridLine);
  float cameraDistance = length(vFwGroundWorld.xz - cameraPosition.xz);
  float horizonFade = 1.0 - smoothstep(1000.0, 2500.0, cameraDistance);
  diffuseColor.rgb = mix(diffuseColor.rgb, diffuseColor.rgb * 0.16, clamp(uFwXrayOpacity, 0.0, 1.0));
  totalEmissiveRadiance += uFwXrayWireColor
    * gridLine
    * horizonFade
    * uFwXrayOpacity
    * uFwXrayWireBrightness;
  diffuseColor.a *= uFwXrayOpacity;
}`,
      );
    shader.fragmentShader = shader.fragmentShader.replace(
      "#include <opaque_fragment>",
      `#include <opaque_fragment>
if (uFwXrayEnabled > 0.5 && uFwXrayMode < 0.5) {
  gl_FragColor.rgb = diffuseColor.rgb;
}
${tintOverlay ? `if (uFwXrayEnabled < 0.5 && uFwRiverTintEnabled > 0.5) {
  gl_FragColor.rgb = mix(gl_FragColor.rgb, uFwRiverTintColor, clamp(uFwRiverTintOpacity, 0.0, 1.0));
}` : ""}`,
    );
  };
  material.customProgramCacheKey = () => tintOverlay
    ? "flying-world-ground-xray-v1-river-tint"
    : "flying-world-ground-xray-v1";
  material.needsUpdate = true;
}

const FIXED_STEP = 1 / 60;
const MAX_PHYSICS_STEPS_PER_FRAME = 5;
const HIGH_SPEED_RELEASE_SCALE = 0.997;
const ROCKET_MAX_SPEED = 48;
const ROCKET_EXPERIMENTAL_MULTIPLIER = 2.2;
const ROCKET_EASY_DRAG = 0.28;
const ROCKET_EXPERIMENTAL_DRAG = 0.08;
const NUCLEAR_MAX_SPEED = 144;
const NUCLEAR_EXPERIMENTAL_MULTIPLIER = ROCKET_EXPERIMENTAL_MULTIPLIER * 2;
const NUCLEAR_EASY_DRAG = ROCKET_EASY_DRAG * 0.5;
const NUCLEAR_EXPERIMENTAL_DRAG = ROCKET_EXPERIMENTAL_DRAG * 0.5;
const NUCLEAR_MOTION_BLUR_GAIN = 1.65;
const ROCKET_RENDER_SCALE = 0.5;
const MAGNET_INFLUENCE_RADIUS = 64;
const MAGNET_MAX_ACCELERATION = 8;
const CGD_DETAIL_ENTER_DISTANCE = 36;
const CGD_DETAIL_EXIT_DISTANCE = 46;
const MAX_IMAGE_SIZE = 25 * 1024 * 1024;
const NIGHT_SKY_TIME_BUCKET_MS = 10 * 60 * 1000;
const COSMODIAL_STAR_GLOW_SCALE = 6;
const COSMODIAL_STAR_GLOW_FALLOFF = 9;
const COSMODIAL_STAR_GLOW_BRIGHTNESS = 2;
const GROUND_SIZE = 200_000;
const GROUND_HALF_EXTENT = GROUND_SIZE / 2;
const GROUND_REPEAT_SCALE = GROUND_SIZE / 1200;
const TERRAIN_SIZE = 12_000;
const TERRAIN_SEGMENTS = 192;
const TERRAIN_REPEAT_SCALE = TERRAIN_SIZE / GROUND_SIZE;
const TERRAIN_MIN_SPACING_PERCENT = 25;
const TERRAIN_MAX_SPACING_PERCENT = 200;
const TERRAIN_DEFAULT_SPACING_PERCENT = 100;
const TERRAIN_MAX_DEPTH = 300;
const UP = new THREE.Vector3(0, 1, 0);
const LOCAL_PITCH_AXIS = new THREE.Vector3(1, 0, 0);

function createCosmodialStarPointMaterial(
  starSizeConstants: CosmodialSkyAssets["starSizeConstants"],
  maxPointSize: number,
): THREE.ShaderMaterial {
  return new THREE.ShaderMaterial({
    uniforms: {
      uZoom: { value: 1 },
      uDpr: { value: 1 },
      uMaxPointSize: { value: maxPointSize },
      uSkyFade: { value: 0.18 },
      uBaseRadius: { value: starSizeConstants.STAR_BASE_R },
      uMagnitudeShrink: { value: starSizeConstants.STAR_MAG_SHRINK },
      uMaxRadius: { value: starSizeConstants.STAR_MAX_R },
      uMinRadius: { value: starSizeConstants.STAR_MIN_R },
      uDimExponent: { value: starSizeConstants.STAR_DIM_EXP },
      uGlowScale: { value: COSMODIAL_STAR_GLOW_SCALE },
      uGlowFalloff: { value: COSMODIAL_STAR_GLOW_FALLOFF },
      uGlowBrightness: { value: COSMODIAL_STAR_GLOW_BRIGHTNESS },
    },
    vertexShader: `
      attribute vec3 starColor;
      attribute float starMagnitude;
      attribute float starAlphaScale;

      uniform float uZoom;
      uniform float uDpr;
      uniform float uMaxPointSize;
      uniform float uSkyFade;
      uniform float uBaseRadius;
      uniform float uMagnitudeShrink;
      uniform float uMaxRadius;
      uniform float uMinRadius;
      uniform float uDimExponent;
      uniform float uGlowScale;

      varying vec3 vColor;
      varying float vAlpha;

      void main() {
        vec4 viewPosition = modelViewMatrix * vec4(position, 1.0);
        gl_Position = projectionMatrix * viewPosition;

        float radius = uBaseRadius * pow(uMagnitudeShrink, starMagnitude) * uZoom;
        radius = min(radius, uMaxRadius * uZoom);
        float magnitudeAlpha = 1.0;
        if (radius < uMinRadius) {
          magnitudeAlpha = clamp(pow(radius / uMinRadius, uDimExponent), 0.0, 1.0);
          radius = uMinRadius;
        }

        vColor = starColor;
        vAlpha = magnitudeAlpha * starAlphaScale * uSkyFade;
        gl_PointSize = min(radius * 2.0 * uGlowScale * uDpr, uMaxPointSize);
      }
    `,
    fragmentShader: `
      uniform float uGlowFalloff;
      uniform float uGlowBrightness;

      varying vec3 vColor;
      varying float vAlpha;

      void main() {
        float distanceFromCenter = length(gl_PointCoord - vec2(0.5)) * 2.0;
        float glow = pow(clamp(1.0 - distanceFromCenter, 0.0, 1.0), uGlowFalloff);
        float alpha = glow * vAlpha;
        if (alpha <= 0.003) discard;

        gl_FragColor = vec4(vColor * uGlowBrightness, alpha);
        #include <colorspace_fragment>
      }
    `,
    transparent: true,
    blending: THREE.AdditiveBlending,
    depthTest: true,
    depthWrite: false,
    toneMapped: false,
  });
}
const FORWARD = new THREE.Vector3(0, 0, 1);
const LASER_MAX_DISTANCE = 1200;
const EASY_VISUAL_PITCH_LIMIT = THREE.MathUtils.degToRad(34);
const VERTICAL_MANEUVER_PITCH = THREE.MathUtils.degToRad(82);
const LOVE_MORSE_LETTERS = [".-..", "---", "...-", "."];
const MORSE_UNIT_SECONDS = 0.12;
const MORSE_DOT_TRAVEL_SPEED = 220;
const MORSE_MIN_TRAVEL_SECONDS = 0.35;

const LOVE_MORSE_SCHEDULE = (() => {
  const emissionTimes: number[] = [];
  const marks: { start: number; end: number }[] = [];
  let cursorUnits = 0;
  LOVE_MORSE_LETTERS.forEach((letter, letterIndex) => {
    letter.split("").forEach((mark, markIndex) => {
      const markUnits = mark === "." ? 1 : 3;
      marks.push({
        start: cursorUnits * MORSE_UNIT_SECONDS,
        end: (cursorUnits + markUnits) * MORSE_UNIT_SECONDS,
      });
      for (let unit = 0; unit < markUnits; unit += 1) {
        emissionTimes.push((cursorUnits + unit) * MORSE_UNIT_SECONDS);
      }
      cursorUnits += markUnits;
      if (markIndex < letter.length - 1) cursorUnits += 1;
    });
    if (letterIndex < LOVE_MORSE_LETTERS.length - 1) cursorUnits += 3;
  });
  cursorUnits += 7;
  return {
    emissionTimes,
    marks,
    cycleSeconds: cursorUnits * MORSE_UNIT_SECONDS,
  };
})();

const rocketPostVertexShader = `
  varying vec2 vUv;
  void main() {
    vUv = uv;
    gl_Position = vec4(position.xy, 0.0, 1.0);
  }
`;

const rocketTrailFragmentShader = `
  uniform sampler2D tCurrent;
  uniform sampler2D tPrevious;
  uniform sampler2D tDepth;
  uniform sampler2D tSceneDepth;
  uniform float strength;
  uniform float motionBlurGain;
  uniform float dofStrength;
  uniform float focusDistance;
  uniform float focusRange;
  uniform float blurTone;
  uniform float skyXrayOpacity;
  uniform vec3 xrayWireColor;
  uniform float cameraNear;
  uniform float cameraFar;
  uniform vec2 inverseResolution;
  uniform float impactRippleStrength;
  uniform float impactRippleAge;
  varying vec2 vUv;

  void main() {
    vec4 center = texture2D(tCurrent, vUv);
    vec4 focused = center;
    float sceneDepth = texture2D(tDepth, vUv).x;
    if (dofStrength > 0.001) {
      float distanceToCamera = cameraNear * cameraFar
        / max(cameraFar - sceneDepth * (cameraFar - cameraNear), 0.0001);
      float defocus = clamp(
        max(0.0, abs(distanceToCamera - focusDistance) - focusRange * 0.5) / max(focusRange * 0.5, 1.0),
        0.0,
        1.0
      );
      if (defocus > 0.001) {
        float blurAmount = defocus * dofStrength;
        float radius = clamp(blurAmount * 6.0, 0.0, 30.0);
        vec2 dx = vec2(inverseResolution.x * radius, 0.0);
        vec2 dy = vec2(0.0, inverseResolution.y * radius);
        vec2 diagonalA = vec2(dx.x, dy.y);
        vec2 diagonalB = vec2(dx.x, -dy.y);
        vec4 blur = center * 2.0;
        blur += texture2D(tCurrent, vUv + dx);
        blur += texture2D(tCurrent, vUv - dx);
        blur += texture2D(tCurrent, vUv + dy);
        blur += texture2D(tCurrent, vUv - dy);
        blur += texture2D(tCurrent, vUv + diagonalA);
        blur += texture2D(tCurrent, vUv - diagonalA);
        blur += texture2D(tCurrent, vUv + diagonalB);
        blur += texture2D(tCurrent, vUv - diagonalB);
        vec4 blurredColor = blur / 10.0;
        float tone = clamp(blurTone, -1.0, 1.0);
        if (tone > 0.001) {
          blurredColor.rgb *= 1.0 + tone * 1.8;
        } else if (tone < -0.001) {
          blurredColor.rgb *= 1.0 + tone;
        }
        focused = mix(center, blurredColor, clamp(blurAmount * 0.65, 0.0, 0.92));
      }
    }

    vec4 result = focused;
    if (strength > 0.001) {
      vec2 motionRadial = vUv - vec2(0.5);
      float motionRadius = length(motionRadial);
      vec2 motionDirection = motionRadial / max(motionRadius, 0.0001);
      float blurGain = clamp(motionBlurGain, 1.0, 2.0);
      float spread = strength * blurGain * 0.018 * smoothstep(0.0, 0.78, motionRadius);
      vec4 spatialSum = focused * 2.0;
      float spatialWeight = 2.0;
      for (int sampleIndex = 1; sampleIndex <= 4; sampleIndex++) {
        float t = float(sampleIndex) / 4.0;
        float weight = 1.0 - t * 0.35;
        vec2 sampleUv = clamp(vUv - motionDirection * spread * t, vec2(0.001), vec2(0.999));
        spatialSum += texture2D(tCurrent, sampleUv) * weight;
        spatialWeight += weight;
      }
      vec4 spatialBlur = spatialSum / spatialWeight;
      vec4 previous = texture2D(tPrevious, vUv);
      result = mix(spatialBlur, previous, clamp(strength * 0.58 * blurGain, 0.0, 0.9));
    }

    if (impactRippleStrength > 0.001) {
      float aspect = inverseResolution.y / max(inverseResolution.x, 0.0001);
      vec2 radialPixels = (vUv - vec2(0.5)) * vec2(aspect, 1.0);
      float radius = length(radialPixels);
      vec2 directionPixels = radialPixels / max(radius, 0.0001);
      float ringFront = 0.04 + impactRippleAge * 0.62;
      float wavePhase = (radius - ringFront) * 190.0;
      float envelope = exp(-impactRippleAge * 1.2) * impactRippleStrength;
      float ringField = exp(-pow((radius - ringFront) / 0.11, 2.0)) * envelope;
      float wave = sin(wavePhase) * ringField;
      vec2 directionUv = vec2(directionPixels.x / max(aspect, 0.0001), directionPixels.y);
      vec2 rippleUv = clamp(
        vUv + directionUv * inverseResolution * wave * 8.0,
        vec2(0.001),
        vec2(0.999)
      );
      vec4 refracted = texture2D(tCurrent, rippleUv);
      float ringCrest = pow(max(0.0, cos(wavePhase)), 8.0) * ringField;
      result = mix(result, refracted, min(0.82, abs(wave) * 0.88));
      result.rgb = mix(result.rgb, result.rgb * 1.12, ringCrest * 0.5);
    }
    if (skyXrayOpacity >= 0.0 && texture2D(tSceneDepth, vUv).x >= 1.0) {
      float skyLuminance = dot(result.rgb, vec3(0.2126, 0.7152, 0.0722));
      vec3 invertedMonochrome = xrayWireColor * (1.0 - clamp(skyLuminance, 0.0, 1.0));
      result.rgb = mix(vec3(0.008, 0.018, 0.026), invertedMonochrome, clamp(skyXrayOpacity, 0.0, 1.0));
    }
    gl_FragColor = result;
  }
`;

const rocketPresentFragmentShader = `
  uniform sampler2D tBlurredScene;
  uniform sampler2D tSharpStars;
  uniform sampler2D tSharpHud;
  uniform sampler2D tWorldDepth;
  uniform float uSharpStarsEnabled;
  uniform float uSharpHudEnabled;
  uniform vec2 uWorldDepthTexel;
  varying vec2 vUv;

  void main() {
    vec4 result = texture2D(tBlurredScene, vUv);
    if (uSharpStarsEnabled > 0.5) {
      vec4 sharpStars = texture2D(tSharpStars, vUv);
      if (sharpStars.a > 0.003) {
        vec2 xStep = vec2(uWorldDepthTexel.x, 0.0);
        vec2 yStep = vec2(0.0, uWorldDepthTexel.y);
        // The star overlay is full-resolution, while scene depth is half-resolution.
        // Requiring its neighborhood to be clear keeps stars off foreground silhouettes.
        float nearestSceneDepth = texture2D(tWorldDepth, vUv).x;
        nearestSceneDepth = min(nearestSceneDepth, texture2D(tWorldDepth, vUv + xStep).x);
        nearestSceneDepth = min(nearestSceneDepth, texture2D(tWorldDepth, vUv - xStep).x);
        nearestSceneDepth = min(nearestSceneDepth, texture2D(tWorldDepth, vUv + yStep).x);
        nearestSceneDepth = min(nearestSceneDepth, texture2D(tWorldDepth, vUv - yStep).x);
        nearestSceneDepth = min(nearestSceneDepth, texture2D(tWorldDepth, vUv + xStep + yStep).x);
        nearestSceneDepth = min(nearestSceneDepth, texture2D(tWorldDepth, vUv + xStep - yStep).x);
        nearestSceneDepth = min(nearestSceneDepth, texture2D(tWorldDepth, vUv - xStep + yStep).x);
        nearestSceneDepth = min(nearestSceneDepth, texture2D(tWorldDepth, vUv - xStep - yStep).x);
        float visibleSky = step(0.999999, nearestSceneDepth);
        result.rgb += sharpStars.rgb * visibleSky;
      }
    }
    if (uSharpHudEnabled > 0.5) {
      vec4 sharpHud = texture2D(tSharpHud, vUv);
      result.rgb = sharpHud.rgb + result.rgb * (1.0 - sharpHud.a);
    }
    gl_FragColor = result;
    #include <colorspace_fragment>
    ${FLIGHT_SKY_DITHER_GLSL}
  }
`;

function smoothstep01(value: number): number {
  const t = THREE.MathUtils.clamp(value, 0, 1);
  return t * t * (3 - 2 * t);
}

function createRocketRenderTarget(depthBuffer: boolean): THREE.WebGLRenderTarget {
  const target = new THREE.WebGLRenderTarget(1, 1, {
    minFilter: THREE.LinearFilter,
    magFilter: THREE.LinearFilter,
    format: THREE.RGBAFormat,
    depthBuffer,
    stencilBuffer: false,
  });
  if (depthBuffer) {
    target.depthTexture = new THREE.DepthTexture(1, 1, THREE.UnsignedIntType);
    target.depthTexture.format = THREE.DepthFormat;
  }
  return target;
}

function createDistantGroundGeometry(innerSize = TERRAIN_SIZE): THREE.BufferGeometry {
  const geometry = new THREE.BufferGeometry();
  const outer = GROUND_HALF_EXTENT;
  const inner = innerSize / 2;
  const rectangles: Array<[number, number, number, number]> = [
    [-outer, -inner, -outer, outer],
    [inner, outer, -outer, outer],
    [-inner, inner, -outer, -inner],
    [-inner, inner, inner, outer],
  ];
  const positions: number[] = [];
  const uvs: number[] = [];
  const indices: number[] = [];
  rectangles.forEach(([minX, maxX, minZ, maxZ], rectangleIndex) => {
    const base = rectangleIndex * 4;
    positions.push(
      minX, 0, minZ,
      maxX, 0, minZ,
      minX, 0, maxZ,
      maxX, 0, maxZ,
    );
    uvs.push(
      (minX + outer) / GROUND_SIZE, (outer - minZ) / GROUND_SIZE,
      (maxX + outer) / GROUND_SIZE, (outer - minZ) / GROUND_SIZE,
      (minX + outer) / GROUND_SIZE, (outer - maxZ) / GROUND_SIZE,
      (maxX + outer) / GROUND_SIZE, (outer - maxZ) / GROUND_SIZE,
    );
    indices.push(base, base + 2, base + 1, base + 1, base + 2, base + 3);
  });
  geometry.setAttribute("position", new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute("uv", new THREE.Float32BufferAttribute(uvs, 2));
  geometry.setIndex(indices);
  geometry.computeVertexNormals();
  geometry.computeBoundingSphere();
  return geometry;
}

function createFullGroundGeometry(): THREE.BufferGeometry {
  const half = GROUND_HALF_EXTENT;
  const positions = new Float32Array([
    -half, 0, -half,
    half, 0, -half,
    -half, 0, half,
    half, 0, half,
  ]);
  const uvs = new Float32Array([
    0, 1,
    1, 1,
    0, 0,
    1, 0,
  ]);
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute("position", new THREE.BufferAttribute(positions, 3));
  geometry.setAttribute("uv", new THREE.BufferAttribute(uvs, 2));
  geometry.setIndex([0, 2, 1, 1, 2, 3]);
  geometry.computeVertexNormals();
  geometry.computeBoundingSphere();
  return geometry;
}

function createTerrainGeometry(depth: number, roundness: number, spacingPercent: number): THREE.BufferGeometry {
  const geometry = new THREE.BufferGeometry();
  const side = TERRAIN_SEGMENTS + 1;
  const vertexCount = side * side;
  const positions = new Float32Array(vertexCount * 3);
  const uvs = new Float32Array(vertexCount * 2);
  const indices = new Uint32Array(TERRAIN_SEGMENTS * TERRAIN_SEGMENTS * 6);
  const noise = new ImprovedNoise();
  const half = TERRAIN_SIZE / 2;
  const roundness01 = THREE.MathUtils.clamp(roundness, 0, 100) / 100;
  const spacingScale = THREE.MathUtils.clamp(
    spacingPercent,
    TERRAIN_MIN_SPACING_PERCENT,
    TERRAIN_MAX_SPACING_PERCENT,
  ) / TERRAIN_DEFAULT_SPACING_PERCENT;
  const frequencyScale = 1 / spacingScale;
  const threshold = THREE.MathUtils.lerp(0.36, 0.08, roundness01);
  const exponent = THREE.MathUtils.lerp(2.2, 0.82, roundness01);

  let vertex = 0;
  for (let row = 0; row <= TERRAIN_SEGMENTS; row += 1) {
    const v = row / TERRAIN_SEGMENTS;
    const z = v * TERRAIN_SIZE - half;
    for (let column = 0; column <= TERRAIN_SEGMENTS; column += 1) {
      const u = column / TERRAIN_SEGMENTS;
      const x = u * TERRAIN_SIZE - half;
      const broad = (noise.noise(x * 0.00062 * frequencyScale + 31.7, 8.4, z * 0.00062 * frequencyScale - 15.2) + 1) * 0.5;
      const detail = (noise.noise(x * 0.00135 * frequencyScale - 54.1, 27.3, z * 0.00135 * frequencyScale + 63.8) + 1) * 0.5;
      const field = broad * 0.78 + detail * 0.22;
      const shaped = THREE.MathUtils.clamp((field - threshold) / (1 - threshold), 0, 1);
      const centerFade = smoothstep01((Math.hypot(x, z) - 45) / 180);
      const edgeDistance = Math.min(x + half, half - x, z + half, half - z);
      const edgeFade = smoothstep01(edgeDistance / 700);
      const height = depth * Math.pow(shaped, exponent) * centerFade * edgeFade;

      positions[vertex * 3] = x;
      positions[vertex * 3 + 1] = height;
      positions[vertex * 3 + 2] = z;
      uvs[vertex * 2] = u * TERRAIN_REPEAT_SCALE;
      uvs[vertex * 2 + 1] = v * TERRAIN_REPEAT_SCALE;
      vertex += 1;
    }
  }

  let index = 0;
  for (let row = 0; row < TERRAIN_SEGMENTS; row += 1) {
    for (let column = 0; column < TERRAIN_SEGMENTS; column += 1) {
      const a = row * side + column;
      const b = a + 1;
      const c = a + side;
      const d = c + 1;
      indices[index++] = a;
      indices[index++] = c;
      indices[index++] = b;
      indices[index++] = b;
      indices[index++] = c;
      indices[index++] = d;
    }
  }

  geometry.setAttribute("position", new THREE.BufferAttribute(positions, 3));
  geometry.setAttribute("uv", new THREE.BufferAttribute(uvs, 2));
  geometry.setIndex(new THREE.BufferAttribute(indices, 1));
  geometry.computeVertexNormals();
  geometry.computeBoundingSphere();
  return geometry;
}

function makeDefaultSkyTexture(): THREE.CanvasTexture {
  const canvas = document.createElement("canvas");
  canvas.width = 1024;
  canvas.height = 512;
  const context = canvas.getContext("2d");
  if (!context) throw new Error("Could not create the default sky image.");

  const sky = context.createLinearGradient(0, 0, 0, canvas.height);
  sky.addColorStop(0, "#315f89");
  sky.addColorStop(0.34, "#79b3c8");
  sky.addColorStop(0.58, "#d4c8aa");
  sky.addColorStop(0.76, "#d99665");
  sky.addColorStop(1, "#344d59");
  context.fillStyle = sky;
  context.fillRect(0, 0, canvas.width, canvas.height);

  let seed = 41027;
  const random = () => {
    seed = (seed * 16807) % 2147483647;
    return (seed - 1) / 2147483646;
  };
  context.save();
  context.filter = "blur(18px)";
  for (let cloud = 0; cloud < 34; cloud += 1) {
    const x = random() * canvas.width;
    const y = 96 + random() * 246;
    const rx = 30 + random() * 112;
    const ry = 13 + random() * 36;
    context.fillStyle = `rgba(250, 250, 244, ${0.11 + random() * 0.23})`;
    context.beginPath();
    context.ellipse(x, y, rx, ry, (random() - 0.5) * 0.18, 0, Math.PI * 2);
    context.fill();
    if (x < rx) {
      context.beginPath();
      context.ellipse(x + canvas.width, y, rx, ry, 0, 0, Math.PI * 2);
      context.fill();
    } else if (x + rx > canvas.width) {
      context.beginPath();
      context.ellipse(x - canvas.width, y, rx, ry, 0, 0, Math.PI * 2);
      context.fill();
    }
  }
  context.restore();

  const texture = new THREE.CanvasTexture(canvas);
  texture.mapping = THREE.EquirectangularReflectionMapping;
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.needsUpdate = true;
  return texture;
}

function makeLaserHitTexture(): THREE.CanvasTexture {
  const canvas = document.createElement("canvas");
  canvas.width = 64;
  canvas.height = 64;
  const context = canvas.getContext("2d");
  if (!context) throw new Error("Could not create the laser impact marker.");
  const glow = context.createRadialGradient(32, 32, 1, 32, 32, 32);
  glow.addColorStop(0, "rgba(255,255,255,1)");
  glow.addColorStop(0.11, "rgba(255,255,255,1)");
  glow.addColorStop(0.3, "rgba(255,104,190,.84)");
  glow.addColorStop(0.62, "rgba(255,54,158,.34)");
  glow.addColorStop(1, "rgba(255,54,158,0)");
  context.fillStyle = glow;
  context.fillRect(0, 0, 64, 64);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.needsUpdate = true;
  return texture;
}

function makeCheckerTexture(): THREE.CanvasTexture {
  const canvas = document.createElement("canvas");
  canvas.width = 256;
  canvas.height = 256;
  const context = canvas.getContext("2d");
  if (!context) throw new Error("Could not create the ground checkerboard.");
  const size = 128;
  context.fillStyle = "#d7d4c4";
  context.fillRect(0, 0, size, size);
  context.fillRect(size, size, size, size);
  context.fillStyle = "#718a88";
  context.fillRect(size, 0, size, size);
  context.fillRect(0, size, size, size);
  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.wrapS = THREE.RepeatWrapping;
  texture.wrapT = THREE.RepeatWrapping;
  texture.anisotropy = 8;
  texture.needsUpdate = true;
  return texture;
}

type TailWindWiggleUniforms = {
  time: { value: number };
  amount: { value: number };
  wind: { value: number };
  rudder: { value: number };
  elevator: { value: number };
};

function createBirdWingFinGeometry(angle: number): THREE.ExtrudeGeometry {
  const raggedEdgePoints: Array<[number, number]> = [
    [1.68, -1.24],
    [1.49, -1.1],
    [1.31, -1.29],
    [1.11, -1.14],
    [0.94, -1.3],
    [0.76, -1.12],
    [0.57, -1.2],
    [0.41, -0.84],
    [0.22, -0.58],
  ];
  const edgeDistance = (x: number, y: number): number => {
    let closest = Number.POSITIVE_INFINITY;
    for (let index = 0; index < raggedEdgePoints.length - 1; index += 1) {
      const [startX, startY] = raggedEdgePoints[index];
      const [endX, endY] = raggedEdgePoints[index + 1];
      const deltaX = endX - startX;
      const deltaY = endY - startY;
      const segmentLengthSquared = deltaX * deltaX + deltaY * deltaY;
      const projection = THREE.MathUtils.clamp(
        ((x - startX) * deltaX + (y - startY) * deltaY) / segmentLengthSquared,
        0,
        1,
      );
      const distance = Math.hypot(x - (startX + deltaX * projection), y - (startY + deltaY * projection));
      closest = Math.min(closest, distance);
    }
    return closest;
  };
  const outline = new THREE.Shape();
  outline.moveTo(0.08, 0.25);
  outline.lineTo(0.34, 0.28);
  outline.lineTo(0.72, 0.17);
  outline.lineTo(1.16, -0.08);
  outline.lineTo(1.56, -0.42);
  outline.quadraticCurveTo(1.82, -0.63, 1.9, -0.94);
  outline.quadraticCurveTo(1.88, -1.13, 1.68, -1.24);
  outline.lineTo(1.49, -1.1);
  outline.lineTo(1.31, -1.29);
  outline.lineTo(1.11, -1.14);
  outline.lineTo(0.94, -1.3);
  outline.lineTo(0.76, -1.12);
  outline.lineTo(0.57, -1.2);
  outline.lineTo(0.41, -0.84);
  outline.lineTo(0.22, -0.58);
  outline.closePath();

  const geometry = new THREE.ExtrudeGeometry(outline, {
    depth: 0.008,
    bevelEnabled: false,
    curveSegments: 2,
    steps: 1,
  });
  const position = geometry.getAttribute("position");
  const cosine = Math.cos(angle);
  const sine = Math.sin(angle);
  const wiggleWeights = new Float32Array(position.count);
  const wigglePhases = new Float32Array(position.count);
  const wiggleDirections = new Float32Array(position.count * 3);
  for (let index = 0; index < position.count; index += 1) {
    const radial = position.getX(index);
    const longitudinal = position.getY(index);
    const thickness = position.getZ(index);
    const distanceToRaggedEdge = edgeDistance(radial, longitudinal);
    wiggleWeights[index] = 1 - THREE.MathUtils.smoothstep(distanceToRaggedEdge, 0.008, 0.14);
    wigglePhases[index] = angle + radial * 1.8 + longitudinal * 1.3;
    wiggleDirections[index * 3] = sine;
    wiggleDirections[index * 3 + 1] = -cosine;
    wiggleDirections[index * 3 + 2] = 0;
    position.setXYZ(
      index,
      radial * cosine + thickness * sine,
      radial * sine - thickness * cosine,
      longitudinal,
    );
  }
  position.needsUpdate = true;
  geometry.setAttribute("aTailWiggleWeight", new THREE.BufferAttribute(wiggleWeights, 1));
  geometry.setAttribute("aTailWigglePhase", new THREE.BufferAttribute(wigglePhases, 1));
  geometry.setAttribute("aTailWiggleDirection", new THREE.BufferAttribute(wiggleDirections, 3));
  geometry.computeVertexNormals();
  geometry.computeBoundingSphere();
  return geometry;
}

function installTailWindWiggle(material: THREE.MeshStandardMaterial): TailWindWiggleUniforms {
  const uniforms: TailWindWiggleUniforms = {
    time: { value: 0 },
    amount: { value: 0 },
    wind: { value: 0 },
    rudder: { value: 0 },
    elevator: { value: 0 },
  };
  material.onBeforeCompile = shader => {
    shader.uniforms.uTailWindTime = uniforms.time;
    shader.uniforms.uTailWiggleAmount = uniforms.amount;
    shader.uniforms.uTailWindStrength = uniforms.wind;
    shader.uniforms.uTailRudder = uniforms.rudder;
    shader.uniforms.uTailElevator = uniforms.elevator;
    shader.vertexShader = shader.vertexShader.replace(
      "#include <common>",
      `#include <common>
      attribute float aTailWiggleWeight;
      attribute float aTailWigglePhase;
      attribute vec3 aTailWiggleDirection;
      uniform float uTailWindTime;
      uniform float uTailWiggleAmount;
      uniform float uTailWindStrength;
      uniform float uTailRudder;
      uniform float uTailElevator;`,
    );
    shader.vertexShader = shader.vertexShader.replace(
      "#include <begin_vertex>",
      `#include <begin_vertex>
      float tailFlutter = sin(uTailWindTime * 7.6 + aTailWigglePhase)
        * (0.28 + uTailWindStrength * 0.24)
        * uTailWiggleAmount * aTailWiggleWeight;
      float tailControlDeflection = (
        aTailWiggleDirection.x * uTailRudder
        + aTailWiggleDirection.y * uTailElevator
      ) * 0.22 * uTailWiggleAmount * aTailWiggleWeight;
      transformed += aTailWiggleDirection * (tailFlutter + tailControlDeflection);`,
    );
  };
  material.customProgramCacheKey = () => "flying-world-ragged-tail-wind-v1";
  return uniforms;
}

function makeArrowInstanceGeometry(): {
  stem: THREE.CylinderGeometry;
  head: THREE.ConeGeometry;
} {
  const stem = new THREE.CylinderGeometry(0.012, 0.022, 1, 6, 1, true);
  const head = new THREE.ConeGeometry(0.068, 0.18, 7);
  return { stem, head };
}

export class FlyingWorldEngine {
  readonly scene: THREE.Scene;
  readonly camera: THREE.PerspectiveCamera;
  readonly renderer: THREE.WebGLRenderer;

  private readonly container: HTMLElement;
  private readonly onTelemetry?: (telemetry: FlyingWorldTelemetry) => void;
  private readonly rocketSceneTarget: THREE.WebGLRenderTarget;
  private readonly sharpNightSkyTarget: THREE.WebGLRenderTarget;
  private readonly sharpHudTarget: THREE.WebGLRenderTarget;
  private readonly sharpNightSkyScene = new THREE.Scene();
  private readonly sharpHudScene = new THREE.Scene();
  private readonly xrayDepthTarget: THREE.WebGLRenderTarget;
  private readonly rocketHistoryTargets: [THREE.WebGLRenderTarget, THREE.WebGLRenderTarget];
  private readonly rocketPostScene = new THREE.Scene();
  private readonly rocketPostCamera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  private readonly rocketTrailMaterial: THREE.ShaderMaterial;
  private readonly rocketPresentMaterial: THREE.ShaderMaterial;
  private readonly rocketPostQuad: THREE.Mesh<THREE.PlaneGeometry, THREE.ShaderMaterial>;
  private readonly rocketBufferSize = new THREE.Vector2();
  private readonly fallbackSky: THREE.CanvasTexture;
  private readonly fallbackNightSkyBackground: THREE.CanvasTexture;
  private readonly keyLight: THREE.DirectionalLight;
  private readonly ground: THREE.Mesh<THREE.BufferGeometry, THREE.MeshStandardMaterial>;
  private readonly terrainMaterial: THREE.MeshStandardMaterial;
  private readonly terrainMesh: THREE.Mesh<THREE.BufferGeometry, THREE.MeshStandardMaterial>;
  private readonly groundChecker: THREE.CanvasTexture;
  private readonly windStemInstances: THREE.InstancedMesh;
  private readonly windHeadInstances: THREE.InstancedMesh;
  private readonly murmurationSimulation: RiverMurmurationSimulation;
  private readonly murmurationRenderer: RiverMurmurationRenderer;
  private readonly windArrowMaterial: THREE.MeshBasicMaterial;
  private readonly laserGroup: THREE.Group;
  private readonly laserGeometry: LineSegmentsGeometry;
  private readonly laserGlow: LineSegments2;
  private readonly laserCore: LineSegments2;
  private readonly laserPulseGeometry: THREE.BufferGeometry;
  private readonly laserPulseMaterial: THREE.ShaderMaterial;
  private readonly laserPulsePoints: THREE.Points<THREE.BufferGeometry, THREE.ShaderMaterial>;
  private readonly laserPulsePositions = new Float32Array(LOVE_MORSE_SCHEDULE.emissionTimes.length * 3);
  private readonly laserPulseOpacities = new Float32Array(LOVE_MORSE_SCHEDULE.emissionTimes.length);
  private readonly laserPulseSizes = new Float32Array(LOVE_MORSE_SCHEDULE.emissionTimes.length);
  private readonly laserHitTexture: THREE.CanvasTexture;
  private readonly laserHitMarker: THREE.Sprite;
  private readonly thermalColumn: THREE.Mesh;
  private readonly thermalRing: THREE.Mesh;
  private readonly skyPhotoPlane: THREE.Mesh<THREE.PlaneGeometry, THREE.MeshBasicMaterial>;
  private readonly balloonVisual: THREE.Group;
  private readonly tailAssembly: THREE.Group;
  private readonly tailBeaconMaterial: THREE.MeshStandardMaterial;
  private readonly tailBeaconHaloMaterial: THREE.MeshBasicMaterial;
  private readonly tailStrobeMaterial: THREE.MeshBasicMaterial;
  private readonly tailBeaconLight: THREE.PointLight;
  private readonly tailStrobeLight: THREE.PointLight;
  private readonly balloonMurmurationOutline: THREE.Mesh<THREE.LatheGeometry, THREE.MeshBasicMaterial>;
  private readonly tailWindWiggleUniforms: TailWindWiggleUniforms;
  private readonly balloonBodyMaterial: THREE.MeshStandardMaterial;
  private readonly balloonHullGeometry: THREE.LatheGeometry;
  private readonly impactWiggleUniforms: ImpactWiggleUniformSet[] = [];
  private cgdLandmark: THREE.Group | null = null;
  private cgdLandmarkSurface: THREE.Mesh | null = null;
  private readonly movingBodies: MovingBody[] = [];
  private readonly collisionRippleTargets = new Map<number, CollisionRippleTarget>();
  private readonly activeCollisionRipples = new Set<CollisionRippleTarget>();
  private readonly xrayEdgeOverlays = new WeakMap<THREE.Mesh, LineSegments2>();
  private readonly xrayLineOverlays: LineSegments2[] = [];
  private readonly xrayMaterialVisibility = new WeakMap<THREE.Material, boolean>();
  private readonly heldNumpadKeys = new Set<string>();
  private readonly temporaryVector = new THREE.Vector3();
  private readonly temporaryVector2 = new THREE.Vector3();
  private readonly cameraForwardScratch = new THREE.Vector3();
  private readonly cameraUpScratch = new THREE.Vector3();
  private readonly cameraWorldUpScratch = new THREE.Vector3();
  private readonly cameraPreviousUpScratch = new THREE.Vector3();
  private readonly cameraRightScratch = new THREE.Vector3();
  private readonly cameraBaseQuaternion = new THREE.Quaternion();
  private readonly pausedLookQuaternion = new THREE.Quaternion();
  private readonly pausedLookEuler = new THREE.Euler(0, 0, 0, "YXZ");
  private cameraBaseOrientationReady = false;
  private pausedLookYaw = 0;
  private pausedLookPitch = 0;
  private readonly verticalManeuverHeadingScratch = new THREE.Vector3();
  private readonly verticalManeuverForwardScratch = new THREE.Vector3();
  private readonly hudLandmarkPositionScratch = new THREE.Vector3();
  private readonly hudSwarmPositionScratch = new THREE.Vector3();
  private readonly verticalManeuverTargetOrientation = new THREE.Quaternion();
  private readonly verticalManeuverPitchOrientation = new THREE.Quaternion();
  private readonly verticalManeuverReturnOrientation = new THREE.Quaternion();
  private readonly laserDirectionScratch = new THREE.Vector3();
  private readonly terrainRecoveryNormal = new THREE.Vector3();
  private readonly cgdRecoveryNormal = new THREE.Vector3();
  private readonly temporaryEuler = new THREE.Euler();
  private readonly visualPitchQuaternion = new THREE.Quaternion();
  private readonly tailWorldOrientation = new THREE.Quaternion();
  private readonly inverseShipOrientation = new THREE.Quaternion();
  private tailOrientationInitialized = false;
  private readonly laserRaycaster = new THREE.Raycaster();
  private readonly laserRayTargets: THREE.Object3D[] = [];
  private readonly laserActiveTargets: THREE.Object3D[] = [];
  private readonly laserIntersections: THREE.Intersection[] = [];
  private readonly windPositionScratch = new THREE.Vector3();
  private readonly windDirectionScratch = new THREE.Vector3();
  private readonly windColorScratch = new THREE.Color();
  private readonly temporaryQuaternion = new THREE.Quaternion();
  private readonly dummyObject = new THREE.Object3D();
  private readonly xrayAppearanceUniforms: XrayAppearanceUniforms = {
    depthNear: { value: 8 },
    depthFar: { value: 800 },
    opacityEnabled: { value: 0 },
    nearOpacity: { value: 1 },
    farOpacity: { value: 0.35 },
    tintEnabled: { value: 0 },
    tintStrength: { value: 0.5 },
    nearTint: { value: new THREE.Color("#bbfff0") },
    farTint: { value: new THREE.Color("#23434b") },
    wireBrightness: { value: 1 },
  };
  private readonly groundXrayUniforms: GroundXrayUniforms = {
    enabled: { value: 0 },
    mode: { value: 0 },
    opacity: { value: 0.3 },
    gridSpacing: { value: 18 },
    lineWidth: { value: 2 },
    wireColor: { value: new THREE.Color("#bbfff0") },
    wireBrightness: { value: 1 },
  };
  private readonly riverTintUniforms: RiverTintUniforms = {
    enabled: { value: 1 },
    color: { value: new THREE.Color("#72c98b") },
    opacity: { value: 0.3 },
  };

  private rapier: RapierApi | null = null;
  private world: import("@dimforge/rapier3d-compat").World | null = null;
  private eventQueue: import("@dimforge/rapier3d-compat").EventQueue | null = null;
  private balloonBody: import("@dimforge/rapier3d-compat").RigidBody | null = null;
  private balloonCollider: import("@dimforge/rapier3d-compat").Collider | null = null;
  private rideFieldCollider: import("@dimforge/rapier3d-compat").Collider | null = null;
  private readonly shipColliderHandles = new Set<number>();
  private readonly groundCollisionHandles = new Set<number>();
  private readonly otherCollisionHandles = new Set<number>();
  private terrainColliderHandle: number | null = null;
  private waterColliderBody: import("@dimforge/rapier3d-compat").RigidBody | null = null;
  private waterColliderHandle: number | null = null;
  private waterSurface: THREE.Mesh<THREE.BufferGeometry, THREE.MeshStandardMaterial> | null = null;
  private terrainSource: FlyingWorldTerrainSource = "procedural";
  private terrainBaseElevationMeters: number | null = null;
  private terrainSourceRevision = 0;
  private terrainGridSegments = TERRAIN_SEGMENTS;
  private terrainGridSize = TERRAIN_SIZE;
  private terrainGridXCoordinates: Float32Array | null = null;
  private terrainGridZCoordinates: Float32Array | null = null;
  private readonly balloonStepVelocity = new THREE.Vector3();
  private balloonCollisionBoundingRadius = 0;
  private readonly balloonCollisionSupportVertices: THREE.Vector3[] = [];
  private impactWiggleAmplitude = 0;
  private impactWiggleStartTime = 0;
  private lastRecoveryImpactTime = -Infinity;
  private shadowCoverageExtent = 130;
  private shadowCameraFar = 260;
  private rideImpactRippleStrength = 0;
  private rideImpactRippleStartTime = 0;
  private terrainColliderBody: import("@dimforge/rapier3d-compat").RigidBody | null = null;
  private cgdLandmarkBody: import("@dimforge/rapier3d-compat").RigidBody | null = null;
  private cgdLandmarkCollider: import("@dimforge/rapier3d-compat").Collider | null = null;
  private readonly cgdLandmarkPlanes: ConvexFacePlane[] = [];
  private cgdLandmarkBaseRadius = 1;
  private cgdLandmarkUnitVertices: Float32Array | null = null;
  private cgdColliderDetail: "coarse" | "near" = "coarse";
  private cgdLandmarkScale = 20;
  private terrainUpdateTimer: number | null = null;
  private skyImage: THREE.Texture | null = null;
  private skyPhotoTexture: THREE.Texture | null = null;
  private floorImage: THREE.Texture | null = null;
  private skyMode: FlyingWorldSkyMode = "panorama";
  private panoramaHeading = 0;
  private panoramaHorizon = 0;
  private skyPhotoZoom = 1;
  private skyPhotoOffsetX = 0;
  private skyPhotoOffsetY = 0;
  private nightSkyEnabled = true;
  private nightSkyTier: GiraffeTier = "balanced";
  private nightSkyColor = DEFAULT_NIGHT_SKY_BACKGROUND_COLOR;
  private nightSkyReflectionStrength = 100;
  private nightSkyColorBuildTimer: number | null = null;
  private readonly nightReflectionBaseIntensities = new WeakMap<THREE.MeshStandardMaterial, number>();
  private nightSkyTexture: THREE.CanvasTexture | null = null;
  private nightSkyBackgroundTexture: THREE.CanvasTexture | null = null;
  private nightSkyPoints: THREE.Points<THREE.BufferGeometry, THREE.ShaderMaterial> | null = null;
  private nightSkyZoomScale: ((fov: number) => number) | null = null;
  private nightSkyTimestamp: Date | null = null;
  private nightSkyTimeBucket = -1;
  private nightSkyRefreshTimer: number | null = null;
  private nightSkyRequestId = 0;
  private pendingNightSkyBuild: { kind: "idle" | "timeout"; id: number } | null = null;
  private nightSkyFadeRafId: number | null = null;
  private nightSkyFadeToken = 0;
  private readonly celestialRenderer: CelestialRenderer;
  private readonly moonHud: MoonHud;
  private moonSize = readMoonSize();
  private moonSizeSaved = true;
  private reflectionBrightness = readReflectionBrightness();
  private reflectionBrightnessSaved = true;
  private readonly celestialSession = new CelestialSession();
  private readonly hemisphereLight: THREE.HemisphereLight;
  private astronomicalEnabled = true;
  private celestialObserver: CelestialObserverLocation = { ...DEFAULT_OBSERVER_LOCATION };
  private celestialManualTime: number | null = null;
  private celestialSnapshot: CelestialSnapshot | null = null;
  private celestialTimer: number | null = null;
  private celestialLoading = false;
  private celestialError = "";
  private celestialStarKey = "";
  private celestialLookTarget: "sun" | "moon" | null = null;
  private hudEnabled = false;
  private hudConstellationBuildId = 0;
  private hudConstellationTimestampMs = -1;
  private hudConstellationGroup: THREE.Group | null = null;
  private hudTargetGroup: THREE.Group;
  private hudReadout: FlightHudReadout;
  private landmarkHudMarker: THREE.Sprite;
  private murmurationHudMarker: THREE.Sprite;
  private murmurationEnabled = false;
  private murmurationSmokeEnabled = false;
  private readonly nuclearSmokeDirection = new THREE.Vector3();
  private readonly murmurationShipRotation = new THREE.Quaternion();
  private murmurationTier: GiraffeTier = "balanced";
  private murmurationClock = 0;
  private murmurationTrailClock = 0;
  private readonly murmurationTrailOrigin = new THREE.Vector3();
  private murmurationPulseMode: MurmurationPulseMode = null;
  private murmurationGlowStrength = 0;
  private baseSkyBackgroundIntensity = 0.92;
  private baseSkyEnvironmentIntensity = 1.05;
  private floorMode: FlyingWorldFloorMode = "checker";
  private floorColor = "#788b88";
  private tileDensity = 50;
  private terrainDepth = 20;
  private terrainRoundness = 70;
  private terrainSpacingPercent = TERRAIN_DEFAULT_SPACING_PERCENT;
  private settings: FlyingWorldSettings = {
    flightMode: "easy",
    thrust: 0,
    rocketMode: false,
    nuclearMode: false,
    ultraNuclearLevel: 0,
    rocketMotionBlurEnabled: true,
    magnetEnabled: false,
    magnetStrength: 35,
    xrayEnabled: false,
    xrayBlurStrength: 50,
    xrayFocusDistance: 24,
    xrayFocusRange: 24,
    xrayDofEnabled: true,
    xrayBlurTone: 0,
    xrayWireBrightness: 100,
    xrayWireColor: "#bbfff0",
    xrayWireWidth: 2,
    xraySkyOpacity: 30,
    xrayGroundMode: "monochrome",
    xrayGroundOpacity: 30,
    xrayGroundGridSpacing: 18,
    xrayWindEnabled: true,
    xrayDepthOpacityEnabled: false,
    xrayDepthNear: 8,
    xrayDepthFar: 800,
    xrayNearOpacity: 100,
    xrayFarOpacity: 35,
    xrayDepthTintEnabled: false,
    xrayNearTintColor: "#bbfff0",
    xrayFarTintColor: "#23434b",
    xrayDepthTintStrength: 50,
    laserEnabled: false,
    fogAmount: 0,
    sunAzimuth: 0,
    sunElevation: 82,
    sunIntensity: 2.9,
    sunColor: "#fff1d7",
    objectShadows: true,
    collisionWiggleEnabled: true,
    collisionAudioEnabled: true,
    collisionWiggleStrength: 100,
    tailWiggleStrength: 30,
    collisionWiggleRecovery: 0.65,
    collisionWiggleGround: true,
    collisionWiggleObjects: true,
    rideImpactRipple: true,
    objectImpactRipples: true,
    windStrength: 0,
    thermalStrength: 0,
    rudder: 0,
    elevator: 0,
    cameraMode: "chase",
    paused: false,
  };
  private disposed = false;
  private initialized = false;
  private giraffeRenderScale = 1;
  private wasDocumentHidden = typeof document !== "undefined" ? document.hidden : false;
  private readonly pendingFrameCaptures: Array<{
    resolve: (canvas: HTMLCanvasElement) => void;
    reject: (error: Error) => void;
  }> = [];
  private rocketHistoryReadIndex = 0;
  private rocketHistoryValid = false;
  private rocketTargetSize = { width: 0, height: 0 };
  private rafId = 0;
  private accumulator = 0;
  private simulationTime = 0;
  private laserClock = 0;
  private laserDistance = LASER_MAX_DISTANCE;
  private easyHeading = 0;
  private easyVisualPitch = 0;
  private verticalManeuver: VerticalManeuverDirection | null = null;
  private verticalManeuverHeading = 0;
  private compassHeadingRadians = 0;
  private hasVerticalManeuverReturnOrientation = false;
  private verticalManeuverRecovering = false;
  private previousCameraMode: "chase" | "ride" = "chase";
  private cameraResetPending = false;
  private lastFrameTime = 0;
  private lastTelemetryTime = 0;
  private windUpdateAccumulator = 0;
  private windUpdateSlice = 0;
  private windGridOrigin = new THREE.Vector2(Number.NaN, Number.NaN);
  private keyboardPulse: {
    x: number;
    y: number;
    z: number;
    rudder: number;
    elevator: number;
    expiresAt: number;
  } | null = null;
  private resizeObserver: ResizeObserver | null = null;
  private static readonly WIND_GRID_X = 9;
  private static readonly WIND_GRID_Y = 5;
  private static readonly WIND_GRID_Z = 9;
  private static readonly WIND_GRID_SPACING = 14;
  private static readonly WIND_INSTANCE_COUNT =
    FlyingWorldEngine.WIND_GRID_X * FlyingWorldEngine.WIND_GRID_Y * FlyingWorldEngine.WIND_GRID_Z;

  constructor(container: HTMLElement, onTelemetry?: (telemetry: FlyingWorldTelemetry) => void) {
    this.container = container;
    this.onTelemetry = onTelemetry;
    this.scene = new THREE.Scene();
    this.laserGroup = new THREE.Group();
    this.laserGroup.name = "heading-laser";
    this.laserGroup.visible = false;
    this.laserGeometry = new LineSegmentsGeometry().setPositions(
      new Float32Array([0, 0, 0, 0, 0, LASER_MAX_DISTANCE]),
    );
    this.laserGlow = new LineSegments2(this.laserGeometry, new LineMaterial({
      color: "#31cfff",
      linewidth: 12,
      transparent: true,
      opacity: 0.06,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      depthTest: true,
      fog: true,
      toneMapped: false,
    }));
    this.laserCore = new LineSegments2(this.laserGeometry, new LineMaterial({
      color: "#d7ffff",
      linewidth: 3,
      transparent: true,
      opacity: 0.2,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      depthTest: true,
      fog: true,
      toneMapped: false,
    }));
    this.laserGlow.frustumCulled = false;
    this.laserCore.frustumCulled = false;
    this.laserGlow.renderOrder = 5;
    this.laserCore.renderOrder = 6;
    this.laserGroup.add(this.laserGlow, this.laserCore);
    this.laserPulseGeometry = new THREE.BufferGeometry();
    const pulsePositionAttribute = new THREE.BufferAttribute(this.laserPulsePositions, 3);
    pulsePositionAttribute.setUsage(THREE.DynamicDrawUsage);
    this.laserPulseGeometry.setAttribute("position", pulsePositionAttribute);
    const pulseOpacityAttribute = new THREE.BufferAttribute(this.laserPulseOpacities, 1);
    pulseOpacityAttribute.setUsage(THREE.DynamicDrawUsage);
    this.laserPulseGeometry.setAttribute("aOpacity", pulseOpacityAttribute);
    const pulseSizeAttribute = new THREE.BufferAttribute(this.laserPulseSizes, 1);
    pulseSizeAttribute.setUsage(THREE.DynamicDrawUsage);
    this.laserPulseGeometry.setAttribute("aSize", pulseSizeAttribute);
    this.laserPulseMaterial = new THREE.ShaderMaterial({
      uniforms: THREE.UniformsUtils.merge([THREE.UniformsLib.fog, {
        uPink: { value: new THREE.Color("#ff55ad") },
      }]),
      vertexShader: `
        attribute float aOpacity;
        attribute float aSize;
        varying float vOpacity;
        #include <common>
        #include <fog_pars_vertex>
        void main() {
          vOpacity = aOpacity;
          vec4 mvPosition = modelViewMatrix * vec4(position, 1.0);
          gl_Position = projectionMatrix * mvPosition;
          float perspectiveScale = 100.0 / max(1.0, -mvPosition.z);
          gl_PointSize = clamp(aSize * perspectiveScale, 2.0, 32.0);
          #include <fog_vertex>
        }
      `,
      fragmentShader: `
        uniform vec3 uPink;
        varying float vOpacity;
        #include <common>
        #include <fog_pars_fragment>
        void main() {
          float radius = length(gl_PointCoord - vec2(0.5)) * 2.0;
          float core = 1.0 - smoothstep(0.14, 0.34, radius);
          float edgeFade = 1.0 - smoothstep(0.34, 1.0, radius);
          float halo = exp(-radius * radius * 4.2) * edgeFade;
          float alpha = clamp(vOpacity * max(core, halo), 0.0, 1.0);
          vec3 color = mix(uPink, vec3(1.0), core);
          gl_FragColor = vec4(color, alpha);
          #include <tonemapping_fragment>
          #include <colorspace_fragment>
          #include <fog_fragment>
        }
      `,
      transparent: true,
      blending: THREE.AdditiveBlending,
      depthTest: true,
      depthWrite: false,
      fog: true,
      toneMapped: false,
    });
    this.laserPulsePoints = new THREE.Points(this.laserPulseGeometry, this.laserPulseMaterial);
    this.laserPulsePoints.name = "love-morse-laser-pulses";
    this.laserPulsePoints.frustumCulled = false;
    this.laserPulsePoints.renderOrder = 6.5;
    this.laserGroup.add(this.laserPulsePoints);
    this.scene.add(this.laserGroup);
    this.laserHitTexture = makeLaserHitTexture();
    this.laserHitMarker = new THREE.Sprite(new THREE.SpriteMaterial({
      map: this.laserHitTexture,
      color: "#ffffff",
      transparent: true,
      opacity: 1,
      blending: THREE.AdditiveBlending,
      depthTest: true,
      depthWrite: false,
      fog: true,
      toneMapped: false,
    }));
    this.laserHitMarker.name = "laser-impact-glow";
    this.laserHitMarker.visible = false;
    this.laserHitMarker.renderOrder = 7;
    this.laserHitMarker.scale.setScalar(1.2);
    this.scene.add(this.laserHitMarker);
    this.scene.fog = null;
    this.camera = new THREE.PerspectiveCamera(52, 1, 0.1, 3000);
    this.camera.position.set(0, 11, -15);
    this.fallbackSky = makeDefaultSkyTexture();
    this.fallbackNightSkyBackground = new THREE.CanvasTexture(createNightSkyBackgroundCanvas());
    this.fallbackNightSkyBackground.mapping = THREE.EquirectangularReflectionMapping;
    this.fallbackNightSkyBackground.colorSpace = THREE.SRGBColorSpace;
    this.fallbackNightSkyBackground.wrapS = THREE.RepeatWrapping;
    this.fallbackNightSkyBackground.wrapT = THREE.ClampToEdgeWrapping;
    this.fallbackNightSkyBackground.minFilter = THREE.LinearMipmapLinearFilter;
    this.fallbackNightSkyBackground.magFilter = THREE.LinearFilter;
    this.fallbackNightSkyBackground.generateMipmaps = true;
    this.scene.background = this.fallbackSky;
    this.scene.environment = this.fallbackSky;
    this.scene.environmentIntensity = 1.05;
    this.scene.backgroundIntensity = 0.92;
    this.baseSkyEnvironmentIntensity = this.scene.environmentIntensity;
    this.baseSkyBackgroundIntensity = this.scene.backgroundIntensity;
    this.skyPhotoPlane = new THREE.Mesh(
      new THREE.PlaneGeometry(2, 2),
      new THREE.MeshBasicMaterial({
        color: 0xffffff,
        depthTest: false,
        depthWrite: false,
        toneMapped: false,
        side: THREE.DoubleSide,
      }),
    );
    this.skyPhotoPlane.name = "cloud-photo-backdrop";
    this.skyPhotoPlane.renderOrder = -10000;
    this.skyPhotoPlane.visible = false;
    this.scene.add(this.skyPhotoPlane);
    this.celestialRenderer = new CelestialRenderer(this.scene);
    this.celestialRenderer.setMoonSize(this.moonSize);
    this.celestialRenderer.setReflectionBrightness(this.reflectionBrightness);
    this.moonHud = new MoonHud(this.scene);
    this.updateSkyPhotoPlane();
    this.syncSkyDisplay();

    this.renderer = new THREE.WebGLRenderer({
      antialias: true,
      alpha: false,
      powerPreference: "high-performance",
    });
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5));
    this.renderer.setSize(Math.max(1, container.clientWidth), Math.max(1, container.clientHeight));
    this.renderer.outputColorSpace = THREE.SRGBColorSpace;
    this.renderer.toneMapping = THREE.ACESFilmicToneMapping;
    this.renderer.toneMappingExposure = 1.05;
    const flightBlurPrecision = getFlightBlurPrecision(this.renderer);
    container.dataset.flightBlurPrecision = flightBlurPrecision;
    this.rocketSceneTarget = createFlightColorTarget(true, flightBlurPrecision);
    this.sharpNightSkyTarget = createRocketRenderTarget(false);
    this.sharpNightSkyTarget.texture.minFilter = THREE.NearestFilter;
    this.sharpNightSkyTarget.texture.magFilter = THREE.NearestFilter;
    this.sharpHudTarget = createRocketRenderTarget(false);
    this.xrayDepthTarget = createRocketRenderTarget(true);
    this.rocketHistoryTargets = [
      createFlightColorTarget(false, flightBlurPrecision),
      createFlightColorTarget(false, flightBlurPrecision),
    ];
    this.rocketTrailMaterial = new THREE.ShaderMaterial({
      uniforms: {
        tCurrent: { value: this.rocketSceneTarget.texture },
        tPrevious: { value: this.rocketHistoryTargets[0].texture },
        tDepth: { value: this.rocketSceneTarget.depthTexture },
        tSceneDepth: { value: this.rocketSceneTarget.depthTexture },
        strength: { value: 0 },
        motionBlurGain: { value: 1 },
        dofStrength: { value: 0 },
        focusDistance: { value: 24 },
        focusRange: { value: 24 },
        blurTone: { value: 0 },
        skyXrayOpacity: { value: -1 },
        xrayWireColor: { value: new THREE.Color("#bbfff0") },
        cameraNear: { value: this.camera.near },
        cameraFar: { value: this.camera.far },
        inverseResolution: { value: new THREE.Vector2(1, 1) },
        impactRippleStrength: { value: 0 },
        impactRippleAge: { value: 0 },
      },
      vertexShader: rocketPostVertexShader,
      fragmentShader: rocketTrailFragmentShader,
      depthTest: false,
      depthWrite: false,
      toneMapped: false,
    });
    this.rocketPresentMaterial = new THREE.ShaderMaterial({
      uniforms: {
        tBlurredScene: { value: this.rocketHistoryTargets[0].texture },
        tSharpStars: { value: this.sharpNightSkyTarget.texture },
        tSharpHud: { value: this.sharpHudTarget.texture },
        tWorldDepth: { value: this.rocketSceneTarget.depthTexture },
        uSharpStarsEnabled: { value: 0 },
        uSharpHudEnabled: { value: 0 },
        uWorldDepthTexel: { value: new THREE.Vector2(1, 1) },
      },
      vertexShader: rocketPostVertexShader,
      fragmentShader: rocketPresentFragmentShader,
      depthTest: false,
      depthWrite: false,
      toneMapped: false,
    });
    this.rocketPostQuad = new THREE.Mesh(
      new THREE.PlaneGeometry(2, 2),
      this.rocketTrailMaterial,
    );
    this.rocketPostQuad.frustumCulled = false;
    this.rocketPostScene.add(this.rocketPostQuad);
    this.rocketPostCamera.position.z = 1;
    this.resizeRocketTargets();
    this.renderer.shadowMap.enabled = true;
    this.renderer.shadowMap.type = THREE.PCFShadowMap;
    this.renderer.domElement.className = "flying-world-canvas";
    this.renderer.domElement.setAttribute("aria-label", "Three-dimensional Flying World scene");
    this.container.appendChild(this.renderer.domElement);
    this.hudTargetGroup = new THREE.Group();
    this.hudTargetGroup.name = "flying-world-ground-target-hud";
    this.landmarkHudMarker = createGroundTargetMarker("CgD");
    this.murmurationHudMarker = createGroundTargetMarker("SWARM");
    this.hudTargetGroup.add(this.landmarkHudMarker, this.murmurationHudMarker);
    this.hudTargetGroup.visible = false;
    this.scene.add(this.hudTargetGroup);
    this.hudReadout = createFlightHudReadout();
    this.hudReadout.sprite.visible = false;
    this.scene.add(this.hudReadout.sprite);
    this.murmurationSimulation = new RiverMurmurationSimulation();
    this.murmurationTier = giraffeMode.getTier("flying-world");
    this.murmurationSimulation.setTier(this.murmurationTier);
    this.murmurationRenderer = new RiverMurmurationRenderer(this.scene, this.murmurationSimulation);
    this.murmurationRenderer.setTier(this.murmurationTier);

    const hemisphere = new THREE.HemisphereLight(0xc9e6eb, 0x766756, 1.25);
    this.hemisphereLight = hemisphere;
    this.scene.add(hemisphere);
    this.keyLight = new THREE.DirectionalLight(0xfff1d7, 2.9);
    this.keyLight.target.position.set(0, 0, 80);
    this.keyLight.castShadow = true;
    this.keyLight.shadow.mapSize.set(2048, 2048);
    this.keyLight.shadow.camera.left = -this.shadowCoverageExtent;
    this.keyLight.shadow.camera.right = this.shadowCoverageExtent;
    this.keyLight.shadow.camera.top = this.shadowCoverageExtent;
    this.keyLight.shadow.camera.bottom = -this.shadowCoverageExtent;
    this.keyLight.shadow.camera.near = 0.1;
    this.keyLight.shadow.camera.far = 260;
    this.keyLight.shadow.bias = -0.00018;
    this.keyLight.shadow.normalBias = 0.025;
    this.scene.add(this.keyLight);
    this.scene.add(this.keyLight.target);
    this.updateSunlight();
    const rimLight = new THREE.PointLight(0x7be0e1, 45, 80, 2);
    rimLight.position.set(0, 18, -20);
    this.scene.add(rimLight);

    const checker = makeCheckerTexture();
    this.groundChecker = checker;
    this.ground = new THREE.Mesh(
      createDistantGroundGeometry(),
      new THREE.MeshStandardMaterial({
        color: "#ffffff",
        map: checker,
        roughness: 0.88,
        metalness: 0.03,
      }),
    );
    installGroundXrayShader(this.ground.material, this.groundXrayUniforms);
    this.ground.position.y = 0;
    this.ground.receiveShadow = true;
    this.ground.name = "separate-ground-surface";
    this.scene.add(this.ground);

    this.terrainMaterial = new THREE.MeshStandardMaterial({
      color: "#ffffff",
      map: checker,
      roughness: 0.88,
      metalness: 0.03,
      envMapIntensity: 0.55,
    });
    installGroundXrayShader(this.terrainMaterial, this.groundXrayUniforms);
    this.terrainMesh = new THREE.Mesh(
      createTerrainGeometry(this.terrainDepth, this.terrainRoundness, this.terrainSpacingPercent),
      this.terrainMaterial,
    );
    this.terrainMesh.name = "perlin-rolling-ground";
    this.terrainMesh.position.y = 0;
    this.terrainMesh.receiveShadow = true;
    this.scene.add(this.terrainMesh);

    this.balloonVisual = new THREE.Group();
    this.balloonVisual.name = "chrome-teardrop-dirigible";
    const profile = [
      new THREE.Vector2(0.02, -3.15),
      new THREE.Vector2(0.22, -2.75),
      new THREE.Vector2(0.62, -1.9),
      new THREE.Vector2(1.02, -0.86),
      new THREE.Vector2(1.15, 0.12),
      new THREE.Vector2(1.14, 1.12),
      new THREE.Vector2(1.1, 2.12),
      new THREE.Vector2(0.97, 2.65),
      new THREE.Vector2(0.78, 2.95),
      new THREE.Vector2(0.5, 3.2),
      new THREE.Vector2(0.25, 3.35),
      new THREE.Vector2(0, 3.4),
    ];
    this.balloonHullGeometry = new THREE.LatheGeometry(profile, 40);
    this.balloonHullGeometry.rotateX(Math.PI / 2);
    this.balloonHullGeometry.computeVertexNormals();
    this.balloonBodyMaterial = new THREE.MeshStandardMaterial({
      color: "#9aa9b1",
      metalness: 0.96,
      roughness: 0.16,
      envMapIntensity: 1.55,
    });
    this.impactWiggleUniforms.push(installImpactWiggle(this.balloonBodyMaterial));
    const hull = new THREE.Mesh(this.balloonHullGeometry, this.balloonBodyMaterial);
    hull.userData.xrayEligible = true;
    hull.userData.impactWiggleEligible = true;
    hull.castShadow = true;
    hull.receiveShadow = true;
    this.balloonVisual.add(hull);

    const murmurationOutlineMaterial = new THREE.MeshBasicMaterial({
      color: "#87efff",
      side: THREE.BackSide,
      transparent: true,
      opacity: 0,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      toneMapped: false,
    });
    this.balloonMurmurationOutline = new THREE.Mesh(
      this.balloonHullGeometry.clone(),
      murmurationOutlineMaterial,
    );
    this.balloonMurmurationOutline.name = "murmuration-pulse-neon-outline";
    this.balloonMurmurationOutline.scale.setScalar(1.075);
    this.balloonMurmurationOutline.renderOrder = 4;
    this.balloonMurmurationOutline.visible = false;
    this.balloonVisual.add(this.balloonMurmurationOutline);

    const beaconGeometry = new THREE.SphereGeometry(0.094, 8, 4, 0, Math.PI * 2, 0, Math.PI / 2);
    this.tailBeaconMaterial = new THREE.MeshStandardMaterial({
      color: "#c62535",
      emissive: "#ff1328",
      emissiveIntensity: 0.22,
      roughness: 0.28,
      metalness: 0.25,
      flatShading: true,
    });
    this.tailBeaconHaloMaterial = new THREE.MeshBasicMaterial({
      color: "#ff2038",
      transparent: true,
      opacity: 0.22,
      blending: THREE.AdditiveBlending,
      depthWrite: false,
      side: THREE.DoubleSide,
      toneMapped: false,
    });
    const beaconHalo = new THREE.Mesh(
      new THREE.SphereGeometry(0.143, 8, 4, 0, Math.PI * 2, 0, Math.PI / 2),
      this.tailBeaconHaloMaterial,
    );
    beaconHalo.name = "red-beacon-halo";
    beaconHalo.position.set(0, 1.12, 0.18);
    beaconHalo.renderOrder = 3;
    this.balloonVisual.add(beaconHalo);
    const topBeacon = new THREE.Mesh(beaconGeometry, this.tailBeaconMaterial);
    topBeacon.name = "flashing-red-top-beacon";
    topBeacon.userData.xrayEligible = true;
    topBeacon.position.set(0, 1.12, 0.18);
    topBeacon.castShadow = false;
    this.balloonVisual.add(topBeacon);
    const beaconCore = new THREE.Mesh(
      new THREE.SphereGeometry(0.026, 6, 4),
      new THREE.MeshBasicMaterial({ color: "#fff8f3", toneMapped: false }),
    );
    beaconCore.name = "white-core-red-beacon";
    beaconCore.position.set(0, 1.207, 0.18);
    this.balloonVisual.add(beaconCore);
    this.tailBeaconLight = new THREE.PointLight(0xff1a32, 0.35, 6, 2);
    this.tailBeaconLight.position.copy(beaconCore.position);
    this.balloonVisual.add(this.tailBeaconLight);

    const gondolaMaterial = new THREE.MeshStandardMaterial({
      color: "#a8b9b5",
      metalness: 0.68,
      roughness: 0.25,
    });
    this.impactWiggleUniforms.push(installImpactWiggle(gondolaMaterial));
    const gondola = new THREE.Mesh(new THREE.BoxGeometry(0.62, 0.28, 0.9), gondolaMaterial);
    gondola.userData.xrayEligible = true;
    gondola.userData.impactWiggleEligible = true;
    gondola.position.set(0, -1.06, -0.12);
    gondola.castShadow = true;
    gondola.receiveShadow = true;
    this.balloonVisual.add(gondola);
    const finMaterial = new THREE.MeshStandardMaterial({
      color: "#cbd5d8",
      metalness: 0.96,
      roughness: 0.16,
      envMapIntensity: 1.55,
      flatShading: true,
      side: THREE.DoubleSide,
    });
    this.tailWindWiggleUniforms = installTailWindWiggle(finMaterial);
    this.tailAssembly = new THREE.Group();
    this.tailAssembly.name = "lagging-chrome-bird-wing-cross-tail";
    this.tailAssembly.position.set(0, 0, -2.94);
    this.tailAssembly.scale.setScalar(0.5);
    [0, Math.PI / 2, Math.PI, Math.PI * 1.5].forEach((angle, index) => {
      const fin = new THREE.Mesh(createBirdWingFinGeometry(angle), finMaterial);
      fin.name = `chrome-bird-wing-fin-${index + 1}`;
      fin.userData.xrayEligible = true;
      fin.castShadow = true;
      fin.receiveShadow = true;
      this.tailAssembly.add(fin);
    });
    const strobeGeometry = new THREE.ConeGeometry(0.04, 0.12, 6, 1);
    strobeGeometry.rotateX(-Math.PI / 2);
    this.tailStrobeMaterial = new THREE.MeshBasicMaterial({
      color: "#ecf5ff",
      toneMapped: false,
    });
    const tailStrobe = new THREE.Mesh(strobeGeometry, this.tailStrobeMaterial);
    tailStrobe.name = "blue-white-tail-strobe";
    tailStrobe.userData.xrayEligible = true;
    tailStrobe.position.set(0, 0, -3.09);
    this.balloonVisual.add(tailStrobe);
    const strobeTip = new THREE.Mesh(new THREE.SphereGeometry(0.05, 6, 4), this.tailStrobeMaterial);
    strobeTip.name = "blue-white-tail-strobe-tip";
    strobeTip.userData.xrayEligible = true;
    strobeTip.position.set(0, 0, -3.15);
    this.balloonVisual.add(strobeTip);
    this.tailStrobeLight = new THREE.PointLight(0xc9e7ff, 0.15, 6, 2);
    this.tailStrobeLight.position.copy(strobeTip.position);
    this.balloonVisual.add(this.tailStrobeLight);
    this.balloonVisual.add(this.tailAssembly);
    this.scene.add(this.balloonVisual);

    const thermalMaterial = new THREE.MeshBasicMaterial({
      color: 0xf2a64c,
      transparent: true,
      opacity: 0.075,
      side: THREE.DoubleSide,
      depthWrite: false,
      toneMapped: false,
    });
    this.thermalColumn = new THREE.Mesh(
      new THREE.CylinderGeometry(4.2, 6.8, 26, 28, 1, true),
      thermalMaterial,
    );
    this.thermalColumn.position.set(14, 12.8, 13);
    this.thermalColumn.name = "visible-thermal-updraft";
    this.scene.add(this.thermalColumn);
    this.thermalRing = new THREE.Mesh(
      new THREE.TorusGeometry(6.4, 0.07, 8, 64),
      new THREE.MeshBasicMaterial({ color: 0xffcf72, transparent: true, opacity: 0.62, toneMapped: false }),
    );
    this.thermalRing.rotation.x = Math.PI / 2;
    this.thermalRing.position.set(14, 0.05, 13);
    this.scene.add(this.thermalRing);

    const arrowGeometry = makeArrowInstanceGeometry();
    this.windArrowMaterial = new THREE.MeshBasicMaterial({
      color: 0xffffff,
      transparent: true,
      opacity: 0.9,
      depthWrite: false,
      toneMapped: false,
    });
    this.windStemInstances = new THREE.InstancedMesh(
      arrowGeometry.stem,
      this.windArrowMaterial,
      FlyingWorldEngine.WIND_INSTANCE_COUNT,
    );
    this.windHeadInstances = new THREE.InstancedMesh(
      arrowGeometry.head,
      this.windArrowMaterial,
      FlyingWorldEngine.WIND_INSTANCE_COUNT,
    );
    this.windStemInstances.frustumCulled = false;
    this.windHeadInstances.frustumCulled = false;
    this.windStemInstances.renderOrder = 2;
    this.windHeadInstances.renderOrder = 2;
    this.scene.add(this.windStemInstances, this.windHeadInstances);

    if (typeof ResizeObserver !== "undefined") {
      this.resizeObserver = new ResizeObserver(this.resize);
      this.resizeObserver.observe(this.container);
    } else {
      window.addEventListener("resize", this.resize);
    }
  }

  async initialize(): Promise<void> {
    if (this.disposed) return;
    const rapier = await import("@dimforge/rapier3d-compat");
    await rapier.init();
    if (this.disposed) return;
    this.rapier = rapier;
    const world = new rapier.World({ x: 0, y: -9.81, z: 0 });
    world.timestep = FIXED_STEP;
    this.world = world;
    this.eventQueue = new rapier.EventQueue(true);

    const outer = GROUND_HALF_EXTENT;
    const inner = TERRAIN_SIZE / 2;
    const ringHalfWidth = (outer - inner) / 2;
    const ringCenterOffset = (outer + inner) / 2;
    const groundRingSections = [
      { halfX: ringHalfWidth, halfZ: outer, x: -ringCenterOffset, z: 0 },
      { halfX: ringHalfWidth, halfZ: outer, x: ringCenterOffset, z: 0 },
      { halfX: inner, halfZ: ringHalfWidth, x: 0, z: -ringCenterOffset },
      { halfX: inner, halfZ: ringHalfWidth, x: 0, z: ringCenterOffset },
    ];
    groundRingSections.forEach(section => {
      const collider = world.createCollider(
        rapier.ColliderDesc.cuboid(section.halfX, 0.24, section.halfZ)
          .setTranslation(section.x, -0.24, section.z)
          .setFriction(0.86)
          .setRestitution(0.26)
          .setActiveEvents(rapier.ActiveEvents.COLLISION_EVENTS),
      );
      this.groundCollisionHandles.add(collider.handle);
    });

    this.rebuildTerrainCollider();
    if (this.waterSurface) this.rebuildWaterCollider(this.waterSurface);
    this.createBalloonBody();
    this.createRollingSolids();
    await this.createCgdLandmark();
    if (this.disposed) return;
    this.updateFollowingSunlight();
    this.laserRayTargets.push(
      ...this.movingBodies
        .filter(moving => moving.body !== this.balloonBody)
        .map(moving => moving.mesh),
      this.ground,
      this.terrainMesh,
    );
    if (this.cgdLandmarkSurface) this.laserRayTargets.push(this.cgdLandmarkSurface);
    this.updateFloorSurface();
    this.resize();
    this.initialized = true;
    document.addEventListener("visibilitychange", this.handleCelestialVisibility);
    this.requestCelestialRefresh();
    this.lastFrameTime = performance.now();
    this.rafId = requestAnimationFrame(this.animate);
  }

  setFlightSettings(settings: Partial<FlyingWorldSettings>): void {
    const wasXrayEnabled = this.settings.xrayEnabled;
    let xrayAppearanceChanged = false;
    let sunlightChanged = false;
    if (settings.flightMode && settings.flightMode !== this.settings.flightMode) {
      if (settings.flightMode === "easy" && this.balloonBody) {
        const rotation = this.balloonBody.rotation();
        this.temporaryQuaternion.set(rotation.x, rotation.y, rotation.z, rotation.w);
        this.easyHeading = this.temporaryEuler.setFromQuaternion(this.temporaryQuaternion, "YXZ").y;
      }
      this.settings.flightMode = settings.flightMode;
    }
    if (typeof settings.thrust === "number") this.settings.thrust = THREE.MathUtils.clamp(settings.thrust, -100, 100);
    if (typeof settings.rocketMode === "boolean") this.settings.rocketMode = settings.rocketMode;
    if (typeof settings.collisionAudioEnabled === "boolean") {
      this.settings.collisionAudioEnabled = settings.collisionAudioEnabled;
    }
    if (typeof settings.nuclearMode === "boolean") this.settings.nuclearMode = settings.nuclearMode;
    if (typeof settings.ultraNuclearLevel === "number") {
      this.settings.ultraNuclearLevel = Math.round(
        THREE.MathUtils.clamp(settings.ultraNuclearLevel, 0, MAX_ULTRA_NUCLEAR_LEVEL),
      );
    }
    if (typeof settings.rocketMotionBlurEnabled === "boolean") {
      this.settings.rocketMotionBlurEnabled = settings.rocketMotionBlurEnabled;
    }
    if (typeof settings.magnetEnabled === "boolean") this.settings.magnetEnabled = settings.magnetEnabled;
    if (typeof settings.magnetStrength === "number") {
      this.settings.magnetStrength = THREE.MathUtils.clamp(settings.magnetStrength, 0, 100);
    }
    if (typeof settings.xrayEnabled === "boolean") this.settings.xrayEnabled = settings.xrayEnabled;
    if (typeof settings.xrayBlurStrength === "number") {
      this.settings.xrayBlurStrength = THREE.MathUtils.clamp(settings.xrayBlurStrength, 0, 400);
    }
    if (typeof settings.xrayFocusDistance === "number") {
      this.settings.xrayFocusDistance = THREE.MathUtils.clamp(settings.xrayFocusDistance, 2, 500);
    }
    if (typeof settings.xrayFocusRange === "number") {
      this.settings.xrayFocusRange = THREE.MathUtils.clamp(settings.xrayFocusRange, 2, 200);
    }
    if (typeof settings.xrayDofEnabled === "boolean") {
      this.settings.xrayDofEnabled = settings.xrayDofEnabled;
    }
    if (typeof settings.xrayBlurTone === "number") {
      this.settings.xrayBlurTone = THREE.MathUtils.clamp(settings.xrayBlurTone, -100, 100);
      xrayAppearanceChanged = true;
    }
    if (typeof settings.xrayWireBrightness === "number") {
      this.settings.xrayWireBrightness = THREE.MathUtils.clamp(settings.xrayWireBrightness, 100, 400);
      xrayAppearanceChanged = true;
    }
    if (typeof settings.xrayWireColor === "string") {
      this.settings.xrayWireColor = settings.xrayWireColor;
      xrayAppearanceChanged = true;
    }
    if (typeof settings.xrayWireWidth === "number") {
      this.settings.xrayWireWidth = THREE.MathUtils.clamp(settings.xrayWireWidth, 1, 8);
      xrayAppearanceChanged = true;
    }
    if (typeof settings.xraySkyOpacity === "number") {
      this.settings.xraySkyOpacity = THREE.MathUtils.clamp(settings.xraySkyOpacity, 0, 100);
      xrayAppearanceChanged = true;
    }
    if (settings.xrayGroundMode === "monochrome" || settings.xrayGroundMode === "grid") {
      this.settings.xrayGroundMode = settings.xrayGroundMode;
      xrayAppearanceChanged = true;
    }
    if (typeof settings.xrayGroundOpacity === "number") {
      this.settings.xrayGroundOpacity = THREE.MathUtils.clamp(settings.xrayGroundOpacity, 0, 100);
      xrayAppearanceChanged = true;
    }
    if (typeof settings.xrayGroundGridSpacing === "number") {
      this.settings.xrayGroundGridSpacing = THREE.MathUtils.clamp(settings.xrayGroundGridSpacing, 4, 120);
      xrayAppearanceChanged = true;
    }
    if (typeof settings.xrayWindEnabled === "boolean") {
      this.settings.xrayWindEnabled = settings.xrayWindEnabled;
      xrayAppearanceChanged = true;
    }
    if (typeof settings.xrayDepthOpacityEnabled === "boolean") {
      this.settings.xrayDepthOpacityEnabled = settings.xrayDepthOpacityEnabled;
      xrayAppearanceChanged = true;
    }
    if (typeof settings.xrayDepthNear === "number") {
      this.settings.xrayDepthNear = THREE.MathUtils.clamp(settings.xrayDepthNear, 0, 2000);
      xrayAppearanceChanged = true;
    }
    if (typeof settings.xrayDepthFar === "number") {
      this.settings.xrayDepthFar = THREE.MathUtils.clamp(settings.xrayDepthFar, 1, 3000);
      xrayAppearanceChanged = true;
    }
    if (typeof settings.xrayNearOpacity === "number") {
      this.settings.xrayNearOpacity = THREE.MathUtils.clamp(settings.xrayNearOpacity, 0, 100);
      xrayAppearanceChanged = true;
    }
    if (typeof settings.xrayFarOpacity === "number") {
      this.settings.xrayFarOpacity = THREE.MathUtils.clamp(settings.xrayFarOpacity, 0, 100);
      xrayAppearanceChanged = true;
    }
    if (typeof settings.xrayDepthTintEnabled === "boolean") {
      this.settings.xrayDepthTintEnabled = settings.xrayDepthTintEnabled;
      xrayAppearanceChanged = true;
    }
    if (typeof settings.xrayNearTintColor === "string") {
      this.settings.xrayNearTintColor = settings.xrayNearTintColor;
      xrayAppearanceChanged = true;
    }
    if (typeof settings.xrayFarTintColor === "string") {
      this.settings.xrayFarTintColor = settings.xrayFarTintColor;
      xrayAppearanceChanged = true;
    }
    if (typeof settings.xrayDepthTintStrength === "number") {
      this.settings.xrayDepthTintStrength = THREE.MathUtils.clamp(settings.xrayDepthTintStrength, 0, 100);
      xrayAppearanceChanged = true;
    }
    if (typeof settings.laserEnabled === "boolean") {
      this.settings.laserEnabled = settings.laserEnabled;
      this.laserGroup.visible = settings.laserEnabled;
      if (!settings.laserEnabled) this.laserHitMarker.visible = false;
    }
    if (typeof settings.fogAmount === "number") {
      this.settings.fogAmount = THREE.MathUtils.clamp(settings.fogAmount, 0, 100);
      this.syncAtmosphericFog();
    }
    if (typeof settings.sunAzimuth === "number") {
      this.settings.sunAzimuth = THREE.MathUtils.clamp(settings.sunAzimuth, -180, 180);
      sunlightChanged = true;
    }
    if (typeof settings.sunElevation === "number") {
      this.settings.sunElevation = THREE.MathUtils.clamp(settings.sunElevation, 10, 90);
      sunlightChanged = true;
    }
    if (typeof settings.sunIntensity === "number") {
      this.settings.sunIntensity = THREE.MathUtils.clamp(settings.sunIntensity, 0, 5);
      sunlightChanged = true;
    }
    if (typeof settings.sunColor === "string") {
      this.settings.sunColor = settings.sunColor;
      sunlightChanged = true;
    }
    if (typeof settings.objectShadows === "boolean") {
      this.settings.objectShadows = settings.objectShadows;
      sunlightChanged = true;
    }
    if (typeof settings.collisionWiggleEnabled === "boolean") {
      this.settings.collisionWiggleEnabled = settings.collisionWiggleEnabled;
    }
    if (typeof settings.collisionWiggleStrength === "number") {
      this.settings.collisionWiggleStrength = THREE.MathUtils.clamp(settings.collisionWiggleStrength, 0, 300);
    }
    if (typeof settings.tailWiggleStrength === "number") {
      this.settings.tailWiggleStrength = THREE.MathUtils.clamp(settings.tailWiggleStrength, 0, 300);
    }
    if (typeof settings.collisionWiggleRecovery === "number") {
      this.settings.collisionWiggleRecovery = THREE.MathUtils.clamp(settings.collisionWiggleRecovery, 0.2, 2.5);
    }
    if (typeof settings.collisionWiggleGround === "boolean") {
      this.settings.collisionWiggleGround = settings.collisionWiggleGround;
    }
    if (typeof settings.collisionWiggleObjects === "boolean") {
      this.settings.collisionWiggleObjects = settings.collisionWiggleObjects;
    }
    if (typeof settings.rideImpactRipple === "boolean") {
      this.settings.rideImpactRipple = settings.rideImpactRipple;
    }
    if (typeof settings.objectImpactRipples === "boolean") {
      this.settings.objectImpactRipples = settings.objectImpactRipples;
      if (!settings.objectImpactRipples) {
        Array.from(this.activeCollisionRipples).forEach(target => {
          target.strength = 0;
          for (const uniforms of target.uniforms) uniforms.amplitude.value = 0;
        });
        this.activeCollisionRipples.clear();
      }
    }
    let airChanged = false;
    if (typeof settings.windStrength === "number") {
      this.settings.windStrength = THREE.MathUtils.clamp(settings.windStrength, 0, 100);
      airChanged = true;
    }
    if (typeof settings.thermalStrength === "number") {
      this.settings.thermalStrength = THREE.MathUtils.clamp(settings.thermalStrength, 0, 100);
      airChanged = true;
    }
    if (typeof settings.rudder === "number") this.settings.rudder = THREE.MathUtils.clamp(settings.rudder, -2, 2);
    if (typeof settings.elevator === "number") {
      this.settings.elevator = THREE.MathUtils.clamp(settings.elevator, -MAX_STICK_CLIMB, MAX_STICK_CLIMB);
    }
    if (settings.cameraMode) {
      this.settings.cameraMode = settings.cameraMode;
      this.balloonVisual.visible = settings.cameraMode !== "ride";
      this.rideFieldCollider?.setEnabled(settings.cameraMode === "ride");
      this.renderer.domElement.dataset.cameraMode = settings.cameraMode;
      this.renderer.domElement.dataset.shipVisible = String(this.balloonVisual.visible);
    }
    if (typeof settings.paused === "boolean") {
      const pauseStateChanged = settings.paused !== this.settings.paused;
      this.settings.paused = settings.paused;
      if (pauseStateChanged) {
        this.pausedLookYaw = 0;
        this.pausedLookPitch = 0;
      }
    }
    if (airChanged) {
      this.syncAirVisuals();
      this.updateWindInstances();
    }
    if (wasXrayEnabled !== this.settings.xrayEnabled || xrayAppearanceChanged) {
      this.syncXrayAppearance();
    }
    if (sunlightChanged) this.updateSunlight();
  }

  setPausedLookInput(rawX: number, rawY: number): void {
    if (Math.abs(rawX) + Math.abs(rawY) > 0.02) this.celestialLookTarget = null;
    if (!this.settings.paused) {
      this.pausedLookYaw = 0;
      this.pausedLookPitch = 0;
      return;
    }
    const look = mapPausedJoystickLook(rawX, rawY);
    this.pausedLookYaw = look.yawRadians;
    this.pausedLookPitch = look.pitchRadians;
  }

  setVerticalManeuver(direction: VerticalManeuverDirection | null): void {
    if (direction === this.verticalManeuver) return;

    if (direction) {
      if (this.verticalManeuver === null) {
        const rotation = this.balloonBody?.rotation();
        this.verticalManeuverRecovering = false;
        if (rotation) {
          this.verticalManeuverReturnOrientation.set(rotation.x, rotation.y, rotation.z, rotation.w);
          this.hasVerticalManeuverReturnOrientation = true;
          const forward = this.verticalManeuverHeadingScratch
            .set(0, 0, 1)
            .applyQuaternion(this.verticalManeuverReturnOrientation);
          if (Math.hypot(forward.x, forward.z) > 1e-4) {
            this.verticalManeuverHeading = Math.atan2(forward.x, forward.z);
          }
        } else {
          this.hasVerticalManeuverReturnOrientation = false;
        }
      }
      this.verticalManeuver = direction;
      return;
    }

    if (!this.verticalManeuver) return;
    this.verticalManeuver = null;
    this.verticalManeuverRecovering = this.settings.flightMode === "buggy"
      && this.hasVerticalManeuverReturnOrientation;
    if (!this.verticalManeuverRecovering) this.hasVerticalManeuverReturnOrientation = false;
  }

  setGiraffeRenderScale(scale: number): void {
    const nextScale = THREE.MathUtils.clamp(Number.isFinite(scale) ? scale : 1, 0.35, 1);
    if (nextScale === this.giraffeRenderScale) return;
    this.giraffeRenderScale = nextScale;
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5) * this.giraffeRenderScale);
    this.resizeRocketTargets();
  }

  setRiverMurmurationEnabled(enabled: boolean): void {
    this.murmurationEnabled = enabled;
    if (!enabled) {
      this.setRiverMurmurationPulse(null);
      this.murmurationSimulation.clearTrail();
      this.murmurationRenderer.setFade(0, this.murmurationClock);
      return;
    }
    this.updateRiverMurmuration(0);
  }

  setRiverMurmurationTrailLengthSeconds(value: number): number {
    return this.murmurationSimulation.setTrailLengthSeconds(value);
  }

  setRiverMurmurationTrailVisible(visible: boolean): void {
    this.murmurationRenderer.setTrailVisible(visible);
  }

  setRiverMurmurationTrailDotSize(size: number): number {
    return this.murmurationRenderer.setTrailDotSize(size);
  }

  setRiverMurmurationSmokeEnabled(enabled: boolean): void {
    this.murmurationSmokeEnabled = enabled;
    this.murmurationRenderer.setSmokeEnabled(enabled);
  }

  setRiverMurmurationSmokeShape(shape: "dots" | "ribbon"): void {
    this.murmurationRenderer.setSmokeShape(shape);
  }

  setRiverMurmurationSmokeJitter(settings: { size: number; position: number; spacing: number; color: number }): void {
    this.murmurationRenderer.setSmokeJitter(settings);
  }

  setRiverMurmurationTrailOpacity(opacity: number): number {
    return this.murmurationRenderer.setTrailOpacity(opacity);
  }

  setRiverMurmurationSmokeColor(color: string): string {
    return this.murmurationRenderer.setSmokeColor(color);
  }

  setRiverMurmurationParentStrobeColor(color: string): string {
    return this.murmurationRenderer.setParentStrobeColor(color);
  }

  setRiverMurmurationPulse(mode: MurmurationPulseMode): void {
    this.murmurationPulseMode = mode;
    this.murmurationSimulation.setPulseMode(mode);
    if (mode === "attract") this.balloonMurmurationOutline.material.color.set("#91f4ff");
    if (mode === "repel") this.balloonMurmurationOutline.material.color.set("#ffd26f");
    if (this.settings.paused && this.murmurationEnabled) this.updateRiverMurmuration(1 / 60, true);
  }

  setRiverMurmurationTier(tier: GiraffeTier): void {
    this.murmurationTier = tier;
    this.murmurationSimulation.setTier(tier);
    this.murmurationRenderer.setTier(tier);
    if (this.murmurationEnabled) this.updateRiverMurmuration(0);
  }

  setRiverMurmurationGridResolution(resolution: number): number {
    return this.murmurationSimulation.setGridResolution(resolution);
  }

  setRiverMurmurationDistribution(settings: Partial<MurmurationDistributionSettings>): MurmurationDistributionSettings {
    const previous = this.murmurationSimulation.distributionSettings;
    const next = this.murmurationSimulation.setDistribution(settings);
    this.murmurationRenderer.setObjectBlur(next.objectBlur);
    if (this.murmurationEnabled) {
      if (this.settings.paused && next.attractRepel !== previous.attractRepel) {
        this.updateRiverMurmuration(1 / 60, true);
      } else {
        this.murmurationRenderer.updateInstances(this.murmurationClock, this.murmurationTrailClock);
      }
    }
    return next;
  }

  getCelestialStatus() {
    return {
      moonSize: this.moonSize,
      moonSizeSaved: this.moonSizeSaved,
      reflectionBrightness: this.reflectionBrightness,
      reflectionBrightnessSaved: this.reflectionBrightnessSaved,
      moonHudVisible: this.moonHud.sprite.visible,
      reflections: this.celestialRenderer.getReflectionStats(),
      enabled: this.astronomicalEnabled,
      live: this.celestialManualTime === null,
      timestampMs: this.celestialManualTime ?? this.celestialSnapshot?.timestampMs ?? Date.now(),
      observer: { ...this.celestialObserver },
      loading: this.celestialLoading,
      error: this.celestialError,
      sunAltitude: this.celestialSnapshot?.sun.altDeg,
      moonAltitude: this.celestialSnapshot?.moon.altDeg,
      moonPhase: this.celestialSnapshot?.moon.phaseName,
      moonIllumination: this.celestialSnapshot?.moon.illumination,
    };
  }

  setMoonSize(size: number): void {
    this.moonSize = normalizeMoonSize(size);
    this.moonSizeSaved = saveMoonSize(this.moonSize);
    this.celestialRenderer.setMoonSize(this.moonSize);
    this.updateNightSkyPointField();
  }

  setCelestialReflectionBrightness(brightness: number): void {
    this.reflectionBrightness = normalizeReflectionBrightness(brightness);
    this.reflectionBrightnessSaved = saveReflectionBrightness(this.reflectionBrightness);
    this.celestialRenderer.setReflectionBrightness(this.reflectionBrightness);
  }

  setAstronomicalSunEnabled(enabled: boolean): void {
    if (enabled === this.astronomicalEnabled) return;
    this.astronomicalEnabled = enabled;
    if (enabled) {
      this.requestCelestialRefresh();
    } else {
      this.celestialSession.invalidate();
      this.clearCelestialTimer();
      this.celestialLoading = false;
      this.hemisphereLight.color.set(0xc9e6eb);
      this.hemisphereLight.intensity = 1.25;
      if (this.nightSkyEnabled) this.scheduleNightSkyRefresh();
    }
    this.updateSunlight();
    this.syncAtmosphericFog();
    this.syncSkyDisplay();
    this.setNightSkyPointFade(1);
  }

  setObserverLocation(location: CelestialObserverLocation): void {
    if (!Number.isFinite(location.latitude) || Math.abs(location.latitude) > 90
      || !Number.isFinite(location.longitude) || Math.abs(location.longitude) > 180) {
      throw new Error("Latitude must be −90 to 90; longitude must be −180 to 180.");
    }
    this.celestialObserver = { ...location, elevationMeters: location.elevationMeters ?? 0 };
    this.invalidateCelestialStars();
    this.requestCelestialRefresh();
  }

  setCelestialTime(timestampMs: number | null): Promise<boolean> {
    if (timestampMs !== null && !Number.isFinite(timestampMs)) throw new Error("Choose a valid date and time.");
    this.celestialManualTime = timestampMs;
    this.invalidateCelestialStars();
    return this.requestCelestialRefresh();
  }

  resetCelestialToLiveNow(): void {
    this.astronomicalEnabled = true;
    this.celestialLookTarget = null;
    void this.setCelestialTime(null);
  }

  lookAtCelestial(body: "sun" | "moon"): void {
    // Pause atomically with the focus request. Waiting for React's effect let the
    // next flight frame clear the very first inspection before pause reached us.
    this.settings.paused = true;
    this.celestialLookTarget = body;
    this.pausedLookYaw = 0;
    this.pausedLookPitch = 0;
    if (this.initialized) {
      this.updateCamera(0);
      this.updateNightSkyPointField();
    }
  }

  async previewCelestial(kind: "sun" | "moon" | "daytime-moon", value: SunPreset | number): Promise<boolean> {
    this.clearCelestialTimer();
    const revision = this.celestialSession.invalidate();
    this.celestialLoading = true;
    this.celestialError = "";
    try {
      const anchor = new Date(this.celestialManualTime ?? Date.now());
      const location = { ...this.celestialObserver };
      const date = kind === "sun"
        ? await resolveSunPreview(value as SunPreset, anchor, location)
        : await resolveMoonPreview(Number(value), anchor, location, kind === "daytime-moon");
      if (this.disposed || !this.celestialSession.isCurrent(revision)) return false;
      this.astronomicalEnabled = true;
      return await this.setCelestialTime(date.getTime());
    } catch (error) {
      if (this.disposed || !this.celestialSession.isCurrent(revision)) return false;
      this.celestialError = error instanceof Error ? error.message : "Could not find that sky preview.";
      this.celestialLoading = false;
      this.scheduleCelestialTick();
      throw error;
    }
  }

  private handleCelestialVisibility = (): void => {
    if (!document.hidden && !this.disposed && this.astronomicalEnabled && this.celestialManualTime === null) {
      this.requestCelestialRefresh();
    }
  };

  private invalidateCelestialStars(): void {
    this.celestialStarKey = "";
    this.nightSkyRequestId += 1;
    this.hudConstellationBuildId += 1;
    this.hudConstellationTimestampMs = -1;
    this.cancelScheduledNightSkyBuild();
  }

  private clearCelestialTimer(): void {
    if (this.celestialTimer !== null) window.clearTimeout(this.celestialTimer);
    this.celestialTimer = null;
  }

  private scheduleCelestialTick(): void {
    this.clearCelestialTimer();
    if (this.disposed || !this.astronomicalEnabled || this.celestialManualTime !== null) return;
    this.celestialTimer = window.setTimeout(() => this.requestCelestialRefresh(), 30_000);
  }

  private requestCelestialRefresh(): Promise<boolean> {
    this.clearCelestialTimer();
    this.clearNightSkyRefreshTimer();
    if (this.disposed || !this.astronomicalEnabled) return Promise.resolve(false);
    const revision = this.celestialSession.invalidate();
    this.celestialLoading = true;
    this.celestialError = "";
    const date = new Date(this.celestialManualTime ?? Date.now());
    return getCelestialSnapshot(date, this.celestialObserver).then(snapshot => {
      if (this.disposed || !this.celestialSession.isCurrent(revision)) return false;
      this.celestialSnapshot = snapshot;
      this.celestialRenderer.apply(snapshot);
      this.hemisphereLight.color.setRGB(...snapshot.atmosphere.zenithColor)
        .lerp(new THREE.Color(0xc9e6eb), 0.3);
      this.hemisphereLight.intensity = THREE.MathUtils.lerp(0.3, 1.25,
        THREE.MathUtils.smoothstep(snapshot.sun.altDeg, -8, 12));
      this.updateSunlight();
      this.syncAtmosphericFog();
      this.syncSkyDisplay();
      this.setNightSkyPointFade(1);
      const key = starSnapshotKey(date, this.celestialObserver);
      if (this.celestialStarKey !== key) {
        this.celestialStarKey = key;
        this.nightSkyTimestamp = date;
        this.nightSkyTimeBucket = Math.floor(date.getTime() / NIGHT_SKY_TIME_BUCKET_MS);
        if (this.nightSkyEnabled) void this.rebuildNightSkyTexture(date);
        if (this.hudEnabled) void this.rebuildHudConstellations(date);
      }
      return true;
    }).catch(error => {
      if (this.disposed || !this.celestialSession.isCurrent(revision)) return false;
      this.celestialError = error instanceof Error ? error.message : "Could not load the astronomical sky.";
      console.error("[Flying World] Astronomical sky:", error);
      return false;
    }).finally(() => {
      if (this.disposed || !this.celestialSession.isCurrent(revision)) return;
      this.celestialLoading = false;
      this.scheduleCelestialTick();
    });
  }

  private updateSunlight(): void {
    if (this.astronomicalEnabled && this.celestialSnapshot) {
      const sunlight = computeAstronomicalSunlight(this.celestialSnapshot.sun.altDeg,
        this.settings.sunIntensity, this.settings.objectShadows);
      this.keyLight.color.set(this.settings.sunColor).lerp(new THREE.Color("#ff9d5c"), sunlight.lowSunWarmth);
      this.keyLight.intensity = sunlight.intensity * (1 - this.celestialSnapshot.obscuration);
      this.keyLight.castShadow = sunlight.castShadow;
      this.keyLight.shadow.intensity = sunlight.shadowStrength;
      this.positionSunLight();
      this.keyLight.shadow.needsUpdate = true;
      return;
    }
    this.keyLight.color.set(this.settings.sunColor);
    this.keyLight.intensity = this.settings.sunIntensity;
    this.keyLight.castShadow = this.settings.objectShadows;
    this.keyLight.shadow.intensity = 1;
    this.positionSunLight();
    this.keyLight.shadow.camera.updateProjectionMatrix();
    this.keyLight.shadow.needsUpdate = true;
  }

  private positionSunLight(): void {
    if (this.astronomicalEnabled && this.celestialSnapshot) {
      this.keyLight.position.copy(this.keyLight.target.position);
      const [x, y, z] = this.celestialSnapshot.sun.direction;
      this.keyLight.position.add(new THREE.Vector3(x, y, z).multiplyScalar(140));
      return;
    }
    const azimuth = THREE.MathUtils.degToRad(this.settings.sunAzimuth);
    const elevation = THREE.MathUtils.degToRad(this.settings.sunElevation);
    const distance = 140;
    const horizontal = Math.cos(elevation) * distance;
    const target = this.keyLight.target.position;
    this.keyLight.position.set(
      target.x + Math.sin(azimuth) * horizontal,
      target.y + Math.sin(elevation) * distance,
      target.z + Math.cos(azimuth) * horizontal,
    );
  }

  private updateFollowingSunlight(): void {
    if (!this.balloonBody) return;
    const position = this.balloonBody.translation();
    const target = this.keyLight.target.position;
    const targetY = Math.max(0, position.y * 0.5);
    if (Math.abs(target.x - position.x) >= 0.01
      || Math.abs(target.y - targetY) >= 0.01
      || Math.abs(target.z - position.z) >= 0.01) {
      target.set(position.x, targetY, position.z);
      this.positionSunLight();
    }
    this.updateShadowCameraCoverage(position, targetY);
  }

  private updateShadowCameraCoverage(shipPosition: { x: number; y: number; z: number }, targetY: number): void {
    let neededExtent = 130;
    const sun = this.astronomicalEnabled ? this.celestialSnapshot?.sun : null;
    const sunAzimuth = THREE.MathUtils.degToRad(sun?.azDeg ?? this.settings.sunAzimuth);
    // Bound the map coverage, not the physical light direction. Low shadows fade out separately.
    const sunElevation = THREE.MathUtils.degToRad(Math.max(8, sun?.altDeg ?? this.settings.sunElevation));
    const elevationSin = Math.max(0.1, Math.sin(sunElevation));
    const shadowDistancePerMeter = Math.max(0, Math.cos(sunElevation)) / elevationSin;
    const includeCasterAndGroundShadow = (
      x: number,
      y: number,
      z: number,
      radius: number,
    ): void => {
      neededExtent = Math.max(
        neededExtent,
        Math.abs(x - shipPosition.x) + radius,
        Math.abs(z - shipPosition.z) + radius,
      );
      const shadowShift = Math.max(0, y + radius) * shadowDistancePerMeter;
      const shadowX = x - Math.sin(sunAzimuth) * shadowShift;
      const shadowZ = z - Math.cos(sunAzimuth) * shadowShift;
      neededExtent = Math.max(
        neededExtent,
        Math.abs(shadowX - shipPosition.x) + radius,
        Math.abs(shadowZ - shipPosition.z) + radius,
      );
    };
    for (const moving of this.movingBodies) {
      if (moving.body === this.balloonBody) continue;
      const position = moving.body.translation();
      const radius = moving.mesh instanceof THREE.Mesh
        ? moving.mesh.geometry.boundingSphere?.radius ?? 2
        : 2;
      includeCasterAndGroundShadow(position.x, position.y, position.z, radius);
    }
    const landmarkPosition = this.cgdLandmarkBody?.translation();
    if (landmarkPosition) {
      const radius = this.cgdLandmarkBaseRadius * this.cgdLandmarkScale;
      includeCasterAndGroundShadow(
        landmarkPosition.x,
        landmarkPosition.y,
        landmarkPosition.z,
        radius,
      );
    }
    const extent = THREE.MathUtils.clamp(Math.ceil((neededExtent + 24) / 50) * 50, 130, sun ? 600 : 1500);
    const far = THREE.MathUtils.clamp(targetY / elevationSin + 320, 260, 20_000);
    if (extent === this.shadowCoverageExtent && Math.abs(far - this.shadowCameraFar) < 5) return;
    this.shadowCoverageExtent = extent;
    this.shadowCameraFar = far;
    const shadowCamera = this.keyLight.shadow.camera;
    shadowCamera.left = -extent;
    shadowCamera.right = extent;
    shadowCamera.top = extent;
    shadowCamera.bottom = -extent;
    shadowCamera.far = far;
    shadowCamera.updateProjectionMatrix();
    this.keyLight.shadow.needsUpdate = true;
  }

  private syncAtmosphericFog(): void {
    if (this.settings.fogAmount <= 0) {
      this.scene.fog = null;
      return;
    }
    const density = 0.0001 + Math.pow(this.settings.fogAmount / 100, 1.35) * 0.012;
    const fogColor = this.astronomicalEnabled && this.celestialSnapshot
      ? new THREE.Color().setRGB(...this.celestialSnapshot.atmosphere.horizonColor)
      : new THREE.Color("#8b9b9c");
    if (this.scene.fog instanceof THREE.FogExp2) {
      this.scene.fog.color.copy(fogColor);
      this.scene.fog.density = density;
    } else {
      this.scene.fog = new THREE.FogExp2(fogColor, density);
    }
  }

  setNumpadKey(key: string, pressed: boolean): void {
    if (!/^[0-9]$/.test(key)) return;
    if (pressed) this.heldNumpadKeys.add(key);
    else this.heldNumpadKeys.delete(key);
  }

  /**
   * Read the fully composited display framebuffer immediately after its next
   * render. This keeps preserveDrawingBuffer disabled and captures motion blur
   * and other post effects without a continuous extra render target.
   */
  captureDisplayedFrame(): Promise<HTMLCanvasElement> {
    if (this.disposed) return Promise.reject(new Error("The Flying World scene has closed."));
    if (!this.initialized) return Promise.reject(new Error("The Flying World scene is still starting."));
    return new Promise((resolve, reject) => {
      this.pendingFrameCaptures.push({ resolve, reject });
    });
  }

  private flushPendingFrameCaptures(): void {
    if (this.pendingFrameCaptures.length === 0) return;
    const requests = this.pendingFrameCaptures.splice(0);
    try {
      const width = this.renderer.domElement.width;
      const height = this.renderer.domElement.height;
      if (width < 1 || height < 1) throw new Error("The Flying World view has no image to capture.");
      const gl = this.renderer.getContext();
      if (gl.isContextLost()) throw new Error("The graphics context is unavailable. Try again after the scene recovers.");

      const pixels = new Uint8Array(width * height * 4);
      gl.readPixels(0, 0, width, height, gl.RGBA, gl.UNSIGNED_BYTE, pixels);
      const canvas = document.createElement("canvas");
      canvas.width = width;
      canvas.height = height;
      const context = canvas.getContext("2d");
      if (!context) throw new Error("A 2D canvas is unavailable for the screenshot.");
      const image = context.createImageData(width, height);
      const rowBytes = width * 4;
      for (let y = 0; y < height; y += 1) {
        const sourceStart = (height - 1 - y) * rowBytes;
        image.data.set(pixels.subarray(sourceStart, sourceStart + rowBytes), y * rowBytes);
      }
      context.putImageData(image, 0, 0);
      requests.forEach(request => request.resolve(canvas));
    } catch (captureError) {
      const error = captureError instanceof Error
        ? captureError
        : new Error("The Flying World view could not be captured.");
      requests.forEach(request => request.reject(error));
    }
  }

  handleKeyboardPulse(key: string): void {
    const keyDirections: Record<string, { x: number; y: number; z: number; rudder: number; elevator: number }> = {
      w: { x: 0, y: 0, z: 1, rudder: 0, elevator: 0 },
      s: { x: 0, y: 0, z: -1, rudder: 0, elevator: 0 },
      a: { x: 0, y: 0, z: 0, rudder: -1, elevator: 0 },
      d: { x: 0, y: 0, z: 0, rudder: 1, elevator: 0 },
      e: { x: 0, y: 0, z: 0, rudder: 0, elevator: 1 },
      q: { x: 0, y: 0, z: 0, rudder: 0, elevator: -1 },
    };
    const direction = keyDirections[key.toLowerCase()];
    if (!direction) return;
    this.keyboardPulse = { ...direction, expiresAt: this.simulationTime + 0.16 };
  }

  setSkyMode(mode: FlyingWorldSkyMode): void {
    this.skyMode = mode;
    this.syncSkyDisplay();
  }

  setHudEnabled(enabled: boolean): void {
    if (this.disposed || this.hudEnabled === enabled) return;
    this.hudEnabled = enabled;
    if (enabled) {
      void this.rebuildHudConstellations(this.nightSkyTimestamp ?? new Date());
      this.onTelemetry?.(this.readTelemetry());
    } else {
      this.hudConstellationBuildId += 1;
    }
    this.updateHudVisibility();
  }

  async setNightSkyEnabled(enabled: boolean, tier: GiraffeTier): Promise<void> {
    if (this.disposed) return;

    const tierChanged = tier !== this.nightSkyTier;
    this.nightSkyTier = tier;
    if (!enabled) {
      if (!this.nightSkyEnabled && !this.nightSkyTexture && !this.nightSkyBackgroundTexture && !this.nightSkyPoints) return;
      this.nightSkyEnabled = false;
      this.clearNightSkyColorBuildTimer();
      this.applyNightSkyReflectionStrength();
      this.nightSkyTimestamp = null;
      this.nightSkyTimeBucket = -1;
      this.nightSkyRequestId += 1;
      this.cancelScheduledNightSkyBuild();
      this.cancelNightSkyFade(true);
      this.clearNightSkyRefreshTimer();
      const previousTexture = this.nightSkyTexture;
      const previousBackgroundTexture = this.nightSkyBackgroundTexture;
      this.nightSkyTexture = null;
      this.nightSkyBackgroundTexture = null;
      this.syncSkyDisplay();
      this.disposeNightSkyPoints();
      previousTexture?.dispose();
      previousBackgroundTexture?.dispose();
      return;
    }

    const justEnabled = !this.nightSkyEnabled;
    this.nightSkyEnabled = true;
    this.applyNightSkyReflectionStrength();
    if (justEnabled || !this.nightSkyTimestamp) {
      const now = this.astronomicalEnabled ? this.celestialManualTime ?? Date.now() : Date.now();
      this.nightSkyTimestamp = new Date(now);
      this.nightSkyTimeBucket = Math.floor(now / NIGHT_SKY_TIME_BUCKET_MS);
    }
    this.syncSkyDisplay();
    if (justEnabled || tierChanged || !this.nightSkyTexture) {
      this.scheduleNightSkyTextureBuild(this.nightSkyTimestamp);
    }
    if (!this.astronomicalEnabled && (justEnabled || !this.nightSkyRefreshTimer)) this.scheduleNightSkyRefresh();
  }

  setNightSkyColor(color: string): void {
    const nextColor = normalizeNightSkyColor(color);
    if (nextColor === this.nightSkyColor) return;
    this.nightSkyColor = nextColor;
    this.nightSkyRequestId += 1;
    this.cancelScheduledNightSkyBuild();
    this.clearNightSkyColorBuildTimer();
    if (!this.nightSkyEnabled || !this.nightSkyTimestamp || this.disposed) return;
    this.nightSkyColorBuildTimer = window.setTimeout(() => {
      this.nightSkyColorBuildTimer = null;
      this.scheduleNightSkyTextureBuild(this.nightSkyTimestamp);
    }, 180);
  }

  setNightSkyReflectionStrength(percent: number): void {
    this.nightSkyReflectionStrength = THREE.MathUtils.clamp(
      Number.isFinite(percent) ? percent : 100,
      0,
      150,
    );
    this.applyNightSkyReflectionStrength();
  }

  private clearNightSkyColorBuildTimer(): void {
    if (this.nightSkyColorBuildTimer === null) return;
    window.clearTimeout(this.nightSkyColorBuildTimer);
    this.nightSkyColorBuildTimer = null;
  }

  private applyNightSkyReflectionStrength(): void {
    const nightMultiplier = this.nightSkyEnabled || this.astronomicalEnabled ? this.nightSkyReflectionStrength / 100 : 1;
    const applyToMaterial = (material: THREE.Material) => {
      if (!(material instanceof THREE.MeshStandardMaterial)) return;
      const baseIntensity = this.nightReflectionBaseIntensities.get(material) ?? material.envMapIntensity;
      this.nightReflectionBaseIntensities.set(material, baseIntensity);
      material.envMapIntensity = baseIntensity * nightMultiplier;
    };
    this.balloonVisual.traverse(object => {
      if (!(object instanceof THREE.Mesh)) return;
      const materials = Array.isArray(object.material) ? object.material : [object.material];
      materials.forEach(applyToMaterial);
    });
    if (this.waterSurface) applyToMaterial(this.waterSurface.material);
  }

  setPanoramaFrame(headingDegrees: number, horizonDegrees: number): void {
    this.panoramaHeading = THREE.MathUtils.clamp(headingDegrees, -180, 180);
    this.panoramaHorizon = THREE.MathUtils.clamp(horizonDegrees, -45, 45);
    const heading = this.astronomicalEnabled ? 0 : THREE.MathUtils.degToRad(this.panoramaHeading);
    const horizon = this.astronomicalEnabled ? 0 : THREE.MathUtils.degToRad(this.panoramaHorizon);
    this.scene.backgroundRotation.set(horizon, heading, 0);
    this.scene.environmentRotation.set(horizon, heading, 0);
    const panoramaRotation = new THREE.Euler(horizon, heading, 0);
    this.nightSkyPoints?.quaternion.setFromEuler(panoramaRotation).invert();
    this.hudConstellationGroup?.quaternion.setFromEuler(panoramaRotation).invert();
  }

  setSkyPhotoFrame(zoomPercent: number, offsetXPercent: number, offsetYPercent: number): void {
    this.skyPhotoZoom = THREE.MathUtils.clamp(zoomPercent, 100, 300) / 100;
    this.skyPhotoOffsetX = THREE.MathUtils.clamp(offsetXPercent, -100, 100) / 100;
    this.skyPhotoOffsetY = THREE.MathUtils.clamp(offsetYPercent, -100, 100) / 100;
    this.updateSkyPhotoTextureFrame();
  }

  setFloorMode(mode: FlyingWorldFloorMode): void {
    this.floorMode = mode;
    this.updateFloorSurface();
  }

  setFloorColor(color: string): void {
    this.floorColor = color;
    this.updateFloorSurface();
  }

  setTileDensity(density: number): void {
    this.tileDensity = THREE.MathUtils.clamp(density, 1, 240);
    this.updateFloorSurface();
  }

  setTerrainReflection(reflectionPercent: number): void {
    const reflection = THREE.MathUtils.clamp(reflectionPercent, 0, 100) / 100;
    this.terrainMaterial.metalness = 0.03 + reflection * 0.94;
    this.terrainMaterial.roughness = 0.88 - reflection * 0.78;
    this.terrainMaterial.envMapIntensity = 0.55 + reflection * 1.1;
    this.terrainMaterial.needsUpdate = true;
  }

  setRiverTint(enabled: boolean, color: string, opacityPercent = 2): void {
    this.riverTintUniforms.enabled.value = enabled ? 1 : 0;
    this.riverTintUniforms.color.value.set(color);
    this.riverTintUniforms.opacity.value = THREE.MathUtils.clamp(opacityPercent, 0, 100) / 100;
  }

  setTerrainRelief(depth: number, roundness: number, spacingPercent = this.terrainSpacingPercent): void {
    const nextDepth = THREE.MathUtils.clamp(depth, 0, TERRAIN_MAX_DEPTH);
    const nextRoundness = THREE.MathUtils.clamp(roundness, 0, 100);
    const nextSpacing = THREE.MathUtils.clamp(
      spacingPercent,
      TERRAIN_MIN_SPACING_PERCENT,
      TERRAIN_MAX_SPACING_PERCENT,
    );
    if (nextDepth === this.terrainDepth
      && nextRoundness === this.terrainRoundness
      && nextSpacing === this.terrainSpacingPercent) return;
    this.terrainDepth = nextDepth;
    this.terrainRoundness = nextRoundness;
    this.terrainSpacingPercent = nextSpacing;

    if (this.terrainSource !== "procedural") return;
    if (this.terrainUpdateTimer !== null) window.clearTimeout(this.terrainUpdateTimer);
    this.terrainUpdateTimer = window.setTimeout(this.applyTerrainRelief, 140);
  }

  async setTerrainSource(source: FlyingWorldTerrainSource): Promise<void> {
    if (source === "procedural") {
      this.terrainSourceRevision += 1;
      this.terrainBaseElevationMeters = null;
      if (this.terrainSource === "procedural") return;
      this.terrainSource = "procedural";
      if (this.terrainUpdateTimer !== null) window.clearTimeout(this.terrainUpdateTimer);
      this.terrainUpdateTimer = null;
      this.clearIslandHomeWaterSurface();
      this.terrainGridSegments = TERRAIN_SEGMENTS;
      this.terrainGridSize = TERRAIN_SIZE;
      this.terrainGridXCoordinates = null;
      this.terrainGridZCoordinates = null;
      const previousGeometry = this.terrainMesh.geometry;
      const previousGroundGeometry = this.ground.geometry;
      this.terrainMesh.geometry = createTerrainGeometry(
        this.terrainDepth,
        this.terrainRoundness,
        this.terrainSpacingPercent,
      );
      this.terrainMesh.name = "perlin-rolling-ground";
      this.terrainMesh.visible = this.terrainDepth > 0;
      this.ground.geometry = this.terrainDepth > 0
        ? createDistantGroundGeometry()
        : createFullGroundGeometry();
      previousGeometry.dispose();
      previousGroundGeometry.dispose();
      this.rebuildTerrainCollider();
      return;
    }

    if (this.terrainSource === source && this.waterSurface) return;
    const requestRevision = ++this.terrainSourceRevision;
    if (this.terrainUpdateTimer !== null) window.clearTimeout(this.terrainUpdateTimer);
    this.terrainUpdateTimer = null;

    let data: IslandHomeTerrainData | ExpandedIslandHomeTerrainData;
    try {
      data = source === "island-home-expanded"
        ? await loadExpandedIslandHomeTerrainData()
        : await loadIslandHomeTerrainData();
    } catch (error) {
      if (requestRevision === this.terrainSourceRevision) {
        this.terrainSource = "procedural";
        this.terrainBaseElevationMeters = null;
      }
      throw error;
    }
    if (this.disposed || requestRevision !== this.terrainSourceRevision) return;

    const previousTerrainGeometry = this.terrainMesh.geometry;
    const previousGroundGeometry = this.ground.geometry;
    this.clearIslandHomeWaterSurface();
    this.terrainSource = source;
    this.terrainBaseElevationMeters = data.hydro.baseElevationMeters;
    if (source === "island-home-expanded") {
      if (!("meshHeights" in data)) {
        throw new Error("The expanded Island Home elevation tile is missing.");
      }
      const expandedTerrain = createExpandedIslandHomeTerrainGeometry(data);
      this.terrainMesh.geometry = expandedTerrain.geometry;
      this.terrainMesh.name = "island-home-expanded-3dep-terrain";
      this.terrainGridSegments = EXPANDED_ISLAND_HOME_TERRAIN_SEGMENTS;
      this.terrainGridSize = EXPANDED_ISLAND_HOME_TERRAIN_SPAN;
      this.terrainGridXCoordinates = expandedTerrain.xCoordinates;
      this.terrainGridZCoordinates = expandedTerrain.zCoordinates;
    } else {
      if (!("heights" in data)) {
        throw new Error("The Island Home center elevation tile is missing.");
      }
      this.terrainMesh.geometry = createIslandHomeTerrainGeometry(data);
      this.terrainMesh.name = "island-home-3dep-terrain";
      this.terrainGridSegments = ISLAND_HOME_GRID_WIDTH - 1;
      this.terrainGridSize = ISLAND_HOME_TERRAIN_SPAN;
      this.terrainGridXCoordinates = null;
      this.terrainGridZCoordinates = null;
    }
    this.terrainMesh.visible = true;
    this.ground.geometry = createDistantGroundGeometry(
      source === "island-home-expanded"
        ? EXPANDED_ISLAND_HOME_TERRAIN_SPAN
        : TERRAIN_SIZE,
    );
    previousTerrainGeometry.dispose();
    previousGroundGeometry.dispose();

    const waterMaterial = new THREE.MeshStandardMaterial({
      color: "#c5e3e6",
      roughness: 0.075,
      metalness: 0.97,
      envMapIntensity: 1.9,
      side: THREE.DoubleSide,
    });
    installGroundXrayShader(waterMaterial, this.groundXrayUniforms, this.riverTintUniforms);
    const waterGeometry = source === "island-home-expanded"
      ? createExpandedWaterGeometry((data as ExpandedIslandHomeTerrainData).hydro)
      : createIslandHomeWaterGeometry((data as IslandHomeTerrainData).hydro);
    const waterSurface = new THREE.Mesh(waterGeometry, waterMaterial);
    waterSurface.name = source === "island-home-expanded"
      ? "island-home-expanded-3dhp-water-surface"
      : "fort-loudoun-lake-water-surface";
    waterSurface.receiveShadow = true;
    this.scene.add(waterSurface);
    this.waterSurface = waterSurface;
    this.applyNightSkyReflectionStrength();
    if (!this.laserRayTargets.includes(waterSurface)) this.laserRayTargets.push(waterSurface);

    this.rebuildTerrainCollider();
    this.rebuildWaterCollider(waterSurface);
  }

  setCgdLandmarkScale(scale: number): void {
    this.cgdLandmarkScale = THREE.MathUtils.clamp(scale, 10, 80);
    if (!this.cgdLandmark) return;
    this.cgdLandmark.scale.setScalar(this.cgdLandmarkScale);

    this.replaceCgdLandmarkCollider(this.cgdColliderDetail);
  }

  async setSkyImage(image: Blob): Promise<void> {
    this.assertSupportedImage(image);
    const photoTexture = await this.loadTexture(image, false);
    const panoramaTexture = photoTexture.clone();
    panoramaTexture.mapping = THREE.EquirectangularReflectionMapping;
    panoramaTexture.wrapS = THREE.RepeatWrapping;
    panoramaTexture.wrapT = THREE.ClampToEdgeWrapping;
    panoramaTexture.repeat.set(1, 1);
    panoramaTexture.offset.set(0, 0);
    panoramaTexture.needsUpdate = true;
    if (this.disposed) {
      photoTexture.dispose();
      panoramaTexture.dispose();
      return;
    }
    this.skyImage?.dispose();
    this.skyPhotoTexture?.dispose();
    this.skyImage = panoramaTexture;
    this.skyPhotoTexture = photoTexture;
    this.updateSkyPhotoTextureFrame();
    this.syncSkyDisplay();
  }

  clearSkyImage(): void {
    if (this.skyImage) this.skyImage.dispose();
    if (this.skyPhotoTexture) this.skyPhotoTexture.dispose();
    this.skyImage = null;
    this.skyPhotoTexture = null;
    this.syncSkyDisplay();
  }

  private async rebuildHudConstellations(timestamp: Date): Promise<void> {
    const timestampMs = timestamp.getTime();
    if (this.hudConstellationGroup && this.hudConstellationTimestampMs === timestampMs) return;
    const requestId = ++this.hudConstellationBuildId;
    try {
      const data: CosmodialConstellationSky = await createCosmodialConstellationSky(timestamp, this.celestialObserver);
      if (this.disposed || !this.hudEnabled || requestId !== this.hudConstellationBuildId) return;
      const next = createConstellationOverlay(data);
      this.disposeHudObject(this.hudConstellationGroup);
      this.hudConstellationGroup = next;
      this.hudConstellationTimestampMs = timestampMs;
      this.scene.add(next);
      this.setPanoramaFrame(this.panoramaHeading, this.panoramaHorizon);
      this.updateHudVisibility();
      this.updateNightSkyPointField();
    } catch (error) {
      if (this.disposed || !this.hudEnabled || requestId !== this.hudConstellationBuildId) return;
      console.error("[Flying World] Could not build the constellation HUD.", error);
    }
  }

  private updateHudVisibility(): void {
    this.hudTargetGroup.visible = this.hudEnabled;
    this.hudReadout.sprite.visible = this.hudEnabled;
    if (this.hudConstellationGroup) this.hudConstellationGroup.visible = this.hudEnabled;
    if (!this.hudEnabled) this.moonHud.sprite.visible = false;
  }

  private updateHudScene(): void {
    if (!this.hudEnabled) return;
    placeFlightHudReadout(
      this.hudReadout,
      this.camera,
      this.container.clientWidth,
      this.container.clientHeight,
    );

    const landmark = this.cgdLandmarkBody?.translation();
    if (landmark) {
      this.hudLandmarkPositionScratch.set(landmark.x, landmark.y, landmark.z);
      placeGroundTargetMarker(
        this.landmarkHudMarker,
        this.hudLandmarkPositionScratch,
        this.camera,
        this.container.clientHeight,
      );
    } else {
      this.landmarkHudMarker.visible = false;
    }

    if (this.murmurationEnabled) {
      this.hudSwarmPositionScratch.set(MURMURATION_CENTER.x, MURMURATION_CENTER.y, MURMURATION_CENTER.z);
      placeGroundTargetMarker(
        this.murmurationHudMarker,
        this.hudSwarmPositionScratch,
        this.camera,
        this.container.clientHeight,
      );
    } else {
      this.murmurationHudMarker.visible = false;
    }
  }

  private disposeHudObject(object: THREE.Object3D | null): void {
    if (!object) return;
    object.parent?.remove(object);
    object.traverse(child => {
      if (child instanceof THREE.Sprite) {
        const material = child.material as THREE.SpriteMaterial;
        material.map?.dispose();
        material.dispose();
      } else if (child instanceof THREE.LineSegments) {
        child.geometry.dispose();
        const material = child.material;
        if (Array.isArray(material)) material.forEach(entry => entry.dispose());
        else material.dispose();
      }
    });
  }

  private syncSkyDisplay(): void {
    this.celestialRenderer.setReflectionStarsVisible(this.nightSkyEnabled);
    const activeNightTexture = this.nightSkyEnabled ? this.nightSkyTexture : null;
    const activeNightBackground = this.nightSkyEnabled
      ? this.nightSkyBackgroundTexture ?? this.fallbackNightSkyBackground
      : null;
    const regularSky = this.skyImage ?? this.fallbackSky;
    const astronomical = this.astronomicalEnabled && Boolean(this.celestialSnapshot);
    this.celestialRenderer.group.visible = astronomical && !this.settings.xrayEnabled;
    this.scene.environment = astronomical ? this.celestialRenderer.getReflectionEnvironment(this.renderer) : activeNightTexture ?? regularSky;
    if (this.nightSkyPoints) {
      this.nightSkyPoints.visible = this.nightSkyEnabled
        && (this.skyMode === "panorama" || astronomical)
        && Boolean(activeNightTexture || astronomical);
    }

    if (this.skyMode === "panorama" || astronomical) {
      this.scene.background = astronomical ? null : activeNightBackground ?? regularSky;
      this.skyPhotoPlane.visible = false;
    } else {
      this.scene.background = this.fallbackSky;
      const material = this.skyPhotoPlane.material;
      const nextMap = this.skyPhotoTexture;
      if (material.map !== nextMap) {
        material.map = nextMap;
        material.needsUpdate = true;
      }
      this.skyPhotoPlane.visible = Boolean(nextMap);
      this.updateSkyPhotoPlane();
    }
    this.setPanoramaFrame(this.panoramaHeading, this.panoramaHorizon);
  }

  private replaceNightSkyPoints(assets: CosmodialSkyAssets): void {
    this.disposeNightSkyPoints();
    this.nightSkyZoomScale = assets.zoomScaleForFov;
    if (assets.pointStars.length === 0) return;

    const positions = new Float32Array(assets.pointStars.length * 3);
    const colors = new Float32Array(assets.pointStars.length * 3);
    const magnitudes = new Float32Array(assets.pointStars.length);
    const alphaScales = new Float32Array(assets.pointStars.length);
    const color = new THREE.Color();

    assets.pointStars.forEach((star, index) => {
      const offset = index * 3;
      positions[offset] = star.direction[0];
      positions[offset + 1] = star.direction[1];
      positions[offset + 2] = star.direction[2];
      color.setRGB(star.color[0], star.color[1], star.color[2], THREE.SRGBColorSpace);
      colors[offset] = color.r;
      colors[offset + 1] = color.g;
      colors[offset + 2] = color.b;
      magnitudes[index] = star.magnitude;
      alphaScales[index] = star.alphaScale;
    });

    const geometry = new THREE.BufferGeometry();
    geometry.setAttribute("position", new THREE.BufferAttribute(positions, 3));
    geometry.setAttribute("starColor", new THREE.BufferAttribute(colors, 3));
    geometry.setAttribute("starMagnitude", new THREE.BufferAttribute(magnitudes, 1));
    geometry.setAttribute("starAlphaScale", new THREE.BufferAttribute(alphaScales, 1));
    geometry.computeBoundingSphere();

    const gl = this.renderer.getContext();
    const pointSizeRange = gl.getParameter(gl.ALIASED_POINT_SIZE_RANGE) as ArrayLike<number> | null;
    const maxPointSize = Number.isFinite(pointSizeRange?.[1]) ? pointSizeRange![1] : 64;
    const material = createCosmodialStarPointMaterial(assets.starSizeConstants, maxPointSize);
    material.uniforms.uDpr.value = this.renderer.getPixelRatio();
    const pointCloud = new THREE.Points(geometry, material);
    pointCloud.name = "cosmodial-magnitude-star-points";
    pointCloud.frustumCulled = false;
    pointCloud.renderOrder = 1;
    pointCloud.position.copy(this.camera.position);
    pointCloud.scale.setScalar(this.camera.far * 0.99);
    this.nightSkyPoints = pointCloud;
    this.scene.add(pointCloud);
    this.setPanoramaFrame(this.panoramaHeading, this.panoramaHorizon);
    this.updateNightSkyPointField();
  }

  private disposeNightSkyPoints(): void {
    if (!this.nightSkyPoints) {
      this.nightSkyZoomScale = null;
      return;
    }
    this.scene.remove(this.nightSkyPoints);
    this.nightSkyPoints.geometry.dispose();
    this.nightSkyPoints.material.dispose();
    this.nightSkyPoints = null;
    this.nightSkyZoomScale = null;
  }

  private updateNightSkyPointField(): void {
    this.celestialRenderer.update(this.camera, this.renderer.getPixelRatio());
    if (this.astronomicalEnabled && this.celestialSnapshot) {
      this.scene.environment = this.celestialRenderer.getReflectionEnvironment(this.renderer);
    }
    this.moonHud.update(this.camera, this.celestialSnapshot, this.moonSize,
      this.hudEnabled && this.astronomicalEnabled && !this.settings.xrayEnabled, this.container.clientHeight);
    const points = this.nightSkyPoints;
    if (points) {
      points.position.copy(this.camera.position);
      points.scale.setScalar(this.camera.far * 0.99);
      points.material.uniforms.uZoom.value = this.nightSkyZoomScale?.(this.camera.fov) ?? 1;
      points.material.uniforms.uDpr.value = this.renderer.getPixelRatio();
    }
    if (this.hudConstellationGroup) {
      this.hudConstellationGroup.position.copy(this.camera.position);
      this.hudConstellationGroup.scale.setScalar(this.camera.far * 0.99);
    }
    this.updateHudScene();
  }

  private setNightSkyPointFade(opacity: number): void {
    if (this.nightSkyPoints) {
      const daylight = this.astronomicalEnabled ? this.celestialSnapshot?.atmosphere.starDayFade ?? 1 : 1;
      this.nightSkyPoints.material.uniforms.uSkyFade.value = THREE.MathUtils.clamp(opacity * daylight, 0, 1);
    }
  }

  private async rebuildNightSkyTexture(timestamp: Date | null): Promise<void> {
    if (!timestamp || !this.nightSkyEnabled || this.disposed) return;
    const requestId = ++this.nightSkyRequestId;
    const timestampCopy = new Date(timestamp.getTime());
    const tier = this.nightSkyTier;

    try {
      const assets = await createCosmodialSkyAssets(tier, timestampCopy, this.nightSkyColor, this.celestialObserver);
      if (this.disposed || !this.nightSkyEnabled || requestId !== this.nightSkyRequestId) return;

      const texture = new THREE.CanvasTexture(assets.reflectionCanvas);
      texture.mapping = THREE.EquirectangularReflectionMapping;
      texture.colorSpace = THREE.SRGBColorSpace;
      texture.wrapS = THREE.RepeatWrapping;
      texture.wrapT = THREE.ClampToEdgeWrapping;
      texture.minFilter = THREE.LinearMipmapLinearFilter;
      texture.magFilter = THREE.LinearFilter;
      texture.generateMipmaps = true;
      texture.needsUpdate = true;

      const backgroundTexture = new THREE.CanvasTexture(assets.backgroundCanvas);
      backgroundTexture.mapping = THREE.EquirectangularReflectionMapping;
      backgroundTexture.colorSpace = THREE.SRGBColorSpace;
      backgroundTexture.wrapS = THREE.RepeatWrapping;
      backgroundTexture.wrapT = THREE.ClampToEdgeWrapping;
      backgroundTexture.minFilter = THREE.LinearMipmapLinearFilter;
      backgroundTexture.magFilter = THREE.LinearFilter;
      backgroundTexture.generateMipmaps = true;
      backgroundTexture.needsUpdate = true;

      const previousTexture = this.nightSkyTexture;
      const previousBackgroundTexture = this.nightSkyBackgroundTexture;
      this.nightSkyTexture = texture;
      this.nightSkyBackgroundTexture = backgroundTexture;
      this.nightSkyZoomScale = assets.zoomScaleForFov;
      this.replaceNightSkyPoints(assets);
      this.celestialRenderer.setReflectionStars(assets.pointStars);
      if (this.hudEnabled) void this.rebuildHudConstellations(timestampCopy);
      this.syncSkyDisplay();
      this.startNightSkyFade(Boolean(previousTexture));
      previousTexture?.dispose();
      previousBackgroundTexture?.dispose();
    } catch (error) {
      if (this.disposed || !this.nightSkyEnabled || requestId !== this.nightSkyRequestId) return;
      const previousTexture = this.nightSkyTexture;
      const previousBackgroundTexture = this.nightSkyBackgroundTexture;
      this.nightSkyTexture = null;
      this.nightSkyBackgroundTexture = null;
      this.syncSkyDisplay();
      this.disposeNightSkyPoints();
      previousTexture?.dispose();
      previousBackgroundTexture?.dispose();
      console.error("[Flying World] Could not build the Cosmodial night sky.", error);
    }
  }

  private scheduleNightSkyTextureBuild(timestamp: Date | null): void {
    this.cancelScheduledNightSkyBuild();
    if (!timestamp || !this.nightSkyEnabled || this.disposed) return;

    const requestId = ++this.nightSkyRequestId;
    const build = () => {
      this.pendingNightSkyBuild = null;
      if (this.disposed || !this.nightSkyEnabled || requestId !== this.nightSkyRequestId) return;
      void this.rebuildNightSkyTexture(timestamp);
    };
    const idleWindow = window as typeof window & {
      requestIdleCallback?: (callback: () => void, options?: { timeout: number }) => number;
      cancelIdleCallback?: (handle: number) => void;
    };

    if (idleWindow.requestIdleCallback) {
      const id = idleWindow.requestIdleCallback(build, { timeout: 600 });
      this.pendingNightSkyBuild = { kind: "idle", id };
    } else {
      const id = window.setTimeout(build, 250);
      this.pendingNightSkyBuild = { kind: "timeout", id };
    }
  }

  private cancelScheduledNightSkyBuild(): void {
    if (!this.pendingNightSkyBuild) return;
    if (this.pendingNightSkyBuild.kind === "idle") {
      const idleWindow = window as typeof window & {
        cancelIdleCallback?: (handle: number) => void;
      };
      idleWindow.cancelIdleCallback?.(this.pendingNightSkyBuild.id);
    } else {
      window.clearTimeout(this.pendingNightSkyBuild.id);
    }
    this.pendingNightSkyBuild = null;
  }

  private startNightSkyFade(isReplacement: boolean): void {
    this.cancelNightSkyFade(false);
    if (this.astronomicalEnabled && this.celestialSnapshot) {
      this.setNightSkyPointFade(1);
      this.scene.environmentIntensity = this.baseSkyEnvironmentIntensity;
      this.scene.backgroundIntensity = this.baseSkyBackgroundIntensity;
      return;
    }
    const fadeToken = this.nightSkyFadeToken;
    const durationMs = 700;
    const initialIntensityFactor = isReplacement ? 0.85 : 0.18;
    const startBackgroundIntensity = isReplacement
      ? Math.min(this.scene.backgroundIntensity, this.baseSkyBackgroundIntensity * initialIntensityFactor)
      : this.baseSkyBackgroundIntensity * initialIntensityFactor;
    const startEnvironmentIntensity = isReplacement
      ? Math.min(this.scene.environmentIntensity, this.baseSkyEnvironmentIntensity * initialIntensityFactor)
      : this.baseSkyEnvironmentIntensity * initialIntensityFactor;
    const startTime = performance.now();

    this.scene.environmentIntensity = startEnvironmentIntensity;
    this.scene.backgroundIntensity = this.skyMode === "panorama"
      ? startBackgroundIntensity
      : this.baseSkyBackgroundIntensity;
    this.setNightSkyPointFade(initialIntensityFactor);

    const fade = (now: number) => {
      if (this.disposed || !this.nightSkyEnabled || fadeToken !== this.nightSkyFadeToken) {
        this.nightSkyFadeRafId = null;
        return;
      }

      const progress = Math.min(1, Math.max(0, (now - startTime) / durationMs));
      const eased = progress * progress * (3 - 2 * progress);
      this.scene.environmentIntensity = startEnvironmentIntensity
        + (this.baseSkyEnvironmentIntensity - startEnvironmentIntensity) * eased;
      this.scene.backgroundIntensity = this.skyMode === "panorama"
        ? startBackgroundIntensity
          + (this.baseSkyBackgroundIntensity - startBackgroundIntensity) * eased
        : this.baseSkyBackgroundIntensity;
      this.setNightSkyPointFade(initialIntensityFactor + (1 - initialIntensityFactor) * eased);

      if (progress < 1) {
        this.nightSkyFadeRafId = requestAnimationFrame(fade);
      } else {
        this.scene.environmentIntensity = this.baseSkyEnvironmentIntensity;
        this.scene.backgroundIntensity = this.baseSkyBackgroundIntensity;
        this.setNightSkyPointFade(1);
        this.nightSkyFadeRafId = null;
      }
    };

    this.nightSkyFadeRafId = requestAnimationFrame(fade);
  }

  private cancelNightSkyFade(restoreIntensity: boolean): void {
    this.nightSkyFadeToken += 1;
    if (this.nightSkyFadeRafId !== null) {
      cancelAnimationFrame(this.nightSkyFadeRafId);
      this.nightSkyFadeRafId = null;
    }
    if (restoreIntensity) {
      this.scene.environmentIntensity = this.baseSkyEnvironmentIntensity;
      this.scene.backgroundIntensity = this.baseSkyBackgroundIntensity;
      this.setNightSkyPointFade(this.nightSkyEnabled ? 1 : 0);
    }
  }

  private scheduleNightSkyRefresh(): void {
    this.clearNightSkyRefreshTimer();
    if (!this.nightSkyEnabled || this.disposed || this.astronomicalEnabled) return;
    const remainder = Date.now() % NIGHT_SKY_TIME_BUCKET_MS;
    const delay = NIGHT_SKY_TIME_BUCKET_MS - remainder + 25;
    this.nightSkyRefreshTimer = window.setTimeout(() => {
      this.nightSkyRefreshTimer = null;
      if (!this.nightSkyEnabled || this.disposed) return;
      const now = Date.now();
      const bucket = Math.floor(now / NIGHT_SKY_TIME_BUCKET_MS);
      if (bucket !== this.nightSkyTimeBucket) {
        this.nightSkyTimeBucket = bucket;
        this.nightSkyTimestamp = new Date(now);
        void this.rebuildNightSkyTexture(this.nightSkyTimestamp);
      }
      this.scheduleNightSkyRefresh();
    }, delay);
  }

  private clearNightSkyRefreshTimer(): void {
    if (this.nightSkyRefreshTimer === null) return;
    window.clearTimeout(this.nightSkyRefreshTimer);
    this.nightSkyRefreshTimer = null;
  }

  private updateSkyPhotoPlane(): void {
    const distance = 900;
    const height = 2 * distance * Math.tan(THREE.MathUtils.degToRad(this.camera.fov / 2));
    const width = height * this.camera.aspect;
    this.skyPhotoPlane.scale.set(width / 2, height / 2, 1);
    const cameraForward = this.camera.getWorldDirection(this.temporaryVector);
    this.skyPhotoPlane.position.copy(this.camera.position).addScaledVector(cameraForward, distance);
    this.skyPhotoPlane.quaternion.copy(this.camera.quaternion);
  }

  private updateSkyPhotoTextureFrame(): void {
    const texture = this.skyPhotoTexture;
    if (!texture) return;
    const image = texture.image as { width?: number; height?: number } | undefined;
    const imageWidth = image?.width ?? 1;
    const imageHeight = image?.height ?? 1;
    const imageAspect = imageWidth / Math.max(1, imageHeight);
    const viewAspect = Math.max(0.01, this.camera.aspect);
    let coverX = 1;
    let coverY = 1;
    if (imageAspect > viewAspect) coverX = viewAspect / imageAspect;
    else coverY = imageAspect / viewAspect;
    const repeatX = THREE.MathUtils.clamp(coverX / this.skyPhotoZoom, 0.01, 1);
    const repeatY = THREE.MathUtils.clamp(coverY / this.skyPhotoZoom, 0.01, 1);
    const xTravel = 1 - repeatX;
    const yTravel = 1 - repeatY;
    texture.wrapS = THREE.ClampToEdgeWrapping;
    texture.wrapT = THREE.ClampToEdgeWrapping;
    texture.repeat.set(repeatX, repeatY);
    texture.offset.set(
      THREE.MathUtils.clamp((1 - repeatX) / 2 + this.skyPhotoOffsetX * xTravel / 2, 0, xTravel),
      THREE.MathUtils.clamp((1 - repeatY) / 2 + this.skyPhotoOffsetY * yTravel / 2, 0, yTravel),
    );
    texture.updateMatrix();
  }

  async setFloorImage(image: Blob): Promise<void> {
    this.assertSupportedImage(image);
    const texture = await this.loadTexture(image, false);
    if (this.disposed) {
      texture.dispose();
      return;
    }
    const previous = this.floorImage;
    this.floorImage = texture;
    this.floorMode = "image";
    this.updateFloorSurface();
    if (previous) previous.dispose();
  }

  clearFloorImage(): void {
    if (this.floorImage) this.floorImage.dispose();
    this.floorImage = null;
    if (this.floorMode === "image") this.floorMode = "checker";
    this.updateFloorSurface();
  }

  resetScene(): void {
    if (!this.world || !this.balloonBody) return;
    this.heldNumpadKeys.clear();
    this.keyboardPulse = null;
    this.settings.thrust = 0;
    this.settings.rocketMode = false;
    this.settings.nuclearMode = false;
    this.settings.rudder = 0;
    this.settings.elevator = 0;
    this.settings.paused = false;
    this.pausedLookYaw = 0;
    this.pausedLookPitch = 0;
    this.cameraBaseOrientationReady = false;
    this.murmurationClock = 0;
    this.murmurationTrailClock = 0;
    this.setRiverMurmurationPulse(null);
    this.murmurationSimulation.clearTrail();
    for (const moving of this.movingBodies) {
      moving.body.setTranslation({
        x: moving.startPosition.x,
        y: moving.startPosition.y,
        z: moving.startPosition.z,
      }, true);
      moving.body.setRotation({
        x: moving.startRotation.x,
        y: moving.startRotation.y,
        z: moving.startRotation.z,
        w: moving.startRotation.w,
      }, true);
      moving.body.setLinvel({ x: 0, y: 0, z: 0 }, true);
      moving.body.setAngvel({ x: 0, y: 0, z: 0 }, true);
      moving.body.resetForces(true);
      moving.body.resetTorques(true);
    }
    this.balloonBody.setTranslation({ x: 0, y: 8, z: 0 }, true);
    this.balloonBody.setRotation({ x: 0, y: 0, z: 0, w: 1 }, true);
    this.balloonBody.setLinvel({ x: 0, y: 0, z: 0 }, true);
    this.balloonBody.setAngvel({ x: 0, y: 0, z: 0 }, true);
    this.balloonBody.resetForces(true);
    this.balloonBody.resetTorques(true);
    this.accumulator = 0;
    this.simulationTime = 0;
    this.easyHeading = 0;
    this.compassHeadingRadians = 0;
    this.easyVisualPitch = 0;
    this.verticalManeuver = null;
    this.verticalManeuverRecovering = false;
    this.hasVerticalManeuverReturnOrientation = false;
    this.impactWiggleAmplitude = 0;
    this.impactWiggleStartTime = 0;
    this.lastRecoveryImpactTime = -Infinity;
    this.cameraResetPending = true;
    this.rocketHistoryValid = false;
    this.lastFrameTime = performance.now();
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    this.celestialSession.invalidate();
    this.clearCelestialTimer();
    document.removeEventListener("visibilitychange", this.handleCelestialVisibility);
    this.celestialRenderer.dispose();
    this.moonHud.dispose();
    this.nightSkyRequestId += 1;
    this.hudConstellationBuildId += 1;
    this.cancelScheduledNightSkyBuild();
    this.clearNightSkyColorBuildTimer();
    this.cancelNightSkyFade(false);
    this.clearNightSkyRefreshTimer();
    const captureError = new Error("The Flying World scene closed before the screenshot was captured.");
    this.pendingFrameCaptures.splice(0).forEach(request => request.reject(captureError));
    cancelAnimationFrame(this.rafId);
    if (this.terrainUpdateTimer !== null) window.clearTimeout(this.terrainUpdateTimer);
    this.resizeObserver?.disconnect();
    if (!this.resizeObserver) window.removeEventListener("resize", this.resize);
    this.activeCollisionRipples.clear();
    this.collisionRippleTargets.clear();
    this.eventQueue?.free();
    this.eventQueue = null;
    this.world?.free();
    this.world = null;
    this.renderer.setAnimationLoop(null);
    this.disposeNightSkyPoints();
    this.disposeHudObject(this.hudConstellationGroup);
    this.disposeHudObject(this.hudTargetGroup);
    this.disposeHudObject(this.hudReadout.sprite);
    this.scene.traverse(object => {
      if (object instanceof THREE.Mesh || object instanceof THREE.InstancedMesh || object instanceof THREE.LineSegments) {
        object.geometry.dispose();
        const material = object.material;
        if (Array.isArray(material)) material.forEach(entry => entry.dispose());
        else material.dispose();
      }
    });
    this.skyImage?.dispose();
    this.skyPhotoTexture?.dispose();
    this.nightSkyTexture?.dispose();
    this.nightSkyBackgroundTexture?.dispose();
    this.nightSkyTexture = null;
    this.nightSkyBackgroundTexture = null;
    this.floorImage?.dispose();
    this.laserPulseGeometry.dispose();
    this.laserPulseMaterial.dispose();
    this.laserHitTexture.dispose();
    this.laserHitMarker.material.dispose();
    this.fallbackSky.dispose();
    this.fallbackNightSkyBackground.dispose();
    this.groundChecker.dispose();
    this.rocketSceneTarget.dispose();
    this.sharpNightSkyTarget.dispose();
    this.sharpHudTarget.dispose();
    this.xrayDepthTarget.dispose();
    this.rocketHistoryTargets.forEach(target => target.dispose());
    this.rocketPostQuad.geometry.dispose();
    this.rocketTrailMaterial.dispose();
    this.rocketPresentMaterial.dispose();
    this.renderer.dispose();
    this.renderer.domElement.remove();
  }

  private assertSupportedImage(image: Blob): void {
    if (!image.type.startsWith("image/")) throw new Error("Choose an image file.");
    if (image.size > MAX_IMAGE_SIZE) throw new Error("That image is larger than 25 MB. Please choose a smaller image.");
  }

  private async loadTexture(image: Blob, equirectangular: boolean): Promise<THREE.Texture> {
    const url = URL.createObjectURL(image);
    try {
      const texture = await new Promise<THREE.Texture>((resolve, reject) => {
        new THREE.TextureLoader().load(
          url,
          loaded => resolve(loaded),
          undefined,
          () => reject(new Error("The selected image could not be decoded.")),
        );
      });
      texture.colorSpace = THREE.SRGBColorSpace;
      if (equirectangular) texture.mapping = THREE.EquirectangularReflectionMapping;
      else {
        texture.wrapS = THREE.ClampToEdgeWrapping;
        texture.wrapT = THREE.ClampToEdgeWrapping;
      }
      texture.anisotropy = Math.min(8, this.renderer.capabilities.getMaxAnisotropy());
      texture.needsUpdate = true;
      return texture;
    } finally {
      URL.revokeObjectURL(url);
    }
  }

  private createBalloonBody(): void {
    const rapier = this.rapier;
    const world = this.world;
    if (!rapier || !world) return;
    const body = world.createRigidBody(
      rapier.RigidBodyDesc.dynamic()
        .setTranslation(0, 8, 0)
        .setLinearDamping(0.035)
        .setAngularDamping(0.78)
        .setCcdEnabled(true),
    );
    this.balloonCollisionSupportVertices.length = 0;
    this.balloonCollisionBoundingRadius = 0;
    const includeSupportPoint = (point: THREE.Vector3): void => {
      this.balloonCollisionSupportVertices.push(point);
      this.balloonCollisionBoundingRadius = Math.max(
        this.balloonCollisionBoundingRadius,
        point.length(),
      );
    };
    const hullPosition = this.balloonHullGeometry.getAttribute("position");
    const vertices = Float32Array.from(hullPosition.array as ArrayLike<number>);
    for (let index = 0; index < hullPosition.count; index += 1) {
      includeSupportPoint(new THREE.Vector3(
        hullPosition.getX(index),
        hullPosition.getY(index),
        hullPosition.getZ(index),
      ));
    }
    const hull = rapier.ColliderDesc.convexHull(vertices);
    if (!hull) throw new Error("Rapier could not create the dirigible's collision shape.");
    hull.setMass(12)
      .setFriction(0.54)
      .setRestitution(0.18)
      .setActiveEvents(rapier.ActiveEvents.COLLISION_EVENTS);
    this.balloonCollider = world.createCollider(hull, body);
    this.shipColliderHandles.add(this.balloonCollider.handle);

    const gondolaCollider = rapier.ColliderDesc.cuboid(0.31, 0.14, 0.45)
      .setTranslation(0, -1.06, -0.12)
      .setDensity(0)
      .setFriction(0.22)
      .setRestitution(0.24)
      .setActiveEvents(rapier.ActiveEvents.COLLISION_EVENTS);
    const gondola = world.createCollider(gondolaCollider, body);
    this.shipColliderHandles.add(gondola.handle);
    for (const x of [-0.31, 0.31]) {
      for (const y of [-0.14, 0.14]) {
        for (const z of [-0.45, 0.45]) {
          includeSupportPoint(new THREE.Vector3(x, y - 1.06, z - 0.12));
        }
      }
    }

    this.tailAssembly.updateMatrix();
    for (const fin of this.tailAssembly.children) {
      if (!(fin instanceof THREE.Mesh)) continue;
      fin.updateMatrix();
      const finPosition = fin.geometry.getAttribute("position");
      const wiggleDirection = fin.geometry.getAttribute("aTailWiggleDirection");
      if (!wiggleDirection) continue;
      const finNormal = new THREE.Vector3(
        wiggleDirection.getX(0),
        wiggleDirection.getY(0),
        wiggleDirection.getZ(0),
      ).normalize().applyQuaternion(this.tailAssembly.quaternion);
      const finToBody = this.tailAssembly.matrix.clone().multiply(fin.matrix);
      const expandedFinVertices = new Float32Array(finPosition.count * 6);
      for (let index = 0; index < finPosition.count; index += 1) {
        const localPoint = new THREE.Vector3(
          finPosition.getX(index),
          finPosition.getY(index),
          finPosition.getZ(index),
        ).applyMatrix4(finToBody);
        const positiveSide = localPoint.clone().addScaledVector(finNormal, 0.025);
        const negativeSide = localPoint.clone().addScaledVector(finNormal, -0.025);
        const vertexOffset = index * 6;
        expandedFinVertices[vertexOffset] = positiveSide.x;
        expandedFinVertices[vertexOffset + 1] = positiveSide.y;
        expandedFinVertices[vertexOffset + 2] = positiveSide.z;
        expandedFinVertices[vertexOffset + 3] = negativeSide.x;
        expandedFinVertices[vertexOffset + 4] = negativeSide.y;
        expandedFinVertices[vertexOffset + 5] = negativeSide.z;
        includeSupportPoint(positiveSide);
        includeSupportPoint(negativeSide);
      }
      const finHull = rapier.ColliderDesc.convexHull(expandedFinVertices);
      if (!finHull) throw new Error(`Rapier could not create a collision shape for ${fin.name}.`);
      finHull.setDensity(0)
        .setFriction(0.08)
        .setRestitution(0.34)
        .setActiveEvents(rapier.ActiveEvents.COLLISION_EVENTS);
      const finCollider = world.createCollider(finHull, body);
      this.shipColliderHandles.add(finCollider.handle);
    }

    const rideField = rapier.ColliderDesc.ball(1.18)
      .setTranslation(0, 0.18, 3.72)
      .setMass(0.01)
      .setFriction(0.18)
      .setRestitution(0.72)
      .setActiveEvents(rapier.ActiveEvents.COLLISION_EVENTS);
    this.rideFieldCollider = world.createCollider(rideField, body);
    this.shipColliderHandles.add(this.rideFieldCollider.handle);
    this.rideFieldCollider.setEnabled(this.settings.cameraMode === "ride");
    this.balloonBody = body;
    this.movingBodies.push({
      body,
      mesh: this.balloonVisual,
      startPosition: new THREE.Vector3(0, 8, 0),
      startRotation: new THREE.Quaternion(),
    });
  }

  private createRollingSolids(): void {
    const rapier = this.rapier;
    const world = this.world;
    if (!rapier || !world) return;
    const definitions: Array<{
      name: string;
      geometry: THREE.BufferGeometry;
      color: string;
      position: THREE.Vector3;
    }> = [
      { name: "Tetrahedron", geometry: new THREE.TetrahedronGeometry(1.25, 0), color: "#e7b765", position: new THREE.Vector3(-8, 3.2, 1) },
      { name: "Octahedron", geometry: new THREE.OctahedronGeometry(1.35, 0), color: "#5eb7b0", position: new THREE.Vector3(-4.6, 5.2, 4) },
      { name: "Icosahedron", geometry: new THREE.IcosahedronGeometry(1.15, 0), color: "#db7f67", position: new THREE.Vector3(0, 3.4, 6) },
      { name: "Dodecahedron", geometry: new THREE.DodecahedronGeometry(1.25, 0), color: "#7394c2", position: new THREE.Vector3(4.4, 5, 2.5) },
      { name: "Cube", geometry: new THREE.BoxGeometry(1.9, 1.9, 1.9), color: "#b5c67d", position: new THREE.Vector3(8.2, 4.3, 5) },
      { name: "Icosphere", geometry: new THREE.IcosahedronGeometry(1.15, 1), color: "#b293c6", position: new THREE.Vector3(11, 3.1, -1) },
    ];

    definitions.forEach((definition, index) => {
      definition.geometry.computeVertexNormals();
      const body = world.createRigidBody(
        rapier.RigidBodyDesc.dynamic()
          .setTranslation(definition.position.x, definition.position.y, definition.position.z)
          .setLinearDamping(0.055)
          .setAngularDamping(0.16)
          .setCcdEnabled(true),
      );
      const hull = rapier.ColliderDesc.convexHull(
        Float32Array.from(definition.geometry.getAttribute("position").array as ArrayLike<number>),
      );
      if (!hull) throw new Error(`Rapier could not create a collision shape for the ${definition.name}.`);
      hull.setDensity(0.9)
        .setFriction(0.58)
        .setRestitution(0.45)
        .setActiveEvents(rapier.ActiveEvents.COLLISION_EVENTS);
      const collider = world.createCollider(hull, body);
      this.otherCollisionHandles.add(collider.handle);

      const material = new THREE.MeshStandardMaterial({
        color: definition.color,
        metalness: 0.32,
        roughness: 0.33,
        vertexColors: false,
      });
      const mesh = new THREE.Mesh(definition.geometry, material);
      mesh.userData.xrayEligible = true;
      mesh.name = `rolling-${definition.name.toLowerCase()}`;
      mesh.castShadow = true;
      mesh.receiveShadow = true;
      this.scene.add(mesh);
      this.registerCollisionRippleTarget(collider.handle, mesh, body, true);
      const initialRotation = new THREE.Quaternion().setFromEuler(
        new THREE.Euler(0.14 * index, 0.31 * index, 0.08 * index),
      );
      body.setRotation({
        x: initialRotation.x,
        y: initialRotation.y,
        z: initialRotation.z,
        w: initialRotation.w,
      }, true);
      this.movingBodies.push({
        body,
        mesh,
        startPosition: definition.position.clone(),
        startRotation: initialRotation,
      });
    });
  }

  private async createCgdLandmark(): Promise<void> {
    const rapier = this.rapier;
    const world = this.world;
    if (!rapier || !world) return;

    const { buildPolyhedronRenderData } = await import("../surface-editor/polyhedronAdapter");
    const data = buildPolyhedronRenderData("CgD");
    if (this.disposed) return;
    if (data.vertexCount !== 92 || data.faceCount !== 60 || !data.fillPositions.length) {
      throw new Error("The CgD landmark geometry did not pass its expected mesh checks.");
    }

    let minX = Infinity, minY = Infinity, minZ = Infinity;
    let maxX = -Infinity, maxY = -Infinity, maxZ = -Infinity;
    for (let index = 0; index < data.vertices.length; index += 3) {
      minX = Math.min(minX, data.vertices[index]);
      minY = Math.min(minY, data.vertices[index + 1]);
      minZ = Math.min(minZ, data.vertices[index + 2]);
      maxX = Math.max(maxX, data.vertices[index]);
      maxY = Math.max(maxY, data.vertices[index + 1]);
      maxZ = Math.max(maxZ, data.vertices[index + 2]);
    }
    const center = new THREE.Vector3((minX + maxX) / 2, (minY + maxY) / 2, (minZ + maxZ) / 2);
    for (let index = 0; index < data.fillPositions.length; index += 3) {
      data.fillPositions[index] -= center.x;
      data.fillPositions[index + 1] -= center.y;
      data.fillPositions[index + 2] -= center.z;
    }
    this.cgdLandmarkPlanes.length = 0;
    const faceA = new THREE.Vector3();
    const faceB = new THREE.Vector3();
    const faceC = new THREE.Vector3();
    const faceNormal = new THREE.Vector3();
    const faceCenter = new THREE.Vector3();
    for (let index = 0; index < data.fillPositions.length; index += 9) {
      faceA.fromArray(data.fillPositions, index);
      faceB.fromArray(data.fillPositions, index + 3);
      faceC.fromArray(data.fillPositions, index + 6);
      faceNormal.subVectors(faceB, faceA).cross(
        faceCenter.subVectors(faceC, faceA),
      ).normalize();
      if (faceNormal.lengthSq() < 0.5) continue;
      faceCenter.copy(faceA).add(faceB).add(faceC).multiplyScalar(1 / 3);
      if (faceNormal.dot(faceCenter) < 0) faceNormal.negate();
      const offset = faceNormal.dot(faceA);
      const isDuplicate = this.cgdLandmarkPlanes.some(plane =>
        plane.normal.dot(faceNormal) > 0.99995
        && Math.abs(plane.offset - offset) < 0.001,
      );
      if (!isDuplicate) {
        this.cgdLandmarkPlanes.push({ normal: faceNormal.clone(), offset });
      }
    }
    for (let index = 0; index < data.edgePositions.length; index += 3) {
      data.edgePositions[index] -= center.x;
      data.edgePositions[index + 1] -= center.y;
      data.edgePositions[index + 2] -= center.z;
    }
    this.cgdLandmarkUnitVertices = Float32Array.from(data.vertices);
    for (let index = 0; index < this.cgdLandmarkUnitVertices.length; index += 3) {
      this.cgdLandmarkUnitVertices[index] -= center.x;
      this.cgdLandmarkUnitVertices[index + 1] -= center.y;
      this.cgdLandmarkUnitVertices[index + 2] -= center.z;
    }
    this.cgdLandmarkBaseRadius = 0;
    for (let index = 0; index < data.vertices.length; index += 3) {
      const x = data.vertices[index] - center.x;
      const y = data.vertices[index + 1] - center.y;
      const z = data.vertices[index + 2] - center.z;
      this.cgdLandmarkBaseRadius = Math.max(this.cgdLandmarkBaseRadius, Math.hypot(x, y, z));
    }

    const group = new THREE.Group();
    group.name = "cgd-pentagonal-hexecontahedron-landmark";
    group.position.set(0, 36, 160);
    group.scale.setScalar(this.cgdLandmarkScale);

    const fillGeometry = new THREE.BufferGeometry();
    fillGeometry.setAttribute("position", new THREE.BufferAttribute(data.fillPositions, 3));
    fillGeometry.computeVertexNormals();
    fillGeometry.computeBoundingSphere();
    const solid = new THREE.Mesh(
      fillGeometry,
      new THREE.MeshStandardMaterial({
        color: "#d99b59",
        metalness: 0.24,
        roughness: 0.4,
        flatShading: true,
        side: THREE.DoubleSide,
      }),
    );
    solid.name = "cgd-landmark-faces";
    solid.userData.xrayEligible = true;
    solid.castShadow = true;
    solid.receiveShadow = true;
    group.add(solid);
    this.cgdLandmarkSurface = solid;

    const edgeGeometry = new LineSegmentsGeometry().setPositions(data.edgePositions);
    const edgeMaterial = new LineMaterial({
      color: this.settings.xrayWireColor,
      linewidth: this.settings.xrayWireWidth,
      transparent: true,
      opacity: 0.82,
      depthWrite: false,
      toneMapped: false,
    });
    installXrayLineAppearance(edgeMaterial, this.xrayAppearanceUniforms, { amplitude: { value: 0 }, age: { value: 0 } });
    const edges = new LineSegments2(
      edgeGeometry,
      edgeMaterial,
    );
    edges.name = "cgd-landmark-wire";
    this.xrayLineOverlays.push(edges);
    this.xrayEdgeOverlays.set(solid, edges);
    group.add(edges);
    this.scene.add(group);
    this.cgdLandmark = group;

    const position = group.position;
    this.cgdLandmarkBody = world.createRigidBody(
      rapier.RigidBodyDesc.fixed().setTranslation(position.x, position.y, position.z),
    );
    this.replaceCgdLandmarkCollider("coarse");
    this.syncXrayAppearance();
  }

  private replaceCgdLandmarkCollider(detail: "coarse" | "near"): void {
    const world = this.world;
    const rapier = this.rapier;
    const body = this.cgdLandmarkBody;
    if (!world || !rapier || !body) return;

    let descriptor: import("@dimforge/rapier3d-compat").ColliderDesc | null = null;
    if (detail === "near" && this.cgdLandmarkUnitVertices) {
      const vertices = Float32Array.from(
        this.cgdLandmarkUnitVertices,
        value => value * this.cgdLandmarkScale,
      );
      descriptor = rapier.ColliderDesc.convexHull(vertices);
    }
    if (!descriptor) {
      descriptor = rapier.ColliderDesc.ball(this.cgdLandmarkBaseRadius * this.cgdLandmarkScale);
      detail = "coarse";
    }
    descriptor
      .setFriction(0.72)
      .setRestitution(0.22)
      .setActiveEvents(rapier.ActiveEvents.COLLISION_EVENTS);
    const nextCollider = world.createCollider(descriptor, body);
    if (this.cgdLandmarkCollider) {
      this.otherCollisionHandles.delete(this.cgdLandmarkCollider.handle);
      this.collisionRippleTargets.delete(this.cgdLandmarkCollider.handle);
      world.removeCollider(this.cgdLandmarkCollider, true);
    }
    this.cgdLandmarkCollider = nextCollider;
    this.otherCollisionHandles.add(nextCollider.handle);
    if (this.cgdLandmarkSurface) {
      this.registerCollisionRippleTarget(nextCollider.handle, this.cgdLandmarkSurface, body, false);
    }
    this.cgdColliderDetail = detail;
  }

  private updateCgdCollisionDetail(shipPosition: { x: number; y: number; z: number }): void {
    const landmark = this.cgdLandmarkBody?.translation();
    if (!landmark) return;
    const distance = Math.hypot(
      shipPosition.x - landmark.x,
      shipPosition.y - landmark.y,
      shipPosition.z - landmark.z,
    );
    if (this.cgdColliderDetail === "coarse" && distance < CGD_DETAIL_ENTER_DISTANCE) {
      this.replaceCgdLandmarkCollider("near");
    } else if (this.cgdColliderDetail === "near" && distance > CGD_DETAIL_EXIT_DISTANCE) {
      this.replaceCgdLandmarkCollider("coarse");
    }
  }

  private syncXrayAppearance(): void {
    const xrayEnabled = this.settings.xrayEnabled;
    const wireColor = new THREE.Color(this.settings.xrayWireColor);
    const brightness = this.settings.xrayWireBrightness / 100;
    this.groundXrayUniforms.enabled.value = xrayEnabled ? 1 : 0;
    this.groundXrayUniforms.mode.value = this.settings.xrayGroundMode === "grid" ? 1 : 0;
    this.groundXrayUniforms.opacity.value = this.settings.xrayGroundOpacity / 100;
    this.groundXrayUniforms.gridSpacing.value = this.settings.xrayGroundGridSpacing;
    this.groundXrayUniforms.lineWidth.value = this.settings.xrayWireWidth;
    this.groundXrayUniforms.wireColor.value.copy(wireColor);
    this.groundXrayUniforms.wireBrightness.value = brightness;
    this.ground.material.transparent = xrayEnabled;
    this.ground.material.needsUpdate = true;
    this.terrainMaterial.transparent = xrayEnabled;
    this.terrainMaterial.needsUpdate = true;
    if (this.waterSurface) {
      this.waterSurface.material.transparent = xrayEnabled;
      this.waterSurface.material.needsUpdate = true;
    }
    this.xrayAppearanceUniforms.depthNear.value = this.settings.xrayDepthNear;
    this.xrayAppearanceUniforms.depthFar.value = Math.max(
      this.settings.xrayDepthNear + 1,
      this.settings.xrayDepthFar,
    );
    this.xrayAppearanceUniforms.opacityEnabled.value = xrayEnabled && this.settings.xrayDepthOpacityEnabled ? 1 : 0;
    this.xrayAppearanceUniforms.nearOpacity.value = this.settings.xrayNearOpacity / 100;
    this.xrayAppearanceUniforms.farOpacity.value = this.settings.xrayFarOpacity / 100;
    this.xrayAppearanceUniforms.tintEnabled.value = xrayEnabled && this.settings.xrayDepthTintEnabled ? 1 : 0;
    this.xrayAppearanceUniforms.tintStrength.value = this.settings.xrayDepthTintStrength / 100;
    this.xrayAppearanceUniforms.nearTint.value.set(this.settings.xrayNearTintColor);
    this.xrayAppearanceUniforms.farTint.value.set(this.settings.xrayFarTintColor);
    this.xrayAppearanceUniforms.wireBrightness.value = brightness;

    for (const edges of this.xrayLineOverlays) {
      edges.material.color.copy(wireColor);
      edges.material.linewidth = this.settings.xrayWireWidth;
    }

    this.scene.traverse(object => {
      if (!(object instanceof THREE.Mesh) || object.userData.xrayEligible !== true) return;

      let edges = this.xrayEdgeOverlays.get(object);
      if (!edges) {
        if (object.name !== "cgd-landmark-faces") {
          const sourceEdges = new THREE.EdgesGeometry(object.geometry, 5);
          const geometry = new LineSegmentsGeometry().fromEdgesGeometry(sourceEdges);
          sourceEdges.dispose();
          const edgeMaterial = new LineMaterial({
            color: wireColor,
            linewidth: this.settings.xrayWireWidth,
            transparent: true,
            opacity: 0.9,
            depthWrite: false,
            depthTest: true,
            toneMapped: false,
          });
          const impactUniforms: ImpactWiggleUniformSet = {
            amplitude: { value: 0 },
            age: { value: 0 },
          };
          installXrayLineAppearance(edgeMaterial, this.xrayAppearanceUniforms, impactUniforms);
          if (object.userData.impactWiggleEligible === true) {
            this.impactWiggleUniforms.push(impactUniforms);
          }
          edges = new LineSegments2(geometry, edgeMaterial);
          edges.name = `${object.name || "object"}-xray-edges`;
          edges.frustumCulled = false;
          object.add(edges);
          this.xrayLineOverlays.push(edges);
        }
        if (edges) this.xrayEdgeOverlays.set(object, edges);
      }
      if (edges) edges.visible = xrayEnabled;

      const materials = Array.isArray(object.material) ? object.material : [object.material];
      for (const material of materials) {
        if (!this.xrayMaterialVisibility.has(material)) {
          this.xrayMaterialVisibility.set(material, material.visible);
        }
        material.visible = xrayEnabled ? false : this.xrayMaterialVisibility.get(material) ?? true;
      }
    });
    this.windArrowMaterial.wireframe = false;
    this.windArrowMaterial.color.set("#ffffff");
    this.windArrowMaterial.opacity = xrayEnabled && this.settings.xrayWindEnabled ? 0.84 : 0.9;
    this.updateWindInstances();
  }

  private updateFloorSurface(): void {
    const materials = [this.ground.material, this.terrainMaterial];
    if (this.floorMode === "solid") {
      for (const material of materials) {
        material.map = null;
        material.color.set(this.floorColor);
      }
    } else if (this.floorMode === "image" && this.floorImage) {
      this.floorImage.wrapS = THREE.RepeatWrapping;
      this.floorImage.wrapT = THREE.RepeatWrapping;
      this.floorImage.repeat.set(this.tileDensity * GROUND_REPEAT_SCALE, this.tileDensity * GROUND_REPEAT_SCALE);
      for (const material of materials) {
        material.map = this.floorImage;
        material.color.set("#ffffff");
      }
    } else {
      this.floorMode = this.floorMode === "image" ? "checker" : this.floorMode;
      this.groundChecker.repeat.set(this.tileDensity * GROUND_REPEAT_SCALE, this.tileDensity * GROUND_REPEAT_SCALE);
      for (const material of materials) {
        material.map = this.groundChecker;
        material.color.set("#ffffff");
      }
    }
    for (const material of materials) {
      material.needsUpdate = true;
    }
  }

  private rebuildTerrainCollider = (): void => {
    const world = this.world;
    const rapier = this.rapier;
    if (!world || !rapier) return;

    if (this.terrainDepth < 0) {
      if (this.terrainColliderBody) world.removeRigidBody(this.terrainColliderBody);
      if (this.terrainColliderHandle !== null) this.groundCollisionHandles.delete(this.terrainColliderHandle);
      this.terrainColliderBody = null;
      this.terrainColliderHandle = null;
      return;
    }

    const position = this.terrainMesh.geometry.getAttribute("position");
    const index = this.terrainMesh.geometry.getIndex();
    if (!position || !index) return;
    const colliderArrays = this.terrainSource === "island-home-expanded"
      && this.terrainGridXCoordinates
      ? createExpandedTerrainColliderArrays(this.terrainMesh.geometry, this.terrainGridXCoordinates)
      : null;
    const vertices = colliderArrays?.vertices
      ?? Float32Array.from(position.array as ArrayLike<number>);
    const indices = colliderArrays?.indices
      ?? Uint32Array.from(index.array as ArrayLike<number>);
    const body = world.createRigidBody(rapier.RigidBodyDesc.fixed().setTranslation(0, 0, 0));
    const collider = rapier.ColliderDesc.trimesh(vertices, indices)
      .setFriction(0.9)
      .setRestitution(0.08)
      .setActiveEvents(rapier.ActiveEvents.COLLISION_EVENTS);
    const terrainCollider = world.createCollider(collider, body);

    if (this.terrainColliderBody) {
      if (this.terrainColliderHandle !== null) this.groundCollisionHandles.delete(this.terrainColliderHandle);
      world.removeRigidBody(this.terrainColliderBody);
    }
    this.terrainColliderBody = body;
    this.terrainColliderHandle = terrainCollider.handle;
    this.groundCollisionHandles.add(terrainCollider.handle);
  };

  private clearIslandHomeWaterSurface(): void {
    if (this.waterColliderBody && this.world) {
      this.world.removeRigidBody(this.waterColliderBody);
    }
    if (this.waterColliderHandle !== null) {
      this.groundCollisionHandles.delete(this.waterColliderHandle);
    }
    this.waterColliderBody = null;
    this.waterColliderHandle = null;

    if (!this.waterSurface) return;
    const laserTargetIndex = this.laserRayTargets.indexOf(this.waterSurface);
    if (laserTargetIndex >= 0) this.laserRayTargets.splice(laserTargetIndex, 1);
    this.scene.remove(this.waterSurface);
    this.waterSurface.geometry.dispose();
    this.waterSurface.material.dispose();
    this.waterSurface = null;
  }

  private rebuildWaterCollider(mesh: THREE.Mesh<THREE.BufferGeometry, THREE.MeshStandardMaterial>): void {
    const world = this.world;
    const rapier = this.rapier;
    if (this.waterColliderBody && world) world.removeRigidBody(this.waterColliderBody);
    if (this.waterColliderHandle !== null) {
      this.groundCollisionHandles.delete(this.waterColliderHandle);
    }
    this.waterColliderBody = null;
    this.waterColliderHandle = null;
    if (!world || !rapier) return;

    const position = mesh.geometry.getAttribute("position");
    const index = mesh.geometry.getIndex();
    if (!position || !index) return;
    const vertices = Float32Array.from(position.array as ArrayLike<number>);
    const indices = Uint32Array.from(index.array as ArrayLike<number>);
    const body = world.createRigidBody(rapier.RigidBodyDesc.fixed());
    const collider = rapier.ColliderDesc.trimesh(vertices, indices)
      .setFriction(0.72)
      .setRestitution(0.12)
      .setActiveEvents(rapier.ActiveEvents.COLLISION_EVENTS);
    const waterCollider = world.createCollider(collider, body);
    this.waterColliderBody = body;
    this.waterColliderHandle = waterCollider.handle;
    this.groundCollisionHandles.add(waterCollider.handle);
  }

  private applyTerrainRelief = (): void => {
    this.terrainUpdateTimer = null;
    if (this.disposed || this.terrainSource !== "procedural") return;
    const previousGeometry = this.terrainMesh.geometry;
    const previousGroundGeometry = this.ground.geometry;
    this.terrainMesh.geometry = createTerrainGeometry(
      this.terrainDepth,
      this.terrainRoundness,
      this.terrainSpacingPercent,
    );
    this.terrainMesh.visible = this.terrainDepth > 0;
    this.ground.geometry = this.terrainDepth > 0
      ? createDistantGroundGeometry()
      : createFullGroundGeometry();
    previousGeometry.dispose();
    previousGroundGeometry.dispose();
    this.rebuildTerrainCollider();
  };

  private resize = (): void => {
    if (this.disposed) return;
    const width = Math.max(1, this.container.clientWidth);
    const height = Math.max(1, this.container.clientHeight);
    this.camera.aspect = width / height;
    this.camera.updateProjectionMatrix();
    this.updateSkyPhotoPlane();
    this.updateSkyPhotoTextureFrame();
    this.renderer.setPixelRatio(Math.min(window.devicePixelRatio || 1, 1.5) * this.giraffeRenderScale);
    this.renderer.setSize(width, height, false);
    this.resizeRocketTargets();
  };

  private resizeRocketTargets(): void {
    this.renderer.getDrawingBufferSize(this.rocketBufferSize);
    const displayWidth = Math.max(1, Math.round(this.rocketBufferSize.x));
    const displayHeight = Math.max(1, Math.round(this.rocketBufferSize.y));
    const width = Math.max(1, Math.round(this.rocketBufferSize.x * ROCKET_RENDER_SCALE));
    const height = Math.max(1, Math.round(this.rocketBufferSize.y * ROCKET_RENDER_SCALE));
    if (displayWidth !== this.sharpNightSkyTarget.width || displayHeight !== this.sharpNightSkyTarget.height) {
      this.sharpNightSkyTarget.setSize(displayWidth, displayHeight);
    }
    if (displayWidth !== this.sharpHudTarget.width || displayHeight !== this.sharpHudTarget.height) {
      this.sharpHudTarget.setSize(displayWidth, displayHeight);
    }
    if (width === this.rocketTargetSize.width && height === this.rocketTargetSize.height) return;
    this.rocketTargetSize = { width, height };
    this.rocketSceneTarget.setSize(width, height);
    this.xrayDepthTarget.setSize(width, height);
    this.rocketHistoryTargets[0].setSize(width, height);
    this.rocketHistoryTargets[1].setSize(width, height);
    const inverseResolution = this.rocketTrailMaterial.uniforms.inverseResolution.value as THREE.Vector2;
    inverseResolution.set(1 / width, 1 / height);
    const worldDepthTexel = this.rocketPresentMaterial.uniforms.uWorldDepthTexel.value as THREE.Vector2;
    worldDepthTexel.set(1 / width, 1 / height);
    this.rocketHistoryValid = false;
  }

  private renderSharpNightSkyOverlay(objects: THREE.Object3D[]): void {
    const previousClearColor = this.renderer.getClearColor(new THREE.Color()).clone();
    const previousClearAlpha = this.renderer.getClearAlpha();
    const pointMaterials = objects
      .filter((object): object is THREE.Points<THREE.BufferGeometry, THREE.ShaderMaterial> => object === this.nightSkyPoints)
      .map(points => ({
        material: points.material,
        depthTest: points.material.depthTest,
        depthWrite: points.material.depthWrite,
      }));
    try {
      this.sharpNightSkyScene.add(...objects);
      this.renderer.setClearColor(0x000000, 0);
      this.renderer.setRenderTarget(this.sharpNightSkyTarget);
      this.renderer.clear(true, true, true);
      pointMaterials.forEach(({ material }) => {
        material.depthTest = false;
        material.depthWrite = false;
      });
      this.renderer.render(this.sharpNightSkyScene, this.camera);
    } finally {
      pointMaterials.forEach(({ material, depthTest, depthWrite }) => {
        material.depthTest = depthTest;
        material.depthWrite = depthWrite;
      });
      this.sharpNightSkyScene.remove(...objects);
      this.renderer.setRenderTarget(null);
      this.renderer.setClearColor(previousClearColor, previousClearAlpha);
    }
  }

  private renderSharpHudOverlay(objects: THREE.Object3D[]): void {
    const previousClearColor = this.renderer.getClearColor(new THREE.Color()).clone();
    const previousClearAlpha = this.renderer.getClearAlpha();
    try {
      this.sharpHudScene.add(...objects);
      this.renderer.setClearColor(0x000000, 0);
      this.renderer.setRenderTarget(this.sharpHudTarget);
      this.renderer.clear(true, true, true);
      this.renderer.render(this.sharpHudScene, this.camera);
    } finally {
      this.sharpHudScene.remove(...objects);
      this.renderer.setRenderTarget(null);
      this.renderer.setClearColor(previousClearColor, previousClearAlpha);
    }
  }

  private renderRocketMotionBlur(strength: number, dofStrength: number): void {
    const points = this.nightSkyPoints;
    const sharpSkyObjects: THREE.Object3D[] = [];
    if (points?.visible) sharpSkyObjects.push(points);
    if (this.hudConstellationGroup?.visible) sharpSkyObjects.push(this.hudConstellationGroup);
    const sharpHudObjects: THREE.Object3D[] = [];
    if (this.hudTargetGroup.visible) sharpHudObjects.push(this.hudTargetGroup);
    if (this.hudReadout.sprite.visible) sharpHudObjects.push(this.hudReadout.sprite);
    if (this.moonHud.sprite.visible) sharpHudObjects.push(this.moonHud.sprite);
    const separateSharpSky = strength > 0.01 && sharpSkyObjects.length > 0;
    const separateSharpHud = strength > 0.01 && sharpHudObjects.length > 0;
    if (separateSharpSky) this.scene.remove(...sharpSkyObjects);
    if (separateSharpHud) this.scene.remove(...sharpHudObjects);
    this.rocketPresentMaterial.uniforms.uSharpStarsEnabled.value = 0;
    this.rocketPresentMaterial.uniforms.uSharpHudEnabled.value = 0;
    try {
      let depthTexture = this.rocketSceneTarget.depthTexture;
      if (this.settings.xrayEnabled) {
        this.renderXrayDepthPrepass();
        depthTexture = this.xrayDepthTarget.depthTexture;
      }
      this.renderer.setRenderTarget(this.rocketSceneTarget);
      this.renderer.clear(true, true, true);
      this.renderer.render(this.scene, this.camera);

      const writeIndex = 1 - this.rocketHistoryReadIndex;
      const historyRead = this.rocketHistoryTargets[this.rocketHistoryReadIndex];
      const historyWrite = this.rocketHistoryTargets[writeIndex];
      this.rocketTrailMaterial.uniforms.tCurrent.value = this.rocketSceneTarget.texture;
      this.rocketTrailMaterial.uniforms.tPrevious.value = this.rocketHistoryValid
        ? historyRead.texture
        : this.rocketSceneTarget.texture;
      this.rocketTrailMaterial.uniforms.tDepth.value = depthTexture;
      this.rocketTrailMaterial.uniforms.tSceneDepth.value = depthTexture;
      this.rocketTrailMaterial.uniforms.strength.value = THREE.MathUtils.clamp(strength, 0, 1);
      this.rocketTrailMaterial.uniforms.motionBlurGain.value = this.settings.nuclearMode
        ? NUCLEAR_MOTION_BLUR_GAIN
        : 1;
      this.rocketTrailMaterial.uniforms.dofStrength.value = THREE.MathUtils.clamp(dofStrength, 0, 4);
      this.rocketTrailMaterial.uniforms.focusDistance.value = this.settings.xrayFocusDistance;
      this.rocketTrailMaterial.uniforms.focusRange.value = this.settings.xrayFocusRange;
      this.rocketTrailMaterial.uniforms.blurTone.value = this.settings.xrayBlurTone / 100;
      this.rocketTrailMaterial.uniforms.skyXrayOpacity.value = this.settings.xrayEnabled
        ? this.settings.xraySkyOpacity / 100
        : -1;
      (this.rocketTrailMaterial.uniforms.xrayWireColor.value as THREE.Color)
        .set(this.settings.xrayWireColor);
      this.rocketTrailMaterial.uniforms.cameraNear.value = this.camera.near;
      this.rocketTrailMaterial.uniforms.cameraFar.value = this.camera.far;

      this.rocketPostQuad.material = this.rocketTrailMaterial;
      this.renderer.setRenderTarget(historyWrite);
      this.renderer.clear(true, true, true);
      this.renderer.render(this.rocketPostScene, this.rocketPostCamera);

      if (separateSharpSky) this.renderSharpNightSkyOverlay(sharpSkyObjects);
      if (separateSharpHud) {
        const dimensions = this.renderer.getDrawingBufferSize(this.rocketBufferSize);
        this.moonHud.setOverlayDepth(depthTexture!, dimensions.x, dimensions.y);
        this.renderSharpHudOverlay(sharpHudObjects);
      }
      this.rocketPresentMaterial.uniforms.tBlurredScene.value = historyWrite.texture;
      this.rocketPresentMaterial.uniforms.uSharpStarsEnabled.value = separateSharpSky ? 1 : 0;
      this.rocketPresentMaterial.uniforms.uSharpHudEnabled.value = separateSharpHud ? 1 : 0;
      this.rocketPostQuad.material = this.rocketPresentMaterial;
      this.renderer.setRenderTarget(null);
      this.renderer.clear(true, true, true);
      this.renderer.render(this.rocketPostScene, this.rocketPostCamera);

      this.rocketHistoryReadIndex = writeIndex;
      this.rocketHistoryValid = strength > 0.01;
    } finally {
      this.moonHud.setOverlayDepth(null);
      if (separateSharpSky) {
        sharpSkyObjects.forEach(object => {
          if (object.parent !== this.scene) {
            this.sharpNightSkyScene.remove(object);
            this.scene.add(object);
          }
        });
      }
      if (separateSharpHud) {
        sharpHudObjects.forEach(object => {
          if (object.parent !== this.scene) {
            this.sharpHudScene.remove(object);
            this.scene.add(object);
          }
        });
      }
      this.renderer.setRenderTarget(null);
    }
  }

  private renderXrayDepthPrepass(): void {
    const materials = this.xrayLineOverlays.map(line => line.material);
    const saved = materials.map(material => ({
      colorWrite: material.colorWrite,
      depthWrite: material.depthWrite,
      depthTest: material.depthTest,
      transparent: material.transparent,
      opacity: material.opacity,
    }));
    materials.forEach(material => {
      material.colorWrite = false;
      material.depthWrite = true;
      material.depthTest = true;
      material.transparent = false;
      material.opacity = 1;
    });
    this.renderer.setRenderTarget(this.xrayDepthTarget);
    this.renderer.clear(true, true, true);
    this.renderer.render(this.scene, this.camera);
    materials.forEach((material, index) => {
      const previous = saved[index];
      material.colorWrite = previous.colorWrite;
      material.depthWrite = previous.depthWrite;
      material.depthTest = previous.depthTest;
      material.transparent = previous.transparent;
      material.opacity = previous.opacity;
    });
  }

  private animate = (now: number): void => {
    if (this.disposed || !this.initialized) return;
    if (typeof document !== "undefined" && document.hidden) {
      this.wasDocumentHidden = true;
      this.lastFrameTime = now;
      this.rafId = requestAnimationFrame(this.animate);
      return;
    }
    if (this.wasDocumentHidden) {
      this.wasDocumentHidden = false;
      this.lastFrameTime = now;
      this.accumulator = 0;
      this.rafId = requestAnimationFrame(this.animate);
      return;
    }
    const rawDtMs = Math.max(0, now - this.lastFrameTime);
    if (rawDtMs > 250) {
      this.lastFrameTime = now;
      this.accumulator = 0;
      this.rafId = requestAnimationFrame(this.animate);
      return;
    }
    const delta = Math.min(0.05, rawDtMs / 1000);
    this.lastFrameTime = now;
    this.laserClock += delta;
    this.updateTailLights();
    if (!this.settings.paused) giraffeMode.recordFrame(rawDtMs, "flying-world");
    if (!this.settings.paused && !document.hidden) {
      this.simulationTime += delta;
      this.accumulator += delta;
      let steps = 0;
      while (this.accumulator >= FIXED_STEP && steps < MAX_PHYSICS_STEPS_PER_FRAME) {
        this.stepPhysics();
        this.accumulator -= FIXED_STEP;
        steps += 1;
      }
      if (steps === MAX_PHYSICS_STEPS_PER_FRAME && this.accumulator > FIXED_STEP) {
        this.accumulator = FIXED_STEP;
      }
      this.windUpdateAccumulator += delta;
      if (this.windUpdateAccumulator >= 1 / 60) {
        this.windUpdateAccumulator = 0;
        this.updateWindInstances();
      }
    }
    this.updateEasyVisualPitch(delta);
    this.updateTailLag(delta);
    this.updateCamera(delta);
    this.updateRiverMurmuration(delta, this.settings.paused);
    this.updateNightSkyPointField();
    this.updateFollowingSunlight();
    this.updateImpactWiggle();
    this.updateSurfaceImpactRipples();
    if (this.skyMode === "photo" && this.skyPhotoTexture) this.updateSkyPhotoPlane();
    const balloonVelocity = this.balloonBody?.linvel();
    const actualSpeed = balloonVelocity
      ? Math.hypot(balloonVelocity.x, balloonVelocity.y, balloonVelocity.z)
      : 0;
    const boostedFlightActive = (this.settings.rocketMode || this.settings.nuclearMode)
      && Math.abs(this.settings.thrust) > 0.01;
    const speedDenominator = this.settings.nuclearMode ? NUCLEAR_MAX_SPEED : ROCKET_MAX_SPEED;
    const draftReduction = Math.min(0.65, Math.max(0, 1 - this.giraffeRenderScale));
    const draftBlurGain = 1 + draftReduction * 0.25;
    const rocketBlurStrength = boostedFlightActive
      && this.settings.rocketMotionBlurEnabled
      && !this.settings.paused
      ? THREE.MathUtils.clamp(
        (Math.abs(this.settings.thrust) / 100)
          * THREE.MathUtils.clamp(actualSpeed / speedDenominator, 0, 1)
          * draftBlurGain,
        0,
        1,
      )
      : 0;
    const dofStrength = this.settings.xrayEnabled && this.settings.xrayDofEnabled
      ? this.settings.xrayBlurStrength / 100
      : 0;
    const rippleAge = Math.max(0, this.simulationTime - this.rideImpactRippleStartTime);
    const rippleRecovery = this.settings.collisionWiggleRecovery;
    const rippleStrength = this.settings.rideImpactRipple
      && this.settings.cameraMode === "ride"
      && rippleAge < rippleRecovery
      ? this.rideImpactRippleStrength * Math.pow(1 - rippleAge / rippleRecovery, 0.8)
      : 0;
    this.rocketTrailMaterial.uniforms.impactRippleStrength.value = rippleStrength;
    this.rocketTrailMaterial.uniforms.impactRippleAge.value = rippleAge;
    if (rocketBlurStrength > 0.01 || dofStrength > 0.01 || rippleStrength > 0.01
      || this.settings.xrayEnabled) {
      this.renderRocketMotionBlur(rocketBlurStrength, dofStrength);
    } else {
      this.rocketHistoryValid = false;
      this.renderer.setRenderTarget(null);
      this.renderer.render(this.scene, this.camera);
    }
    this.flushPendingFrameCaptures();
    if (this.onTelemetry && now - this.lastTelemetryTime >= 180) {
      this.lastTelemetryTime = now;
      this.onTelemetry(this.readTelemetry());
    }
    this.rafId = requestAnimationFrame(this.animate);
  };

  private updateRiverMurmuration(delta: number, previewWhilePaused = false): void {
    const glowTarget = this.murmurationEnabled && this.murmurationPulseMode ? 0.82 : 0;
    const glowBlend = 1 - Math.exp(-Math.min(0.1, Math.max(0, delta)) * 12);
    this.murmurationGlowStrength += (glowTarget - this.murmurationGlowStrength) * glowBlend;
    this.balloonMurmurationOutline.material.opacity = this.murmurationGlowStrength;
    this.balloonMurmurationOutline.visible = this.murmurationGlowStrength > 0.008;
    this.balloonVisual.getWorldDirection(this.nuclearSmokeDirection);
    this.murmurationRenderer.setNuclearSmokeClimb(
      this.settings.nuclearMode || this.verticalManeuver !== null, this.nuclearSmokeDirection.y,
    );
    if (!this.murmurationEnabled && !this.murmurationSmokeEnabled) {
      this.murmurationRenderer.setFade(0, this.murmurationClock);
      return;
    }
    const ship = this.balloonBody;
    if (!ship) return;
    const position = ship.translation();
    const velocity = ship.linvel();
    const distance = Math.hypot(
      position.x - MURMURATION_CENTER.x,
      position.y - MURMURATION_CENTER.y,
      position.z - MURMURATION_CENTER.z,
    );
    const farDistance = Math.max(MURMURATION_RADII.x, MURMURATION_RADII.y, MURMURATION_RADII.z) * 6;
    const nearDistance = farDistance * (2 / 3);
    const fade = this.murmurationEnabled ? Math.max(
      smoothMurmurationFade(distance, farDistance, nearDistance),
      this.murmurationSimulation.getFollowingVisibility(position),
    ) : 0;
    // Share the tail beacon clock so paused parent flashes stay synchronized
    // with the visible ship strobe.
    this.murmurationRenderer.setFade(fade, this.laserClock);
    if (this.settings.paused && !previewWhilePaused) return;

    const stepDelta = this.settings.paused ? Math.min(1 / 60, Math.max(0, delta)) : delta;
    if (!this.settings.paused) this.murmurationTrailClock += Math.min(0.05, Math.max(0, stepDelta));
    if (fade > 0.001) {
      this.murmurationClock += Math.min(0.05, Math.max(0, stepDelta));
    }
    this.balloonVisual.updateMatrixWorld(true);
    this.murmurationTrailOrigin.set(0, 0, -3.15);
    this.balloonVisual.localToWorld(this.murmurationTrailOrigin);
    this.balloonVisual.getWorldQuaternion(this.murmurationShipRotation);
    this.murmurationSimulation.step(
      stepDelta,
      this.murmurationClock,
      this.settings.windStrength,
      this.settings.thermalStrength,
      position,
      this.settings.paused ? { x: 0, y: 0, z: 0 } : velocity,
      fade,
      this.murmurationTrailClock,
      this.murmurationTrailOrigin,
      this.murmurationShipRotation,
    );
    if (fade > 0.001) {
      this.murmurationRenderer.updateInstances(this.murmurationClock, this.murmurationTrailClock);
    } else {
      this.murmurationRenderer.updateTrailOnly(this.murmurationClock, this.murmurationTrailClock);
    }
  }

  private updateImpactWiggle(): void {
    const age = Math.max(0, this.simulationTime - this.impactWiggleStartTime);
    const recovery = this.settings.collisionWiggleRecovery;
    const decay = Math.pow(Math.max(0, 1 - age / recovery), 1.5);
    const amplitude = this.settings.collisionWiggleEnabled
      ? this.impactWiggleAmplitude * decay * 1.2
      : 0;
    for (const uniforms of this.impactWiggleUniforms) {
      uniforms.age.value = age;
      uniforms.amplitude.value = amplitude;
    }
  }

  private stepPhysics(): void {
    const world = this.world;
    const rapier = this.rapier;
    const balloon = this.balloonBody;
    if (!world || !rapier || !balloon) return;
    for (const moving of this.movingBodies) {
      moving.body.resetForces(true);
      moving.body.resetTorques(true);
    }

    const balloonPosition = balloon.translation();
    const balloonVelocity = balloon.linvel();
    const balloonMass = Math.max(1, balloon.mass());
    const easyMode = this.settings.flightMode === "easy";
    const throttleActive = Math.abs(this.settings.thrust) > 0.01;
    const rocketActive = this.settings.rocketMode && throttleActive;
    const nuclearActive = this.settings.nuclearMode && throttleActive;
    const boostedFlightActive = rocketActive || nuclearActive;
    const air = sampleWindVector(
      balloonPosition,
      this.simulationTime,
      this.settings.windStrength,
      this.settings.thermalStrength,
    );
    // With no wind, thermal lift, or control input, the balloon should hover
    // neutrally instead of slowly climbing forever.
    const buoyancy = balloonMass * 9.81;
    balloon.addForce({ x: 0, y: buoyancy, z: 0 }, true);
    this.updateCgdCollisionDetail(balloonPosition);
    const horizontalDrag = nuclearActive
      ? easyMode ? NUCLEAR_EASY_DRAG : NUCLEAR_EXPERIMENTAL_DRAG
      : rocketActive
        ? easyMode ? ROCKET_EASY_DRAG : ROCKET_EXPERIMENTAL_DRAG
      : easyMode ? 1.65 : 0.3;
    const drag = this.clampedVector({
      x: (air.x - balloonVelocity.x) * balloonMass * horizontalDrag,
      // Easy mode used the same strong vertical damping as a gentle hover,
      // limiting full-stick climb to about 4.6 m/s. Keep buoyancy neutral but
      // let the pilot build vertical speed for broad map exploration.
      y: (air.y - balloonVelocity.y) * balloonMass * (easyMode ? 0.55 : 0.34),
      z: (air.z - balloonVelocity.z) * balloonMass * horizontalDrag,
    }, balloonMass * (easyMode ? 24 : 8));
    balloon.addForce(drag, true);

    if (easyMode) this.applyEasyFlightControls(balloon, balloonMass);
    else this.applyExperimentalFlightControls(balloon, balloonMass, balloonVelocity, air);

    for (const moving of this.movingBodies) {
      if (moving.body === balloon) continue;
      const position = moving.body.translation();
      const velocity = moving.body.linvel();
      const localWind = sampleWindVector(position, this.simulationTime, this.settings.windStrength, this.settings.thermalStrength);
      const mass = Math.max(0.2, moving.body.mass());
      const lightDrag = this.clampedVector({
        x: (localWind.x - velocity.x) * mass * 0.045,
        y: (localWind.y - velocity.y) * mass * 0.05,
        z: (localWind.z - velocity.z) * mass * 0.045,
      }, mass * 0.8);
      moving.body.addForce(lightDrag, true);
      if (this.settings.magnetEnabled && this.settings.magnetStrength > 0) {
        this.applyMagneticAttraction(moving.body, position, velocity, balloonPosition, balloonVelocity, mass);
      }
    }

    this.balloonStepVelocity.set(balloonVelocity.x, balloonVelocity.y, balloonVelocity.z);
    world.step(this.eventQueue ?? undefined);
    this.recoverBalloonPenetration();
    const velocityAfterStep = balloon.linvel();
    const impactDeltaVelocity = this.balloonStepVelocity.distanceTo(
      this.temporaryVector.set(velocityAfterStep.x, velocityAfterStep.y, velocityAfterStep.z),
    );
    this.eventQueue?.drainCollisionEvents((firstHandle, secondHandle, started) => {
      if (!started) return;
      const balloonHandle = this.balloonCollider?.handle ?? null;
      const rideFieldHandle = this.rideFieldCollider?.handle ?? null;
      const firstIsShip = this.shipColliderHandles.has(firstHandle)
        || firstHandle === balloonHandle || firstHandle === rideFieldHandle;
      const secondIsShip = this.shipColliderHandles.has(secondHandle)
        || secondHandle === balloonHandle || secondHandle === rideFieldHandle;
      const balloonWasHit = firstIsShip || secondIsShip;
      const otherHandle = balloonWasHit
        ? firstIsShip ? secondHandle : firstHandle
        : null;
      const groundImpact = otherHandle !== null && this.groundCollisionHandles.has(otherHandle);
      const shipHitObject = otherHandle !== null && this.otherCollisionHandles.has(otherHandle);

      if (balloonWasHit) {
        if (this.settings.collisionAudioEnabled && (groundImpact || shipHitObject)) {
          const collisionKey = [firstHandle, secondHandle].sort((a, b) => a - b).join("-");
          suiteAudio.playSfx("impact-soft", {
            priority: "collision",
            velocity: THREE.MathUtils.clamp(0.2 + impactDeltaVelocity / 18, 0.2, 0.9),
            pitchScale: THREE.MathUtils.clamp(0.82 + impactDeltaVelocity / 30, 0.82, 1.8),
            cooldownKey: `flying-world-impact-${collisionKey}`,
            cooldownMs: 140,
          });
        }
        const shouldWiggleShip = (groundImpact && this.settings.collisionWiggleGround)
          || (shipHitObject && this.settings.collisionWiggleObjects);
        if (shouldWiggleShip) {
          // Light bodies still get a visible response at the start of contact.
          this.registerImpactWiggle(Math.max(0.1, impactDeltaVelocity));
        }
        if (this.settings.rideImpactRipple && this.settings.cameraMode === "ride"
          && (groundImpact || shipHitObject)) {
          this.registerRideImpactRipple(impactDeltaVelocity);
        }
      }

      if (!this.settings.objectImpactRipples) return;
      const firstTarget = this.collisionRippleTargets.get(firstHandle);
      const secondTarget = this.collisionRippleTargets.get(secondHandle);
      if (firstTarget) {
        const source = this.collisionSourceCenter(secondHandle, firstTarget);
        if (source) this.registerSurfaceRipple(firstTarget, source, impactDeltaVelocity);
      }
      if (secondTarget) {
        const source = this.collisionSourceCenter(firstHandle, secondTarget);
        if (source) this.registerSurfaceRipple(secondTarget, source, impactDeltaVelocity);
      }
    });
    const speedAfterStep = Math.hypot(velocityAfterStep.x, velocityAfterStep.y, velocityAfterStep.z);
    const maxSpeed = nuclearActive
      ? getUltraNuclearSpeedCap(this.settings.ultraNuclearLevel) ?? NUCLEAR_MAX_SPEED
      : rocketActive ? ROCKET_MAX_SPEED : this.settings.flightMode === "easy" ? 14 : 22;
    if (speedAfterStep > maxSpeed) {
      const speedScale = maxSpeed / speedAfterStep;
      const controlledScale = speedAfterStep > NUCLEAR_MAX_SPEED
        ? Math.max(speedScale, HIGH_SPEED_RELEASE_SCALE)
        : boostedFlightActive ? speedScale : Math.max(speedScale, 0.98);
      balloon.setLinvel({
        x: velocityAfterStep.x * controlledScale,
        y: velocityAfterStep.y * controlledScale,
        z: velocityAfterStep.z * controlledScale,
      }, true);
    }
    for (const moving of this.movingBodies) {
      const position = moving.body.translation();
      const rotation = moving.body.rotation();
      moving.mesh.position.set(position.x, position.y, position.z);
      if (moving.body === balloon && this.settings.flightMode === "easy") {
        this.setShipVisualOrientation(this.temporaryQuaternion);
        moving.mesh.quaternion.copy(this.temporaryQuaternion);
      } else {
        moving.mesh.quaternion.set(rotation.x, rotation.y, rotation.z, rotation.w);
      }
    }
    this.syncAirVisuals();
  }

  private sampleGroundSurfaceHeightAt(x: number, z: number): number | null {
    if (Math.abs(x) > GROUND_HALF_EXTENT || Math.abs(z) > GROUND_HALF_EXTENT) return null;
    const half = this.terrainGridSize / 2;
    const terrainHasRelief = this.terrainSource !== "procedural" || this.terrainDepth > 0;
    if (!this.terrainMesh.visible || !terrainHasRelief
      || Math.abs(x) > half || Math.abs(z) > half) return 0;
    const xCoordinates = this.terrainGridXCoordinates;
    const zCoordinates = this.terrainGridZCoordinates;
    const xLocation = xCoordinates
      ? locateTerrainCoordinate(xCoordinates, x)
      : null;
    const zLocation = zCoordinates
      ? locateTerrainCoordinate(zCoordinates, z)
      : null;
    const gridX = xLocation
      ? xLocation.index + xLocation.fraction
      : ((x + half) / this.terrainGridSize) * this.terrainGridSegments;
    const gridZ = zLocation
      ? zLocation.index + zLocation.fraction
      : ((z + half) / this.terrainGridSize) * this.terrainGridSegments;
    const column = Math.min(this.terrainGridSegments - 1, Math.floor(gridX));
    const row = Math.min(this.terrainGridSegments - 1, Math.floor(gridZ));
    const tx = gridX - column;
    const tz = gridZ - row;
    const side = this.terrainGridSegments + 1;
    const position = this.terrainMesh.geometry.getAttribute("position");
    const a = row * side + column;
    const b = a + 1;
    const c = a + side;
    const d = c + 1;
    const heightA = position.getY(a);
    const heightB = position.getY(b);
    const heightC = position.getY(c);
    const heightD = position.getY(d);
    const height = tx + tz <= 1
      ? heightA + tx * (heightB - heightA) + tz * (heightC - heightA)
      : (1 - tz) * heightB + (1 - tx) * heightC + (tx + tz - 1) * heightD;
    return height + this.terrainMesh.position.y;
  }

  private terrainSurfaceNormalAt(x: number, z: number, target: THREE.Vector3): boolean {
    const center = this.sampleGroundSurfaceHeightAt(x, z);
    if (center === null) return false;
    const sampleStepX = this.terrainGridXCoordinates
      ? terrainCoordinateSpacing(this.terrainGridXCoordinates, x)
      : this.terrainGridSize / this.terrainGridSegments;
    const sampleStepZ = this.terrainGridZCoordinates
      ? terrainCoordinateSpacing(this.terrainGridZCoordinates, z)
      : this.terrainGridSize / this.terrainGridSegments;
    const left = this.sampleGroundSurfaceHeightAt(x - sampleStepX, z);
    const right = this.sampleGroundSurfaceHeightAt(x + sampleStepX, z);
    const back = this.sampleGroundSurfaceHeightAt(x, z - sampleStepZ);
    const front = this.sampleGroundSurfaceHeightAt(x, z + sampleStepZ);
    const slopeX = left !== null && right !== null
      ? (right - left) / (2 * sampleStepX)
      : right !== null ? (right - center) / sampleStepX
        : left !== null ? (center - left) / sampleStepX : 0;
    const slopeZ = back !== null && front !== null
      ? (front - back) / (2 * sampleStepZ)
      : front !== null ? (front - center) / sampleStepZ
        : back !== null ? (center - back) / sampleStepZ : 0;
    target.set(-slopeX, 1, -slopeZ).normalize();
    return true;
  }

  private balloonSupportAlong(normal: THREE.Vector3): number {
    const rotation = this.balloonBody?.rotation();
    if (!rotation) return 0;
    this.temporaryQuaternion.set(rotation.x, rotation.y, rotation.z, rotation.w);
    let support = 0;
    for (const localPoint of this.balloonCollisionSupportVertices) {
      this.temporaryVector
        .copy(localPoint)
        .applyQuaternion(this.temporaryQuaternion);
      // Clearance is measured along the obstacle's outward normal: use the
      // ship's extent toward the obstacle, not its (asymmetric) opposite side.
      support = Math.max(support, -this.temporaryVector.dot(normal));
    }
    return support;
  }

  private removeBalloonVelocityInto(normal: THREE.Vector3): void {
    const balloon = this.balloonBody;
    if (!balloon) return;
    const velocity = balloon.linvel();
    const inwardSpeed = velocity.x * normal.x + velocity.y * normal.y + velocity.z * normal.z;
    if (inwardSpeed >= 0) return;
    const bounce = -inwardSpeed * 0.12;
    balloon.setLinvel({
      x: velocity.x - normal.x * inwardSpeed + normal.x * bounce,
      y: velocity.y - normal.y * inwardSpeed + normal.y * bounce,
      z: velocity.z - normal.z * inwardSpeed + normal.z * bounce,
    }, true);
  }

  private recoverBalloonFromTerrain(): void {
    const balloon = this.balloonBody;
    if (!balloon) return;
    const position = balloon.translation();
    const surfaceHeight = this.sampleGroundSurfaceHeightAt(position.x, position.z);
    if (surfaceHeight === null
      || !this.terrainSurfaceNormalAt(position.x, position.z, this.terrainRecoveryNormal)) return;
    const normal = this.terrainRecoveryNormal;
    const signedClearance = (position.y - surfaceHeight) * normal.y;
    const support = this.balloonSupportAlong(normal);
    if (signedClearance >= support - 0.3) return;
    const correction = (support + 0.2 - signedClearance) / Math.max(0.2, normal.y);
    this.registerRecoveryImpact(normal, true);
    balloon.setTranslation({
      x: position.x,
      y: position.y + correction,
      z: position.z,
    }, true);
    this.removeBalloonVelocityInto(normal);
  }

  private recoverBalloonFromLandmark(): void {
    const balloon = this.balloonBody;
    const landmark = this.cgdLandmarkBody?.translation();
    if (!balloon || !landmark || !this.cgdLandmarkPlanes.length
      || this.cgdColliderDetail !== "near") return;
    const position = balloon.translation();
    const scale = this.cgdLandmarkScale;
    const localX = (position.x - landmark.x) / scale;
    const localY = (position.y - landmark.y) / scale;
    const localZ = (position.z - landmark.z) / scale;
    let nearestPlane: ConvexFacePlane | null = null;
    let nearestInsideDistance = Infinity;
    for (const plane of this.cgdLandmarkPlanes) {
      const insideDistance = (plane.offset
        - plane.normal.x * localX
        - plane.normal.y * localY
        - plane.normal.z * localZ) * scale;
      // Being outside one face by more than the ship's support radius means
      // the two convex bodies are fully separated, even near a sharp corner.
      if (insideDistance < -this.balloonCollisionBoundingRadius - 0.2) return;
      if (insideDistance >= nearestInsideDistance) continue;
      nearestInsideDistance = insideDistance;
      nearestPlane = plane;
    }
    if (!nearestPlane) return;
    const normal = this.cgdRecoveryNormal.copy(nearestPlane.normal);
    const support = this.balloonSupportAlong(normal);
    const correction = nearestInsideDistance + support + 0.2;
    if (correction <= 0) return;
    this.registerRecoveryImpact(normal, false);
    balloon.setTranslation({
      x: position.x + normal.x * correction,
      y: position.y + normal.y * correction,
      z: position.z + normal.z * correction,
    }, true);
    this.removeBalloonVelocityInto(normal);
  }

  private recoverBalloonPenetration(): void {
    this.recoverBalloonFromLandmark();
    this.recoverBalloonFromTerrain();
  }

  private registerRecoveryImpact(normal: THREE.Vector3, ground: boolean): void {
    const velocity = this.balloonBody?.linvel();
    if (!velocity || this.simulationTime - this.lastRecoveryImpactTime < 0.15) return;
    const inwardSpeed = -(velocity.x * normal.x + velocity.y * normal.y + velocity.z * normal.z);
    // Recovery can separate the hull before Rapier creates a new contact event.
    // Treat a moving-inward correction as an impact, but not stationary clearance.
    if (inwardSpeed < 0.05) return;
    this.lastRecoveryImpactTime = this.simulationTime;
    if (ground ? this.settings.collisionWiggleGround : this.settings.collisionWiggleObjects) {
      this.registerImpactWiggle(inwardSpeed);
    }
    if (this.settings.rideImpactRipple && this.settings.cameraMode === "ride") {
      this.registerRideImpactRipple(inwardSpeed);
    }
  }

  private registerCollisionRippleTarget(
    handle: number,
    mesh: THREE.Mesh,
    body: import("@dimforge/rapier3d-compat").RigidBody,
    syncFromPhysics: boolean,
  ): void {
    mesh.geometry.computeBoundingSphere();
    const localRadius = mesh.geometry.boundingSphere?.radius ?? 1;
    const materials = Array.isArray(mesh.material) ? mesh.material : [mesh.material];
    const target: CollisionRippleTarget = {
      mesh,
      body,
      uniforms: materials.map(installSurfaceRipple),
      localRadius,
      syncFromPhysics,
      startedAt: 0,
      strength: 0,
    };
    this.collisionRippleTargets.set(handle, target);
  }

  private collisionSourceCenter(
    sourceHandle: number,
    target: CollisionRippleTarget,
  ): THREE.Vector3 | null {
    if ((this.shipColliderHandles.has(sourceHandle)
      || sourceHandle === this.balloonCollider?.handle
      || sourceHandle === this.rideFieldCollider?.handle) && this.balloonBody) {
      const position = this.balloonBody.translation();
      return new THREE.Vector3(position.x, position.y, position.z);
    }
    const sourceTarget = this.collisionRippleTargets.get(sourceHandle);
    if (sourceTarget) {
      const position = sourceTarget.body.translation();
      return new THREE.Vector3(position.x, position.y, position.z);
    }
    if (this.groundCollisionHandles.has(sourceHandle)) {
      const position = target.body.translation();
      return new THREE.Vector3(position.x, position.y - Math.max(1, target.localRadius), position.z);
    }
    return null;
  }

  private registerSurfaceRipple(
    target: CollisionRippleTarget,
    sourceCenter: THREE.Vector3,
    impactSpeed: number,
  ): void {
    if (target.syncFromPhysics) {
      const position = target.body.translation();
      const rotation = target.body.rotation();
      target.mesh.position.set(position.x, position.y, position.z);
      target.mesh.quaternion.set(rotation.x, rotation.y, rotation.z, rotation.w);
    }
    target.mesh.updateWorldMatrix(true, false);
    const center = target.body.translation();
    const worldCenter = new THREE.Vector3(center.x, center.y, center.z);
    const direction = sourceCenter.sub(worldCenter);
    if (direction.lengthSq() < 1e-8) direction.set(0, 1, 0);
    direction.normalize();
    const scale = target.mesh.getWorldScale(new THREE.Vector3());
    const worldRadius = target.localRadius * Math.max(Math.abs(scale.x), Math.abs(scale.y), Math.abs(scale.z));
    const localOrigin = target.mesh.worldToLocal(worldCenter.addScaledVector(direction, worldRadius * 0.9));
    target.startedAt = this.simulationTime;
    target.strength = THREE.MathUtils.clamp(0.55 + impactSpeed * 0.12, 0.55, 1.5);
    for (const uniforms of target.uniforms) {
      uniforms.origin.value.copy(localOrigin);
      uniforms.age.value = 0;
      uniforms.amplitude.value = target.strength;
    }
    this.activeCollisionRipples.add(target);
  }

  private registerRideImpactRipple(velocityChange: number): void {
    const age = Math.max(0, this.simulationTime - this.rideImpactRippleStartTime);
    const recovery = this.settings.collisionWiggleRecovery;
    const remaining = age < recovery
      ? this.rideImpactRippleStrength * Math.pow(1 - age / recovery, 1.5)
      : 0;
    this.rideImpactRippleStrength = Math.max(
      remaining,
      THREE.MathUtils.clamp(0.45 + velocityChange * 0.12, 0.45, 1),
    );
    this.rideImpactRippleStartTime = this.simulationTime;
  }

  private updateSurfaceImpactRipples(): void {
    const recovery = this.settings.collisionWiggleRecovery;
    Array.from(this.activeCollisionRipples).forEach(target => {
      const age = Math.max(0, this.simulationTime - target.startedAt);
      const envelope = age < recovery ? Math.pow(1 - age / recovery, 1.5) : 0;
      for (const uniforms of target.uniforms) {
        uniforms.age.value = age;
        uniforms.amplitude.value = target.strength * envelope;
      }
      if (envelope <= 0) {
        target.strength = 0;
        this.activeCollisionRipples.delete(target);
      }
    });
  }

  private registerImpactWiggle(velocityChange: number): void {
    if (!this.settings.collisionWiggleEnabled) return;
    const nextAmplitude = impactWiggleAmplitude(
      velocityChange,
      this.settings.collisionWiggleStrength,
    );
    if (nextAmplitude <= 0) return;
    const age = Math.max(0, this.simulationTime - this.impactWiggleStartTime);
    const remaining = age <= this.settings.collisionWiggleRecovery
      ? this.impactWiggleAmplitude * Math.pow(1 - age / this.settings.collisionWiggleRecovery, 1.5)
      : 0;
    this.impactWiggleAmplitude = Math.max(remaining, nextAmplitude);
    this.impactWiggleStartTime = this.simulationTime;
  }

  private applyMagneticAttraction(
    body: import("@dimforge/rapier3d-compat").RigidBody,
    position: { x: number; y: number; z: number },
    velocity: { x: number; y: number; z: number },
    sourcePosition: { x: number; y: number; z: number },
    sourceVelocity: { x: number; y: number; z: number },
    mass: number,
  ): void {
    this.temporaryVector.set(
      sourcePosition.x - position.x,
      sourcePosition.y - position.y,
      sourcePosition.z - position.z,
    );
    const distance = this.temporaryVector.length();
    if (distance < 0.001 || distance >= MAGNET_INFLUENCE_RADIUS) return;
    this.temporaryVector.multiplyScalar(1 / distance);

    const proximity = 1 - distance / MAGNET_INFLUENCE_RADIUS;
    const smoothFalloff = proximity * proximity * (3 - 2 * proximity);
    const sliderStrength = this.settings.magnetStrength / 100;
    let acceleration = MAGNET_MAX_ACCELERATION * sliderStrength * smoothFalloff;

    const relativeTowardSpeed =
      (velocity.x - sourceVelocity.x) * this.temporaryVector.x
      + (velocity.y - sourceVelocity.y) * this.temporaryVector.y
      + (velocity.z - sourceVelocity.z) * this.temporaryVector.z;
    if (relativeTowardSpeed > 0) {
      acceleration = Math.max(0, acceleration - Math.min(acceleration * 0.65, relativeTowardSpeed * 0.24));
    }
    if (acceleration <= 0.001) return;
    const forceScale = Math.min(acceleration, MAGNET_MAX_ACCELERATION) * mass;
    body.addForce({
      x: this.temporaryVector.x * forceScale,
      y: this.temporaryVector.y * forceScale,
      z: this.temporaryVector.z * forceScale,
    }, true);
  }

  private applyEasyFlightControls(
    balloon: import("@dimforge/rapier3d-compat").RigidBody,
    balloonMass: number,
  ): void {
    const pulse = this.keyboardPulse && this.simulationTime <= this.keyboardPulse.expiresAt
      ? this.keyboardPulse
      : null;
    if (!pulse) this.keyboardPulse = null;
    const padAxes = readFlightPadAxes(this.heldNumpadKeys);

    const turn = THREE.MathUtils.clamp(
      this.settings.rudder
        + padAxes.turn
        + (pulse?.rudder ?? 0),
      -2,
      2,
    );
    const climb = THREE.MathUtils.clamp(
      this.settings.elevator
        + padAxes.climb
        + (pulse?.elevator ?? 0),
      -MAX_STICK_CLIMB,
      MAX_STICK_CLIMB,
    );
    const command = stepEasyFlight({
      heading: this.easyHeading,
      turn,
      climb,
      thrust: this.settings.thrust + (pulse?.z ?? 0) * 100,
      rocketMode: this.settings.rocketMode && Math.abs(this.settings.thrust) > 0.01,
      nuclearMode: this.settings.nuclearMode && Math.abs(this.settings.thrust) > 0.01,
      ultraNuclearLevel: this.settings.ultraNuclearLevel,
      deltaSeconds: FIXED_STEP,
    });

    this.easyHeading = command.heading;
    this.temporaryQuaternion.setFromAxisAngle(UP, this.easyHeading);
    balloon.setRotation({
      x: this.temporaryQuaternion.x,
      y: this.temporaryQuaternion.y,
      z: this.temporaryQuaternion.z,
      w: this.temporaryQuaternion.w,
    }, true);
    // The physics body stays level in Easy mode. Nose pitch is visual-only and
    // is shared by the ship, Ride/Chase camera, and laser.
    balloon.setAngvel({ x: 0, y: 0, z: 0 }, true);
    if (this.verticalManeuver) {
      this.temporaryQuaternion.setFromAxisAngle(UP, this.easyHeading);
      this.visualPitchQuaternion.setFromAxisAngle(LOCAL_PITCH_AXIS, -this.easyVisualPitch);
      this.temporaryQuaternion.multiply(this.visualPitchQuaternion);
      const forward = this.verticalManeuverForwardScratch
        .set(0, 0, 1)
        .applyQuaternion(this.temporaryQuaternion);
      const ultraNuclearAcceleration = 6.5
        * NUCLEAR_ACCELERATION_MULTIPLIER
        * getUltraNuclearAccelerationMultiplier(this.settings.ultraNuclearLevel);
      const direction = this.verticalManeuver === "climb" ? 1 : -1;
      balloon.addForce({
        x: forward.x * ultraNuclearAcceleration * balloonMass,
        y: direction * Math.abs(forward.y) * ultraNuclearAcceleration * balloonMass,
        z: forward.z * ultraNuclearAcceleration * balloonMass,
      }, true);
    } else {
      balloon.addForce({
        x: command.accelerationX * balloonMass,
        y: command.accelerationY * balloonMass,
        z: command.accelerationZ * balloonMass,
      }, true);
    }

    if (this.heldNumpadKeys.has("0")) {
      const velocity = balloon.linvel();
      balloon.addForce({
        x: -velocity.x * balloonMass * 5,
        y: -velocity.y * balloonMass * 5,
        z: -velocity.z * balloonMass * 5,
      }, true);
    }
  }

  private applyExperimentalFlightControls(
    balloon: import("@dimforge/rapier3d-compat").RigidBody,
    balloonMass: number,
    balloonVelocity: { x: number; y: number; z: number },
    air: WindSample,
  ): void {
    const rotation = balloon.rotation();
    const orientation = this.temporaryQuaternion.set(rotation.x, rotation.y, rotation.z, rotation.w);
    if (this.verticalManeuver || this.verticalManeuverRecovering) {
      this.applyVerticalManeuverFlightControls(balloon, balloonMass, balloonVelocity, orientation);
      return;
    }
    const relativeAirSpeed = Math.hypot(
      balloonVelocity.x - air.x,
      balloonVelocity.y - air.y,
      balloonVelocity.z - air.z,
    );
    const controlAuthority = THREE.MathUtils.clamp(relativeAirSpeed / 4, 0.24, 1.2);
    const keyboardPulse = this.keyboardPulse && this.simulationTime <= this.keyboardPulse.expiresAt
      ? this.keyboardPulse
      : null;
    if (!keyboardPulse) this.keyboardPulse = null;
    const padAxes = readFlightPadAxes(this.heldNumpadKeys);
    const rudderInput = THREE.MathUtils.clamp(
      this.settings.rudder
        + padAxes.turn
        + (keyboardPulse?.rudder ?? 0),
      -2,
      2,
    );
    const elevatorInput = THREE.MathUtils.clamp(
      this.settings.elevator
        + padAxes.climb
        + (keyboardPulse?.elevator ?? 0),
      -MAX_STICK_CLIMB,
      MAX_STICK_CLIMB,
    );
    const rudderTorque = -rudderInput * balloonMass * 6.5 * controlAuthority;
    // Pulling the stick back (positive elevator input) pitches the nose up.
    const elevatorTorque = elevatorInput * balloonMass * 1.8 * controlAuthority;
    const bodyRight = this.temporaryVector2.set(-1, 0, 0).applyQuaternion(orientation);
    const sideAcceleration = THREE.MathUtils.clamp(1.8 + relativeAirSpeed * 0.15, 1.8, 3);
    balloon.addForce({
      x: bodyRight.x * rudderInput * balloonMass * sideAcceleration,
      y: 0,
      z: bodyRight.z * rudderInput * balloonMass * sideAcceleration,
    }, true);
    balloon.addTorque({
      x: bodyRight.x * elevatorTorque,
      y: rudderTorque,
      z: bodyRight.z * elevatorTorque,
    }, true);
    balloon.addForce({
      x: 0,
      y: elevatorInput * balloonMass * 3,
      z: 0,
    }, true);

    const throttleActive = Math.abs(this.settings.thrust) > 0.01;
    const rocketActive = this.settings.rocketMode && throttleActive;
    const nuclearActive = this.settings.nuclearMode && throttleActive;
    const throttle = THREE.MathUtils.clamp(this.settings.thrust + (keyboardPulse?.z ?? 0) * 100, -100, 100);
    if (Math.abs(throttle) > 0.01) {
      const forward = this.temporaryVector2.set(0, 0, 1).applyQuaternion(orientation);
      const accelerationMultiplier = nuclearActive
        ? NUCLEAR_EXPERIMENTAL_MULTIPLIER
          * getUltraNuclearAccelerationMultiplier(this.settings.ultraNuclearLevel)
        : rocketActive ? ROCKET_EXPERIMENTAL_MULTIPLIER : 1;
      forward.multiplyScalar(48 * (throttle / 100) * accelerationMultiplier);
      balloon.addForce({ x: forward.x, y: forward.y, z: forward.z }, true);
    }
    if (this.heldNumpadKeys.has("0")) {
      const braking = this.clampedVector({
        x: -balloonVelocity.x * balloonMass * 2.2,
        y: -balloonVelocity.y * balloonMass * 2.2,
        z: -balloonVelocity.z * balloonMass * 2.2,
      }, balloonMass * 10);
      balloon.addForce(braking, true);
    }
  }

  private applyVerticalManeuverFlightControls(
    balloon: import("@dimforge/rapier3d-compat").RigidBody,
    balloonMass: number,
    balloonVelocity: { x: number; y: number; z: number },
    orientation: THREE.Quaternion,
  ): void {
    if (this.verticalManeuver) {
      this.verticalManeuverTargetOrientation.setFromAxisAngle(UP, this.verticalManeuverHeading);
      this.verticalManeuverPitchOrientation.setFromAxisAngle(
        LOCAL_PITCH_AXIS,
        this.verticalManeuver === "climb" ? -VERTICAL_MANEUVER_PITCH : VERTICAL_MANEUVER_PITCH,
      );
      this.verticalManeuverTargetOrientation.multiply(this.verticalManeuverPitchOrientation);
    } else {
      this.verticalManeuverTargetOrientation.copy(this.verticalManeuverReturnOrientation);
    }

    const response = 1 - Math.exp(-FIXED_STEP * 7);
    orientation.slerp(this.verticalManeuverTargetOrientation, response).normalize();
    balloon.setRotation({
      x: orientation.x,
      y: orientation.y,
      z: orientation.z,
      w: orientation.w,
    }, true);
    balloon.setAngvel({ x: 0, y: 0, z: 0 }, true);

    const forward = this.verticalManeuverForwardScratch
      .set(0, 0, 1)
      .applyQuaternion(orientation);
    const throttleActive = Math.abs(this.settings.thrust) > 0.01;
    const rocketActive = this.settings.rocketMode && throttleActive;
    const nuclearActive = this.settings.nuclearMode && throttleActive;
    const normalMultiplier = nuclearActive
      ? NUCLEAR_ACCELERATION_MULTIPLIER
        * getUltraNuclearAccelerationMultiplier(this.settings.ultraNuclearLevel)
      : rocketActive ? ROCKET_ACCELERATION_MULTIPLIER : 1;
    const normalAcceleration = 48 * (this.settings.thrust / 100) * normalMultiplier;
    const acceleration = this.verticalManeuver
      ? 48 * NUCLEAR_ACCELERATION_MULTIPLIER
      : normalAcceleration;
    balloon.addForce({
      x: forward.x * acceleration * balloonMass,
      y: forward.y * acceleration * balloonMass,
      z: forward.z * acceleration * balloonMass,
    }, true);

    if (this.heldNumpadKeys.has("0")) {
      balloon.addForce({
        x: -balloonVelocity.x * balloonMass * 2.2,
        y: -balloonVelocity.y * balloonMass * 2.2,
        z: -balloonVelocity.z * balloonMass * 2.2,
      }, true);
    }

    if (this.verticalManeuverRecovering
      && Math.abs(orientation.dot(this.verticalManeuverReturnOrientation)) > 0.999) {
      this.verticalManeuverRecovering = false;
      this.hasVerticalManeuverReturnOrientation = false;
    }
  }

  private clampedVector(vector: WindSample, maxLength: number): WindSample {
    const currentLength = Math.hypot(vector.x, vector.y, vector.z);
    if (currentLength <= maxLength || currentLength < 1e-8) return vector;
    const factor = maxLength / currentLength;
    return { x: vector.x * factor, y: vector.y * factor, z: vector.z * factor };
  }

  private updateWindInstances(): void {
    const balloon = this.balloonBody;
    if (!balloon) return;
    if (this.settings.windStrength <= 0 && this.settings.thermalStrength <= 0) {
      this.windStemInstances.visible = false;
      this.windHeadInstances.visible = false;
      return;
    }
    this.windStemInstances.visible = true;
    this.windHeadInstances.visible = true;
    const position = balloon.translation();
    const spacing = FlyingWorldEngine.WIND_GRID_SPACING;
    const originX = Math.floor(position.x / spacing) * spacing;
    const originZ = Math.floor(position.z / spacing) * spacing;
    const originChanged = originX !== this.windGridOrigin.x || originZ !== this.windGridOrigin.y;
    this.windGridOrigin.set(originX, originZ);
    const fullUpdate = originChanged;
    const slice = this.windUpdateSlice;
    this.windUpdateSlice = (this.windUpdateSlice + 1) % 3;

    let index = 0;
    for (let y = 0; y < FlyingWorldEngine.WIND_GRID_Y; y += 1) {
      for (let z = 0; z < FlyingWorldEngine.WIND_GRID_Z; z += 1) {
        for (let x = 0; x < FlyingWorldEngine.WIND_GRID_X; x += 1) {
          if (!fullUpdate && index % 3 !== slice) {
            index += 1;
            continue;
          }
          const arrowPosition = this.windPositionScratch.set(
            originX + (x - 4) * spacing,
            Math.max(1.5, position.y + (y - 2) * 12),
            originZ + (z - 4) * spacing,
          );
          const flow = sampleWindVector(
            arrowPosition,
            this.simulationTime,
            this.settings.windStrength,
            this.settings.thermalStrength,
          );
          const direction = this.windDirectionScratch.set(flow.x, flow.y, flow.z);
          const horizontalDistance = Math.hypot(arrowPosition.x - 14, arrowPosition.z - 13);
          const heat = this.settings.thermalStrength / 100 * Math.max(0, 1 - horizontalDistance / 15);
          if (direction.lengthSq() < 0.01) direction.set(0.25, 0.06, 0.1);
          const magnitude = direction.length();
          direction.normalize();
          const length = THREE.MathUtils.clamp(1.15 + magnitude * 0.3, 1.15, 2.55);

          this.dummyObject.position.copy(arrowPosition).addScaledVector(direction, length * 0.5);
          this.dummyObject.quaternion.setFromUnitVectors(UP, direction);
          const arrowWidth = this.settings.xrayEnabled && this.settings.xrayWindEnabled
            ? this.settings.xrayWireWidth
            : 1;
          this.dummyObject.scale.set(arrowWidth, length, arrowWidth);
          this.dummyObject.updateMatrix();
          this.windStemInstances.setMatrixAt(index, this.dummyObject.matrix);

          this.dummyObject.position.copy(arrowPosition).addScaledVector(direction, length);
          this.dummyObject.quaternion.setFromUnitVectors(UP, direction);
          this.dummyObject.scale.set(arrowWidth, 1, arrowWidth);
          this.dummyObject.updateMatrix();
          this.windHeadInstances.setMatrixAt(index, this.dummyObject.matrix);
          const color = this.windColorScratch.setHSL(
            THREE.MathUtils.lerp(0.52, 0.105, heat),
            0.78,
            THREE.MathUtils.lerp(0.34, 0.46, heat),
          );
          if (this.settings.xrayEnabled && this.settings.xrayWindEnabled) {
            color.set(this.settings.xrayWireColor).multiplyScalar(this.settings.xrayWireBrightness / 100);
          }
          this.windStemInstances.setColorAt(index, color);
          this.windHeadInstances.setColorAt(index, color);
          index += 1;
        }
      }
    }
    this.windStemInstances.instanceMatrix.needsUpdate = true;
    this.windHeadInstances.instanceMatrix.needsUpdate = true;
    if (this.windStemInstances.instanceColor) this.windStemInstances.instanceColor.needsUpdate = true;
    if (this.windHeadInstances.instanceColor) this.windHeadInstances.instanceColor.needsUpdate = true;
  }

  private syncAirVisuals(): void {
    const thermalVisible = this.settings.thermalStrength > 1;
    this.thermalColumn.visible = thermalVisible;
    this.thermalRing.visible = thermalVisible;
    if (this.thermalColumn.material instanceof THREE.MeshBasicMaterial) {
      this.thermalColumn.material.opacity = 0.025 + this.settings.thermalStrength / 100 * 0.085;
    }
  }

  private setShipVisualOrientation(target: THREE.Quaternion): THREE.Quaternion {
    if (this.settings.flightMode === "easy") {
      target.setFromAxisAngle(UP, this.easyHeading);
      this.visualPitchQuaternion.setFromAxisAngle(LOCAL_PITCH_AXIS, -this.easyVisualPitch);
      return target.multiply(this.visualPitchQuaternion);
    }
    const rotation = this.balloonBody?.rotation();
    if (rotation) target.set(rotation.x, rotation.y, rotation.z, rotation.w);
    else target.identity();
    return target;
  }

  private updateEasyVisualPitch(delta: number): void {
    if (this.settings.flightMode !== "easy") return;
    const pulse = this.keyboardPulse && this.simulationTime <= this.keyboardPulse.expiresAt
      ? this.keyboardPulse
      : null;
    const padAxes = readFlightPadAxes(this.heldNumpadKeys);
    const climb = THREE.MathUtils.clamp(
      this.settings.elevator + padAxes.climb + (pulse?.elevator ?? 0),
      -MAX_STICK_CLIMB,
      MAX_STICK_CLIMB,
    );
    const ordinaryPitch = Math.min(1, Math.abs(climb)) * THREE.MathUtils.degToRad(22);
    const overtravelPitch = Math.max(0, Math.abs(climb) - 1)
      / (MAX_STICK_CLIMB - 1) * THREE.MathUtils.degToRad(12);
    const pitchTarget = this.verticalManeuver
      ? (this.verticalManeuver === "climb" ? VERTICAL_MANEUVER_PITCH : -VERTICAL_MANEUVER_PITCH)
      : Math.sign(climb) * Math.min(
        EASY_VISUAL_PITCH_LIMIT,
        ordinaryPitch + overtravelPitch,
      );
    const response = 1 - Math.exp(-Math.max(0, delta) * 7);
    this.easyVisualPitch += (pitchTarget - this.easyVisualPitch) * response;
    this.setShipVisualOrientation(this.temporaryQuaternion);
    this.balloonVisual.quaternion.copy(this.temporaryQuaternion);
  }

  private updateTailLag(delta: number): void {
    const shipOrientation = this.balloonVisual.quaternion;
    if (!this.tailOrientationInitialized) {
      this.tailWorldOrientation.copy(shipOrientation);
      this.tailOrientationInitialized = true;
    }
    const response = 1 - Math.exp(-Math.max(0, delta) * 2.2);
    this.tailWorldOrientation.slerp(shipOrientation, response);
    this.inverseShipOrientation.copy(shipOrientation).invert();
    this.tailAssembly.quaternion
      .copy(this.inverseShipOrientation)
      .multiply(this.tailWorldOrientation);
  }

  private updateTailLights(): void {
    this.tailWindWiggleUniforms.time.value = this.laserClock;
    this.tailWindWiggleUniforms.amount.value = this.settings.collisionWiggleEnabled
      ? this.settings.tailWiggleStrength / 100
      : 0;
    this.tailWindWiggleUniforms.wind.value = THREE.MathUtils.clamp(
      this.settings.windStrength / 100,
      0,
      1,
    );
    this.tailWindWiggleUniforms.rudder.value = THREE.MathUtils.clamp(this.settings.rudder / 2, -1, 1);
    this.tailWindWiggleUniforms.elevator.value = THREE.MathUtils.clamp(
      this.settings.elevator / MAX_STICK_CLIMB,
      -1,
      1,
    );
    const beaconPhase = this.laserClock % 1.6;
    const beaconOn = beaconPhase < 0.12 || (beaconPhase >= 0.22 && beaconPhase < 0.3);
    this.tailBeaconMaterial.emissiveIntensity = beaconOn ? 1.5 : 0.12;
    this.tailBeaconHaloMaterial.opacity = beaconOn ? 0.42 : 0.08;
    this.tailBeaconLight.intensity = beaconOn ? 1.2 : 0.03;

    const strobePhase = this.laserClock % 1.2;
    const strobeOn = strobePhase < 0.07 || (strobePhase >= 0.17 && strobePhase < 0.24);
    this.tailStrobeMaterial.color.set(strobeOn ? "#f0f8ff" : "#263746");
    this.tailStrobeLight.intensity = strobeOn ? 1.2 : 0.02;
  }

  private updateCamera(delta: number): void {
    const balloon = this.balloonBody;
    if (!balloon) return;
    this.syncCameraClipRange();
    const position = balloon.translation();
    this.setShipVisualOrientation(this.temporaryQuaternion);
    const bodyPosition = new THREE.Vector3(position.x, position.y, position.z);
    let cameraTarget: THREE.Vector3;
    let lookTarget: THREE.Vector3;
    if (this.settings.cameraMode === "ride") {
      // Mount just beyond the dirigible's nose. The old offset sat inside the
      // hull, so the ship filled the forward view; this keeps the craft behind
      // the pilot view while remaining attached to the same rigid body.
      cameraTarget = bodyPosition.clone().add(new THREE.Vector3(0, 0.18, 3.68).applyQuaternion(this.temporaryQuaternion));
      lookTarget = cameraTarget.clone().add(FORWARD.clone().applyQuaternion(this.temporaryQuaternion).multiplyScalar(18));
    } else {
      const aspect = this.camera.aspect;
      const sideOffset = aspect < 0.58 ? 7 : aspect < 0.95 ? 4.8 : 5.8;
      const rearDistance = aspect < 0.58 ? 15.5 : aspect < 0.95 ? 13 : 8.8;
      cameraTarget = bodyPosition.clone().add(new THREE.Vector3(sideOffset, 2.65, -rearDistance).applyQuaternion(this.temporaryQuaternion));
      lookTarget = bodyPosition.clone()
        .add(new THREE.Vector3(0, 0.5, 2.4).applyQuaternion(this.temporaryQuaternion));
    }
    const cameraModeChanged = this.previousCameraMode !== this.settings.cameraMode;
    if (this.settings.cameraMode === "ride" || cameraModeChanged || this.cameraResetPending) {
      // Ride view is rigidly attached to the ship; mode switches snap to their
      // target so a fast craft cannot leave the camera trailing behind it.
      this.camera.position.copy(cameraTarget);
    } else {
      const smoothing = 1 - Math.exp(-Math.max(0, delta) * 3.2);
      this.camera.position.lerp(cameraTarget, smoothing);
    }
    this.previousCameraMode = this.settings.cameraMode;
    if (this.cameraResetPending) {
      // Start from a known upright frame instead of inheriting a possibly
      // inverted camera-up branch from the previous flight.
      this.camera.up.set(0, 1, 0);
      this.camera.quaternion.identity();
      this.cameraBaseOrientationReady = false;
    }
    const forward = this.cameraForwardScratch.copy(lookTarget).sub(this.camera.position);
    if (forward.lengthSq() < 1e-8) return;
    forward.normalize();

    // Project world-up onto the view plane. Near a vertical view that projection
    // collapses; use the previous *base* camera orientation there, and keep its
    // sign continuous. Paused look offsets are layered on top and never become
    // the baseline for the next frame.
    const previousOrientation = this.cameraBaseOrientationReady
      ? this.cameraBaseQuaternion
      : this.camera.quaternion;
    const previousUp = this.cameraPreviousUpScratch
      .set(0, 1, 0)
      .applyQuaternion(previousOrientation)
      .projectOnPlane(forward);
    const desiredUp = this.cameraUpScratch
      .copy(this.cameraWorldUpScratch.set(0, 1, 0))
      .projectOnPlane(forward);
    if (desiredUp.lengthSq() < 1e-4) {
      desiredUp.copy(previousUp);
    }
    if (desiredUp.lengthSq() < 1e-4) {
      desiredUp
        .copy(this.cameraRightScratch.set(1, 0, 0).applyQuaternion(previousOrientation))
        .projectOnPlane(forward);
    }
    if (desiredUp.lengthSq() < 1e-4) {
      desiredUp.set(0, 0, 1).projectOnPlane(forward);
    }
    if (previousUp.lengthSq() > 1e-4 && desiredUp.dot(previousUp) < 0) {
      desiredUp.negate();
    }
    desiredUp.normalize();

    this.temporaryVector.copy(lookTarget);
    this.camera.up.copy(desiredUp);
    this.camera.lookAt(this.temporaryVector);
    this.cameraBaseQuaternion.copy(this.camera.quaternion);
    this.cameraBaseOrientationReady = true;
    if (this.settings.paused && (Math.abs(this.pausedLookYaw) > 1e-5 || Math.abs(this.pausedLookPitch) > 1e-5)) {
      this.pausedLookEuler.set(this.pausedLookPitch, this.pausedLookYaw, 0, "YXZ");
      this.pausedLookQuaternion.setFromEuler(this.pausedLookEuler);
      this.camera.quaternion.copy(this.cameraBaseQuaternion).multiply(this.pausedLookQuaternion);
    }
    this.cameraResetPending = false;

    if (this.celestialLookTarget && this.settings.paused && this.astronomicalEnabled && this.celestialSnapshot) {
      this.temporaryVector.set(...this.celestialSnapshot[this.celestialLookTarget].direction);
      if (this.celestialLookTarget === "sun" && this.celestialSnapshot.sun.altDeg < 10) {
        // Twilight/night previews should show sky near the Sun's bearing, not stare into the ground.
        const az = THREE.MathUtils.degToRad(this.celestialSnapshot.sun.azDeg);
        const alt = THREE.MathUtils.degToRad(10);
        this.temporaryVector.set(Math.sin(az) * Math.cos(alt), Math.sin(alt), Math.cos(az) * Math.cos(alt));
      }
      this.temporaryVector.add(this.camera.position);
      this.camera.up.set(0, 1, 0);
      this.camera.lookAt(this.temporaryVector);
    } else if (!this.settings.paused) {
      this.celestialLookTarget = null;
    }
    const inspectionFov = 52;
    if (this.camera.fov !== inspectionFov) {
      this.camera.fov = inspectionFov;
      this.camera.updateProjectionMatrix();
    }

    this.laserGroup.position.copy(bodyPosition).add(
      this.temporaryVector2
        .set(0, 0.18, 3.78)
        .applyQuaternion(this.temporaryQuaternion),
    );
    this.laserGroup.quaternion.copy(this.temporaryQuaternion);
    this.updateHeadingLaser();
  }

  private syncCameraClipRange(): void {
    // The Island Home terrain maps need a longer horizon than the procedural
    // test floor. The expanded preview reaches 30 km from the origin.
    const mapActive = this.terrainSource !== "procedural";
    const near = mapActive ? 0.5 : 0.1;
    const far = this.terrainSource === "island-home-expanded" ? 34_000
      : mapActive ? 18_000 : 3_000;
    if (Math.abs(this.camera.near - near) < 0.001 && Math.abs(this.camera.far - far) < 1) return;
    this.camera.near = near;
    this.camera.far = far;
    this.camera.updateProjectionMatrix();
  }

  private updateHeadingLaser(): void {
    if (!this.settings.laserEnabled) return;
    this.laserActiveTargets.length = 0;
    for (const target of this.laserRayTargets) {
      if (target.visible) this.laserActiveTargets.push(target);
    }
    this.laserDirectionScratch
      .set(0, 0, 1)
      .applyQuaternion(this.laserGroup.quaternion)
      .normalize();
    this.laserRaycaster.set(this.laserGroup.position, this.laserDirectionScratch);
    this.laserRaycaster.near = 0.05;
    this.laserRaycaster.far = LASER_MAX_DISTANCE;
    this.laserIntersections.length = 0;
    const hit = this.laserRaycaster.intersectObjects(
      this.laserActiveTargets,
      false,
      this.laserIntersections,
    )[0];
    const distance = hit?.distance ?? LASER_MAX_DISTANCE;
    this.laserDistance = distance;
    this.laserGeometry.attributes.instanceEnd.setXYZ(0, 0, 0, distance);
    this.laserGeometry.attributes.instanceEnd.needsUpdate = true;
    this.updateMorseLaserPulses();
    this.laserHitMarker.visible = Boolean(hit);
    if (!hit) return;
    this.laserHitMarker.position
      .copy(hit.point)
      .addScaledVector(this.laserDirectionScratch, -0.035);
    const cycleTime = this.laserClock % LOVE_MORSE_SCHEDULE.cycleSeconds;
    let expansion = 0;
    for (const mark of LOVE_MORSE_SCHEDULE.marks) {
      if (cycleTime >= mark.start && cycleTime < mark.end) {
        // Short, softened transitions keep dots distinct and dashes held large.
        const edgeSeconds = MORSE_UNIT_SECONDS * 0.2;
        expansion = Math.min(
          THREE.MathUtils.smoothstep(cycleTime - mark.start, 0, edgeSeconds),
          THREE.MathUtils.smoothstep(mark.end - cycleTime, 0, edgeSeconds),
        );
        break;
      }
    }
    const baseDiameter = Math.min(9, 0.8 + hit.distance * 0.005);
    this.laserHitMarker.scale.setScalar(baseDiameter * (0.65 + expansion));
  }

  private updateMorseLaserPulses(): void {
    const cycleSeconds = LOVE_MORSE_SCHEDULE.cycleSeconds;
    const cycleTime = this.laserClock % cycleSeconds;
    const travelSeconds = Math.max(
      MORSE_MIN_TRAVEL_SECONDS,
      this.laserDistance / MORSE_DOT_TRAVEL_SPEED,
    );
    LOVE_MORSE_SCHEDULE.emissionTimes.forEach((emissionTime, index) => {
      const age = (cycleTime - emissionTime + cycleSeconds) % cycleSeconds;
      const active = age < travelSeconds;
      const progress = active ? THREE.MathUtils.clamp(age / travelSeconds, 0, 1) : 1;
      const offset = index * 3;
      this.laserPulsePositions[offset] = 0;
      this.laserPulsePositions[offset + 1] = 0;
      this.laserPulsePositions[offset + 2] = active ? progress * this.laserDistance : this.laserDistance;
      const fadeIn = THREE.MathUtils.clamp(age / 0.08, 0, 1);
      const fadeOut = THREE.MathUtils.clamp((travelSeconds - age) / 0.16, 0, 1);
      this.laserPulseOpacities[index] = active ? 0.6 * Math.min(fadeIn, fadeOut) : 0;
      this.laserPulseSizes[index] = active ? THREE.MathUtils.lerp(18, 4, progress) : 0;
    });
    this.laserPulseGeometry.attributes.position.needsUpdate = true;
    this.laserPulseGeometry.attributes.aOpacity.needsUpdate = true;
    this.laserPulseGeometry.attributes.aSize.needsUpdate = true;
  }

  private readTelemetry(): FlyingWorldTelemetry {
    const balloon = this.balloonBody;
    if (!balloon) {
      return {
        altitude: 0,
        altitudeReference: this.terrainBaseElevationMeters === null ? "SIM" : "MSL",
        airspeed: 0,
        windSpeed: 0,
        headingDegrees: 0,
      };
    }
    const position = balloon.translation();
    const velocity = balloon.linvel();
    const air = sampleWindVector(position, this.simulationTime, this.settings.windStrength, this.settings.thermalStrength);
    if (this.settings.flightMode === "easy") {
      this.compassHeadingRadians = this.easyHeading;
    } else {
      const rotation = balloon.rotation();
      const orientation = this.temporaryQuaternion.set(rotation.x, rotation.y, rotation.z, rotation.w);
      const forward = this.verticalManeuverHeadingScratch
        .set(0, 0, 1)
        .applyQuaternion(orientation);
      if (Math.hypot(forward.x, forward.z) > 1e-4) {
        this.compassHeadingRadians = Math.atan2(forward.x, forward.z);
      }
    }
    const headingDegrees = (THREE.MathUtils.radToDeg(this.compassHeadingRadians) + 360) % 360;
    const altitude = computeFlightAltitude(position.y, this.terrainBaseElevationMeters);
    const telemetry: FlyingWorldTelemetry = {
      altitude: altitude.meters,
      altitudeReference: altitude.reference,
      airspeed: computeAirSpeed(velocity, air),
      windSpeed: Math.hypot(air.x, air.y, air.z),
      headingDegrees,
    };
    if (this.hudEnabled) drawFlightHudReadout(this.hudReadout, telemetry);
    return telemetry;
  }
}
