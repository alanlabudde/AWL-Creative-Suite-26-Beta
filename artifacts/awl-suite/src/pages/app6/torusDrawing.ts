// Standalone torus drawing primitives — no React imports, no component state.
// All state that was previously captured via closure is passed explicitly.

export function snapCoord(val: number, antiAliasing: boolean): number {
  if (antiAliasing) return val;
  return Math.round(val * 2) / 2;
}

export function drawArrow(
  ctx: CanvasRenderingContext2D,
  x: number, y: number,
  angle: number,
  size: number,
  color: string,
  offsetX: number, offsetY: number,
  TORUS_SIZE: number,
  effectiveLineCap: CanvasLineCap,
  TORUS_HEIGHT: number = TORUS_SIZE
): void {
  const wingAngle = Math.PI / 6;

  const leftWingX = x - size * Math.cos(angle - wingAngle);
  const leftWingY = y - size * Math.sin(angle - wingAngle);
  const rightWingX = x - size * Math.cos(angle + wingAngle);
  const rightWingY = y - size * Math.sin(angle + wingAngle);

  const allX = [x, leftWingX, rightWingX];
  const allY = [y, leftWingY, rightWingY];
  const minTileX = Math.floor(Math.min(...allX) / TORUS_SIZE);
  const maxTileX = Math.floor(Math.max(...allX) / TORUS_SIZE);
  const minTileY = Math.floor(Math.min(...allY) / TORUS_HEIGHT);
  const maxTileY = Math.floor(Math.max(...allY) / TORUS_HEIGHT);

  ctx.save();
  ctx.beginPath();
  ctx.rect(offsetX, offsetY, TORUS_SIZE, TORUS_HEIGHT);
  ctx.clip();

  ctx.strokeStyle = color;
  ctx.lineCap = effectiveLineCap;
  ctx.lineJoin = "round";

  for (let tx = minTileX; tx <= maxTileX; tx++) {
    for (let ty = minTileY; ty <= maxTileY; ty++) {
      const shiftX = -tx * TORUS_SIZE;
      const shiftY = -ty * TORUS_HEIGHT;
      ctx.beginPath();
      ctx.moveTo(offsetX + leftWingX + shiftX, offsetY + leftWingY + shiftY);
      ctx.lineTo(offsetX + x + shiftX, offsetY + y + shiftY);
      ctx.lineTo(offsetX + rightWingX + shiftX, offsetY + rightWingY + shiftY);
      ctx.stroke();
    }
  }

  ctx.restore();
}

export function drawTorusLine(
  ctx: CanvasRenderingContext2D,
  x1: number, y1: number,
  x2: number, y2: number,
  offsetX: number, offsetY: number,
  TORUS_SIZE: number,
  antiAliasing: boolean,
  collisionCanvas: HTMLCanvasElement | null,
  TORUS_HEIGHT: number = TORUS_SIZE
): void {
  const sx1 = snapCoord(x1, antiAliasing), sy1 = snapCoord(y1, antiAliasing);
  const sx2 = snapCoord(x2, antiAliasing), sy2 = snapCoord(y2, antiAliasing);

  const extraTiles = Math.ceil(ctx.lineWidth / 2 / Math.min(TORUS_SIZE, TORUS_HEIGHT));
  const minTileX = Math.floor(Math.min(sx1, sx2) / TORUS_SIZE) - extraTiles;
  const maxTileX = Math.floor(Math.max(sx1, sx2) / TORUS_SIZE) + extraTiles;
  const minTileY = Math.floor(Math.min(sy1, sy2) / TORUS_HEIGHT) - extraTiles;
  const maxTileY = Math.floor(Math.max(sy1, sy2) / TORUS_HEIGHT) + extraTiles;

  ctx.save();
  ctx.beginPath();
  ctx.rect(offsetX, offsetY, TORUS_SIZE, TORUS_HEIGHT);
  ctx.clip();

  if (!antiAliasing) ctx.imageSmoothingEnabled = false;

  for (let tx = minTileX; tx <= maxTileX; tx++) {
    for (let ty = minTileY; ty <= maxTileY; ty++) {
      const shiftX = -tx * TORUS_SIZE;
      const shiftY = -ty * TORUS_HEIGHT;
      ctx.beginPath();
      ctx.moveTo(offsetX + sx1 + shiftX, offsetY + sy1 + shiftY);
      ctx.lineTo(offsetX + sx2 + shiftX, offsetY + sy2 + shiftY);
      ctx.stroke();
    }
  }

  ctx.restore();

  if (collisionCanvas) {
    const collisionCtx = collisionCanvas.getContext("2d");
    if (collisionCtx) {
      collisionCtx.strokeStyle = ctx.strokeStyle;
      collisionCtx.lineWidth = ctx.lineWidth;
      collisionCtx.lineCap = ctx.lineCap;
      for (let tx = minTileX; tx <= maxTileX; tx++) {
        for (let ty = minTileY; ty <= maxTileY; ty++) {
          const shiftX = -tx * TORUS_SIZE;
          const shiftY = -ty * TORUS_HEIGHT;
          collisionCtx.beginPath();
          collisionCtx.moveTo(sx1 + shiftX, sy1 + shiftY);
          collisionCtx.lineTo(sx2 + shiftX, sy2 + shiftY);
          collisionCtx.stroke();
        }
      }
    }
  }
}

export function drawTorusArc(
  ctx: CanvasRenderingContext2D,
  centerX: number, centerY: number,
  radius: number,
  startAngle: number, endAngle: number,
  offsetX: number, offsetY: number,
  TORUS_SIZE: number,
  antiAliasing: boolean,
  collisionCanvas: HTMLCanvasElement | null,
  TORUS_HEIGHT: number = TORUS_SIZE
): void {
  const scx = snapCoord(centerX, antiAliasing), scy = snapCoord(centerY, antiAliasing);
  const sr = antiAliasing ? radius : Math.round(radius);

  const arcSpan = Math.abs(endAngle - startAngle);
  const steps = Math.max(4, Math.ceil(arcSpan / (Math.PI / 4)));
  let minX = scx, maxX = scx, minY = scy, maxY = scy;
  for (let i = 0; i <= steps; i++) {
    const a = startAngle + (endAngle - startAngle) * i / steps;
    minX = Math.min(minX, scx + Math.cos(a) * sr);
    maxX = Math.max(maxX, scx + Math.cos(a) * sr);
    minY = Math.min(minY, scy + Math.sin(a) * sr);
    maxY = Math.max(maxY, scy + Math.sin(a) * sr);
  }

  const minTileX = Math.floor(minX / TORUS_SIZE);
  const maxTileX = Math.floor(maxX / TORUS_SIZE);
  const minTileY = Math.floor(minY / TORUS_HEIGHT);
  const maxTileY = Math.floor(maxY / TORUS_HEIGHT);

  ctx.save();
  ctx.beginPath();
  ctx.rect(offsetX, offsetY, TORUS_SIZE, TORUS_HEIGHT);
  ctx.clip();

  if (!antiAliasing) ctx.imageSmoothingEnabled = false;

  for (let tx = minTileX; tx <= maxTileX; tx++) {
    for (let ty = minTileY; ty <= maxTileY; ty++) {
      const shiftX = -tx * TORUS_SIZE;
      const shiftY = -ty * TORUS_HEIGHT;
      ctx.beginPath();
      ctx.arc(offsetX + scx + shiftX, offsetY + scy + shiftY, sr, startAngle, endAngle, endAngle < startAngle);
      ctx.stroke();
    }
  }

  ctx.restore();

  if (collisionCanvas) {
    const collisionCtx = collisionCanvas.getContext("2d");
    if (collisionCtx) {
      collisionCtx.strokeStyle = ctx.strokeStyle;
      collisionCtx.lineWidth = ctx.lineWidth;
      collisionCtx.lineCap = ctx.lineCap;
      for (let tx = minTileX; tx <= maxTileX; tx++) {
        for (let ty = minTileY; ty <= maxTileY; ty++) {
          const shiftX = -tx * TORUS_SIZE;
          const shiftY = -ty * TORUS_HEIGHT;
          collisionCtx.beginPath();
          collisionCtx.arc(scx + shiftX, scy + shiftY, sr, startAngle, endAngle, endAngle < startAngle);
          collisionCtx.stroke();
        }
      }
    }
  }
}

export function drawExportTorusArc(
  ctx: CanvasRenderingContext2D,
  centerX: number, centerY: number,
  radius: number,
  startAngle: number, endAngle: number,
  scale: number,
  torusSize: number,
  antiAliasing: boolean,
  torusHeight: number = torusSize
): void {
  const scaledTorusSize = torusSize * scale;
  const scaledTorusHeight = torusHeight * scale;
  const snappedCenterX = snapCoord(centerX, antiAliasing);
  const snappedCenterY = snapCoord(centerY, antiAliasing);
  const snappedRadius = antiAliasing ? radius : Math.round(radius);
  const scaledCenterX = snappedCenterX * scale;
  const scaledCenterY = snappedCenterY * scale;
  const scaledRadius = snappedRadius * scale;

  const arcSpan = Math.abs(endAngle - startAngle);
  const steps = Math.max(4, Math.ceil(arcSpan / (Math.PI / 4)));
  let minX = snappedCenterX, maxX = snappedCenterX;
  let minY = snappedCenterY, maxY = snappedCenterY;
  for (let i = 0; i <= steps; i++) {
    const a = startAngle + (endAngle - startAngle) * i / steps;
    const px = snappedCenterX + Math.cos(a) * snappedRadius;
    const py = snappedCenterY + Math.sin(a) * snappedRadius;
    minX = Math.min(minX, px); maxX = Math.max(maxX, px);
    minY = Math.min(minY, py); maxY = Math.max(maxY, py);
  }

  const minTileX = Math.floor(minX / torusSize);
  const maxTileX = Math.floor(maxX / torusSize);
  const minTileY = Math.floor(minY / torusHeight);
  const maxTileY = Math.floor(maxY / torusHeight);

  ctx.save();
  ctx.beginPath();
  ctx.rect(0, 0, scaledTorusSize, scaledTorusHeight);
  ctx.clip();

  if (!antiAliasing) ctx.imageSmoothingEnabled = false;

  for (let tx = minTileX; tx <= maxTileX; tx++) {
    for (let ty = minTileY; ty <= maxTileY; ty++) {
      const shiftX = -tx * scaledTorusSize;
      const shiftY = -ty * scaledTorusHeight;
      ctx.beginPath();
      ctx.arc(scaledCenterX + shiftX, scaledCenterY + shiftY, scaledRadius, startAngle, endAngle, endAngle < startAngle);
      ctx.stroke();
    }
  }

  ctx.restore();
}

export function drawExportTorusLine(
  ctx: CanvasRenderingContext2D,
  x1: number, y1: number,
  x2: number, y2: number,
  scale: number,
  torusSize: number,
  antiAliasing: boolean,
  torusHeight: number = torusSize
): void {
  const scaledTorusSize = torusSize * scale;
  const scaledTorusHeight = torusHeight * scale;
  const snappedX1 = snapCoord(x1, antiAliasing), snappedY1 = snapCoord(y1, antiAliasing);
  const snappedX2 = snapCoord(x2, antiAliasing), snappedY2 = snapCoord(y2, antiAliasing);
  const sx1 = snappedX1 * scale, sy1 = snappedY1 * scale;
  const sx2 = snappedX2 * scale, sy2 = snappedY2 * scale;

  const extraTilesExport = Math.ceil((ctx.lineWidth / 2 / scale) / Math.min(torusSize, torusHeight));
  const minTileX = Math.floor(Math.min(snappedX1, snappedX2) / torusSize) - extraTilesExport;
  const maxTileX = Math.floor(Math.max(snappedX1, snappedX2) / torusSize) + extraTilesExport;
  const minTileY = Math.floor(Math.min(snappedY1, snappedY2) / torusHeight) - extraTilesExport;
  const maxTileY = Math.floor(Math.max(snappedY1, snappedY2) / torusHeight) + extraTilesExport;

  ctx.save();
  ctx.beginPath();
  ctx.rect(0, 0, scaledTorusSize, scaledTorusHeight);
  ctx.clip();

  if (!antiAliasing) ctx.imageSmoothingEnabled = false;

  for (let tx = minTileX; tx <= maxTileX; tx++) {
    for (let ty = minTileY; ty <= maxTileY; ty++) {
      const shiftX = -tx * scaledTorusSize;
      const shiftY = -ty * scaledTorusHeight;
      ctx.beginPath();
      ctx.moveTo(sx1 + shiftX, sy1 + shiftY);
      ctx.lineTo(sx2 + shiftX, sy2 + shiftY);
      ctx.stroke();
    }
  }

  ctx.restore();
}

export function drawExportArrow(
  ctx: CanvasRenderingContext2D,
  x: number, y: number,
  angle: number, size: number,
  scale: number, torusSize: number,
  torusHeight: number = torusSize
): void {
  const scaledTorusSize = torusSize * scale;
  const scaledTorusHeight = torusHeight * scale;
  const sx = x * scale, sy = y * scale;
  const scaledSize = size * scale;
  const wingAngle = Math.PI / 6;

  const leftWingX = sx - scaledSize * Math.cos(angle - wingAngle);
  const leftWingY = sy - scaledSize * Math.sin(angle - wingAngle);
  const rightWingX = sx - scaledSize * Math.cos(angle + wingAngle);
  const rightWingY = sy - scaledSize * Math.sin(angle + wingAngle);

  const allX = [x, x - size * Math.cos(angle - wingAngle), x - size * Math.cos(angle + wingAngle)];
  const allY = [y, y - size * Math.sin(angle - wingAngle), y - size * Math.sin(angle + wingAngle)];
  const minTileX = Math.floor(Math.min(...allX) / torusSize);
  const maxTileX = Math.floor(Math.max(...allX) / torusSize);
  const minTileY = Math.floor(Math.min(...allY) / torusHeight);
  const maxTileY = Math.floor(Math.max(...allY) / torusHeight);

  ctx.save();
  ctx.beginPath();
  ctx.rect(0, 0, scaledTorusSize, scaledTorusHeight);
  ctx.clip();

  for (let tx = minTileX; tx <= maxTileX; tx++) {
    for (let ty = minTileY; ty <= maxTileY; ty++) {
      const shiftX = -tx * scaledTorusSize;
      const shiftY = -ty * scaledTorusHeight;
      ctx.beginPath();
      ctx.moveTo(leftWingX + shiftX, leftWingY + shiftY);
      ctx.lineTo(sx + shiftX, sy + shiftY);
      ctx.lineTo(rightWingX + shiftX, rightWingY + shiftY);
      ctx.stroke();
    }
  }

  ctx.restore();
}

// ── Shared draw-context helpers ───────────────────────────────────────────────
// Single entry point for blend mode + opacity so adding a new parameter in
// the future is a one-line change here rather than touching every draw path.

export function applyDrawCtx(
  ctx: CanvasRenderingContext2D,
  exportCtx: CanvasRenderingContext2D | null,
  blendMode: GlobalCompositeOperation | "invert",
  effectiveOpacity: number
): void {
  const effectiveBlendMode: GlobalCompositeOperation =
    blendMode === "invert" ? "difference" : blendMode;
  ctx.globalCompositeOperation = effectiveBlendMode;
  ctx.globalAlpha = effectiveOpacity;
  if (exportCtx) {
    exportCtx.globalCompositeOperation = effectiveBlendMode;
    exportCtx.globalAlpha = effectiveOpacity;
  }
}

export function resetDrawCtx(
  ctx: CanvasRenderingContext2D,
  exportCtx: CanvasRenderingContext2D | null
): void {
  ctx.globalCompositeOperation = "source-over";
  ctx.globalAlpha = 1;
  if (exportCtx) {
    exportCtx.globalCompositeOperation = "source-over";
    exportCtx.globalAlpha = 1;
  }
}
