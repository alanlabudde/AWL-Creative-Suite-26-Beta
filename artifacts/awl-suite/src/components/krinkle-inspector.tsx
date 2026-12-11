import { useHeisenbergVectorSource } from './heisenberg-conway-export';
import { projectedGridPacket, type ProjectedPolygon } from '@/lib/conway-way/heisenberg-export';
import { useEffect, useMemo, useRef, useState, type MutableRefObject } from 'react';
import { getCenteredSquareFrame } from '@/lib/geometry-frame';
import { quatRotateVector, type Quat } from '@/lib/quaternion';
import {
  DEFAULT_PERLIN_NOISE_SETTINGS,
  getVividSpectreColor,
  spectreCompositeOperation,
  type PerlinNoiseSettings,
  type SpectreBlendMode,
  type SpectrePaletteMode,
} from '@/spectre-palette';
import { DEFAULT_VERTEX_RING_STYLE, vertexGeometryFromPolygons, type VertexRingStyle } from '@/vertex-rings';
import { drawVertexRings } from '@/vertex-ring-drawing';
import { useVertexRingAnalysis } from '@/hooks/use-vertex-ring-analysis';
import { KrinkleWorkerClient, type LoadedKrinkleChunk } from '@/krinkle/krinkle-worker-client';
import {
  getKrinkleTileColor,
  type KrinkleColorStructure,
  type KrinkleSpiralDirection,
  type KrinkleSpiralSource,
} from '@/krinkle/krinkle-coloring';
import { triangulateKrinkleOutline } from '@/krinkle/triangulate';
import type { KrinkleBounds, KrinkleInfo, KrinkleOptions, KrinklePoint, KrinkleTileRecord } from '@/krinkle/krinkle-tiling-core';

type CameraPosition = [number, number, number];

export type KrinkleInspectorProps = {
  options: KrinkleOptions;
  colorStructure: KrinkleColorStructure;
  spiralTightness: number;
  spiralSource: KrinkleSpiralSource;
  spiralDirection: KrinkleSpiralDirection;
  spiralArmCount: number;
  rotationDeg: number;
  zoom: number;
  cameraPosition: CameraPosition;
  clusterPosition: CameraPosition;
  clusterOrientation: Quat;
  panX: number;
  panY: number;
  cameraOrientation: Quat;
  interactionMode: 'cluster' | 'camera';
  projection: number;
  telephotoOptical: number;
  lineWidth: number;
  lineColor: string;
  lineOpacity: number;
  knockoutOutline: number;
  knockoutOutlineColor: string;
  backgroundColor: string;
  paletteMode: SpectrePaletteMode;
  paletteColors: string[];
  paletteOpacity: number;
  paletteVividness: number;
  blendMode: SpectreBlendMode;
  perlinSettings?: PerlinNoiseSettings;
  showVertices: boolean;
  vertexStyle?: VertexRingStyle;
  showHudText: boolean;
  showCrosshair: boolean;
  showAxes: boolean;
  fitFrameAspect?: boolean;
  externalCanvasRef?: MutableRefObject<HTMLCanvasElement | null>;
  exportBlobRef?: MutableRefObject<(() => Promise<Blob | null>) | null>;
  onZoomChange: (zoom: number) => void;
  onPanChange: (panX: number, panY: number) => void;
  onCameraDrag: (dx: number, dy: number) => void;
  onClusterDrag: (dx: number, dy: number) => void;
};

type Projected = { x: number; y: number; z: number; visible: boolean };
type GlChunk = {
  instance: WebGLBuffer;
  colors: Map<string, WebGLBuffer>;
};
type GlResources = {
  gl: WebGL2RenderingContext;
  program: WebGLProgram;
  fillBuffer: WebGLBuffer;
  outlineBuffer: WebGLBuffer;
  uniforms: Record<string, WebGLUniformLocation | null>;
  chunks: Map<string, GlChunk>;
  fillVertexCount: number;
  outlineVertexCount: number;
  shapeSignature: string;
};

const MAX_RING_TRIANGLE_VERTICES = 10_000;

const VERTEX_SHADER = `#version 300 es
precision highp float;
precision highp int;
layout(location = 0) in vec2 aLocal;
layout(location = 1) in vec2 aCenterOffset;
layout(location = 2) in ivec2 aRowColumn;
layout(location = 3) in uint aFlags;
layout(location = 4) in vec4 aTileColor;
layout(location = 5) in vec2 aStrokeNormal;
layout(location = 6) in float aStrokeSide;

uniform vec2 uChunkOrigin;
uniform vec2 uWorldCenter;
uniform float uScale;
uniform float uZoom;
uniform vec2 uPan;
uniform float uRotation;
uniform float uProjection;
uniform float uTelephotoOptical;
uniform float uTurnAngle;
uniform vec4 uCameraQuat;
uniform vec4 uClusterQuat;
uniform vec3 uCameraPosition;
uniform vec3 uClusterPosition;
uniform vec2 uViewport;
uniform vec3 uFrame;
uniform float uLineWidthWorld;
uniform bool uIsOutline;

out vec4 vTileColor;
out float vViewDepth;

vec3 rotateQuat(vec4 q, vec3 v) {
  return v + 2.0 * cross(q.xyz, cross(q.xyz, v) + q.w * v);
}

void main() {
  vec2 localPoint = aLocal;
  if (uIsOutline) localPoint += aStrokeNormal * aStrokeSide * uLineWidthWorld;
  float turn = float(aFlags & 255u);
  float angle = uRotation + turn * uTurnAngle;
  vec2 rotatedLocal = vec2(
    localPoint.x * cos(angle) - localPoint.y * sin(angle),
    localPoint.x * sin(angle) + localPoint.y * cos(angle)
  );
  vec2 tileCenter = uChunkOrigin + aCenterOffset;
  vec3 clusterLocal = rotateQuat(uClusterQuat, vec3(rotatedLocal + tileCenter - uWorldCenter, 0.0));
  vec3 relativeWorld = clusterLocal + uClusterPosition - uCameraPosition;
  vec3 view = rotateQuat(uCameraQuat, relativeWorld);
  vec3 target = rotateQuat(uCameraQuat, uClusterPosition - uCameraPosition);
  float perspective = uProjection <= 0.05 ? 0.0 : min(1.0, uProjection / 2.0);
  float targetDepth = -target.z;
  float depth = mix(targetDepth, -view.z, perspective);
  float nearClip = max(0.35, abs(targetDepth) * 0.08);
  float opticalDistance = max(3.5, 28.0 - uProjection * 5.0 - uTelephotoOptical);
  float opticalDepth = max(nearClip, depth - uTelephotoOptical);
  float depthFactor = perspective == 0.0 ? 1.0 : opticalDistance / opticalDepth;
  float fisheye = clamp(uProjection - 3.0, 0.0, 1.0);
  float radius = min(1.4, length(view.xy) / 12.0);
  float fisheyeFactor = 1.0 + fisheye * 0.85 * radius * radius;
  vec2 screenPercent = vec2(
    50.0 + view.x * depthFactor * fisheyeFactor * uScale * uZoom + uPan.x,
    50.0 - view.y * depthFactor * fisheyeFactor * uScale * uZoom + uPan.y
  );
  vec2 pixel = uFrame.xy + screenPercent * (uFrame.z / 100.0);
  vec2 ndc = vec2(2.0 * pixel.x / uViewport.x - 1.0, 1.0 - 2.0 * pixel.y / uViewport.y);
  float depthClip = clamp(depth / 1000.0, 0.0, 0.999) * 2.0 - 1.0;
  gl_Position = vec4(ndc, depthClip, 1.0);
  if (perspective > 0.05 && depth <= nearClip) gl_Position = vec4(2.0, 2.0, 2.0, 1.0);
  vTileColor = aTileColor;
  vViewDepth = depth;
}
`;

const FRAGMENT_SHADER = `#version 300 es
precision highp float;
uniform vec4 uLineColor;
uniform float uPaletteOpacity;
uniform float uLineOpacity;
uniform bool uIsOutline;
in vec4 vTileColor;
out vec4 outColor;
void main() {
  vec4 color = uIsOutline ? uLineColor : vTileColor;
  color.a *= uIsOutline ? uLineOpacity : uPaletteOpacity;
  if (color.a <= 0.001) discard;
  outColor = color;
}
`;

function compile(gl: WebGL2RenderingContext, type: number, source: string) {
  const shader = gl.createShader(type);
  if (!shader) throw new Error('Could not allocate a Krinkle shader.');
  gl.shaderSource(shader, source);
  gl.compileShader(shader);
  if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
    const message = gl.getShaderInfoLog(shader) || 'Unknown shader error.';
    gl.deleteShader(shader);
    throw new Error(message);
  }
  return shader;
}

function createProgram(gl: WebGL2RenderingContext) {
  const vertex = compile(gl, gl.VERTEX_SHADER, VERTEX_SHADER);
  const fragment = compile(gl, gl.FRAGMENT_SHADER, FRAGMENT_SHADER);
  const program = gl.createProgram();
  if (!program) throw new Error('Could not allocate a Krinkle render program.');
  gl.attachShader(program, vertex);
  gl.attachShader(program, fragment);
  gl.linkProgram(program);
  gl.deleteShader(vertex);
  gl.deleteShader(fragment);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
    const message = gl.getProgramInfoLog(program) || 'Could not link the Krinkle render program.';
    gl.deleteProgram(program);
    throw new Error(message);
  }
  const names = [
    'uChunkOrigin', 'uWorldCenter', 'uScale', 'uZoom', 'uPan', 'uRotation',
    'uProjection', 'uTelephotoOptical', 'uCameraQuat', 'uClusterQuat', 'uCameraPosition',
    'uClusterPosition', 'uViewport', 'uFrame', 'uLineWidthWorld',
    'uIsOutline', 'uLineColor', 'uPaletteOpacity', 'uLineOpacity',
    'uTurnAngle',
  ];
  const uniforms: Record<string, WebGLUniformLocation | null> = {};
  names.forEach(name => { uniforms[name] = gl.getUniformLocation(program, name); });
  return { program, uniforms };
}

function hexRgba(hex: string, alpha = 1): [number, number, number, number] {
  const clean = hex.replace('#', '');
  const value = Number.parseInt(clean.length === 3 ? clean.split('').map(c => c + c).join('') : clean, 16);
  if (!Number.isFinite(value)) return [0.5, 0.5, 0.5, alpha];
  return [((value >> 16) & 255) / 255, ((value >> 8) & 255) / 255, (value & 255) / 255, alpha];
}

function setBufferAttribute(
  gl: WebGL2RenderingContext,
  buffer: WebGLBuffer,
  location: number,
  size: number,
  stride: number,
  offset: number,
) {
  gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
  gl.enableVertexAttribArray(location);
  gl.vertexAttribPointer(location, size, gl.FLOAT, false, stride, offset);
}

function setInstanceAttributes(gl: WebGL2RenderingContext, buffer: WebGLBuffer) {
  gl.bindBuffer(gl.ARRAY_BUFFER, buffer);
  gl.enableVertexAttribArray(1);
  gl.vertexAttribPointer(1, 2, gl.FLOAT, false, 28, 0);
  gl.vertexAttribDivisor(1, 1);
  gl.enableVertexAttribArray(2);
  gl.vertexAttribIPointer(2, 2, gl.INT, 28, 8);
  gl.vertexAttribDivisor(2, 1);
  gl.enableVertexAttribArray(3);
  gl.vertexAttribIPointer(3, 1, gl.UNSIGNED_INT, 28, 16);
  gl.vertexAttribDivisor(3, 1);
}

function chunkColorKey(
  structure: KrinkleColorStructure,
  paletteMode: SpectrePaletteMode,
  colors: readonly string[],
  perlin?: PerlinNoiseSettings,
  tightness = 0.38,
  vividness = 1,
  spiralSource: KrinkleSpiralSource = 'publishedCount',
  spiralDirection: KrinkleSpiralDirection = 'counterclockwise',
  spiralArmCount = 8,
) {
  return JSON.stringify([
    structure, paletteMode, colors, perlin, tightness, vividness,
    spiralSource, spiralDirection, spiralArmCount,
  ]);
}

function chunkColors(
  chunk: LoadedKrinkleChunk,
  info: KrinkleInfo,
  structure: KrinkleColorStructure,
  paletteMode: SpectrePaletteMode,
  colors: string[],
  perlin: PerlinNoiseSettings,
  tightness: number,
  vividness: number,
  spiralSource: KrinkleSpiralSource,
  spiralDirection: KrinkleSpiralDirection,
  spiralArmCount: number,
) {
  const result = new Float32Array(chunk.count * 4);
  const floats = new Float32Array(chunk.buffer);
  const integers = new Int32Array(chunk.buffer);
  const flags = new Uint32Array(chunk.buffer);
  for (let index = 0; index < chunk.count; index += 1) {
    const word = index * 7;
    const turn = flags[word + 4] & 255;
    const tile: KrinkleTileRecord = {
      turn,
      row: integers[word + 2],
      column: integers[word + 3],
      copy: Math.floor(turn / info.wedgesPerCopy),
      wedge: turn % info.wedgesPerCopy,
      onLowerBoundary: !!(flags[word + 4] & 256),
      onUpperBoundary: !!(flags[word + 4] & 512),
      center: { x: chunk.origin[0] + floats[word], y: chunk.origin[1] + floats[word + 1] },
    };
    const rawColor = getKrinkleTileColor({
      tile, info, structure, colors, perlin,
      perlinEnabled: paletteMode === 'perlinNoise',
      spiralTightness: tightness,
      spiralSource,
      spiralDirection,
      spiralArmCount,
    });
    const color = getVividSpectreColor(rawColor, vividness);
    result.set(hexRgba(color), index * 4);
  }
  return result;
}

function buildMeshes(info: KrinkleInfo) {
  const { points, triangles } = triangulateKrinkleOutline(info.outline);
  const fill = new Float32Array(triangles.length * 6);
  let fillOffset = 0;
  triangles.forEach(([a, b, c]) => {
    for (const index of [a, b, c]) {
      fill[fillOffset++] = points[index].x - info.qHalf.x;
      fill[fillOffset++] = points[index].y - info.qHalf.y;
    }
  });
  const outline = new Float32Array(points.length * 6 * 5);
  let offset = 0;
  for (let index = 0; index < points.length; index += 1) {
    const a = points[index];
    const b = points[(index + 1) % points.length];
    const dx = b.x - a.x, dy = b.y - a.y;
    const length = Math.max(1e-12, Math.hypot(dx, dy));
    const nx = dy / length, ny = -dx / length;
    const ax = a.x - info.qHalf.x, ay = a.y - info.qHalf.y;
    const bx = b.x - info.qHalf.x, by = b.y - info.qHalf.y;
    const vertices = [
      [ax, ay, nx, ny, 1], [bx, by, nx, ny, 1], [bx, by, nx, ny, -1],
      [ax, ay, nx, ny, 1], [bx, by, nx, ny, -1], [ax, ay, nx, ny, -1],
    ];
    vertices.forEach(vertex => {
      for (const value of vertex) outline[offset++] = value;
    });
  }
  return { fill, outline };
}

function ensureGlChunk(
  resources: GlResources,
  chunk: LoadedKrinkleChunk,
  info: KrinkleInfo,
  structure: KrinkleColorStructure,
  paletteMode: SpectrePaletteMode,
  paletteColors: string[],
  perlin: PerlinNoiseSettings,
  tightness: number,
  vividness: number,
  spiralSource: KrinkleSpiralSource,
  spiralDirection: KrinkleSpiralDirection,
  spiralArmCount: number,
) {
  const gl = resources.gl;
  const key = `${chunk.i},${chunk.j}`;
  let item = resources.chunks.get(key);
  if (!item) {
    const instance = gl.createBuffer();
    if (!instance) return null;
    gl.bindBuffer(gl.ARRAY_BUFFER, instance);
    gl.bufferData(gl.ARRAY_BUFFER, chunk.buffer, gl.STATIC_DRAW);
    item = { instance, colors: new Map() };
    resources.chunks.set(key, item);
    while (resources.chunks.size > 48) {
      const oldestKey = resources.chunks.keys().next().value;
      if (oldestKey === undefined) break;
      const oldest = resources.chunks.get(oldestKey);
      if (oldest) {
        gl.deleteBuffer(oldest.instance);
        oldest.colors.forEach(buffer => gl.deleteBuffer(buffer));
      }
      resources.chunks.delete(oldestKey);
    }
  } else {
    resources.chunks.delete(key);
    resources.chunks.set(key, item);
  }
  const colorKey = chunkColorKey(
    structure, paletteMode, paletteColors, perlin, tightness, vividness,
    spiralSource, spiralDirection, spiralArmCount,
  );
  let colorBuffer = item.colors.get(colorKey);
  if (!colorBuffer) {
    colorBuffer = gl.createBuffer() ?? undefined;
    if (!colorBuffer) return null;
    gl.bindBuffer(gl.ARRAY_BUFFER, colorBuffer);
    gl.bufferData(
      gl.ARRAY_BUFFER,
      chunkColors(
        chunk, info, structure, paletteMode, paletteColors, perlin, tightness, vividness,
        spiralSource, spiralDirection, spiralArmCount,
      ),
      gl.STATIC_DRAW,
    );
    item.colors.set(colorKey, colorBuffer);
    while (item.colors.size > 4) {
      const oldestColor = item.colors.keys().next().value;
      if (oldestColor === undefined) break;
      const oldBuffer = item.colors.get(oldestColor);
      if (oldBuffer) gl.deleteBuffer(oldBuffer);
      item.colors.delete(oldestColor);
    }
  }
  return { instance: item.instance, color: colorBuffer, key };
}

function rotate(q: Quat, point: [number, number, number]) {
  return quatRotateVector(q, point);
}

function projectKrinklePoint(
  point: KrinklePoint,
  info: KrinkleInfo,
  rect: { width: number; height: number },
  rotationDeg: number,
  zoom: number,
  panX: number,
  panY: number,
  cameraOrientation: Quat,
  projection: number,
  telephotoOptical: number,
  cameraPosition: CameraPosition,
  clusterOrientation: Quat,
  clusterPosition: CameraPosition,
  fitFrameAspect: boolean,
): Projected {
  const angle = rotationDeg * Math.PI / 180;
  const dx = point.x - info.center.x, dy = point.y - info.center.y;
  const localX = dx * Math.cos(angle) - dy * Math.sin(angle);
  const localY = dx * Math.sin(angle) + dy * Math.cos(angle);
  const rotated = rotate(clusterOrientation, [localX, localY, 0]);
  const relative: [number, number, number] = [
    rotated[0] + clusterPosition[0] - cameraPosition[0],
    rotated[1] + clusterPosition[1] - cameraPosition[1],
    rotated[2] + clusterPosition[2] - cameraPosition[2],
  ];
  const [x0, y0, z] = rotate(cameraOrientation, relative);
  const target = rotate(cameraOrientation, [
    clusterPosition[0] - cameraPosition[0],
    clusterPosition[1] - cameraPosition[1],
    clusterPosition[2] - cameraPosition[2],
  ]);
  const perspective = projection <= 0.05 ? 0 : Math.min(1, projection / 2);
  const targetDepth = -target[2];
  const depth = targetDepth * (1 - perspective) + (-z) * perspective;
  const nearClip = Math.max(0.35, Math.abs(targetDepth) * 0.08);
  const opticalDistance = Math.max(3.5, 28 - projection * 5 - telephotoOptical);
  const depthFactor = perspective === 0
    ? 1
    : opticalDistance / Math.max(nearClip, depth - telephotoOptical);
  const fish = Math.max(0, Math.min(1, projection - 3));
  const radius = Math.min(1.4, Math.hypot(x0, y0) / 12);
  const fisheyeFactor = 1 + fish * 0.85 * radius * radius;
  const frameAspect = fitFrameAspect ? Math.max(1, rect.width / Math.max(1, rect.height)) : 1;
  const scale = 9 / Math.max(info.tileLength, 1e-9) * Math.min(frameAspect, 1.78);
  return {
    x: 50 + x0 * depthFactor * fisheyeFactor * scale * zoom + panX,
    y: 50 - y0 * depthFactor * fisheyeFactor * scale * zoom + panY,
    z,
    visible: perspective === 0 || depth > nearClip,
  };
}

function inverseProject(
  targetX: number,
  targetY: number,
  info: KrinkleInfo,
  rect: { width: number; height: number },
  rotationDeg: number,
  zoom: number,
  panX: number,
  panY: number,
  cameraOrientation: Quat,
  projection: number,
  telephotoOptical: number,
  cameraPosition: CameraPosition,
  clusterOrientation: Quat,
  clusterPosition: CameraPosition,
  fitFrameAspect: boolean,
): KrinklePoint {
  const frameAspect = fitFrameAspect ? Math.max(1, rect.width / Math.max(1, rect.height)) : 1;
  const scale = 9 / Math.max(info.tileLength, 1e-9) * Math.min(frameAspect, 1.78);
  const initialScale = Math.max(1e-8, scale * zoom);
  let x = info.center.x + (targetX - 50 - panX) / initialScale;
  let y = info.center.y - (targetY - 50 - panY) / initialScale;
  for (let iteration = 0; iteration < 10; iteration += 1) {
    const p = projectKrinklePoint(
      { x, y }, info, rect, rotationDeg, zoom, panX, panY, cameraOrientation,
      projection, telephotoOptical, cameraPosition, clusterOrientation, clusterPosition, fitFrameAspect,
    );
    const ex = p.x - targetX;
    const ey = p.y - targetY;
    if (Math.hypot(ex, ey) < 1e-4) break;
    const step = Math.max(1e-5, 0.001 / initialScale);
    const px = projectKrinklePoint(
      { x: x + step, y }, info, rect, rotationDeg, zoom, panX, panY, cameraOrientation,
      projection, telephotoOptical, cameraPosition, clusterOrientation, clusterPosition, fitFrameAspect,
    );
    const py = projectKrinklePoint(
      { x, y: y + step }, info, rect, rotationDeg, zoom, panX, panY, cameraOrientation,
      projection, telephotoOptical, cameraPosition, clusterOrientation, clusterPosition, fitFrameAspect,
    );
    const j00 = (px.x - p.x) / step;
    const j10 = (px.y - p.y) / step;
    const j01 = (py.x - p.x) / step;
    const j11 = (py.y - p.y) / step;
    const determinant = j00 * j11 - j01 * j10;
    if (!Number.isFinite(determinant) || Math.abs(determinant) < 1e-10) break;
    const dx = (ex * j11 - ey * j01) / determinant;
    const dy = (ey * j00 - ex * j10) / determinant;
    const distance = Math.hypot(dx, dy);
    const damp = distance > info.tileLength * 8 ? (info.tileLength * 8) / distance : 1;
    x -= dx * damp;
    y -= dy * damp;
  }
  return Number.isFinite(x + y) ? { x, y } : info.center;
}

function getVisibleSourceBounds(
  info: KrinkleInfo,
  rect: { width: number; height: number },
  rotationDeg: number,
  zoom: number,
  panX: number,
  panY: number,
  cameraOrientation: Quat,
  projection: number,
  telephotoOptical: number,
  cameraPosition: CameraPosition,
  clusterOrientation: Quat,
  clusterPosition: CameraPosition,
  fitFrameAspect: boolean,
  ringExpansion: number,
): KrinkleBounds {
  const corners = [[0, 0], [100, 0], [100, 100], [0, 100]].map(([x, y]) => inverseProject(
    x, y, info, rect, rotationDeg, zoom, panX, panY, cameraOrientation, projection,
    telephotoOptical, cameraPosition, clusterOrientation, clusterPosition, fitFrameAspect,
  ));
  const expansion = info.circumradius * 1.3 + ringExpansion + info.tileLength * 0.1;
  return {
    minX: Math.min(...corners.map(point => point.x)) - expansion,
    maxX: Math.max(...corners.map(point => point.x)) + expansion,
    minY: Math.min(...corners.map(point => point.y)) - expansion,
    maxY: Math.max(...corners.map(point => point.y)) + expansion,
  };
}

export function KrinkleInspector({
  options,
  colorStructure,
  spiralTightness,
  spiralSource,
  spiralDirection,
  spiralArmCount,
  rotationDeg,
  zoom,
  cameraPosition,
  clusterPosition,
  clusterOrientation,
  panX,
  panY,
  cameraOrientation,
  interactionMode,
  projection,
  telephotoOptical,
  lineWidth,
  lineColor,
  lineOpacity,
  knockoutOutline,
  knockoutOutlineColor,
  backgroundColor,
  paletteMode,
  paletteColors,
  paletteOpacity,
  paletteVividness,
  blendMode,
  perlinSettings = DEFAULT_PERLIN_NOISE_SETTINGS,
  showVertices,
  vertexStyle = DEFAULT_VERTEX_RING_STYLE,
  showHudText,
  showCrosshair,
  showAxes,
  fitFrameAspect = false,
  externalCanvasRef,
  exportBlobRef,
  onZoomChange,
  onPanChange,
  onCameraDrag,
  onClusterDrag,
}: KrinkleInspectorProps) {
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const vectorCapture = useHeisenbergVectorSource();
  const glCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const overlayRef = useRef<HTMLCanvasElement | null>(null);
  const invertMaskRef = useRef<HTMLCanvasElement | null>(null);
  const resourcesRef = useRef<GlResources | null>(null);
  const renderRef = useRef<(() => void) | null>(null);
  const cleanExportRef = useRef(false);
  const chunksRef = useRef<LoadedKrinkleChunk[]>([]);
  const pointersRef = useRef(new Map<number, { x: number; y: number }>());
  const gestureRef = useRef<{ kind: 'orbit' | 'twoFinger'; distance?: number; midpoint?: { x: number; y: number }; zoom: number; panX: number; panY: number } | null>(null);
  const requestRef = useRef({ serial: 0, key: '' });
  const [client, setClient] = useState<KrinkleWorkerClient | null>(null);
  const [info, setInfo] = useState<KrinkleInfo | null>(null);
  const [chunks, setChunks] = useState<LoadedKrinkleChunk[]>([]);
  const [status, setStatus] = useState('Starting Krinkle worker…');
  const [viewport, setViewport] = useState({ width: 0, height: 0 });
  const [rendererError, setRendererError] = useState<string | null>(null);

  const workerKey = `${options.m}:${options.k}:${options.t}:${Number(options.offset)}:${options.arrangement}`;
  useEffect(() => {
    const resources = resourcesRef.current;
    if (resources) {
      resources.chunks.forEach(chunk => {
        resources.gl.deleteBuffer(chunk.instance);
        chunk.colors.forEach(buffer => resources.gl.deleteBuffer(buffer));
      });
      resources.chunks.clear();
    }
    setClient(null);
    setInfo(null);
    setChunks([]);
    chunksRef.current = [];
    requestRef.current = { serial: requestRef.current.serial + 1, key: '' };
    let next: KrinkleWorkerClient;
    try {
      next = new KrinkleWorkerClient(options);
    } catch (error) {
      setStatus(error instanceof Error ? error.message : 'Could not start the Krinkle geometry worker.');
      return;
    }
    setClient(next);
    setStatus('Building the tile rule in a worker…');
    next.ready.then(value => {
      setInfo(value);
      setStatus(value.armCounts
        ? `Verified fan-arm lineage available · ${value.armCounts.counterclockwise} counterclockwise / ${value.armCounts.clockwise} clockwise arms`
        : 'Verified arm lineage unavailable for this arrangement · spiral coloring uses visual fields');
    }).catch(error => setStatus(error.message));
    return () => next.dispose();
    // workerKey intentionally captures the exact worker options.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [workerKey]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const observer = new ResizeObserver(() => {
      const rect = canvas.getBoundingClientRect();
      setViewport(current => current.width === rect.width && current.height === rect.height
        ? current
        : { width: rect.width, height: rect.height });
    });
    observer.observe(canvas);
    const rect = canvas.getBoundingClientRect();
    setViewport({ width: rect.width, height: rect.height });
    return () => observer.disconnect();
  }, []);

  const visibleBounds = useMemo(() => {
    if (!info || viewport.width <= 0 || viewport.height <= 0) return null;
    return getVisibleSourceBounds(
      info, viewport, rotationDeg, zoom, panX, panY, cameraOrientation, projection,
      telephotoOptical, cameraPosition, clusterOrientation, clusterPosition, fitFrameAspect,
      vertexStyle.rings ? vertexStyle.radius + vertexStyle.tolerance : 0,
    );
  }, [
    cameraOrientation, cameraPosition, clusterOrientation, clusterPosition, fitFrameAspect,
    info, panX, panY, projection, rotationDeg, telephotoOptical, vertexStyle.radius,
    vertexStyle.rings, vertexStyle.tolerance, viewport, zoom,
  ]);
  const visibleVertexOccurrences = useMemo(() => {
    if (!info || !visibleBounds) return 0;
    let count = 0;
    chunks.forEach(chunk => {
      const floats = new Float32Array(chunk.buffer);
      for (let index = 0; index < chunk.count; index += 1) {
        const word = index * 7;
        const x = chunk.origin[0] + floats[word];
        const y = chunk.origin[1] + floats[word + 1];
        if (x >= visibleBounds.minX && x <= visibleBounds.maxX
          && y >= visibleBounds.minY && y <= visibleBounds.maxY) count += info.outline.length;
      }
    });
    return count;
  }, [chunks, info, visibleBounds]);
  const vertexBudgetExceeded = !!info
    && (showVertices || vertexStyle.rings)
    && visibleVertexOccurrences > MAX_RING_TRIANGLE_VERTICES;
  const vertexGeometry = useMemo(() => {
    if (!info || !visibleBounds || (!showVertices && !vertexStyle.secondaryVertices && !vertexStyle.rings) || vertexBudgetExceeded) return vertexGeometryFromPolygons([]);
    const polygons: KrinklePoint[][] = [];
    chunks.forEach(chunk => {
      const floats = new Float32Array(chunk.buffer);
      const flags = new Uint32Array(chunk.buffer);
      for (let index = 0; index < chunk.count; index += 1) {
        const word = index * 7;
        const turn = flags[word + 4] & 255;
        const angle = turn * 2 * Math.PI / info.directions;
        const cosine = Math.cos(angle), sine = Math.sin(angle);
        const center = { x: chunk.origin[0] + floats[word], y: chunk.origin[1] + floats[word + 1] };
        if (center.x < visibleBounds.minX || center.x > visibleBounds.maxX
          || center.y < visibleBounds.minY || center.y > visibleBounds.maxY) continue;
        polygons.push(info.outline.map(point => {
          const dx = point.x - info.qHalf.x;
          const dy = point.y - info.qHalf.y;
          return { x: center.x + dx * cosine - dy * sine, y: center.y + dx * sine + dy * cosine };
        }));
      }
    });
    return vertexGeometryFromPolygons(polygons);
  }, [chunks, info, showVertices, vertexBudgetExceeded, vertexStyle.secondaryVertices, vertexStyle.rings, visibleBounds]);
  vectorCapture.current = () => {
    if (!info || !visibleBounds || !canvasRef.current) throw new Error('Krinkle geometry is still loading. Try export once its tiles appear.');
    const rect = canvasRef.current.getBoundingClientRect();
    const polygons: ProjectedPolygon[] = [];
    const pad = Math.max(...info.outline.map(p => Math.hypot(p.x - info.qHalf.x, p.y - info.qHalf.y)));
    for (const chunk of chunks) {
      const floats = new Float32Array(chunk.buffer), flags = new Uint32Array(chunk.buffer);
      const colors = chunkColors(chunk, info, colorStructure, paletteMode, paletteColors, perlinSettings,
        spiralTightness, paletteVividness, spiralSource, spiralDirection, spiralArmCount);
      for (let i = 0; i < chunk.count; i++) {
        const word = i * 7, angle = (flags[word + 4] & 255) * 2 * Math.PI / info.directions;
        const center = { x: chunk.origin[0] + floats[word], y: chunk.origin[1] + floats[word + 1] };
        if (center.x < visibleBounds.minX - pad || center.x > visibleBounds.maxX + pad ||
            center.y < visibleBounds.minY - pad || center.y > visibleBounds.maxY + pad) continue;
        polygons.push({ fill: { color: '#' + Array.from(colors.slice(i * 4, i * 4 + 3))
          .map(c => Math.round(Math.max(0, Math.min(1, c)) * 255).toString(16).padStart(2, '0')).join(''),
          opacity: Math.max(0, Math.min(1, paletteOpacity)) }, vertices: info.outline.map(point => {
          const dx = point.x - info.qHalf.x, dy = point.y - info.qHalf.y;
          return { x: center.x + dx * Math.cos(angle) - dy * Math.sin(angle),
            y: center.y + dx * Math.sin(angle) + dy * Math.cos(angle) };
        }) });
        if (polygons.length > 10_000) throw new Error('Too many visible Krinkle tiles. Zoom in before exporting; no tiles have been discarded.');
      }
    }
    const frame = getCenteredSquareFrame(rect.width, rect.height);
    return projectedGridPacket('Krinkle · currently loaded visible tiles', polygons, point => {
      const p = projectKrinklePoint(point, info, rect, rotationDeg, zoom, panX, panY, cameraOrientation,
        projection, telephotoOptical, cameraPosition, clusterOrientation, clusterPosition, fitFrameAspect);
      return { x: frame.offsetX + p.x / 100 * frame.size, y: frame.offsetY + p.y / 100 * frame.size, visible: p.visible };
    }, rect.width, rect.height, lineColor);
  };
  const effectiveVertexStyle = vertexBudgetExceeded ? { ...vertexStyle, rings: false } : vertexStyle;
  const effectiveShowVertices = showVertices && !vertexBudgetExceeded;
  const vertexAnalysis = useVertexRingAnalysis(vertexGeometry, effectiveVertexStyle);

  useEffect(() => {
    if (!client || !info || !visibleBounds) return;
    const size = info.chunkSize;
    const chunkBounds = [
      Math.floor(visibleBounds.minX / size), Math.floor((visibleBounds.maxX - 1e-9) / size),
      Math.floor(visibleBounds.minY / size), Math.floor((visibleBounds.maxY - 1e-9) / size),
    ];
    const key = chunkBounds.join(',');
    if (requestRef.current.key === key) return;
    requestRef.current.key = key;
    const serial = ++requestRef.current.serial;
    setStatus('Loading visible tile chunks…');
    client.chunksForBounds(visibleBounds, size).then(nextChunks => {
      if (requestRef.current.serial !== serial) return;
      chunksRef.current = nextChunks;
      setChunks(nextChunks);
      setStatus(`${nextChunks.reduce((sum, chunk) => sum + chunk.count, 0).toLocaleString()} visible tiles · worker chunks cached as you move`);
    }).catch(error => {
      if (requestRef.current.serial !== serial) return;
      chunksRef.current = [];
      setChunks([]);
      setStatus(error instanceof Error ? error.message : 'Could not load this tile region.');
    });
  }, [
    client, info, visibleBounds,
  ]);

  useEffect(() => {
    const canvas = glCanvasRef.current;
    if (!canvas) return;
    const onContextLost = (event: Event) => {
      event.preventDefault();
      setRendererError('WebGL2 context was lost. Reload the app to restore the Krinkle view.');
    };
    canvas.addEventListener('webglcontextlost', onContextLost);
    let resources: GlResources;
    try {
      const gl = canvas.getContext('webgl2', { antialias: false, preserveDrawingBuffer: true });
      if (!gl) throw new Error('WebGL2 is not available in this browser.');
      const { program, uniforms } = createProgram(gl);
      const fillBuffer = gl.createBuffer();
      const outlineBuffer = gl.createBuffer();
      if (!fillBuffer || !outlineBuffer) throw new Error('Could not allocate Krinkle tile geometry.');
      resources = {
        gl, program, fillBuffer, outlineBuffer, uniforms, chunks: new Map(),
        fillVertexCount: 0, outlineVertexCount: 0, shapeSignature: '',
      };
      resourcesRef.current = resources;
      gl.enable(gl.BLEND);
      gl.disable(gl.CULL_FACE);
      gl.disable(gl.DEPTH_TEST);
    } catch (error) {
      setRendererError(error instanceof Error ? error.message : 'Could not start the Krinkle renderer.');
      canvas.removeEventListener('webglcontextlost', onContextLost);
      return;
    }

    return () => {
      canvas.removeEventListener('webglcontextlost', onContextLost);
      const gl = resources.gl;
      resources.chunks.forEach(chunk => {
        gl.deleteBuffer(chunk.instance);
        chunk.colors.forEach(buffer => gl.deleteBuffer(buffer));
      });
      gl.deleteBuffer(resources.fillBuffer);
      gl.deleteBuffer(resources.outlineBuffer);
      gl.deleteProgram(resources.program);
      resourcesRef.current = null;
    };
  }, []);

  useEffect(() => {
    if (externalCanvasRef) externalCanvasRef.current = canvasRef.current;
    return () => { if (externalCanvasRef) externalCanvasRef.current = null; };
  }, [externalCanvasRef]);

  useEffect(() => {
    const drawFrame = () => {
      const canvas = glCanvasRef.current;
      const output = canvasRef.current;
      const overlay = overlayRef.current;
      const resources = resourcesRef.current;
      if (!canvas || !output || !overlay || !resources || rendererError) return;
      const gl = resources.gl;
      const rect = output.getBoundingClientRect();
      if (rect.width <= 0 || rect.height <= 0) return;
      const dpr = Math.min(window.devicePixelRatio || 1, 2);
      const pixelWidth = Math.max(1, Math.round(rect.width * dpr));
      const pixelHeight = Math.max(1, Math.round(rect.height * dpr));
      if (canvas.width !== pixelWidth || canvas.height !== pixelHeight) {
        canvas.width = pixelWidth;
        canvas.height = pixelHeight;
      }
      if (output.width !== pixelWidth || output.height !== pixelHeight) {
        output.width = pixelWidth;
        output.height = pixelHeight;
      }
      if (overlay.width !== pixelWidth || overlay.height !== pixelHeight) {
        overlay.width = pixelWidth;
        overlay.height = pixelHeight;
      }
      gl.viewport(0, 0, pixelWidth, pixelHeight);
      gl.clearColor(0, 0, 0, 0);
      gl.clear(gl.COLOR_BUFFER_BIT);
      const context = overlay.getContext('2d');
      if (!context) return;
      const outputContext = output.getContext('2d');
      if (!outputContext) return;
      outputContext.setTransform(1, 0, 0, 1, 0, 0);
      outputContext.globalCompositeOperation = 'source-over';
      outputContext.fillStyle = backgroundColor;
      outputContext.fillRect(0, 0, pixelWidth, pixelHeight);
      context.setTransform(dpr, 0, 0, dpr, 0, 0);
      context.clearRect(0, 0, rect.width, rect.height);
      if (!info) return;

      const meshKey = `${options.m}:${options.k}:${options.t}:${Number(options.offset)}`;
      if (resources.shapeSignature !== meshKey) {
        const meshes = buildMeshes(info);
        gl.bindBuffer(gl.ARRAY_BUFFER, resources.fillBuffer);
        gl.bufferData(gl.ARRAY_BUFFER, meshes.fill, gl.STATIC_DRAW);
        gl.bindBuffer(gl.ARRAY_BUFFER, resources.outlineBuffer);
        gl.bufferData(gl.ARRAY_BUFFER, meshes.outline, gl.STATIC_DRAW);
        resources.fillVertexCount = meshes.fill.length / 2;
        resources.outlineVertexCount = meshes.outline.length / 5;
        resources.shapeSignature = meshKey;
      }
      const frame = getCenteredSquareFrame(rect.width, rect.height);
      const frameAspect = fitFrameAspect ? Math.max(1, rect.width / Math.max(1, rect.height)) : 1;
      const scale = 9 / Math.max(info.tileLength, 1e-9) * Math.min(frameAspect, 1.78);
      const glFrame = new Float32Array([frame.offsetX * dpr, frame.offsetY * dpr, frame.size * dpr]);
      const uniforms = resources.uniforms;
      gl.useProgram(resources.program);
      gl.uniform2f(uniforms.uWorldCenter, info.center.x, info.center.y);
      gl.uniform1f(uniforms.uScale, scale);
      gl.uniform1f(uniforms.uZoom, zoom);
      gl.uniform2f(uniforms.uPan, panX, panY);
      gl.uniform1f(uniforms.uRotation, rotationDeg * Math.PI / 180);
      gl.uniform1f(uniforms.uProjection, projection);
      gl.uniform1f(uniforms.uTelephotoOptical, telephotoOptical);
        gl.uniform4fv(uniforms.uCameraQuat, [cameraOrientation.x, cameraOrientation.y, cameraOrientation.z, cameraOrientation.w]);
        gl.uniform4fv(uniforms.uClusterQuat, [clusterOrientation.x, clusterOrientation.y, clusterOrientation.z, clusterOrientation.w]);
      gl.uniform3fv(uniforms.uCameraPosition, cameraPosition);
      gl.uniform3fv(uniforms.uClusterPosition, clusterPosition);
      gl.uniform2f(uniforms.uViewport, pixelWidth, pixelHeight);
      gl.uniform3fv(uniforms.uFrame, glFrame);
      gl.uniform1f(uniforms.uTurnAngle, 2 * Math.PI / info.directions);
      gl.uniform1f(uniforms.uPaletteOpacity, Math.max(0, Math.min(1, paletteOpacity)));
      gl.uniform1f(uniforms.uLineOpacity, Math.max(0, Math.min(1, lineOpacity)));
      gl.uniform4fv(uniforms.uLineColor, hexRgba(lineColor));
       const lineWorldScale = 50 / Math.max(frame.size * scale * zoom, 1e-5);
       const lineWorldWidth = lineWidth <= 0 ? 0 : lineWidth * lineWorldScale;
       const knockoutWorldWidth = Math.max(0, knockoutOutline) * lineWorldScale;
      gl.uniform1f(uniforms.uLineWidthWorld, lineWorldWidth);
      gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);

      chunksRef.current.forEach(chunk => {
        const gpu = ensureGlChunk(
          resources, chunk, info, colorStructure, paletteMode, paletteColors,
          perlinSettings, spiralTightness, paletteVividness,
          spiralSource, spiralDirection, spiralArmCount,
        );
        if (!gpu || chunk.count === 0) return;
        gl.uniform2f(uniforms.uChunkOrigin, chunk.origin[0], chunk.origin[1]);
        setInstanceAttributes(gl, gpu.instance);
        gl.bindBuffer(gl.ARRAY_BUFFER, gpu.color);
        gl.enableVertexAttribArray(4);
        gl.vertexAttribPointer(4, 4, gl.FLOAT, false, 16, 0);
        gl.vertexAttribDivisor(4, 1);
        gl.uniform1i(uniforms.uIsOutline, 0);
        setBufferAttribute(gl, resources.fillBuffer, 0, 2, 0, 0);
        gl.disableVertexAttribArray(5);
        gl.disableVertexAttribArray(6);
        gl.vertexAttrib2f(5, 0, 0);
        gl.vertexAttrib1f(6, 0);
        gl.drawArraysInstanced(gl.TRIANGLES, 0, resources.fillVertexCount, chunk.count);
         if (lineWidth > 0 && lineOpacity > 0) {
          gl.uniform1i(uniforms.uIsOutline, 1);
          gl.bindBuffer(gl.ARRAY_BUFFER, resources.outlineBuffer);
          gl.enableVertexAttribArray(0);
          gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 20, 0);
          gl.enableVertexAttribArray(5);
          gl.vertexAttribPointer(5, 2, gl.FLOAT, false, 20, 8);
          gl.enableVertexAttribArray(6);
          gl.vertexAttribPointer(6, 1, gl.FLOAT, false, 20, 16);
           if (knockoutWorldWidth > 0) {
             gl.uniform4fv(uniforms.uLineColor, hexRgba(knockoutOutlineColor));
             gl.uniform1f(uniforms.uLineWidthWorld, lineWorldWidth + knockoutWorldWidth);
             gl.drawArraysInstanced(gl.TRIANGLES, 0, resources.outlineVertexCount, chunk.count);
           }
           gl.uniform4fv(uniforms.uLineColor, hexRgba(lineColor));
           gl.uniform1f(uniforms.uLineWidthWorld, lineWorldWidth);
          gl.drawArraysInstanced(gl.TRIANGLES, 0, resources.outlineVertexCount, chunk.count);
        }
      });
      const project = (point: { x: number; y: number; z?: number }) => {
        const projected = projectKrinklePoint(
          point, info, rect, rotationDeg, zoom, panX, panY, cameraOrientation,
          projection, telephotoOptical, cameraPosition, clusterOrientation, clusterPosition, fitFrameAspect,
        );
        return {
          x: frame.offsetX + projected.x / 100 * frame.size,
          y: frame.offsetY + projected.y / 100 * frame.size,
          visible: projected.visible,
        };
      };
      drawVertexRings(
        context, vertexGeometry, project, effectiveVertexStyle, effectiveShowVertices,
        vertexAnalysis, rect.width, rect.height, cleanExportRef.current, blendMode,
      );
      if (!cleanExportRef.current) {
        if (showCrosshair) {
          context.strokeStyle = 'rgba(100,116,139,0.24)';
          context.lineWidth = 0.6;
          context.beginPath();
          context.moveTo(rect.width * 0.08, rect.height * 0.5);
          context.lineTo(rect.width * 0.92, rect.height * 0.5);
          context.moveTo(rect.width * 0.5, rect.height * 0.08);
          context.lineTo(rect.width * 0.5, rect.height * 0.92);
          context.stroke();
        }
        if (showAxes) {
          context.strokeStyle = '#ef4444';
          context.lineWidth = 1.5;
          context.beginPath();
          context.moveTo(rect.width * 0.5, rect.height * 0.5);
          context.lineTo(rect.width * 0.5 + 18, rect.height * 0.5);
          context.stroke();
          context.strokeStyle = '#22c55e';
          context.beginPath();
          context.moveTo(rect.width * 0.5, rect.height * 0.5);
          context.lineTo(rect.width * 0.5, rect.height * 0.5 - 18);
          context.stroke();
        }
        if (showHudText) {
          context.font = '10px monospace';
          context.fillStyle = lineColor;
          const visible = chunksRef.current.reduce((sum, chunk) => sum + chunk.count, 0);
          context.fillText(
            `MODULO KRINKLE · (${info.m}, ${info.k}, ${info.directions}) · ${info.arrangement.toUpperCase()} · ${visible.toLocaleString()} TILES`,
            12, rect.height - 14, Math.max(1, rect.width - 24),
          );
        }
      }
      if (rendererError) {
        context.fillStyle = 'rgba(15,23,42,0.9)';
        context.fillRect(8, 8, rect.width - 16, 52);
        context.fillStyle = '#fecaca';
        context.font = '12px sans-serif';
        context.fillText(rendererError, 16, 30, rect.width - 32);
      }
      if (vertexBudgetExceeded) {
        context.fillStyle = 'rgba(15,23,42,0.88)';
        context.fillRect(8, 8, Math.min(rect.width - 16, 390), 38);
        context.fillStyle = '#fde68a';
        context.font = '11px sans-serif';
        context.fillText('Zoom in to use vertex overlays at this tile density.', 16, 31);
      }
      let geometrySource: HTMLCanvasElement = canvas;
      if (blendMode === 'invert') {
        let mask = invertMaskRef.current;
        if (!mask) {
          mask = document.createElement('canvas');
          invertMaskRef.current = mask;
        }
        if (mask.width !== pixelWidth || mask.height !== pixelHeight) {
          mask.width = pixelWidth;
          mask.height = pixelHeight;
        }
        const maskContext = mask.getContext('2d');
        if (!maskContext) return;
        maskContext.setTransform(1, 0, 0, 1, 0, 0);
        maskContext.clearRect(0, 0, pixelWidth, pixelHeight);
        maskContext.globalCompositeOperation = 'source-over';
        maskContext.drawImage(canvas, 0, 0);
        maskContext.globalCompositeOperation = 'source-in';
        maskContext.fillStyle = '#ffffff';
        maskContext.fillRect(0, 0, pixelWidth, pixelHeight);
        geometrySource = mask;
      }
      outputContext.globalCompositeOperation = spectreCompositeOperation(blendMode);
      outputContext.drawImage(geometrySource, 0, 0);
      outputContext.globalCompositeOperation = 'source-over';
      outputContext.globalCompositeOperation = spectreCompositeOperation(blendMode);
      outputContext.drawImage(overlay, 0, 0);
      outputContext.globalCompositeOperation = 'source-over';
    };
    renderRef.current = drawFrame;
    drawFrame();
  }, [
    backgroundColor, blendMode, cameraOrientation, cameraPosition, chunks, clusterOrientation,
    clusterPosition, colorStructure, fitFrameAspect, info, lineColor, lineOpacity, lineWidth,
    knockoutOutline, knockoutOutlineColor,
    paletteColors, paletteMode, paletteOpacity, paletteVividness, panX, panY, perlinSettings,
    projection, rendererError, rotationDeg, showAxes, showCrosshair, showHudText, showVertices,
    spiralTightness, spiralSource, spiralDirection, spiralArmCount,
    vertexAnalysis, vertexBudgetExceeded, vertexGeometry, vertexStyle, zoom,
    telephotoOptical,
  ]);

  useEffect(() => {
    if (!exportBlobRef) return;
    exportBlobRef.current = async () => {
      await vertexAnalysis.waitUntilReady();
      const canvas = canvasRef.current;
      if (!canvas || !renderRef.current) return null;
      cleanExportRef.current = true;
      renderRef.current();
      const composite = document.createElement('canvas');
      composite.width = canvas.width;
      composite.height = canvas.height;
      const context = composite.getContext('2d');
      if (!context) {
        cleanExportRef.current = false;
        return null;
      }
      context.drawImage(canvas, 0, 0);
      cleanExportRef.current = false;
      renderRef.current();
      return new Promise(resolve => composite.toBlob(blob => resolve(blob), 'image/jpeg', 0.95));
    };
    return () => { exportBlobRef.current = null; };
  }, [exportBlobRef, vertexAnalysis.waitUntilReady]);

  const viewportPoint = (canvas: HTMLCanvasElement, clientX: number, clientY: number) => {
    const rect = canvas.getBoundingClientRect();
    const frame = getCenteredSquareFrame(rect.width, rect.height);
    return {
      x: frame.size > 0 ? (clientX - rect.left - frame.offsetX) / frame.size * 100 : 50,
      y: frame.size > 0 ? (clientY - rect.top - frame.offsetY) / frame.size * 100 : 50,
    };
  };

  return (
    <div style={{ position: 'absolute', inset: 0, pointerEvents: 'none' }}>
      <div style={{ position: 'absolute', inset: 20, backgroundColor, isolation: 'isolate', overflow: 'hidden' }}>
        <canvas ref={glCanvasRef} aria-hidden="true" style={{ display: 'none' }} />
        <canvas
          ref={canvasRef}
          aria-label="Modulo Krinkle plane tiling"
          data-visible-vertex-occurrences={visibleVertexOccurrences}
          data-unique-vertex-count={vertexGeometry.vertices.length}
          data-vertex-budget-exceeded={vertexBudgetExceeded}
          style={{
            position: 'absolute', inset: 0, width: '100%', height: '100%',
            display: 'block', touchAction: 'none', pointerEvents: 'none',
          }}
        />
        <canvas
          ref={overlayRef}
          aria-label="Krinkle camera and vertex controls"
          onPointerDown={event => {
            pointersRef.current.set(event.pointerId, { x: event.clientX, y: event.clientY });
            event.currentTarget.setPointerCapture(event.pointerId);
            const pointers = Array.from(pointersRef.current.values());
            if (pointers.length >= 2) {
              const [first, second] = pointers;
              gestureRef.current = {
                kind: 'twoFinger',
                distance: Math.hypot(second.x - first.x, second.y - first.y),
                midpoint: { x: (first.x + second.x) / 2, y: (first.y + second.y) / 2 },
                zoom, panX, panY,
              };
            } else gestureRef.current = { kind: 'orbit', zoom, panX, panY };
          }}
          onPointerMove={event => {
            const previous = pointersRef.current.get(event.pointerId);
            if (!previous) return;
            event.preventDefault();
            const dx = event.clientX - previous.x, dy = event.clientY - previous.y;
            pointersRef.current.set(event.pointerId, { x: event.clientX, y: event.clientY });
            const pointers = Array.from(pointersRef.current.values());
            const gesture = gestureRef.current;
            if (pointers.length >= 2 && gesture?.kind === 'twoFinger') {
              const [first, second] = pointers;
              const distance = Math.hypot(second.x - first.x, second.y - first.y);
              const factor = distance / Math.max(gesture.distance ?? 1, 1);
              const midpoint = { x: (first.x + second.x) / 2, y: (first.y + second.y) / 2 };
              const start = gesture.midpoint ?? midpoint;
              const startScreen = viewportPoint(event.currentTarget, start.x, start.y);
              const nowScreen = viewportPoint(event.currentTarget, midpoint.x, midpoint.y);
              const nextZoom = Math.max(0.05, Math.min(30, gesture.zoom * factor));
              const anchorX = (startScreen.x - 50 - gesture.panX) / Math.max(gesture.zoom, 0.0001);
              const anchorY = (startScreen.y - 50 - gesture.panY) / Math.max(gesture.zoom, 0.0001);
              onZoomChange(nextZoom);
              onPanChange(nowScreen.x - 50 - anchorX * nextZoom, nowScreen.y - 50 - anchorY * nextZoom);
            } else if (pointers.length === 1 && gesture?.kind === 'orbit') {
              if (interactionMode === 'cluster' || event.shiftKey) onClusterDrag(dx, dy);
              else onCameraDrag(dx, dy);
            }
          }}
          onPointerUp={event => {
            const wasTwoFinger = gestureRef.current?.kind === 'twoFinger';
            pointersRef.current.delete(event.pointerId);
            if (pointersRef.current.size === 1) gestureRef.current = { kind: 'orbit', zoom, panX, panY };
            else if (wasTwoFinger || pointersRef.current.size === 0) gestureRef.current = null;
          }}
          onPointerCancel={event => {
            pointersRef.current.delete(event.pointerId);
            gestureRef.current = null;
          }}
          style={{ position: 'absolute', inset: 0, width: '100%', height: '100%', touchAction: 'none', cursor: 'grab', pointerEvents: 'auto' }}
        />
      </div>
      {(status || rendererError) && (
        <div role="status" aria-live="polite" style={{
          position: 'absolute', left: 24, top: 24, maxWidth: 'min(520px, calc(100% - 48px))',
          padding: '6px 9px', color: rendererError ? '#fecaca' : '#cbd5e1',
          background: 'rgba(15,23,42,0.82)', border: '1px solid rgba(148,163,184,0.18)',
          borderRadius: 5, fontSize: 10, lineHeight: 1.4, pointerEvents: 'none',
        }}>{rendererError || status}</div>
      )}
    </div>
  );
}
