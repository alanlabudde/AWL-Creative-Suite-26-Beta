import * as THREE from "three";
import { directionToEquirectCanvasPoint, type CosmodialPointStar } from "./cosmodialSky";
import type { CelestialSnapshot } from "./celestialModel";
import { moonRadiusDeg, normalizeMoonSize } from "./moonAppearance";
import { DEFAULT_REFLECTION_BRIGHTNESS, normalizeReflectionBrightness } from "./reflectionBrightness";
import { ReflectionRadiance } from "./reflectionRadiance";

const TAU = Math.PI * 2;
const linear = Array.from({ length: 256 }, (_, i) => {
  const c = i / 255;
  return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
});
const byte = (v: number) => Math.round(255 * Math.max(0, Math.min(1,
  v <= 0.0031308 ? v * 12.92 : 1.055 * Math.max(0, v) ** (1 / 2.4) - 0.055)));
const smooth = (a: number, b: number, v: number) => THREE.MathUtils.smoothstep(v, a, b);

/** Cached sky-only reflection, never a recursive capture of the whole world. */
export class CelestialReflections {
  readonly canvas = document.createElement("canvas");
  readonly texture: THREE.CanvasTexture;
  private readonly stars = document.createElement("canvas");
  private snapshot: CelestialSnapshot | null = null;
  private size = 7;
  private starsVisible = true;
  private brightness = DEFAULT_REFLECTION_BRIGHTNESS;
  private readonly radiance: ReflectionRadiance;
  private backgroundPixels: Uint8ClampedArray | null = null;
  private composedPixels: Uint8ClampedArray | null = null;
  private rasterDirty = true;
  private moonPixels: ImageData | null = null;
  private frame: number | null = null;
  private pmrem: THREE.PMREMGenerator | null = null;
  private environment: ReturnType<THREE.PMREMGenerator["fromEquirectangular"]> | null = null;
  private environmentVersion = -1;
  private disposed = false;
  private readonly color = new THREE.Color();
  private readonly right = new THREE.Vector3();
  private readonly up = new THREE.Vector3();
  private readonly dir = new THREE.Vector3();
  private readonly tangent = new THREE.Vector3();
  private stats = { stars: 0, sun: false, moon: false, moonRadiusDeg: 0 };

  constructor() {
    this.canvas.width = this.stars.width = 1024;
    this.canvas.height = this.stars.height = 512;
    this.radiance = new ReflectionRadiance(1024, 512);
    this.texture = new THREE.CanvasTexture(this.canvas);
    this.texture.mapping = THREE.EquirectangularReflectionMapping;
    this.texture.colorSpace = THREE.SRGBColorSpace;
    this.texture.wrapS = THREE.RepeatWrapping;
    this.texture.minFilter = THREE.LinearMipmapLinearFilter;
  }
  getStats() { return { ...this.stats, brightness: this.brightness, width: this.canvas.width, height: this.canvas.height }; }
  setBrightness(brightness: number): void {
    this.brightness = normalizeReflectionBrightness(brightness);
    this.queue(false);
  }
  getEnvironment(renderer: THREE.WebGLRenderer): THREE.Texture {
    // Three caches CanvasTexture environment filtering even after needsUpdate.
    // Reuse one filtered target and rebuild ONLY when our source canvas changes.
    const source = this.radiance.texture;
    if (!this.environment || this.environmentVersion !== source.version) {
      this.pmrem ??= new THREE.PMREMGenerator(renderer);
      this.environment = this.pmrem.fromEquirectangular(source, this.environment);
      this.environmentVersion = source.version;
    }
    return this.environment.texture;
  }
  setMoonImage(image: CanvasImageSource): void {
    const canvas = document.createElement("canvas");
    canvas.width = 512; canvas.height = 256;
    const ctx = canvas.getContext("2d", { willReadFrequently: true });
    if (!ctx) throw new Error("Could not prepare the reflected Moon surface.");
    ctx.drawImage(image, 0, 0, 512, 256);
    this.moonPixels = ctx.getImageData(0, 0, 512, 256);
    this.queue();
  }
  setStars(points: CosmodialPointStar[]): void {
    const ctx = this.stars.getContext("2d");
    if (!ctx) throw new Error("Could not prepare reflected stars.");
    ctx.clearRect(0, 0, this.stars.width, this.stars.height);
    for (const star of points) {
      const p = directionToEquirectCanvasPoint(star.direction, this.stars.width, this.stars.height);
      const brightness = Math.min(1, Math.max(0.07, 10 ** (-0.22 * (star.magnitude + 1))));
      const radius = 0.45 + brightness * 0.6;
      ctx.fillStyle = `rgba(${star.color.map(c => Math.round(210 + c * 45)).join(",")},${Math.min(1, brightness * star.alphaScale * 1.5)})`;
      for (const x of [p.x - this.stars.width, p.x, p.x + this.stars.width]) {
        ctx.beginPath(); ctx.arc(x, p.y, radius, 0, TAU); ctx.fill();
      }
    }
    this.stats.stars = points.length;
    this.queue();
  }
  setStarsVisible(visible: boolean): void {
    if (this.starsVisible === visible) return;
    this.starsVisible = visible; this.queue();
  }
  apply(snapshot: CelestialSnapshot, size: number): void {
    this.snapshot = snapshot; this.size = normalizeMoonSize(size);
    this.queue();
  }
  private queue(raster = true): void {
    this.rasterDirty ||= raster;
    if (this.disposed || this.frame !== null || !this.snapshot) return;
    this.frame = requestAnimationFrame(() => {
      this.frame = null;
      if (this.rasterDirty) this.paint();
      else this.updateRadiance();
    });
  }
  private updateRadiance(): void {
    if (this.backgroundPixels && this.composedPixels) {
      this.radiance.update(this.backgroundPixels, this.composedPixels, this.brightness);
    }
  }

  /** Public for deterministic rendering checks; normal changes are coalesced into one frame. */
  paint(): void {
    const snapshot = this.snapshot;
    if (!snapshot || this.disposed) return;
    const ctx = this.canvas.getContext("2d", { willReadFrequently: true });
    if (!ctx) throw new Error("Could not draw astronomical reflections.");
    const a = snapshot.atmosphere;
    for (let row = 0; row < this.canvas.height; row++) {
      const y = Math.cos((row + 0.5) / this.canvas.height * Math.PI);
      const below = 1 - smooth(-0.1, 0, y), grad = Math.abs(y) ** 0.55;
      const rgb = [0, 1, 2].map(i => THREE.MathUtils.lerp(
        THREE.MathUtils.lerp(a.horizonColor[i], a.belowHorizonColor[i], below),
        THREE.MathUtils.lerp(a.zenithColor[i], a.belowZenithColor[i], below), grad)
        + THREE.MathUtils.lerp(a.horizonAirglow, a.belowAirglow, below)
        * [0.03, 0.05, 0.04][i] * (1 - grad));
      ctx.fillStyle = this.color.setRGB(rgb[0], rgb[1], rgb[2]).getStyle();
      ctx.fillRect(0, row, this.canvas.width, 1);
    }
    this.backgroundPixels = ctx.getImageData(0, 0, this.canvas.width, this.canvas.height).data;
    if (this.starsVisible && a.starDayFade > 0) {
      ctx.globalCompositeOperation = "lighter";
      ctx.globalAlpha = a.starDayFade;
      ctx.drawImage(this.stars, 0, 0);
      ctx.globalAlpha = 1; ctx.globalCompositeOperation = "source-over";
    }
    this.stats.sun = snapshot.sun.altDeg > -snapshot.sun.radiusDeg;
    this.stats.moonRadiusDeg = moonRadiusDeg(snapshot.moon.radiusDeg, this.size);
    this.stats.moon = snapshot.moon.altDeg > -this.stats.moonRadiusDeg;
    if (this.stats.sun) {
      const scale = 4 - 3 * Math.min(1, snapshot.obscuration / 0.4);
      this.drawBody(ctx, snapshot, "sun", snapshot.sun.radiusDeg * scale);
    }
    if (this.stats.moon) this.drawBody(ctx, snapshot, "moon", this.stats.moonRadiusDeg);
    this.composedPixels = ctx.getImageData(0, 0, this.canvas.width, this.canvas.height).data;
    this.rasterDirty = false;
    this.updateRadiance();
    this.texture.needsUpdate = true;
  }

  private drawBody(ctx: CanvasRenderingContext2D, s: CelestialSnapshot, kind: "sun" | "moon", radiusDeg: number): void {
    const body = s[kind], w = this.canvas.width, h = this.canvas.height;
    const center = directionToEquirectCanvasPoint(body.direction, w, h);
    const radius = THREE.MathUtils.degToRad(radiusDeg);
    const reach = kind === "sun" ? 4 : 1;
    const halfY = Math.ceil(radiusDeg / 180 * h * reach) + 2;
    const cosAlt = Math.cos(THREE.MathUtils.degToRad(body.altDeg));
    const halfX = Math.min(w / 2, Math.ceil(halfY / Math.max(0.025, cosAlt)) + 2);
    const image = ctx.getImageData(0, 0, w, h);
    this.dir.set(...body.direction);
    this.right.crossVectors(this.dir, this.up.set(0, 1, 0)).normalize();
    if (this.right.lengthSq() < 0.01) this.right.set(1, 0, 0);
    this.up.crossVectors(this.right, this.dir).normalize();
    this.tangent.set(...s.sun.direction).projectOnPlane(this.dir);
    if (this.tangent.lengthSq() < 1e-10) this.tangent.copy(this.up);
    this.tangent.normalize();
    const lx = this.tangent.dot(this.right), ly = this.tangent.dot(this.up);
    const phase = THREE.MathUtils.degToRad(s.moon.phaseAngleDeg);
    // The soft terminator can leave a false lit rim at exact New Moon.
    // Fade only that last fraction of the phase before applying strong HDR gain.
    const newMoonFade = 1 - smooth(176, 180, s.moon.phaseAngleDeg);
    this.tangent.set(...s.moon.poleDirection).projectOnPlane(this.dir).normalize();
    const north = Math.atan2(this.tangent.dot(this.right), this.tangent.dot(this.up));
    const cn = Math.cos(north), sn = Math.sin(north);
    const lat = THREE.MathUtils.degToRad(s.moon.libration.latDeg);
    const lon = THREE.MathUtils.degToRad(s.moon.libration.lonDeg);
    const ca = Math.cos(lat), sa = Math.sin(lat), sr = Math.sin(radius);
    for (let yy = Math.max(0, Math.floor(center.y) - halfY); yy <= Math.min(h - 1, Math.ceil(center.y) + halfY); yy++) {
      const alt = (0.5 - (yy + 0.5) / h) * Math.PI, sy = Math.sin(alt), cy = Math.cos(alt);
      for (let xx = Math.floor(center.x) - halfX; xx < Math.floor(center.x) + halfX; xx++) {
        const x = ((xx % w) + w) % w;
        const az = ((x + 0.5) / w - 0.5) * TAU;
        const ex = Math.cos(az) * cy, nz = Math.sin(az) * cy;
        const facing = ex * this.dir.x + sy * this.dir.y + nz * this.dir.z;
        if (facing <= 0) continue;
        const dx = (ex * this.right.x + sy * this.right.y + nz * this.right.z) / sr;
        const dy = (ex * this.up.x + sy * this.up.y + nz * this.up.z) / sr;
        const r2 = dx * dx + dy * dy;
        if (r2 > reach * reach) continue;
        let rgb: number[], alpha: number;
        if (kind === "sun") {
          const r = Math.sqrt(r2);
          alpha = (1 - s.obscuration) * (r <= 1 ? 1 : Math.exp(-(((r - 1) * 2) ** 2)) * 0.22);
          rgb = [1, 0.87, 0.64];
        } else {
          if (r2 > 1) continue;
          const z = Math.sqrt(Math.max(0, 1 - r2));
          const lit = smooth(-0.2, 0.2, Math.sin(phase) * (dx * lx + dy * ly) + Math.cos(phase) * z) * newMoonFade;
          const px = dx * cn - dy * sn, py = dx * sn + dy * cn;
          const ty = py * ca + z * sa, tz = z * ca - py * sa;
          const u = ((0.5 + (Math.atan2(px, tz) + lon) / TAU) % 1 + 1) % 1;
          const v = Math.max(0, Math.min(1, 0.5 - Math.asin(Math.max(-1, Math.min(1, ty))) / Math.PI));
          const map = this.moonPixels;
          const index = map ? (Math.min(map.height - 1, Math.floor(v * map.height)) * map.width + Math.floor(u * map.width)) * 4 : 0;
          rgb = [0, 1, 2].map(c => byte((map ? linear[map.data[index + c]] : 0.7) * lit + s.moon.veil[c]) / 255);
          alpha = 1 - smooth(0.98, 1, Math.sqrt(r2));
        }
        const idx = (yy * w + x) * 4;
        for (let c = 0; c < 3; c++) image.data[idx + c] = Math.round(
          image.data[idx + c] * (1 - alpha) + rgb[c] * 255 * alpha);
      }
    }
    ctx.putImageData(image, 0, 0);
  }
  dispose(): void {
    this.disposed = true;
    if (this.frame !== null) cancelAnimationFrame(this.frame);
    this.environment?.dispose();
    this.pmrem?.dispose();
    this.radiance.dispose();
    this.texture.dispose();
  }
}
