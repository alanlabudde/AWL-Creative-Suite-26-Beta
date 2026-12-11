export const SPLAT_SEGMENT_STRIDE = 6;

export type SplatBrushMode = "ink" | "dry" | "fur";
export type SplatColorMode = "depth" | "pattern";

export interface SplatBrushCamera {
  width: number;
  height: number;
  devicePixelRatio?: number;
  zoom: number;
  panX: number;
  panY: number;
  rotation: number;
}

export interface SplatBrushStyle {
  mode: SplatBrushMode;
  colorMode: SplatColorMode;
  colorA: string;
  colorB: string;
  backgroundColor: string;
  minDepth: number;
  maxDepth: number;
  taperThick: number;
  taperThin: number;
  colorCycle: number;
  colorPhase: number;
  colorSteps: number;
  dotMode?: boolean;
  dotSpacing?: number;
  patternPalette?: readonly string[];
  furPadding?: number;
}

export const DEFAULT_SPLAT_PATTERN_PALETTE = [
  "#ff6b6b", "#f7a541", "#f3d34a", "#7bc96f", "#35c6a0",
  "#35b7d8", "#4d8de0", "#7567df", "#a86adf", "#dc68c2",
  "#ff8fbb", "#bb8f68", "#96a3ad", "#c8e36a", "#55a6a0",
  "#d78b56", "#eee7dc",
] as const;

export function normalizeSplatDepth(depth: number, minDepth: number, maxDepth: number): number {
  if (maxDepth <= minDepth) return 0;
  return Math.max(0, Math.min(1, (depth - minDepth) / (maxDepth - minDepth)));
}

export function getSplatLevelColorT(
  normalizedDepth: number,
  repeat: number,
  shift: number,
  bands: number,
): number {
  const t0 = Math.max(0, Math.min(1, normalizedDepth));
  const wrappedShift = ((shift % 1) + 1) % 1;
  const endpointPreserving = Math.abs(repeat - 1) < 0.000001 && wrappedShift === 0;
  let t = endpointPreserving
    ? t0
    : (((t0 * repeat + wrappedShift) % 1) + 1) % 1;

  const bandCount = Math.floor(bands);
  if (bandCount >= 2) {
    const index = Math.min(bandCount - 1, Math.floor(t * bandCount));
    t = index / (bandCount - 1);
  }
  return Math.max(0, Math.min(1, t));
}

const VERTEX_SHADER = `#version 300 es
precision highp float;
precision highp int;

layout(location = 0) in vec2 aCorner;
layout(location = 1) in vec4 aSegment;
layout(location = 2) in vec2 aMeta;

uniform vec2 uViewport;
uniform vec2 uPan;
uniform float uZoom;
uniform float uRotation;
uniform float uDpr;
uniform float uMinDepth;
uniform float uDepthRange;
uniform float uTaperThick;
uniform float uTaperThin;
uniform float uFurPadding;
uniform int uBrushMode;

out vec2 vLocal;
out float vLength;
out float vRadius;
out float vPadding;
out float vDepthT;
flat out float vPatternId;
flat out float vSeed;

void main() {
  float cosine = cos(uRotation);
  float sine = sin(uRotation);
  mat2 rotation = mat2(cosine, sine, -sine, cosine);
  vec2 center = uViewport * 0.5 + uPan * uDpr;
  vec2 pointA = rotation * aSegment.xy * uZoom * uDpr + center;
  vec2 pointB = rotation * aSegment.zw * uZoom * uDpr + center;
  vec2 segment = pointB - pointA;
  float segmentLength = length(segment);
  vec2 tangent = segmentLength > 0.0001 ? segment / segmentLength : vec2(1.0, 0.0);
  vec2 normal = vec2(-tangent.y, tangent.x);

  float depthT = uDepthRange <= 0.0
    ? 0.0
    : clamp((aMeta.x - uMinDepth) / uDepthRange, 0.0, 1.0);
  float lineWidth = mix(uTaperThick, uTaperThin, depthT) * uDpr;
  float radius = max(0.55, lineWidth * 0.5);
  float padding = uBrushMode == 2
    ? max(4.0 * uDpr, uFurPadding * uDpr)
    : uBrushMode == 1 ? max(1.5 * uDpr, radius * 0.32) : 0.0;
  float outerRadius = radius + padding;
  float along = aCorner.x * (segmentLength + 2.0 * outerRadius) - outerRadius;
  float across = aCorner.y * outerRadius;
  vec2 screen = pointA + tangent * along + normal * across;

  vec2 clip = vec2(screen.x / uViewport.x * 2.0 - 1.0, 1.0 - screen.y / uViewport.y * 2.0);
  gl_Position = vec4(clip, 0.0, 1.0);
  vLocal = vec2(along, across);
  vLength = segmentLength;
  vRadius = radius;
  vPadding = padding;
  vDepthT = depthT;
  vPatternId = aMeta.y;
  float seedInput = dot(aSegment.xy + aSegment.zw * 0.37, vec2(12.9898, 78.233))
    + aMeta.x * 19.19 + aMeta.y * 7.13;
  vSeed = fract(sin(seedInput) * 43758.5453);
}`;

const FRAGMENT_SHADER = `#version 300 es
precision highp float;
precision highp int;

in vec2 vLocal;
in float vLength;
in float vRadius;
in float vPadding;
in float vDepthT;
flat in float vPatternId;
flat in float vSeed;

uniform int uBrushMode;
uniform int uColorMode;
uniform int uColorSteps;
uniform float uColorCycle;
uniform float uColorPhase;
uniform float uDotSpacing;
uniform int uDotMode;
uniform vec3 uColorA;
uniform vec3 uColorB;
uniform vec3 uPatternPalette[17];

out vec4 outColor;

float capsuleDistance(vec2 p, float segmentLength, float radius) {
  float closestX = clamp(p.x, 0.0, segmentLength);
  return length(p - vec2(closestX, 0.0)) - radius;
}

float hashNoise(float n) {
  return fract(sin(n) * 43758.5453);
}

float valueNoise1D(float x, float seed) {
  float cell = floor(x);
  float blend = fract(x);
  blend = blend * blend * (3.0 - 2.0 * blend);
  return mix(hashNoise(cell + seed), hashNoise(cell + 1.0 + seed), blend);
}

void main() {
  float coreDistance = capsuleDistance(vLocal, vLength, vRadius);
  float antialias = max(fwidth(coreDistance), 0.65);
  float alpha = 1.0 - smoothstep(-antialias, antialias, coreDistance);

  if (uBrushMode == 1) {
    // Long pigment lanes wobble and break up at multiple scales, with a light
    // feathered edge so the result reads as a dry stroke rather than dots.
    float lane = floor((vLocal.y + vRadius + vPadding) * 0.52);
    float broadGrain = valueNoise1D(
      vLocal.x * 0.075 + lane * 7.3,
      vSeed * 101.0 + lane * 13.7
    );
    float fineGrain = hashNoise(
      floor(vLocal.x * 0.82) + floor(vLocal.y * 1.15) * 113.0 + vSeed * 83.0
    );
    float wobble = sin(vLocal.x * 0.045 + vSeed * 17.0 + lane * 0.57) * 0.72;
    float pigmentLane = 0.5 + 0.5 * sin((vLocal.y + wobble) * 2.35 + vSeed * 33.0 + lane * 0.6);
    float pigment = smoothstep(0.24, 0.76, pigmentLane * 0.42 + broadGrain * 0.48 + fineGrain * 0.10);
    float corePigment = mix(0.06, 1.0, pigment);

    float edgeWarp = (broadGrain - 0.5) * vPadding * 0.72;
    float dryDistance = capsuleDistance(vLocal, vLength, vRadius + vPadding + edgeWarp);
    float featheredEdge = 1.0 - smoothstep(-antialias, antialias, dryDistance);
    float outsideCore = smoothstep(vRadius - antialias, vRadius + antialias, abs(vLocal.y));
    float edgeStreak = smoothstep(0.18, 0.72, pigmentLane * 0.62 + broadGrain * 0.38);
    float edgePigment = featheredEdge * outsideCore * edgeStreak * 0.48;
    alpha = max(alpha * corePigment, edgePigment);
  } else if (uBrushMode == 2 && vPadding > 0.0) {
    // Dense, jittered fibers grow from small clumps. Curved tips and varied
    // lengths keep the fringe from reading as evenly spaced parallel strokes.
    float strandSpacing = clamp(vRadius * 0.43, 1.2, 2.0);
    float strandCell = floor((vLocal.x + vSeed * strandSpacing) / strandSpacing);
    float strandSeed = hashNoise(strandCell + floor(vSeed * 4096.0) * 31.7);
    float tuftNoise = valueNoise1D(strandCell * 0.22 + vSeed * 17.0, vSeed * 191.0);
    float tuft = smoothstep(0.16, 0.84, tuftNoise);
    float rootX = strandCell * strandSpacing + strandSpacing * 0.5 - vSeed * strandSpacing
      + (strandSeed - 0.5) * strandSpacing * 0.82;
    float side = vLocal.y < 0.0 ? -1.0 : 1.0;
    float rootJitter = (strandSeed - 0.5) * vRadius * 0.22;
    float strandLengthNoise = hashNoise(strandSeed * 71.0 + 5.3);
    float strandLength = vPadding * (0.20 + 0.46 * strandLengthNoise + 0.34 * tuft);
    float strandLean = (hashNoise(strandSeed * 37.0 + 11.0) - 0.5) * vPadding * 1.35;
    float strandBend = (hashNoise(strandSeed * 53.0 + 23.0) - 0.5) * vPadding * 0.9;
    float strandPhase = hashNoise(strandSeed * 29.0 + 7.0) * 6.28318;
    vec2 strandRoot = vec2(rootX, side * (vRadius + rootJitter));
    vec2 strandTip = vec2(rootX + strandLean, side * (vRadius + strandLength));
    vec2 strandVector = strandTip - strandRoot;
    float strandT = clamp(
      dot(vLocal - strandRoot, strandVector) / max(dot(strandVector, strandVector), 0.001),
      0.0,
      1.0
    );
    vec2 strandPoint = mix(strandRoot, strandTip, strandT);
    strandPoint.x += sin(strandT * 3.14159 + strandPhase) * strandBend;
    strandPoint.y += side * sin(strandT * 3.14159 + strandPhase) * vPadding * 0.08;
    float strandDistance = length(vLocal - strandPoint);
    float strandWidth = mix(max(0.48, vRadius * 0.14), 0.08, strandT)
      * mix(0.62, 1.52, hashNoise(strandSeed * 43.0 + 2.0));
    float strandAa = max(fwidth(strandDistance), 0.45);
    float strandInk = 1.0 - smoothstep(strandWidth - strandAa, strandWidth + strandAa, strandDistance);
    float outsideCore = smoothstep(vRadius - strandAa, vRadius + strandAa, abs(vLocal.y));
    float density = smoothstep(
      0.08,
      0.34,
      hashNoise(strandCell * 23.7 + vSeed * 67.0) + tuft * 0.20
    );
    float filament = strandInk * outsideCore * density * mix(0.62, 1.0, tuft);

    // A faint noisy undercoat connects the fibers without making a soft halo.
    float fringeNoise = valueNoise1D(vLocal.x * 0.19, vSeed * 107.0);
    float clumpNoise = valueNoise1D(floor(vLocal.x / 6.0) + vSeed * 13.0, vSeed * 47.0);
    float fringeWarp = (fringeNoise - 0.5) * vPadding * 0.65;
    float fringeRadius = vRadius + vPadding * (0.60 + clumpNoise * 0.34) + fringeWarp;
    float furDistance = capsuleDistance(vLocal, vLength, fringeRadius);
    float furCoverage = 1.0 - smoothstep(-antialias, antialias, furDistance);
    float undercoatGrain = valueNoise1D(vLocal.x * 0.21 + abs(vLocal.y) * 0.37, vSeed * 83.0);
    float furUndercoat = furCoverage * outsideCore * (0.06 + undercoatGrain * 0.30)
      * mix(0.38, 1.0, clumpNoise);
    alpha = max(alpha, max(filament * 0.96, furUndercoat));
  }

  if (uDotMode == 1) {
    float period = max(vRadius * 2.0 * uDotSpacing, 1.0);
    float nearestDotX = abs(mod(vLocal.x + period * 0.5, period) - period * 0.5);
    float dotDistance = length(vec2(nearestDotX, vLocal.y)) - vRadius;
    alpha *= 1.0 - smoothstep(-antialias, antialias, dotDistance);
  }

  if (alpha < 0.01) discard;
  vec3 color;
  if (uColorMode == 1) {
    int paletteIndex = int(clamp(floor(vPatternId + 0.5), 0.0, 16.0));
    color = uPatternPalette[paletteIndex];
  } else {
    float wrappedShift = fract(uColorPhase);
    bool preserveEndpoint = abs(uColorCycle - 1.0) < 0.000001 && wrappedShift == 0.0;
    float t = preserveEndpoint
      ? vDepthT
      : fract(vDepthT * uColorCycle + wrappedShift);
    if (uColorSteps > 1) {
      int bandIndex = min(uColorSteps - 1, int(floor(t * float(uColorSteps))));
      t = float(bandIndex) / float(uColorSteps - 1);
    }
    color = mix(uColorA, uColorB, clamp(t, 0.0, 1.0));
  }
  outColor = vec4(color, alpha);
}`;

const QUAD_VERTICES = new Float32Array([
  0, -1, 1, -1, 1, 1,
  0, -1, 1, 1, 0, 1,
]);

const INSTANCE_STRIDE_BYTES = SPLAT_SEGMENT_STRIDE * Float32Array.BYTES_PER_ELEMENT;

function compileShader(gl: WebGL2RenderingContext, type: number, source: string, label: string): WebGLShader {
  const shader = gl.createShader(type);
  if (!shader) throw new Error(`Could not allocate the Splat SDF ${label} shader.`);
  gl.shaderSource(shader, source);
  gl.compileShader(shader);
  if (!gl.getShaderParameter(shader, gl.COMPILE_STATUS)) {
    const message = gl.getShaderInfoLog(shader) || "Unknown shader compile error.";
    gl.deleteShader(shader);
    throw new Error(`Splat SDF ${label} shader failed: ${message}`);
  }
  return shader;
}

function createProgram(gl: WebGL2RenderingContext): WebGLProgram {
  const vertex = compileShader(gl, gl.VERTEX_SHADER, VERTEX_SHADER, "vertex");
  const fragment = compileShader(gl, gl.FRAGMENT_SHADER, FRAGMENT_SHADER, "fragment");
  const program = gl.createProgram();
  if (!program) {
    gl.deleteShader(vertex);
    gl.deleteShader(fragment);
    throw new Error("Could not allocate a Splat SDF program.");
  }
  gl.attachShader(program, vertex);
  gl.attachShader(program, fragment);
  gl.linkProgram(program);
  gl.deleteShader(vertex);
  gl.deleteShader(fragment);
  if (!gl.getProgramParameter(program, gl.LINK_STATUS)) {
    const message = gl.getProgramInfoLog(program) || "Could not link the Splat SDF program.";
    gl.deleteProgram(program);
    throw new Error(message);
  }
  return program;
}

function parseHexColor(hex: string): [number, number, number] {
  const clean = hex.trim().replace(/^#/, "");
  const expanded = clean.length === 3 ? clean.split("").map(part => part + part).join("") : clean;
  const value = Number.parseInt(expanded, 16);
  if (!Number.isFinite(value) || expanded.length !== 6) return [1, 1, 1];
  return [((value >> 16) & 255) / 255, ((value >> 8) & 255) / 255, (value & 255) / 255];
}

export class SplatBrushEngine {
  private readonly gl: WebGL2RenderingContext;
  private readonly program: WebGLProgram;
  private readonly vao: WebGLVertexArrayObject;
  private readonly quadBuffer: WebGLBuffer;
  private readonly instanceBuffer: WebGLBuffer;
  private readonly locations: {
    viewport: WebGLUniformLocation | null;
    pan: WebGLUniformLocation | null;
    zoom: WebGLUniformLocation | null;
    rotation: WebGLUniformLocation | null;
    dpr: WebGLUniformLocation | null;
    minDepth: WebGLUniformLocation | null;
    depthRange: WebGLUniformLocation | null;
    taperThick: WebGLUniformLocation | null;
    taperThin: WebGLUniformLocation | null;
    furPadding: WebGLUniformLocation | null;
    brushMode: WebGLUniformLocation | null;
    colorMode: WebGLUniformLocation | null;
    colorSteps: WebGLUniformLocation | null;
    colorCycle: WebGLUniformLocation | null;
    colorPhase: WebGLUniformLocation | null;
    dotMode: WebGLUniformLocation | null;
    dotSpacing: WebGLUniformLocation | null;
    colorA: WebGLUniformLocation | null;
    colorB: WebGLUniformLocation | null;
    patternPalette: WebGLUniformLocation | null;
  };
  private instanceCount = 0;
  private disposed = false;

  constructor(private readonly canvas: HTMLCanvasElement) {
    const gl = canvas.getContext("webgl2", {
      alpha: true,
      antialias: false,
      preserveDrawingBuffer: true,
      premultipliedAlpha: true,
      powerPreference: "low-power",
    });
    if (!gl) throw new Error("WebGL2 is unavailable; switch back to Canvas 2D.");
    this.gl = gl;

    this.program = createProgram(gl);
    const vao = gl.createVertexArray();
    const quadBuffer = gl.createBuffer();
    const instanceBuffer = gl.createBuffer();
    if (!vao || !quadBuffer || !instanceBuffer) {
      if (vao) gl.deleteVertexArray(vao);
      if (quadBuffer) gl.deleteBuffer(quadBuffer);
      if (instanceBuffer) gl.deleteBuffer(instanceBuffer);
      gl.deleteProgram(this.program);
      throw new Error("Could not allocate Splat SDF geometry buffers.");
    }
    this.vao = vao;
    this.quadBuffer = quadBuffer;
    this.instanceBuffer = instanceBuffer;

    gl.bindVertexArray(vao);
    gl.bindBuffer(gl.ARRAY_BUFFER, quadBuffer);
    gl.bufferData(gl.ARRAY_BUFFER, QUAD_VERTICES, gl.STATIC_DRAW);
    gl.enableVertexAttribArray(0);
    gl.vertexAttribPointer(0, 2, gl.FLOAT, false, 0, 0);

    gl.bindBuffer(gl.ARRAY_BUFFER, instanceBuffer);
    gl.bufferData(gl.ARRAY_BUFFER, 0, gl.DYNAMIC_DRAW);
    gl.enableVertexAttribArray(1);
    gl.vertexAttribPointer(1, 4, gl.FLOAT, false, INSTANCE_STRIDE_BYTES, 0);
    gl.vertexAttribDivisor(1, 1);
    gl.enableVertexAttribArray(2);
    gl.vertexAttribPointer(2, 2, gl.FLOAT, false, INSTANCE_STRIDE_BYTES, 4 * Float32Array.BYTES_PER_ELEMENT);
    gl.vertexAttribDivisor(2, 1);
    gl.bindVertexArray(null);
    gl.bindBuffer(gl.ARRAY_BUFFER, null);

    this.locations = {
      viewport: gl.getUniformLocation(this.program, "uViewport"),
      pan: gl.getUniformLocation(this.program, "uPan"),
      zoom: gl.getUniformLocation(this.program, "uZoom"),
      rotation: gl.getUniformLocation(this.program, "uRotation"),
      dpr: gl.getUniformLocation(this.program, "uDpr"),
      minDepth: gl.getUniformLocation(this.program, "uMinDepth"),
      depthRange: gl.getUniformLocation(this.program, "uDepthRange"),
      taperThick: gl.getUniformLocation(this.program, "uTaperThick"),
      taperThin: gl.getUniformLocation(this.program, "uTaperThin"),
      furPadding: gl.getUniformLocation(this.program, "uFurPadding"),
      brushMode: gl.getUniformLocation(this.program, "uBrushMode"),
      colorMode: gl.getUniformLocation(this.program, "uColorMode"),
      colorSteps: gl.getUniformLocation(this.program, "uColorSteps"),
      colorCycle: gl.getUniformLocation(this.program, "uColorCycle"),
      colorPhase: gl.getUniformLocation(this.program, "uColorPhase"),
      dotMode: gl.getUniformLocation(this.program, "uDotMode"),
      dotSpacing: gl.getUniformLocation(this.program, "uDotSpacing"),
      colorA: gl.getUniformLocation(this.program, "uColorA"),
      colorB: gl.getUniformLocation(this.program, "uColorB"),
      patternPalette: gl.getUniformLocation(this.program, "uPatternPalette[0]"),
    };
  }

  resize(width: number, height: number, devicePixelRatio = 1): void {
    this.assertUsable();
    const dpr = Math.max(1, devicePixelRatio);
    const pixelWidth = Math.max(1, Math.round(width * dpr));
    const pixelHeight = Math.max(1, Math.round(height * dpr));
    if (this.canvas.width !== pixelWidth) this.canvas.width = pixelWidth;
    if (this.canvas.height !== pixelHeight) this.canvas.height = pixelHeight;
    this.gl.viewport(0, 0, pixelWidth, pixelHeight);
  }

  uploadSegments(buffer: Float32Array, count: number): void {
    this.assertUsable();
    const safeCount = Math.max(0, Math.floor(count));
    if (safeCount * SPLAT_SEGMENT_STRIDE > buffer.length) {
      throw new RangeError("The Splat SDF segment buffer is shorter than count × stride.");
    }
    this.gl.bindBuffer(this.gl.ARRAY_BUFFER, this.instanceBuffer);
    const upload = safeCount * SPLAT_SEGMENT_STRIDE === buffer.length
      ? buffer
      : buffer.subarray(0, safeCount * SPLAT_SEGMENT_STRIDE);
    this.gl.bufferData(this.gl.ARRAY_BUFFER, upload, this.gl.DYNAMIC_DRAW);
    this.gl.bindBuffer(this.gl.ARRAY_BUFFER, null);
    this.instanceCount = safeCount;
  }

  render(camera: SplatBrushCamera, style: SplatBrushStyle): void {
    this.assertUsable();
    const gl = this.gl;
    const dpr = Math.max(1, camera.devicePixelRatio ?? 1);
    this.resize(camera.width, camera.height, dpr);
    gl.clearColor(0, 0, 0, 0);
    gl.clear(gl.COLOR_BUFFER_BIT);
    if (this.instanceCount === 0) return;

    gl.useProgram(this.program);
    gl.uniform2f(this.locations.viewport, this.canvas.width, this.canvas.height);
    gl.uniform2f(this.locations.pan, camera.panX, camera.panY);
    gl.uniform1f(this.locations.zoom, camera.zoom);
    gl.uniform1f(this.locations.rotation, camera.rotation * Math.PI / 180);
    gl.uniform1f(this.locations.dpr, dpr);
    gl.uniform1f(this.locations.minDepth, style.minDepth);
    gl.uniform1f(this.locations.depthRange, Math.max(0, style.maxDepth - style.minDepth));
    gl.uniform1f(this.locations.taperThick, Math.max(0.1, style.taperThick));
    gl.uniform1f(this.locations.taperThin, Math.max(0.1, style.taperThin));
    gl.uniform1f(this.locations.furPadding, Math.max(1, style.furPadding ?? 8));
    gl.uniform1i(this.locations.brushMode, style.mode === "fur" ? 2 : style.mode === "dry" ? 1 : 0);
    gl.uniform1i(this.locations.colorMode, style.colorMode === "pattern" ? 1 : 0);
    gl.uniform1i(this.locations.colorSteps, Math.max(1, Math.floor(style.colorSteps)));
    gl.uniform1f(this.locations.colorCycle, style.colorCycle);
    gl.uniform1f(this.locations.colorPhase, style.colorPhase);
    gl.uniform1i(this.locations.dotMode, style.dotMode ? 1 : 0);
    gl.uniform1f(this.locations.dotSpacing, Math.max(1, style.dotSpacing ?? 3));
    gl.uniform3fv(this.locations.colorA, parseHexColor(style.colorA));
    gl.uniform3fv(this.locations.colorB, parseHexColor(style.colorB));

    const palette = style.patternPalette ?? DEFAULT_SPLAT_PATTERN_PALETTE;
    const paletteData = new Float32Array(17 * 3);
    for (let index = 0; index < 17; index++) {
      const rgb = parseHexColor(palette[index] ?? DEFAULT_SPLAT_PATTERN_PALETTE[index]);
      paletteData[index * 3] = rgb[0];
      paletteData[index * 3 + 1] = rgb[1];
      paletteData[index * 3 + 2] = rgb[2];
    }
    gl.uniform3fv(this.locations.patternPalette, paletteData);

    gl.enable(gl.BLEND);
    gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);
    gl.bindVertexArray(this.vao);
    gl.drawArraysInstanced(gl.TRIANGLES, 0, 6, this.instanceCount);
    gl.bindVertexArray(null);
    gl.flush();
    const error = gl.getError();
    if (error !== gl.NO_ERROR) throw new Error(`WebGL2 reported render error ${error}.`);
  }

  dispose(): void {
    if (this.disposed) return;
    this.disposed = true;
    this.gl.deleteBuffer(this.quadBuffer);
    this.gl.deleteBuffer(this.instanceBuffer);
    this.gl.deleteVertexArray(this.vao);
    this.gl.deleteProgram(this.program);
  }

  private assertUsable(): void {
    if (this.disposed) throw new Error("This Splat SDF engine has been disposed.");
    if (this.gl.isContextLost()) throw new Error("The WebGL2 context was lost; use Canvas 2D or recreate the engine.");
  }
}
