export type PaletteName = 'mono' | 'fire' | 'ice' | 'aurora' | 'neon' | 'custom';
export const PALETTE_NAMES: PaletteName[] = ['mono', 'fire', 'ice', 'aurora', 'neon', 'custom'];

export function hslToRgb(h: number, s: number, l: number): [number, number, number] {
  h = ((h % 360) + 360) % 360;
  const c = (1 - Math.abs(2 * l - 1)) * s;
  const x = c * (1 - Math.abs(((h / 60) % 2) - 1));
  const m = l - c / 2;
  let r = 0, g = 0, b = 0;
  if (h < 60)       { r = c; g = x; }
  else if (h < 120) { r = x; g = c; }
  else if (h < 180) {        g = c; b = x; }
  else if (h < 240) {        g = x; b = c; }
  else if (h < 300) { r = x;        b = c; }
  else              { r = c;        b = x; }
  return [Math.round((r + m) * 255), Math.round((g + m) * 255), Math.round((b + m) * 255)];
}

export function getColor(
  t: number,
  palette: PaletteName,
  customHue = 200,
): [number, number, number] {
  const c = Math.max(0, Math.min(1, t));
  switch (palette) {
    case 'mono': {
      const v = Math.round(140 + c * 115);
      return [Math.round(160 + c * 80), Math.round(190 + c * 60), v];
    }
    case 'fire': {
      if (c < 0.33) return [Math.round(c / 0.33 * 220), 0, 0];
      if (c < 0.66) {
        const t2 = (c - 0.33) / 0.33;
        return [220 + Math.round(t2 * 35), Math.round(t2 * 140), 0];
      }
      const t3 = (c - 0.66) / 0.34;
      return [255, 140 + Math.round(t3 * 115), Math.round(t3 * 220)];
    }
    case 'ice': {
      if (c < 0.4) return [0, Math.round(c / 0.4 * 80), Math.round(120 + c / 0.4 * 135)];
      const t2 = (c - 0.4) / 0.6;
      return [Math.round(t2 * 220), Math.round(80 + t2 * 175), 255];
    }
    case 'aurora':
      return hslToRgb(120 + c * 240, 0.9, 0.45 + c * 0.2);
    case 'neon':
      return hslToRgb(c * 360, 1.0, 0.58);
    case 'custom':
      return hslToRgb(customHue + c * 60, 0.95, 0.45 + c * 0.25);
  }
}

export function rk4(
  state: [number, number, number],
  dt: number,
  eq: (s: [number, number, number], p: Record<string, number>) => [number, number, number],
  params: Record<string, number>,
): [number, number, number] {
  const k1 = eq(state, params);
  const s2: [number, number, number] = [state[0] + dt / 2 * k1[0], state[1] + dt / 2 * k1[1], state[2] + dt / 2 * k1[2]];
  const k2 = eq(s2, params);
  const s3: [number, number, number] = [state[0] + dt / 2 * k2[0], state[1] + dt / 2 * k2[1], state[2] + dt / 2 * k2[2]];
  const k3 = eq(s3, params);
  const s4: [number, number, number] = [state[0] + dt * k3[0], state[1] + dt * k3[1], state[2] + dt * k3[2]];
  const k4 = eq(s4, params);
  return [
    state[0] + (dt / 6) * (k1[0] + 2 * k2[0] + 2 * k3[0] + k4[0]),
    state[1] + (dt / 6) * (k1[1] + 2 * k2[1] + 2 * k3[1] + k4[1]),
    state[2] + (dt / 6) * (k1[2] + 2 * k2[2] + 2 * k3[2] + k4[2]),
  ];
}

export function project(
  x: number, y: number, z: number,
  yaw: number, pitch: number,
  scale: number, cx: number, cy: number,
): [number, number, number] {
  const cy_ = Math.cos(yaw), sy_ = Math.sin(yaw);
  const x1 = x * cy_ + z * sy_;
  const y1 = y;
  const z1 = -x * sy_ + z * cy_;
  const cp = Math.cos(pitch), sp = Math.sin(pitch);
  const x2 = x1;
  const y2 = y1 * cp - z1 * sp;
  const z2 = y1 * sp + z1 * cp;
  return [cx + x2 * scale, cy - y2 * scale, z2];
}

export function drawGlowPoint(
  ctx: CanvasRenderingContext2D,
  px: number, py: number,
  r: number, g: number, b: number,
  pointSize: number,
  glowAmt: number,
) {
  const glow = glowAmt / 100;
  if (glow > 0.05) {
    const grad = ctx.createRadialGradient(px, py, 0, px, py, pointSize * (3 + glow * 6));
    grad.addColorStop(0,   `rgba(${r},${g},${b},${0.25 * glow})`);
    grad.addColorStop(0.4, `rgba(${r},${g},${b},${0.08 * glow})`);
    grad.addColorStop(1,   `rgba(${r},${g},${b},0)`);
    ctx.fillStyle = grad;
    ctx.beginPath();
    ctx.arc(px, py, pointSize * (3 + glow * 6), 0, Math.PI * 2);
    ctx.fill();
  }
  ctx.fillStyle = `rgba(${r},${g},${b},0.9)`;
  ctx.beginPath();
  ctx.arc(px, py, pointSize * 0.8, 0, Math.PI * 2);
  ctx.fill();
}

export function exportCanvas(
  source: HTMLCanvasElement,
  maxDim = 4096,
  maxDpr = 3,
): HTMLCanvasElement {
  const dpr = Math.min(window.devicePixelRatio || 1, maxDpr);
  const scale = Math.min(dpr, maxDim / Math.max(source.width, source.height, 1));
  const sw = Math.round(source.width  * scale);
  const sh = Math.round(source.height * scale);
  const off = document.createElement('canvas');
  off.width  = sw;
  off.height = sh;
  const ctx = off.getContext('2d')!;
  ctx.drawImage(source, 0, 0, sw, sh);
  return off;
}

export interface RenderableDef {
  equations: (s: [number, number, number], p: Record<string, number>) => [number, number, number];
  initState: () => [number, number, number];
  displayScale: number;
  stub?: boolean;
}

export function renderHighResOverlay(
  off: HTMLCanvasElement,
  def: RenderableDef,
  params: Record<string, number>,
  currentState: [number, number, number],
  yaw: number,
  pitch: number,
  logW: number,
  logH: number,
  scale: number,
  palette: PaletteName,
  customHue: number,
  pointSize: number,
  glow: number,
  numSteps = 60000,
  dt = 0.005,
): void {
  if (def.stub) return;
  const ctx = off.getContext('2d');
  if (!ctx) return;
  const W = off.width;
  const H = off.height;
  const atScale = def.displayScale * Math.min(logW, logH) / 600 * scale;
  const cx = W / 2;
  const cy = H / 2;
  let s = currentState;
  for (let i = 0; i < numSteps; i++) {
    s = rk4(s, dt, def.equations, params);
    if (!Number.isFinite(s[0]) || !Number.isFinite(s[1]) || !Number.isFinite(s[2])) {
      s = def.initState();
      continue;
    }
    const [px, py, pz] = project(s[0], s[1], s[2], yaw, pitch, atScale, cx, cy);
    if (px < -100 || px > W + 100 || py < -100 || py > H + 100) continue;
    const t = Math.max(0, Math.min(1, (pz + atScale * 0.5) / atScale));
    const [r, g, b] = getColor(t, palette, customHue);
    drawGlowPoint(ctx, px, py, r, g, b, pointSize * scale * 0.7, glow);
  }
}
