import {
  createPureLeniaWorkspace,
  analyzePureLeniaField,
  fieldMean,
  fieldPeak,
  seedPureLeniaField,
  stepPureLenia,
  type PureLeniaWorkspace,
} from "@/lib/pure-lenia";
import type {
  PureLeniaWorkerConfig,
  PureLeniaWorkerMessage,
  PureLeniaWorkerState,
} from "./pure-lenia-protocol";

let config: PureLeniaWorkerConfig | null = null;
let field = new Float32Array();
let workspace: PureLeniaWorkspace = createPureLeniaWorkspace(0);
let generation = 0;
let playing = false;
let speed = 1;
let seed = 41;
let timer: ReturnType<typeof setTimeout> | null = null;
const recycledFields: Float32Array[] = [];
const recycledPotentials: Float32Array[] = [];
const recycledGrowth: Float32Array[] = [];

const workerScope = globalThis as unknown as {
  onmessage: ((event: MessageEvent<PureLeniaWorkerMessage>) => void) | null;
  postMessage: (message: PureLeniaWorkerState, transfer: Transferable[]) => void;
};

function stopTimer() {
  if (timer !== null) {
    clearTimeout(timer);
    timer = null;
  }
}

function takeSnapshot() {
  const recycled = recycledFields.pop();
  return recycled && recycled.length === field.length
    ? recycled
    : new Float32Array(field.length);
}

function takeRecycled(bufferPool: Float32Array[], length: number) {
  const recycled = bufferPool.pop();
  return recycled && recycled.length === length
    ? recycled
    : new Float32Array(length);
}

function postState() {
  const snapshot = takeSnapshot();
  const potentialSnapshot = takeRecycled(recycledPotentials, field.length);
  const growthSnapshot = takeRecycled(recycledGrowth, field.length);
  snapshot.set(field);
  potentialSnapshot.set(workspace.potentialField);
  growthSnapshot.set(workspace.growthField);
  workerScope.postMessage(
    {
      type: "state",
      generation,
      steps: generation,
      mean: fieldMean(field),
      peak: fieldPeak(field),
      field: snapshot,
      potential: potentialSnapshot,
      growth: growthSnapshot,
    },
    [snapshot.buffer, potentialSnapshot.buffer, growthSnapshot.buffer],
  );
}

function evolveOnce() {
  if (!config || field.length === 0) return;
  stepPureLenia(field, config.width, config.height, config.params, workspace);
  generation += 1;
}

function scheduleNextStep() {
  stopTimer();
  if (!playing || !config) return;
  const interval = Math.max(50, 180 / Math.max(0.25, speed));
  const stepsPerTick = Math.max(1, Math.round(speed));
  timer = setTimeout(() => {
    timer = null;
    for (let step = 0; step < stepsPerTick; step += 1) evolveOnce();
    postState();
    scheduleNextStep();
  }, interval);
}

function reset(
  nextSeed: number,
  nextConfig: PureLeniaWorkerConfig,
  initialField?: Float32Array,
) {
  stopTimer();
  seed = nextSeed;
  config = nextConfig;
  const expectedLength = config.width * config.height;
  field = initialField?.length === expectedLength
    ? initialField
    : seedPureLeniaField(config.width, config.height, seed, config.seedProfile);
  workspace = createPureLeniaWorkspace(field.length);
  analyzePureLeniaField(field, config.width, config.height, config.params, workspace);
  generation = 0;
  postState();
  scheduleNextStep();
}

workerScope.onmessage = ({ data }) => {
  switch (data.type) {
    case "init":
    case "reset":
      playing = data.playing;
      speed = data.speed;
      reset(data.seed, data.config, data.initialField);
      return;
    case "configure":
      config = data.config;
      return;
    case "set-running":
      playing = data.playing;
      speed = data.speed;
      scheduleNextStep();
      return;
    case "step":
      evolveOnce();
      postState();
      return;
    case "recycle":
      recycledFields.push(data.field);
      recycledPotentials.push(data.potential);
      recycledGrowth.push(data.growth);
      return;
  }
};