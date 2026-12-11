import * as THREE from "three";
import { normalizeReflectionBrightness } from "./reflectionBrightness";

const linear = Array.from({ length: 256 }, (_, i) => {
  const c = i / 255;
  return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
});

/** Preserve dark silhouettes while amplifying only celestial light above the background. */
export function boostedReflectionChannel(background: number, composed: number, gain: number): number {
  const base = linear[background], delta = linear[composed] - base;
  return Math.max(0, base + Math.min(0, delta) + Math.max(0, delta) * gain);
}

/** Linear HDR input for environment filtering: highlights can exceed ordinary white. */
export class ReflectionRadiance {
  readonly texture: THREE.DataTexture;
  private readonly data: Uint16Array;
  private readonly halfByBytePair = new Uint16Array(256 * 256);

  constructor(private readonly width: number, private readonly height: number) {
    this.data = new Uint16Array(width * height * 4);
    this.texture = new THREE.DataTexture(this.data, width, height, THREE.RGBAFormat, THREE.HalfFloatType);
    this.texture.colorSpace = THREE.LinearSRGBColorSpace;
    this.texture.mapping = THREE.EquirectangularReflectionMapping;
    this.texture.minFilter = this.texture.magFilter = THREE.LinearFilter;
    this.texture.wrapS = THREE.RepeatWrapping;
    // Input bytes are canvas top-down; upload explicitly bottom-up like CanvasTexture.
    this.texture.flipY = false;
  }
  update(background: Uint8ClampedArray, composed: Uint8ClampedArray, brightness: number): void {
    const gain = normalizeReflectionBrightness(brightness);
    // Precompute byte pairs once per update, not millions of powers/half-float
    // conversions while dragging. Reuse the HDR allocation and PMREM destination.
    for (let a = 0; a < 256; a++) for (let b = 0; b < 256; b++) {
      this.halfByBytePair[a * 256 + b] = THREE.DataUtils.toHalfFloat(boostedReflectionChannel(a, b, gain));
    }
    for (let y = 0; y < this.height; y++) for (let x = 0; x < this.width; x++) {
      const src = (y * this.width + x) * 4;
      const dst = ((this.height - 1 - y) * this.width + x) * 4;
      for (let c = 0; c < 3; c++) this.data[dst + c] = this.halfByBytePair[background[src + c] * 256 + composed[src + c]];
      this.data[dst + 3] = 0x3c00; // half-float 1.0
    }
    this.texture.needsUpdate = true;
  }
  dispose(): void { this.texture.dispose(); }
}
