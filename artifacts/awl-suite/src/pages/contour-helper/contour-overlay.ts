import { aspectScale, type FieldAspect } from "../field-playground/field-model";
import { ARC_COMMAND_STRIDE } from "./arc-spline";

export type ContourSourceFrame = {
  centerX: number;
  centerY: number;
  scale: number;
  aspect?: FieldAspect;
  clipPolygons?: readonly (readonly { x: number; y: number }[])[];
};
export type HeisenbergContourPolygon = {
  id?: string;
  vertices: readonly { x: number; y: number }[];
  clipVertices?: readonly { x: number; y: number }[];
};
export type HeisenbergContourSource = {
  sourceLabel: string;
  polygons: readonly HeisenbergContourPolygon[];
  captureVisible?: () => HeisenbergContourSource | null;
};

export function captureVisibleContourSource(
  sourceLabel: string,
  polygons: readonly HeisenbergContourPolygon[],
  project: (point: { x: number; y: number }) => { x: number; y: number; visible: boolean },
  width: number,
  height: number,
): HeisenbergContourSource {
  return {
    sourceLabel,
    polygons: polygons.map(polygon => ({
      ...polygon,
      clipVertices: polygon.vertices,
      vertices: polygon.vertices.filter(point => {
        const screen = project(point);
        return screen.visible && screen.x >= 0 && screen.x <= width && screen.y >= 0 && screen.y <= height;
      }),
    })).filter(polygon => polygon.vertices.length > 0),
  };
}
export type ContourOverlay = {
  points: Float32Array;
  color: string;
  lineWidth: number;
  opacity: number;
  blendMode: GlobalCompositeOperation;
  graphics?: {
    before: HTMLCanvasElement;
    after: HTMLCanvasElement;
    frame: ContourSourceFrame;
  };
  clipPolygons?: ContourSourceFrame["clipPolygons"];
};

const TWO_PI = Math.PI * 2;
const OVERLAY_POINT_STRIDE = 4;

function appendWorldPoint(
  output: number[],
  x: number,
  y: number,
  level: number,
  move: boolean,
  aspect: FieldAspect,
  frame: ContourSourceFrame,
) {
  const ratio = aspectScale(frame.aspect ?? aspect);
  output.push(
    level,
    frame.centerX + (x - 0.5) * 700 * ratio / frame.scale,
    frame.centerY - (y - 0.5) * 700 / frame.scale,
    move ? 1 : 0,
  );
}

function appendArcCommands(
  output: number[],
  commands: Float32Array | Float64Array,
  aspect: FieldAspect,
  frame: ContourSourceFrame,
  allowLines = false,
) {
  const ratio = aspectScale(aspect);
  for (let offset = 0; offset + ARC_COMMAND_STRIDE <= commands.length; offset += ARC_COMMAND_STRIDE) {
    if (Math.round(commands[offset + 1]) !== 1) {
      if (!allowLines) continue;
      appendWorldPoint(output, commands[offset + 2] / ratio, commands[offset + 3], commands[offset],
        commands[offset + 12] > .5, aspect, frame);
      appendWorldPoint(output, commands[offset + 10] / ratio, commands[offset + 11], commands[offset], false, aspect, frame);
      continue;
    }
    const centerX = commands[offset + 4] / ratio;
    const centerY = commands[offset + 5];
    const radius = commands[offset + 6];
    const startAngle = commands[offset + 7];
    const endAngle = commands[offset + 8];
    const counterClockwise = commands[offset + 9] > 0.5;
    let sweep = endAngle - startAngle;
    if (!counterClockwise && sweep < 0) sweep += TWO_PI;
    if (counterClockwise && sweep > 0) sweep -= TWO_PI;
    const radiusPixels = radius * 700;
    const sampleCount = Math.max(2, Math.min(96, Math.ceil(Math.abs(sweep) * radiusPixels / 8)));
    const startsPath = commands[offset + 12] > 0.5;
    for (let sample = 0; sample <= sampleCount; sample += 1) {
      if (sample === 0 && !startsPath) continue;
      const amount = sample / sampleCount;
      const angle = startAngle + sweep * amount;
      appendWorldPoint(
        output,
        centerX + Math.cos(angle) * radius / ratio,
        centerY + Math.sin(angle) * radius,
        commands[offset],
        startsPath && sample === 0,
        aspect,
        frame,
      );
    }
  }
}

function appendSampledSegments(
  output: number[],
  segments: Float32Array,
  aspect: FieldAspect,
  frame: ContourSourceFrame,
) {
  for (let offset = 0; offset + 4 < segments.length; offset += 5) {
    appendWorldPoint(output, segments[offset], segments[offset + 1], segments[offset + 4], true, aspect, frame);
    appendWorldPoint(output, segments[offset + 2], segments[offset + 3], segments[offset + 4], false, aspect, frame);
  }
}

export function createContourOverlay(
  result: {
    segments: Float32Array;
    arcCommands?: Float32Array | Float64Array;
    cleanFitStats?: { fittedPaths: number };
  } | null,
  settings: {
    aspect: FieldAspect;
    model: string;
    showRings: boolean;
    softMinThirdArc: boolean;
    softMinFourthArc: boolean;
    softMinArcFit?: boolean;
    ringColor: string;
    ringLineWidth: number;
    opacity: number;
    overlayOpacity: number;
    blend: GlobalCompositeOperation;
  },
  frame: ContourSourceFrame,
): ContourOverlay | null {
  if (!result || !settings.showRings) return null;
  const output: number[] = [];
  const strictArcMode = settings.model === "soft-min"
    && (settings.softMinThirdArc || settings.softMinFourthArc);
  if (strictArcMode) {
    if (result.cleanFitStats && result.arcCommands) {
      appendArcCommands(output, result.arcCommands, settings.aspect, frame);
    }
  } else if (settings.model === "soft-min" && settings.softMinArcFit && result.arcCommands) {
    appendArcCommands(output, result.arcCommands, settings.aspect, frame, true);
  } else {
    appendSampledSegments(output, result.segments, settings.aspect, frame);
  }
  return {
    points: Float32Array.from(output),
    color: settings.ringColor,
    lineWidth: settings.ringLineWidth,
    opacity: settings.opacity * settings.overlayOpacity / 100,
    blendMode: settings.blend,
  };
}

export function contourOverlayPointCount(overlay: ContourOverlay | null) {
  return overlay ? overlay.points.length / OVERLAY_POINT_STRIDE : 0;
}

export const CONTOUR_OVERLAY_POINT_STRIDE = OVERLAY_POINT_STRIDE;

export function drawContourOverlay(
  context: CanvasRenderingContext2D,
  overlay: ContourOverlay | null | undefined,
  project: (point: { x: number; y: number }) => { x: number; y: number; visible: boolean },
) {
  if (!overlay) return;
  context.save();
  if (overlay.clipPolygons?.length) {
    context.beginPath();
    for (const polygon of overlay.clipPolygons) {
      const points = polygon.map(project);
      if (points.length < 3 || points.some(point => !point.visible)) continue;
      points.forEach((point, index) => index ? context.lineTo(point.x, point.y) : context.moveTo(point.x, point.y));
      context.closePath();
    }
    context.clip();
  }
  if (overlay.graphics) drawProjectedGraphics(context, overlay.graphics.before, overlay.graphics.frame, project, overlay.blendMode);
  context.save();
  context.globalCompositeOperation = overlay.blendMode;
  context.globalAlpha = Math.max(0, Math.min(1, overlay.opacity));
  context.strokeStyle = overlay.color;
  context.lineWidth = Math.max(0.1, overlay.lineWidth);
  context.lineCap = "round";
  context.lineJoin = "round";

  let pathOpen = false;
  let previousLevel = Number.NaN;
  for (let offset = 0; offset + OVERLAY_POINT_STRIDE <= overlay.points.length; offset += OVERLAY_POINT_STRIDE) {
    const level = overlay.points[offset];
    const point = project({ x: overlay.points[offset + 1], y: overlay.points[offset + 2] });
    if (level !== previousLevel) {
      if (pathOpen) context.stroke();
      context.beginPath();
      pathOpen = false;
    }
    if (!point.visible) {
      pathOpen = false;
    } else if (overlay.points[offset + 3] > 0.5 || !pathOpen) {
      context.moveTo(point.x, point.y);
      pathOpen = true;
    } else {
      context.lineTo(point.x, point.y);
    }
    previousLevel = level;
  }
  if (pathOpen) context.stroke();
  context.restore();
  if (overlay.graphics) drawProjectedGraphics(context, overlay.graphics.after, overlay.graphics.frame, project, overlay.blendMode);
  context.restore();
}

/** Map the helper's transparent graphics plane through the host's exact camera. */
function drawProjectedGraphics(
  context: CanvasRenderingContext2D,
  image: HTMLCanvasElement,
  frame: ContourSourceFrame,
  project: (point: { x: number; y: number }) => { x: number; y: number; visible: boolean },
  blendMode: GlobalCompositeOperation,
) {
  const columns = 24, rows = 16;
  const ratio = aspectScale(frame.aspect ?? "widescreen");
  const nodes = Array.from({ length: rows + 1 }, (_, y) =>
    Array.from({ length: columns + 1 }, (_, x) => {
      const u = x / columns, v = y / rows;
      return {
        u: u * image.width, v: v * image.height,
        ...project({
          x: frame.centerX + (u - .5) * 700 * ratio / frame.scale,
          y: frame.centerY - (v - .5) * 700 / frame.scale,
        }),
      };
    }));
  type Node = typeof nodes[number][number];
  const triangle = (a: Node, b: Node, c: Node) => {
    if (!a.visible || !b.visible || !c.visible) return;
    const du1 = b.u - a.u, dv1 = b.v - a.v, du2 = c.u - a.u, dv2 = c.v - a.v;
    const determinant = du1 * dv2 - du2 * dv1;
    if (Math.abs(determinant) < 1e-9) return;
    const aa = ((b.x - a.x) * dv2 - (c.x - a.x) * dv1) / determinant;
    const cc = (du1 * (c.x - a.x) - du2 * (b.x - a.x)) / determinant;
    const bb = ((b.y - a.y) * dv2 - (c.y - a.y) * dv1) / determinant;
    const dd = (du1 * (c.y - a.y) - du2 * (b.y - a.y)) / determinant;
    context.save();
    context.beginPath();
    context.moveTo(a.x, a.y); context.lineTo(b.x, b.y); context.lineTo(c.x, c.y); context.closePath();
    context.clip();
    context.transform(aa, bb, cc, dd, a.x - aa * a.u - cc * a.v, a.y - bb * a.u - dd * a.v);
    context.drawImage(image, 0, 0);
    context.restore();
  };
  context.save();
  context.globalAlpha = 1;
  context.globalCompositeOperation = blendMode;
  for (let y = 0; y < rows; y++) for (let x = 0; x < columns; x++) {
    triangle(nodes[y][x], nodes[y][x + 1], nodes[y + 1][x]);
    triangle(nodes[y][x + 1], nodes[y + 1][x + 1], nodes[y + 1][x]);
  }
  context.restore();
}
