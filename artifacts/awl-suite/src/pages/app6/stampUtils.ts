export type BrushShape = "Line" | "Circle" | "Cross" | "Square" | "Diamond" | "Triangle" | "Star" | "X";
export type MipmapCanvas = OffscreenCanvas | HTMLCanvasElement;

export const MIPMAP_SIZES = [256, 128, 64, 32, 16, 8] as const;
export const GR_PHI = 1.6180339887;

export function pickGRInterval(scale: number, spread: number): number {
  const count = 2 * spread + 1;
  const e = Math.floor(Math.random() * count) - spread;
  return Math.max(1, scale * Math.pow(GR_PHI, e));
}

export function drawStampShape(
  ctx: CanvasRenderingContext2D,
  cx: number, cy: number,
  size: number,
  angle: number,
  shape: BrushShape
): void {
  if (shape === "Line" || shape === "Circle") {
    ctx.beginPath();
    ctx.arc(cx, cy, Math.max(0.5, size), 0, Math.PI * 2);
    ctx.fill();
    return;
  }
  ctx.save();
  ctx.translate(cx, cy);
  ctx.rotate(angle);
  switch (shape) {
    case "Square": {
      ctx.fillRect(-size, -size, size * 2, size * 2);
      break;
    }
    case "Diamond": {
      ctx.beginPath();
      ctx.moveTo(0, -size);
      ctx.lineTo(size, 0);
      ctx.lineTo(0, size);
      ctx.lineTo(-size, 0);
      ctx.closePath();
      ctx.fill();
      break;
    }
    case "Cross": {
      const arm = Math.max(0.5, size * 0.38);
      ctx.fillRect(-arm, -size, arm * 2, size * 2);
      ctx.fillRect(-size, -arm, size * 2, arm * 2);
      break;
    }
    case "Triangle": {
      ctx.beginPath();
      ctx.moveTo(0, -size);
      ctx.lineTo(size * 0.866, size * 0.5);
      ctx.lineTo(-size * 0.866, size * 0.5);
      ctx.closePath();
      ctx.fill();
      break;
    }
    case "Star": {
      const outerR = size;
      const innerR = size * 0.382;
      ctx.beginPath();
      for (let j = 0; j < 10; j++) {
        const a = (j * Math.PI) / 5 - Math.PI / 2;
        const r = j % 2 === 0 ? outerR : innerR;
        if (j === 0) ctx.moveTo(r * Math.cos(a), r * Math.sin(a));
        else ctx.lineTo(r * Math.cos(a), r * Math.sin(a));
      }
      ctx.closePath();
      ctx.fill();
      break;
    }
    case "X": {
      const arm = Math.max(0.5, size * 0.38);
      ctx.rotate(Math.PI / 4);
      ctx.fillRect(-arm, -size, arm * 2, size * 2);
      ctx.fillRect(-size, -arm, size * 2, arm * 2);
      break;
    }
  }
  ctx.restore();
}

export function applyColorToAlpha(imageData: ImageData, bgR: number, bgG: number, bgB: number, tolerance: number): ImageData {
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

const _hasOffscreenCanvas = typeof OffscreenCanvas !== "undefined";

function _makeMipmapCanvas(size: number): { canvas: HTMLCanvasElement | OffscreenCanvas; ctx: CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D } | null {
  if (_hasOffscreenCanvas) {
    const oc = new OffscreenCanvas(size, size);
    const ctx = oc.getContext("2d");
    return ctx ? { canvas: oc, ctx } : null;
  }
  const el = document.createElement("canvas");
  el.width = size; el.height = size;
  const ctx = el.getContext("2d");
  return ctx ? { canvas: el, ctx } : null;
}

export function generateImageStampMipmaps(
  src: string,
  bgR: number, bgG: number, bgB: number,
  tolerance: number
): Promise<(OffscreenCanvas | HTMLCanvasElement)[]> {
  return new Promise((resolve, reject) => {
    const img = new Image();
    img.onload = () => {
      const mipmaps: (OffscreenCanvas | HTMLCanvasElement)[] = [];
      for (const size of MIPMAP_SIZES) {
        const pair = _makeMipmapCanvas(size);
        if (!pair) continue;
        const { canvas, ctx } = pair;
        (ctx as CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D).drawImage(img, 0, 0, size, size);
        const id = (ctx as CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D).getImageData(0, 0, size, size);
        const processed = applyColorToAlpha(id, bgR, bgG, bgB, tolerance);
        (ctx as CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D).clearRect(0, 0, size, size);
        (ctx as CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D).putImageData(processed, 0, 0);
        mipmaps.push(canvas as OffscreenCanvas | HTMLCanvasElement);
      }
      resolve(mipmaps);
    };
    img.onerror = reject;
    img.src = src;
  });
}

export function selectImageMipmap(mipmaps: MipmapCanvas[], brushDiameter: number): MipmapCanvas {
  let best = 0;
  let bestDist = Math.abs(MIPMAP_SIZES[0] - brushDiameter);
  for (let i = 1; i < MIPMAP_SIZES.length; i++) {
    const d = Math.abs(MIPMAP_SIZES[i] - brushDiameter);
    if (d < bestDist) { bestDist = d; best = i; }
  }
  return mipmaps[best];
}

export function drawImageWhiteMask(
  ctx: CanvasRenderingContext2D,
  src: MipmapCanvas,
  dx: number, dy: number, dw: number, dh: number
): void {
  const w = Math.max(1, Math.round(Math.abs(dw)));
  const h = Math.max(1, Math.round(Math.abs(dh)));
  const tmp = document.createElement("canvas");
  tmp.width = w;
  tmp.height = h;
  const tc = tmp.getContext("2d");
  if (!tc) return;
  tc.drawImage(src, 0, 0, w, h);
  tc.globalCompositeOperation = "source-in";
  tc.fillStyle = "#ffffff";
  tc.fillRect(0, 0, w, h);
  ctx.drawImage(tmp, dx, dy, dw, dh);
}

export function computeRakeOffsets(
  prevX: number, prevY: number, currX: number, currY: number,
  nodes: number, spacingPx: number
): Array<{ px: number; py: number }> {
  if (nodes <= 1 || spacingPx <= 1) return [{ px: 0, py: 0 }];
  const sdx = currX - prevX;
  const sdy = currY - prevY;
  const slen = Math.sqrt(sdx * sdx + sdy * sdy);
  const perpX = slen > 0.001 ? -sdy / slen : 0;
  const perpY = slen > 0.001 ?  sdx / slen : 1;
  const halfSpan = (nodes - 1) / 2;
  const offsets: Array<{ px: number; py: number }> = [];
  for (let i = 0; i < nodes; i++) {
    const t = (i - halfSpan) * spacingPx;
    offsets.push({ px: perpX * t, py: perpY * t });
  }
  return offsets;
}

export function boxBlurToroidal(d: Uint8ClampedArray, w: number, h: number, r: number): Uint8ClampedArray {
  const span = 2 * r + 1;
  const inv  = 1 / span;
  const temp   = new Float32Array(d.length);
  const result = new Uint8ClampedArray(d.length);

  for (let y = 0; y < h; y++) {
    let sr = 0, sg = 0, sb = 0;
    for (let dx = -r; dx <= r; dx++) {
      const nx  = ((dx % w) + w) % w;
      const idx = (y * w + nx) * 4;
      sr += d[idx]; sg += d[idx + 1]; sb += d[idx + 2];
    }
    let baseIdx = y * w * 4;
    temp[baseIdx] = sr * inv; temp[baseIdx + 1] = sg * inv; temp[baseIdx + 2] = sb * inv; temp[baseIdx + 3] = d[baseIdx + 3];
    for (let x = 1; x < w; x++) {
      const addX   = (x + r)               % w;
      const remX   = ((x - r - 1) % w + w) % w;
      const addIdx = (y * w + addX) * 4;
      const remIdx = (y * w + remX) * 4;
      sr += d[addIdx] - d[remIdx]; sg += d[addIdx + 1] - d[remIdx + 1]; sb += d[addIdx + 2] - d[remIdx + 2];
      const dstIdx = (y * w + x) * 4;
      temp[dstIdx] = sr * inv; temp[dstIdx + 1] = sg * inv; temp[dstIdx + 2] = sb * inv; temp[dstIdx + 3] = d[dstIdx + 3];
    }
  }

  for (let x = 0; x < w; x++) {
    let sr = 0, sg = 0, sb = 0;
    for (let dy = -r; dy <= r; dy++) {
      const ny  = ((dy % h) + h) % h;
      const idx = (ny * w + x) * 4;
      sr += temp[idx]; sg += temp[idx + 1]; sb += temp[idx + 2];
    }
    let baseIdx = x * 4;
    result[baseIdx] = Math.max(0, Math.min(255, Math.round(sr * inv))); result[baseIdx + 1] = Math.max(0, Math.min(255, Math.round(sg * inv))); result[baseIdx + 2] = Math.max(0, Math.min(255, Math.round(sb * inv))); result[baseIdx + 3] = d[baseIdx + 3];
    for (let y = 1; y < h; y++) {
      const addY   = (y + r)               % h;
      const remY   = ((y - r - 1) % h + h) % h;
      const addIdx = (addY * w + x) * 4;
      const remIdx = (remY * w + x) * 4;
      sr += temp[addIdx] - temp[remIdx]; sg += temp[addIdx + 1] - temp[remIdx + 1]; sb += temp[addIdx + 2] - temp[remIdx + 2];
      const dstIdx = (y * w + x) * 4;
      result[dstIdx] = Math.max(0, Math.min(255, Math.round(sr * inv))); result[dstIdx + 1] = Math.max(0, Math.min(255, Math.round(sg * inv))); result[dstIdx + 2] = Math.max(0, Math.min(255, Math.round(sb * inv))); result[dstIdx + 3] = d[dstIdx + 3];
    }
  }
  return result;
}
