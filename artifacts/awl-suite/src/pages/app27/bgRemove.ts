// Copied (NOT imported) from client/src/pages/app6/stampUtils.ts:84
// to honour the rule that App 6 files are off-limits and to avoid
// coupling Tile Studio to App 6's internal evolution.
export function applyColorToAlpha(
  imageData: ImageData,
  bgR: number,
  bgG: number,
  bgB: number,
  tolerance: number,
): ImageData {
  const data = new Uint8ClampedArray(imageData.data);
  const maxDist = Math.sqrt(3) * 255;
  const toleranceDist = (tolerance / 100) * maxDist;
  const fadeZone = toleranceDist * 0.15;
  for (let i = 0; i < data.length; i += 4) {
    const r = data[i], g = data[i + 1], b = data[i + 2];
    const dist = Math.sqrt((r - bgR) ** 2 + (g - bgG) ** 2 + (b - bgB) ** 2);
    if (dist <= toleranceDist - fadeZone) {
      data[i + 3] = 0;
    } else if (fadeZone > 0 && dist < toleranceDist + fadeZone) {
      const t = (dist - (toleranceDist - fadeZone)) / (2 * fadeZone);
      data[i + 3] = Math.round(t * data[i + 3]);
    }
  }
  return new ImageData(data, imageData.width, imageData.height);
}

// Tightest rect of pixels with alpha > threshold (default 0). Returns null
// if every pixel is fully transparent.
export function findAlphaBoundingBox(
  imageData: ImageData,
  alphaThreshold = 0,
): { x: number; y: number; w: number; h: number } | null {
  const { data, width, height } = imageData;
  let minX = width, minY = height, maxX = -1, maxY = -1;
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const a = data[(y * width + x) * 4 + 3];
      if (a > alphaThreshold) {
        if (x < minX) minX = x;
        if (x > maxX) maxX = x;
        if (y < minY) minY = y;
        if (y > maxY) maxY = y;
      }
    }
  }
  if (maxX < 0) return null;
  return { x: minX, y: minY, w: maxX - minX + 1, h: maxY - minY + 1 };
}

// Downsample a source image/canvas into an offscreen canvas whose longest side
// is <= maxLongSide. Returns the source unchanged if already small enough.
export function downsampleToMax(
  source: CanvasImageSource & { width: number; height: number },
  maxLongSide: number,
): HTMLCanvasElement {
  const sw = source.width;
  const sh = source.height;
  const longest = Math.max(sw, sh);
  const scale = longest > maxLongSide ? maxLongSide / longest : 1;
  const w = Math.max(1, Math.round(sw * scale));
  const h = Math.max(1, Math.round(sh * scale));
  const c = document.createElement('canvas');
  c.width = w;
  c.height = h;
  const ctx = c.getContext('2d')!;
  ctx.drawImage(source, 0, 0, w, h);
  return c;
}
