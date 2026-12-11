import type { BodyPhysics } from "./body-physics";
import { periodicOffsets } from "./field-arrows";
import Matter from "matter-js";
import { getBezierSourceOutline, getCurveGeometry, traceCurve } from "./body-shape-curves";

export type TrailMode = "dots" | "line" | "shape";
export type TrailColorMode = "fixed" | "speed" | "curvature";
export type TrailWidthMode = "speed" | "curvature";
export type TrailOptions = {
  enabled: boolean;
  visible: boolean;
  mode: TrailMode;
  intervalMs: number;
  width: number;
  opacity: number;
  color: string;
  useObjectColors: boolean;
  colorMode: TrailColorMode;
  lowColor: string;
  highColor: string;
  colorResponse: number;
  widthByMotion: boolean;
  widthMode: TrailWidthMode;
  minLineWidth: number;
  maxLineWidth: number;
  widthByObjectSize: boolean;
};
export type TrailMark = {
  mode: TrailMode;
  id: number;
  x: number;
  y: number;
  fromX?: number;
  fromY?: number;
  speed: number;
  curvature: number;
  objectSizeScale: number;
  color: string;
  parts?: { x: number; y: number }[][];
  smoothSilhouette?: boolean;
};
const MAX_TRAIL_MARKS = 20000;
const REFERENCE_OBJECT_SIZE = 60;

/** Stores only paint marks; trails never enter Matter's collision world. */
export class TrailRecorder {
  readonly marks: TrailMark[] = [];
  revision = 0;
  private lastPosition = new Map<number, { x: number; y: number }>();
  private elapsed = 0;
  private motion = new Map<number, { x: number; y: number; vx: number; vy: number; curvature: number }>();

  clear() {
    this.marks.length = 0;
    this.revision++;
    this.lastPosition.clear();
    this.motion.clear();
    this.elapsed = 0;
  }

  snapshot() {
    return structuredClone(this.marks);
  }

  restore(marks: readonly TrailMark[]) {
    this.clear();
    for (const mark of structuredClone(marks.slice(-MAX_TRAIL_MARKS))) this.marks.push(mark);
  }

  syncObjectColors(physics: BodyPhysics) {
    const colors = new Map(physics.allShapes.map(shape => [shape.id, shape.color]));
    let changed = false;
    for (const mark of this.marks) {
      const color = colors.get(mark.id);
      if (color && mark.color !== color) {
        mark.color = color;
        changed = true;
      }
    }
    return changed;
  }

  advance(physics: BodyPhysics, options: TrailOptions, stepMs: number) {
    if (!options.enabled) {
      this.elapsed = 0;
      this.lastPosition.clear();
      this.motion.clear();
      return this.marks.length;
    }
    // Measure direction changes at simulation frequency, independent of paint
    // sampling interval. A slower stamp rate must not change the measured bend.
    for (const shape of physics.shapes) {
      const { x, y } = shape.master.position;
      const velocity = Matter.Body.getVelocity(shape.master);
      const old = this.motion.get(shape.id);
      let curvature = old?.curvature ?? 0;
      if (old) {
        let dx = x - old.x, dy = y - old.y;
        if (physics.boundary === "toroidal") {
          dx -= Math.round(dx / physics.width) * physics.width;
          dy -= Math.round(dy / physics.height) * physics.height;
        }
        const distance = Math.hypot(dx, dy);
        if (distance > .05 && Math.hypot(velocity.x, velocity.y) > .1 && Math.hypot(old.vx, old.vy) > .1) {
          const angle = Math.abs(Math.atan2(old.vx * velocity.y - old.vy * velocity.x, old.vx * velocity.x + old.vy * velocity.y));
          const blend = 1 - Math.exp(-stepMs / 80);
          curvature += (Math.min(1, angle / distance) - curvature) * blend;
        } else {
          curvature *= Math.exp(-stepMs / 80);
        }
      }
      this.motion.set(shape.id, { x, y, vx: velocity.x, vy: velocity.y, curvature });
    }
    this.elapsed += stepMs;
    if (this.elapsed < options.intervalMs) return this.marks.length;
    this.elapsed %= options.intervalMs;
    const toroidal = physics.boundary === "toroidal";
    for (const shape of physics.shapes) {
      const x = shape.master.position.x / physics.width;
      const y = shape.master.position.y / physics.height;
      const previous = this.lastPosition.get(shape.id);
      const velocity = Matter.Body.getVelocity(shape.master);
      const mark: TrailMark = {
        mode: options.mode, id: shape.id, x, y,
        speed: Math.hypot(velocity.x, velocity.y),
        curvature: this.motion.get(shape.id)?.curvature ?? 0,
        objectSizeScale: shape.size / REFERENCE_OBJECT_SIZE,
        color: shape.color,
      };
      if (options.mode === "line" && previous) {
        let dx = x - previous.x, dy = y - previous.y;
        if (toroidal) {
          if (dx > 0.5) dx -= 1;
          if (dx < -0.5) dx += 1;
          if (dy > 0.5) dy -= 1;
          if (dy < -0.5) dy += 1;
        }
        mark.fromX = previous.x;
        mark.fromY = previous.y;
        mark.x = previous.x + dx;
        mark.y = previous.y + dy;
      }
      if (options.mode === "shape") {
        const body = shape.master;
        if (shape.curveSettings) {
          const source = shape.curveSettings.sourceOutline
            ?? getBezierSourceOutline(shape.kind, shape.polygonSides, shape.baseChamfer / shape.baseSize);
          const geometry = getCurveGeometry(shape.kind, source, shape.curveSettings);
          const cos = Math.cos(body.angle), sin = Math.sin(body.angle);
          const size = shape.size * Math.sqrt(Math.PI / 4);
          mark.parts = [geometry.outline.map(point => ({
            x: (point.x * cos - point.y * sin) * size / physics.width,
            y: (point.x * sin + point.y * cos) * size / physics.height,
          }))];
          mark.smoothSilhouette = !shape.curveSettings.polygonized;
        } else {
          const parts = body.parts.length > 1 ? body.parts.slice(1) : [body];
          mark.parts = parts.map(part => part.vertices.map(vertex => ({
              x: (vertex.x - body.position.x) / shape.collisionScale / physics.width,
              y: (vertex.y - body.position.y) / shape.collisionScale / physics.height,
            })));
        }
      }
      this.marks.push(mark);
      this.lastPosition.set(shape.id, { x: shape.master.position.x / physics.width, y: shape.master.position.y / physics.height });
    }
    if (this.marks.length > MAX_TRAIL_MARKS) {
      // Drop a chunk at once instead of forcing a full-history canvas redraw
      // after every sample when the cap is reached at a high object count.
      this.marks.splice(0, Math.max(this.marks.length - MAX_TRAIL_MARKS, Math.ceil(MAX_TRAIL_MARKS / 4)));
      this.revision++;
    }
    const live = new Set(physics.shapes.map(shape => shape.id));
    for (const id of Array.from(this.motion.keys())) if (!live.has(id)) { this.motion.delete(id); this.lastPosition.delete(id); }
    return this.marks.length;
  }
}

export function trailMarkColor(mark: { mode: TrailMode; color: string; speed: number; curvature: number }, options: TrailOptions) {
  if (options.colorMode === "fixed") return options.useObjectColors ? mark.color : options.color;
  const metric = options.colorMode === "speed" ? mark.speed / 12 : mark.curvature * 35;
  const amount = Math.max(0, Math.min(1, metric * options.colorResponse));
  if (options.useObjectColors) {
    // Shade the assigned color, not an unrelated shared slow/fast palette.
    const hex = mark.color.replace("#", "");
    const channels = [0, 2, 4].map(index => {
      const channel = parseInt(hex.slice(index, index + 2), 16);
      return Math.round(amount <= .5
        ? channel * (.35 + amount * 1.3)
        : channel + (255 - channel) * (amount - .5) * 1.1);
    });
    return `rgb(${channels.join(",")})`;
  }
  const low = options.lowColor.slice(1), high = options.highColor.slice(1);
  const channels = [0, 2, 4].map(index => {
    const a = parseInt(low.slice(index, index + 2), 16), b = parseInt(high.slice(index, index + 2), 16);
    return Math.round(a + (b - a) * amount);
  });
  return `rgb(${channels.join(",")})`;
}

export function trailMarkWidth(
  mark: { mode: TrailMode; speed: number; curvature: number },
  options: TrailOptions,
  objectSizeScale = 1,
) {
  let width = options.width;
  if (mark.mode === "line" && options.widthByMotion) {
    const min = Math.max(0, Math.min(11, options.minLineWidth));
    const max = Math.max(min, Math.min(77, options.maxLineWidth));
    const metric = options.widthMode === "speed" ? mark.speed / 12 : mark.curvature * 35;
    const amount = Math.max(0, Math.min(1, metric));
    width = min + (max - min) * amount;
  }
  if (mark.mode !== "line" || !options.widthByObjectSize) return width;
  const safeScale = Number.isFinite(objectSizeScale) ? Math.max(0, objectSizeScale) : 1;
  return Math.min(77, width * safeScale);
}

function drawToroidalPath(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  boundary: "walls" | "toroidal",
  points: { x: number; y: number }[],
  draw: (offsetX: number, offsetY: number) => void,
) {
  const xs = points.map(point => point.x), ys = points.map(point => point.y);
  const bounds = { minX: Math.min(...xs), minY: Math.min(...ys), maxX: Math.max(...xs), maxY: Math.max(...ys) };
  for (const offset of periodicOffsets(bounds, width, height, boundary === "toroidal")) draw(offset.x, offset.y);
}

export function drawTrailMarks(
  ctx: CanvasRenderingContext2D,
  physics: BodyPhysics,
  marks: readonly TrailMark[],
  width: number,
  height: number,
  options: TrailOptions,
  pixelScale: number,
) {
  const sx = width / physics.width, sy = height / physics.height;
  const currentSizeScale = new Map(physics.allShapes.map(shape => [shape.id, shape.size / REFERENCE_OBJECT_SIZE]));
  ctx.save();
  ctx.globalAlpha = Math.max(0, Math.min(1, options.opacity / 100));
  ctx.lineWidth = options.width * pixelScale;
  ctx.lineJoin = "round";
  for (const mark of marks) {
    const color = trailMarkColor(mark, options);
    ctx.strokeStyle = color;
    ctx.fillStyle = color;
    ctx.lineWidth = trailMarkWidth(mark, options, currentSizeScale.get(mark.id) ?? mark.objectSizeScale) * pixelScale;
    if (mark.mode === "dots") {
      ctx.lineCap = "round";
      const cx = mark.x * width, cy = mark.y * height, radius = options.width * pixelScale * 0.5;
      drawToroidalPath(ctx, width, height, physics.boundary,
        [{ x: cx - radius, y: cy - radius }, { x: cx + radius, y: cy + radius }], (ox, oy) => {
          ctx.beginPath();
          ctx.arc(cx + ox, cy + oy, radius, 0, Math.PI * 2);
          ctx.fill();
        });
    } else if (mark.mode === "line" && mark.fromX !== undefined && mark.fromY !== undefined) {
      // Butt caps remove the round endpoint blobs where adjacent paint segments meet.
      ctx.lineCap = "butt";
      const start = { x: mark.fromX * width, y: mark.fromY * height };
      const end = { x: mark.x * width, y: mark.y * height };
      drawToroidalPath(ctx, width, height, physics.boundary, [start, end], (ox, oy) => {
        ctx.beginPath();
        ctx.moveTo(start.x + ox, start.y + oy);
        ctx.lineTo(end.x + ox, end.y + oy);
        ctx.stroke();
      });
    } else if (mark.mode === "shape" && mark.parts) {
      ctx.lineCap = "round";
      const center = { x: mark.x * width, y: mark.y * height };
      const parts = mark.parts.map(part => part.map(point => ({
        x: center.x + point.x * physics.width * sx,
        y: center.y + point.y * physics.height * sy,
      })));
      const points = parts.flat();
      if (!points.length) continue;
      drawToroidalPath(ctx, width, height, physics.boundary, points, (ox, oy) => {
        for (const part of parts) {
          if (part.length < 3) continue;
          traceCurve(ctx, part, !mark.smoothSilhouette, point => ({ x: point.x + ox, y: point.y + oy }));
          ctx.fill();
        }
      });
    }
  }
  ctx.restore();
}

export const TRAIL_DEFAULTS: TrailOptions = {
  enabled: false, visible: true, mode: "dots", intervalMs: 240, width: 4,
  opacity: 65, color: "#f1f6e5", useObjectColors: true,
  colorMode: "fixed", lowColor: "#4cc9f0", highColor: "#ff642b", colorResponse: 1,
  widthByMotion: false, widthMode: "speed", minLineWidth: 1, maxLineWidth: 11,
  widthByObjectSize: false,
};

