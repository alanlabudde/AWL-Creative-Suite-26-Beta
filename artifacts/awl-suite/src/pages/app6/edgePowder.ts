export interface EdgePowderOptions {
  width: number;
  density: number;
  scatter: number;
  softness: number;
  organic: boolean;
  seed?: number;
}

function hash(x: number, y: number, seed: number): number {
  let value = Math.imul(x ^ seed, 0x45d9f3b);
  value = Math.imul(value ^ (value >>> 16), 0x45d9f3b);
  value = Math.imul(value ^ y, 0x45d9f3b);
  value = value ^ (value >>> 16);
  return (value >>> 0) / 4294967296;
}

function valueNoise(x: number, y: number, seed: number): number {
  const x0 = Math.floor(x), y0 = Math.floor(y);
  const tx0 = x - x0, ty0 = y - y0;
  const tx = tx0 * tx0 * (3 - 2 * tx0);
  const ty = ty0 * ty0 * (3 - 2 * ty0);
  const a = hash(x0, y0, seed), b = hash(x0 + 1, y0, seed);
  const c = hash(x0, y0 + 1, seed), d = hash(x0 + 1, y0 + 1, seed);
  return (a + (b - a) * tx) * (1 - ty) + (c + (d - c) * tx) * ty;
}

/**
 * Creates a transparent grain overlay. Source pixels are never modified.
 * A toroidal chamfer distance field confines the powder to color boundaries,
 * including transitions that cross the left/right or top/bottom seam.
 */
export function createEdgePowderOverlay(
  source: Uint8ClampedArray,
  width: number,
  height: number,
  options: EdgePowderOptions,
): Uint8ClampedArray {
  const output = new Uint8ClampedArray(source.length);
  if (width < 1 || height < 1 || source.length < width * height * 4) return output;

  const maxDistance = Math.max(1, Math.min(256, options.width + options.scatter));
  const infinite = maxDistance + 1;
  const distance = new Float32Array(width * height);
  distance.fill(infinite);
  const nearestEdge = new Uint32Array(width * height);
  nearestEdge.fill(0xffffffff);
  const seed = options.seed ?? 7193;
  const colorThreshold = 28;
  const differs = (a: number, b: number) => {
    const ai = a * 4, bi = b * 4;
    if (Math.abs(source[ai + 3] - source[bi + 3]) > 24) return true;
    if (source[ai + 3] < 16 || source[bi + 3] < 16) return false;
    return Math.abs(source[ai] - source[bi]) +
      Math.abs(source[ai + 1] - source[bi + 1]) +
      Math.abs(source[ai + 2] - source[bi + 2]) > colorThreshold;
  };

  for (let y = 0; y < height; y++) {
    const nextY = (y + 1) % height;
    for (let x = 0; x < width; x++) {
      const index = y * width + x;
      const right = y * width + (x + 1) % width;
      const down = nextY * width + x;
      if (differs(index, right)) {
        distance[index] = 0;
        distance[right] = 0;
        nearestEdge[index] = index;
        nearestEdge[right] = right;
      }
      if (differs(index, down)) {
        distance[index] = 0;
        distance[down] = 0;
        nearestEdge[index] = index;
        nearestEdge[down] = down;
      }
    }
  }

  const relax = (index: number, neighbor: number, cost: number) => {
    const candidate = distance[neighbor] + cost;
    if (candidate < distance[index]) {
      distance[index] = candidate;
      nearestEdge[index] = nearestEdge[neighbor];
    }
  };
  const diagonal = Math.SQRT2;
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const i = y * width + x;
      relax(i, y * width + (x + width - 1) % width, 1);
      relax(i, ((y + height - 1) % height) * width + x, 1);
      relax(i, ((y + height - 1) % height) * width + (x + width - 1) % width, diagonal);
      relax(i, ((y + height - 1) % height) * width + (x + 1) % width, diagonal);
    }
  }
  for (let y = height - 1; y >= 0; y--) {
    for (let x = width - 1; x >= 0; x--) {
      const i = y * width + x;
      relax(i, y * width + (x + 1) % width, 1);
      relax(i, ((y + 1) % height) * width + x, 1);
      relax(i, ((y + 1) % height) * width + (x + 1) % width, diagonal);
      relax(i, ((y + 1) % height) * width + (x + width - 1) % width, diagonal);
    }
  }

  const baseWidth = Math.max(0, options.width);
  const bandWidth = Math.max(0.01, baseWidth + Math.max(0, options.scatter));
  const density = Math.max(0, Math.min(1, options.density / 100));
  const softness = Math.max(0, Math.min(1, options.softness / 100));
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const pixel = y * width + x;
      const dist = distance[pixel];
      if (dist > bandWidth) continue;
      const sourceIndex = pixel * 4;
      const sourceAlpha = source[sourceIndex + 3];
      if (sourceAlpha < 16) continue;

      const organic = options.organic ? (valueNoise(x / 12, y / 12, seed) - 0.5) * 0.5 : 0;
      const chance = hash(x, y, seed + 0x51f15e) + organic;
      if (chance > density) continue;

      const edgeFade = Math.max(0.12, 1 - (dist / bandWidth) * (1 - softness * 0.65));
      const grainAlpha = Math.round(255 * edgeFade * Math.min(1, density * 1.7) * (sourceAlpha / 255));
      const edgePixel = nearestEdge[pixel];
      let pigmentA = edgePixel;
      let pigmentB = -1;
      if (edgePixel !== 0xffffffff) {
        const edgeX = edgePixel % width;
        const edgeY = Math.floor(edgePixel / width);
        const neighbors = [
          edgeY * width + (edgeX + width - 1) % width,
          edgeY * width + (edgeX + 1) % width,
          ((edgeY + height - 1) % height) * width + edgeX,
          ((edgeY + 1) % height) * width + edgeX,
        ];
        for (const neighbor of neighbors) {
          if (differs(edgePixel, neighbor) && source[neighbor * 4 + 3] >= 16) {
            pigmentB = neighbor;
            break;
          }
        }
      }
      if (pigmentB < 0) pigmentB = pixel;
      const a = pigmentA * 4, b = pigmentB * 4;
      const pigmentIsA = hash(x, y, seed + 0x19d4) < 0.5;
      const mix = 0.12 + hash(x, y, seed + 0x117) * 0.16;
      const primary = pigmentIsA ? a : b;
      const secondary = pigmentIsA ? b : a;
      output[sourceIndex] = Math.round(source[primary] * (1 - mix) + source[secondary] * mix);
      output[sourceIndex + 1] = Math.round(source[primary + 1] * (1 - mix) + source[secondary + 1] * mix);
      output[sourceIndex + 2] = Math.round(source[primary + 2] * (1 - mix) + source[secondary + 2] * mix);
      output[sourceIndex + 3] = grainAlpha;
    }
  }
  return output;
}

/** Composite a generated overlay over a copy of image data, preserving flat regions exactly. */
export function compositeEdgePowder(
  source: Uint8ClampedArray,
  overlay: Uint8ClampedArray,
): Uint8ClampedArray {
  const result = new Uint8ClampedArray(source);
  compositeEdgePowderInPlace(result, overlay);
  return result;
}

/** Composite into an already isolated export copy to avoid a second full-size allocation. */
export function compositeEdgePowderInPlace(
  target: Uint8ClampedArray,
  overlay: Uint8ClampedArray,
): void {
  for (let i = 0; i < target.length; i += 4) {
    const alpha = overlay[i + 3] / 255;
    if (alpha === 0) continue;
    target[i] = Math.round(overlay[i] * alpha + target[i] * (1 - alpha));
    target[i + 1] = Math.round(overlay[i + 1] * alpha + target[i + 1] * (1 - alpha));
    target[i + 2] = Math.round(overlay[i + 2] * alpha + target[i + 2] * (1 - alpha));
  }
}
