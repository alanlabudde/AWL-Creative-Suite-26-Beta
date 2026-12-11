import { lazy, useCallback, useEffect, useMemo, useRef, useState } from "react";
import { ChevronDown, Download, Pause, Play, RotateCcw, SkipForward, Shuffle, Upload } from "lucide-react";
import {
  buildCollatzField,
  DEFAULT_COLLATZ_FIELD_PARAMS,
  type CollatzFieldParams,
} from "@/lib/collatz-field";
import {
  DEFAULT_PURE_LENIA_PARAMS,
  PURE_LENIA_PRESETS,
  seedPureLeniaField,
  type PureLeniaParams,
  type PureLeniaPreset,
  type PureLeniaSeedProfile,
} from "@/lib/pure-lenia";
import {
  createPureLeniaPhotoSeed,
  samplePureLeniaPhoto,
  type PureLeniaPhotoSample,
} from "@/lib/pure-lenia-image";
import { createExactFrameCanvas } from "@/lib/exact-frame-export";
import type {
  HolographicWorkerBuffers,
  HolographicWorkerConfig,
  HolographicWorkerState,
} from "@/workers/holographic-automata-protocol";
import type {
  PureLeniaWorkerConfig,
  PureLeniaWorkerState,
} from "@/workers/pure-lenia-protocol";

const HomeButton = lazy(async () => {
  const module = await import("@/components/home-button");
  return { default: module.HomeButton };
});

const TILE_COUNT = 9;
const COLLATZ_CONTROL_FIELDS: Array<{
  key: keyof CollatzFieldParams;
  label: string;
  hint: string;
  min: number;
  max: number;
  step: number;
  format: (value: number) => string;
}> = [
  {
    key: "seedLimit",
    label: "Starting integers",
    hint: "Build paths for each starting value from 2 to this limit.",
    min: 16,
    max: 256,
    step: 16,
    format: value => `${Math.round(value)}`,
  },
  {
    key: "maxSteps",
    label: "Steps per path",
    hint: "Caps long orbits so field generation stays bounded.",
    min: 32,
    max: 384,
    step: 16,
    format: value => `${Math.round(value)}`,
  },
  {
    key: "turnWobble",
    label: "Log turn modulation",
    hint: "Adds a smooth log2(n) oscillation to the even/odd turn angles.",
    min: 0,
    max: 18,
    step: 0.5,
    format: value => `${value.toFixed(1)}°`,
  },
  {
    key: "fieldInfluence",
    label: "Automata coupling",
    hint: "Controls how strongly the Collatz field biases growth and transport.",
    min: 0,
    max: 0.6,
    step: 0.01,
    format: value => `${Math.round(value * 100)}%`,
  },
];

type SimulationSize = {
  width: number;
  height: number;
  label: string;
  format: "hdtv" | "square";
};

const HDTV_PRESETS: SimulationSize[] = [
  { width: 32, height: 18, label: "32 × 18", format: "hdtv" },
  { width: 64, height: 36, label: "64 × 36", format: "hdtv" },
  { width: 80, height: 45, label: "80 × 45", format: "hdtv" },
  { width: 160, height: 90, label: "160 × 90", format: "hdtv" },
  { width: 320, height: 180, label: "320 × 180", format: "hdtv" },
  { width: 640, height: 360, label: "640 × 360", format: "hdtv" },
  { width: 960, height: 540, label: "960 × 540", format: "hdtv" },
];
const SQUARE_PRESETS: SimulationSize[] = [
  { width: 18, height: 18, label: "18 × 18", format: "square" },
  { width: 32, height: 32, label: "32 × 32", format: "square" },
  { width: 48, height: 48, label: "48 × 48", format: "square" },
  { width: 64, height: 64, label: "64 × 64", format: "square" },
  { width: 96, height: 96, label: "96 × 96", format: "square" },
  { width: 128, height: 128, label: "128 × 128", format: "square" },
  { width: 160, height: 160, label: "160 × 160", format: "square" },
  { width: 320, height: 320, label: "320 × 320", format: "square" },
  { width: 640, height: 640, label: "640 × 640", format: "square" },
  { width: 960, height: 960, label: "960 × 960", format: "square" },
];
const DEFAULT_SIMULATION_SIZE = HDTV_PRESETS.find(preset => preset.width === 160)!;
const MIN_VIEW_ZOOM = 1;
const MAX_VIEW_ZOOM = 12;

export enum TileKind {
  Hermaphrodite = 0,
  X = 1,
  Cross = 2,
  Horizontal = 3,
  Vertical = 4,
  LeftDiagonal = 5,
  RightDiagonal = 6,
  Dot = 7,
  Hologram = 8,
}
const TILE_LABELS = [
  "Hermaphrodite",
  "X",
  "Cross",
  "Horizontal",
  "Vertical",
  "Left diagonal",
  "Right diagonal",
  "Center dot",
  "Hologram",
] as const;

const TILE_SHORT_LABELS = ["Herm", "X", "+", "H", "V", "\\", "/", "·", "Hol"];
const DEFAULT_DISTRIBUTION = [72, 8, 7, 4, 3, 3, 1, 1, 1];
export const BALANCED_DISTRIBUTION = [12, 11, 11, 11, 11, 11, 11, 11, 11];

export type TileRule = {
  growth: number;
  starvation: number;
  conflict: number;
  activity: number;
  cooldown: number;
};
export type EcologyParams = {
  transmission: number;
  decay: number;
  wakeChance: number;
  wakeCharge: number;
  trailReinforcement: number;
  directionalContinuation: number;
  macroPersistence: number;
  macroDiffusion: number;
  macroInfluence: number;
  collisionThreshold: number;
  transformChance: number;
  refractory: number;
  clusterCohesion: number;
  dotSpread: number;
  hologramSpread: number;
  hologramRecruitment: number;
  hologramStability: number;
  boundaryMutation: number;
  sealedAnomaly: number;
  globalTakeoverThreshold: number;
};
export type EcologyPreset = {
  name: string;
  description: string;
  params: EcologyParams;
};
export type LeniaishParams = {
  kernelRadius: number;
  kernelRing: number;
  kernelWidth: number;
  growthCenter: number;
  growthWidth: number;
  timeStep: number;
  fieldInfluence: number;
  flowConservation: number;
  flowSpeed: number;
};
type Port = "N" | "E" | "S" | "W" | "NW" | "NE" | "SE" | "SW";
type Direction = { dx: number; dy: number; port: Port; opposite: Port };

const DIRECTIONS: Direction[] = [
  { dx: 0, dy: -1, port: "N", opposite: "S" },
  { dx: 1, dy: -1, port: "NE", opposite: "SW" },
  { dx: 1, dy: 0, port: "E", opposite: "W" },
  { dx: 1, dy: 1, port: "SE", opposite: "NW" },
  { dx: 0, dy: 1, port: "S", opposite: "N" },
  { dx: -1, dy: 1, port: "SW", opposite: "NE" },
  { dx: -1, dy: 0, port: "W", opposite: "E" },
  { dx: -1, dy: -1, port: "NW", opposite: "SE" },
];

const SIDE_PORTS = new Set<Port>(["N", "E", "S", "W"]);
const CORNER_PORTS = new Set<Port>(["NW", "NE", "SE", "SW"]);
const ALL_PORTS = new Set<Port>(["N", "E", "S", "W", "NW", "NE", "SE", "SW"]);

const TILE_PORTS: ReadonlyArray<ReadonlySet<Port>> = [
  ALL_PORTS,
  CORNER_PORTS,
  SIDE_PORTS,
  new Set<Port>(["E", "W"]),
  new Set<Port>(["N", "S"]),
  new Set<Port>(["NW", "SE"]),
  new Set<Port>(["NE", "SW"]),
  new Set<Port>(),
  ALL_PORTS,
];

const DEFAULT_RENDER_SETTINGS = {
  lineWidth: 0.1,
  vertexSize: 0.1,
  lineColor: "#111111",
  vertexColor: "#111111",
  backgroundColor: "#f3f1e9",
};

type RenderSettings = typeof DEFAULT_RENDER_SETTINGS;
type TilePalette = {
  hermaphrodite: string;
  x: string;
  cross: string;
  diagonalA: string;
  diagonalB: string;
  horizontal: string;
  vertical: string;
  dot: string;
  hologram: string;
};
type DerivedTilePalette = TilePalette;

const DEFAULT_TILE_PALETTE: TilePalette = {
  hermaphrodite: "#816758",
  x: "#344d7a",
  cross: "#ce8036",
  diagonalA: "#17627a",
  diagonalB: "#513879",
  horizontal: "#e4a52f",
  vertical: "#b85b3d",
  dot: "#ffffff",
  hologram: "#1b2420",
};

const TILE_PALETTE_FIELDS: Array<{
  key: keyof TilePalette;
  label: string;
  testId: string;
}> = [
  { key: "hermaphrodite", label: "Hermaphrodite", testId: "hermaphrodite" },
  { key: "x", label: "X", testId: "x" },
  { key: "cross", label: "Cross", testId: "cross" },
  { key: "horizontal", label: "Horizontal", testId: "horizontal" },
  { key: "vertical", label: "Vertical", testId: "vertical" },
  { key: "diagonalA", label: "Left diagonal", testId: "diagonal-a" },
  { key: "diagonalB", label: "Right diagonal", testId: "diagonal-b" },
  { key: "dot", label: "Center dot", testId: "dot" },
  { key: "hologram", label: "Hologram", testId: "hologram" },
];

export const ECOLOGY_PRESETS: EcologyPreset[] = [
  {
    name: "Chaotic land",
    description: "High collision pressure, frequent reversals, and competing white/charcoal clusters.",
    params: {
      transmission: 0.42,
      decay: 0.045,
      wakeChance: 0.012,
      wakeCharge: 0.72,
       trailReinforcement: 0.52,
       directionalContinuation: 0.34,
       macroPersistence: 0.93,
       macroDiffusion: 0.22,
       macroInfluence: 0.42,
      collisionThreshold: 0.32,
      transformChance: 0.28,
      refractory: 2,
       clusterCohesion: 0.68,
      dotSpread: 0.2,
      hologramSpread: 0.16,
       hologramRecruitment: 0.3,
       hologramStability: 0.72,
      boundaryMutation: 0.42,
      sealedAnomaly: 0.006,
      globalTakeoverThreshold: 0.84,
    },
  },
  {
    name: "Signal garden",
    description: "Longer wakes and cleaner traveling fronts through the directional tiles.",
    params: {
      transmission: 0.34,
      decay: 0.06,
      wakeChance: 0.004,
      wakeCharge: 0.64,
       trailReinforcement: 0.68,
       directionalContinuation: 0.72,
       macroPersistence: 0.965,
       macroDiffusion: 0.26,
       macroInfluence: 0.36,
      collisionThreshold: 0.46,
      transformChance: 0.16,
      refractory: 4,
       clusterCohesion: 0.58,
      dotSpread: 0.1,
      hologramSpread: 0.08,
       hologramRecruitment: 0.2,
       hologramStability: 0.64,
      boundaryMutation: 0.24,
      sealedAnomaly: 0.003,
      globalTakeoverThreshold: 0.9,
    },
  },
  {
    name: "Glider search",
    description: "Low background noise with strong directional transfer and persistent refractory tails.",
    params: {
      transmission: 0.46,
      decay: 0.035,
      wakeChance: 0.0015,
      wakeCharge: 0.68,
       trailReinforcement: 0.62,
       directionalContinuation: 0.82,
       macroPersistence: 0.95,
       macroDiffusion: 0.18,
       macroInfluence: 0.5,
      collisionThreshold: 0.36,
      transformChance: 0.22,
      refractory: 3,
       clusterCohesion: 0.64,
      dotSpread: 0.08,
      hologramSpread: 0.06,
       hologramRecruitment: 0.24,
       hologramStability: 0.68,
      boundaryMutation: 0.3,
      sealedAnomaly: 0.004,
      globalTakeoverThreshold: 0.88,
    },
  },
  {
    name: "Territorial",
    description: "Slow expanding domains with sharp invasion fronts and occasional collapse.",
    params: {
      transmission: 0.26,
      decay: 0.03,
      wakeChance: 0.006,
      wakeCharge: 0.62,
       trailReinforcement: 0.78,
       directionalContinuation: 0.44,
       macroPersistence: 0.98,
       macroDiffusion: 0.34,
       macroInfluence: 0.74,
      collisionThreshold: 0.52,
      transformChance: 0.12,
      refractory: 2,
       clusterCohesion: 0.76,
      dotSpread: 0.24,
      hologramSpread: 0.2,
       hologramRecruitment: 0.34,
       hologramStability: 0.76,
      boundaryMutation: 0.34,
      sealedAnomaly: 0.005,
      globalTakeoverThreshold: 0.86,
    },
  },
];
const DEFAULT_ECOLOGY_PRESET = ECOLOGY_PRESETS[0];
export const DEFAULT_LENIAISH_PARAMS: LeniaishParams = {
  kernelRadius: 6,
  kernelRing: 0.5,
  kernelWidth: 0.2,
  growthCenter: 0.42,
  growthWidth: 0.2,
  timeStep: 0.12,
  fieldInfluence: 0.42,
  flowConservation: 0.72,
  flowSpeed: 0.5,
};
export type LeniaishPreset = {
  name: string;
  description: string;
  params: LeniaishParams;
};
export const LENIAISH_PRESETS: LeniaishPreset[] = [
  {
    name: "Balanced rings",
    description: "A stable starting point with visible halos, moderate flow, and enough room for tile mutation.",
    params: { ...DEFAULT_LENIAISH_PARAMS },
  },
  {
    name: "Halo garden",
    description: "Broad, slow rings that favor persistent regional blooms and softer color-field transitions.",
    params: {
      kernelRadius: 9,
      kernelRing: 0.62,
      kernelWidth: 0.2,
      growthCenter: 0.48,
      growthWidth: 0.25,
      timeStep: 0.07,
      fieldInfluence: 0.32,
      flowConservation: 0.86,
      flowSpeed: 0.34,
    },
  },
  {
    name: "Turbulent bloom",
    description: "A tighter, faster field with stronger coupling and more active turnover at collision fronts.",
    params: {
      kernelRadius: 5,
      kernelRing: 0.36,
      kernelWidth: 0.24,
      growthCenter: 0.56,
      growthWidth: 0.34,
      timeStep: 0.03,
      fieldInfluence: 0.26,
      flowConservation: 0.48,
      flowSpeed: 0.78,
    },
  },
  {
    name: "Quiet orbit",
    description: "A narrow preferred band and high conservation for slower travelling structures.",
    params: {
      kernelRadius: 11,
      kernelRing: 0.56,
      kernelWidth: 0.12,
      growthCenter: 0.46,
      growthWidth: 0.18,
      timeStep: 0.07,
      fieldInfluence: 0.3,
      flowConservation: 0.92,
      flowSpeed: 0.24,
    },
  },
];

function deriveTilePalette(palette: TilePalette): DerivedTilePalette {
  return { ...palette };
}

type CameraState = {
  zoom: number;
  centerX: number;
  centerY: number;
};
type DisplayMode = "glyph" | "color";
type SimulationMode = "ecology" | "pure-lenia" | "pure-collatz";
type PureLeniaColorMode = "level" | "slope" | "rule" | "photo";
type PureLeniaPaletteName = "natural" | "tibetan" | "chinese" | "zebra" | "zebra-mid" | "painted";

const PURE_LENIA_COLOR_MODES: Array<{
  value: PureLeniaColorMode;
  label: string;
  description: string;
}> = [
  {
    value: "level",
    label: "Level bands",
    description: "Colors follow the continuous field value.",
  },
  {
    value: "slope",
    label: "Slope / edge",
    description: "Colors emphasize steep light-dark transitions.",
  },
  {
    value: "rule",
    label: "Rule response",
    description: "Colors follow LENIA's exact neighborhood growth response.",
  },
  {
    value: "photo",
    label: "Source photo color",
    description: "Keeps imported hues while LENIA activity modulates their brightness.",
  },
];

const PURE_LENIA_PALETTES: Array<{
  value: PureLeniaPaletteName;
  label: string;
  description: string;
  colors: readonly string[];
}> = [
  {
    value: "natural",
    label: "Natural earth",
    description: "Stone, moss, water, sand, and warm sky.",
    colors: ["#172126", "#2c3b35", "#4e6658", "#789272", "#b2b985", "#ded2a9", "#b98358", "#81503d", "#f0e4c8"],
  },
  {
    value: "tibetan",
    label: "Tibetan saffron",
    description: "Saffron, monastery red, turquoise, gold, and parchment.",
    colors: ["#241b27", "#4b1f2d", "#7c2530", "#bd542d", "#e59b32", "#e6c65c", "#2d817e", "#76b8a9", "#f1dfb0"],
  },
  {
    value: "chinese",
    label: "Chinese ink & cinnabar",
    description: "Ink wash, jade, porcelain, cinnabar, and imperial gold.",
    colors: ["#11161b", "#26353a", "#3f665f", "#8aa88b", "#d9d7bc", "#e2b45d", "#bd3b2f", "#7a2026", "#f4eee0"],
  },
  {
    value: "zebra",
    label: "Zebra",
    description: "High-contrast black and ivory graphic bands.",
    colors: ["#050505", "#f8f7f0", "#080808", "#fbfaf4", "#111111", "#ffffff", "#0a0a0a", "#f3f1e8", "#000000"],
  },
  {
    value: "zebra-mid",
    label: "Zebra + midtones",
    description: "Black and white zebra contrast softened with graphite midtones.",
    colors: ["#050505", "#f7f6ef", "#292929", "#deddd5", "#646464", "#ffffff", "#3b3b3b", "#b4b4ae", "#101010"],
  },
  {
    value: "painted",
    label: "Painted primaries",
    description: "Black, white, blue, red, yellow, with optional green and orange.",
    colors: ["#080808", "#173f9d", "#d52f35", "#f0c928", "#f5f0dc", "#23784c", "#e4772d", "#ffffff", "#121212"],
  },
];

const PURE_LENIA_PALETTE_SIZES = [4, 5, 6, 7, 8, 9] as const;
export function makePrng(seed: number) {
  let value = (seed >>> 0) || 1;
  return () => {
    value += 0x6d2b79f5;
    let t = value;
    t = Math.imul(t ^ (t >>> 15), t | 1);
    t ^= t + Math.imul(t ^ (t >>> 7), t | 61);
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

function clamp(value: number, min: number, max: number) {
  return Math.max(min, Math.min(max, value));
}

function wrap(value: number, size: number) {
  return (value + size) % size;
}

function indexAt(x: number, y: number, width: number, height: number) {
  return wrap(y, height) * width + wrap(x, width);
}

function kindName(kind: number) {
  return TILE_LABELS[kind] ?? "Unknown";
}

function hasPort(kind: number, port: Port) {
  return TILE_PORTS[kind]?.has(port) ?? false;
}

function relationshipScore(a: number, b: number) {
  if (a === TileKind.Dot || b === TileKind.Dot) return 0;
  if (a === TileKind.Hologram || b === TileKind.Hologram) {
    return a === TileKind.Hermaphrodite || b === TileKind.Hermaphrodite ? 3 : 1;
  }
  if (a === TileKind.Hermaphrodite || b === TileKind.Hermaphrodite) return 2;
  if (
    (a === TileKind.X && (b === TileKind.LeftDiagonal || b === TileKind.RightDiagonal)) ||
    (b === TileKind.X && (a === TileKind.LeftDiagonal || a === TileKind.RightDiagonal))
  ) return 2;
  if (
    (a === TileKind.X && (b === TileKind.Cross || b === TileKind.Horizontal || b === TileKind.Vertical)) ||
    (b === TileKind.X && (a === TileKind.Cross || a === TileKind.Horizontal || a === TileKind.Vertical))
  ) return -1;
  if (
    (a === TileKind.Cross && (b === TileKind.Horizontal || b === TileKind.Vertical)) ||
    (b === TileKind.Cross && (a === TileKind.Horizontal || a === TileKind.Vertical))
  ) return 2;
  if (
    (a === TileKind.LeftDiagonal && b === TileKind.RightDiagonal) ||
    (a === TileKind.RightDiagonal && b === TileKind.LeftDiagonal)
  ) return 1;
  if (a === b) return 1;
  return 0;
}

function bondScore(a: number, b: number, direction: Direction) {
  if (!hasPort(a, direction.port) || !hasPort(b, direction.opposite)) return 0;
  return relationshipScore(a, b);
}

function activityBondScore(a: number, b: number, direction: Direction) {
  const aCanReceive = a === TileKind.Dot || hasPort(a, direction.port);
  const bCanReceive = b === TileKind.Dot || hasPort(b, direction.opposite);
  if (!aCanReceive || !bCanReceive) return 0;
  if (a === TileKind.Dot && b === TileKind.Dot) return 0.65;
  if (a === TileKind.Dot || b === TileKind.Dot) return 1.25;
  return Math.max(0, bondScore(a, b, direction));
}

function localScore(
  grid: Uint8Array,
  x: number,
  y: number,
  candidate: number,
  width: number,
  height: number,
) {
  let support = 0;
  let conflict = 0;
  let bonds = 0;
  for (const direction of DIRECTIONS) {
    const neighbor = grid[indexAt(x + direction.dx, y + direction.dy, width, height)];
    const score = bondScore(candidate, neighbor, direction);
    if (score > 0) {
      support += score;
      bonds += 1;
    } else if (score < 0) {
      conflict += Math.abs(score);
    }
  }
  return { support, conflict, bonds };
}

function chooseWeighted(candidates: number[], weights: number[], random: () => number) {
  const total = weights.reduce((sum, weight) => sum + Math.max(0, weight), 0);
  if (total <= 0 || candidates.length === 0) return candidates[0];
  let cursor = random() * total;
  for (let i = 0; i < candidates.length; i += 1) {
    cursor -= Math.max(0, weights[i]);
    if (cursor <= 0) return candidates[i];
  }
  return candidates[candidates.length - 1];
}

function bestDotGrowth(
  grid: Uint8Array,
  x: number,
  y: number,
  random: () => number,
  width: number,
  height: number,
  rule: TileRule,
  profile?: CompositionProfile,
) {
  const candidates = [
    TileKind.LeftDiagonal,
    TileKind.RightDiagonal,
    TileKind.Horizontal,
    TileKind.Vertical,
    TileKind.X,
    TileKind.Cross,
    TileKind.Hermaphrodite,
  ];
  const scored = candidates.map(candidate => {
    const metrics = localScore(grid, x, y, candidate, width, height);
    const profileSupport = profile
      ? DIRECTIONS.reduce(
        (sum, direction, directionIndex) =>
          sum + (hasPort(candidate, direction.port) ? profile.directionWeights[directionIndex] : 0),
        0,
      ) / DIRECTIONS.length
      : 0;
    const junctionSupport = candidate === TileKind.Hermaphrodite
      ? (profile?.junctionBias ?? 0)
      : 0;
    return Math.max(0, metrics.support - metrics.conflict * 1.4) +
      metrics.bonds * 0.45 +
      profileSupport * 0.55 +
      junctionSupport * 0.7;
  });
  const best = Math.max(...scored);
  if (best < rule.growth || random() > Math.min(0.9, 0.18 + best * 0.11)) return TileKind.Dot;
  const threshold = Math.max(0, best - 1.25);
  const viable = candidates.filter((_, i) => scored[i] >= threshold);
  const weights = viable.map(candidate => {
    const score = scored[candidates.indexOf(candidate)];
    return Math.max(0.05, score);
  });
  return chooseWeighted(viable, weights, random);
}

const ACTIVITY_READY = 0;
const ACTIVITY_ACTIVE = 1;
const ACTIVITY_COOLING = 2;

function bitCount(value: number) {
  let count = 0;
  let remaining = value;
  while (remaining !== 0) {
    remaining &= remaining - 1;
    count += 1;
  }
  return count;
}

function chooseActivityGrowth(directionMask: number, random: () => number) {
  const directionCount = bitCount(directionMask);
  const hasHorizontal = Boolean(directionMask & ((1 << 2) | (1 << 6)));
  const hasVertical = Boolean(directionMask & ((1 << 0) | (1 << 4)));
  const hasLeftDiagonal = Boolean(directionMask & ((1 << 7) | (1 << 3)));
  const hasRightDiagonal = Boolean(directionMask & ((1 << 1) | (1 << 5)));

  if (directionCount >= 3 || (hasHorizontal && hasVertical)) {
    return random() < 0.55 ? TileKind.Cross : TileKind.X;
  }
  if (hasLeftDiagonal && hasRightDiagonal) return TileKind.X;
  if (hasLeftDiagonal) return TileKind.LeftDiagonal;
  if (hasRightDiagonal) return TileKind.RightDiagonal;
  if (hasHorizontal) return TileKind.Horizontal;
  if (hasVertical) return TileKind.Vertical;
  return TileKind.Dot;
}

function chooseBoundaryMutation(kind: number, incomingMask: number, random: () => number) {
  const directional = chooseActivityGrowth(incomingMask, random);
  if (directional !== kind && random() < 0.65) return directional;
  if (kind === TileKind.Dot || kind === TileKind.Hologram) {
    return random() < 0.5 ? TileKind.Cross : TileKind.X;
  }
  if (kind === TileKind.Hermaphrodite) {
    return random() < 0.5 ? TileKind.Cross : TileKind.X;
  }
  if (kind === TileKind.Cross) {
    return random() < 0.5 ? TileKind.X : TileKind.Horizontal;
  }
  if (kind === TileKind.X) {
    return random() < 0.5 ? TileKind.Cross : TileKind.LeftDiagonal;
  }
  if (kind === TileKind.Horizontal) return TileKind.Vertical;
  if (kind === TileKind.Vertical) return TileKind.Horizontal;
  return TileKind.X;
}

function fillNeighborKindCounts(
  counts: Uint8Array,
  grid: Uint8Array,
  x: number,
  y: number,
  width: number,
  height: number,
) {
  counts.fill(0);
  for (const direction of DIRECTIONS) {
    counts[grid[indexAt(x + direction.dx, y + direction.dy, width, height)]] += 1;
  }
}

function directionFamilies(mask: number) {
  const northSouth = Boolean(mask & ((1 << 0) | (1 << 4)));
  const eastWest = Boolean(mask & ((1 << 2) | (1 << 6)));
  const fallingDiagonal = Boolean(mask & ((1 << 3) | (1 << 7)));
  const risingDiagonal = Boolean(mask & ((1 << 1) | (1 << 5)));
  const orthogonalCount = Number(northSouth) + Number(eastWest);
  const diagonalCount = Number(fallingDiagonal) + Number(risingDiagonal);
  return {
    orthogonalCount,
    diagonalCount,
    familyCount: orthogonalCount + diagonalCount,
  };
}

type CompositionProfile = {
  shares: number[];
  directionWeights: number[];
  junctionBias: number;
};

function flowMaskForKind(kind: number) {
  switch (kind) {
    case TileKind.Horizontal:
      return (1 << 2) | (1 << 6);
    case TileKind.Vertical:
      return (1 << 0) | (1 << 4);
    case TileKind.LeftDiagonal:
      return (1 << 3) | (1 << 7);
    case TileKind.RightDiagonal:
      return (1 << 1) | (1 << 5);
    case TileKind.Cross:
      return (1 << 0) | (1 << 2) | (1 << 4) | (1 << 6);
    case TileKind.X:
      return (1 << 1) | (1 << 3) | (1 << 5) | (1 << 7);
    case TileKind.Hermaphrodite:
    case TileKind.Hologram:
      return 0xff;
    default:
      return 0;
  }
}

function rotateDirectionMask(mask: number, amount: number) {
  let rotated = 0;
  for (let index = 0; index < DIRECTIONS.length; index += 1) {
    if (mask & (1 << index)) {
      rotated |= 1 << ((index + amount + DIRECTIONS.length) % DIRECTIONS.length);
    }
  }
  return rotated;
}

function buildCompositionProfile(distribution: number[]): CompositionProfile {
  const total = Math.max(1, distribution.reduce((sum, value) => sum + Math.max(0, value), 0));
  const shares = Array.from({ length: TILE_COUNT }, (_, kind) =>
    Math.max(0, distribution[kind] ?? 0) / total,
  );
  const rawDirectionWeights = DIRECTIONS.map(direction =>
    shares.reduce((sum, share, kind) => sum + (hasPort(kind, direction.port) ? share : 0), 0),
  );
  const maximumDirectionWeight = Math.max(...rawDirectionWeights, 0.001);
  const directionWeights = rawDirectionWeights.map(weight => weight / maximumDirectionWeight);
  const junctionBias = clamp(
    shares[TileKind.Hermaphrodite] * 1.45 +
      shares[TileKind.Cross] * 0.9 +
      shares[TileKind.X] * 0.9 +
      shares[TileKind.Hologram] * 0.35,
    0,
    1,
  );
  return { shares, directionWeights, junctionBias };
}

function chooseProfiledActivityGrowth(
  directionMask: number,
  profile: CompositionProfile,
  random: () => number,
) {
  const directionCount = bitCount(directionMask);
  const families = directionFamilies(directionMask);
  if (
    directionCount >= 3 &&
    profile.junctionBias > 0.32 &&
    random() < profile.junctionBias * 0.65
  ) {
    return TileKind.Hermaphrodite;
  }
  if (
    families.orthogonalCount > 0 &&
    families.diagonalCount > 0 &&
    profile.junctionBias > 0.52 &&
    random() < profile.junctionBias * 0.42
  ) {
    return TileKind.Hermaphrodite;
  }
  return chooseActivityGrowth(directionMask, random);
}

type LeniaishKernelOffset = {
  dx: number;
  dy: number;
  weight: number;
  directionIndex: number;
};

type LeniaishWorkspace = {
  sourceField: Float32Array;
  sourceSignal: Float32Array;
  grownField: Float32Array;
  transportedA: Float32Array;
  transportedB: Float32Array;
};

type EvolutionWorkspace = LeniaishWorkspace & {
  incomingEnergy: Float32Array;
  outgoingEnergy: Float32Array;
  incomingDirections: Uint8Array;
  flowMaskA: Uint8Array;
  flowMaskB: Uint8Array;
  macroFieldA: Float32Array;
  macroFieldB: Float32Array;
  gridA: Uint8Array;
  gridB: Uint8Array;
  activityA: Uint8Array;
  activityB: Uint8Array;
  phaseA: Float32Array;
  phaseB: Float32Array;
};

export function createEvolutionWorkspace(): EvolutionWorkspace {
  return {
    sourceField: new Float32Array(),
    sourceSignal: new Float32Array(),
    grownField: new Float32Array(),
    transportedA: new Float32Array(),
    transportedB: new Float32Array(),
    incomingEnergy: new Float32Array(),
    outgoingEnergy: new Float32Array(),
    incomingDirections: new Uint8Array(),
    flowMaskA: new Uint8Array(),
    flowMaskB: new Uint8Array(),
    macroFieldA: new Float32Array(),
    macroFieldB: new Float32Array(),
    gridA: new Uint8Array(),
    gridB: new Uint8Array(),
    activityA: new Uint8Array(),
    activityB: new Uint8Array(),
    phaseA: new Float32Array(),
    phaseB: new Float32Array(),
  };
}

function ensureEvolutionWorkspace(workspace: EvolutionWorkspace, length: number) {
  if (workspace.sourceField.length !== length) workspace.sourceField = new Float32Array(length);
  if (workspace.sourceSignal.length !== length) workspace.sourceSignal = new Float32Array(length);
  if (workspace.grownField.length !== length) workspace.grownField = new Float32Array(length);
  if (workspace.transportedA.length !== length) workspace.transportedA = new Float32Array(length);
  if (workspace.transportedB.length !== length) workspace.transportedB = new Float32Array(length);
  if (workspace.incomingEnergy.length !== length) workspace.incomingEnergy = new Float32Array(length);
  if (workspace.outgoingEnergy.length !== length) workspace.outgoingEnergy = new Float32Array(length);
  if (workspace.incomingDirections.length !== length) workspace.incomingDirections = new Uint8Array(length);
  if (workspace.flowMaskA.length !== length) workspace.flowMaskA = new Uint8Array(length);
  if (workspace.flowMaskB.length !== length) workspace.flowMaskB = new Uint8Array(length);
  if (workspace.macroFieldA.length !== length) workspace.macroFieldA = new Float32Array(length);
  if (workspace.macroFieldB.length !== length) workspace.macroFieldB = new Float32Array(length);
  if (workspace.gridA.length !== length) workspace.gridA = new Uint8Array(length);
  if (workspace.gridB.length !== length) workspace.gridB = new Uint8Array(length);
  if (workspace.activityA.length !== length) workspace.activityA = new Uint8Array(length);
  if (workspace.activityB.length !== length) workspace.activityB = new Uint8Array(length);
  if (workspace.phaseA.length !== length) workspace.phaseA = new Float32Array(length);
  if (workspace.phaseB.length !== length) workspace.phaseB = new Float32Array(length);
}

const LENIAISH_KERNEL_CACHE = new Map<string, LeniaishKernelOffset[]>();

function directionIndexForOffset(dx: number, dy: number) {
  const normalizedX = Math.sign(dx);
  const normalizedY = Math.sign(dy);
  return DIRECTIONS.findIndex(direction =>
    direction.dx === normalizedX && direction.dy === normalizedY
  );
}

function kernelDirectionWeight(kind: number, dx: number, dy: number) {
  if (dx === 0 && dy === 0) return 0.4;
  if (kind === TileKind.Dot) return 0.72;
  const directionIndex = directionIndexForOffset(dx, dy);
  if (directionIndex < 0) return 0.2;
  const direction = DIRECTIONS[directionIndex];
  return hasPort(kind, direction.port) ? 1 : 0.2;
}

function buildLeniaishKernel(params: LeniaishParams) {
  const radius = clamp(Math.round(params.kernelRadius), 1, 16);
  const ring = clamp(params.kernelRing, 0, 1);
  const width = Math.max(0.02, params.kernelWidth);
  const cacheKey = `${radius}:${ring.toFixed(4)}:${width.toFixed(4)}`;
  const cached = LENIAISH_KERNEL_CACHE.get(cacheKey);
  if (cached) return cached;
  const offsets: LeniaishKernelOffset[] = [];
  for (let dy = -radius; dy <= radius; dy += 1) {
    for (let dx = -radius; dx <= radius; dx += 1) {
      const distance = Math.hypot(dx, dy) / radius;
      if (distance > 1) continue;
      const ringDistance = (distance - ring) / width;
      const weight = Math.exp(-0.5 * ringDistance * ringDistance);
      if (weight < 0.002) continue;
      offsets.push({
        dx,
        dy,
        weight,
        directionIndex: directionIndexForOffset(dx, dy),
      });
    }
  }
  if (LENIAISH_KERNEL_CACHE.size >= 48) {
    const oldestKey = LENIAISH_KERNEL_CACHE.keys().next().value;
    if (oldestKey) LENIAISH_KERNEL_CACHE.delete(oldestKey);
  }
  LENIAISH_KERNEL_CACHE.set(cacheKey, offsets);
  return offsets;
}

export function evolveLeniaishField(
  grid: Uint8Array,
  activity: Uint8Array,
  phase: Float32Array,
  flowMask: Uint8Array,
  macroField: Float32Array,
  previousField: Float32Array,
  width: number,
  height: number,
  params: LeniaishParams,
  workspace?: LeniaishWorkspace,
) {
  const length = grid.length;
  if (length === 0) return new Float32Array();
  const kernel = buildLeniaishKernel(params);
  const scratch = workspace ?? {
    sourceField: new Float32Array(length),
    sourceSignal: new Float32Array(length),
    grownField: new Float32Array(length),
    transportedA: new Float32Array(length),
    transportedB: new Float32Array(length),
  };
  if (workspace) {
    if (scratch.sourceField.length !== length) scratch.sourceField = new Float32Array(length);
    if (scratch.sourceSignal.length !== length) scratch.sourceSignal = new Float32Array(length);
    if (scratch.grownField.length !== length) scratch.grownField = new Float32Array(length);
    if (scratch.transportedA.length !== length) scratch.transportedA = new Float32Array(length);
    if (scratch.transportedB.length !== length) scratch.transportedB = new Float32Array(length);
  }
  const sourceField = scratch.sourceField;
  const sourceSignal = scratch.sourceSignal;

  for (let index = 0; index < length; index += 1) {
    const signal = clamp(
      (phase[index] ?? 0) * 0.78 +
        (activity[index] === ACTIVITY_ACTIVE ? 0.28 : 0) +
        (macroField[index] ?? 0) * 0.08,
      0,
      1,
    );
    sourceSignal[index] = signal;
    sourceField[index] = clamp(
      (previousField[index] ?? 0) * 0.78 +
        signal * (0.08 + params.fieldInfluence * 0.16),
      0,
      1,
    );
  }

  const grownField = scratch.grownField;
  const growthWidth = Math.max(0.02, params.growthWidth);
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      const index = y * width + x;
      const kind = grid[index];
      let weightedPotential = 0;
      let totalWeight = 0;
      for (const offset of kernel) {
        const directionWeight = kind === TileKind.Dot
          ? 0.72
          : offset.directionIndex < 0
            ? 0.4
            : hasPort(kind, DIRECTIONS[offset.directionIndex].port)
              ? 1
              : 0.2;
        const weight = offset.weight * directionWeight;
        if (weight <= 0) continue;
        weightedPotential += sourceField[indexAt(x + offset.dx, y + offset.dy, width, height)] * weight;
        totalWeight += weight;
      }
      const potential = totalWeight > 0
        ? weightedPotential / totalWeight
        : sourceField[index];
      const bandDistance = (potential - params.growthCenter) / growthWidth;
      const preferredBand = Math.exp(-0.5 * bandDistance * bandDistance);
      const signedGrowth = (preferredBand - 0.46) * 0.95;
      const injectedSignal = sourceSignal[index] * (0.025 + params.fieldInfluence * 0.035);
      grownField[index] = clamp(
        sourceField[index] + signedGrowth * params.timeStep + injectedSignal,
        0,
        1,
      );
    }
  }

  const transportedField = workspace
    ? previousField === scratch.transportedA
      ? scratch.transportedB
      : scratch.transportedA
    : new Float32Array(length);
  transportedField.fill(0);
  const movedFraction = clamp(params.flowSpeed * params.flowConservation * 0.2, 0, 0.2);
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      const index = y * width + x;
      const localValue = grownField[index];
      const flowAmount = localValue * movedFraction;
      transportedField[index] += localValue - flowAmount;
      const mask = flowMask[index] || flowMaskForKind(grid[index]);
      const directionCount = bitCount(mask);
      if (flowAmount <= 0 || directionCount === 0) {
        transportedField[index] += flowAmount;
        continue;
      }
      const share = flowAmount / directionCount;
      for (let directionIndex = 0; directionIndex < DIRECTIONS.length; directionIndex += 1) {
        if (!(mask & (1 << directionIndex))) continue;
        const direction = DIRECTIONS[directionIndex];
        const targetIndex = indexAt(x + direction.dx, y + direction.dy, width, height);
        transportedField[targetIndex] += share;
      }
    }
  }
  for (let index = 0; index < transportedField.length; index += 1) {
    transportedField[index] = clamp(transportedField[index], 0, 1);
  }
  return transportedField;
}

export function evolveGrid(
  grid: Uint8Array,
  activity: Uint8Array,
  phase: Float32Array,
  random: () => number,
  width: number,
  height: number,
  rules: TileRule[],
  ecology: EcologyParams,
  boundaryMutationEnabled = true,
  sealedAnomalyEnabled = true,
  globalTakeoverEnabled = true,
  distribution = DEFAULT_DISTRIBUTION,
  flowMask = new Uint8Array(grid.length),
  macroField = new Float32Array(grid.length),
  leniaField = new Float32Array(grid.length),
  leniaishParams = DEFAULT_LENIAISH_PARAMS,
  leniaishEnabled = false,
  workspace?: EvolutionWorkspace,
  collatzField = new Float32Array(grid.length),
  collatzEnabled = false,
  collatzParams = DEFAULT_COLLATZ_FIELD_PARAMS,
) {
  if (workspace) ensureEvolutionWorkspace(workspace, grid.length);
  const composition = buildCompositionProfile(distribution);
  const currentFlowMask = flowMask.length === grid.length ? flowMask : new Uint8Array(grid.length);
  const currentMacroField = macroField.length === grid.length ? macroField : new Float32Array(grid.length);
  const currentLeniaField = leniaField.length === grid.length ? leniaField : new Float32Array(grid.length);
  const currentCollatzField = collatzField.length === grid.length ? collatzField : new Float32Array(grid.length);
  const nextLeniaField = leniaishEnabled
    ? evolveLeniaishField(
      grid,
      activity,
      phase,
      currentFlowMask,
      currentMacroField,
      currentLeniaField,
      width,
      height,
      leniaishParams,
      workspace,
    )
    : new Float32Array(grid.length);
  const population = new Uint32Array(TILE_COUNT);
  for (let index = 0; index < grid.length; index += 1) {
    population[grid[index]] += 1;
  }
  let dominantKind = TileKind.Dot;
  for (let kind = 1; kind < TILE_COUNT; kind += 1) {
    if (population[kind] > population[dominantKind]) dominantKind = kind;
  }
  const dominantShare = population[dominantKind] / Math.max(1, grid.length);
  let globalTakeoverIndex = -1;
  if (globalTakeoverEnabled && dominantShare >= ecology.globalTakeoverThreshold) {
    const start = Math.floor(random() * grid.length);
    for (let offset = 0; offset < grid.length; offset += 1) {
      const candidate = (start + offset) % grid.length;
      if (grid[candidate] === dominantKind) {
        globalTakeoverIndex = candidate;
        break;
      }
    }
  }
  const incomingEnergy = workspace ? workspace.incomingEnergy : new Float32Array(grid.length);
  const outgoingEnergy = workspace ? workspace.outgoingEnergy : new Float32Array(grid.length);
  const incomingDirections = workspace
    ? workspace.incomingDirections
    : new Uint8Array(grid.length);
  incomingEnergy.fill(0);
  outgoingEnergy.fill(0);
  incomingDirections.fill(0);
  const nextFlowMask = workspace
    ? currentFlowMask === workspace.flowMaskA
      ? workspace.flowMaskB
      : workspace.flowMaskA
    : new Uint8Array(grid.length);
  const nextMacroField = workspace
    ? currentMacroField === workspace.macroFieldA
      ? workspace.macroFieldB
      : workspace.macroFieldA
    : new Float32Array(grid.length);
  nextFlowMask.fill(0);
  nextMacroField.fill(0);
  const targetIndexes = new Int32Array(DIRECTIONS.length);
  const targetWeights = new Float32Array(DIRECTIONS.length);
  const targetDirections = new Uint8Array(DIRECTIONS.length);

  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      const index = y * width + x;
      const phaseLevel = phase[index];
      const canEmit = activity[index] === ACTIVITY_ACTIVE ||
        (activity[index] === ACTIVITY_READY && phaseLevel >= 0.52);
      if (!canEmit) continue;
      const kind = grid[index];
      const preferredFlowMask = currentFlowMask[index] || flowMaskForKind(kind);
      let targetCount = 0;
      let totalWeight = 0;
      for (let directionIndex = 0; directionIndex < DIRECTIONS.length; directionIndex += 1) {
        const direction = DIRECTIONS[directionIndex];
        const neighborIndex = indexAt(x + direction.dx, y + direction.dy, width, height);
        const neighbor = grid[neighborIndex];
        const bond = activityBondScore(kind, neighbor, direction);
        if (bond <= 0) continue;
        const profileFactor = 0.78 + composition.directionWeights[directionIndex] * 0.44;
        const flowFactor = preferredFlowMask === 0
          ? 1
          : preferredFlowMask & (1 << directionIndex)
            ? 1 + ecology.directionalContinuation * 0.9
            : 1 - ecology.directionalContinuation * 0.2;
        const trailFactor = 1 + phase[neighborIndex] * ecology.trailReinforcement * 0.22;
        const macroFactor = 1 + currentMacroField[neighborIndex] * ecology.macroInfluence * 0.42;
        const collatzFactor = collatzEnabled
          ? 1 + currentCollatzField[neighborIndex] * collatzParams.fieldInfluence * 0.5
          : 1;
        const routeWeight = bond * profileFactor * flowFactor * trailFactor * macroFactor * collatzFactor;
        targetIndexes[targetCount] = neighborIndex;
        targetWeights[targetCount] = routeWeight;
        targetDirections[targetCount] = directionIndex;
        targetCount += 1;
        totalWeight += routeWeight;
      }
      if (targetCount === 0 || totalWeight <= 0) continue;
      const budget = Math.min(phaseLevel, phaseLevel * ecology.transmission);
      outgoingEnergy[index] = budget;
      for (let targetIndex = 0; targetIndex < targetCount; targetIndex += 1) {
        const neighborIndex = targetIndexes[targetIndex];
        const transmitted = budget * targetWeights[targetIndex] / totalWeight;
        incomingEnergy[neighborIndex] = Math.min(1.8, incomingEnergy[neighborIndex] + transmitted);
        incomingDirections[neighborIndex] |= 1 << ((targetDirections[targetIndex] + 4) % DIRECTIONS.length);
      }
    }
  }

  const macroRetention = clamp(ecology.macroPersistence, 0.75, 0.999);
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      const index = y * width + x;
      let neighboringMacro = 0;
      for (const direction of DIRECTIONS) {
        neighboringMacro += currentMacroField[
          indexAt(x + direction.dx, y + direction.dy, width, height)
        ];
      }
      const macroAverage = neighboringMacro / DIRECTIONS.length;
      const currentMacro = currentMacroField[index];
      const activitySignal = clamp(
        phase[index] * 0.58 +
          (activity[index] === ACTIVITY_ACTIVE ? 0.32 : 0) +
          incomingEnergy[index] * 0.14,
        0,
        1,
      );
      const diffusedMacro = currentMacro +
        (macroAverage - currentMacro) * clamp(ecology.macroDiffusion, 0, 1);
      const macroDepositRate =
        0.018 +
        ecology.trailReinforcement * 0.025 +
        ecology.clusterCohesion * 0.012;
      const depositedMacro = activitySignal * macroDepositRate;
      const collatzDeposit = collatzEnabled
        ? currentCollatzField[index] * collatzParams.fieldInfluence * 0.008
        : 0;
      nextMacroField[index] = clamp(
        diffusedMacro * macroRetention + depositedMacro + collatzDeposit,
        0,
        1,
      );
    }
  }

  const next = workspace
    ? grid === workspace.gridA
      ? workspace.gridB
      : workspace.gridA
    : new Uint8Array(grid);
  next.set(grid);
  const nextActivity = workspace
    ? activity === workspace.activityA
      ? workspace.activityB
      : workspace.activityA
    : new Uint8Array(activity.length);
  const nextPhaseRef = workspace
    ? phase === workspace.phaseA
      ? workspace.phaseB
      : workspace.phaseA
    : new Float32Array(phase.length);
  nextActivity.fill(0);
  nextPhaseRef.fill(0);
  const counts = new Uint8Array(TILE_COUNT);
  let activeCount = 0;
  for (let y = 0; y < height; y += 1) {
    for (let x = 0; x < width; x += 1) {
      const index = y * width + x;
      const kind = grid[index];
      const rule = rules[kind] ?? DEFAULT_TILE_RULES[kind];
      const leniaSupport = leniaishEnabled
        ? currentLeniaField[index] * leniaishParams.fieldInfluence * 0.9
        : 0;
      const collatzSupport = collatzEnabled
        ? currentCollatzField[index] * collatzParams.fieldInfluence * 0.9
        : 0;
      const incoming = clamp(incomingEnergy[index] + leniaSupport + collatzSupport, 0, 2);
      const incomingMask = incomingDirections[index];
      const currentPhase = phase[index];
      const regionalPressure = currentMacroField[index];
      let nextKind = kind;
      fillNeighborKindCounts(counts, grid, x, y, width, height);
      const families = directionFamilies(incomingMask);
      let support = 0;
      let conflict = 0;
      let diagonalSupport = 0;
      let orthogonalSupport = 0;
      for (const direction of DIRECTIONS) {
        const neighbor = grid[indexAt(x + direction.dx, y + direction.dy, width, height)];
        const currentScore = bondScore(kind, neighbor, direction);
        if (currentScore > 0) support += currentScore;
        else if (currentScore < 0) conflict -= currentScore;
        const diagonalScore = bondScore(TileKind.X, neighbor, direction);
        const orthogonalScore = bondScore(TileKind.Cross, neighbor, direction);
        if (diagonalScore > 0) diagonalSupport += diagonalScore;
        if (orthogonalScore > 0) orthogonalSupport += orthogonalScore;
      }
      const starving = support < rule.starvation || conflict > rule.conflict;
      const maxFamilySupport = Math.max(diagonalSupport, orthogonalSupport, 0.001);
      const familyBalance = Math.min(diagonalSupport, orthogonalSupport) / maxFamilySupport;
      const collision = incoming >= ecology.collisionThreshold && families.familyCount >= 2;
      const intenseCollision = incoming >= ecology.collisionThreshold * 1.45 && families.familyCount >= 3;
      const sameSpeciesCluster = counts[kind] >= 2;
      const clusterPressure = clamp(counts[kind] / DIRECTIONS.length, 0, 1);
      const clusterShield = clamp(
        1 - ecology.clusterCohesion * clusterPressure * 0.72 -
          regionalPressure * ecology.macroInfluence * 0.2,
        0.18,
        1,
      );
      const morphChance = Math.max(0.18, ecology.transformChance);
      const shedStructure = starving && random() < morphChance *
        (sameSpeciesCluster ? 0.16 : 0.62) * clusterShield;
      const differentNeighbors = DIRECTIONS.length - counts[kind];
      const boundaryMutation =
        boundaryMutationEnabled &&
        sameSpeciesCluster &&
        differentNeighbors > 0 &&
        differentNeighbors <= 4 &&
        (incoming >= ecology.collisionThreshold * 0.35 || currentPhase >= 0.24) &&
        random() < ecology.boundaryMutation;
      const sealedAnomaly =
        sealedAnomalyEnabled &&
        counts[kind] >= 7 &&
        random() < ecology.sealedAnomaly;
      const globalTakeoverMutation = index === globalTakeoverIndex;

      if (globalTakeoverMutation || sealedAnomaly || boundaryMutation) {
        nextKind = chooseBoundaryMutation(kind, incomingMask, random);
      } else if (kind === TileKind.Dot) {
        const clustered = counts[TileKind.Dot] >= 2;
        const chargedCluster = incoming >= 0.035 || currentPhase >= 0.24;
        if (!clustered || chargedCluster) {
          const grown = bestDotGrowth(grid, x, y, random, width, height, rule, composition);
          if (
            grown !== TileKind.Dot &&
            random() < morphChance * (clustered ? 1.25 : 1.55) + incoming * 0.32
          ) {
            nextKind = grown;
          }
        }
      } else if (kind === TileKind.Hologram) {
        const charcoalCluster = counts[TileKind.Hologram] >= 2;
        const erosionWave = incoming >= Math.max(0.16, ecology.transmission * 0.52) &&
          families.familyCount >= 2;
        if (
          (intenseCollision || erosionWave) &&
          random() < ecology.transformChance * (charcoalCluster ? 0.9 : 1.45)
        ) {
          nextKind = families.diagonalCount > families.orthogonalCount
            ? TileKind.X
            : families.orthogonalCount > families.diagonalCount
              ? TileKind.Cross
              : TileKind.Hermaphrodite;
        } else if (
          !charcoalCluster &&
          starving &&
          random() < 0.45 * (1 - ecology.hologramStability * 0.82)
        ) {
          nextKind = familyBalance >= 0.55 ? TileKind.Hermaphrodite
            : diagonalSupport > orthogonalSupport ? TileKind.X : TileKind.Cross;
        }
      } else if (
        counts[TileKind.Hologram] >= 1 &&
        (incoming + currentPhase) >= ecology.collisionThreshold *
          (counts[TileKind.Hologram] >= 2 ? 1 : 0.58) &&
        random() < (
          counts[TileKind.Hologram] >= 2
            ? ecology.hologramSpread
            : ecology.hologramRecruitment
        ) * (0.68 + ecology.clusterCohesion * 0.52) *
          (1 + regionalPressure * ecology.macroInfluence * 0.5)
      ) {
        nextKind = TileKind.Hologram;
      } else if (
        counts[TileKind.Dot] >= 3 &&
        currentPhase < 0.3 &&
        random() < ecology.dotSpread * (1 + regionalPressure * ecology.macroInfluence * 0.35)
      ) {
        nextKind = TileKind.Dot;
      } else if (kind === TileKind.Hermaphrodite) {
        const balancedSupport = diagonalSupport >= 2 &&
          orthogonalSupport >= 2 &&
          familyBalance >= 0.52;
        if (
          (!balancedSupport || starving || collision) &&
          random() < morphChance * (collision ? 1.15 : sameSpeciesCluster ? 0.16 : 0.5)
        ) {
          nextKind = diagonalSupport > orthogonalSupport
            ? TileKind.X
            : orthogonalSupport > diagonalSupport
              ? TileKind.Cross
              : random() < 0.5 ? TileKind.X : TileKind.Cross;
        }
      } else if (intenseCollision && random() < ecology.transformChance * 0.65) {
        nextKind = TileKind.Hologram;
      } else if (collision && random() < ecology.transformChance) {
        nextKind = chooseProfiledActivityGrowth(incomingMask, composition, random);
      } else if (kind === TileKind.Cross && shedStructure) {
        nextKind = random() < 0.5 ? TileKind.Horizontal : TileKind.Vertical;
      } else if (kind === TileKind.X && shedStructure) {
        nextKind = random() < 0.5 ? TileKind.LeftDiagonal : TileKind.RightDiagonal;
      } else if (
        (kind === TileKind.LeftDiagonal || kind === TileKind.RightDiagonal) &&
        shedStructure
      ) {
        nextKind = TileKind.Dot;
      } else if (
        (kind === TileKind.Horizontal || kind === TileKind.Vertical) &&
        shedStructure
      ) {
        nextKind = TileKind.Dot;
      } else if (
        (kind === TileKind.Horizontal || kind === TileKind.Vertical) &&
        orthogonalSupport >= rule.growth &&
        random() < ecology.transformChance * 0.7
      ) {
        nextKind = TileKind.Cross;
      } else if (
        (kind === TileKind.LeftDiagonal || kind === TileKind.RightDiagonal) &&
        diagonalSupport >= rule.growth &&
        random() < ecology.transformChance * 0.7
      ) {
        nextKind = TileKind.X;
      } else if (
        (kind === TileKind.X || kind === TileKind.Cross) &&
        diagonalSupport >= 2.5 &&
        orthogonalSupport >= 2.5 &&
        familyBalance >= 0.58 &&
        random() < ecology.transformChance * 0.3
      ) {
        nextKind = TileKind.Hermaphrodite;
      }

      next[index] = nextKind;

      const sourceChance = clamp(rule.activity / 100, 0, 0.2) + ecology.wakeChance;
      const refractoryDrain = activity[index] >= ACTIVITY_COOLING ? ecology.decay * 1.8 : ecology.decay;
      const sourceCharge = activity[index] < ACTIVITY_COOLING && random() < sourceChance
        ? ecology.wakeCharge
        : 0;
      const trailDeposit = activity[index] === ACTIVITY_ACTIVE
        ? Math.min(0.22, currentPhase * ecology.trailReinforcement * 0.24)
        : 0;
      let nextPhase = clamp(
        (currentPhase - outgoingEnergy[index]) * (1 - ecology.decay) -
          refractoryDrain +
          incoming * 0.92 +
          leniaSupport * 0.16 +
          sourceCharge +
          trailDeposit,
        0,
        1,
      );

      if (activity[index] === ACTIVITY_ACTIVE) {
        const cooldown = clamp(Math.max(Math.round(rule.cooldown), ecology.refractory), 0, 8);
        nextActivity[index] = cooldown > 0 ? Math.min(255, ACTIVITY_COOLING - 1 + cooldown) : ACTIVITY_READY;
      } else if (activity[index] >= ACTIVITY_COOLING) {
        nextActivity[index] = activity[index] > ACTIVITY_COOLING ? activity[index] - 1 : ACTIVITY_READY;
      } else {
        if (incoming > 0 || nextPhase >= 0.52) {
          nextActivity[index] = ACTIVITY_ACTIVE;
        }
      }
      if (nextActivity[index] === ACTIVITY_READY && nextPhase < 0.52) {
        nextPhase = Math.min(nextPhase, 0.48);
      }
      const incomingFlowMask = rotateDirectionMask(incomingMask, 4);
      const retainedFlowMask = currentFlowMask[index] || flowMaskForKind(kind);
      nextFlowMask[index] = incomingFlowMask ||
        (nextPhase >= 0.2 ? retainedFlowMask : flowMaskForKind(nextKind));
      if (nextActivity[index] === ACTIVITY_ACTIVE) activeCount += 1;
      nextPhaseRef[index] = nextPhase;
    }
  }
  return {
    grid: next,
    activity: nextActivity,
    phase: nextPhaseRef,
    flowMask: nextFlowMask,
    macroField: nextMacroField,
    leniaField: nextLeniaField,
    activeCount,
  };
}

export function distributeSeed(distribution: number[], seed: number, width: number, height: number) {
  const grid = new Uint8Array(width * height);
  const random = makePrng(seed);
  const cumulative: number[] = [];
  let total = 0;
  for (const value of distribution) {
    total += value;
    cumulative.push(total);
  }
  for (let i = 0; i < grid.length; i += 1) {
    const pick = random() * 100;
    let kind = 0;
    while (kind < cumulative.length - 1 && pick >= cumulative[kind]) kind += 1;
    grid[i] = kind;
  }
  return grid;
}

export function seedTileActivity(grid: Uint8Array, seed: number, rules: TileRule[]) {
  const activity = new Uint8Array(grid.length);
  const random = makePrng(seed ^ 0x9e3779b9);
  for (let index = 0; index < grid.length; index += 1) {
    const kind = grid[index];
    const chance = clamp((rules[kind]?.activity ?? 0) / 100 * 8, 0, 0.2);
    if (random() < chance) activity[index] = ACTIVITY_ACTIVE;
  }
  return activity;
}

export function seedTilePhase(grid: Uint8Array, seed: number, rules: TileRule[]) {
  const phase = new Float32Array(grid.length);
  const random = makePrng(seed ^ 0x9e3779b9);
  for (let index = 0; index < grid.length; index += 1) {
    const kind = grid[index];
    const chance = clamp((rules[kind]?.activity ?? 0) / 100 * 8, 0, 0.2);
    if (random() < chance) {
      phase[index] = 0.8;
    }
  }
  return phase;
}

function seedFlowMask(grid: Uint8Array) {
  const flowMask = new Uint8Array(grid.length);
  for (let index = 0; index < grid.length; index += 1) {
    flowMask[index] = flowMaskForKind(grid[index]);
  }
  return flowMask;
}

export function seedLeniaishField(
  activity: Uint8Array,
  phase: Float32Array,
  macroField: Float32Array,
) {
  const field = new Float32Array(activity.length);
  for (let index = 0; index < field.length; index += 1) {
    field[index] = clamp(
      (phase[index] ?? 0) * 0.72 +
        (activity[index] === ACTIVITY_ACTIVE ? 0.24 : 0) +
        (macroField[index] ?? 0) * 0.04,
      0,
      1,
    );
  }
  return field;
}

function countActiveTiles(activity: Uint8Array) {
  let count = 0;
  for (let index = 0; index < activity.length; index += 1) {
    if (activity[index] === ACTIVITY_ACTIVE) count += 1;
  }
  return count;
}

function countCriticalTiles(phase: Float32Array) {
  let count = 0;
  for (let index = 0; index < phase.length; index += 1) {
    if (phase[index] >= 0.52) count += 1;
  }
  return count;
}
function portPoint(
  centerX: number,
  centerY: number,
  port: Port,
  cellWidth: number,
  cellHeight: number,
  reach = 0.34,
) {
  const hx = cellWidth * reach;
  const hy = cellHeight * reach;
  const points: Record<Port, [number, number]> = {
    N: [centerX, centerY - hy],
    E: [centerX + hx, centerY],
    S: [centerX, centerY + hy],
    W: [centerX - hx, centerY],
    NW: [centerX - hx, centerY - hy],
    NE: [centerX + hx, centerY - hy],
    SE: [centerX + hx, centerY + hy],
    SW: [centerX - hx, centerY + hy],
  };
  return points[port];
}

function drawGlyph(
  ctx: CanvasRenderingContext2D,
  kind: number,
  centerX: number,
  centerY: number,
  cellWidth: number,
  cellHeight: number,
  settings: RenderSettings,
  alpha: number,
  closeTileGaps = false,
  palette = deriveTilePalette(DEFAULT_TILE_PALETTE),
  colorEnabled = false,
  phaseLevel = 0,
  lineScale = 1,
) {
  const cx = centerX;
  const cy = centerY;
  const glyphReach = closeTileGaps ? 0.5 : 0.34;
  const hx = cellWidth * glyphReach;
  const hy = cellHeight * glyphReach;
  const lineColor = kind === TileKind.Hologram
    ? (colorEnabled ? palette.hologram : "#151815")
    : settings.lineColor;
  const vertexColor = kind === TileKind.Hologram
    ? (colorEnabled ? palette.hologram : "#151815")
    : kind === TileKind.Dot
      ? palette.dot
    : settings.vertexColor;
  const radius = Math.max(0.1, settings.vertexSize * lineScale);

  ctx.save();
  ctx.globalAlpha = alpha;
  ctx.fillStyle = lineColor;
  ctx.lineWidth = Math.max(0.1, settings.lineWidth * lineScale);
  ctx.lineCap = "round";
  ctx.lineJoin = "round";

  if (kind === TileKind.Hologram) {
    const outerWidth = cellWidth * (closeTileGaps ? 0.98 : 0.8);
    const outerHeight = cellHeight * (closeTileGaps ? 0.98 : 0.8);
    const innerWidth = cellWidth * 0.34;
    const innerHeight = cellHeight * 0.34;
    ctx.strokeRect(cx - outerWidth / 2, cy - outerHeight / 2, outerWidth, outerHeight);
    ctx.strokeRect(cx - innerWidth / 2, cy - innerHeight / 2, innerWidth, innerHeight);
    ctx.beginPath();
    ctx.moveTo(cx - innerWidth / 2, cy - innerHeight / 2);
    ctx.lineTo(cx + innerWidth / 2, cy + innerHeight / 2);
    ctx.moveTo(cx + innerWidth / 2, cy - innerHeight / 2);
    ctx.lineTo(cx - innerWidth / 2, cy + innerHeight / 2);
    ctx.stroke();
  } else {
    const drawSegment = (color: string, x1: number, y1: number, x2: number, y2: number) => {
      ctx.strokeStyle = color;
      ctx.beginPath();
      ctx.moveTo(x1, y1);
      ctx.lineTo(x2, y2);
      ctx.stroke();
    };
    if (kind === TileKind.Hermaphrodite || kind === TileKind.X || kind === TileKind.LeftDiagonal || kind === TileKind.RightDiagonal) {
      if (kind === TileKind.Hermaphrodite || kind === TileKind.X || kind === TileKind.LeftDiagonal) {
        drawSegment(
          colorEnabled ? palette.diagonalA : settings.lineColor,
          cx - hx,
          cy - hy,
          cx + hx,
          cy + hy,
        );
      }
      if (kind === TileKind.Hermaphrodite || kind === TileKind.X || kind === TileKind.RightDiagonal) {
        drawSegment(
          colorEnabled ? palette.diagonalB : settings.lineColor,
          cx + hx,
          cy - hy,
          cx - hx,
          cy + hy,
        );
      }
    }
    if (kind === TileKind.Hermaphrodite || kind === TileKind.Cross) {
      drawSegment(
        colorEnabled ? palette.vertical : settings.lineColor,
        cx,
        cy - hy,
        cx,
        cy + hy,
      );
      drawSegment(
        colorEnabled ? palette.horizontal : settings.lineColor,
        cx - hx,
        cy,
        cx + hx,
        cy,
      );
    } else if (kind === TileKind.Horizontal) {
      drawSegment(
        colorEnabled ? palette.horizontal : settings.lineColor,
        cx - hx,
        cy,
        cx + hx,
        cy,
      );
    } else if (kind === TileKind.Vertical) {
      drawSegment(
        colorEnabled ? palette.vertical : settings.lineColor,
        cx,
        cy - hy,
        cx,
        cy + hy,
      );
    }
  }

  ctx.fillStyle = vertexColor;
  const ports = TILE_PORTS[kind] ?? new Set<Port>();
  ports.forEach(port => {
    const [px, py] = portPoint(cx, cy, port, cellWidth, cellHeight, glyphReach);
    ctx.beginPath();
    ctx.arc(px, py, radius, 0, Math.PI * 2);
    ctx.fill();
  });
  ctx.fillStyle = colorEnabled
    ? kind === TileKind.Hermaphrodite
      ? palette.hermaphrodite
      : kind === TileKind.X
        ? palette.x
        : kind === TileKind.Cross
          ? palette.cross
          : kind === TileKind.Hologram
            ? palette.hologram
            : kind === TileKind.Dot
              ? palette.dot
            : vertexColor
    : vertexColor;
  ctx.beginPath();
  const phasePulse = 1 + clamp(phaseLevel, 0, 1) * 1.1;
  ctx.arc(cx, cy, (kind === TileKind.Dot ? radius * 1.35 : radius * 0.72) * phasePulse, 0, Math.PI * 2);
  ctx.fill();
  ctx.restore();
}

function particleColor(kind: number, palette: DerivedTilePalette, vertexColor: string) {
  switch (kind) {
    case TileKind.Hermaphrodite:
      return palette.hermaphrodite;
    case TileKind.X:
      return palette.x;
    case TileKind.Cross:
      return palette.cross;
    case TileKind.Horizontal:
      return palette.horizontal;
    case TileKind.Vertical:
      return palette.vertical;
    case TileKind.LeftDiagonal:
      return palette.diagonalA;
    case TileKind.RightDiagonal:
      return palette.diagonalB;
    case TileKind.Dot:
      return palette.dot;
    case TileKind.Hologram:
      return palette.hologram;
    default:
      return vertexColor;
  }
}

type RasterFieldBuffer = {
  canvas: HTMLCanvasElement;
  context: CanvasRenderingContext2D;
  imageData: ImageData;
  width: number;
  height: number;
};

const RGB_CACHE = new Map<string, readonly [number, number, number]>();

function colorToRgb(color: string): readonly [number, number, number] {
  const cached = RGB_CACHE.get(color);
  if (cached) return cached;
  const normalized = color.replace("#", "");
  const value = normalized.length === 3
    ? normalized.split("").map(component => component + component).join("")
    : normalized.padEnd(6, "0").slice(0, 6);
  const rgb: readonly [number, number, number] = [
    Number.parseInt(value.slice(0, 2), 16) || 0,
    Number.parseInt(value.slice(2, 4), 16) || 0,
    Number.parseInt(value.slice(4, 6), 16) || 0,
  ];
  RGB_CACHE.set(color, rgb);
  return rgb;
}

function createRasterFieldBuffer(width: number, height: number): RasterFieldBuffer {
  const canvas = document.createElement("canvas");
  canvas.width = width;
  canvas.height = height;
  const context = canvas.getContext("2d");
  if (!context) throw new Error("Unable to create the raster color field context.");
  return {
    canvas,
    context,
    imageData: context.createImageData(width, height),
    width,
    height,
  };
}

function drawRasterColorField(
  ctx: CanvasRenderingContext2D,
  buffer: RasterFieldBuffer,
  grid: Uint8Array,
  macroField: Float32Array,
  leniaField: Float32Array,
  collatzField: Float32Array,
  width: number,
  height: number,
  cssWidth: number,
  cssHeight: number,
  camera: CameraState,
  palette: DerivedTilePalette,
  vertexColor: string,
  showMacroField: boolean,
  showLeniaField: boolean,
  showCollatzField: boolean,
) {
  const colors = [
    colorToRgb(palette.hermaphrodite),
    colorToRgb(palette.x),
    colorToRgb(palette.cross),
    colorToRgb(palette.horizontal),
    colorToRgb(palette.vertical),
    colorToRgb(palette.diagonalA),
    colorToRgb(palette.diagonalB),
    colorToRgb(palette.dot),
    colorToRgb(palette.hologram),
  ];
  const macroColor = [74, 96, 78] as const;
  const leniaColor = [143, 108, 255] as const;
  const collatzColor = [255, 132, 62] as const;
  const pixels = buffer.imageData.data;

  for (let index = 0; index < grid.length; index += 1) {
    const base = colors[grid[index]] ?? colorToRgb(vertexColor);
    let red = base[0];
    let green = base[1];
    let blue = base[2];

    if (showMacroField) {
      const level = clamp(macroField[index] ?? 0, 0, 1);
      const alpha = Math.min(0.2, level * 0.24);
      red *= (1 - alpha) + alpha * macroColor[0] / 255;
      green *= (1 - alpha) + alpha * macroColor[1] / 255;
      blue *= (1 - alpha) + alpha * macroColor[2] / 255;
    }

    if (showLeniaField) {
      const level = clamp(leniaField[index] ?? 0, 0, 1);
      const alpha = Math.min(0.22, 0.018 + level * 0.24);
      red = red * (1 - alpha) + (255 - (255 - red) * (1 - leniaColor[0] / 255)) * alpha;
      green = green * (1 - alpha) + (255 - (255 - green) * (1 - leniaColor[1] / 255)) * alpha;
      blue = blue * (1 - alpha) + (255 - (255 - blue) * (1 - leniaColor[2] / 255)) * alpha;
    }

    if (showCollatzField) {
      const level = clamp(collatzField[index] ?? 0, 0, 1);
      const alpha = Math.min(0.28, level * 0.32);
      red = red * (1 - alpha) + collatzColor[0] * alpha;
      green = green * (1 - alpha) + collatzColor[1] * alpha;
      blue = blue * (1 - alpha) + collatzColor[2] * alpha;
    }

    const pixelIndex = index * 4;
    pixels[pixelIndex] = Math.round(red);
    pixels[pixelIndex + 1] = Math.round(green);
    pixels[pixelIndex + 2] = Math.round(blue);
    pixels[pixelIndex + 3] = 255;
  }
  buffer.context.putImageData(buffer.imageData, 0, 0);

  const viewCellWidth = cssWidth / width * camera.zoom;
  const viewCellHeight = cssHeight / height * camera.zoom;
  const tileWidth = width * viewCellWidth;
  const tileHeight = height * viewCellHeight;
  const originX = cssWidth / 2 - camera.centerX * viewCellWidth;
  const originY = cssHeight / 2 - camera.centerY * viewCellHeight;
  const firstTileX = Math.floor(-originX / tileWidth) - 1;
  const lastTileX = Math.ceil((cssWidth - originX) / tileWidth) + 1;
  const firstTileY = Math.floor(-originY / tileHeight) - 1;
  const lastTileY = Math.ceil((cssHeight - originY) / tileHeight) + 1;

  ctx.save();
  ctx.imageSmoothingEnabled = false;
  for (let tileY = firstTileY; tileY <= lastTileY; tileY += 1) {
    for (let tileX = firstTileX; tileX <= lastTileX; tileX += 1) {
      ctx.drawImage(
        buffer.canvas,
        originX + tileX * tileWidth,
        originY + tileY * tileHeight,
        tileWidth,
        tileHeight,
      );
    }
  }
  ctx.restore();
}

function drawPureLeniaField(
  ctx: CanvasRenderingContext2D,
  field: Float32Array,
  growthField: Float32Array,
  width: number,
  height: number,
  cssWidth: number,
  cssHeight: number,
  camera: CameraState,
  colorMode: PureLeniaColorMode,
  paletteSize: number,
  palette: readonly string[],
  photoColors?: Uint8Array | null,
) {
  const viewCellWidth = cssWidth / width * camera.zoom;
  const viewCellHeight = cssHeight / height * camera.zoom;
  const minX = Math.floor(camera.centerX - width / (2 * camera.zoom)) - 1;
  const maxX = Math.ceil(camera.centerX + width / (2 * camera.zoom)) + 1;
  const minY = Math.floor(camera.centerY - height / (2 * camera.zoom)) - 1;
  const maxY = Math.ceil(camera.centerY + height / (2 * camera.zoom)) + 1;

  ctx.save();
  ctx.imageSmoothingEnabled = false;
  for (let y = minY; y <= maxY; y += 1) {
    for (let x = minX; x <= maxX; x += 1) {
      const wrappedX = wrap(x, width);
      const wrappedY = wrap(y, height);
      const index = wrappedY * width + wrappedX;
      const value = clamp(field[index] ?? 0, 0, 1);
      let colorValue = value;

      if (colorMode === "slope") {
        const left = field[wrappedY * width + wrap(wrappedX - 1, width)] ?? value;
        const right = field[wrappedY * width + wrap(wrappedX + 1, width)] ?? value;
        const above = field[wrap(wrappedY - 1, height) * width + wrappedX] ?? value;
        const below = field[wrap(wrappedY + 1, height) * width + wrappedX] ?? value;
        const slope = Math.hypot((right - left) * 0.5, (below - above) * 0.5);
        colorValue = clamp(value * 0.42 + Math.min(1, slope * 2.8) * 0.92, 0, 1);
      } else if (colorMode === "rule") {
        colorValue = clamp((growthField[index] ?? 0) * 0.5 + 0.5, 0, 1);
      }

      const left = cssWidth / 2 + (x - camera.centerX) * viewCellWidth;
      const top = cssHeight / 2 + (y - camera.centerY) * viewCellHeight;
      const photoColorIndex = index * 3;
      if (colorMode === "photo" && photoColors && photoColorIndex + 2 < photoColors.length) {
        const brightness = 0.3 + value * 0.7;
        const red = Math.round((photoColors[photoColorIndex] ?? 0) * brightness);
        const green = Math.round((photoColors[photoColorIndex + 1] ?? 0) * brightness);
        const blue = Math.round((photoColors[photoColorIndex + 2] ?? 0) * brightness);
        ctx.fillStyle = `rgb(${red} ${green} ${blue})`;
      } else {
        const bandIndex = Math.round(colorValue * (paletteSize - 1));
        const paletteIndex = Math.round(
          bandIndex * (palette.length - 1) / Math.max(1, paletteSize - 1),
        );
        ctx.fillStyle = palette[paletteIndex] ?? palette[0] ?? "#000000";
      }
      ctx.fillRect(left, top, viewCellWidth + 0.5, viewCellHeight + 0.5);
    }
  }
  ctx.restore();
}

function TileGlyph({
  kind,
  className = "",
  light = false,
  palette = deriveTilePalette(DEFAULT_TILE_PALETTE),
  colorEnabled = false,
}: {
  kind: number;
  className?: string;
  light?: boolean;
  palette?: DerivedTilePalette;
  colorEnabled?: boolean;
}) {
  const previewRef = useRef<HTMLCanvasElement>(null);

  useEffect(() => {
    const canvas = previewRef.current;
    if (!canvas) return;
    const size = 72;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    canvas.width = size * dpr;
    canvas.height = size * dpr;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, size, size);
    drawGlyph(
      ctx,
      kind,
      size / 2,
      size / 2,
      size,
      size,
      {
        ...DEFAULT_RENDER_SETTINGS,
        lineWidth: 1.4,
        vertexSize: 3.2,
        lineColor: light ? "#111111" : "#d7d2c3",
        vertexColor: light ? "#111111" : "#d7d2c3",
      },
      1,
      false,
      palette,
      colorEnabled,
    );
  }, [kind, light, palette, colorEnabled]);

  return <canvas ref={previewRef} className={`block h-[72px] w-[72px] ${className}`} aria-hidden="true" />;
}

function drawMacroField(
  ctx: CanvasRenderingContext2D,
  field: Float32Array,
  width: number,
  height: number,
  cellWidth: number,
  cellHeight: number,
  minX: number,
  maxX: number,
  minY: number,
  maxY: number,
  project: (x: number, y: number) => readonly [number, number],
) {
  ctx.save();
  ctx.globalCompositeOperation = "multiply";
  for (let y = minY; y <= maxY; y += 1) {
    for (let x = minX; x <= maxX; x += 1) {
      const index = wrap(y, height) * width + wrap(x, width);
      const level = clamp(field[index] ?? 0, 0, 1);
      if (level < 0.025) continue;
      const [centerX, centerY] = project(x + 0.5, y + 0.5);
      ctx.fillStyle = `rgba(74, 96, 78, ${Math.min(0.2, level * 0.24)})`;
      ctx.fillRect(centerX - cellWidth / 2, centerY - cellHeight / 2, cellWidth, cellHeight);
    }
  }
  ctx.restore();
}

function drawLeniaishField(
  ctx: CanvasRenderingContext2D,
  field: Float32Array,
  width: number,
  height: number,
  cellWidth: number,
  cellHeight: number,
  minX: number,
  maxX: number,
  minY: number,
  maxY: number,
  project: (x: number, y: number) => readonly [number, number],
) {
  ctx.save();
  ctx.globalCompositeOperation = "screen";
  for (let y = minY; y <= maxY; y += 1) {
    for (let x = minX; x <= maxX; x += 1) {
      const index = wrap(y, height) * width + wrap(x, width);
      const level = clamp(field[index] ?? 0, 0, 1);
      if (level < 0.025) continue;
      const [centerX, centerY] = project(x + 0.5, y + 0.5);
      const alpha = Math.min(0.22, 0.018 + level * 0.24);
      ctx.fillStyle = `rgba(143, 108, 255, ${alpha})`;
      ctx.fillRect(centerX - cellWidth / 2, centerY - cellHeight / 2, cellWidth, cellHeight);
    }
  }
  ctx.restore();
}

function drawCollatzField(
  ctx: CanvasRenderingContext2D,
  field: Float32Array,
  width: number,
  height: number,
  cellWidth: number,
  cellHeight: number,
  minX: number,
  maxX: number,
  minY: number,
  maxY: number,
  project: (x: number, y: number) => readonly [number, number],
) {
  ctx.save();
  ctx.globalCompositeOperation = "screen";
  for (let y = minY; y <= maxY; y += 1) {
    for (let x = minX; x <= maxX; x += 1) {
      const index = wrap(y, height) * width + wrap(x, width);
      const level = clamp(field[index] ?? 0, 0, 1);
      if (level < 0.025) continue;
      const [centerX, centerY] = project(x + 0.5, y + 0.5);
      const alpha = Math.min(0.28, level * 0.32);
      ctx.fillStyle = `rgba(255, 132, 62, ${alpha})`;
      ctx.fillRect(centerX - cellWidth / 2, centerY - cellHeight / 2, cellWidth, cellHeight);
    }
  }
  ctx.restore();
}

function drawBonds(
  ctx: CanvasRenderingContext2D,
  grid: Uint8Array,
  width: number,
  height: number,
  cellWidth: number,
  cellHeight: number,
  settings: RenderSettings,
  minX: number,
  maxX: number,
  minY: number,
  maxY: number,
  project: (x: number, y: number) => readonly [number, number],
  closeTileGaps: boolean,
  lineScale: number,
) {
  ctx.save();
  ctx.strokeStyle = settings.vertexColor;
  ctx.globalAlpha = 0.28;
  ctx.lineWidth = Math.max(0.1, settings.lineWidth * 0.7 * lineScale);
  const uniqueDirections = DIRECTIONS.filter(direction =>
    direction.dx > 0 || (direction.dx === 0 && direction.dy > 0),
  );
  for (let y = minY; y <= maxY; y += 1) {
    for (let x = minX; x <= maxX; x += 1) {
      const baseX = wrap(x, width);
      const baseY = wrap(y, height);
      const a = grid[baseY * width + baseX];
      for (const direction of uniqueDirections) {
        const nx = x + direction.dx;
        const ny = y + direction.dy;
        const b = grid[wrap(ny, height) * width + wrap(nx, width)];
        if (bondScore(a, b, direction) <= 0) continue;
        const [cx1, cy1] = project(x + 0.5, y + 0.5);
        const [cx2, cy2] = project(nx + 0.5, ny + 0.5);
        const reach = closeTileGaps ? 0.5 : 0.34;
        const [x1, y1] = portPoint(cx1, cy1, direction.port, cellWidth, cellHeight, reach);
        const [x2, y2] = portPoint(cx2, cy2, direction.opposite, cellWidth, cellHeight, reach);
        ctx.beginPath();
        ctx.moveTo(x1, y1);
        ctx.lineTo(x2, y2);
        ctx.stroke();
      }
    }
  }
  ctx.restore();
}

function rebalanceDistribution(values: number[], index: number, value: number) {
  const target = clamp(Math.round(value), 0, 100);
  const next = [...values];
  next[index] = target;
  const otherIndices = values.map((_, i) => i).filter(i => i !== index);
  const available = otherIndices.reduce((sum, i) => sum + values[i], 0);
  const remaining = 100 - target;
  if (available === 0) {
    const each = Math.floor(remaining / otherIndices.length);
    otherIndices.forEach(i => { next[i] = each; });
    next[otherIndices[0]] += remaining - each * otherIndices.length;
    return next;
  }
  let assigned = 0;
  otherIndices.forEach((otherIndex, position) => {
    if (position === otherIndices.length - 1) {
      next[otherIndex] = Math.max(0, remaining - assigned);
      return;
    }
    const scaled = Math.round(values[otherIndex] / available * remaining);
    next[otherIndex] = scaled;
    assigned += scaled;
  });
  return next;
}

function transferWorkerBuffers(buffers: HolographicWorkerBuffers): Transferable[] {
  return Object.values(buffers).map(buffer => buffer.buffer);
}

export default function HolographicAutomata() {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const pureLeniaPhotoInputRef = useRef<HTMLInputElement>(null);
  const backBufferRef = useRef<HTMLCanvasElement | null>(null);
  const rasterFieldRef = useRef<RasterFieldBuffer | null>(null);
  const simulationSizeRef = useRef<SimulationSize>(DEFAULT_SIMULATION_SIZE);
  const gridRef = useRef<Uint8Array>(
    distributeSeed(DEFAULT_DISTRIBUTION, 41, DEFAULT_SIMULATION_SIZE.width, DEFAULT_SIMULATION_SIZE.height),
  );
  const activityRef = useRef<Uint8Array>(seedTileActivity(gridRef.current, 41, DEFAULT_TILE_RULES));
  const phaseRef = useRef<Float32Array>(seedTilePhase(gridRef.current, 41, DEFAULT_TILE_RULES));
  const flowMaskRef = useRef<Uint8Array>(seedFlowMask(gridRef.current));
  const macroFieldRef = useRef<Float32Array>(new Float32Array(gridRef.current.length));
  const leniaFieldRef = useRef<Float32Array>(
    seedLeniaishField(activityRef.current, phaseRef.current, new Float32Array(gridRef.current.length)),
  );
  const workerRef = useRef<Worker | null>(null);
  const pureLeniaWorkerRef = useRef<Worker | null>(null);
  const pureLeniaFieldRef = useRef<Float32Array>(
    seedPureLeniaField(DEFAULT_SIMULATION_SIZE.width, DEFAULT_SIMULATION_SIZE.height, 41, "random"),
  );
  const pureLeniaGrowthRef = useRef<Float32Array>(
    new Float32Array(DEFAULT_SIMULATION_SIZE.width * DEFAULT_SIMULATION_SIZE.height),
  );
  const pureLeniaPotentialRef = useRef<Float32Array>(
    new Float32Array(DEFAULT_SIMULATION_SIZE.width * DEFAULT_SIMULATION_SIZE.height),
  );
  const pureLeniaPhotoImageRef = useRef<HTMLImageElement | null>(null);
  const pureLeniaPhotoSampleRef = useRef<PureLeniaPhotoSample | null>(null);
  const pureLeniaPhotoColorsRef = useRef<Uint8Array | null>(null);
  const photoSeedActiveRef = useRef(false);
  const photoObjectUrlRef = useRef<string | null>(null);
  const photoImportTokenRef = useRef(0);
  const photoDetailBoostRef = useRef(0.45);
  const photoDetailResetTimerRef = useRef<number | null>(null);
  const seedRef = useRef(41);
  const frameRef = useRef<number | null>(null);
  const renderDirtyRef = useRef(true);
  const cameraRef = useRef<CameraState>({
    zoom: MIN_VIEW_ZOOM,
    centerX: DEFAULT_SIMULATION_SIZE.width / 2,
    centerY: DEFAULT_SIMULATION_SIZE.height / 2,
  });
  const pointersRef = useRef(new Map<number, { x: number; y: number }>());
  const gestureRef = useRef<{
    type: "pan" | "pinch";
    startPoint?: { x: number; y: number };
    startCamera: CameraState;
    startDistance?: number;
    startMidpoint?: { x: number; y: number };
    anchorWorld?: { x: number; y: number };
  } | null>(null);
  const [distribution, setDistribution] = useState(DEFAULT_DISTRIBUTION);
  const [balancedDistributionEnabled, setBalancedDistributionEnabled] = useState(false);
  const [simulationSize, setSimulationSize] = useState(DEFAULT_SIMULATION_SIZE);
  const [simulationMode, setSimulationMode] = useState<SimulationMode>("ecology");
  const [seed, setSeed] = useState("41");
  const [generation, setGeneration] = useState(0);
  const [pureLeniaMean, setPureLeniaMean] = useState(0);
  const [pureLeniaPeak, setPureLeniaPeak] = useState(0);
  const [pureLeniaColorMode, setPureLeniaColorMode] = useState<PureLeniaColorMode>("rule");
  const [pureLeniaPhotoName, setPureLeniaPhotoName] = useState("");
  const [pureLeniaPhotoStatus, setPureLeniaPhotoStatus] = useState<string | null>(null);
  const [photoSeedActive, setPhotoSeedActive] = useState(false);
  const [photoDetailBoost, setPhotoDetailBoost] = useState(45);
  const [pureLeniaPaletteSize, setPureLeniaPaletteSize] = useState(9);
  const [pureLeniaPaletteName, setPureLeniaPaletteName] = useState<PureLeniaPaletteName>("natural");
  const activePureLeniaPalette = PURE_LENIA_PALETTES.find(
    palette => palette.value === pureLeniaPaletteName,
  ) ?? PURE_LENIA_PALETTES[0];
  const [pureLeniaParams, setPureLeniaParams] = useState<PureLeniaParams>({
    ...DEFAULT_PURE_LENIA_PARAMS,
  });
  const [pureLeniaPreset, setPureLeniaPreset] = useState("Balanced rings");
  const [pureLeniaSeedProfile, setPureLeniaSeedProfile] = useState<PureLeniaSeedProfile>("random");
  const [playing, setPlaying] = useState(true);
  const [speed, setSpeed] = useState(1);
  const [showBonds, setShowBonds] = useState(true);
  const [tileActivityEnabled, setTileActivityEnabled] = useState(true);
  const [showMacroField, setShowMacroField] = useState(true);
  const [activeTileCount, setActiveTileCount] = useState(() => countActiveTiles(activityRef.current));
  const [criticalTileCount, setCriticalTileCount] = useState(() => countCriticalTiles(phaseRef.current));
  const [exportBusy, setExportBusy] = useState(false);
  const [exportStatus, setExportStatus] = useState<string | null>(null);
  const [renderSettings, setRenderSettings] = useState<RenderSettings>(DEFAULT_RENDER_SETTINGS);
  const [tilePalette, setTilePalette] = useState<TilePalette>(DEFAULT_TILE_PALETTE);
  const [tileColorsEnabled, setTileColorsEnabled] = useState(false);
  const [displayMode, setDisplayMode] = useState<DisplayMode>("color");
  const [closeTileGaps, setCloseTileGaps] = useState(true);
  const [lineScaling, setLineScaling] = useState(false);
  const [viewZoom, setViewZoom] = useState(MIN_VIEW_ZOOM);
  const [tileRules, setTileRules] = useState<TileRule[]>(() => cloneTileRules(DEFAULT_TILE_RULES));
  const [selectedTile, setSelectedTile] = useState(TileKind.Hermaphrodite);
  const [ecologyPreset, setEcologyPreset] = useState(DEFAULT_ECOLOGY_PRESET.name);
  const [ecologyParams, setEcologyParams] = useState<EcologyParams>({ ...DEFAULT_ECOLOGY_PRESET.params });
  const [leniaishOpen, setLeniaishOpen] = useState(false);
  const [leniaishEnabled, setLeniaishEnabled] = useState(true);
  const [showLeniaField, setShowLeniaField] = useState(true);
  const [collatzOpen, setCollatzOpen] = useState(false);
  const [collatzEnabled, setCollatzEnabled] = useState(false);
  const [showCollatzField, setShowCollatzField] = useState(true);
  const [collatzParams, setCollatzParams] = useState<CollatzFieldParams>({
    ...DEFAULT_COLLATZ_FIELD_PARAMS,
  });
  const collatzField = useMemo(
    () => buildCollatzField(simulationSize.width, simulationSize.height, collatzParams),
    [collatzParams, simulationSize],
  );

  useEffect(() => () => {
    photoImportTokenRef.current += 1;
    if (photoObjectUrlRef.current) URL.revokeObjectURL(photoObjectUrlRef.current);
    if (photoDetailResetTimerRef.current !== null) {
      window.clearTimeout(photoDetailResetTimerRef.current);
    }
  }, []);
  const [leniaishPreset, setLeniaishPreset] = useState("Balanced rings");
  const [leniaishParams, setLeniaishParams] = useState<LeniaishParams>({ ...DEFAULT_LENIAISH_PARAMS });
  const [boundaryMutationEnabled, setBoundaryMutationEnabled] = useState(true);
  const [sealedAnomalyEnabled, setSealedAnomalyEnabled] = useState(true);
  const [globalTakeoverEnabled, setGlobalTakeoverEnabled] = useState(true);

  const buildWorkerConfig = useCallback((
    nextSize = simulationSizeRef.current,
    nextDistribution = balancedDistributionEnabled ? BALANCED_DISTRIBUTION : distribution,
  ): HolographicWorkerConfig => ({
    width: nextSize.width,
    height: nextSize.height,
    tileRules: tileRules.map(rule => ({ ...rule })),
    ecologyParams: { ...ecologyParams },
    distribution: [...nextDistribution],
    boundaryMutationEnabled,
    sealedAnomalyEnabled,
    globalTakeoverEnabled,
    tileActivityEnabled,
    leniaishEnabled,
    leniaishParams: { ...leniaishParams },
    collatzEnabled,
    collatzParams: { ...collatzParams },
  }), [
    balancedDistributionEnabled,
    boundaryMutationEnabled,
    distribution,
    ecologyParams,
    globalTakeoverEnabled,
    leniaishEnabled,
    leniaishParams,
    collatzEnabled,
    collatzParams,
    sealedAnomalyEnabled,
    tileActivityEnabled,
    tileRules,
  ]);

  const buildPureLeniaWorkerConfig = useCallback((
    nextSize = simulationSizeRef.current,
    nextParams = pureLeniaParams,
    nextSeedProfile = pureLeniaSeedProfile,
  ): PureLeniaWorkerConfig => ({
    width: nextSize.width,
    height: nextSize.height,
    params: { ...nextParams },
    seedProfile: nextSeedProfile,
  }), [pureLeniaParams, pureLeniaSeedProfile]);

  const getActivePhotoSeed = useCallback((nextSize: SimulationSize) => {
    if (!photoSeedActiveRef.current || !pureLeniaPhotoImageRef.current) return undefined;

    let sample = pureLeniaPhotoSampleRef.current;
    if (!sample || sample.width !== nextSize.width || sample.height !== nextSize.height) {
      sample = samplePureLeniaPhoto(
        pureLeniaPhotoImageRef.current,
        nextSize.width,
        nextSize.height,
      );
      pureLeniaPhotoSampleRef.current = sample;
      pureLeniaPhotoColorsRef.current = sample.colors;
      setPureLeniaPhotoStatus(
        `${pureLeniaPhotoImageRef.current.naturalWidth} × ${pureLeniaPhotoImageRef.current.naturalHeight} photo mapped to ${nextSize.width} × ${nextSize.height}.`,
      );
    }
    return createPureLeniaPhotoSeed(sample, photoDetailBoostRef.current);
  }, []);

  const resetPureLenia = useCallback((
    nextSeed: number,
    nextSize = simulationSizeRef.current,
    nextParams = pureLeniaParams,
    nextSeedProfile = pureLeniaSeedProfile,
    initialField?: Float32Array,
  ) => {
    let resolvedInitialField = initialField;
    if (!resolvedInitialField && photoSeedActiveRef.current) {
      try {
        resolvedInitialField = getActivePhotoSeed(nextSize);
      } catch (error) {
        photoSeedActiveRef.current = false;
        setPhotoSeedActive(false);
        setPureLeniaPhotoStatus(
          `Photo seed could not be resized; using ${nextSeedProfile} instead.`,
        );
      }
    }
    pureLeniaFieldRef.current = resolvedInitialField
      ? new Float32Array(resolvedInitialField)
      : seedPureLeniaField(nextSize.width, nextSize.height, nextSeed, nextSeedProfile);
    pureLeniaPotentialRef.current = new Float32Array(nextSize.width * nextSize.height);
    pureLeniaGrowthRef.current = new Float32Array(nextSize.width * nextSize.height);
    setPureLeniaMean(0);
    setPureLeniaPeak(0);
    setGeneration(0);
    renderDirtyRef.current = true;
    const workerInitialField = resolvedInitialField
      ? new Float32Array(resolvedInitialField)
      : undefined;
    pureLeniaWorkerRef.current?.postMessage({
      type: "reset",
      seed: nextSeed,
      config: buildPureLeniaWorkerConfig(nextSize, nextParams, nextSeedProfile),
      playing,
      speed,
      initialField: workerInitialField,
    }, workerInitialField ? [workerInitialField.buffer] : []);
  }, [
    buildPureLeniaWorkerConfig,
    getActivePhotoSeed,
    playing,
    pureLeniaParams,
    pureLeniaSeedProfile,
    speed,
  ]);

  const importPureLeniaPhoto = useCallback((file: File | null) => {
    if (!file) return;
    if (file.type && !file.type.startsWith("image/")) {
      setPureLeniaPhotoStatus("Choose an image file to create a LENIA seed.");
      return;
    }

    const requestToken = ++photoImportTokenRef.current;
    const objectUrl = URL.createObjectURL(file);
    const image = new Image();
    setPureLeniaPhotoStatus("Reading the photo at its original resolution…");

    image.onload = () => {
      if (requestToken !== photoImportTokenRef.current) {
        URL.revokeObjectURL(objectUrl);
        return;
      }
      try {
        const size = simulationSizeRef.current;
        const sample = samplePureLeniaPhoto(image, size.width, size.height);
        const initialField = createPureLeniaPhotoSeed(sample, photoDetailBoostRef.current);
        const previousObjectUrl = photoObjectUrlRef.current;
        photoObjectUrlRef.current = objectUrl;
        if (previousObjectUrl) URL.revokeObjectURL(previousObjectUrl);
        pureLeniaPhotoImageRef.current = image;
        pureLeniaPhotoSampleRef.current = sample;
        pureLeniaPhotoColorsRef.current = sample.colors;
        photoSeedActiveRef.current = true;
        setPhotoSeedActive(true);
        setPureLeniaPhotoName(file.name);
        setPureLeniaColorMode("photo");
        setPureLeniaPhotoStatus(
          `${image.naturalWidth} × ${image.naturalHeight} photo mapped to ${size.width} × ${size.height}.`,
        );
        resetPureLenia(
          seedRef.current,
          size,
          pureLeniaParams,
          pureLeniaSeedProfile,
          initialField,
        );
      } catch (error) {
        URL.revokeObjectURL(objectUrl);
        console.error("Pure LENIA photo import failed", error);
        setPureLeniaPhotoStatus(
          error instanceof Error ? error.message : "The photo could not be read.",
        );
      }
    };
    image.onerror = () => {
      if (requestToken !== photoImportTokenRef.current) {
        URL.revokeObjectURL(objectUrl);
        return;
      }
      URL.revokeObjectURL(objectUrl);
      setPureLeniaPhotoStatus("The selected file could not be decoded as an image.");
    };
    image.src = objectUrl;
  }, [pureLeniaParams, pureLeniaSeedProfile, resetPureLenia]);

  const clearPureLeniaPhoto = useCallback(() => {
    photoImportTokenRef.current += 1;
    if (photoObjectUrlRef.current) URL.revokeObjectURL(photoObjectUrlRef.current);
    if (photoDetailResetTimerRef.current !== null) {
      window.clearTimeout(photoDetailResetTimerRef.current);
      photoDetailResetTimerRef.current = null;
    }
    photoObjectUrlRef.current = null;
    pureLeniaPhotoImageRef.current = null;
    pureLeniaPhotoSampleRef.current = null;
    pureLeniaPhotoColorsRef.current = null;
    photoSeedActiveRef.current = false;
    setPhotoSeedActive(false);
    setPureLeniaPhotoName("");
    setPureLeniaPhotoStatus(null);
    setPureLeniaColorMode(current => current === "photo" ? "rule" : current);
    if (pureLeniaPhotoInputRef.current) pureLeniaPhotoInputRef.current.value = "";
    pureLeniaFieldRef.current = seedPureLeniaField(
      simulationSizeRef.current.width,
      simulationSizeRef.current.height,
      seedRef.current,
      pureLeniaSeedProfile,
    );
    if (simulationMode === "pure-lenia") {
      resetPureLenia(seedRef.current, simulationSizeRef.current, pureLeniaParams, pureLeniaSeedProfile);
    } else {
      renderDirtyRef.current = true;
    }
  }, [pureLeniaParams, pureLeniaSeedProfile, resetPureLenia, simulationMode]);

  const updatePhotoDetailBoost = useCallback((nextValue: number) => {
    const value = Math.max(0, Math.min(100, Math.round(nextValue)));
    photoDetailBoostRef.current = value / 100;
    setPhotoDetailBoost(value);
    if (photoDetailResetTimerRef.current !== null) {
      window.clearTimeout(photoDetailResetTimerRef.current);
    }
    if (!photoSeedActiveRef.current) return;

    photoDetailResetTimerRef.current = window.setTimeout(() => {
      photoDetailResetTimerRef.current = null;
      try {
        const size = simulationSizeRef.current;
        const initialField = getActivePhotoSeed(size);
        if (initialField) {
          resetPureLenia(
            seedRef.current,
            size,
            pureLeniaParams,
            pureLeniaSeedProfile,
            initialField,
          );
        }
      } catch (error) {
        setPureLeniaPhotoStatus(
          error instanceof Error ? error.message : "Could not update the photo seed.",
        );
      }
    }, 140);
  }, [getActivePhotoSeed, pureLeniaParams, pureLeniaSeedProfile, resetPureLenia]);

  const resetGrid = useCallback((
    nextSeed: number,
    nextDistribution = balancedDistributionEnabled ? BALANCED_DISTRIBUTION : distribution,
    nextSize = simulationSizeRef.current,
    targetMode: SimulationMode = simulationMode,
  ) => {
    if (targetMode === "pure-lenia") {
      seedRef.current = nextSeed;
      resetPureLenia(nextSeed, nextSize);
      setActiveTileCount(0);
      setCriticalTileCount(0);
      return;
    }
    if (targetMode === "pure-collatz") {
      seedRef.current = nextSeed;
      setGeneration(0);
      setActiveTileCount(0);
      setCriticalTileCount(0);
      renderDirtyRef.current = true;
      return;
    }
    renderDirtyRef.current = true;
    seedRef.current = nextSeed;
    gridRef.current = distributeSeed(nextDistribution, nextSeed, nextSize.width, nextSize.height);
    activityRef.current = tileActivityEnabled
      ? seedTileActivity(gridRef.current, nextSeed, tileRules)
      : new Uint8Array(gridRef.current.length);
    phaseRef.current = tileActivityEnabled
      ? seedTilePhase(gridRef.current, nextSeed, tileRules)
      : new Float32Array(gridRef.current.length);
    flowMaskRef.current = tileActivityEnabled
      ? seedFlowMask(gridRef.current)
      : new Uint8Array(gridRef.current.length);
    macroFieldRef.current = new Float32Array(gridRef.current.length);
    leniaFieldRef.current = leniaishEnabled
      ? seedLeniaishField(activityRef.current, phaseRef.current, macroFieldRef.current)
      : new Float32Array(gridRef.current.length);
    setActiveTileCount(countActiveTiles(activityRef.current));
    setCriticalTileCount(countCriticalTiles(phaseRef.current));
    setGeneration(0);
    workerRef.current?.postMessage({
      type: "reset",
      seed: nextSeed,
      config: buildWorkerConfig(nextSize, nextDistribution),
      buffers: {
        grid: gridRef.current,
        activity: activityRef.current,
        phase: phaseRef.current,
        flowMask: flowMaskRef.current,
        macroField: macroFieldRef.current,
        leniaField: leniaFieldRef.current,
      },
      playing,
      speed,
    });
  }, [
    balancedDistributionEnabled,
    buildWorkerConfig,
    distribution,
    leniaishEnabled,
    playing,
    speed,
    simulationMode,
    tileActivityEnabled,
    tileRules,
    resetPureLenia,
  ]);

  const stepOnce = useCallback(() => {
    if (simulationMode === "pure-lenia") {
      pureLeniaWorkerRef.current?.postMessage({ type: "step" });
    } else if (simulationMode === "ecology") {
      workerRef.current?.postMessage({ type: "step" });
    }
  }, [simulationMode]);

  useEffect(() => {
    const worker = new Worker(
      new URL("../workers/holographic-automata.worker.ts", import.meta.url),
      { type: "module" },
    );
    workerRef.current = worker;
    worker.onmessage = (event: MessageEvent<HolographicWorkerState>) => {
      const { buffers } = event.data;
      const previousBuffers: HolographicWorkerBuffers = {
        grid: gridRef.current,
        activity: activityRef.current,
        phase: phaseRef.current,
        flowMask: flowMaskRef.current,
        macroField: macroFieldRef.current,
        leniaField: leniaFieldRef.current,
      };
      gridRef.current = buffers.grid;
      activityRef.current = buffers.activity;
      phaseRef.current = buffers.phase;
      flowMaskRef.current = buffers.flowMask;
      macroFieldRef.current = buffers.macroField;
      leniaFieldRef.current = buffers.leniaField;
      setGeneration(event.data.generation);
      setActiveTileCount(event.data.activeCount);
      setCriticalTileCount(event.data.criticalTileCount);
      renderDirtyRef.current = true;

      if (previousBuffers.grid.length > 0 && previousBuffers.grid.buffer.byteLength > 0) {
        worker.postMessage(
          { type: "recycle", buffers: previousBuffers },
          transferWorkerBuffers(previousBuffers),
        );
      }
    };
    worker.onerror = error => {
      console.error(
        "Holographic Automata worker failed",
        error.message,
        error.filename,
        error.lineno,
        error.colno,
      );
    };
    worker.onmessageerror = error => {
      console.error("Holographic Automata worker message failed", error);
    };
    worker.postMessage({
      type: "init",
      seed: seedRef.current,
      config: buildWorkerConfig(),
      buffers: {
        grid: gridRef.current,
        activity: activityRef.current,
        phase: phaseRef.current,
        flowMask: flowMaskRef.current,
        macroField: macroFieldRef.current,
        leniaField: leniaFieldRef.current,
      },
      playing,
      speed,
    });
    return () => {
      worker.terminate();
      workerRef.current = null;
    };
  }, []);

  useEffect(() => {
    if (simulationMode !== "pure-lenia") {
      pureLeniaWorkerRef.current?.terminate();
      pureLeniaWorkerRef.current = null;
      return;
    }

    const worker = new Worker(
      new URL("../workers/pure-lenia.worker.ts", import.meta.url),
      { type: "module" },
    );
    pureLeniaWorkerRef.current = worker;
    worker.onmessage = (event: MessageEvent<PureLeniaWorkerState>) => {
      const expectedLength = simulationSizeRef.current.width * simulationSizeRef.current.height;
      if (event.data.field.length !== expectedLength) {
        worker.postMessage(
          {
            type: "recycle",
            field: event.data.field,
            potential: event.data.potential,
            growth: event.data.growth,
          },
          [event.data.field.buffer, event.data.potential.buffer, event.data.growth.buffer],
        );
        return;
      }
      const previousField = pureLeniaFieldRef.current;
      const previousPotential = pureLeniaPotentialRef.current;
      const previousGrowth = pureLeniaGrowthRef.current;
      pureLeniaFieldRef.current = event.data.field;
      pureLeniaPotentialRef.current = event.data.potential;
      pureLeniaGrowthRef.current = event.data.growth;
      setGeneration(event.data.generation);
      setPureLeniaMean(event.data.mean);
      setPureLeniaPeak(event.data.peak);
      renderDirtyRef.current = true;

      if (
        previousField.length > 0 &&
        previousField.buffer.byteLength > 0 &&
        previousPotential.buffer.byteLength > 0 &&
        previousGrowth.buffer.byteLength > 0
      ) {
        worker.postMessage(
          {
            type: "recycle",
            field: previousField,
            potential: previousPotential,
            growth: previousGrowth,
          },
          [previousField.buffer, previousPotential.buffer, previousGrowth.buffer],
        );
      }
    };
    worker.onerror = error => {
      console.error(
        "Pure LENIA worker failed",
        error.message,
        error.filename,
        error.lineno,
        error.colno,
      );
    };
    worker.onmessageerror = error => {
      console.error("Pure LENIA worker message failed", error);
    };
    let initialField: Float32Array | undefined;
    try {
      initialField = getActivePhotoSeed(simulationSizeRef.current);
      if (initialField) pureLeniaFieldRef.current = new Float32Array(initialField);
    } catch (error) {
      photoSeedActiveRef.current = false;
      setPhotoSeedActive(false);
      setPureLeniaPhotoStatus(
        error instanceof Error ? error.message : "The photo seed could not be restored.",
      );
    }
    const workerInitialField = initialField ? new Float32Array(initialField) : undefined;
    worker.postMessage({
      type: "init",
      seed: seedRef.current,
      config: buildPureLeniaWorkerConfig(),
      playing,
      speed,
      initialField: workerInitialField,
    }, workerInitialField ? [workerInitialField.buffer] : []);

    return () => {
      worker.terminate();
      if (pureLeniaWorkerRef.current === worker) pureLeniaWorkerRef.current = null;
    };
  }, [simulationMode]);

  useEffect(() => {
    workerRef.current?.postMessage({
      type: "configure",
      config: buildWorkerConfig(),
    });
    pureLeniaWorkerRef.current?.postMessage({
      type: "configure",
      config: buildPureLeniaWorkerConfig(),
    });
  }, [buildPureLeniaWorkerConfig, buildWorkerConfig]);

  useEffect(() => {
    workerRef.current?.postMessage({
      type: "set-running",
      playing: simulationMode === "ecology" && playing,
      speed,
    });
    pureLeniaWorkerRef.current?.postMessage({
      type: "set-running",
      playing: simulationMode === "pure-lenia" && playing,
      speed,
    });
  }, [playing, simulationMode, speed]);

  const resizeAndRender = useCallback(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const { width, height } = simulationSizeRef.current;
    const rect = canvas.getBoundingClientRect();
    const cssWidth = Math.max(1, rect.width);
    const cssHeight = Math.max(1, rect.height);
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const pixelWidth = Math.round(cssWidth * dpr);
    const pixelHeight = Math.round(cssHeight * dpr);
    const canvasSizeChanged = canvas.width !== pixelWidth || canvas.height !== pixelHeight;
    if (!renderDirtyRef.current && !canvasSizeChanged) return;
    if (canvasSizeChanged) {
      canvas.width = pixelWidth;
      canvas.height = pixelHeight;
    }
    const backBuffer = backBufferRef.current ?? document.createElement("canvas");
    backBufferRef.current = backBuffer;
    if (backBuffer.width !== pixelWidth || backBuffer.height !== pixelHeight) {
      backBuffer.width = pixelWidth;
      backBuffer.height = pixelHeight;
    }
    const displayCtx = canvas.getContext("2d");
    const ctx = backBuffer.getContext("2d");
    if (!displayCtx || !ctx) return;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.globalCompositeOperation = "source-over";
    ctx.globalAlpha = 1;
    ctx.fillStyle = renderSettings.backgroundColor;
    ctx.fillRect(0, 0, cssWidth, cssHeight);
    const camera = cameraRef.current;
    const lineScale = lineScaling ? camera.zoom : 1;
    const derivedTilePalette = deriveTilePalette(tilePalette);
    const cellWidth = cssWidth / width;
    const cellHeight = cssHeight / height;
    const viewCellWidth = cellWidth * camera.zoom;
    const viewCellHeight = cellHeight * camera.zoom;
    const minX = Math.floor(camera.centerX - width / (2 * camera.zoom)) - 1;
    const maxX = Math.ceil(camera.centerX + width / (2 * camera.zoom)) + 1;
    const minY = Math.floor(camera.centerY - height / (2 * camera.zoom)) - 1;
    const maxY = Math.ceil(camera.centerY + height / (2 * camera.zoom)) + 1;
    const project = (x: number, y: number) => [
      cssWidth / 2 + (x - camera.centerX) * viewCellWidth,
      cssHeight / 2 + (y - camera.centerY) * viewCellHeight,
    ] as const;

    if (simulationMode === "pure-lenia") {
      drawPureLeniaField(
        ctx,
        pureLeniaFieldRef.current,
        pureLeniaGrowthRef.current,
        width,
        height,
        cssWidth,
        cssHeight,
        camera,
        pureLeniaColorMode,
        pureLeniaPaletteSize,
        activePureLeniaPalette.colors,
        pureLeniaPhotoColorsRef.current,
      );
    } else if (simulationMode === "pure-collatz") {
      ctx.fillStyle = "#100a07";
      ctx.fillRect(0, 0, cssWidth, cssHeight);
      drawCollatzField(
        ctx,
        collatzField,
        width,
        height,
        viewCellWidth,
        viewCellHeight,
        minX,
        maxX,
        minY,
        maxY,
        project,
      );
    } else if (displayMode === "color") {
      let rasterBuffer = rasterFieldRef.current;
      if (
        !rasterBuffer ||
        rasterBuffer.width !== width ||
        rasterBuffer.height !== height
      ) {
        rasterBuffer = createRasterFieldBuffer(width, height);
        rasterFieldRef.current = rasterBuffer;
      }
      drawRasterColorField(
        ctx,
        rasterBuffer,
        gridRef.current,
        macroFieldRef.current,
        leniaFieldRef.current,
        collatzField,
        width,
        height,
        cssWidth,
        cssHeight,
        camera,
        derivedTilePalette,
        renderSettings.vertexColor,
        showMacroField,
        leniaishEnabled && showLeniaField,
        collatzEnabled && showCollatzField,
      );
    } else {
      if (showMacroField) {
        drawMacroField(
          ctx,
          macroFieldRef.current,
          width,
          height,
          viewCellWidth,
          viewCellHeight,
          minX,
          maxX,
          minY,
          maxY,
          project,
        );
      }
      if (collatzEnabled && showCollatzField) {
        drawCollatzField(
          ctx,
          collatzField,
          width,
          height,
          viewCellWidth,
          viewCellHeight,
          minX,
          maxX,
          minY,
          maxY,
          project,
        );
      }
      for (let y = minY; y <= maxY; y += 1) {
        for (let x = minX; x <= maxX; x += 1) {
          const [centerX, centerY] = project(x + 0.5, y + 0.5);
          const index = wrap(y, height) * width + wrap(x, width);
          drawGlyph(
            ctx,
             gridRef.current[index],
            centerX,
            centerY,
            viewCellWidth,
            viewCellHeight,
            renderSettings,
            1,
            closeTileGaps,
            derivedTilePalette,
            tileColorsEnabled,
             phaseRef.current[index] ?? 0,
             lineScale,
          );
        }
      }
    }
    if (simulationMode === "ecology" && displayMode === "glyph" && showBonds) {
      drawBonds(
        ctx,
        gridRef.current,
        width,
        height,
        viewCellWidth,
        viewCellHeight,
        renderSettings,
        minX,
        maxX,
        minY,
        maxY,
        project,
        closeTileGaps,
        lineScale,
      );
    }
    displayCtx.setTransform(1, 0, 0, 1, 0, 0);
    displayCtx.globalCompositeOperation = "source-over";
    displayCtx.globalAlpha = 1;
    displayCtx.drawImage(backBuffer, 0, 0);
    renderDirtyRef.current = false;
  }, [
    closeTileGaps,
    collatzEnabled,
    collatzField,
    displayMode,
    leniaishEnabled,
    lineScaling,
     pureLeniaColorMode,
     activePureLeniaPalette,
     pureLeniaPaletteSize,
    renderSettings,
    simulationMode,
    showMacroField,
    showBonds,
    showCollatzField,
    showLeniaField,
    showMacroField,
    tileColorsEnabled,
    tilePalette,
  ]);

  useEffect(() => {
    const animate = (now: number) => {
      if (renderDirtyRef.current) resizeAndRender();
      frameRef.current = requestAnimationFrame(animate);
    };
    frameRef.current = requestAnimationFrame(animate);
    return () => {
      if (frameRef.current !== null) cancelAnimationFrame(frameRef.current);
    };
  }, [resizeAndRender]);

  useEffect(() => {
    renderDirtyRef.current = true;
  }, [
    closeTileGaps,
    displayMode,
    lineScaling,
    renderSettings,
    showBonds,
    showMacroField,
    simulationSize,
    tileColorsEnabled,
    tilePalette,
  ]);

  useEffect(() => {
    const handleResize = () => {
      renderDirtyRef.current = true;
      resizeAndRender();
    };
    window.addEventListener("resize", handleResize);
    return () => window.removeEventListener("resize", handleResize);
  }, [resizeAndRender]);

  const exportJpeg = useCallback(async () => {
    if (exportBusy) return;
    setExportBusy(true);
    setExportStatus("Preparing JPEG…");
    try {
      if (renderDirtyRef.current) resizeAndRender();
      const source = backBufferRef.current;
      if (!source || source.width === 0 || source.height === 0) {
        throw new Error("The canvas is not ready for export");
      }
      const exactFrame = createExactFrameCanvas(
        source, source.width, source.height, simulationSize.format,
      );
      const blob = await new Promise<Blob | null>(resolve => {
        exactFrame.canvas.toBlob(resolve, "image/jpeg", 1.0);
      });
      if (!blob) throw new Error("The browser could not encode the JPEG");
      setExportStatus("Opening share sheet…");
      const { shareBlobAsJpeg } = await import("@/lib/saveWithWatermark");
      await shareBlobAsJpeg(
        blob,
        "Holographic Automata",
        `holographic-automata-${exactFrame.width}x${exactFrame.height}-${
          simulationMode === "pure-collatz" ? "collatz-orbit-field" : `generation-${generation}`
        }.jpg`,
      );
      setExportStatus("JPEG saved or downloaded");
    } catch (error) {
      console.error("Holographic Automata JPEG export failed", error);
      setExportStatus("Export failed on this device; try again.");
    } finally {
      setExportBusy(false);
    }
  }, [exportBusy, generation, resizeAndRender, simulationMode, simulationSize.format]);

  const canvasPoint = (event: React.PointerEvent<HTMLCanvasElement> | React.WheelEvent<HTMLCanvasElement>) => {
    const rect = event.currentTarget.getBoundingClientRect();
    return { x: event.clientX - rect.left, y: event.clientY - rect.top };
  };

  const worldAtPoint = (point: { x: number; y: number }, camera: CameraState) => {
    const canvas = canvasRef.current;
    if (!canvas) return { x: camera.centerX, y: camera.centerY };
    const rect = canvas.getBoundingClientRect();
    const { width, height } = simulationSizeRef.current;
    const cellWidth = rect.width / width;
    const cellHeight = rect.height / height;
    return {
      x: camera.centerX + (point.x - rect.width / 2) / (cellWidth * camera.zoom),
      y: camera.centerY + (point.y - rect.height / 2) / (cellHeight * camera.zoom),
    };
  };

  const applyCameraZoom = (
    nextZoom: number,
    point: { x: number; y: number },
    anchorWorld = worldAtPoint(point, cameraRef.current),
  ) => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const rect = canvas.getBoundingClientRect();
    const { width, height } = simulationSizeRef.current;
    const next = clamp(nextZoom, MIN_VIEW_ZOOM, MAX_VIEW_ZOOM);
    const cellWidth = rect.width / width;
    const cellHeight = rect.height / height;
    const camera = cameraRef.current;
    camera.zoom = next;
    camera.centerX = wrap(anchorWorld.x - (point.x - rect.width / 2) / (cellWidth * next), width);
    camera.centerY = wrap(anchorWorld.y - (point.y - rect.height / 2) / (cellHeight * next), height);
    renderDirtyRef.current = true;
    setViewZoom(next);
  };

  const resetCamera = () => {
    const { width, height } = simulationSizeRef.current;
    cameraRef.current = {
      zoom: MIN_VIEW_ZOOM,
      centerX: width / 2,
      centerY: height / 2,
    };
    renderDirtyRef.current = true;
    setViewZoom(MIN_VIEW_ZOOM);
  };

  const startPinch = () => {
    const points = Array.from(pointersRef.current.values());
    if (points.length < 2) return;
    const [first, second] = points;
    const dx = second.x - first.x;
    const dy = second.y - first.y;
    const midpoint = { x: (first.x + second.x) / 2, y: (first.y + second.y) / 2 };
    const distance = Math.max(1, Math.hypot(dx, dy));
    const startCamera = { ...cameraRef.current };
    gestureRef.current = {
      type: "pinch",
      startCamera,
      startDistance: distance,
      startMidpoint: midpoint,
      anchorWorld: worldAtPoint(midpoint, startCamera),
    };
  };

  const handlePointerDown = (event: React.PointerEvent<HTMLCanvasElement>) => {
    event.preventDefault();
    const point = canvasPoint(event);
    pointersRef.current.set(event.pointerId, point);
    event.currentTarget.setPointerCapture(event.pointerId);
    if (pointersRef.current.size >= 2) {
      startPinch();
    } else {
      gestureRef.current = {
        type: "pan",
        startPoint: point,
        startCamera: { ...cameraRef.current },
      };
    }
  };

  const handlePointerMove = (event: React.PointerEvent<HTMLCanvasElement>) => {
    if (!pointersRef.current.has(event.pointerId)) return;
    event.preventDefault();
    pointersRef.current.set(event.pointerId, canvasPoint(event));
    const gesture = gestureRef.current;
    const canvas = canvasRef.current;
    if (!gesture || !canvas) return;
    const rect = canvas.getBoundingClientRect();
    const { width, height } = simulationSizeRef.current;
    const cellWidth = rect.width / width;
    const cellHeight = rect.height / height;

    if (pointersRef.current.size >= 2) {
      if (gesture.type !== "pinch") {
        startPinch();
        return;
      }
      const points = Array.from(pointersRef.current.values());
      const [first, second] = points;
      const midpoint = { x: (first.x + second.x) / 2, y: (first.y + second.y) / 2 };
      const distance = Math.max(1, Math.hypot(second.x - first.x, second.y - first.y));
      const nextZoom = clamp(
        gesture.startCamera.zoom * (distance / (gesture.startDistance ?? distance)),
        MIN_VIEW_ZOOM,
        MAX_VIEW_ZOOM,
      );
      const anchorWorld = gesture.anchorWorld ?? worldAtPoint(gesture.startMidpoint ?? midpoint, gesture.startCamera);
      const camera = cameraRef.current;
      camera.zoom = nextZoom;
      camera.centerX = wrap(anchorWorld.x - (midpoint.x - rect.width / 2) / (cellWidth * nextZoom), width);
      camera.centerY = wrap(anchorWorld.y - (midpoint.y - rect.height / 2) / (cellHeight * nextZoom), height);
      renderDirtyRef.current = true;
      setViewZoom(nextZoom);
      return;
    }

    if (gesture.type === "pan" && gesture.startPoint) {
      const point = canvasPoint(event);
      cameraRef.current = {
        zoom: gesture.startCamera.zoom,
        centerX: wrap(gesture.startCamera.centerX - (point.x - gesture.startPoint.x) / (cellWidth * gesture.startCamera.zoom), width),
        centerY: wrap(gesture.startCamera.centerY - (point.y - gesture.startPoint.y) / (cellHeight * gesture.startCamera.zoom), height),
      };
      renderDirtyRef.current = true;
    }
  };

  const handlePointerUp = (event: React.PointerEvent<HTMLCanvasElement>) => {
    pointersRef.current.delete(event.pointerId);
    if (event.currentTarget.hasPointerCapture(event.pointerId)) {
      event.currentTarget.releasePointerCapture(event.pointerId);
    }
    const remaining = Array.from(pointersRef.current.entries());
    if (remaining.length === 1) {
      const [pointerId, point] = remaining[0];
      gestureRef.current = {
        type: "pan",
        startPoint: point,
        startCamera: { ...cameraRef.current },
      };
      pointersRef.current.set(pointerId, point);
    } else if (remaining.length === 0) {
      gestureRef.current = null;
    }
  };

  const handleWheel = (event: React.WheelEvent<HTMLCanvasElement>) => {
    event.preventDefault();
    const point = canvasPoint(event);
    applyCameraZoom(cameraRef.current.zoom * Math.exp(-event.deltaY * 0.0015), point);
  };

  const changeSimulationSize = (nextSize: SimulationSize) => {
    if (
      nextSize.width === simulationSizeRef.current.width &&
      nextSize.height === simulationSizeRef.current.height
    ) return;
    simulationSizeRef.current = nextSize;
    setSimulationSize(nextSize);
    resetCamera();
    resetGrid(
      seedRef.current,
      balancedDistributionEnabled ? BALANCED_DISTRIBUTION : distribution,
      nextSize,
    );
  };

  const changeSimulationFormat = (format: SimulationSize["format"]) => {
    if (format === simulationSize.format) return;
    changeSimulationSize(
      format === "square"
        ? SQUARE_PRESETS.find(preset => preset.width === 64)!
        : HDTV_PRESETS.find(preset => preset.width === 160)!,
    );
  };

  const updateDistribution = (index: number, value: number) => {
    const next = rebalanceDistribution(distribution, index, value);
    setDistribution(next);
    resetGrid(seedRef.current, next);
  };

  const toggleBalancedDistribution = (enabled: boolean) => {
    setBalancedDistributionEnabled(enabled);
    resetGrid(seedRef.current, enabled ? BALANCED_DISTRIBUTION : distribution);
  };

  const applyEcologyPreset = (preset: EcologyPreset) => {
    const nextSeed = Math.floor(Math.random() * 999999) + 1;
    setEcologyPreset(preset.name);
    setEcologyParams({ ...preset.params });
    setSeed(String(nextSeed));
    resetGrid(
      nextSeed,
      balancedDistributionEnabled ? BALANCED_DISTRIBUTION : distribution,
    );
  };

  const randomize = () => {
    const nextSeed = Math.floor(Math.random() * 999999) + 1;
    setSeed(String(nextSeed));
    resetGrid(nextSeed);
  };

  const applySeed = () => {
    const parsed = Number.parseInt(seed, 10);
    const nextSeed = Number.isFinite(parsed) ? Math.max(1, parsed) : 41;
    setSeed(String(nextSeed));
    resetGrid(nextSeed);
  };

  const toggleTileActivity = () => {
    renderDirtyRef.current = true;
    const nextEnabled = !tileActivityEnabled;
    setTileActivityEnabled(nextEnabled);
    if (!nextEnabled) {
      setActiveTileCount(0);
      setCriticalTileCount(0);
    }
    workerRef.current?.postMessage({
      type: "set-activity",
      enabled: nextEnabled,
      seed: seedRef.current,
    });
  };

  const updateRenderSetting = <K extends keyof RenderSettings>(key: K, value: RenderSettings[K]) => {
    setRenderSettings(current => ({ ...current, [key]: value }));
  };

  const updateTilePalette = (key: keyof TilePalette, value: string) => {
    setTilePalette(current => ({ ...current, [key]: value }));
  };

  const restoreTilePalette = () => {
    setTilePalette({ ...DEFAULT_TILE_PALETTE });
  };

  const updateTileRule = (kind: number, key: keyof TileRule, rawValue: number) => {
    const field = TILE_RULE_FIELDS.find(candidate => candidate.key === key);
    if (!field || !Number.isFinite(rawValue)) return;
    const value = clamp(rawValue, field.min, field.max);
    setTileRules(current => current.map((rule, index) => (
      index === kind ? { ...rule, [key]: key === "cooldown" ? Math.round(value) : value } : rule
    )));
  };

  const updateEcologyParam = (key: keyof EcologyParams, controlValue: number) => {
    const value = key === "decay" ? 1 - controlValue : controlValue;
    setEcologyPreset("Custom");
    setEcologyParams(current => ({ ...current, [key]: value }));
  };

  const updateLeniaishParam = (key: keyof LeniaishParams, rawValue: number) => {
    const field = LENIAISH_CONTROL_FIELDS.find(candidate => candidate.key === key);
    if (!field || !Number.isFinite(rawValue)) return;
    setLeniaishPreset("Custom");
    setLeniaishParams(current => ({ ...current, [key]: clamp(rawValue, field.min, field.max) }));
    workerRef.current?.postMessage({ type: "reseed-lenia" });
    renderDirtyRef.current = true;
  };

  const applyLeniaishPreset = (preset: LeniaishPreset) => {
    setLeniaishPreset(preset.name);
    setLeniaishParams({ ...preset.params });
    workerRef.current?.postMessage({ type: "reseed-lenia" });
    renderDirtyRef.current = true;
  };

  const restoreLeniaishDefaults = () => {
    setLeniaishPreset(LENIAISH_PRESETS[0].name);
    setLeniaishParams({ ...DEFAULT_LENIAISH_PARAMS });
    workerRef.current?.postMessage({ type: "reseed-lenia" });
    renderDirtyRef.current = true;
  };

  const toggleLeniaish = (enabled: boolean) => {
    setLeniaishEnabled(enabled);
    renderDirtyRef.current = true;
  };

  const toggleLeniaField = (visible: boolean) => {
    setShowLeniaField(visible);
    renderDirtyRef.current = true;
  };

  const updateCollatzParam = (key: keyof CollatzFieldParams, rawValue: number) => {
    const control = COLLATZ_CONTROL_FIELDS.find(candidate => candidate.key === key);
    if (!control || !Number.isFinite(rawValue)) return;
    const value = clamp(rawValue, control.min, control.max);
    setCollatzParams(current => ({
      ...current,
      [key]: control.step >= 1 ? Math.round(value) : value,
    }));
    renderDirtyRef.current = true;
  };

  const toggleCollatz = (enabled: boolean) => {
    setCollatzEnabled(enabled);
    renderDirtyRef.current = true;
  };

  const toggleCollatzField = (visible: boolean) => {
    setShowCollatzField(visible);
    renderDirtyRef.current = true;
  };

  const restoreCollatzDefaults = () => {
    setCollatzParams({ ...DEFAULT_COLLATZ_FIELD_PARAMS });
    renderDirtyRef.current = true;
  };

  const changeSimulationMode = (nextMode: SimulationMode) => {
    if (nextMode === simulationMode) return;
    setSimulationMode(nextMode);
    resetCamera();
    renderDirtyRef.current = true;
    if (nextMode === "pure-collatz") setCollatzOpen(true);
    resetGrid(
      seedRef.current,
      balancedDistributionEnabled ? BALANCED_DISTRIBUTION : distribution,
      simulationSizeRef.current,
      nextMode,
    );
  };

  const updatePureLeniaParam = (key: keyof PureLeniaParams, rawValue: number) => {
    const field = PURE_LENIA_CONTROL_FIELDS.find(candidate => candidate.key === key);
    if (!field || !Number.isFinite(rawValue)) return;
    setPureLeniaPreset("Custom");
    setPureLeniaParams(current => ({
      ...current,
      [key]: clamp(rawValue, field.min, field.max),
    }));
    renderDirtyRef.current = true;
  };

  const applyPureLeniaPreset = (preset: PureLeniaPreset) => {
    setPureLeniaPreset(preset.name);
    setPureLeniaParams({ ...preset.params });
    if (preset.seedProfile) {
      setPureLeniaSeedProfile(preset.seedProfile);
      resetPureLenia(seedRef.current, simulationSizeRef.current, preset.params, preset.seedProfile);
    }
    renderDirtyRef.current = true;
  };

  const restorePureLeniaDefaults = () => {
    setPureLeniaPreset(PURE_LENIA_PRESETS[0].name);
    setPureLeniaParams({ ...DEFAULT_PURE_LENIA_PARAMS });
    renderDirtyRef.current = true;
  };

  const restoreTileDefaults = (kind: number) => {
    setTileRules(current => current.map((rule, index) => (
      index === kind ? { ...DEFAULT_TILE_RULES[kind] } : rule
    )));
  };

  const restoreAllTileDefaults = () => {
    setTileRules(cloneTileRules(DEFAULT_TILE_RULES));
  };

  const derivedTilePalette = deriveTilePalette(tilePalette);
  const activeDistribution = balancedDistributionEnabled ? BALANCED_DISTRIBUTION : distribution;

  return (
    <main className="min-h-screen bg-[#080a09] text-[#e9e7df] px-3 pb-8 pt-16 sm:px-5">
      <HomeButton />
      <div className="mx-auto max-w-[1500px]">
        <header className="mb-5 flex flex-col gap-2 border-b border-[#2a302d] pb-4 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <p className="mb-1 font-mono text-[10px] uppercase tracking-[0.32em] text-[#8a948d]">
              {simulationMode === "pure-lenia"
                ? "Toroidal continuous field · Pure LENIA"
                : simulationMode === "pure-collatz"
                  ? "Standalone orbit visualization · Collatz"
                  : "Toroidal glyph ecology · Phase 2A"}
            </p>
            <h1 className="text-3xl font-semibold tracking-tight text-[#f2f0e8] sm:text-4xl">
              Holographic Automata
            </h1>
            <p className="mt-2 max-w-2xl text-sm leading-6 text-[#aeb8b1]">
              {simulationMode === "pure-lenia"
                ? "A single continuous field evolves through a cached toroidal kernel and preferred-band growth. The selected grid size is the actual field size."
                : simulationMode === "pure-collatz"
                  ? "A standalone view of exact Collatz orbits, transformed into a parity-turn path field. It appears immediately without Tile ecology or LENIA."
                  : "Nine square species connect through their vertices and line ports. Activity propagates directly from active tiles to compatible neighbors, then each tile cools and recovers before it can act again."}
            </p>
          </div>
          <div className="font-mono text-xs text-[#7f8a83]">
            {simulationSize.width} × {simulationSize.height} logical cells
            {simulationMode === "pure-collatz"
              ? ` · orbit paths 2–${Math.round(collatzParams.seedLimit)}`
              : ` · generation ${generation}`}
          </div>
        </header>

        <div className="grid gap-5 xl:grid-cols-[minmax(0,1fr)_350px]">
           <section className="min-w-0 xl:sticky xl:top-4 xl:self-start">
             <div className={`overflow-hidden border border-[#343b36] bg-[#f3f1e9] shadow-[0_18px_55px_rgba(0,0,0,0.32)] ${
               simulationSize.format === "square" ? "flex justify-center" : ""
             }`}>
              <canvas
                ref={canvasRef}
                 className="block h-auto w-full touch-none cursor-grab active:cursor-grabbing"
                 style={{
                   aspectRatio: `${simulationSize.width} / ${simulationSize.height}`,
                   ...(simulationSize.format === "square"
                     ? { width: "56.25%", maxWidth: "100%" }
                     : {}),
                 }}
                 aria-label={simulationMode === "pure-collatz"
                   ? "Standalone Collatz orbit path field"
                   : "Animated toroidal holographic automata canvas"}
                onPointerDown={handlePointerDown}
                onPointerMove={handlePointerMove}
                onPointerUp={handlePointerUp}
                onPointerCancel={handlePointerUp}
                onWheel={handleWheel}
              />
            </div>
             <div className="mt-3 flex flex-wrap items-center gap-2">
               {simulationMode === "pure-collatz" ? (
                 <div
                   className="flex min-h-10 min-w-[132px] flex-1 items-center justify-center gap-2 rounded border border-[#a85f31] bg-[#24170f] px-3 py-2.5 text-xs font-semibold text-[#ffd0a8]"
                   data-testid="status-automata-collatz-standalone"
                 >
                   Standalone Collatz field · shown immediately
                 </div>
               ) : (
                 <button
                   type="button"
                   className="flex min-w-[132px] flex-1 items-center justify-center gap-2 rounded border border-[#d7d2c3] bg-[#d7d2c3] px-3 py-2.5 text-xs font-semibold text-[#101411] hover:bg-[#ebe7d9]"
                   onClick={() => setPlaying(value => !value)}
                   data-testid="button-automata-play-under-canvas"
                 >
                   {playing ? <Pause size={15} /> : <Play size={15} />}
                   {playing ? "Pause evolution" : "Play evolution"}
                 </button>
               )}
               {simulationMode === "pure-lenia" && (
                 <>
               <button
                 type="button"
                 className="flex min-w-[132px] flex-1 items-center justify-center gap-2 rounded border border-[#514b72] bg-[#19152b] px-3 py-2.5 text-xs text-[#d3cdf2] hover:bg-[#28233e] disabled:cursor-wait disabled:opacity-60"
                 onClick={() => pureLeniaPhotoInputRef.current?.click()}
                 data-testid="button-automata-import-photo-seed"
               >
                 <Upload size={15} />
                 {pureLeniaPhotoName ? "Replace photo seed" : "Import photo seed"}
               </button>
               <input
                 ref={pureLeniaPhotoInputRef}
                 type="file"
                 accept="image/*"
                 className="hidden"
                 data-testid="input-automata-photo-seed"
                 onChange={event => {
                   importPureLeniaPhoto(event.target.files?.[0] ?? null);
                   event.target.value = "";
                 }}
               />
                 </>
               )}
               <button
                 type="button"
                 className="flex min-w-[132px] flex-1 items-center justify-center gap-2 rounded border border-[#445047] bg-[#1a211d] px-3 py-2.5 text-xs text-[#c7cec8] hover:bg-[#263128] disabled:cursor-wait disabled:opacity-60"
                 onClick={exportJpeg}
                 disabled={exportBusy}
                 data-testid="button-automata-save-jpeg"
               >
                 <Download size={15} />
                 {exportBusy ? "Preparing JPEG…" : "Save highest-quality JPEG"}
               </button>
                <span className="font-mono text-[10px] text-[#909c94]">
                   {simulationMode === "pure-collatz"
                     ? `Paths 2–${Math.round(collatzParams.seedLimit)} · ${Math.round(collatzParams.maxSteps)} step cap`
                     : `${simulationMode === "pure-lenia" ? "Field step" : "Generation"} ${generation} · ${speed.toFixed(2)}×`}
               </span>
             </div>
             {exportStatus && (
               <p className="mt-2 text-[10px] text-[#9da9a0]" aria-live="polite">
                 {exportStatus}
               </p>
             )}
            <div className="mt-3 flex flex-wrap items-center gap-2 text-xs text-[#909c94]">
              <span className="rounded border border-[#2a302d] px-2 py-1">Edges wrap left ↔ right</span>
              <span className="rounded border border-[#2a302d] px-2 py-1">Top ↔ bottom</span>
                {simulationMode === "pure-lenia" ? (
                  <>
                    <span className="rounded border border-[#7d69ff]/60 px-2 py-1 text-[#b8aeff]">Pure field · worker active</span>
                    <span className="rounded border border-[#7d69ff]/60 px-2 py-1 text-[#b8aeff]">Mean {pureLeniaMean.toFixed(3)} · peak {pureLeniaPeak.toFixed(3)}</span>
                  </>
                ) : simulationMode === "pure-collatz" ? (
                  <>
                    <span className="rounded border border-[#a85f31] px-2 py-1 text-[#ffd0a8]">Standalone Collatz · exact recurrence</span>
                    <span className="rounded border border-[#a85f31] px-2 py-1 text-[#ffd0a8]">Amber field is the complete view</span>
                  </>
                ) : (
                  <>
                    <span className="rounded border border-[#2a302d] px-2 py-1">Port bonds: {showBonds ? "visible" : "hidden"}</span>
                    <span className="rounded border border-[#2a302d] px-2 py-1">Tile activity: {tileActivityEnabled ? `${activeTileCount} active · ${criticalTileCount} critical` : "off"}</span>
                  </>
                )}
            </div>
          </section>

          <aside className="space-y-4">
             <section className="border border-[#303731] bg-[#111512] p-4">
               <h2 className="mb-1 text-sm font-semibold text-[#f0eee5]">Simulation mode</h2>
               <p className="mb-3 text-[11px] leading-4 text-[#7f8a83]">
                 Choose Tile ecology, Pure LENIA, or Collatz paths by themselves.
               </p>
               <div className="grid grid-cols-3 gap-2" role="group" aria-label="Simulation mode">
                 {([
                   { value: "ecology", label: "Tile ecology", hint: "nine species + bonds" },
                   { value: "pure-lenia", label: "Pure LENIA", hint: "one continuous field" },
                   { value: "pure-collatz", label: "Collatz", hint: "standalone orbit paths" },
                 ] as const).map(option => (
                   <button
                     key={option.value}
                     type="button"
                     className={`rounded border px-2 py-2 text-left transition-colors ${
                        simulationMode === option.value
                          ? option.value === "pure-lenia"
                            ? "border-[#b8aeff] bg-[#2b2550] text-[#f0edff]"
                            : option.value === "pure-collatz"
                              ? "border-[#e89a5c] bg-[#302017] text-[#ffe0c5]"
                              : "border-[#d7d2c3] bg-[#d7d2c3] text-[#101411]"
                         : "border-[#445047] bg-[#1a211d] text-[#c7cec8] hover:bg-[#263128]"
                     }`}
                     onClick={() => changeSimulationMode(option.value)}
                     aria-pressed={simulationMode === option.value}
                     data-testid={`button-automata-mode-${option.value}`}
                   >
                     <span className="block text-xs font-medium">{option.label}</span>
                     <span className="mt-0.5 block text-[10px] opacity-75">{option.hint}</span>
                   </button>
                 ))}
               </div>
               <div className="mt-3 flex flex-wrap gap-2 text-[10px]">
                 <span className="rounded border border-[#2a302d] px-2 py-1 font-mono text-[#9da9a0]">
                    {simulationMode === "pure-collatz" ? "deterministic field" : "worker: automatic"}
                 </span>
                  <span className={`rounded border px-2 py-1 font-mono ${
                    simulationMode === "pure-lenia"
                      ? "border-[#7d69ff]/70 text-[#b8aeff]"
                      : simulationMode === "pure-collatz"
                        ? "border-[#e89a5c]/70 text-[#ffbd82]"
                        : "border-[#2a302d] text-[#9da9a0]"
                  }`}>
                    {simulationMode === "pure-lenia"
                      ? "field-only rules"
                      : simulationMode === "pure-collatz"
                        ? "standalone orbit field"
                        : "tile rules active"}
                 </span>
               </div>
             </section>

              <section className={`border p-4 ${
                collatzOpen
                  ? "border-[#d97a3f]/70 bg-[#1d1511]"
                  : "border-[#303731] bg-[#111512]"
              }`}>
                <button
                  type="button"
                  className="flex w-full items-center justify-between gap-2 text-left"
                  onClick={() => setCollatzOpen(value => !value)}
                  aria-expanded={collatzOpen}
                  data-testid="button-automata-collatz"
                >
                  <span className="flex items-center gap-2">
                    <span className="text-[11px] font-semibold tracking-[0.1em] text-[#f0eee5]">COLLATZ FIELD</span>
                    <span className="rounded border border-[#e89a5c]/70 px-1 py-0.5 font-mono text-[8px] uppercase tracking-widest text-[#ffbd82]">
                      standalone
                    </span>
                  </span>
                  <ChevronDown
                    size={14}
                    className={`shrink-0 text-[#e89a5c] transition-transform ${collatzOpen ? "rotate-180" : ""}`}
                    aria-hidden="true"
                  />
                </button>
                <p className="mt-2 text-[10px] leading-4 text-[#c4a28a]">
                  Choose Collatz above to see only its orbit paths. In Tile ecology, the independent driver can also steer growth alongside Leniaish.
                </p>
                {collatzOpen && (
                  <div
                    className="mt-4 space-y-4 border-t border-[#62412e] pt-4"
                    data-testid="panel-automata-collatz"
                  >
                    <p className="text-[10px] leading-4 text-[#c4a28a]">
                      Standard Collatz steps stay exact: even n becomes n/2; odd n becomes 3n+1.
                      Their parity turns, with a log2(n) wobble, form an amber orbit field.
                    </p>
                    <div className="grid gap-2 sm:grid-cols-2">
                      <label className="flex items-start gap-2 rounded border border-[#62412e] bg-[#1b1512] p-2 text-[10px] text-[#e2c6ae]">
                        <input
                          type="checkbox"
                          checked={collatzEnabled}
                          onChange={event => toggleCollatz(event.target.checked)}
                          data-testid="toggle-automata-collatz-enabled"
                        />
                        <span>
                          <span className="block font-medium text-[#f0dfcf]">Enable Tile ecology driver</span>
                          <span className="mt-0.5 block text-[#ad866a]">Independent of the Leniaish layer.</span>
                        </span>
                      </label>
                      <label className="flex items-start gap-2 rounded border border-[#62412e] bg-[#1b1512] p-2 text-[10px] text-[#e2c6ae]">
                        <input
                          type="checkbox"
                          checked={showCollatzField}
                          onChange={event => toggleCollatzField(event.target.checked)}
                          data-testid="toggle-automata-collatz-field"
                        />
                        <span>
                          <span className="block font-medium text-[#f0dfcf]">Show Tile ecology overlay</span>
                          <span className="mt-0.5 block text-[#ad866a]">Standalone Collatz mode always shows its field.</span>
                        </span>
                      </label>
                    </div>
                    <div className="space-y-3">
                      {COLLATZ_CONTROL_FIELDS.map(field => (
                        <label key={field.key} className="block text-xs text-[#e2c6ae]">
                          <span className="flex items-center justify-between gap-2">
                            <span>{field.label}</span>
                            <span className="font-mono text-[#ffd0a8]">
                              {field.format(collatzParams[field.key])}
                            </span>
                          </span>
                          <span className="mt-0.5 block text-[10px] text-[#ad866a]">{field.hint}</span>
                          <input
                            className="mt-1 w-full accent-[#e89a5c]"
                            type="range"
                            min={field.min}
                            max={field.max}
                            step={field.step}
                            value={collatzParams[field.key]}
                            onChange={event => updateCollatzParam(field.key, Number(event.target.value))}
                            data-testid={`slider-automata-collatz-${field.key}`}
                          />
                        </label>
                      ))}
                    </div>
                    <div className="flex items-center justify-between gap-3 border-t border-[#62412e] pt-3">
                      <p className="text-[10px] leading-4 text-[#ad866a]">
                        Orbits start at 2–{Math.round(collatzParams.seedLimit)} and stop at 1 or the step cap.
                      </p>
                      <button
                        type="button"
                        className="shrink-0 rounded border border-[#62412e] px-2 py-1.5 text-[10px] text-[#e2c6ae] hover:bg-[#302017]"
                        onClick={restoreCollatzDefaults}
                        data-testid="button-automata-collatz-reset"
                      >
                        Reset
                      </button>
                    </div>
                  </div>
                )}
              </section>

             <section className="border border-[#303731] bg-[#111512] p-4">
              <h2 className="mb-1 text-sm font-semibold text-[#f0eee5]">Simulation resolution</h2>
              <p className="mb-3 text-[11px] leading-4 text-[#7f8a83]">
                 Format changes both the canvas and the toroidal simulation grid. Changing either setting resets the seed.
              </p>
               <div className="mb-3 grid grid-cols-2 gap-2" role="group" aria-label="Simulation format">
                 {(["hdtv", "square"] as const).map(format => (
                   <button
                     key={format}
                     type="button"
                     className={`rounded border px-2 py-2 text-xs transition-colors ${
                       simulationSize.format === format
                         ? "border-[#d7d2c3] bg-[#d7d2c3] text-[#101411]"
                         : "border-[#445047] bg-[#1a211d] text-[#c7cec8] hover:bg-[#263128]"
                     }`}
                     onClick={() => changeSimulationFormat(format)}
                     aria-pressed={simulationSize.format === format}
                     data-testid={`button-automata-format-${format}`}
                   >
                     {format === "hdtv" ? "HDTV 16:9" : "Square 1:1"}
                   </button>
                 ))}
               </div>
              <div className="grid grid-cols-3 gap-2" role="group" aria-label="Simulation resolution">
                 {(simulationSize.format === "square" ? SQUARE_PRESETS : HDTV_PRESETS).map(preset => (
                  <button
                    key={preset.label}
                    className={`rounded border px-2 py-2 font-mono text-[11px] transition-colors ${
                       simulationSize.width === preset.width && simulationSize.height === preset.height
                        ? "border-[#d7d2c3] bg-[#d7d2c3] text-[#101411]"
                        : "border-[#445047] bg-[#1a211d] text-[#c7cec8] hover:bg-[#263128]"
                    }`}
                    onClick={() => changeSimulationSize(preset)}
                     aria-pressed={simulationSize.width === preset.width && simulationSize.height === preset.height}
                     data-testid={`button-automata-resolution-${preset.width}-${preset.height}`}
                  >
                    {preset.label}
                  </button>
                ))}
              </div>
            </section>

             {simulationMode === "pure-lenia" && (
               <section className="border border-[#7d69ff]/70 bg-[#12101f] p-4" data-testid="panel-automata-pure-lenia">
                 <div className="mb-1 flex items-center justify-between gap-3">
                   <h2 className="text-sm font-semibold tracking-[0.12em] text-[#f0eee5]">PURE LENIA</h2>
                   <span className="rounded border border-[#9a8cff]/60 px-1.5 py-0.5 font-mono text-[9px] uppercase tracking-widest text-[#c9c2ff]">
                     {pureLeniaPreset}
                   </span>
                 </div>
                 <p className="mb-3 text-[11px] leading-4 text-[#9890b8]">
                   One continuous toroidal field. No tile species, bonds, activity rules, or particle layer are involved.
                 </p>
                  <label className="mb-3 block">
                    <span className="mb-1 block text-[10px] uppercase tracking-[0.16em] text-[#b8aeff]">Starting form</span>
                    <select
                      value={photoSeedActive ? "photo" : pureLeniaSeedProfile}
                      onChange={event => {
                        if (event.target.value === "photo") {
                          try {
                            photoSeedActiveRef.current = true;
                            setPhotoSeedActive(true);
                            setPureLeniaColorMode("photo");
                            const initialField = getActivePhotoSeed(simulationSizeRef.current);
                            if (!initialField) throw new Error("Import a photo before selecting this seed.");
                            resetPureLenia(
                              seedRef.current,
                              simulationSizeRef.current,
                              pureLeniaParams,
                              pureLeniaSeedProfile,
                              initialField,
                            );
                          } catch (error) {
                            photoSeedActiveRef.current = false;
                            setPhotoSeedActive(false);
                            setPureLeniaPhotoStatus(
                              error instanceof Error ? error.message : "The photo seed could not be prepared.",
                            );
                          }
                          return;
                        }
                        const profile = event.target.value as PureLeniaSeedProfile;
                        photoSeedActiveRef.current = false;
                        setPhotoSeedActive(false);
                        setPureLeniaSeedProfile(profile);
                        resetPureLenia(seedRef.current, simulationSizeRef.current, pureLeniaParams, profile);
                      }}
                      className="w-full rounded border border-[#514b72] bg-[#19152b] px-2 py-2 text-[10px] text-[#eeeaff] outline-none focus:border-[#b8aeff]"
                      data-testid="select-automata-pure-lenia-seed-profile"
                    >
                      <option value="random">Random field blobs</option>
                      <option value="nursery">Asymmetric creature nursery</option>
                      <option value="photo" disabled={!pureLeniaPhotoName}>Imported photo seed</option>
                    </select>
                    <span className="mt-1 block text-[9px] leading-4 text-[#8981a7]">
                      {photoSeedActive
                        ? "The full-resolution image is sampled into the selected grid; the simulation remains a single toroidal scalar field."
                        : "The nursery begins with one lopsided body and lobes, giving the rules a coherent form to develop."}
                    </span>
                  </label>
                  <div className="mb-3">
                    <div className="mb-1 flex items-center justify-between gap-2">
                      <label htmlFor="pure-lenia-photo-detail" className="text-[10px] text-[#cbc6df]">
                        Photo line detail
                      </label>
                      <span className="font-mono text-[10px] text-[#e2ddff]">{photoDetailBoost}%</span>
                    </div>
                    <input
                      id="pure-lenia-photo-detail"
                      type="range"
                      min={0}
                      max={100}
                      step={1}
                      value={photoDetailBoost}
                      disabled={!pureLeniaPhotoName}
                      onChange={event => updatePhotoDetailBoost(Number(event.target.value))}
                      className="w-full accent-[#b8aeff] disabled:cursor-not-allowed disabled:opacity-40"
                      aria-label="Photo line detail"
                      data-testid="slider-automata-pure-lenia-photo-detail"
                    />
                    <p className="mt-1 text-[9px] leading-4 text-[#8981a7]">
                      Blends average brightness with within-cell contrast to help narrow lines survive at 160 × 90.
                    </p>
                    <div className="mt-2 flex items-center justify-between gap-2">
                      <span className="min-w-0 truncate text-[9px] text-[#8981a7]">
                        {pureLeniaPhotoName || "No imported photo"}
                      </span>
                      <button
                        type="button"
                        onClick={clearPureLeniaPhoto}
                        disabled={!pureLeniaPhotoName}
                        className="shrink-0 rounded border border-[#514b72] px-2 py-1 text-[9px] text-[#c9c2ff] hover:bg-[#28233e] disabled:cursor-not-allowed disabled:opacity-40"
                        data-testid="button-automata-clear-photo"
                      >
                        Clear photo
                      </button>
                    </div>
                    {pureLeniaPhotoStatus && (
                      <p className="mt-1 text-[9px] leading-4 text-[#b8aeff]" aria-live="polite">
                        {pureLeniaPhotoStatus}
                      </p>
                    )}
                  </div>
                 <div className="border-t border-[#403a63] pt-3">
                   <div className="mb-2 flex items-center justify-between gap-2">
                     <p className="text-[10px] uppercase tracking-[0.16em] text-[#b8aeff]">Graphic color logic</p>
                     <span className="font-mono text-[9px] text-[#8981a7]">{pureLeniaPaletteSize} colors</span>
                   </div>
                   <div className="grid gap-2">
                     {PURE_LENIA_COLOR_MODES.map(mode => (
                       <button
                         key={mode.value}
                         type="button"
                         className={`rounded border px-2 py-2 text-left transition-colors ${
                           pureLeniaColorMode === mode.value
                             ? "border-[#b8aeff] bg-[#2b2550] text-[#f0edff]"
                             : "border-[#514b72] bg-[#19152b] text-[#b9b2d4] hover:bg-[#28233e]"
                         } disabled:cursor-not-allowed disabled:opacity-40`}
                         disabled={mode.value === "photo" && !pureLeniaPhotoName}
                         onClick={() => {
                           if (mode.value === "photo" && !pureLeniaPhotoName) return;
                           setPureLeniaColorMode(mode.value);
                           renderDirtyRef.current = true;
                         }}
                         aria-pressed={pureLeniaColorMode === mode.value}
                         title={mode.description}
                         data-testid={`button-automata-pure-lenia-color-${mode.value}`}
                       >
                         <span className="block text-[10px] font-medium">{mode.label}</span>
                         <span className="mt-0.5 block text-[9px] opacity-75">{mode.description}</span>
                       </button>
                     ))}
                   </div>
                    <label className="mt-3 block">
                      <span className="mb-1 block text-[10px] text-[#cbc6df]">Color palette</span>
                      <select
                        value={pureLeniaPaletteName}
                        disabled={pureLeniaColorMode === "photo"}
                        onChange={event => {
                          setPureLeniaPaletteName(event.target.value as PureLeniaPaletteName);
                          renderDirtyRef.current = true;
                        }}
                        className="w-full rounded border border-[#514b72] bg-[#19152b] px-2 py-2 text-[10px] text-[#eeeaff] outline-none focus:border-[#b8aeff] disabled:cursor-not-allowed disabled:opacity-40"
                        data-testid="select-automata-pure-lenia-palette"
                      >
                        {PURE_LENIA_PALETTES.map(palette => (
                          <option key={palette.value} value={palette.value}>
                            {palette.label}
                          </option>
                        ))}
                      </select>
                      <span className="mt-1 block text-[9px] leading-4 text-[#8981a7]">
                        {activePureLeniaPalette.description}
                      </span>
                    </label>
                   <div className="mt-3">
                     <div className="mb-2 flex items-center justify-between">
                       <span className="text-[10px] text-[#cbc6df]">Palette steps</span>
                       <span className="font-mono text-[10px] text-[#e2ddff]">{pureLeniaPaletteSize}</span>
                     </div>
                     <div className="grid grid-cols-6 gap-1" role="group" aria-label="Pure LENIA palette size">
                       {PURE_LENIA_PALETTE_SIZES.map(size => (
                         <button
                           key={size}
                           type="button"
                           className={`rounded border px-1 py-1.5 font-mono text-[10px] ${
                             pureLeniaPaletteSize === size
                               ? "border-[#b8aeff] bg-[#b8aeff] text-[#151126]"
                               : "border-[#514b72] bg-[#19152b] text-[#b9b2d4] hover:bg-[#28233e]"
                           } disabled:cursor-not-allowed disabled:opacity-40`}
                           disabled={pureLeniaColorMode === "photo"}
                           onClick={() => {
                             setPureLeniaPaletteSize(size);
                             renderDirtyRef.current = true;
                           }}
                           aria-pressed={pureLeniaPaletteSize === size}
                           data-testid={`button-automata-pure-lenia-palette-${size}`}
                         >
                           {size}
                         </button>
                       ))}
                     </div>
                   </div>
                   <div className="mt-3 flex h-3 overflow-hidden rounded-sm border border-[#514b72]">
                     {Array.from({ length: pureLeniaPaletteSize }, (_, index) => {
                       const paletteIndex = Math.round(
                          index * (activePureLeniaPalette.colors.length - 1) / Math.max(1, pureLeniaPaletteSize - 1),
                       );
                       return (
                         <span
                           key={index}
                           className="min-w-0 flex-1"
                            style={{ backgroundColor: activePureLeniaPalette.colors[paletteIndex] }}
                         />
                       );
                     })}
                   </div>
                   <p className="mt-2 text-[9px] leading-4 text-[#8981a7]">
                     Rule response is based on the same neighborhood potential used to evolve the field; level and slope modes are display-only alternatives.
                   </p>
                 </div>
                 <div className="grid grid-cols-2 gap-2">
                   {PURE_LENIA_PRESETS.map(preset => (
                     <button
                       key={preset.name}
                       type="button"
                       className={`rounded border px-2 py-2 text-left text-[10px] transition-colors ${
                         pureLeniaPreset === preset.name
                           ? "border-[#b8aeff] bg-[#2b2550] text-[#f0edff]"
                           : "border-[#514b72] bg-[#19152b] text-[#b9b2d4] hover:bg-[#28233e]"
                       }`}
                       onClick={() => applyPureLeniaPreset(preset)}
                       aria-pressed={pureLeniaPreset === preset.name}
                       title={preset.description}
                       data-testid={`button-automata-pure-lenia-preset-${preset.name.toLowerCase().replace(/\s+/g, "-")}`}
                     >
                       {preset.name}
                     </button>
                   ))}
                 </div>
                 <p className="mt-2 text-[10px] leading-4 text-[#8981a7]">
                   {PURE_LENIA_PRESETS.find(preset => preset.name === pureLeniaPreset)?.description ??
                     "Custom values are active. Adjust the six field rules below."}
                 </p>
                 <div className="mt-4 space-y-3 border-t border-[#403a63] pt-4">
                   {PURE_LENIA_CONTROL_FIELDS.map(field => (
                     <label key={field.key} className="block text-xs text-[#cbc6df]">
                       <span className="flex items-center justify-between gap-2">
                         <span>{field.label}</span>
                         <span className="font-mono text-[#e2ddff]">{field.format(pureLeniaParams[field.key])}</span>
                       </span>
                       <span className="mt-0.5 block text-[10px] text-[#8981a7]">{field.hint}</span>
                       <input
                         className="mt-1 w-full accent-[#9a8cff]"
                         type="range"
                         min={field.min}
                         max={field.max}
                         step={field.step}
                         value={pureLeniaParams[field.key]}
                         onChange={event => updatePureLeniaParam(field.key, Number(event.target.value))}
                         data-testid={`slider-automata-pure-lenia-${field.key}`}
                       />
                     </label>
                   ))}
                 </div>
                 <div className="mt-4 grid grid-cols-2 gap-2 border-t border-[#2f2a4c] pt-4 text-[10px]">
                   <span className="rounded border border-[#514b72] bg-[#19152b] px-2 py-2 text-[#b9b2d4]">
                     Mean <strong className="float-right font-mono text-[#e2ddff]">{pureLeniaMean.toFixed(3)}</strong>
                   </span>
                   <span className="rounded border border-[#514b72] bg-[#19152b] px-2 py-2 text-[#b9b2d4]">
                     Peak <strong className="float-right font-mono text-[#e2ddff]">{pureLeniaPeak.toFixed(3)}</strong>
                   </span>
                 </div>
                 <button
                   type="button"
                   className="mt-3 w-full rounded border border-[#514b72] px-2 py-1.5 text-[10px] text-[#cbc6df] hover:bg-[#28233e]"
                   onClick={restorePureLeniaDefaults}
                   data-testid="button-automata-pure-lenia-reset-rules"
                 >
                   Reset pure LENIA rules
                 </button>
               </section>
             )}

             {simulationMode === "ecology" && (
               <>
             <section className="border border-[#303731] bg-[#111512] p-4">
               <div className="mb-1 flex items-center justify-between gap-3">
                  <h2 className="text-sm font-semibold text-[#f0eee5]">Emergent behavior</h2>
                  <span className="rounded border border-[#8dff2e]/60 px-1.5 py-0.5 font-mono text-[9px] uppercase tracking-widest text-[#b8ff62]">
                    trail + macro · new
                  </span>
               </div>
               <p className="mb-3 text-[11px] leading-4 text-[#7f8a83]">
                  These are the main pattern controls: pulse networks, persistent trails, directional continuation, macro clusters, mutation, and Hologram succession. The neon-green controls are the new trail ecology layer.
               </p>
               <div className="space-y-3">
                 {ECOLOGY_CONTROL_FIELDS.map(field => {
                    const isTrailControl = TRAIL_ECOLOGY_KEYS.has(field.key);
                   const controlValue = field.key === "decay"
                     ? 1 - ecologyParams.decay
                     : ecologyParams[field.key];
                   return (
                      <label
                        key={field.key}
                        className={`block text-xs ${
                          isTrailControl
                            ? "rounded border border-[#8dff2e]/40 bg-[#10190d] p-2 text-[#c9ff83]"
                            : "text-[#b7c0ba]"
                        }`}
                      >
                       <span className="flex items-center justify-between gap-2">
                          <span className="flex items-center gap-2">
                            <span>{field.label}</span>
                            {isTrailControl && (
                              <span className="rounded border border-[#8dff2e]/60 px-1 py-0.5 font-mono text-[8px] uppercase tracking-widest text-[#b8ff62]">
                                new
                              </span>
                            )}
                          </span>
                          <span className={`font-mono ${isTrailControl ? "text-[#b8ff62]" : "text-[#e1dfd5]"}`}>
                            {field.format(controlValue)}
                          </span>
                       </span>
                        <span className={`mt-0.5 block text-[10px] ${isTrailControl ? "text-[#9fc878]" : "text-[#78847b]"}`}>
                          {field.hint}
                        </span>
                       <input
                          className={`mt-1 w-full ${isTrailControl ? "accent-[#b8ff62]" : "accent-[#d7d2c3]"}`}
                         type="range"
                         min={field.min}
                         max={field.max}
                         step={field.step}
                         value={controlValue}
                         onChange={event => updateEcologyParam(field.key, Number(event.target.value))}
                         data-testid={`slider-automata-ecology-${field.key}`}
                       />
                     </label>
                   );
                 })}
               </div>
                <label className="mt-4 flex items-center gap-2 border-t border-[#8dff2e]/35 pt-3 text-xs text-[#c9ff83]">
                  <input
                    type="checkbox"
                    checked={showMacroField}
                    onChange={event => setShowMacroField(event.target.checked)}
                    data-testid="toggle-automata-macro-field"
                  />
                  <span>Show regional trail field</span>
                  <span className="rounded border border-[#8dff2e]/60 px-1 py-0.5 font-mono text-[8px] uppercase tracking-widest text-[#b8ff62]">
                    new
                  </span>
                </label>
                <p className="mt-2 text-[10px] leading-4 text-[#9fc878]">
                  The field is simulation state when hidden and a subtle broad tint when shown.
                </p>
             </section>

              <section className={`border p-4 ${
                leniaishOpen
                  ? "border-[#7d69ff]/70 bg-[#12101f]"
                  : "border-[#303731] bg-[#111512]"
              }`}>
                <div className="grid grid-cols-1 gap-2">
                  <button
                    type="button"
                    className={`flex min-h-10 w-full items-center justify-between gap-2 rounded border px-2 py-2 text-left ${
                      leniaishOpen
                        ? "border-[#7d69ff]/80 bg-[#272042]"
                        : "border-[#403a63] bg-[#171425] hover:bg-[#211c35]"
                    }`}
                    onClick={() => setLeniaishOpen(value => !value)}
                    aria-expanded={leniaishOpen}
                    data-testid="button-automata-leniaish"
                  >
                    <span className="flex items-center gap-1.5">
                      <span className="text-[11px] font-semibold tracking-[0.1em] text-[#f0eee5]">LENIAISH</span>
                      <span className="rounded border border-[#7d69ff]/70 px-1 py-0.5 font-mono text-[8px] uppercase tracking-widest text-[#b8aeff]">
                        phase 2
                      </span>
                    </span>
                    <ChevronDown
                      size={14}
                      className={`shrink-0 text-[#b8aeff] transition-transform ${leniaishOpen ? "rotate-180" : ""}`}
                      aria-hidden="true"
                    />
                  </button>
                </div>
                <div className="mt-2 text-[10px] leading-4 text-[#9890b8]">
                  A hybrid continuous field beneath the nine tile species, with ring sensing and directional transport.
                </div>

                {leniaishOpen && (
                  <div className="mt-4 space-y-4 border-t border-[#403a63] pt-4" data-testid="panel-automata-leniaish">
                     <div className="space-y-3">
                       <div className="flex items-center justify-between gap-3">
                         <div>
                           <p className="text-[10px] uppercase tracking-[0.16em] text-[#b8aeff]">Starting behavior</p>
                           <p className="mt-1 text-[10px] leading-4 text-[#8981a7]">
                             Curated ranges are tuned for visible activity instead of immediate washout or runaway saturation.
                           </p>
                         </div>
                         <span className="rounded border border-[#9a8cff]/60 px-1.5 py-0.5 font-mono text-[9px] uppercase tracking-widest text-[#c9c2ff]">
                           {leniaishPreset}
                         </span>
                       </div>
                       <div className="grid grid-cols-2 gap-2">
                         {LENIAISH_PRESETS.map(preset => (
                           <button
                             key={preset.name}
                             type="button"
                             className={`rounded border px-2 py-2 text-left text-[10px] transition-colors ${
                               leniaishPreset === preset.name
                                 ? "border-[#b8aeff] bg-[#2b2550] text-[#f0edff]"
                                 : "border-[#514b72] bg-[#19152b] text-[#b9b2d4] hover:bg-[#28233e]"
                             }`}
                             onClick={() => applyLeniaishPreset(preset)}
                             aria-pressed={leniaishPreset === preset.name}
                             data-testid={`button-automata-leniaish-preset-${preset.name.toLowerCase().replace(/\s+/g, "-")}`}
                           >
                             {preset.name}
                           </button>
                         ))}
                       </div>
                       <p className="text-[10px] leading-4 text-[#8981a7]">
                         {LENIAISH_PRESETS.find(preset => preset.name === leniaishPreset)?.description ??
                           "Custom values are active. Adjust the sliders below to explore."}
                       </p>
                       <div className="grid gap-2 sm:grid-cols-2">
                         <label className="flex items-start gap-2 rounded border border-[#514b72] bg-[#19152b] p-2 text-[10px] text-[#cbc6df]">
                           <input
                             type="checkbox"
                             checked={leniaishEnabled}
                             onChange={event => toggleLeniaish(event.target.checked)}
                             data-testid="toggle-automata-leniaish-enabled"
                           />
                           <span>
                             <span className="block font-medium text-[#eeeaff]">Enable Leniaish layer</span>
                             <span className="mt-0.5 block text-[#8981a7]">Couple the continuous field to activity and transport.</span>
                           </span>
                         </label>
                         <label className="flex items-start gap-2 rounded border border-[#514b72] bg-[#19152b] p-2 text-[10px] text-[#cbc6df]">
                           <input
                             type="checkbox"
                             checked={showLeniaField}
                             onChange={event => toggleLeniaField(event.target.checked)}
                             data-testid="toggle-automata-leniaish-field"
                           />
                           <span>
                             <span className="block font-medium text-[#eeeaff]">Show field tint</span>
                             <span className="mt-0.5 block text-[#8981a7]">Overlay the live field in Color Field view.</span>
                           </span>
                         </label>
                       </div>
                     </div>

                    <div>
                      <div className="mb-2 flex items-center justify-between">
                        <p className="text-[10px] uppercase tracking-[0.16em] text-[#b8aeff]">Kernel field</p>
                        <span className="font-mono text-[9px] text-[#77708f]">weighted sensing</span>
                      </div>
                      <div className="space-y-3">
                        {LENIAISH_CONTROL_FIELDS.filter(field => field.group === "kernel").map(field => (
                          <label key={field.key} className="block text-xs text-[#cbc6df]">
                            <span className="flex items-center justify-between gap-2">
                              <span>{field.label}</span>
                              <span className="font-mono text-[#e2ddff]">{field.format(leniaishParams[field.key])}</span>
                            </span>
                            <span className="mt-0.5 block text-[10px] text-[#8981a7]">{field.hint}</span>
                            <input
                              className="mt-1 w-full accent-[#9a8cff]"
                              type="range"
                              min={field.min}
                              max={field.max}
                              step={field.step}
                              value={leniaishParams[field.key]}
                              onChange={event => updateLeniaishParam(field.key, Number(event.target.value))}
                              data-testid={`slider-automata-leniaish-${field.key}`}
                            />
                          </label>
                        ))}
                      </div>
                    </div>

                    <div className="border-t border-[#2f2a4c] pt-4">
                      <div className="mb-2 flex items-center justify-between">
                        <p className="text-[10px] uppercase tracking-[0.16em] text-[#b8aeff]">Growth response</p>
                        <span className="font-mono text-[9px] text-[#77708f]">preferred band</span>
                      </div>
                      <div className="space-y-3">
                        {LENIAISH_CONTROL_FIELDS.filter(field => field.group === "growth").map(field => (
                          <label key={field.key} className="block text-xs text-[#cbc6df]">
                            <span className="flex items-center justify-between gap-2">
                              <span>{field.label}</span>
                              <span className="font-mono text-[#e2ddff]">{field.format(leniaishParams[field.key])}</span>
                            </span>
                            <span className="mt-0.5 block text-[10px] text-[#8981a7]">{field.hint}</span>
                            <input
                              className="mt-1 w-full accent-[#9a8cff]"
                              type="range"
                              min={field.min}
                              max={field.max}
                              step={field.step}
                              value={leniaishParams[field.key]}
                              onChange={event => updateLeniaishParam(field.key, Number(event.target.value))}
                              data-testid={`slider-automata-leniaish-${field.key}`}
                            />
                          </label>
                        ))}
                      </div>
                    </div>

                    <div className="border-t border-[#2f2a4c] pt-4">
                      <div className="mb-2 flex items-center justify-between">
                        <p className="text-[10px] uppercase tracking-[0.16em] text-[#b8aeff]">Field and flow</p>
                        <span className="font-mono text-[9px] text-[#77708f]">continuous layer</span>
                      </div>
                      <div className="space-y-3">
                        {LENIAISH_CONTROL_FIELDS.filter(field => field.group === "flow").map(field => (
                          <label key={field.key} className="block text-xs text-[#cbc6df]">
                            <span className="flex items-center justify-between gap-2">
                              <span>{field.label}</span>
                              <span className="font-mono text-[#e2ddff]">{field.format(leniaishParams[field.key])}</span>
                            </span>
                            <span className="mt-0.5 block text-[10px] text-[#8981a7]">{field.hint}</span>
                            <input
                              className="mt-1 w-full accent-[#9a8cff]"
                              type="range"
                              min={field.min}
                              max={field.max}
                              step={field.step}
                              value={leniaishParams[field.key]}
                              onChange={event => updateLeniaishParam(field.key, Number(event.target.value))}
                              data-testid={`slider-automata-leniaish-${field.key}`}
                            />
                          </label>
                        ))}
                      </div>
                    </div>

                     <div className="flex items-center justify-between gap-3 border-t border-[#2f2a4c] pt-4">
                       <p className="text-[10px] leading-4 text-[#8981a7]">
                         The field is active underneath the tile ecology. Use Color Field plus the tint checkbox to see its preferred bands; Glyph View keeps the species geometry clear.
                      </p>
                      <button
                        type="button"
                        className="shrink-0 rounded border border-[#514b72] px-2 py-1.5 text-[10px] text-[#cbc6df] hover:bg-[#28233e]"
                        onClick={restoreLeniaishDefaults}
                        data-testid="button-automata-leniaish-reset"
                      >
                        Reset
                      </button>
                    </div>
                  </div>
                )}
              </section>
               </>
              )}

            <section className="border border-[#303731] bg-[#111512] p-4">
              <div className="mb-1 flex items-center justify-between">
                <h2 className="text-sm font-semibold text-[#f0eee5]">Inspection view</h2>
                <span className="font-mono text-xs text-[#e1dfd5]">{viewZoom.toFixed(1)}×</span>
              </div>
              <p className="mb-3 text-[11px] leading-4 text-[#7f8a83]">
                Drag to pan. Pinch or scroll over a detail to zoom around that point; the toroidal edges remain connected.
              </p>
              <label className="block text-xs text-[#b7c0ba]">
                View zoom
                <input
                  className="mt-2 w-full accent-[#d7d2c3]"
                  type="range"
                  min={MIN_VIEW_ZOOM}
                  max={MAX_VIEW_ZOOM}
                  step="0.1"
                  value={viewZoom}
                  onChange={event => {
                    const canvas = canvasRef.current;
                    if (!canvas) return;
                    applyCameraZoom(Number(event.target.value), {
                      x: canvas.getBoundingClientRect().width / 2,
                      y: canvas.getBoundingClientRect().height / 2,
                    });
                  }}
                  aria-label="View zoom"
                  data-testid="slider-automata-view-zoom"
                />
              </label>
              <button
                className="mt-3 w-full rounded border border-[#445047] bg-[#1a211d] px-2 py-2 text-xs text-[#c7cec8] hover:bg-[#263128]"
                onClick={resetCamera}
                data-testid="button-automata-reset-view"
              >
                Reset inspection view
              </button>
            </section>

            <section className="border border-[#303731] bg-[#111512] p-4">
              <div className="mb-3 flex items-center justify-between">
                <h2 className="text-sm font-semibold text-[#f0eee5]">
                  {simulationMode === "pure-collatz" ? "Collatz field" : "Evolution"}
                </h2>
                <span className="font-mono text-[10px] uppercase tracking-widest text-[#78847b]">
                  {simulationMode === "pure-collatz" ? "standalone" : "seeded"}
                </span>
              </div>
              {simulationMode === "pure-collatz" ? (
                <p className="text-[11px] leading-4 text-[#c4a28a]">
                  The orbit field is already running as a standalone visualization. Adjust its settings in the Collatz field panel above; the canvas updates without Tile ecology.
                </p>
              ) : (
                <div className="grid grid-cols-3 gap-2">
                  <button className="flex items-center justify-center gap-1 rounded border border-[#445047] bg-[#1a211d] px-2 py-2 text-xs hover:bg-[#263128]" onClick={stepOnce} data-testid="button-automata-step">
                    <SkipForward size={13} /> Step
                  </button>
                  <button className="flex items-center justify-center gap-1 rounded border border-[#445047] bg-[#1a211d] px-2 py-2 text-xs hover:bg-[#263128]" onClick={() => resetGrid(seedRef.current)} data-testid="button-automata-reset">
                    <RotateCcw size={13} /> Reset
                  </button>
                  <button className="flex items-center justify-center gap-1 rounded border border-[#445047] bg-[#1a211d] px-2 py-2 text-xs hover:bg-[#263128]" onClick={randomize} data-testid="button-automata-randomize">
                    <Shuffle size={13} /> New
                  </button>
                </div>
              )}
               {simulationMode === "ecology" && (
                 <div className="mt-4">
                 <div className="mb-2 flex items-center justify-between">
                   <span className="text-xs text-[#b7c0ba]">Ecology</span>
                   <span className="font-mono text-[10px] text-[#d6b37b]">{ecologyPreset}</span>
                 </div>
                 <div className="grid grid-cols-2 gap-2">
                   {ECOLOGY_PRESETS.map(preset => (
                     <button
                       key={preset.name}
                       type="button"
                       className={`rounded border px-2 py-2 text-[10px] transition-colors ${
                         ecologyPreset === preset.name
                           ? "border-[#d7d2c3] bg-[#d7d2c3] text-[#101411]"
                           : "border-[#445047] bg-[#1a211d] text-[#c7cec8] hover:bg-[#263128]"
                       }`}
                       onClick={() => applyEcologyPreset(preset)}
                       title={preset.description}
                       data-testid={`button-automata-ecology-${preset.name.toLowerCase().replace(/\s+/g, "-")}`}
                     >
                       {preset.name}
                     </button>
                   ))}
                 </div>
                  <label className="mt-3 flex items-center gap-2 rounded border border-[#445047] bg-[#151b17] px-2 py-2 text-xs text-[#c7cec8]">
                    <input
                      type="checkbox"
                      checked={balancedDistributionEnabled}
                      onChange={event => toggleBalancedDistribution(event.target.checked)}
                      data-testid="toggle-automata-balanced-distribution-ecology"
                    />
                    <span>
                      <span className="block font-medium text-[#e8e6dd]">Balanced distribution</span>
                      <span className="mt-0.5 block text-[10px] text-[#7f8a83]">
                        Use the even 12/11% starting mix for the selected ecology.
                      </span>
                    </span>
                  </label>
                 <p className="mt-2 text-[10px] leading-4 text-[#7f8a83]">
                   {ECOLOGY_PRESETS.find(preset => preset.name === ecologyPreset)?.description}
                 </p>
                  <p className="mt-2 text-[10px] leading-4 text-[#68746b]">
                    Choosing an ecology preset starts a fresh seed with the selected distribution.
                  </p>
                 </div>
               )}
              <label className="mt-4 block text-xs text-[#b7c0ba]">
                Seed
                <div className="mt-1 flex gap-2">
                  <input
                    value={seed}
                    onChange={event => setSeed(event.target.value.replace(/\D/g, "").slice(0, 8))}
                    onKeyDown={event => { if (event.key === "Enter") applySeed(); }}
                    className="min-w-0 flex-1 rounded border border-[#3b463e] bg-[#0a0d0b] px-2 py-1.5 font-mono text-xs text-[#e8e6dd] outline-none focus:border-[#bbc5ba]"
                    inputMode="numeric"
                    data-testid="input-automata-seed"
                  />
                  <button onClick={applySeed} className="rounded border border-[#3b463e] px-3 text-xs hover:bg-[#263128]">Apply</button>
                </div>
              </label>
              <label className="mt-3 block text-xs text-[#b7c0ba]">
                Speed <span className="float-right font-mono text-[#e1dfd5]">{speed.toFixed(2)}×{speed >= 6 ? " · turbo" : ""}</span>
                <input className="mt-2 w-full accent-[#d7d2c3]" type="range" min="0.25" max="12" step="0.25" value={speed} onChange={event => setSpeed(Number(event.target.value))} />
              </label>
               {simulationMode === "ecology" && (
                 <>
              <label className="mt-3 flex items-center gap-2 text-xs text-[#b7c0ba]">
                <input type="checkbox" checked={showBonds} onChange={event => setShowBonds(event.target.checked)} />
                Show valid port bonds
              </label>
               <label className="mt-3 flex items-center gap-2 text-xs text-[#b7c0ba]">
                 <input type="checkbox" checked={tileActivityEnabled} onChange={toggleTileActivity} />
                 Propagate tile activity <span className="ml-auto font-mono text-[#d6b37b]">{tileActivityEnabled ? activeTileCount : 0}</span>
               </label>
               <label className="mt-3 flex items-center gap-2 text-xs text-[#b7c0ba]">
                 <input
                   type="checkbox"
                   checked={boundaryMutationEnabled}
                   onChange={event => setBoundaryMutationEnabled(event.target.checked)}
                   data-testid="toggle-automata-boundary-mutation"
                 />
                 Boundary mutation
               </label>
               <label className="mt-3 flex items-center gap-2 text-xs text-[#b7c0ba]">
                 <input
                   type="checkbox"
                   checked={sealedAnomalyEnabled}
                   onChange={event => setSealedAnomalyEnabled(event.target.checked)}
                   data-testid="toggle-automata-sealed-anomaly"
                 />
                 Sealed-cell anomaly
               </label>
               <label className="mt-3 flex items-center gap-2 text-xs text-[#b7c0ba]">
                 <input
                   type="checkbox"
                   checked={globalTakeoverEnabled}
                   onChange={event => setGlobalTakeoverEnabled(event.target.checked)}
                   data-testid="toggle-automata-global-takeover"
                 />
                 Global takeover escape
               </label>
               <p className="mt-2 text-[11px] leading-4 text-[#7f8a83]">
                  Boundary cells, sealed pockets, and high-dominance worlds can each seed an existing species. No particles or extra species are introduced.
               </p>
                 </>
               )}
            </section>

            {simulationMode === "ecology" && (
              <>
            <section className="border border-[#303731] bg-[#111512] p-4">
                <div className="mb-1 flex items-center justify-between gap-3">
                 <h2 className="text-sm font-semibold text-[#f0eee5]">Initial tile distribution</h2>
                  <span className="font-mono text-xs text-[#c9c6bb]">{activeDistribution.reduce((a, b) => a + b, 0)}%</span>
              </div>
                <label className="mb-3 flex items-center gap-2 rounded border border-[#445047] bg-[#151b17] px-2 py-2 text-xs text-[#c7cec8]">
                  <input
                    type="checkbox"
                    checked={balancedDistributionEnabled}
                    onChange={event => toggleBalancedDistribution(event.target.checked)}
                    data-testid="toggle-automata-balanced-distribution"
                  />
                  <span>
                    <span className="block font-medium text-[#e8e6dd]">Balanced distribution</span>
                    <span className="mt-0.5 block text-[10px] text-[#7f8a83]">
                      {balancedDistributionEnabled
                        ? "Using the balanced starting mix; uncheck to restore your manual percentages."
                        : "Use the manual percentages below for the next seed."}
                    </span>
                  </span>
                </label>
              <div className="space-y-2">
                 {activeDistribution.map((value, index) => (
                  <label key={TILE_LABELS[index]} className="grid grid-cols-[86px_minmax(0,1fr)_34px] items-center gap-2 text-[11px]">
                    <span className="truncate text-[#c7cec8]" title={TILE_LABELS[index]}>{TILE_SHORT_LABELS[index]} · {TILE_LABELS[index]}</span>
                     <input type="range" min="0" max="100" step="1" value={value} disabled={balancedDistributionEnabled} onChange={event => updateDistribution(index, Number(event.target.value))} className="w-full accent-[#d7d2c3] disabled:cursor-not-allowed disabled:opacity-40" aria-label={`${TILE_LABELS[index]} initial percentage`} />
                    <span className="text-right font-mono text-[#e3e0d5]">{value}%</span>
                  </label>
                ))}
              </div>
            </section>

            <section className="border border-[#303731] bg-[#111512] p-4">
              <div className="mb-1 flex items-center justify-between gap-3">
                <h2 className="text-sm font-semibold text-[#f0eee5]">Tile personality</h2>
                <button
                  className="shrink-0 rounded border border-[#445047] bg-[#1a211d] px-2 py-1 text-[10px] text-[#c7cec8] hover:bg-[#263128]"
                  onClick={restoreAllTileDefaults}
                  data-testid="button-automata-restore-all-rules"
                >
                  Restore all defaults
                </button>
              </div>
              <p className="mb-3 text-[11px] leading-4 text-[#7f8a83]">
                 Select a species to inspect its glyph and advanced local thresholds. Use Emergent behavior above for the main pulse, trail, cluster, and succession patterns.
              </p>
              <div className="grid grid-cols-3 gap-2" role="listbox" aria-label="Tile species">
                {TILE_LABELS.map((label, kind) => (
                  <button
                    key={label}
                    type="button"
                    className={`flex min-w-0 flex-col items-center rounded border px-1 py-1.5 text-center transition-colors ${
                      selectedTile === kind
                        ? "border-[#d7d2c3] bg-[#d7d2c3] text-[#101411]"
                        : "border-[#354039] bg-[#151b17] text-[#c7cec8] hover:border-[#778278] hover:bg-[#1d261f]"
                    }`}
                    onClick={() => setSelectedTile(kind)}
                    role="option"
                    aria-selected={selectedTile === kind}
                    data-testid={`button-automata-tile-${kind}`}
                  >
                    <TileGlyph kind={kind} palette={derivedTilePalette} colorEnabled={tileColorsEnabled} />
                    <span className="mt-1 w-full truncate text-[10px] font-medium">{label}</span>
                  </button>
                ))}
              </div>

              {(() => {
                const selectedRule = tileRules[selectedTile];
                const ports = Array.from(TILE_PORTS[selectedTile] ?? []);
                return (
                  <div className="mt-4 border-t border-[#2d3730] pt-4">
                    <div className="flex items-start gap-3">
                      <div className="shrink-0 rounded border border-[#3b463e] bg-[#f3f1e9]">
                        <TileGlyph kind={selectedTile} light palette={derivedTilePalette} colorEnabled={tileColorsEnabled} />
                      </div>
                      <div className="min-w-0 flex-1">
                        <div className="flex items-start justify-between gap-2">
                          <div>
                            <h3 className="text-sm font-semibold text-[#f0eee5]">{kindName(selectedTile)}</h3>
                            <p className="mt-1 text-[11px] leading-4 text-[#9da9a0]">{TILE_BEHAVIORS[selectedTile]}</p>
                          </div>
                          <button
                            type="button"
                            className="shrink-0 rounded border border-[#445047] px-2 py-1 text-[10px] text-[#c7cec8] hover:bg-[#263128]"
                            onClick={() => restoreTileDefaults(selectedTile)}
                            data-testid={`button-automata-restore-rules-${selectedTile}`}
                          >
                            Reset tile
                          </button>
                        </div>
                      </div>
                    </div>

                    <div className="mt-4 grid gap-3 sm:grid-cols-2">
                      <div className="rounded border border-[#2d3730] bg-[#0d110e] p-2.5">
                        <p className="text-[10px] uppercase tracking-[0.16em] text-[#7f8a83]">Connection ports</p>
                        <div className="mt-2 flex flex-wrap gap-1">
                          {DIRECTIONS.map(direction => (
                            <span
                              key={direction.port}
                              className={`rounded border px-1.5 py-0.5 font-mono text-[10px] ${
                                ports.includes(direction.port)
                                  ? "border-[#b8c5b9] bg-[#273329] text-[#e8e6dd]"
                                  : "border-[#252c27] text-[#59645b]"
                              }`}
                              title={ports.includes(direction.port) ? "Compatible port" : "No port"}
                            >
                              {direction.port}
                            </span>
                          ))}
                        </div>
                        <p className="mt-2 text-[10px] leading-4 text-[#7f8a83]">
                          {ports.length} of 8 edge/corner ports are available.
                        </p>
                      </div>
                      <div className="rounded border border-[#2d3730] bg-[#0d110e] p-2.5">
                        <p className="text-[10px] uppercase tracking-[0.16em] text-[#7f8a83]">Center geometry</p>
                        <div className="mt-2 space-y-2 text-[11px] leading-4">
                          <p className="text-[#d8ddd7]"><span className="text-[#d6b37b]">Universal center vertex</span> · present on all nine tiles.</p>
                          <p className="text-[#9da9a0]">
                            <span className="text-[#d6b37b]">Center-dot species</span> · {selectedTile === TileKind.Dot
                              ? "this tile uses the larger center mark and no ports."
                              : "only the Center dot tile uses the larger center mark."}
                          </p>
                        </div>
                      </div>
                    </div>

                    <div className="mt-4">
                      <div className="mb-2 flex items-baseline justify-between gap-2">
                        <p className="text-[10px] uppercase tracking-[0.16em] text-[#7f8a83]">Editable rules</p>
                        <p className="text-[10px] text-[#68746b]">Values are clamped to their safe ranges.</p>
                      </div>
                      <div className="space-y-2.5">
                        {TILE_RULE_FIELDS.map(field => (
                          <label key={field.key} className="grid grid-cols-[minmax(0,1fr)_74px] items-center gap-3">
                            <span className="min-w-0">
                              <span className="block text-xs text-[#c7cec8]">{field.label}</span>
                              <span className="block text-[10px] leading-4 text-[#718077]">{field.hint} · {field.min}–{field.max}</span>
                            </span>
                            <span className="relative">
                              <input
                                className="w-full rounded border border-[#3b463e] bg-[#0a0d0b] px-2 py-1.5 text-right font-mono text-xs text-[#e8e6dd] outline-none focus:border-[#bbc5ba]"
                                type="number"
                                min={field.min}
                                max={field.max}
                                step={field.step}
                                value={selectedRule[field.key]}
                                onChange={event => updateTileRule(selectedTile, field.key, Number(event.target.value))}
                                aria-label={`${kindName(selectedTile)} ${field.label}`}
                                data-testid={`input-automata-rule-${selectedTile}-${field.key}`}
                              />
                            </span>
                          </label>
                        ))}
                      </div>
                      <p className="mt-3 text-[10px] leading-4 text-[#68746b]">
                        Current values: {TILE_RULE_FIELDS.map(field => `${field.label.toLowerCase()} ${field.format(selectedRule[field.key])}`).join(" · ")}
                      </p>
                    </div>
                  </div>
                );
              })()}

               <div className="mt-4 border-t border-[#2d3730] pt-4">
                 <div className="flex items-start justify-between gap-3">
                   <div>
                     <p className="text-[10px] uppercase tracking-[0.16em] text-[#7f8a83]">Tile colors</p>
                     <p className="mt-1 text-[10px] leading-4 text-[#68746b]">
                       Choose an independent color for every species. These colors drive Color Field mode and the optional glyph color recipe.
                     </p>
                   </div>
                   <label className="flex shrink-0 items-center gap-2 text-[10px] text-[#c7cec8]">
                     <input
                       type="checkbox"
                       checked={tileColorsEnabled}
                       onChange={event => setTileColorsEnabled(event.target.checked)}
                       data-testid="toggle-automata-tile-colors"
                     />
                     Color recipe
                   </label>
                 </div>
                 <p className="mt-2 text-[10px] leading-4 text-[#68746b]">
                   Turn this off to return to the existing black-and-white tile rendering.
                 </p>
                  <div className="mt-3 grid grid-cols-3 gap-2">
                    {TILE_PALETTE_FIELDS.map(field => (
                      <label key={field.key} className="text-[10px] text-[#b7c0ba]">
                        {field.label}
                        <input
                          className="mt-1 h-8 w-full cursor-pointer rounded border border-[#3b463e] bg-[#0a0d0b]"
                          type="color"
                          value={tilePalette[field.key]}
                          onChange={event => updateTilePalette(field.key, event.target.value)}
                          data-testid={`input-automata-color-${field.testId}`}
                        />
                      </label>
                    ))}
                  </div>
                  <button
                    type="button"
                    className="mt-3 rounded border border-[#445047] px-2 py-2 text-[10px] text-[#c7cec8] hover:bg-[#263128]"
                    onClick={restoreTilePalette}
                    data-testid="button-automata-reset-colors"
                  >
                    Reset tile colors
                  </button>
               </div>
            </section>

            <section className="border border-[#303731] bg-[#111512] p-4">
              <h2 className="mb-1 text-sm font-semibold text-[#f0eee5]">Tile rendering</h2>
                <p className="mb-3 text-[11px] leading-4 text-[#7f8a83]">Use the fast raster field for pattern exploration, or switch to glyph inspection when you need to examine ports, vertices, and bonds.</p>
                <div className="mb-4">
                  <p className="mb-2 text-xs text-[#b7c0ba]">Display mode</p>
                  <div className="grid grid-cols-2 gap-2">
                    {([
                      { value: "glyph", label: "Glyph inspection", hint: "lines + vertices + bonds" },
                      { value: "color", label: "Raster field", hint: "fast pixel view" },
                    ] as const).map(option => (
                      <button
                        key={option.value}
                        type="button"
                        className={`rounded border px-2 py-2 text-left transition-colors ${
                          displayMode === option.value
                            ? option.value === "color"
                              ? "border-[#8dff2e] bg-[#182610] text-[#b8ff62]"
                              : "border-[#d7d2c3] bg-[#2b302b] text-[#f0eee5]"
                            : "border-[#3b463e] bg-[#0d110e] text-[#9da9a0] hover:bg-[#202820]"
                        }`}
                        onClick={() => setDisplayMode(option.value)}
                        data-testid={`button-automata-display-${option.value}`}
                      >
                        <span className="block text-xs font-medium">{option.label}</span>
                        <span className="mt-0.5 block text-[10px] opacity-75">{option.hint}</span>
                      </button>
                    ))}
                  </div>
                </div>
              <label className="block text-xs text-[#b7c0ba]">
                Line width <span className="float-right font-mono text-[#e1dfd5]">{renderSettings.lineWidth.toFixed(2)}</span>
                  <input className="mt-2 w-full accent-[#d7d2c3]" type="range" min="0.1" max="33" step="0.1" value={renderSettings.lineWidth} onChange={event => updateRenderSetting("lineWidth", Number(event.target.value))} data-testid="slider-automata-line-width" />
              </label>
              <label className="mt-3 block text-xs text-[#b7c0ba]">
                Vertex size <span className="float-right font-mono text-[#e1dfd5]">{renderSettings.vertexSize.toFixed(1)}</span>
                <input className="mt-2 w-full accent-[#d7d2c3]" type="range" min="0.1" max="5" step="0.1" value={renderSettings.vertexSize} onChange={event => updateRenderSetting("vertexSize", Number(event.target.value))} />
              </label>
               <label className="mt-3 flex items-center gap-2 text-xs text-[#b7c0ba]">
                 <input
                   type="checkbox"
                   checked={lineScaling}
                   onChange={event => setLineScaling(event.target.checked)}
                   data-testid="toggle-automata-line-scaling"
                 />
                 Line scaling
               </label>
               <p className="mt-2 text-[11px] leading-4 text-[#7f8a83]">
                 When enabled, line widths, port vertices, center vertices, and bond lines enlarge with inspection zoom. When disabled, their screen-pixel width stays fixed.
               </p>
               <label className="mt-3 flex items-center gap-2 text-xs text-[#b7c0ba]">
                 <input type="checkbox" checked={closeTileGaps} onChange={event => setCloseTileGaps(event.target.checked)} />
                 Edge-to-edge tile geometry
               </label>
               <p className="mt-2 text-[11px] leading-4 text-[#7f8a83]">
                 Extend glyphs and port bonds to each cell boundary to remove the sparse white gaps when zoomed.
               </p>
              <div className="mt-4 grid grid-cols-2 gap-3">
                <label className="text-xs text-[#b7c0ba]">Line color<input className="mt-1 h-8 w-full cursor-pointer rounded border border-[#3b463e] bg-[#0a0d0b]" type="color" value={renderSettings.lineColor} onChange={event => updateRenderSetting("lineColor", event.target.value)} /></label>
                <label className="text-xs text-[#b7c0ba]">Vertex color<input className="mt-1 h-8 w-full cursor-pointer rounded border border-[#3b463e] bg-[#0a0d0b]" type="color" value={renderSettings.vertexColor} onChange={event => updateRenderSetting("vertexColor", event.target.value)} /></label>
              </div>
             </section>
               </>
             )}
          </aside>
        </div>
      </div>
    </main>
  );
}


function cloneTileRules(rules: TileRule[]) {
  return rules.map(rule => ({ ...rule }));
}

export const DEFAULT_TILE_RULES: TileRule[] = [
  { growth: 5, starvation: 2, conflict: 2, activity: 0.6, cooldown: 1 },
  { growth: 5, starvation: 1.5, conflict: 2, activity: 0.25, cooldown: 1 },
  { growth: 4, starvation: 1.5, conflict: 2, activity: 0.25, cooldown: 1 },
  { growth: 4, starvation: 1, conflict: 2, activity: 0.25, cooldown: 1 },
  { growth: 4, starvation: 1, conflict: 2, activity: 0.25, cooldown: 1 },
  { growth: 3, starvation: 1, conflict: 2, activity: 0.25, cooldown: 1 },
  { growth: 3, starvation: 1, conflict: 2, activity: 0.25, cooldown: 1 },
  { growth: 2.2, starvation: 0, conflict: 0, activity: 1.8, cooldown: 1 },
  { growth: 6, starvation: 1, conflict: 4, activity: 1.2, cooldown: 1 },
];

const TILE_BEHAVIORS = [
  "The full connector: it can answer on every side and diagonal, but needs strong support to remain complex.",
  "Diagonal crossing: it favors corner bonds and can split into one diagonal when support thins.",
  "Orthogonal crossing: it prefers side bonds and sheds to a horizontal or vertical bar under pressure.",
  "Horizontal bridge: it grows toward a cross when vertical support arrives, otherwise it can collapse to a center dot.",
  "Vertical bridge: it grows toward a cross when horizontal support arrives, otherwise it can collapse to a center dot.",
  "Falling diagonal: it keeps the NW–SE route and can become an X when side support is strong.",
  "Rising diagonal: it keeps the NE–SW route and can become an X when side support is strong.",
  "Seed point: it is the smallest species, but compatible activity can grow it into a supported branch.",
  "Dense scaffold: it exposes every port and rewards broad relationships, but conflict can shed it toward a simpler form.",
] as const;

const TILE_RULE_FIELDS: Array<{
  key: keyof TileRule;
  label: string;
  hint: string;
  min: number;
  max: number;
  step: number;
  format: (value: number) => string;
}> = [
  { key: "growth", label: "Growth support", hint: "support points needed to promote", min: 0, max: 8, step: 0.1, format: value => value.toFixed(1) },
  { key: "starvation", label: "Starvation floor", hint: "support below this sheds structure", min: 0, max: 8, step: 0.1, format: value => value.toFixed(1) },
  { key: "conflict", label: "Conflict tolerance", hint: "conflict points allowed", min: 0, max: 8, step: 0.1, format: value => value.toFixed(1) },
  { key: "activity", label: "Activity chance", hint: "chance to wake without incoming energy", min: 0, max: 20, step: 0.1, format: value => `${value.toFixed(1)}%` },
  { key: "cooldown", label: "Cooldown", hint: "generations before ready", min: 0, max: 8, step: 1, format: value => `${Math.round(value)} gen` },
];

const ECOLOGY_CONTROL_FIELDS: Array<{
  key: keyof EcologyParams;
  label: string;
  hint: string;
  min: number;
  max: number;
  step: number;
  format: (value: number) => string;
}> = [
  { key: "transmission", label: "Pulse network", hint: "energy shared across compatible ports", min: 0.05, max: 0.9, step: 0.01, format: value => value.toFixed(2) },
  { key: "decay", label: "Trail persistence", hint: "how long phase energy remains after a pulse", min: 0.8, max: 0.995, step: 0.005, format: value => `${Math.round(value * 100)}%` },
  { key: "wakeCharge", label: "Pulse strength", hint: "charge created by spontaneous wakes", min: 0.1, max: 1, step: 0.01, format: value => value.toFixed(2) },
  { key: "wakeChance", label: "Pulse source chance", hint: "chance for a tile to start activity", min: 0, max: 0.03, step: 0.001, format: value => `${(value * 100).toFixed(1)}%` },
  { key: "trailReinforcement", label: "Trail reinforcement", hint: "how strongly active tiles refresh used routes", min: 0, max: 1, step: 0.01, format: value => `${Math.round(value * 100)}%` },
  { key: "directionalContinuation", label: "Directional continuation", hint: "how strongly a trail keeps its tile geometry", min: 0, max: 1, step: 0.01, format: value => `${Math.round(value * 100)}%` },
  { key: "macroPersistence", label: "Macro memory", hint: "how slowly regional activity fades", min: 0.8, max: 0.995, step: 0.005, format: value => `${Math.round(value * 100)}%` },
  { key: "macroDiffusion", label: "Macro diffusion", hint: "how broadly regional activity spreads", min: 0, max: 0.8, step: 0.01, format: value => `${Math.round(value * 100)}%` },
  { key: "macroInfluence", label: "Macro influence", hint: "how strongly regional fields shape local growth", min: 0, max: 1, step: 0.01, format: value => `${Math.round(value * 100)}%` },
  { key: "refractory", label: "Trail cooldown", hint: "generations a tile stays recovering", min: 0, max: 8, step: 1, format: value => `${Math.round(value)} gen` },
  { key: "collisionThreshold", label: "Pulse collision", hint: "phase needed before competing waves transform", min: 0.05, max: 0.9, step: 0.01, format: value => value.toFixed(2) },
  { key: "transformChance", label: "Structural mutation", hint: "chance for collisions to create X/Cross forms", min: 0, max: 0.8, step: 0.01, format: value => `${Math.round(value * 100)}%` },
  { key: "clusterCohesion", label: "Cluster cohesion", hint: "how strongly same-species neighborhoods hold together", min: 0, max: 1, step: 0.01, format: value => `${Math.round(value * 100)}%` },
  { key: "dotSpread", label: "Center-dot spread", hint: "chance for charged dot neighborhoods to expand", min: 0, max: 0.8, step: 0.01, format: value => `${Math.round(value * 100)}%` },
  { key: "hologramSpread", label: "Hologram cluster spread", hint: "growth chance once black tiles form a cluster", min: 0, max: 0.8, step: 0.01, format: value => `${Math.round(value * 100)}%` },
  { key: "hologramRecruitment", label: "Hologram recruitment", hint: "chance for one black founder to recruit a neighbor", min: 0, max: 0.8, step: 0.01, format: value => `${Math.round(value * 100)}%` },
  { key: "hologramStability", label: "Hologram founder stability", hint: "protection from isolated black tiles shedding immediately", min: 0, max: 1, step: 0.01, format: value => `${Math.round(value * 100)}%` },
];

const TRAIL_ECOLOGY_KEYS = new Set<keyof EcologyParams>([
  "decay",
  "trailReinforcement",
  "directionalContinuation",
  "macroPersistence",
  "macroDiffusion",
  "macroInfluence",
]);

const PURE_LENIA_CONTROL_FIELDS: Array<{
  key: keyof PureLeniaParams;
  label: string;
  hint: string;
  min: number;
  max: number;
  step: number;
  format: (value: number) => string;
}> = [
  {
    key: "kernelRadius",
    label: "Kernel radius",
    hint: "number of cells sampled around each field cell",
    min: 1,
    max: 16,
    step: 1,
    format: value => `${Math.round(value)} cells`,
  },
  {
    key: "kernelRing",
    label: "Ring position",
    hint: "where the strongest annular influence sits inside the kernel",
    min: 0,
    max: 1,
    step: 0.01,
    format: value => `${Math.round(value * 100)}%`,
  },
  {
    key: "kernelWidth",
    label: "Kernel width",
    hint: "softness of the influence ring",
    min: 0.02,
    max: 0.5,
    step: 0.01,
    format: value => value.toFixed(2),
  },
  {
    key: "growthCenter",
    label: "Growth center",
    hint: "field potential where growth is strongest",
    min: 0,
    max: 1,
    step: 0.01,
    format: value => value.toFixed(2),
  },
  {
    key: "growthWidth",
    label: "Growth width",
    hint: "width of the preferred growth band",
    min: 0.02,
    max: 0.5,
    step: 0.01,
    format: value => value.toFixed(2),
  },
  {
    key: "timeStep",
    label: "Time step",
    hint: "amount of growth applied per generation",
    min: 0.01,
    max: 0.5,
    step: 0.01,
    format: value => value.toFixed(2),
  },
];

const LENIAISH_CONTROL_FIELDS: Array<{
  key: keyof LeniaishParams;
  group: "kernel" | "growth" | "flow";
  label: string;
  hint: string;
  min: number;
  max: number;
  step: number;
  format: (value: number) => string;
}> = [
  {
    key: "kernelRadius",
    group: "kernel",
    label: "Kernel radius",
    hint: "distance over which a tile will sense the continuous field",
    min: 1,
    max: 16,
    step: 1,
    format: value => `${Math.round(value)} cells`,
  },
  {
    key: "kernelRing",
    group: "kernel",
    label: "Ring position",
    hint: "where the strongest annular influence sits inside the kernel",
    min: 0,
    max: 1,
    step: 0.01,
    format: value => `${Math.round(value * 100)}%`,
  },
  {
    key: "kernelWidth",
    group: "kernel",
    label: "Kernel width",
    hint: "softness of the influence ring; narrow values make sharper bands",
    min: 0.02,
    max: 0.5,
    step: 0.01,
    format: value => value.toFixed(2),
  },
  {
    key: "growthCenter",
    group: "growth",
    label: "Growth center",
    hint: "continuous-field potential where a species grows most strongly",
    min: 0,
    max: 1,
    step: 0.01,
    format: value => value.toFixed(2),
  },
  {
    key: "growthWidth",
    group: "growth",
    label: "Growth width",
    hint: "preferred-band width before low or high potential suppresses growth",
    min: 0.02,
    max: 0.5,
    step: 0.01,
    format: value => value.toFixed(2),
  },
  {
    key: "timeStep",
    group: "growth",
    label: "Field time step",
    hint: "amount of continuous growth applied per generation",
    min: 0.01,
    max: 0.5,
    step: 0.01,
    format: value => value.toFixed(2),
  },
  {
    key: "fieldInfluence",
    group: "flow",
    label: "Field influence",
    hint: "how strongly continuous potential can shape the discrete ecology",
    min: 0,
    max: 1,
    step: 0.01,
    format: value => `${Math.round(value * 100)}%`,
  },
  {
    key: "flowConservation",
    group: "flow",
    label: "Flow conservation",
    hint: "how much activity should be transported instead of created or lost",
    min: 0,
    max: 1,
    step: 0.01,
    format: value => `${Math.round(value * 100)}%`,
  },
  {
    key: "flowSpeed",
    group: "flow",
    label: "Flow speed",
    hint: "rate at which activity moves along species-shaped directions",
    min: 0,
    max: 1,
    step: 0.01,
    format: value => `${Math.round(value * 100)}%`,
  },
];
