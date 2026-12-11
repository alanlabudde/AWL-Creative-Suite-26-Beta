/**
 * Toroidal, multi-scale Laplacian display layer.
 *
 * This module deliberately owns only a derived field and a small rendered
 * canvas. It never writes to the harmonograph or Physarum state.
 */

export interface LaplacianConfig {
  width: number;
  height: number;
  smoothingStrength: number;
  stepsPerSecond: number;
  maxSteps: number;
  opacity: number;
}

export interface LaplacianState {
  width: number;
  height: number;
  source: Float32Array;
  colorSource: Float32Array;
  field: Float32Array;
  nextField: Float32Array;
  scale: number;
  step: number;
  history: Uint8Array[];
  historySteps: number[];
  animationAccumulator: number;
  running: boolean;
  seeded: boolean;
  sourceKind: 'canvas' | 'image';
}

const CHANNELS = 4;
const CHECKPOINT_INTERVAL = 32;
const MAX_HISTORY = 40;
const BLOB_PALETTE = [
  [0.055, 0.08, 0.20],
  [0.10, 0.38, 0.65],
  [0.16, 0.68, 0.65],
  [0.82, 0.66, 0.30],
  [0.80, 0.25, 0.28],
] as const;

function clamp(value: number, min: number, max: number): number {
  return Math.max(min, Math.min(max, value));
}

function indexAt(x: number, y: number, width: number): number {
  return (y * width + x) * CHANNELS;
}

export function createLaplacianState(config: LaplacianConfig): LaplacianState {
  const width = Math.max(8, Math.floor(config.width));
  const height = Math.max(8, Math.floor(config.height));
  const length = width * height;
  return {
    width,
    height,
    source: new Float32Array(length),
    colorSource: new Float32Array(width * height * CHANNELS),
    field: new Float32Array(length),
    nextField: new Float32Array(length),
    scale: 0,
    step: 0,
    history: [],
    historySteps: [],
    animationAccumulator: 0,
    running: false,
    seeded: false,
    sourceKind: 'canvas',
  };
}

export function seedLaplacianFromPixels(
  state: LaplacianState,
  pixels: ArrayLike<number>,
  config: LaplacianConfig,
): void {
  for (let y = 0; y < state.height; y++) {
    for (let x = 0; x < state.width; x++) {
      const destination = y * state.width + x;
      const colorDestination = destination * CHANNELS;
      let luminance = 0;
      for (let channel = 0; channel < 3; channel++) {
        const color = clamp(pixels[indexAt(x, y, state.width) + channel] / 255, 0, 1);
        state.colorSource[colorDestination + channel] = color;
        luminance += color * [0.2126, 0.7152, 0.0722][channel];
      }
      state.colorSource[colorDestination + 3] = 1;
      state.source[destination] = luminance;
    }
  }

  let mean = 0;
  for (let index = 0; index < state.source.length; index++) mean += state.source[index];
  mean /= Math.max(1, state.source.length);
  let variance = 0;
  for (let index = 0; index < state.source.length; index++) {
    const difference = state.source[index] - mean;
    variance += difference * difference;
  }
  const deviation = Math.max(0.035, Math.sqrt(variance / Math.max(1, state.source.length)));
  for (let index = 0; index < state.source.length; index++) {
    state.source[index] = clamp(0.5 + ((state.source[index] - mean) / deviation) * 0.22, 0, 1);
  }

  state.field.set(state.source);
  state.nextField.fill(0);
  state.scale = 0;
  state.step = 0;
  state.history = [snapshotField(state.field)];
  state.historySteps = [0];
  state.animationAccumulator = 0;
  state.running = false;
  state.seeded = true;
}

function makeSourceCanvas(width: number, height: number): HTMLCanvasElement | null {
  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  return canvas;
}

export function seedLaplacianFromCanvas(
  state: LaplacianState,
  sourceCanvas: HTMLCanvasElement,
  config: LaplacianConfig,
): void {
  const canvas = makeSourceCanvas(state.width, state.height);
  const ctx = canvas?.getContext('2d');
  if (!canvas || !ctx) return;
  ctx.clearRect(0, 0, state.width, state.height);
  ctx.imageSmoothingEnabled = true;
  ctx.drawImage(sourceCanvas, 0, 0, state.width, state.height);
  seedLaplacianFromPixels(state, ctx.getImageData(0, 0, state.width, state.height).data, config);
  state.sourceKind = 'canvas';
}

export function seedLaplacianFromImage(
  state: LaplacianState,
  bitmap: ImageBitmap,
  config: LaplacianConfig,
): void {
  const canvas = makeSourceCanvas(state.width, state.height);
  const ctx = canvas?.getContext('2d');
  if (!canvas || !ctx) return;
  const scale = Math.max(state.width / bitmap.width, state.height / bitmap.height);
  const drawWidth = bitmap.width * scale;
  const drawHeight = bitmap.height * scale;
  ctx.fillStyle = '#000';
  ctx.fillRect(0, 0, state.width, state.height);
  ctx.imageSmoothingEnabled = true;
  ctx.drawImage(
    bitmap,
    (state.width - drawWidth) * 0.5,
    (state.height - drawHeight) * 0.5,
    drawWidth,
    drawHeight,
  );
  seedLaplacianFromPixels(state, ctx.getImageData(0, 0, state.width, state.height).data, config);
  state.sourceKind = 'image';
}

function snapshotField(field: Float32Array): Uint8Array {
  const snapshot = new Uint8Array(field.length);
  for (let index = 0; index < field.length; index++) {
    snapshot[index] = Math.round(clamp(field[index], 0, 1) * 255);
  }
  return snapshot;
}

function restoreSnapshot(field: Float32Array, snapshot: Uint8Array): void {
  for (let index = 0; index < field.length; index++) {
    field[index] = snapshot[index] / 255;
  }
}

function evolveField(state: LaplacianState, strength: number): void {
  const width = state.width;
  const height = state.height;
  let mean = 0;

  for (let y = 0; y < height; y++) {
    const northRow = (y === 0 ? height - 1 : y - 1) * width;
    const centerRow = y * width;
    const southRow = (y === height - 1 ? 0 : y + 1) * width;
    for (let x = 0; x < width; x++) {
      const west = x === 0 ? width - 1 : x - 1;
      const east = x === width - 1 ? 0 : x + 1;
      const center = centerRow + x;
      const neighborhood = (
        state.field[northRow + west]
        + state.field[northRow + x]
        + state.field[northRow + east]
        + state.field[centerRow + west]
        + state.field[center]
        + state.field[centerRow + east]
        + state.field[southRow + west]
        + state.field[southRow + x]
        + state.field[southRow + east]
      ) / 9;
      const value = state.field[center] + (neighborhood - state.field[center]) * strength;
      state.nextField[center] = value;
      mean += value;
    }
  }

  mean /= Math.max(1, state.nextField.length);
  let variance = 0;
  for (let index = 0; index < state.nextField.length; index++) {
    const difference = state.nextField[index] - mean;
    variance += difference * difference;
  }
  const deviation = Math.max(0.012, Math.sqrt(variance / Math.max(1, state.nextField.length)));
  const contrast = 0.72 + Math.min(0.28, state.step * 0.006);
  for (let index = 0; index < state.nextField.length; index++) {
    const normalized = (state.nextField[index] - mean) / deviation;
    state.nextField[index] = 0.5 + 0.5 * Math.tanh(normalized * contrast);
  }

  const previous = state.field;
  state.field = state.nextField;
  state.nextField = previous;
}

function rememberCheckpoint(state: LaplacianState): void {
  state.history.push(snapshotField(state.field));
  state.historySteps.push(state.step);
  while (state.history.length > MAX_HISTORY) {
    state.history.shift();
    state.historySteps.shift();
  }
}

/**
 * Perform one scalar 3×3 Laplacian/coarsening step. Checkpoints are used
 * instead of storing every full field, so a 1024-step run remains reversible
 * without allocating hundreds of megabytes.
 */
export function stepLaplacian(
  state: LaplacianState,
  config: LaplacianConfig,
  direction: -1 | 1,
): boolean {
  if (!state.seeded) return false;

  const maxSteps = Math.max(1, Math.floor(config.maxSteps));
  const strength = clamp(config.smoothingStrength, 0, 1);

  if (direction < 0) {
    const targetStep = state.step - 1;
    if (targetStep < 0 || state.historySteps.length === 0) return false;
    let checkpointIndex = 0;
    for (let index = 0; index < state.historySteps.length; index++) {
      if (state.historySteps[index] <= targetStep) checkpointIndex = index;
      else break;
    }
    const checkpointStep = state.historySteps[checkpointIndex];
    const checkpoint = state.history[checkpointIndex];
    if (checkpoint === undefined || checkpointStep === undefined) return false;
    restoreSnapshot(state.field, checkpoint);
    state.step = checkpointStep;
    state.history = state.history.slice(0, checkpointIndex + 1);
    state.historySteps = state.historySteps.slice(0, checkpointIndex + 1);
    while (state.step < targetStep) {
      evolveField(state, strength);
      state.step += 1;
    }
    state.scale = state.step / maxSteps;
    state.running = false;
    return true;
  }

  if (state.step >= maxSteps) {
    state.running = false;
    return false;
  }

  evolveField(state, strength);
  state.step += 1;
  state.scale = state.step / maxSteps;
  if (state.step % CHECKPOINT_INTERVAL === 0 || state.step === maxSteps) {
    rememberCheckpoint(state);
  }
  if (state.step >= maxSteps) state.running = false;
  return true;
}

export function freezeLaplacian(state: LaplacianState | null): void {
  if (state) state.running = false;
}

export function renderLaplacian(
  canvas: HTMLCanvasElement,
  state: LaplacianState,
  opacity: number,
): void {
  if (canvas.width !== state.width || canvas.height !== state.height) {
    canvas.width = state.width;
    canvas.height = state.height;
  }
  const ctx = canvas.getContext('2d');
  if (!ctx || !state.seeded) return;
  const image = ctx.createImageData(state.width, state.height);
  const data = image.data;
  const alphaScale = clamp(opacity, 0, 1);
  for (let index = 0; index < state.width * state.height; index++) {
    const destination = index * CHANNELS;
    if (state.step === 0) {
      data[destination] = Math.round(state.colorSource[destination] * 255);
      data[destination + 1] = Math.round(state.colorSource[destination + 1] * 255);
      data[destination + 2] = Math.round(state.colorSource[destination + 2] * 255);
      data[destination + 3] = Math.round(alphaScale * 255);
      continue;
    }
    const value = clamp(state.field[index], 0, 1);
    const palettePosition = value * 4;
    const paletteIndex = Math.min(3, Math.floor(palettePosition));
    const paletteT = palettePosition - paletteIndex;
    const paletteR = BLOB_PALETTE[paletteIndex][0] + (BLOB_PALETTE[paletteIndex + 1][0] - BLOB_PALETTE[paletteIndex][0]) * paletteT;
    const paletteG = BLOB_PALETTE[paletteIndex][1] + (BLOB_PALETTE[paletteIndex + 1][1] - BLOB_PALETTE[paletteIndex][1]) * paletteT;
    const paletteB = BLOB_PALETTE[paletteIndex][2] + (BLOB_PALETTE[paletteIndex + 1][2] - BLOB_PALETTE[paletteIndex][2]) * paletteT;
    const sourceR = state.colorSource[destination];
    const sourceG = state.colorSource[destination + 1];
    const sourceB = state.colorSource[destination + 2];
    const blobMix = clamp(state.step / 24, 0, 0.58);
    const mixedR = sourceR * (1 - blobMix) + paletteR * blobMix;
    const mixedG = sourceG * (1 - blobMix) + paletteG * blobMix;
    const mixedB = sourceB * (1 - blobMix) + paletteB * blobMix;
    const mixedLuminance = mixedR * 0.2126 + mixedG * 0.7152 + mixedB * 0.0722;
    const saturation = 0.84;
    const controlledR = mixedLuminance + (mixedR - mixedLuminance) * saturation;
    const controlledG = mixedLuminance + (mixedG - mixedLuminance) * saturation;
    const controlledB = mixedLuminance + (mixedB - mixedLuminance) * saturation;
    const brightness = 0.72 + value * 0.28;
    data[destination] = Math.round(clamp(controlledR * brightness, 0, 1) * 255);
    data[destination + 1] = Math.round(clamp(controlledG * brightness, 0, 1) * 255);
    data[destination + 2] = Math.round(clamp(controlledB * brightness, 0, 1) * 255);
    data[destination + 3] = Math.round(alphaScale * 255);
  }
  ctx.putImageData(image, 0, 0);
}