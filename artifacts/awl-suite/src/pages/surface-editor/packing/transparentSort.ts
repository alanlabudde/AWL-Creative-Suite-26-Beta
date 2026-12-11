import {
  BufferAttribute,
  BufferGeometry,
  InterleavedBufferAttribute,
  Matrix4,
  Mesh,
  Vector3,
  type Camera,
} from 'three';
import type { LineSegments2 } from 'three/addons/lines/LineSegments2.js';

interface TriangleOrderState {
  original: Uint32Array;
  order: Uint32Array;
  records: Array<{ triangle: number; depth: number }>;
  lastMatrices: Float64Array | null;
}

interface SegmentOrderState {
  original: Float32Array;
  scratch: Float32Array;
  records: Array<{ segment: number; depth: number }>;
  lastMatrices: Float64Array | null;
}

const triangleStates = new WeakMap<BufferGeometry, TriangleOrderState>();
const segmentStates = new WeakMap<BufferGeometry, SegmentOrderState>();

function triangleState(geometry: BufferGeometry, vertexCount: number): TriangleOrderState {
  const existing = triangleStates.get(geometry);
  if (existing) return existing;
  const source = geometry.index
    ? Array.from(geometry.index.array)
    : Array.from({ length: vertexCount }, (_, index) => index);
  const original = Uint32Array.from(source);
  const order = Uint32Array.from(source);
  geometry.setIndex(new BufferAttribute(new Uint32Array(original), 1));
  const state = {
    original,
    order,
    records: Array.from({ length: Math.floor(original.length / 3) }, (_, triangle) => ({ triangle, depth: 0 })),
    lastMatrices: null,
  };
  triangleStates.set(geometry, state);
  return state;
}

function matrixForView(object: Mesh | LineSegments2, camera: Camera): Matrix4 {
  return new Matrix4().multiplyMatrices(camera.matrixWorldInverse, object.matrixWorld);
}

function matricesChanged(
  state: { lastMatrices: Float64Array | null },
  object: Mesh | LineSegments2,
  camera: Camera,
  force: boolean,
): boolean {
  const objectMatrix = object.matrixWorld.elements;
  const cameraMatrix = camera.matrixWorldInverse.elements;
  if (!state.lastMatrices) state.lastMatrices = new Float64Array(32);
  let changed = force;
  for (let index = 0; index < 16; index++) {
    if (
      Math.abs(state.lastMatrices[index] - objectMatrix[index]) > 1e-7
      || Math.abs(state.lastMatrices[index + 16] - cameraMatrix[index]) > 1e-7
    ) changed = true;
    state.lastMatrices[index] = objectMatrix[index];
    state.lastMatrices[index + 16] = cameraMatrix[index];
  }
  return changed;
}

/** Put transparent triangle fragments in back-to-front order for alpha compositing. */
export function sortTransparentTriangles(mesh: Mesh, camera: Camera, force = false): void {
  const geometry = mesh.geometry;
  const position = geometry.getAttribute('position');
  if (!position || position.count < 3) return;
  const state = triangleState(geometry, position.count);
  const triangleCount = Math.floor(state.original.length / 3);
  if (triangleCount < 2) return;
  if (!matricesChanged(state, mesh, camera, force)) return;

  const view = matrixForView(mesh, camera);
  const point = new Vector3();
  for (let triangle = 0; triangle < triangleCount; triangle++) {
    let depth = 0;
    for (let corner = 0; corner < 3; corner++) {
      const vertex = state.original[triangle * 3 + corner];
      point.set(position.getX(vertex), position.getY(vertex), position.getZ(vertex))
        .applyMatrix4(view);
      depth -= point.z / 3;
    }
    state.records[triangle].depth = depth;
  }
  state.records.sort((left, right) => right.depth - left.depth || left.triangle - right.triangle);
  for (let targetTriangle = 0; targetTriangle < triangleCount; targetTriangle++) {
    const sourceOffset = state.records[targetTriangle].triangle * 3;
    const targetOffset = targetTriangle * 3;
    state.order[targetOffset] = state.original[sourceOffset];
    state.order[targetOffset + 1] = state.original[sourceOffset + 1];
    state.order[targetOffset + 2] = state.original[sourceOffset + 2];
  }
  const index = geometry.index;
  if (index && index.array.length === state.order.length) {
    (index.array as Uint32Array).set(state.order);
    index.needsUpdate = true;
  }
}

/** Put transparent thick-line segments back-to-front using their segment centers. */
export function sortTransparentSegments(lines: LineSegments2, camera: Camera, force = false): void {
  const geometry = lines.geometry;
  const start = geometry.getAttribute('instanceStart');
  const end = geometry.getAttribute('instanceEnd');
  if (!(start instanceof InterleavedBufferAttribute) || !(end instanceof InterleavedBufferAttribute)) return;
  const data = start.data.array as Float32Array;
  let state = segmentStates.get(geometry);
  if (!state) {
    const count = Math.floor(data.length / start.data.stride);
    state = {
      original: Float32Array.from(data),
      scratch: new Float32Array(data.length),
      records: Array.from({ length: count }, (_, segment) => ({ segment, depth: 0 })),
      lastMatrices: null,
    };
    segmentStates.set(geometry, state);
  }
  const stride = start.data.stride;
  const count = Math.floor(data.length / stride);
  if (count < 2 || stride < 6) return;
  if (!matricesChanged(state, lines, camera, force)) return;
  if (force) state.original.set(data);
  const view = matrixForView(lines, camera);
  const point = new Vector3();
  for (let segment = 0; segment < count; segment++) {
    const offset = segment * stride;
    point.set(
      (state.original[offset] + state.original[offset + 3]) * 0.5,
      (state.original[offset + 1] + state.original[offset + 4]) * 0.5,
      (state.original[offset + 2] + state.original[offset + 5]) * 0.5,
    ).applyMatrix4(view);
    state.records[segment].depth = -point.z;
  }
  state.records.sort((left, right) => right.depth - left.depth || left.segment - right.segment);
  for (let destination = 0; destination < count; destination++) {
    const sourceOffset = state.records[destination].segment * stride;
    const destinationOffset = destination * stride;
    for (let component = 0; component < stride; component++) {
      state.scratch[destinationOffset + component] = state.original[sourceOffset + component];
    }
  }
  data.set(state.scratch);
  start.data.needsUpdate = true;
}

/** Restore line data before per-frame deformation, which writes vertices in source order. */
export function restoreTransparentSegmentOrder(geometry: BufferGeometry): void {
  const state = segmentStates.get(geometry);
  if (!state) return;
  const start = geometry.getAttribute('instanceStart');
  if (!(start instanceof InterleavedBufferAttribute)) return;
  const data = start.data.array as Float32Array;
  data.set(state.original);
  start.data.needsUpdate = true;
}

/** Restore indices when translucency is turned off or before rebuilding draw order. */
export function restoreTransparentTriangleOrder(geometry: BufferGeometry): void {
  const state = triangleStates.get(geometry);
  const index = geometry.index;
  if (!state || !index || index.array.length !== state.original.length) return;
  (index.array as Uint32Array).set(state.original);
  index.needsUpdate = true;
}
