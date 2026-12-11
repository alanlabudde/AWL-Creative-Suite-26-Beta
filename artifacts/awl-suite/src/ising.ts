// ─── ISING · HEISENBERG FIELD — WebGL utilities ──────────────────────────────
// Physics: proper Metropolis via checkerboard decomposition.
// Display: persistent flow-map FBO — photo is advected along the spin
// velocity field each frame, producing continuous grid deformation rather
// than a one-shot UV offset.  Viscosity damping (×0.992/frame) prevents
// runaway saturation so the photo stays in dynamic equilibrium.
//
// TEMPERATURE SCALE: 2D Ising critical point is Tc ≈ 2.27 (J=1, kB=1).
//   T < 2.0 → ordered phase (large domains, lace walls near Tc)
//   T ≈ 2.27 → critical point (scale-free fractal fluctuations)
//   T > 2.5 → disordered (bubbles, small fluctuating domains)

export const ISING_VERT = `
attribute vec2 a_pos;
varying vec2 v_uv;
void main() {
  v_uv = a_pos * 0.5 + 0.5;
  gl_Position = vec4(a_pos, 0.0, 1.0);
}
`;

// ── Update shader — Metropolis Monte Carlo with checkerboard sublattice ───────
// u_frame keeps PRNG fresh each tick — critical for simulation to evolve.
// Checkerboard ensures every site sees already-updated neighbours.
export const ISING_UPDATE_FRAG = `
precision highp float;
uniform sampler2D u_spin;
uniform sampler2D u_seed;
uniform vec2      u_res;
uniform vec3      u_temp;
uniform float     u_pin;
uniform float     u_ising_mode;
uniform float     u_frame;
uniform float     u_range;
uniform float     u_checker_phase;
varying vec2 v_uv;

vec3 randDir(vec2 co) {
  float phi = fract(sin(dot(co, vec2(12.9898, 78.233))) * 43758.5453) * 6.2831853;
  float ct  = fract(cos(dot(co, vec2(98.233,  12.9898))) * 43758.5453) * 2.0 - 1.0;
  float st  = sqrt(max(0.0, 1.0 - ct * ct));
  return vec3(st * cos(phi), st * sin(phi), ct);
}

void main() {
  // Checkerboard gate: skip sites on the wrong sublattice
  float site_check = mod(floor(gl_FragCoord.x) + floor(gl_FragCoord.y), 2.0);
  if (abs(site_check - u_checker_phase) > 0.5) {
    gl_FragColor = texture2D(u_spin, v_uv);
    return;
  }

  vec2 st  = u_range / u_res;
  vec3 cen = texture2D(u_spin, v_uv).rgb * 2.0 - 1.0;

  // 4-neighbour exchange interaction at variable range
  vec3 nb = texture2D(u_spin, v_uv + vec2(0.0,  st.y)).rgb * 2.0 - 1.0
          + texture2D(u_spin, v_uv - vec2(0.0,  st.y)).rgb * 2.0 - 1.0
          + texture2D(u_spin, v_uv - vec2(st.x, 0.0 )).rgb * 2.0 - 1.0
          + texture2D(u_spin, v_uv + vec2(st.x, 0.0 )).rgb * 2.0 - 1.0;

  // Pinning field: site-dependent external field h_i
  vec3 h     = texture2D(u_seed, v_uv).rgb * 2.0 - 1.0;
  vec3 field = nb + h * u_pin * 4.0;

  float avgT   = dot(u_temp, vec3(0.333));
  vec2 rngSeed = gl_FragCoord.xy + vec2(u_frame * 127.1, u_frame * 311.7);

  vec3 cand;
  if (u_ising_mode > 0.5) {
    // Binary Ising: flip X component sign — sharp domain walls
    cand = vec3(-cen.x, cen.y, cen.z);
    float dE  = -dot(cand - cen, field);
    float rng = fract(sin(dot(rngSeed, vec2(12.9898, 78.233))) * 43758.5453);
    cand = (dE < 0.0 || rng < exp(-dE / max(u_temp.x, 0.01))) ? cand : cen;
  } else {
    // Heisenberg: temperature-scaled random perturbation
    float step = clamp(avgT * 0.4, 0.03, 2.0);
    vec3 r     = randDir(rngSeed);
    cand       = normalize(cen + r * step);
    float dE   = -dot(cand - cen, field);
    float rng  = fract(sin(dot(rngSeed, vec2(78.233, 12.9898))) * 43758.5453);
    cand = (dE < 0.0 || rng < exp(-dE / max(avgT, 0.01))) ? cand : cen;
  }

  gl_FragColor = vec4(cand * 0.5 + 0.5, 1.0);
}
`;

// ── Flow map advection shader ─────────────────────────────────────────────────
// Each frame accumulates spin.xy velocity into the flow map offset (encoded
// as r/g = 0.5 + offset, where 0.5 = identity / zero displacement).
// Viscosity damping ×0.992 per frame prevents runaway saturation — the photo
// stays in living equilibrium.  Spin is normalized to guard magnitude decay
// from bilinear filtering across domain walls.
export const ISING_FLOWMAP_FRAG = `
precision highp float;
uniform sampler2D u_flowmap;
uniform sampler2D u_spin;
uniform float     u_flow_dt;
varying vec2 v_uv;

void main() {
  vec2 oldOffset = texture2D(u_flowmap, v_uv).rg;
  vec2 centred   = oldOffset - 0.5;
  vec2 damped    = centred * 0.992;           // viscosity: bleed back toward identity
  vec3 rawSpin   = texture2D(u_spin, v_uv).rgb * 2.0 - 1.0;
  vec3 spin      = normalize(rawSpin);         // guard bilinear magnitude decay
  vec2 newOffset = clamp(damped + spin.xy * u_flow_dt * 0.5 + 0.5, 0.0, 1.0);
  gl_FragColor   = vec4(newOffset, 0.0, 1.0);
}
`;

// ── Display shader ────────────────────────────────────────────────────────────
// RYB FIELD (u_photo_mode=0): maps 3D spins through RYB colour cube.
// PHOTO THROUGH (u_photo_mode=1): samples photo at flow-map-displaced UV.
//   Flow map offset: (r-0.5, g-0.5) × 2 = up to ±1.0 UV = full canvas.
//   Domain interiors shift coherently; walls produce tears in the photo.
export const ISING_DISPLAY_FRAG = `
precision highp float;
uniform sampler2D u_spin;
uniform sampler2D u_seed;
uniform sampler2D u_photo;
uniform sampler2D u_flowmap;
uniform float     u_blend;
uniform float     u_contrast;
uniform float     u_photo_mode;
varying vec2 v_uv;

vec3 ryb2rgb(vec3 ryb) {
  vec3 c000=vec3(0.0,0.0,0.0),   c100=vec3(1.0,0.0,0.0);
  vec3 c010=vec3(1.0,1.0,0.0),   c001=vec3(0.163,0.373,0.6);
  vec3 c110=vec3(1.0,0.5,0.0),   c011=vec3(0.0,0.66,0.2);
  vec3 c101=vec3(0.5,0.0,0.5),   c111=vec3(1.0,1.0,1.0);
  vec3 i   = clamp(ryb, 0.0, 1.0);
  vec3 c00 = mix(c000, c100, i.r);  vec3 c01 = mix(c001, c101, i.r);
  vec3 c10 = mix(c010, c110, i.r);  vec3 c11 = mix(c011, c111, i.r);
  vec3 c0  = mix(c00,  c10,  i.g);  vec3 c1  = mix(c01,  c11,  i.g);
  return mix(c0, c1, i.b);
}

void main() {
  vec3 raw      = texture2D(u_spin, v_uv).rgb;
  vec3 spin     = normalize((raw * 2.0 - 1.0) * u_contrast);
  vec3 seed     = normalize(texture2D(u_seed, v_uv).rgb * 2.0 - 1.0);

  // RYB field colour
  vec3 ryb      = spin * 0.5 + 0.5;
  vec3 fieldClr = pow(ryb2rgb(ryb), vec3(1.2));

  // Flow-map photo-through
  vec2 offset   = texture2D(u_flowmap, v_uv).rg - 0.5;
  vec2 sampUV   = clamp(v_uv + offset * 2.0, 0.001, 0.999);
  vec3 photoRGB = texture2D(u_photo, sampUV).rgb;
  // Z-component drift → subtle cool glow at domain walls
  float wall    = abs(spin.z - seed.z);
  vec3 photoOut = photoRGB + wall * vec3(0.08, 0.06, 0.12);

  vec3  result = mix(fieldClr, clamp(photoOut, 0.0, 1.0), u_photo_mode);
  float alpha  = mix(u_blend, 1.0, u_photo_mode);
  gl_FragColor = vec4(result, alpha);
}
`;

// ── Types ─────────────────────────────────────────────────────────────────────

export interface IsingFbo {
  fbo: WebGLFramebuffer;
  tex: WebGLTexture;
  w: number;
  h: number;
}

interface IsingUniforms {
  // update program
  uSpin:          WebGLUniformLocation | null;
  uSeed:          WebGLUniformLocation | null;
  uRes:           WebGLUniformLocation | null;
  uTemp:          WebGLUniformLocation | null;
  uPin:           WebGLUniformLocation | null;
  uIsingMode:     WebGLUniformLocation | null;
  uFrame:         WebGLUniformLocation | null;
  uRange:         WebGLUniformLocation | null;
  uCheckerPhase:  WebGLUniformLocation | null;
  // flowmap program
  uFlowSpin:      WebGLUniformLocation | null;
  uFlowMap:       WebGLUniformLocation | null;
  uFlowDt:        WebGLUniformLocation | null;
  // display program — separate locations from update program
  uDispSpin:      WebGLUniformLocation | null;
  uDispSeed:      WebGLUniformLocation | null;
  uDispPhoto:     WebGLUniformLocation | null;
  uDispFlowMap:   WebGLUniformLocation | null;
  uBlend:         WebGLUniformLocation | null;
  uContrast:      WebGLUniformLocation | null;
  uPhotoMode:     WebGLUniformLocation | null;
}

export interface IsingSetup {
  programs: {
    update:   WebGLProgram;
    display:  WebGLProgram;
    flowmap:  WebGLProgram;
  };
  uniforms:  IsingUniforms;
  read:      IsingFbo;
  write:     IsingFbo;
  seed:      IsingFbo;      // normalised unit-vector spins from photo/fractal
  photoClr:  IsingFbo;      // original RGB colours — NOT normalised
  flowRead:  IsingFbo;      // current accumulated flow map
  flowWrite: IsingFbo;      // ping-pong target for advection
}

export interface IsingState {
  tempX:     number;
  tempY:     number;
  tempZ:     number;
  pin:       number;
  blend:     number;
  contrast:  number;
  flowDt:    number;    // flow map step size per frame (0.001–0.015)
  isingMode: 'heisenberg' | 'ising';
  frame:     number;
  passes:    number;
  photoMode: boolean;
  range:     number;
}

// ── Private helpers ───────────────────────────────────────────────────────────

function _compile(gl: WebGLRenderingContext, type: number, src: string): WebGLShader | null {
  const s = gl.createShader(type);
  if (!s) return null;
  gl.shaderSource(s, src);
  gl.compileShader(s);
  if (!gl.getShaderParameter(s, gl.COMPILE_STATUS)) {
    console.error('[Ising] shader compile:', gl.getShaderInfoLog(s));
    gl.deleteShader(s);
    return null;
  }
  return s;
}

function _link(
  gl: WebGLRenderingContext,
  posLoc: number,
  fragSrc: string
): WebGLProgram | null {
  const vs = _compile(gl, gl.VERTEX_SHADER,   ISING_VERT);
  const fs = _compile(gl, gl.FRAGMENT_SHADER, fragSrc);
  if (!vs || !fs) return null;
  const p = gl.createProgram();
  if (!p) return null;
  gl.attachShader(p, vs);
  gl.attachShader(p, fs);
  gl.bindAttribLocation(p, posLoc, 'a_pos');
  gl.linkProgram(p);
  gl.deleteShader(vs);
  gl.deleteShader(fs);
  if (!gl.getProgramParameter(p, gl.LINK_STATUS)) {
    console.error('[Ising] link:', gl.getProgramInfoLog(p));
    gl.deleteProgram(p);
    return null;
  }
  return p;
}

function _makeFbo(
  gl: WebGLRenderingContext,
  w: number,
  h: number,
  wrap: number = gl.CLAMP_TO_EDGE
): IsingFbo {
  const tex = gl.createTexture()!;
  gl.bindTexture(gl.TEXTURE_2D, tex);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, w, h, 0, gl.RGBA, gl.UNSIGNED_BYTE, null);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MIN_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_MAG_FILTER, gl.LINEAR);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_S, wrap);
  gl.texParameteri(gl.TEXTURE_2D, gl.TEXTURE_WRAP_T, wrap);
  const fbo = gl.createFramebuffer()!;
  gl.bindFramebuffer(gl.FRAMEBUFFER, fbo);
  gl.framebufferTexture2D(gl.FRAMEBUFFER, gl.COLOR_ATTACHMENT0, gl.TEXTURE_2D, tex, 0);
  gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  gl.bindTexture(gl.TEXTURE_2D, null);
  return { fbo, tex, w, h };
}

function _upload(gl: WebGLRenderingContext, fbo: IsingFbo, data: Uint8ClampedArray | Uint8Array) {
  gl.bindTexture(gl.TEXTURE_2D, fbo.tex);
  gl.texImage2D(gl.TEXTURE_2D, 0, gl.RGBA, fbo.w, fbo.h, 0, gl.RGBA, gl.UNSIGNED_BYTE, data);
  gl.bindTexture(gl.TEXTURE_2D, null);
}

// ── Public API ────────────────────────────────────────────────────────────────

/** Reset flow map to identity — all offsets = 0.5 (zero displacement). */
export function resetFlowMap(gl: WebGLRenderingContext, fbo: IsingFbo) {
  const arr = new Uint8ClampedArray(fbo.w * fbo.h * 4);
  for (let i = 0; i < arr.length; i += 4) {
    arr[i] = 128; arr[i+1] = 128; arr[i+2] = 0; arr[i+3] = 255;
  }
  _upload(gl, fbo, arr);
}

export function initIsing(
  gl: WebGLRenderingContext,
  posLoc: number,
  res: number
): IsingSetup | null {
  const updateProg  = _link(gl, posLoc, ISING_UPDATE_FRAG);
  const displayProg = _link(gl, posLoc, ISING_DISPLAY_FRAG);
  const flowmapProg = _link(gl, posLoc, ISING_FLOWMAP_FRAG);
  if (!updateProg || !displayProg || !flowmapProg) return null;

  // Spin ping-pong: REPEAT so large-range neighbours wrap toroidally (no boundary pinning)
  const read     = _makeFbo(gl, res, res, gl.REPEAT);
  const write    = _makeFbo(gl, res, res, gl.REPEAT);
  // Reference / colour FBOs: CLAMP_TO_EDGE
  const seed     = _makeFbo(gl, res, res, gl.CLAMP_TO_EDGE);
  const photoClr = _makeFbo(gl, res, res, gl.CLAMP_TO_EDGE);
  // Flow map ping-pong: CLAMP_TO_EDGE (UV coords 0–1)
  const flowRead  = _makeFbo(gl, res, res, gl.CLAMP_TO_EDGE);
  const flowWrite = _makeFbo(gl, res, res, gl.CLAMP_TO_EDGE);

  // Neutral grey fallback for photoClr before any photo is loaded
  const grey = new Uint8ClampedArray(res * res * 4);
  for (let i = 0; i < grey.length; i += 4) { grey[i]=128; grey[i+1]=128; grey[i+2]=128; grey[i+3]=255; }
  _upload(gl, photoClr, grey);

  // Init both flow map FBOs to identity
  resetFlowMap(gl, flowRead);
  resetFlowMap(gl, flowWrite);

  const u = (prog: WebGLProgram, name: string) => gl.getUniformLocation(prog, name);

  const uniforms: IsingUniforms = {
    // update program
    uSpin:         u(updateProg,  'u_spin'),
    uSeed:         u(updateProg,  'u_seed'),
    uRes:          u(updateProg,  'u_res'),
    uTemp:         u(updateProg,  'u_temp'),
    uPin:          u(updateProg,  'u_pin'),
    uIsingMode:    u(updateProg,  'u_ising_mode'),
    uFrame:        u(updateProg,  'u_frame'),
    uRange:        u(updateProg,  'u_range'),
    uCheckerPhase: u(updateProg,  'u_checker_phase'),
    // flowmap program
    uFlowSpin:     u(flowmapProg, 'u_spin'),
    uFlowMap:      u(flowmapProg, 'u_flowmap'),
    uFlowDt:       u(flowmapProg, 'u_flow_dt'),
    // display program — must be looked up from displayProg, not updateProg
    uDispSpin:     u(displayProg, 'u_spin'),
    uDispSeed:     u(displayProg, 'u_seed'),
    uDispPhoto:    u(displayProg, 'u_photo'),
    uDispFlowMap:  u(displayProg, 'u_flowmap'),
    uBlend:        u(displayProg, 'u_blend'),
    uContrast:     u(displayProg, 'u_contrast'),
    uPhotoMode:    u(displayProg, 'u_photo_mode'),
  };

  return { programs: { update: updateProg, display: displayProg, flowmap: flowmapProg },
           uniforms, read, write, seed, photoClr, flowRead, flowWrite };
}

// ── Seed helpers ──────────────────────────────────────────────────────────────

export function seedRandom(gl: WebGLRenderingContext, fbo: IsingFbo) {
  const n = fbo.w * fbo.h * 4;
  const arr = new Uint8ClampedArray(n);
  for (let i = 0; i < n; i += 4) {
    arr[i]   = Math.random() < 0.5 ? 0 : 255;
    arr[i+1] = 128;
    arr[i+2] = 128;
    arr[i+3] = 255;
  }
  _upload(gl, fbo, arr);
}

export function seedUniform(gl: WebGLRenderingContext, fbo: IsingFbo) {
  const n = fbo.w * fbo.h * 4;
  const arr = new Uint8ClampedArray(n);
  for (let i = 0; i < n; i += 4) { arr[i]=255; arr[i+1]=128; arr[i+2]=128; arr[i+3]=255; }
  _upload(gl, fbo, arr);
}

export function seedStripes(gl: WebGLRenderingContext, fbo: IsingFbo) {
  const arr = new Uint8ClampedArray(fbo.w * fbo.h * 4);
  for (let y = 0; y < fbo.h; y++) {
    const v = Math.floor(y / 32) % 2 === 0 ? 255 : 0;
    for (let x = 0; x < fbo.w; x++) {
      const i = (y * fbo.w + x) * 4;
      arr[i] = v; arr[i+1] = 128; arr[i+2] = 128; arr[i+3] = 255;
    }
  }
  _upload(gl, fbo, arr);
}

/** Seed spin FBO from photo — normalises RGB to unit vectors for physics. */
export function seedFromPhotoRGB(
  gl: WebGLRenderingContext,
  fbo: IsingFbo,
  img: HTMLImageElement
) {
  const canvas = document.createElement('canvas');
  canvas.width = fbo.w; canvas.height = fbo.h;
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  ctx.drawImage(img, 0, 0, fbo.w, fbo.h);
  const pixels = ctx.getImageData(0, 0, fbo.w, fbo.h).data;
  const n = fbo.w * fbo.h * 4;
  const arr = new Uint8ClampedArray(n);
  for (let i = 0; i < n; i += 4) {
    let rx = pixels[i]/255*2-1, ry = pixels[i+1]/255*2-1, rz = pixels[i+2]/255*2-1;
    const l = Math.sqrt(rx*rx + ry*ry + rz*rz);
    if (l > 0.0001) { rx/=l; ry/=l; rz/=l; } else { rx=0; ry=0; rz=1; }
    arr[i]   = ((rx*0.5+0.5)*255)|0;
    arr[i+1] = ((ry*0.5+0.5)*255)|0;
    arr[i+2] = ((rz*0.5+0.5)*255)|0;
    arr[i+3] = 255;
  }
  _upload(gl, fbo, arr);
}

/** Seed colour FBO from photo — stores original RGB without normalisation. */
export function seedPhotoColour(
  gl: WebGLRenderingContext,
  fbo: IsingFbo,
  img: HTMLImageElement
) {
  const canvas = document.createElement('canvas');
  canvas.width = fbo.w; canvas.height = fbo.h;
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  ctx.drawImage(img, 0, 0, fbo.w, fbo.h);
  const pixels = ctx.getImageData(0, 0, fbo.w, fbo.h).data;
  const arr = new Uint8ClampedArray(fbo.w * fbo.h * 4);
  for (let i = 0; i < arr.length; i++) arr[i] = pixels[i];
  _upload(gl, fbo, arr);
}

/** Seed spin FBO from fractal — normalises fractal RGB to unit vectors. */
export function seedFromFractal(
  gl: WebGLRenderingContext,
  fbo: IsingFbo,
  fractalFbo: WebGLFramebuffer,
  fw: number,
  fh: number
) {
  gl.bindFramebuffer(gl.FRAMEBUFFER, fractalFbo);
  const pixels = new Uint8Array(fw * fh * 4);
  gl.readPixels(0, 0, fw, fh, gl.RGBA, gl.UNSIGNED_BYTE, pixels);
  gl.bindFramebuffer(gl.FRAMEBUFFER, null);

  const total = fbo.w * fbo.h;
  const arr = new Uint8ClampedArray(total * 4);
  for (let di = 0; di < total; di++) {
    const dx = di % fbo.w, dy = Math.floor(di / fbo.w);
    const sx = Math.min(fw-1, Math.floor(dx / fbo.w * fw));
    const sy = Math.min(fh-1, Math.floor(dy / fbo.h * fh));
    const si = (sy * fw + sx) * 4;
    let rx = pixels[si]/255*2-1, ry = pixels[si+1]/255*2-1, rz = pixels[si+2]/255*2-1;
    const l = Math.sqrt(rx*rx + ry*ry + rz*rz);
    if (l > 0.0001) { rx/=l; ry/=l; rz/=l; } else { rx=0; ry=0; rz=1; }
    const i = di * 4;
    arr[i]   = ((rx*0.5+0.5)*255)|0;
    arr[i+1] = ((ry*0.5+0.5)*255)|0;
    arr[i+2] = ((rz*0.5+0.5)*255)|0;
    arr[i+3] = 255;
  }
  _upload(gl, fbo, arr);
}

/** Seed colour FBO from fractal — stores fractal RGB without normalisation. */
export function seedFractalColour(
  gl: WebGLRenderingContext,
  fbo: IsingFbo,
  fractalFbo: WebGLFramebuffer,
  fw: number,
  fh: number
) {
  gl.bindFramebuffer(gl.FRAMEBUFFER, fractalFbo);
  const pixels = new Uint8Array(fw * fh * 4);
  gl.readPixels(0, 0, fw, fh, gl.RGBA, gl.UNSIGNED_BYTE, pixels);
  gl.bindFramebuffer(gl.FRAMEBUFFER, null);

  const total = fbo.w * fbo.h;
  const arr = new Uint8ClampedArray(total * 4);
  for (let di = 0; di < total; di++) {
    const dx = di % fbo.w, dy = Math.floor(di / fbo.w);
    const sx = Math.min(fw-1, Math.floor(dx / fbo.w * fw));
    const sy = Math.min(fh-1, Math.floor(dy / fbo.h * fh));
    const si = (sy * fw + sx) * 4;
    arr[di*4]   = pixels[si];
    arr[di*4+1] = pixels[si+1];
    arr[di*4+2] = pixels[si+2];
    arr[di*4+3] = 255;
  }
  _upload(gl, fbo, arr);
}

// ── Render step ───────────────────────────────────────────────────────────────

/**
 * Run one Ising frame: Metropolis passes → flow map advection → display.
 *
 * Each logical pass = 2 checkerboard sub-passes (phase 0 and 1).
 * passes=0 skips Metropolis + advection entirely (display-only / freeze mode).
 *
 * Texture unit assignments (never cross App 36's TEXTURE0–4):
 *   TEXTURE5 = spin, TEXTURE6 = seed, TEXTURE7 = photoClr, TEXTURE8 = flowmap
 */
export function stepIsing(
  gl: WebGLRenderingContext,
  setup: IsingSetup,
  quadBuf: WebGLBuffer,
  posLoc: number,
  state: IsingState
) {
  const { programs, uniforms } = setup;
  const passes    = Math.max(0, Math.min(16, state.passes));
  const isingFlag = state.isingMode === 'ising' ? 1.0 : 0.0;
  const range     = Math.max(1, state.range || 1);

  gl.bindBuffer(gl.ARRAY_BUFFER, quadBuf);
  gl.vertexAttribPointer(posLoc, 2, gl.FLOAT, false, 0, 0);

  if (passes > 0) {
    // ── Metropolis update — checkerboard: 2 sub-passes per logical pass ────
    for (let p = 0; p < passes; p++) {
      for (let phase = 0; phase < 2; phase++) {
        const read  = setup.read;
        const write = setup.write;

        gl.bindFramebuffer(gl.FRAMEBUFFER, write.fbo);
        gl.viewport(0, 0, write.w, write.h);
        gl.useProgram(programs.update);

        gl.activeTexture(gl.TEXTURE5); gl.bindTexture(gl.TEXTURE_2D, read.tex);
        gl.activeTexture(gl.TEXTURE6); gl.bindTexture(gl.TEXTURE_2D, setup.seed.tex);

        gl.uniform1i(uniforms.uSpin,          5);
        gl.uniform1i(uniforms.uSeed,          6);
        gl.uniform2f(uniforms.uRes,           write.w, write.h);
        gl.uniform3f(uniforms.uTemp,          state.tempX, state.tempY, state.tempZ);
        gl.uniform1f(uniforms.uPin,           state.pin);
        gl.uniform1f(uniforms.uIsingMode,     isingFlag);
        gl.uniform1f(uniforms.uFrame,         state.frame + p * 2 + phase);
        gl.uniform1f(uniforms.uRange,         range);
        gl.uniform1f(uniforms.uCheckerPhase,  phase);
        gl.drawArrays(gl.TRIANGLES, 0, 6);

        setup.read  = write;
        setup.write = read;
      }
    }

    // ── Flow map advection ────────────────────────────────────────────────
    gl.bindFramebuffer(gl.FRAMEBUFFER, setup.flowWrite.fbo);
    gl.viewport(0, 0, setup.flowWrite.w, setup.flowWrite.h);
    gl.useProgram(programs.flowmap);

    gl.activeTexture(gl.TEXTURE5); gl.bindTexture(gl.TEXTURE_2D, setup.read.tex);
    gl.activeTexture(gl.TEXTURE8); gl.bindTexture(gl.TEXTURE_2D, setup.flowRead.tex);

    gl.uniform1i(uniforms.uFlowSpin, 5);
    gl.uniform1i(uniforms.uFlowMap,  8);
    gl.uniform1f(uniforms.uFlowDt,   state.flowDt);
    gl.drawArrays(gl.TRIANGLES, 0, 6);

    const flowTmp   = setup.flowRead;
    setup.flowRead  = setup.flowWrite;
    setup.flowWrite = flowTmp;
  }

  // ── Display pass ──────────────────────────────────────────────────────────
  gl.bindFramebuffer(gl.FRAMEBUFFER, null);
  gl.viewport(0, 0, gl.canvas.width, gl.canvas.height);
  gl.useProgram(programs.display);
  gl.enable(gl.BLEND);
  gl.blendFunc(gl.SRC_ALPHA, gl.ONE_MINUS_SRC_ALPHA);

  gl.activeTexture(gl.TEXTURE5); gl.bindTexture(gl.TEXTURE_2D, setup.read.tex);
  gl.activeTexture(gl.TEXTURE6); gl.bindTexture(gl.TEXTURE_2D, setup.seed.tex);
  gl.activeTexture(gl.TEXTURE7); gl.bindTexture(gl.TEXTURE_2D, setup.photoClr.tex);
  gl.activeTexture(gl.TEXTURE8); gl.bindTexture(gl.TEXTURE_2D, setup.flowRead.tex);

  gl.uniform1i(uniforms.uDispSpin,    5);
  gl.uniform1i(uniforms.uDispSeed,    6);
  gl.uniform1i(uniforms.uDispPhoto,   7);
  gl.uniform1i(uniforms.uDispFlowMap, 8);
  gl.uniform1f(uniforms.uBlend,       state.blend);
  gl.uniform1f(uniforms.uContrast,    state.contrast);
  gl.uniform1f(uniforms.uPhotoMode,   state.photoMode ? 1.0 : 0.0);
  gl.drawArrays(gl.TRIANGLES, 0, 6);

  gl.disable(gl.BLEND);
  gl.bindBuffer(gl.ARRAY_BUFFER, null);
}
