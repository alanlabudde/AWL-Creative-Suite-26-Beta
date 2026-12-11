import { periodX, periodY, type TorusDims } from './torusDims';
import { drawEnsoBrush, type EnsoStroke } from "./ensoBrush";
import { checkRecursiveAbort, forEachRecursiveBatch, type BatchProgress } from "./recursiveEnsoBatch";

/** Paint-only gain: never changes saved sources, path positions or recursion geometry. */
export function scaleRecursiveStrokeWidth(stroke: EnsoStroke, percent = 100): EnsoStroke {
  const gain = Math.max(0, Math.min(400, Number.isFinite(percent) ? percent : 100)) / 100;
  if (gain === 1) return stroke;
  return {
    ...stroke,
    width: stroke.width * gain,
    velocityWidthMin: stroke.velocityWidthMin * gain,
    velocityWidthMax: stroke.velocityWidthMax * gain,
    ...(stroke.bristleDiameter === undefined ? {} : { bristleDiameter: stroke.bristleDiameter * gain }),
    points: stroke.points.map(point => ({
      ...point,
      ...(point.velocityWidth === undefined ? {} : { velocityWidth: point.velocityWidth * gain }),
    })),
  };
}

/** Prepare both resolutions offscreen. Only the caller commits a complete job. */
export async function renderRecursiveEnsoBatch(options: {
  levels: EnsoStroke[][]; visible: boolean[]; tints: string[]; mix: number[];
  widthPercent?: number;
  opacityPercent?: number;
  universalBlendMode?: GlobalCompositeOperation;
  mode: "line" | "enso"; torusSize: TorusDims; exportScale: number;
  background: string; transparent: boolean;
  blendMode: GlobalCompositeOperation | "invert"; lineCap: CanvasLineCap;
  signal: AbortSignal; onProgress?: (progress: BatchProgress) => void;
}) {
  const screen = document.createElement("canvas"), full = document.createElement("canvas");
  screen.width = periodX(options.torusSize); screen.height = periodY(options.torusSize);
  full.width = Math.round(periodX(options.torusSize) * options.exportScale);
  full.height = Math.round(periodY(options.torusSize) * options.exportScale);
  const ctx = screen.getContext("2d"), exportCtx = full.getContext("2d");
  if (!ctx || !exportCtx) throw new Error("Could not prepare recursive drawing canvases.");
  try {
    if (!options.transparent) {
      ctx.fillStyle = exportCtx.fillStyle = options.background;
      ctx.fillRect(0, 0, screen.width, screen.height);
      exportCtx.fillRect(0, 0, full.width, full.height);
    }
    const total = options.levels.reduce((n, strokes, level) => n + (options.visible[level] ? strokes.length : 0), 0);
    let painted = 0;
    for (let level = 0; level < options.levels.length; level++) {
      if (!options.visible[level] || options.widthPercent === 0 || options.opacityPercent === 0) continue;
      await forEachRecursiveBatch(options.levels[level], original => {
        const mix = options.mix[level] / 100;
        const stroke: EnsoStroke = { ...scaleRecursiveStrokeWidth(original, options.widthPercent), renderMode: options.mode,
          opacity: original.opacity * Math.max(0, Math.min(100, options.opacityPercent ?? 100)) / 100,
          ...(mix > 0 ? { colorTint: { color: options.tints[level], mix } } : {}) };
        const blend = options.universalBlendMode ?? stroke.paintBlendMode ?? options.blendMode;
        ctx.globalCompositeOperation = exportCtx.globalCompositeOperation = blend === "invert" ? "difference" : blend;
        ctx.globalAlpha = exportCtx.globalAlpha = 1;
        const cap = stroke.paintLineCap ?? options.lineCap;
        drawEnsoBrush(ctx, stroke, options.torusSize, 1, 0, 0, cap);
        drawEnsoBrush(exportCtx, stroke, options.torusSize, options.exportScale, 0, 0, cap);
        painted++;
      }, options.signal, () => options.onProgress?.({
        phase: "render", level, paths: painted, points: 0, completed: painted, total,
      }));
    }
    checkRecursiveAbort(options.signal);
    return { screen, full };
  } catch (error) {
    screen.width = screen.height = full.width = full.height = 0;
    throw error;
  }
}
