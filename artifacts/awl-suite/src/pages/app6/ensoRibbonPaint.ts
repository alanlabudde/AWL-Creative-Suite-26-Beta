import { periodX, periodY, type TorusDims } from './torusDims';
import type { EnsoBristle, EnsoPoint } from "./ensoBrush";
import type { EnsoPaint } from "./ensoStyle";

/** Fixed-size reusable tiles keep full-resolution exports bounded in memory. */
const TILE = 1024;
export function createEnsoColorLayer(torusSize: TorusDims, scale: number) {
  const size = Math.min(TILE, Math.ceil(Math.max(periodX(torusSize), periodY(torusSize)) * scale));
  const canvas = typeof OffscreenCanvas !== "undefined"
    ? new OffscreenCanvas(size, size) : document.createElement("canvas");
  canvas.width = size; canvas.height = size;
  const ctx = canvas.getContext("2d") as CanvasRenderingContext2D | null;
  if (!ctx) throw new Error("Enso could not create its color coating canvas.");
  return { canvas, ctx, size };
}
export type EnsoColorLayer = ReturnType<typeof createEnsoColorLayer>;
const rgba = (hex: string, alpha: number) =>
  `rgba(${parseInt(hex.slice(1, 3), 16)},${parseInt(hex.slice(3, 5), 16)},${parseInt(hex.slice(5, 7), 16)},${alpha})`;

/**
 * Color/alpha is copied into overlapping opaque-coverage strips first.
 * A continuous ribbon mask is applied ONCE afterward. Source-over translucent
 * per-sample strokes would recreate the old perpendicular alpha bands.
 */
export function paintEnsoColoredRibbon(
  main: CanvasRenderingContext2D,
  layer: EnsoColorLayer,
  paint: EnsoPaint,
  bristle: EnsoBristle,
  run: readonly EnsoPoint[],
  halfWidths: readonly number[],
  tile: { x: number; y: number },
  scale: number,
  torusSize: TorusDims,
  offsetX: number,
  offsetY: number,
  bodyAlpha: number,
  coreAlpha: number | null,
  mask: (ctx: CanvasRenderingContext2D, core: boolean) => void,
) {
  const frameX = Math.ceil(periodX(torusSize) * scale), frameY = Math.ceil(periodY(torusSize) * scale);
  let minX = frameX, minY = frameY, maxX = 0, maxY = 0, maxHalf = 0;
  const vertices = run.map((point, i) => {
    const before = run[Math.max(0, i - 1)], after = run[Math.min(run.length - 1, i + 1)];
    const dx = after.x - before.x, dy = after.y - before.y;
    const length = Math.hypot(dx, dy) || 1;
    const x = (point.x + tile.x) * scale, y = (point.y + tile.y) * scale;
    const half = halfWidths[i] * scale;
    const cap = (i === 0 || i === run.length - 1) && !point.hardCut ? half : 0;
    const radiusX = Math.max(Math.abs(-dy / length) * half, cap) + 2;
    const radiusY = Math.max(Math.abs(dx / length) * half, cap) + 2;
    minX = Math.min(minX, x - radiusX); maxX = Math.max(maxX, x + radiusX);
    minY = Math.min(minY, y - radiusY); maxY = Math.max(maxY, y + radiusY);
    maxHalf = Math.max(maxHalf, half);
    return { x, y, nx: -dy / length, ny: dx / length };
  });
  minX = Math.max(0, Math.floor(minX)); minY = Math.max(0, Math.floor(minY));
  maxX = Math.min(frameX, Math.ceil(maxX)); maxY = Math.min(frameY, Math.ceil(maxY));
  if (minX >= maxX || minY >= maxY) return;
  const distance = (point: EnsoPoint) => point.paintDistance ?? point.t * paint.total;
  const firstDistance = distance(run[0]);
  const firstColor = paint.colorAt(bristle.index, bristle.offset, firstDistance,
    run[0].paintSpeed ?? run[0].pointerSpeed);
  const colorAt = (d: number, speed: number) =>
    rgba(paint.colorAt(bristle.index, bristle.offset, Math.max(0, Math.min(paint.total, d)), speed),
      paint.alphaAt(d));

  for (let py = minY; py < maxY; py += layer.size) {
    for (let px = minX; px < maxX; px += layer.size) {
      const width = Math.min(layer.size, maxX - px), height = Math.min(layer.size, maxY - py);
      const ctx = layer.ctx;
      ctx.clearRect(0, 0, width, height);
      ctx.save();
      ctx.translate(-px, -py);
      ctx.beginPath(); ctx.rect(px, py, width, height); ctx.clip();
      ctx.globalAlpha = 1;
      ctx.globalCompositeOperation = "source-over";
      ctx.fillStyle = rgba(firstColor, paint.alphaAt(firstDistance));
      ctx.fillRect(px, py, width, height);
      for (let i = 1; i < run.length; i++) {
        const a = vertices[i - 1], b = vertices[i];
        const dx = b.x - a.x, dy = b.y - a.y, length = Math.hypot(dx, dy);
        if (length < 1e-6) continue;
        const coatHalf = Math.max(halfWidths[i - 1], halfWidths[i]) * scale * 2 + 4;
        if (Math.max(a.x, b.x) + coatHalf < px || Math.min(a.x, b.x) - coatHalf > px + width ||
          Math.max(a.y, b.y) + coatHalf < py || Math.min(a.y, b.y) - coatHalf > py + height) continue;
        const ux = dx / length, uy = dy / length;
        // Pixel overlap eliminates antialias cracks without accumulating alpha.
        const padA = i === 1 ? maxHalf + 2 : 1.5;
        const padB = i === run.length - 1 ? maxHalf + 2 : 1.5;
        const ax = a.x - ux * padA, ay = a.y - uy * padA;
        const bx = b.x + ux * padB, by = b.y + uy * padB;
        const fromD = distance(run[i - 1]), toD = distance(run[i]);
        const ratio = (toD - fromD) / length;
        const lowD = fromD - padA * ratio, highD = toD + padB * ratio;
        const speedA = run[i - 1].paintSpeed ?? run[i - 1].pointerSpeed ?? 0;
        const speedB = run[i].paintSpeed ?? run[i].pointerSpeed ?? 0;
        const gradient = ctx.createLinearGradient(ax, ay, bx, by);
        const addStop = (d: number) => {
          const f = Math.max(0, Math.min(1, (d - lowD) / Math.max(1e-9, highD - lowD)));
          const speedF = Math.max(0, Math.min(1, (d - fromD) / Math.max(1e-9, toD - fromD)));
          gradient.addColorStop(f, colorAt(d, speedA + (speedB - speedA) * speedF));
        };
        addStop(lowD);
        for (const boundary of paint.breaksBetween(lowD, highD)) {
          const epsilon = Math.min(1e-5, (highD - lowD) * 1e-6);
          addStop(Math.max(lowD, boundary - epsilon));
          addStop(Math.min(highD, boundary + epsilon));
        }
        addStop(highD);
        ctx.save();
        ctx.beginPath();
        ctx.moveTo(ax + a.nx * coatHalf, ay + a.ny * coatHalf);
        ctx.lineTo(bx + b.nx * coatHalf, by + b.ny * coatHalf);
        ctx.lineTo(bx - b.nx * coatHalf, by - b.ny * coatHalf);
        ctx.lineTo(ax - a.nx * coatHalf, ay - a.ny * coatHalf);
        ctx.closePath(); ctx.clip();
        ctx.globalCompositeOperation = "copy";
        ctx.fillStyle = gradient;
        ctx.fillRect(px, py, width, height);
        ctx.restore();
      }
      ctx.globalCompositeOperation = "destination-in";
      ctx.fillStyle = "#ffffff";
      mask(ctx, false);
      ctx.restore();
      main.globalAlpha = bodyAlpha;
      main.drawImage(layer.canvas, 0, 0, width, height,
        offsetX + px, offsetY + py, width, height);
      if (coreAlpha !== null) {
        ctx.save();
        ctx.translate(-px, -py);
        ctx.beginPath(); ctx.rect(px, py, width, height); ctx.clip();
        ctx.globalCompositeOperation = "destination-in";
        ctx.globalAlpha = 1; ctx.fillStyle = "#ffffff";
        mask(ctx, true);
        ctx.restore();
        main.globalAlpha = coreAlpha;
        main.drawImage(layer.canvas, 0, 0, width, height,
          offsetX + px, offsetY + py, width, height);
      }
    }
  }
}
