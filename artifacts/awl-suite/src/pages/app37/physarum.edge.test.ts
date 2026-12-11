import assert from 'node:assert/strict';
import {
  buildPhysarumImageFieldFromPixels,
  createPhysarumState,
  stepPhysarum,
  type PhysarumConfig,
} from './physarum';

const EPSILON = 1e-5;

function assertClose(actual: number, expected: number, message: string): void {
  assert.ok(Math.abs(actual - expected) <= EPSILON, `${message}: ${actual} ≠ ${expected}`);
}

function makePixels(width: number, height: number, fill = 0): Uint8ClampedArray {
  const pixels = new Uint8ClampedArray(width * height * 4);
  for (let i = 0; i < width * height; i++) {
    const offset = i * 4;
    pixels[offset] = fill;
    pixels[offset + 1] = fill;
    pixels[offset + 2] = fill;
    pixels[offset + 3] = 255;
  }
  return pixels;
}

function setPixel(pixels: Uint8ClampedArray, width: number, x: number, y: number, value: number): void {
  const offset = (y * width + x) * 4;
  pixels[offset] = value;
  pixels[offset + 1] = value;
  pixels[offset + 2] = value;
}

function fieldFor(
  pixels: Uint8ClampedArray,
  width: number,
  height: number,
  edgeEnabled: boolean,
): Float32Array {
  return buildPhysarumImageFieldFromPixels(
    pixels,
    width,
    height,
    false,
    1,
    edgeEnabled,
    0.35,
  );
}

function assertHorizontalBoundaryFeature(width: number, height: number): void {
  const pixels = makePixels(width, height);
  for (let y = 1; y < height - 1; y++) {
    setPixel(pixels, width, 0, y, 96);
    setPixel(pixels, width, width - 1, y, 96);
  }
  const disabled = fieldFor(pixels, width, height, false);
  const enabled = fieldFor(pixels, width, height, true);
  const left = (height >> 1) * width;
  const right = left + width - 1;

  assertClose(enabled[left], enabled[right], 'left/right torus edges must have matching Sobel guidance');
  assert.ok(enabled[left] > disabled[left] + EPSILON, 'Sobel should add guidance at the wrapped horizontal feature');
  assertClose(disabled[left], disabled[right], 'disabled luminance field must remain edge-symmetric');
}

function assertVerticalBoundaryFeature(width: number, height: number): void {
  const pixels = makePixels(width, height);
  for (let x = 1; x < width - 1; x++) {
    setPixel(pixels, width, x, 0, 96);
    setPixel(pixels, width, x, height - 1, 96);
  }
  const disabled = fieldFor(pixels, width, height, false);
  const enabled = fieldFor(pixels, width, height, true);
  const top = width >> 1;
  const bottom = (height - 1) * width + top;

  assertClose(enabled[top], enabled[bottom], 'top/bottom torus edges must have matching Sobel guidance');
  assert.ok(enabled[top] > disabled[top] + EPSILON, 'Sobel should add guidance at the wrapped vertical feature');
  assertClose(disabled[top], disabled[bottom], 'disabled luminance field must remain edge-symmetric');
}

// A uniform source makes the disabled path's prior luminance result explicit:
// luma is contrast-mapped, then multiplied by source alpha.
{
  const width = 8;
  const height = 8;
  const pixels = makePixels(width, height);
  for (let i = 0; i < width * height; i++) {
    const offset = i * 4;
    pixels[offset] = 64;
    pixels[offset + 1] = 128;
    pixels[offset + 2] = 192;
    pixels[offset + 3] = 128;
  }
  const field = buildPhysarumImageFieldFromPixels(pixels, width, height, false, 1, false, 2);
  const expected = ((0.299 * 64 + 0.587 * 128 + 0.114 * 192) / 255) * (128 / 255);
  for (const value of field) assertClose(value, expected, 'disabled Sobel must preserve luminance-only output');
}

// Exercise the same production helper at the actual draft preview and final
// export scales. Both torus axes must preserve matching edge guidance.
for (const [width, height] of [[240, 240], [1200, 1200]]) {
  assertHorizontalBoundaryFeature(width, height);
  assertVerticalBoundaryFeature(width, height);
}

const collisionConfig: PhysarumConfig = {
  width: 32,
  height: 32,
  agentCount: 1,
  seedMode: 'uniform',
  randomSeed: 42,
  quality: 'draft',
  stepsPerFrame: 1,
  speed: 1.15,
  sensorDistance: 7,
  sensorAngle: Math.PI / 5,
  angleMode: 'eightfold',
  angleSet: Array.from({ length: 8 }, (_, index) => index * Math.PI / 8),
  turnStrength: 0.72,
  deposit: 0,
  trailWidth: 1,
  diffusion: 0,
  diffusionEnabled: false,
  collisionEnabled: true,
  bounceSensitivity: 1,
  decay: 0,
  maxTrail: 1.5,
  initialDeposit: 0,
  sourceInfluence: 0,
  imageInfluence: 0,
  imageContrast: 1,
  imageInvert: false,
  imageEdgeEnabled: false,
  imageEdgeInfluence: 0,
  look: 'velocity',
  metric: 'angular',
  baseColor: '#55d6c2',
  backgroundColor: '#000000',
  opacity: 0.95,
  contrast: 2.2,
  inkThreshold: 0.24,
  velocityMix: 0.85,
  velocityStops: ['#16324f', '#00aaff', '#ff6600', '#fff08a'],
  accumulate: false,
};

function prepareCollisionAgent(config: PhysarumConfig, angle: number) {
  const state = createPhysarumState(config);
  const agent = state.agents[0];
  state.trail.fill(0);
  state.lineMemory.fill(0);
  agent.x = 10.2;
  agent.y = 10.2;
  agent.angle = angle;
  agent.directionRun = 100;
  agent.lineCarry = 0;
  return { state, agent };
}

// Trail width is a physical brush, not only a display setting: a wide trail
// should occupy more cells while remaining continuous in free and constrained
// movement.
{
  const narrowConfig = {
    ...collisionConfig,
    angleMode: 'orthogonal' as const,
    angleSet: [0, Math.PI / 2],
    collisionEnabled: false,
    deposit: 0.12,
    trailWidth: 1,
  };
  const wideConfig = { ...narrowConfig, trailWidth: 5 };
  const narrow = prepareCollisionAgent(narrowConfig, 0);
  const wide = prepareCollisionAgent(wideConfig, 0);
  stepPhysarum(narrow.state, narrowConfig);
  stepPhysarum(wide.state, wideConfig);
  const countNonZero = (values: Float32Array) => values.reduce((count, value) => count + (value > 0 ? 1 : 0), 0);
  assert.ok(
    countNonZero(wide.state.trail) > countNonZero(narrow.state.trail),
    'wider Physarum trail must deposit across more raster cells',
  );
}

// True zero decay must preserve both the live chemical trail and the
// constrained line-memory scaffold; the latter has its own visual retention.
{
  const config = {
    ...collisionConfig,
    deposit: 0,
    decay: 0,
    collisionEnabled: false,
  };
  const state = createPhysarumState(config);
  state.trail[0] = 0.75;
  state.lineMemory[0] = 1;
  stepPhysarum(state, config, 32);
  assertClose(state.trail[0], 0.75, 'zero decay must preserve live trail material');
  assertClose(state.lineMemory[0], 1, 'zero decay must preserve constrained line memory');
}

// A diagonal movement must collide with a corner-touched generated pixel.
{
  const { state, agent } = prepareCollisionAgent(collisionConfig, Math.PI / 4);
  state.lineMemory[10 * state.width + 11] = 1;
  stepPhysarum(state, collisionConfig);
  assert.notEqual(agent.angle, Math.PI / 4, 'diagonal generated pixel must cause an immediate angle change');
}

// Accumulated generated artwork is visible and must be collision material
// while accumulation is enabled.
{
  const config = { ...collisionConfig, angleMode: 'orthogonal' as const, angleSet: [0, Math.PI / 2], accumulate: true };
  const { state, agent } = prepareCollisionAgent(config, 0);
  state.accumTrail[10 * state.width + 11] = config.maxTrail;
  stepPhysarum(state, config);
  assert.notEqual(agent.angle, 0, 'visible accumulated generated pixel must cause an immediate angle change');
}

// Turning collision off must restore the untouched constrained steering path.
{
  const config = {
    ...collisionConfig,
    angleMode: 'orthogonal' as const,
    angleSet: [0, Math.PI / 2],
    collisionEnabled: false,
  };
  const { state, agent } = prepareCollisionAgent(config, 0);
  state.lineMemory[10 * state.width + 11] = 1;
  stepPhysarum(state, config);
  assert.equal(agent.angle, 0, 'collision off must not force an angle change');
}

// Free mode must never run constrained collision logic even if the stored
// collision toggle remains on.
{
  const config = { ...collisionConfig, angleMode: 'free' as const, angleSet: [] };
  const blocked = prepareCollisionAgent(config, 0);
  const open = prepareCollisionAgent(config, 0);
  blocked.state.lineMemory[10 * blocked.state.width + 11] = 1;
  stepPhysarum(blocked.state, config);
  stepPhysarum(open.state, config);
  assert.equal(
    blocked.agent.angle,
    open.agent.angle,
    'free mode must evolve identically with or without collision-only generated memory',
  );
}

console.log('Physarum edge and collision regression checks passed.');