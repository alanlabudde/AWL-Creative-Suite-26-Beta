import {
  createEvolutionWorkspace,
  evolveGrid,
  makePrng,
  seedLeniaishField,
  seedTileActivity,
  seedTilePhase,
} from "../pages/holographic-automata";
import { buildCollatzField } from "../lib/collatz-field";
import type {
  HolographicWorkerBuffers,
  HolographicWorkerConfig,
  HolographicWorkerMessage,
  HolographicWorkerState,
} from "./holographic-automata-protocol";

const ACTIVITY_ACTIVE = 1;

let config: HolographicWorkerConfig | null = null;
let grid = new Uint8Array();
let activity = new Uint8Array();
let phase = new Float32Array();
let flowMask = new Uint8Array();
let macroField = new Float32Array();
let leniaField = new Float32Array();
let collatzField = new Float32Array();
let random = makePrng(41);
let seed = 41;
let generation = 0;
let playing = false;
let speed = 1;
let timer: ReturnType<typeof setTimeout> | null = null;
let workspace = createEvolutionWorkspace();
const recycledBuffers: HolographicWorkerBuffers[] = [];

const workerScope = globalThis as unknown as {
  onmessage: ((event: MessageEvent<HolographicWorkerMessage>) => void) | null;
  postMessage: (message: HolographicWorkerState, transfer: Transferable[]) => void;
};

function criticalTileCount(currentPhase: Float32Array) {
  let count = 0;
  for (let index = 0; index < currentPhase.length; index += 1) {
    if (currentPhase[index] >= 0.72) count += 1;
  }
  return count;
}

function transferList(buffers: HolographicWorkerBuffers) {
  return Object.values(buffers).map(buffer => buffer.buffer);
}

function takeSnapshotBuffers() {
  const recycled = recycledBuffers.pop();
  if (recycled) return recycled;
  const length = grid.length;
  return {
    grid: new Uint8Array(length),
    activity: new Uint8Array(length),
    phase: new Float32Array(length),
    flowMask: new Uint8Array(length),
    macroField: new Float32Array(length),
    leniaField: new Float32Array(length),
  };
}

function postState() {
  const buffers = takeSnapshotBuffers();
  buffers.grid.set(grid);
  buffers.activity.set(activity);
  buffers.phase.set(phase);
  buffers.flowMask.set(flowMask);
  buffers.macroField.set(macroField);
  buffers.leniaField.set(leniaField);
  workerScope.postMessage(
    {
      type: "state",
      generation,
      activeCount: config?.tileActivityEnabled ? countActiveTiles(activity) : 0,
      criticalTileCount: config?.tileActivityEnabled ? criticalTileCount(phase) : 0,
      buffers,
    },
    transferList(buffers),
  );
}

function countActiveTiles(currentActivity: Uint8Array) {
  let count = 0;
  for (let index = 0; index < currentActivity.length; index += 1) {
    if (currentActivity[index] === ACTIVITY_ACTIVE) count += 1;
  }
  return count;
}

function stopTimer() {
  if (timer !== null) {
    clearTimeout(timer);
    timer = null;
  }
}

function scheduleNextStep() {
  stopTimer();
  if (!playing || !config) return;
  const interval = Math.max(40, 420 / Math.max(0.25, speed));
  timer = setTimeout(() => {
    timer = null;
    evolveOnce();
    scheduleNextStep();
  }, interval);
}

function evolveOnce() {
  if (!config || grid.length === 0) return;
  const currentActivity = config.tileActivityEnabled ? activity : new Uint8Array(grid.length);
  const currentPhase = config.tileActivityEnabled ? phase : new Float32Array(grid.length);
  const result = evolveGrid(
    grid,
    currentActivity,
    currentPhase,
    random,
    config.width,
    config.height,
    config.tileRules,
    config.ecologyParams as Parameters<typeof evolveGrid>[7],
    config.boundaryMutationEnabled,
    config.sealedAnomalyEnabled,
    config.globalTakeoverEnabled,
    config.distribution,
    flowMask,
    macroField,
    leniaField,
    config.leniaishParams as Parameters<typeof evolveGrid>[15],
    config.leniaishEnabled,
    workspace,
    collatzField,
    config.collatzEnabled,
    config.collatzParams,
  );
  grid = result.grid;
  activity = config.tileActivityEnabled ? result.activity : new Uint8Array(result.activity.length);
  phase = config.tileActivityEnabled ? result.phase : new Float32Array(result.phase.length);
  flowMask = config.tileActivityEnabled ? result.flowMask : new Uint8Array(result.flowMask.length);
  macroField = config.tileActivityEnabled ? result.macroField : new Float32Array(result.macroField.length);
  leniaField = config.leniaishEnabled ? result.leniaField : new Float32Array(result.leniaField.length);
  generation += 1;
  postState();
}

function reset(nextSeed: number, nextConfig: HolographicWorkerConfig, buffers: HolographicWorkerBuffers) {
  stopTimer();
  seed = nextSeed;
  random = makePrng(nextSeed);
  config = nextConfig;
  grid = buffers.grid;
  activity = buffers.activity;
  phase = buffers.phase;
  flowMask = buffers.flowMask;
  macroField = buffers.macroField;
  leniaField = buffers.leniaField;
  collatzField = seedCollatzField();
  generation = 0;
  workspace = createEvolutionWorkspace();
  postState();
  scheduleNextStep();
}

function configure(nextConfig: HolographicWorkerConfig) {
  const previousConfig = config;
  const wasLeniaishEnabled = previousConfig?.leniaishEnabled ?? false;
  const wasSize = config
    ? config.width !== nextConfig.width || config.height !== nextConfig.height
    : false;
  const collatzChanged = !previousConfig ||
    previousConfig.collatzEnabled !== nextConfig.collatzEnabled ||
    previousConfig.collatzParams.seedLimit !== nextConfig.collatzParams.seedLimit ||
    previousConfig.collatzParams.maxSteps !== nextConfig.collatzParams.maxSteps ||
    previousConfig.collatzParams.turnWobble !== nextConfig.collatzParams.turnWobble ||
    previousConfig.collatzParams.fieldInfluence !== nextConfig.collatzParams.fieldInfluence;
  config = nextConfig;
  if (collatzChanged || wasSize) collatzField = seedCollatzField();
  if (wasLeniaishEnabled !== nextConfig.leniaishEnabled || wasSize) {
    leniaField = nextConfig.leniaishEnabled
      ? seedLeniaField()
      : new Float32Array(grid.length);
    postState();
  }
}

function seedLeniaField() {
  return seedLeniaishField(activity, phase, macroField);
}

function seedCollatzField() {
  if (!config?.collatzEnabled) return new Float32Array(grid.length);
  return buildCollatzField(config.width, config.height, config.collatzParams);
}

workerScope.onmessage = ({ data }) => {
  switch (data.type) {
    case "init":
    case "reset":
      reset(data.seed, data.config, data.buffers);
      playing = data.playing;
      speed = data.speed;
      scheduleNextStep();
      return;
    case "configure":
      configure(data.config);
      return;
    case "set-running":
      playing = data.playing;
      speed = data.speed;
      scheduleNextStep();
      return;
    case "step":
      evolveOnce();
      return;
    case "set-activity":
      if (!config) return;
      config = { ...config, tileActivityEnabled: data.enabled };
      if (data.enabled) {
        activity = seedTileActivity(grid, data.seed + generation, config.tileRules);
        phase = seedTilePhase(grid, data.seed + generation, config.tileRules);
        flowMask = new Uint8Array(grid.length);
        macroField = new Float32Array(grid.length);
        leniaField = config.leniaishEnabled ? seedLeniaField() : new Float32Array(grid.length);
      } else {
        activity = new Uint8Array(grid.length);
        phase = new Float32Array(grid.length);
        flowMask = new Uint8Array(grid.length);
        macroField = new Float32Array(grid.length);
        leniaField = new Float32Array(grid.length);
      }
      postState();
      return;
    case "reseed-lenia":
      if (!config) return;
      leniaField = config.leniaishEnabled ? seedLeniaField() : new Float32Array(grid.length);
      postState();
      return;
    case "recycle":
      recycledBuffers.push(data.buffers);
      return;
  }
};