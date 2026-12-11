import { useCallback, useEffect, useMemo, useRef, useState } from "react";
import { Link } from "wouter";
import { ChevronDown, ChevronUp, CircleHelp, Grip, Home, Plus, RefreshCw, Save, Trash2, Waves, X } from "lucide-react";
import { saveCanvasAs, sharePreparedFile, type SaveResult } from "@/lib/saveWithWatermark";
import { traceFlowLines } from "../field-playground/field-lines";
import { meshDisplacement, gridLinePositions } from "../field-playground/field-mesh";
import { drawFieldArrow, periodicOffsets } from "../field-playground/field-arrows";
import { aspectScale, type FieldAspect, type FieldBoundary, type FieldSource } from "../field-playground/field-model";
import { ARC_COMMAND_STRIDE } from "./arc-spline";
import { advanceWavePhase } from "./wave-field";
import type { TriangleArcGuide } from "./triangle-arc-guides";
import {
  CONTOUR_OVERLAY_POINT_STRIDE,
  createContourOverlay,
  type ContourOverlay,
  type ContourSourceFrame,
} from "./contour-overlay";
import "./contour-helper.css";

type Model = "potential" | "waves" | "soft-min";
type WaveView = "instantaneous" | "amplitude";
type Blend = "source-over" | "multiply" | "screen" | "difference" | "exclusion" | "lighter";
type VisualLayer = "fieldFill" | "backgroundGrid" | "displacedGrid" | "contours" | "flowLines" | "arrows" | "sourceRings" | "sourceMarkers";
type LinePoint = { x: number; y: number };
type Result = { revision: number; values: Float32Array; levels: number[]; segments: Float32Array; arcCommands?: Float32Array | Float64Array; cleanFitStats?: { fittedPaths: number; omittedPaths: number; arcCount: number; unfitPaths: number; conflictPaths: number; triangleGuideCount: number }; steps: number; requestedSteps: number; sourceCount: number; fieldSourceCount: number };
const DEFAULT_LAYER_ORDER: VisualLayer[] = [
  "fieldFill", "backgroundGrid", "displacedGrid", "contours", "flowLines", "arrows", "sourceRings", "sourceMarkers",
];
const LAYER_LABELS: Record<VisualLayer, string> = {
  fieldFill: "Field fill",
  backgroundGrid: "Background grid",
  displacedGrid: "Displaced field mesh",
  contours: "Contour lines / rings",
  flowLines: "Flow lines",
  arrows: "Force arrows",
  sourceRings: "Source rings",
  sourceMarkers: "Source markers",
};
type Settings = {
  sources: FieldSource[];
  selectedId: number | null;
  model: Model;
  waveView: WaveView;
  boundary: FieldBoundary;
  aspect: FieldAspect;
  count: number;
  steps: number;
  opacity: number;
  background: string;
  blend: Blend;
  showSourceDots: boolean;
  sourceMarkerLineWidth: number;
  showFieldFill: boolean;
  showRings: boolean;
  ringColor: string;
  ringLineWidth: number;
  sensitivity: number;
  universalStrength: number;
  showSourceRings: boolean;
  sourceRingCount: number;
  sourceRingLineWidth: number;
  sourceRingOpacity: number;
  sourceRingReachPercent: number;
  attractionColor: string;
  repulsionColor: string;
  showArrows: boolean;
  arrowDensity: number;
  arrowLength: number;
  arrowWidth: number;
  showArrowheads: boolean;
  arrowheadSize: number;
  arrowColor: string;
  showFlowLines: boolean;
  flowLineCount: number;
  flowLineLength: number;
  flowLineWidth: number;
  flowLineColor: string;
  overlayOpacity: number;
  showBackgroundGrid: boolean;
  showDisplacedGrid: boolean;
  layerOrder: VisualLayer[];
  displacementPercent: number;
  gridSpacingPercent: number;
  backgroundGridLineWidth: number;
  displacedGridLineWidth: number;
  gridColor: string;
  neutralColor: string;
  cluster: boolean;
  clusterDistance: number;
  preserveStrength: boolean;
  waveLength: number;
  wavePhase: number;
  waveSpeed: number;
  softMinBlendRadius: number;
  softMinSpacing: number;
  softMinArcFit: boolean;
  softMinQuadratic: boolean;
  softMinThirdArc: boolean;
  softMinFourthArc: boolean;
  arcSimplification: number;
  arcMinimumRadius: number;
  triangleArcMaximumRadiusScale: number;
  falloff: number;
  waveAnimating: boolean;
};

const STORAGE_KEY = "awl-contour-helper-parent-v1";
const initialSources: FieldSource[] = [
  { id: 1, x: .29, y: .31, strength: .72, radius: .24 },
  { id: 2, x: .67, y: .32, strength: .72, radius: .24 },
  { id: 3, x: .49, y: .68, strength: .72, radius: .24 },
  { id: 4, x: .73, y: .72, strength: -.58, radius: .2 },
];
const defaults: Settings = {
  sources: initialSources, selectedId: 1, model: "potential", boundary: "walls", aspect: "widescreen",
  count: 8, steps: 144, opacity: .86, ringColor: "#7fd8dc", background: "#e5f1e6",
  blend: "source-over", showSourceDots: true, sourceMarkerLineWidth: 2, showFieldFill: false, showRings: true, ringLineWidth: 1,
  sensitivity: 100, universalStrength: 100, showSourceRings: false, sourceRingCount: 4, sourceRingLineWidth: 1,
  sourceRingOpacity: 45, sourceRingReachPercent: 20, attractionColor: "#2d8a53", repulsionColor: "#7d3f83",
  showArrows: false, arrowDensity: 22, arrowLength: 7, arrowWidth: 1, showArrowheads: false, arrowheadSize: 5, arrowColor: "#113e2a",
  showFlowLines: false, flowLineCount: 48, flowLineLength: .8, flowLineWidth: 1,
  flowLineColor: "#174e34", overlayOpacity: 100,
  showBackgroundGrid: false, showDisplacedGrid: false, layerOrder: DEFAULT_LAYER_ORDER, displacementPercent: 400,
  gridSpacingPercent: 6, backgroundGridLineWidth: .65, displacedGridLineWidth: .65, gridColor: "#9bb7b4", neutralColor: "#52717a",
  cluster: false, clusterDistance: .055, preserveStrength: true,
  waveLength: .19, wavePhase: 0, waveSpeed: .15, softMinBlendRadius: 22, softMinSpacing: 22, softMinArcFit: false, softMinQuadratic: false,
  softMinThirdArc: false, softMinFourthArc: false, arcSimplification: 3, arcMinimumRadius: 8,
  triangleArcMaximumRadiusScale: 1.5,
  falloff: 1.25, waveView: "instantaneous", waveAnimating: false,
};
const panelSections = ["sources", "layerOrder", "contours", "field", "overlays", "arrows", "sourceRings", "flowLines", "grids", "colors", "wave", "clustering"] as const;
type Section = typeof panelSections[number];

function normalizeLayerOrder(value: unknown): VisualLayer[] {
  const order: VisualLayer[] = [];
  if (Array.isArray(value)) {
    for (const layer of value) {
      if (typeof layer === "string" && DEFAULT_LAYER_ORDER.includes(layer as VisualLayer) && !order.includes(layer as VisualLayer)) {
        order.push(layer as VisualLayer);
      }
    }
  }
  for (const layer of DEFAULT_LAYER_ORDER) if (!order.includes(layer)) order.push(layer);
  return order;
}

function moveLayer(layerOrder: VisualLayer[], layer: VisualLayer, rank: number): VisualLayer[] {
  const order = layerOrder.filter(item => item !== layer);
  order.splice(Math.max(0, Math.min(order.length, rank - 2)), 0, layer);
  return order;
}

function loadSettings(): Settings {
  try {
    const saved = localStorage.getItem(STORAGE_KEY);
    if (!saved) return defaults;
    const parsed = JSON.parse(saved) as Partial<Settings> & { width?: number; lineColor?: string; gridLineWidth?: number };
    const { gridLineWidth: legacyGridLineWidth, ...savedSettings } = parsed;
    const clampWidth = (value: number | undefined, fallback: number) =>
      Number.isFinite(value) ? Math.max(.25, Math.min(55, value as number)) : fallback;
    return {
      ...defaults,
      ...savedSettings,
      ringColor: parsed.ringColor ?? parsed.lineColor ?? defaults.ringColor,
      sourceMarkerLineWidth: clampWidth(parsed.sourceMarkerLineWidth, defaults.sourceMarkerLineWidth),
      sourceRingLineWidth: clampWidth(parsed.sourceRingLineWidth, defaults.sourceRingLineWidth),
      ringLineWidth: clampWidth(parsed.ringLineWidth ?? parsed.width, defaults.ringLineWidth),
      flowLineWidth: clampWidth(parsed.flowLineWidth, defaults.flowLineWidth),
      arrowWidth: clampWidth(parsed.arrowWidth, defaults.arrowWidth),
      backgroundGridLineWidth: clampWidth(parsed.backgroundGridLineWidth ?? legacyGridLineWidth, defaults.backgroundGridLineWidth),
      displacedGridLineWidth: clampWidth(parsed.displacedGridLineWidth ?? legacyGridLineWidth, defaults.displacedGridLineWidth),
      softMinBlendRadius: Number.isFinite(parsed.softMinBlendRadius)
        ? Math.max(1, Math.min(67, parsed.softMinBlendRadius as number)) : defaults.softMinBlendRadius,
      softMinSpacing: Number.isFinite(parsed.softMinSpacing)
        ? Math.max(1, Math.min(40, parsed.softMinSpacing as number)) : defaults.softMinSpacing,
      softMinArcFit: parsed.softMinArcFit === true,
      softMinQuadratic: parsed.softMinQuadratic === true,
      softMinThirdArc: parsed.softMinThirdArc === true,
      softMinFourthArc: parsed.softMinFourthArc === true,
      arcSimplification: Number.isFinite(parsed.arcSimplification) ? Math.max(.5, Math.min(15, parsed.arcSimplification!)) : defaults.arcSimplification,
      arcMinimumRadius: Number.isFinite(parsed.arcMinimumRadius) ? Math.max(.01, Math.min(100, parsed.arcMinimumRadius!)) : defaults.arcMinimumRadius,
      triangleArcMaximumRadiusScale: Number.isFinite(parsed.triangleArcMaximumRadiusScale)
        ? Math.max(.25, Math.min(4, parsed.triangleArcMaximumRadiusScale!)) : defaults.triangleArcMaximumRadiusScale,
      arrowLength: parsed.arrowLength !== undefined && parsed.arrowLength < 1 ? defaults.arrowLength : parsed.arrowLength ?? defaults.arrowLength,
      sources: Array.isArray(parsed.sources) ? parsed.sources : defaults.sources,
      layerOrder: normalizeLayerOrder(parsed.layerOrder),
      waveSpeed: parsed.waveSpeed === undefined ? defaults.waveSpeed : Math.max(0.02, Math.min(1, parsed.waveSpeed)),
    };
  } catch { return defaults; }
}

function RangeControl({ label, value, min, max, step, onChange, suffix = "", displayValue, disabled = false }: {
  label: string; value: number; min: number; max: number; step: number; suffix?: string; displayValue?: string; disabled?: boolean; onChange: (value: number) => void;
}) {
  return <label className="ch-range">
    <span><span>{label}</span><output>{displayValue ?? `${Number.isInteger(step) ? value : value.toFixed(2)}${suffix}`}</output></span>
    <input aria-label={label} type="range" value={value} min={min} max={max} step={step} disabled={disabled}
      onChange={event => onChange(Number(event.currentTarget.value))}/>
  </label>;
}

function Toggle({ checked, onChange, children, disabled = false }: { checked: boolean; onChange: (value: boolean) => void; children: React.ReactNode; disabled?: boolean }) {
  return <label className={`ch-toggle ${disabled ? "disabled" : ""}`}><input type="checkbox" checked={checked} disabled={disabled} onChange={event => onChange(event.currentTarget.checked)}/><span>{children}</span></label>;
}

function randomSources(count = 14, includeRepellers = false) {
  return Array.from({ length: count }, (_, index): FieldSource => ({
    id: index + 1,
    x: .08 + Math.random() * .84,
    y: .08 + Math.random() * .84,
    strength: includeRepellers && index % 4 === 3 ? -.55 - Math.random() * .3 : .5 + Math.random() * .35,
    radius: .12 + Math.random() * .25,
  }));
}

function parseColor(hex: string): [number, number, number] {
  const value = hex.replace("#", "");
  const full = value.length === 3 ? value.split("").map(part => part + part).join("") : value;
  return [0, 2, 4].map(index => Number.parseInt(full.slice(index, index + 2), 16) || 0) as [number, number, number];
}

function mixColor(a: [number, number, number], b: [number, number, number], amount: number): [number, number, number] {
  const t = Math.max(0, Math.min(1, amount));
  return a.map((value, index) => value + (b[index] - value) * t) as [number, number, number];
}

function sampleFieldGrid(result: Result, boundary: FieldBoundary, x: number, y: number) {
  if (boundary === "toroidal") {
    x = ((x % 1) + 1) % 1;
    y = ((y % 1) + 1) % 1;
  } else {
    x = Math.max(0, Math.min(1, x));
    y = Math.max(0, Math.min(1, y));
  }
  const { steps, values } = result;
  const gx = x * steps, gy = y * steps;
  const ix = Math.min(steps - 1, Math.floor(gx)), iy = Math.min(steps - 1, Math.floor(gy));
  const fx = gx - ix, fy = gy - iy, stride = steps + 1, i = iy * stride + ix;
  return values[i] * (1 - fx) * (1 - fy) + values[i + 1] * fx * (1 - fy)
    + values[i + stride] * (1 - fx) * fy + values[i + stride + 1] * fx * fy;
}

function fieldGridGradient(result: Result, settings: Settings, x: number, y: number) {
  const epsilon = 1 / result.steps;
  const epsilonX = epsilon / aspectScale(settings.aspect);
  return {
    x: (sampleFieldGrid(result, settings.boundary, x + epsilonX, y) - sampleFieldGrid(result, settings.boundary, x - epsilonX, y)) / (2 * epsilon),
    y: (sampleFieldGrid(result, settings.boundary, x, y + epsilon) - sampleFieldGrid(result, settings.boundary, x, y - epsilon)) / (2 * epsilon),
  };
}

function drawGridGraphics(
  ctx: CanvasRenderingContext2D,
  width: number,
  height: number,
  styleScale: number,
  settings: Settings,
  result: Result,
  layer: "background" | "displaced" | "both" = "both",
) {
  const toroidal = settings.boundary === "toroidal";
  const spacing = Math.max(4, Math.min(width, height) * settings.gridSpacingPercent / 100);
  const vertical = gridLinePositions(width, spacing, toroidal);
  const horizontal = gridLinePositions(height, spacing, toroidal);
  ctx.save();
  ctx.globalAlpha = settings.overlayOpacity / 100;
  ctx.strokeStyle = settings.gridColor;
  if (layer !== "displaced" && settings.showBackgroundGrid) {
    ctx.lineWidth = settings.backgroundGridLineWidth * styleScale;
    ctx.beginPath();
    for (const x of vertical) { ctx.moveTo(x * width, 0); ctx.lineTo(x * width, height); }
    for (const y of horizontal) { ctx.moveTo(0, y * height); ctx.lineTo(width, y * height); }
    ctx.stroke();
  }
  if (layer !== "background" && settings.showDisplacedGrid) {
    ctx.lineWidth = settings.displacedGridLineWidth * styleScale;
    const samples = Math.min(192, Math.max(64, result.steps));
    for (const isVertical of [true, false]) {
      const positions = isVertical ? vertical : horizontal;
      for (const fixed of positions) {
        const path = new Path2D();
        let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
        for (let step = 0; step <= samples; step++) {
          const t = step / samples, x = isVertical ? fixed : t, y = isVertical ? t : fixed;
          const displacement = meshDisplacement(fieldGridGradient(result, settings, x, y), settings.aspect, settings.displacementPercent);
          const px = (x + displacement.x) * width, py = (y + displacement.y) * height;
          minX = Math.min(minX, px); minY = Math.min(minY, py);
          maxX = Math.max(maxX, px); maxY = Math.max(maxY, py);
          if (step === 0) path.moveTo(px, py); else path.lineTo(px, py);
        }
        const margin = ctx.lineWidth / 2;
        for (const offset of periodicOffsets({
          minX: minX - margin, minY: minY - margin, maxX: maxX + margin, maxY: maxY + margin,
        }, width, height, toroidal)) {
          ctx.save(); ctx.translate(offset.x, offset.y); ctx.stroke(path); ctx.restore();
        }
      }
    }
  }
  ctx.restore();
}

function paintCanvas(
  canvas: HTMLCanvasElement,
  width: number,
  height: number,
  scale: number,
  settings: Settings,
  result: Result | null,
  showSourceDots: boolean,
  showFieldFill: boolean,
  styleScale = 1,
  flowPaths: LinePoint[][] = [],
  transparent = false,
) {
  canvas.width = Math.round(width * scale);
  canvas.height = Math.round(height * scale);
  const ctx = canvas.getContext("2d");
  if (!ctx) return;
  ctx.setTransform(scale, 0, 0, scale, 0, 0);
  if (!transparent) {
    ctx.fillStyle = settings.background;
    ctx.fillRect(0, 0, width, height);
  }
  const drawFieldFill = () => {
    if (!result || !showFieldFill) return;
    ctx.save();
    const image = ctx.createImageData(result.steps + 1, result.steps + 1);
    let maxMagnitude = 0;
    let minValue = Infinity, maxValue = -Infinity;
    for (let i = 0; i < result.values.length; i++) maxMagnitude = Math.max(maxMagnitude, Math.abs(result.values[i]));
    if (settings.model === "soft-min") {
      for (let i = 0; i < result.values.length; i++) {
        minValue = Math.min(minValue, result.values[i]);
        maxValue = Math.max(maxValue, result.values[i]);
      }
    }
    const range = Math.max(1e-6, maxMagnitude);
    const background = parseColor(settings.background);
    const neutral = mixColor(background, parseColor(settings.neutralColor), .22);
    const attraction = parseColor(settings.attractionColor);
    const repulsion = parseColor(settings.repulsionColor);
    for (let i = 0; i < result.values.length; i++) {
      const value = result.values[i];
      const normalized = settings.model === "soft-min"
        ? Math.max(0, Math.min(1, (value - minValue) / Math.max(1e-6, maxValue - minValue)))
        : Math.max(-1, Math.min(1, value / range));
      const amount = settings.model === "soft-min"
        ? Math.pow(normalized, .72) * .52
        : Math.pow(Math.abs(normalized), .64) * .82;
      const mixed = settings.model === "soft-min"
        ? mixColor(background, parseColor(settings.ringColor), amount)
        : mixColor(neutral, normalized >= 0 ? repulsion : attraction, amount);
      image.data[i * 4] = mixed[0];
      image.data[i * 4 + 1] = mixed[1];
      image.data[i * 4 + 2] = mixed[2];
      image.data[i * 4 + 3] = 255;
    }
    const texture = document.createElement("canvas");
    texture.width = result.steps + 1;
    texture.height = result.steps + 1;
    texture.getContext("2d")?.putImageData(image, 0, 0);
    ctx.imageSmoothingEnabled = true;
    ctx.drawImage(texture, 0, 0, width, height);
    ctx.restore();
  };

  const drawGridLayer = (layer: "background" | "displaced") => {
    if (!result) return;
    if (layer === "background" && !settings.showBackgroundGrid) return;
    if (layer === "displaced" && !settings.showDisplacedGrid) return;
    drawGridGraphics(ctx, width, height, styleScale, settings, result, layer);
  };

  const drawContours = () => {
    if (!result || !settings.showRings) return;
    ctx.save();
    ctx.globalAlpha = settings.opacity * settings.overlayOpacity / 100;
    ctx.globalCompositeOperation = settings.blend;
    ctx.strokeStyle = settings.ringColor;
    ctx.lineWidth = settings.ringLineWidth * styleScale;
    ctx.lineCap = "round";
    ctx.lineJoin = "round";
    const levelCount = Math.max(1, result.levels.length - 1);
    const paths: Path2D[] = Array.from({ length: result.levels.length }, () => new Path2D());
    // Strict mode must not render old experimental arcs while awaiting a new
    // result, nor fall through to original line segments when zero arcs fit.
    const strictArcMode = settings.softMinThirdArc || settings.softMinFourthArc;
    if (settings.model === "soft-min" && strictArcMode && !result.cleanFitStats) {
      ctx.restore();
      return;
    }
    if (settings.model === "soft-min" && (strictArcMode
      || (settings.softMinArcFit && result.arcCommands?.length))) {
      const ratio = aspectScale(settings.aspect);
      const tileOffsets = settings.boundary === "toroidal"
        ? [-1, 0, 1].flatMap(x => [-1, 0, 1].map(y => ({ x: x * ratio, y })))
        : [{ x: 0, y: 0 }];
      for (const offset of tileOffsets) {
        const commands = result.arcCommands ?? new Float64Array();
        for (let i = 0; i + ARC_COMMAND_STRIDE <= commands.length; i += ARC_COMMAND_STRIDE) {
          const levelIndex = Math.max(0, Math.min(paths.length - 1, Math.round(commands[i])));
          const operation = Math.round(commands[i + 1]);
          if (strictArcMode && operation !== 1) continue;
          const path = paths[levelIndex];
          const startX = (commands[i + 2] + offset.x) * height;
          const startY = (commands[i + 3] + offset.y) * height;
          if (commands[i + 12] > .5) path.moveTo(startX, startY);
          if (operation === 0) {
            path.lineTo((commands[i + 10] + offset.x) * height, (commands[i + 11] + offset.y) * height);
          } else if (operation === 1) {
            path.arc(
              (commands[i + 4] + offset.x) * height,
              (commands[i + 5] + offset.y) * height,
              commands[i + 6] * height,
              commands[i + 7],
              commands[i + 8],
              commands[i + 9] > .5,
            );
          } else if (operation === 2) {
            path.closePath();
          }
        }
      }
    } else {
      const wrapOffsets = (value: number) => settings.boundary === "toroidal"
        ? value < 1 / result.steps ? [0, 1] : value > 1 - 1 / result.steps ? [0, -1] : [0]
        : [0];
      for (let i = 0; i < result.segments.length; i += 5) {
        const x1 = result.segments[i], y1 = result.segments[i + 1];
        const x2 = result.segments[i + 2], y2 = result.segments[i + 3];
        const levelIndex = Math.max(0, Math.min(paths.length - 1, Math.round(result.segments[i + 4] * levelCount)));
        const path = paths[levelIndex];
        for (const ox of wrapOffsets(x1)) for (const oy of wrapOffsets(y1)) {
          path.moveTo((x1 + ox) * width, (y1 + oy) * height);
          path.lineTo((x2 + ox) * width, (y2 + oy) * height);
        }
        if (settings.boundary === "toroidal") {
          const ox = x1 < .5 && x2 > .5 ? 1 : x1 > .5 && x2 < .5 ? -1 : 0;
          const oy = y1 < .5 && y2 > .5 ? 1 : y1 > .5 && y2 < .5 ? -1 : 0;
          if (ox || oy) {
            path.moveTo((x1 + ox) * width, (y1 + oy) * height);
            path.lineTo((x2 + ox) * width, (y2 + oy) * height);
          }
        }
      }
    }
    for (const path of paths) ctx.stroke(path);
    ctx.restore();
  };

  const drawFlowLines = () => {
    if (!result || !settings.showFlowLines) return;
    ctx.save();
    ctx.globalAlpha = settings.overlayOpacity / 100;
    ctx.strokeStyle = settings.flowLineColor;
    ctx.lineWidth = settings.flowLineWidth * styleScale;
    ctx.lineCap = "round";
    ctx.lineJoin = "round";
    for (const path of flowPaths) {
      for (let i = 1; i < path.length; i++) {
        const a = path[i - 1], b = path[i];
        let bx = b.x, by = b.y;
        if (settings.boundary === "toroidal") {
          const ax = ((a.x % 1) + 1) % 1, ay = ((a.y % 1) + 1) % 1;
          bx = ((b.x % 1) + 1) % 1; by = ((b.y % 1) + 1) % 1;
          if (bx - ax > .5) bx -= 1; else if (bx - ax < -.5) bx += 1;
          if (by - ay > .5) by -= 1; else if (by - ay < -.5) by += 1;
          for (const ox of [-1, 0, 1]) for (const oy of [-1, 0, 1]) {
            if (Math.max(ax, bx) + ox < 0 || Math.min(ax, bx) + ox > 1 || Math.max(ay, by) + oy < 0 || Math.min(ay, by) + oy > 1) continue;
            ctx.beginPath();
            ctx.moveTo((ax + ox) * width, (ay + oy) * height);
            ctx.lineTo((bx + ox) * width, (by + oy) * height);
            ctx.stroke();
          }
        } else {
          ctx.beginPath();
          ctx.moveTo(a.x * width, a.y * height);
          ctx.lineTo(bx * width, by * height);
          ctx.stroke();
        }
      }
    }
    ctx.restore();
  };

  const drawArrows = () => {
    if (!result || !settings.showArrows) return;
    ctx.save();
    ctx.globalAlpha = settings.overlayOpacity / 100;
    const stride = result.steps + 1;
    const spacing = Math.max(2, Math.floor(result.steps / settings.arrowDensity));
    const length = settings.arrowLength * styleScale;
    const arrowWidth = settings.arrowWidth * styleScale;
    const headSize = settings.showArrowheads ? settings.arrowheadSize * styleScale : 0;
    ctx.strokeStyle = settings.arrowColor;
    for (let gy = spacing; gy < result.steps; gy += spacing) for (let gx = spacing; gx < result.steps; gx += spacing) {
      const i = gy * stride + gx;
      const vx = -(result.values[i + 1] - result.values[i - 1]);
      const vy = -(result.values[i + stride] - result.values[i - stride]);
      const norm = Math.hypot(vx, vy);
      if (norm < 1e-8) continue;
      drawFieldArrow(ctx, width, height, settings.boundary === "toroidal",
        { x: gx / result.steps * width, y: gy / result.steps * height },
        { x: vx / norm, y: vy / norm }, length, arrowWidth, headSize, settings.arrowColor);
    }
    ctx.restore();
  };

  const drawSourceRings = () => {
    if (!result || !settings.showSourceRings) return;
    ctx.save();
    ctx.globalAlpha = settings.overlayOpacity / 100 * settings.sourceRingOpacity / 100;
    ctx.lineWidth = settings.sourceRingLineWidth * styleScale;
    for (const source of settings.sources) {
      const color = source.strength >= 0 ? settings.attractionColor : settings.repulsionColor;
      const maxRadius = width * settings.sourceRingReachPercent / 100;
      ctx.strokeStyle = color;
      ctx.setLineDash(source.strength < 0 ? [4 * styleScale, 3 * styleScale] : []);
      for (let ring = 1; ring <= settings.sourceRingCount; ring++) {
        const radius = maxRadius * ring / settings.sourceRingCount;
        const center = { x: source.x * width, y: source.y * height };
        const offsets = periodicOffsets({
          minX: center.x - radius, maxX: center.x + radius,
          minY: center.y - radius, maxY: center.y + radius,
        }, width, height, settings.boundary === "toroidal");
        for (const offset of offsets) {
          ctx.beginPath();
          ctx.arc(center.x + offset.x, center.y + offset.y, radius, 0, Math.PI * 2);
          ctx.stroke();
        }
      }
    }
    ctx.restore();
  };

  const drawSourceMarkers = () => {
    if (!showSourceDots) return;
    ctx.save();
    for (const source of settings.sources) {
      const x = source.x * width, y = source.y * height;
      const radius = (source.id === settings.selectedId ? 9 : 6) * styleScale;
      const markerColor = source.strength > .005 ? settings.attractionColor
        : source.strength < -.005 ? settings.repulsionColor : settings.neutralColor;
      ctx.beginPath();
      ctx.fillStyle = settings.background;
      ctx.strokeStyle = markerColor;
      ctx.lineWidth = settings.sourceMarkerLineWidth * styleScale;
      ctx.arc(x, y, radius, 0, Math.PI * 2);
      ctx.fill();
      ctx.stroke();
      ctx.beginPath();
      ctx.strokeStyle = markerColor;
      ctx.lineWidth = settings.sourceMarkerLineWidth * styleScale;
      ctx.moveTo(x - radius * .52, y);
      ctx.lineTo(x + radius * .52, y);
      if (source.strength < 0) {
        ctx.moveTo(x, y - radius * .52);
        ctx.lineTo(x, y + radius * .52);
      }
      ctx.stroke();
    }
    ctx.restore();
  };

  const drawLayer: Record<VisualLayer, () => void> = {
    fieldFill: drawFieldFill,
    backgroundGrid: () => drawGridLayer("background"),
    displacedGrid: () => drawGridLayer("displaced"),
    contours: drawContours,
    flowLines: drawFlowLines,
    arrows: drawArrows,
    sourceRings: drawSourceRings,
    sourceMarkers: drawSourceMarkers,
  };
  for (const layer of settings.layerOrder) drawLayer[layer]();
}

type ContourHelperProps = {
  seedSources?: FieldSource[];
  seedTriangleGuides?: TriangleArcGuide[];
  sourceFrame?: ContourSourceFrame;
  sourceLabel?: string;
  panelPosition?: { left: number; top: number };
  onPanelPositionChange?: (position: { left: number; top: number }) => void;
  onApplyViewport?: () => string | null;
  onOverlayChange?: (overlay: ContourOverlay | null) => void;
  onClose?: () => void;
};

export function ContourHelperChild({
  seedSources,
  seedTriangleGuides,
  sourceFrame,
  sourceLabel,
  panelPosition,
  onPanelPositionChange,
  onApplyViewport,
  onOverlayChange,
  onClose,
}: ContourHelperProps) {
  const embedded = Boolean(seedSources);
  const panelRef = useRef<HTMLElement | null>(null);
  const panelPositionRef = useRef(panelPosition);
  panelPositionRef.current = panelPosition;
  const dragRef = useRef<{ pointerId: number; startX: number; startY: number; left: number; top: number } | null>(null);
  const [panelDragging, setPanelDragging] = useState(false);
  const [settings, setSettings] = useState<Settings>(() => {
    if (!seedSources) return loadSettings();
    return {
      ...defaults,
      sources: seedSources,
      selectedId: seedSources[0]?.id ?? null,
      model: "soft-min",
      showSourceDots: false,
      ringColor: "#ff3388",
      ringLineWidth: 2,
      softMinFourthArc: false,
    };
  });
  const [panelOpen, setPanelOpen] = useState(true);
  const [fitVisibleScale, setFitVisibleScale] = useState(true);
  const [clipToTiles, setClipToTiles] = useState(true);
  const [committedCalculation, setCommittedCalculation] = useState<{
    settings: Settings; guides?: TriangleArcGuide[];
  } | null>(null);
  const [sections, setSections] = useState<Record<Section, boolean>>({
    sources: true, layerOrder: true, contours: true, field: true, overlays: false, arrows: false,
    sourceRings: false, flowLines: false, grids: false, colors: false, wave: false, clustering: false,
  });
  const [sourceKind, setSourceKind] = useState<"attractor" | "repeller">("attractor");
  const [status, setStatus] = useState("Ready");
  const [contourApplyMessage, setContourApplyMessage] = useState("");
  const [saveStatus, setSaveStatus] = useState("");
  const [pendingShareFile, setPendingShareFile] = useState<File | null>(null);
  const [isSaving, setIsSaving] = useState(false);
  const [progress, setProgress] = useState(0);
  const [result, setResult] = useState<Result | null>(null);
  const [isDragging, setIsDragging] = useState(false);
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const colorsSectionRef = useRef<HTMLElement>(null);
  const workerRef = useRef<Worker | null>(null);
  const revisionRef = useRef(0);
  const dragIdRef = useRef<number | null>(null);
  const settingsRef = useRef(settings);
  const wavePhaseRef = useRef(settings.wavePhase);
  const waveBasisRevisionRef = useRef<number | null>(null);
  const waveFrameInFlightRef = useRef<number | null>(null);
  const waveFrameIdRef = useRef(0);
  const pendingWavePhaseRef = useRef<number | null>(null);
  settingsRef.current = settings;

  const startPanelDrag = (event: React.PointerEvent<HTMLElement>) => {
    if (!embedded || !panelPosition || !onPanelPositionChange || event.button !== 0) return;
    if ((event.target as HTMLElement).closest("button, input, select, a")) return;
    event.preventDefault();
    dragRef.current = {
      pointerId: event.pointerId,
      startX: event.clientX,
      startY: event.clientY,
      left: panelPosition.left,
      top: panelPosition.top,
    };
    event.currentTarget.setPointerCapture(event.pointerId);
    setPanelDragging(true);
  };
  const movePanelDrag = (event: React.PointerEvent<HTMLElement>) => {
    const drag = dragRef.current;
    if (!drag || drag.pointerId !== event.pointerId || !panelRef.current || !onPanelPositionChange) return;
    const rect = panelRef.current.getBoundingClientRect();
    const maxLeft = Math.max(0, window.innerWidth - rect.width);
    const maxTop = Math.max(0, window.innerHeight - rect.height);
    onPanelPositionChange({
      left: Math.min(maxLeft, Math.max(0, drag.left + event.clientX - drag.startX)),
      top: Math.min(maxTop, Math.max(0, drag.top + event.clientY - drag.startY)),
    });
  };
  const stopPanelDrag = (event: React.PointerEvent<HTMLElement>) => {
    if (dragRef.current?.pointerId !== event.pointerId) return;
    dragRef.current = null;
    setPanelDragging(false);
  };
  useEffect(() => {
    if (!embedded || !onPanelPositionChange) return;
    const clampPanelIntoViewport = () => {
      const rect = panelRef.current?.getBoundingClientRect();
      const position = panelPositionRef.current;
      if (!rect || !position) return;
      const next = {
        left: Math.min(Math.max(0, window.innerWidth - rect.width), Math.max(0, position.left)),
        top: Math.min(Math.max(0, window.innerHeight - rect.height), Math.max(0, position.top)),
      };
      if (next.left !== position.left || next.top !== position.top) onPanelPositionChange(next);
    };
    window.addEventListener("resize", clampPanelIntoViewport);
    return () => window.removeEventListener("resize", clampPanelIntoViewport);
  }, [embedded, onPanelPositionChange]);

  const patch = useCallback((changes: Partial<Settings>) => {
    setSettings(current => ({ ...current, ...changes }));
  }, []);
  const requestWaveFrame = useCallback((phase: number) => {
    const revision = revisionRef.current;
    if (!workerRef.current || waveBasisRevisionRef.current !== revision) {
      pendingWavePhaseRef.current = phase;
      return;
    }
    if (waveFrameInFlightRef.current !== null) {
      pendingWavePhaseRef.current = phase;
      return;
    }
    const frameId = ++waveFrameIdRef.current;
    waveFrameInFlightRef.current = frameId;
    workerRef.current.postMessage({ type: "wave-frame", revision, frameId, phase });
  }, []);
  const showSourceDots = settings.showSourceDots;
  const showFieldFill = settings.showFieldFill;
  const setShowSourceDots = (showSourceDots: boolean) => patch({ showSourceDots });
  const setShowFieldFill = (showFieldFill: boolean) => patch({ showFieldFill });
  const selectedSource = useMemo(
    () => settings.sources.find(source => source.id === settings.selectedId) ?? null,
    [settings.sources, settings.selectedId],
  );
  const activeTriangleGuides = settings.sources === seedSources ? seedTriangleGuides : undefined;
  const flowPaths = useMemo(() => {
    if (!result || !settings.showFlowLines) return [];
    const flowSources = settings.sources.map(source => ({
      ...source,
      strength: settings.model === "soft-min" ? 1 : source.strength * settings.universalStrength / 100,
    }));
    return traceFlowLines(result.values, result.steps, flowSources, settings.boundary, settings.aspect,
      settings.flowLineCount, settings.flowLineLength);
  }, [result, settings.showFlowLines, settings.model, settings.sources, settings.universalStrength,
    settings.boundary, settings.aspect, settings.flowLineCount, settings.flowLineLength]);
  const embeddedGraphics = useMemo(() => {
    if (!embedded || !sourceFrame || !result) return undefined;
    if (!settings.showFieldFill && !settings.showBackgroundGrid && !settings.showDisplacedGrid
      && !settings.showArrows && !settings.showFlowLines && !settings.showSourceRings && !settings.showSourceDots) return undefined;
    const contourIndex = settings.layerOrder.indexOf("contours");
    const render = (layerOrder: VisualLayer[]) => {
      const canvas = document.createElement("canvas");
      paintCanvas(canvas, 700 * aspectScale(sourceFrame.aspect ?? "widescreen"), 700, 2,
        { ...settings, layerOrder }, result, settings.showSourceDots, settings.showFieldFill, 1, flowPaths, true);
      return canvas;
    };
    return {
      before: render(settings.layerOrder.slice(0, contourIndex)),
      after: render(settings.layerOrder.slice(contourIndex + 1)),
      frame: sourceFrame,
    };
  }, [embedded, sourceFrame, result, settings, flowPaths]);
  useEffect(() => {
    if (!embedded || !seedSources) return;
    if (!seedSources.length) {
      setCommittedCalculation(null);
      setResult(null);
      setSettings(current => ({ ...current, sources: seedSources, selectedId: null }));
      setStatus("Waiting for Apply · zoom and pan first");
      return;
    }
    const current = settingsRef.current;
    const edgeLength = seedTriangleGuides?.length
      ? seedTriangleGuides.reduce((sum, guide) => sum + guide.edgeLength, 0) / seedTriangleGuides.length
      : 40;
    const next = {
      ...current, sources: seedSources, selectedId: seedSources[0]?.id ?? null,
      ...(fitVisibleScale ? {
        softMinBlendRadius: Math.max(1, Math.min(22, edgeLength * .12)),
        softMinSpacing: Math.max(1, Math.min(22, edgeLength * .14)),
      } : {}),
    };
    setResult(null);
    setSettings(next);
    setCommittedCalculation({ settings: next, guides: seedTriangleGuides });
    setContourApplyMessage(`Captured ${seedSources.length.toLocaleString()} visible source vertices. Calculating this snapshot only.`);
    // Only a new Apply snapshot starts a calculation, not control or camera edits.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [embedded, seedSources]);
  const calculationSettings = useMemo(() => embedded ? committedCalculation?.settings ?? null : settings, [
    embedded, committedCalculation, settings.sources, settings.boundary, settings.aspect, settings.model,
    settings.waveLength, settings.falloff, settings.count, settings.steps, settings.cluster,
    settings.clusterDistance, settings.preserveStrength, settings.waveView, settings.sensitivity,
    settings.universalStrength, settings.softMinBlendRadius, settings.softMinSpacing, settings.softMinArcFit,
    settings.softMinQuadratic, settings.softMinThirdArc, settings.softMinFourthArc, settings.arcSimplification,
    settings.arcMinimumRadius, settings.triangleArcMaximumRadiusScale,
  ]);
  const calculationGuides = embedded ? committedCalculation?.guides : activeTriangleGuides;
  const contourOverlay = useMemo(() => {
    if (!embedded || !sourceFrame) return null;
    const overlay = createContourOverlay(result, {
      aspect: settings.aspect,
      model: settings.model,
      showRings: settings.showRings,
      softMinThirdArc: settings.softMinThirdArc,
      softMinFourthArc: settings.softMinFourthArc,
      softMinArcFit: settings.softMinArcFit,
      ringColor: settings.ringColor,
      ringLineWidth: settings.ringLineWidth,
      opacity: settings.opacity,
      overlayOpacity: settings.overlayOpacity,
      blend: settings.blend,
    }, sourceFrame);
    return overlay ? { ...overlay, graphics: embeddedGraphics, clipPolygons: clipToTiles ? sourceFrame.clipPolygons : undefined } : embeddedGraphics ? {
      points: new Float32Array(), color: settings.ringColor, lineWidth: settings.ringLineWidth,
      opacity: settings.opacity * settings.overlayOpacity / 100, blendMode: settings.blend,
      graphics: embeddedGraphics,
      clipPolygons: clipToTiles ? sourceFrame.clipPolygons : undefined,
    } : null;
  }, [
    embedded, result, sourceFrame, settings.aspect, settings.model, settings.showRings,
    settings.softMinThirdArc, settings.softMinFourthArc, settings.softMinArcFit, settings.ringColor,
    settings.ringLineWidth, settings.opacity, settings.overlayOpacity, settings.blend, embeddedGraphics, clipToTiles,
  ]);

  useEffect(() => {
    if (embedded) onOverlayChange?.(contourOverlay);
  }, [embedded, contourOverlay, onOverlayChange]);

  const putContoursOnArtwork = () => {
    if (embedded && onApplyViewport) {
      const error = onApplyViewport();
      if (error) setContourApplyMessage(error);
      else patch({ showRings: true });
      return;
    }
    const overlay = contourOverlay ?? (embedded && sourceFrame
      ? createContourOverlay(result, {
        aspect: settings.aspect,
        model: settings.model,
        showRings: true,
        softMinThirdArc: settings.softMinThirdArc,
        softMinFourthArc: settings.softMinFourthArc,
        ringColor: settings.ringColor,
        ringLineWidth: settings.ringLineWidth,
        opacity: settings.opacity,
        overlayOpacity: settings.overlayOpacity,
        blend: settings.blend,
      }, sourceFrame)
      : null);
    if (!overlay || overlay.points.length < CONTOUR_OVERLAY_POINT_STRIDE * 2) {
      setContourApplyMessage(
        "No contour paths are ready. Turn off strict arc-only fitting or adjust its limits, then try again.",
      );
      return;
    }
    patch({ showRings: true });
    onOverlayChange?.(overlay);
    setContourApplyMessage(
      `Placed ${Math.floor(overlay.points.length / CONTOUR_OVERLAY_POINT_STRIDE).toLocaleString()} contour samples from ${settings.sources.length.toLocaleString()} source points onto ${sourceLabel ?? "the active tile artwork"}.`,
    );
  };

  useEffect(() => () => {
    if (embedded) onOverlayChange?.(null);
  }, [embedded, onOverlayChange]);

  useEffect(() => {
    if (embedded) return;
    try { localStorage.setItem(STORAGE_KEY, JSON.stringify(settings)); } catch { /* storage quota/private mode */ }
  }, [embedded, settings]);

  useEffect(() => {
    const worker = new Worker(new URL("./contour-worker.ts", import.meta.url), { type: "module" });
    workerRef.current = worker;
    worker.onmessage = (event: MessageEvent) => {
      const message = event.data;
      if (message.revision !== revisionRef.current) return;
      if (message.type === "progress") {
        setProgress(message.progress);
        setStatus(`Calculating field · ${Math.round(message.progress * 100)}%`);
      } else if (message.type === "result") {
        waveFrameInFlightRef.current = null;
        waveBasisRevisionRef.current = message.model === "waves" ? message.revision : null;
        if (message.model === "waves" && Number.isFinite(message.phase)) wavePhaseRef.current = message.phase;
        setResult(message);
        setProgress(1);
        setStatus(message.steps < message.requestedSteps
          ? embedded
            ? `Calculated snapshot · ${message.sourceCount.toLocaleString()} captured vertices · ${message.steps}-step sampling grid (reduced resolution)`
            : `Coarse preview · all ${message.sourceCount.toLocaleString()} points kept · ${message.steps}-step grid`
          : `Ready · ${message.sourceCount.toLocaleString()} points · ${message.levels.length} contours`);
        const pendingPhase = pendingWavePhaseRef.current;
        if (message.model === "waves" && pendingPhase !== null) {
          pendingWavePhaseRef.current = null;
          wavePhaseRef.current = pendingPhase;
          requestWaveFrame(pendingPhase);
        } else {
          pendingWavePhaseRef.current = null;
        }
      } else if (message.type === "wave-frame") {
        if (waveFrameInFlightRef.current !== message.frameId) return;
        waveFrameInFlightRef.current = null;
        setResult(message);
        wavePhaseRef.current = message.phase;
        const pendingPhase = pendingWavePhaseRef.current;
        if (pendingPhase !== null) {
          pendingWavePhaseRef.current = null;
          wavePhaseRef.current = pendingPhase;
          requestWaveFrame(pendingPhase);
        }
      } else if (message.type === "error") {
        waveFrameInFlightRef.current = null;
        setStatus(`Calculation stopped: ${message.message}`);
      }
    };
    worker.onerror = event => setStatus(`Worker error: ${event.message}`);
    return () => { worker.terminate(); workerRef.current = null; };
  }, [requestWaveFrame, embedded]);

  useEffect(() => {
    if (!workerRef.current || !calculationSettings) return;
    const settings = calculationSettings;
    const revision = ++revisionRef.current;
    waveBasisRevisionRef.current = null;
    waveFrameInFlightRef.current = null;
    setProgress(0);
    setStatus("Preparing background calculation…");
    const calculation = {
      revision,
      settings: {
        sources: settings.sources, boundary: settings.boundary, aspect: settings.aspect,
        model: settings.model, waveView: settings.waveView,
        softMinBlendRadius: settings.softMinBlendRadius, softMinSpacing: settings.softMinSpacing,
                softMinArcFit: settings.softMinArcFit,
                softMinQuadratic: settings.softMinQuadratic,
                softMinThirdArc: settings.softMinThirdArc,
                softMinFourthArc: settings.softMinFourthArc,
                triangleGuides: calculationGuides,
                arcSimplification: settings.arcSimplification, arcMinimumRadius: settings.arcMinimumRadius,
                triangleArcMaximumRadiusScale: settings.triangleArcMaximumRadiusScale,
        waveLength: settings.waveLength, wavePhase: settingsRef.current.wavePhase,
        falloff: settings.falloff, sensitivity: settings.sensitivity, universalStrength: settings.universalStrength,
        count: settings.count, steps: settings.steps,
        cluster: settings.cluster, clusterDistance: settings.clusterDistance,
        preserveStrength: settings.preserveStrength,
      },
    };
    const timer = window.setTimeout(() => workerRef.current?.postMessage(calculation), 160);
    return () => {
      window.clearTimeout(timer);
      workerRef.current?.postMessage({ type: "cancel", revision });
    };
  }, [calculationSettings, calculationGuides]);

  useEffect(() => {
    if (!settings.waveAnimating || settings.model !== "waves" || settings.waveView === "amplitude") return;
    let frame = 0;
    const animate = () => {
      if (waveBasisRevisionRef.current === revisionRef.current && waveFrameInFlightRef.current === null) {
        const nextPhase = advanceWavePhase(wavePhaseRef.current, settings.waveSpeed);
        wavePhaseRef.current = nextPhase;
        requestWaveFrame(nextPhase);
      }
      frame = requestAnimationFrame(animate);
    };
    frame = requestAnimationFrame(animate);
    return () => cancelAnimationFrame(frame);
  }, [settings.waveAnimating, settings.model, settings.waveSpeed, settings.waveView, requestWaveFrame]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const rect = canvas.getBoundingClientRect();
    if (!rect.width || !rect.height) return;
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    paintCanvas(canvas, rect.width, rect.height, dpr, settings, result, showSourceDots, showFieldFill, 1, flowPaths);
  }, [result, settings, showSourceDots, showFieldFill, flowPaths]);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const observer = new ResizeObserver(() => setResult(current => current ? { ...current } : null));
    observer.observe(canvas);
    return () => observer.disconnect();
  }, []);

  const randomize = useCallback((mixed = false) => {
    const sources = randomSources(10 + Math.floor(Math.random() * 15), mixed);
    patch({ sources, selectedId: sources[0]?.id ?? null });
  }, [patch]);
  const pointAt = (event: React.PointerEvent<HTMLCanvasElement>) => {
    const rect = event.currentTarget.getBoundingClientRect();
    return { x: Math.max(0, Math.min(1, (event.clientX - rect.left) / rect.width)),
      y: Math.max(0, Math.min(1, (event.clientY - rect.top) / rect.height)) };
  };
  const onPointerDown = (event: React.PointerEvent<HTMLCanvasElement>) => {
    const point = pointAt(event);
    const hit = settings.sources.slice().reverse().find(source => Math.hypot(source.x - point.x, source.y - point.y) < .035);
    if (hit) {
      dragIdRef.current = hit.id;
      patch({ selectedId: hit.id });
      event.currentTarget.setPointerCapture(event.pointerId);
      setIsDragging(true);
    } else {
      const id = Math.max(0, ...settings.sources.map(source => source.id)) + 1;
      const source: FieldSource = { id, ...point, strength: sourceKind === "attractor" ? .7 : -.7, radius: .2 };
      patch({ sources: [...settings.sources, source], selectedId: id });
    }
  };
  const onPointerMove = (event: React.PointerEvent<HTMLCanvasElement>) => {
    if (dragIdRef.current === null || !isDragging) return;
    const point = pointAt(event);
    patch({ sources: settings.sources.map(source => source.id === dragIdRef.current ? { ...source, ...point } : source) });
  };
  const onPointerUp = () => { dragIdRef.current = null; setIsDragging(false); };
  const patchSource = (changes: Partial<FieldSource>) => {
    if (settings.selectedId === null) return;
    patch({ sources: settings.sources.map(source => source.id === settings.selectedId ? { ...source, ...changes } : source) });
  };
  const addSource = () => {
    const id = Math.max(0, ...settings.sources.map(source => source.id)) + 1;
    const source: FieldSource = { id, x: .5 + (Math.random() - .5) * .18, y: .5 + (Math.random() - .5) * .18,
      strength: sourceKind === "attractor" ? .7 : -.7, radius: .2 };
    patch({ sources: [...settings.sources, source], selectedId: id });
  };
  const removeSelected = () => {
    const sources = settings.sources.filter(source => source.id !== settings.selectedId);
    patch({ sources, selectedId: sources[0]?.id ?? null });
  };
  const stopCalculation = () => {
    const revision = revisionRef.current;
    workerRef.current?.postMessage({ type: "cancel", revision });
    revisionRef.current++;
    setProgress(0); setStatus("Calculation cancelled · last result kept");
  };
  const sectionsToggle = (section: Section) => setSections(current => ({ ...current, [section]: !current[section] }));
  const sectionHeader = (section: Section, title: string) => <button className="ch-section-header" onClick={() => sectionsToggle(section)} aria-expanded={sections[section]}>
    <span>{title}</span>{sections[section] ? <ChevronUp size={16}/> : <ChevronDown size={16}/>}
  </button>;
  const jumpToFieldColors = () => {
    setSections(current => ({ ...current, colors: true }));
    requestAnimationFrame(() => colorsSectionRef.current?.scrollIntoView({ behavior: "smooth", block: "start" }));
  };
  const calculationActive = status.startsWith("Preparing background") || status.startsWith("Calculating field");
  const updateSaveResult = (saveResult: SaveResult) => {
    if (saveResult.outcome === "shared") {
      setPendingShareFile(null);
      setSaveStatus("In the iPad share sheet, choose Save Image to add the JPEG to Photos.");
    } else if (saveResult.outcome === "cancelled") {
      setPendingShareFile(saveResult.file ?? null);
      setSaveStatus("Share cancelled. Your 4K JPEG is ready; tap Retry to open the share sheet again.");
    } else if (saveResult.outcome === "share-unavailable") {
      setPendingShareFile(saveResult.file ?? null);
      setSaveStatus("File sharing is unavailable here. The 4K JPEG is ready; try opening this app in Safari.");
    } else if (saveResult.outcome === "share-failed") {
      setPendingShareFile(saveResult.file ?? null);
      setSaveStatus("The share sheet did not open. Your 4K JPEG is ready to retry.");
    } else if (saveResult.outcome === "downloaded") {
      setPendingShareFile(null);
      setSaveStatus("4K JPEG download started.");
    } else {
      setPendingShareFile(null);
      setSaveStatus("The 4K JPEG could not be prepared.");
    }
  };
  const retryShare = () => {
    const file = pendingShareFile;
    if (!file || isSaving) return;
    const shareAttempt = sharePreparedFile(file, "Contour Helper");
    setIsSaving(true);
    void shareAttempt.then(updateSaveResult).finally(() => setIsSaving(false));
  };
  const openPendingJpeg = () => {
    if (!pendingShareFile) return;
    const url = URL.createObjectURL(pendingShareFile);
    const opened = window.open(url, "_blank");
    if (!opened) {
      const link = document.createElement("a");
      link.href = url;
      link.target = "_blank";
      link.rel = "noopener";
      link.click();
    }
    window.setTimeout(() => URL.revokeObjectURL(url), 60_000);
    setSaveStatus("JPEG opened separately. Use the iPad share menu to choose Save Image.");
  };
  const saveImage = async () => {
    if (calculationActive || isSaving || !result) return;
    const preview = canvasRef.current;
    if (!preview) return;
    const rect = preview.getBoundingClientRect();
    if (!rect.width || !rect.height) return;
    setPendingShareFile(null);
    setIsSaving(true);
    setSaveStatus("Preparing 4096px JPEG at maximum quality…");
    const outputWidth = 4096;
    const outputHeight = settings.aspect === "square" ? 4096 : 2304;
    const exportCanvas = document.createElement("canvas");
    paintCanvas(exportCanvas, outputWidth, outputHeight, 1, settings, result, showSourceDots, showFieldFill,
      outputWidth / rect.width, flowPaths);
    try {
      const filename = `contour-helper-${outputWidth}x${outputHeight}.jpg`;
      const saveResult = await saveCanvasAs(exportCanvas, "Contour Helper", filename, "image/jpeg", 1, { iosShareOnly: true });
      updateSaveResult(saveResult);
    } catch {
      setSaveStatus("The 4K JPEG could not be prepared. Please try again.");
    } finally {
      setIsSaving(false);
    }
  };
  const onSaveClick = pendingShareFile
    ? saveStatus.includes("unavailable") ? openPendingJpeg : retryShare
    : saveImage;
  const saveButtonText = isSaving
    ? "Preparing 4K…"
    : pendingShareFile
      ? saveStatus.includes("unavailable") ? "Open JPEG" : "Retry Share"
      : "Save to Camera Roll";
  const layerSwatches: Record<VisualLayer, string> = {
    fieldFill: `linear-gradient(90deg, ${settings.attractionColor}, ${settings.neutralColor}, ${settings.repulsionColor})`,
    backgroundGrid: settings.gridColor,
    displacedGrid: settings.gridColor,
    contours: settings.ringColor,
    flowLines: settings.flowLineColor,
    arrows: settings.arrowColor,
    sourceRings: `linear-gradient(90deg, ${settings.attractionColor} 50%, ${settings.repulsionColor} 50%)`,
    sourceMarkers: `linear-gradient(90deg, ${settings.attractionColor} 50%, ${settings.repulsionColor} 50%)`,
  };

  return <main
    ref={panelRef}
    className={`contour-helper-shell${embedded ? " ch-embedded" : ""}`}
    style={embedded && panelPosition ? { left: panelPosition.left, top: panelPosition.top } : undefined}
  >
    {!embedded && <header className="ch-topbar">
      <Link href="/" className="ch-home"><Home size={17}/><span>AWL Home</span></Link>
      <div className="ch-brand">
        <span>AWL CREATIVE SUITE</span><strong>Contour Helper</strong>
        <small>Parent workbench · experiment before integrating</small>
      </div>
      <button className="ch-save" onClick={onSaveClick} disabled={isSaving || (!pendingShareFile && (calculationActive || !result))}
        aria-label={pendingShareFile ? "Retry share to Camera Roll" : "Save to Camera Roll"}>
        <Save size={15}/> {calculationActive && !pendingShareFile ? "Calculating…" : saveButtonText}
      </button>
    </header>}
    <div className={`ch-layout ${panelOpen ? "" : "panel-closed"}`}>
      {!embedded && <section className="ch-artwork">
        <div
          className="ch-canvas-wrap"
          style={{
            aspectRatio: settings.aspect === "square" ? "1 / 1" : "16 / 9",
            width: settings.aspect === "square"
              ? "min(100%, calc(100dvh - 130px))"
              : "min(100%, calc((100dvh - 130px) * 1.7778))",
          }}
        >
          <canvas ref={canvasRef} aria-label="Interactive field and contour canvas"
            data-result-revision={result?.revision ?? -1}
            data-render-model={settings.model} data-field-steps={result?.steps ?? 0}
            data-field-method={settings.softMinQuadratic ? "quadratic" : "log-sum-exp"}
            data-arc-commands={result?.arcCommands ? Math.floor(result.arcCommands.length / ARC_COMMAND_STRIDE) : 0}
            data-clean-arcs={result?.cleanFitStats?.arcCount ?? 0}
            data-clean-paths={result?.cleanFitStats?.fittedPaths ?? 0}
            data-clean-omitted={result?.cleanFitStats?.omittedPaths ?? 0}
            data-clean-unfit={result?.cleanFitStats?.unfitPaths ?? 0}
            data-clean-conflicts={result?.cleanFitStats?.conflictPaths ?? 0}
            data-triangle-guides={result?.cleanFitStats?.triangleGuideCount ?? 0}
            onPointerDown={onPointerDown} onPointerMove={onPointerMove} onPointerUp={onPointerUp} onPointerCancel={onPointerUp}/>
          {settings.model === "waves" && !settings.waveAnimating && <div className="ch-paused">WAVE PHASE FROZEN · field controls remain live</div>}
        </div>
        <footer className="ch-statusbar">
          <span>{status}</span>
          <span>{result ? `${result.fieldSourceCount.toLocaleString()} field sources` : "Waiting for first calculation"}</span>
          {calculationActive && result && <span className="ch-stale-result">Previous result retained · update pending</span>}
          {calculationActive && <button onClick={stopCalculation}>Cancel</button>}
        </footer>
      </section>}
      <aside className={`ch-panel ${panelOpen ? "" : "collapsed"}`}>
        <div
          className={`ch-panel-title${embedded ? ` ch-panel-title-draggable${panelDragging ? " is-dragging" : ""}` : ""}`}
          data-testid={embedded ? "contour-helper-drag-handle" : undefined}
          title={embedded ? "Drag this bar to move the menu" : undefined}
          onPointerDown={embedded ? startPanelDrag : undefined}
          onPointerMove={embedded ? movePanelDrag : undefined}
          onPointerUp={embedded ? stopPanelDrag : undefined}
          onPointerCancel={embedded ? stopPanelDrag : undefined}
          onLostPointerCapture={embedded ? stopPanelDrag : undefined}
        >
          <div className="ch-panel-title-copy">
            {embedded && <Grip className="ch-panel-grip" size={18} aria-hidden="true"/>}
            <div><small>{embedded ? "LIVE HEISENBERG OVERLAY" : "BRAND NEW 26BETA"}</small><h1>Contour Helper</h1>
              {embedded && <small className="ch-embedded-source" data-testid="contour-helper-source-label">
                {sourceLabel ?? "Current Heisenberg geometry"}
              </small>}
            </div>
          </div>
          <button className="ch-icon-button" aria-label={embedded ? "Close Contour Helper menu" : panelOpen ? "Collapse menu" : "Expand menu"}
            aria-expanded={embedded ? true : panelOpen}
            aria-controls="ch-controls" title={embedded ? "Close Contour Helper menu" : panelOpen ? "Collapse menu" : "Show menu"}
            onClick={embedded ? onClose : () => setPanelOpen(value => !value)}>
            {embedded ? <X size={18}/> : panelOpen ? <ChevronDown size={18}/> : <ChevronUp size={18}/>}
          </button>
        </div>
        {embedded && <div className="ch-apply-contours-wrap">
          <button
            className="ch-apply-contours"
            type="button"
            data-testid="put-contours-on-artwork"
            disabled={calculationActive}
            onClick={putContoursOnArtwork}
          >
            APPLY TO VISIBLE VERTICES
          </button>
          <small>Zoom / pan first, then Apply. Off-screen vertices are excluded. No automatic calculation.</small>
          <Toggle checked={fitVisibleScale} onChange={setFitVisibleScale}>Fit ring scale to visible vertices on Apply</Toggle>
          <Toggle checked={clipToTiles} onChange={setClipToTiles}>Keep helper graphics inside tile faces</Toggle>
          {contourApplyMessage && <small role="status" data-testid="contour-applied-status">{contourApplyMessage}</small>}
        </div>}
        {embedded && <div className="ch-share-status" role="status">
          {status}{result ? ` · ${result.fieldSourceCount.toLocaleString()} source vertices · ${Math.floor(result.segments.length / 5).toLocaleString()} contour segments (not vertices)` : ""}
          {calculationActive && result ? " · previous overlay remains until this update finishes" : ""}
          {result?.cleanFitStats && settings.softMinFourthArc
            ? ` · ${result.cleanFitStats.arcCount.toLocaleString()} fitted circular arcs`
            : ""}
        </div>}
        {panelOpen && <div className="ch-field-fill-control">
          <div className="ch-contour-visibility" data-testid="contour-lines-quick-toggle">
            <Toggle checked={settings.showRings} onChange={showRings => patch({ showRings })}>Show contour lines</Toggle>
            <small>{settings.showRings ? "Contour overlay is on" : "Contour overlay is hidden"}</small>
          </div>
          <Toggle checked={showFieldFill} onChange={setShowFieldFill}>Fill background with field colors</Toggle>
          <label className="ch-color-row single"><span>Canvas background color</span>
            <input type="color" aria-label="Canvas background color" value={settings.background}
              onChange={event => patch({ background: event.currentTarget.value })}/>
          </label>
          <button className="ch-jump-colors" onClick={jumpToFieldColors}>Change field colors</button>
          <label className="ch-select-row">Field mode<select aria-label="Field mode" value={settings.model} onChange={event => {
            const model = event.currentTarget.value as Model;
            patch({ model });
            if (model === "waves") setSections(current => ({ ...current, wave: true }));
          }}>
            <option value="potential">Equipotential · attraction and repulsion</option>
            <option value="waves">Source waves · interference</option>
            <option value="soft-min">Soft-min distance rings · blended points</option>
          </select></label>
          <small>Off hides only the fill. Contours, rings, arrows, and flow lines stay visible.</small>
        </div>}
        {panelOpen && saveStatus && <div className="ch-share-status" role="status">{saveStatus}</div>}
        {panelOpen && <div className="ch-controls" id="ch-controls">
          <section className="ch-group">
            {sectionHeader("sources", "1 · Sources")}
            {sections.sources && <div className="ch-group-body">
              <div className="ch-action-row">
                <button onClick={() => randomize(false)}><RefreshCw size={14}/> Random attractors</button>
                <button onClick={() => randomize(true)}><Waves size={14}/> Mixed</button>
              </div>
              <div className="ch-action-row">
                <select aria-label="New source type" value={sourceKind} onChange={event => setSourceKind(event.currentTarget.value as typeof sourceKind)}>
                  <option value="attractor">Attractor</option><option value="repeller">Repeller</option>
                </select>
                <button onClick={addSource}><Plus size={14}/> Add point</button>
                <button aria-label="Remove selected point" disabled={!selectedSource} onClick={removeSelected}><Trash2 size={14}/></button>
              </div>
              <div className="ch-source-summary" data-testid="contour-source-summary">
                {settings.sources.length.toLocaleString()} {embedded ? "captured visible vertices" : "original points"} · {result?.fieldSourceCount.toLocaleString() ?? settings.sources.length} field sources
              </div>
              {embedded && <p className="ch-source-origin">
                {sourceLabel ?? "Heisenberg source"} · current tile vertices and exact edge-midpoint guides
                {settings.sources !== seedSources && " · source edits now use a fresh Delaunay guide mesh"}
              </p>}
              <Toggle checked={showSourceDots} onChange={setShowSourceDots}>Show source markers</Toggle>
              <RangeControl label="Source-marker outline width" value={settings.sourceMarkerLineWidth} min={.25} max={55} step={.25} suffix=" px" onChange={sourceMarkerLineWidth => patch({ sourceMarkerLineWidth })}/>
              {selectedSource ? <>
                <div className="ch-selected-source">Selected {selectedSource.strength >= 0 ? "attractor" : "repeller"} · point {selectedSource.id}</div>
                  <RangeControl label="Source strength" value={Math.abs(selectedSource.strength)} min={0} max={1.5} step={.01} disabled={settings.model === "soft-min"} onChange={value => patchSource({ strength: Math.sign(selectedSource.strength || 1) * value })}/>
                  <RangeControl label="Source radius" value={selectedSource.radius} min={.03} max={.55} step={.01} disabled={settings.model === "soft-min"} onChange={value => patchSource({ radius: value })}/>
                <div className="ch-action-row">
                  <button disabled={settings.model === "soft-min" || selectedSource.strength < 0} onClick={() => patchSource({ strength: -Math.abs(selectedSource.strength || .6) })}>Make repeller</button>
                  <button disabled={settings.model === "soft-min" || selectedSource.strength >= 0} onClick={() => patchSource({ strength: Math.abs(selectedSource.strength || .6) })}>Make attractor</button>
                </div>
              </> : <p className="ch-hint">Tap empty space to add a point; drag a point to move it.</p>}
            </div>}
          </section>
          <section className="ch-group">
            {sectionHeader("layerOrder", "2 · Layer order")}
            {sections.layerOrder && <div className="ch-group-body">
              <p className="ch-hint">Listed front to back. Higher numbers render in front; F marks the front slot. Changing a rank shifts the other layers. The canvas background stays fixed at the back.</p>
              <div className="ch-layer-stack">
                {settings.layerOrder.slice().reverse().map((layer, frontIndex) => {
                  const rank = settings.layerOrder.length + 1 - frontIndex;
                  return <label className="ch-layer-row" key={layer}>
                    <span className="ch-layer-name">
                      <i className="ch-layer-swatch" style={{ background: layerSwatches[layer] }}/>
                      {LAYER_LABELS[layer]}
                    </span>
                    <select aria-label={`${LAYER_LABELS[layer]} layer position`} value={rank}
                      onChange={event => patch({ layerOrder: moveLayer(settings.layerOrder, layer, Number(event.currentTarget.value)) })}>
                      {Array.from({ length: settings.layerOrder.length }, (_, index) => settings.layerOrder.length + 1 - index)
                        .map(position => <option value={position} key={position}>
                          {position === settings.layerOrder.length + 1 ? `${position} · F (front)` : String(position)}
                        </option>)}
                    </select>
                  </label>;
                })}
                <div className="ch-layer-row ch-layer-background">
                  <span className="ch-layer-name"><i className="ch-layer-swatch" style={{ background: settings.background }}/>Canvas background</span>
                  <span className="ch-layer-fixed">1 · Back</span>
                </div>
              </div>
            </div>}
          </section>
          <section className="ch-group">
            {sectionHeader("contours", "3 · Contour lines and rings")}
            {sections.contours && <div className="ch-group-body">
              <Toggle checked={settings.showRings} onChange={showRings => patch({ showRings })}>Show rings</Toggle>
              <p className="ch-hint">{settings.model === "soft-min"
                ? "Smooth distance rings blend nearby point positions. They are geometry contours, not attraction or repulsion."
                : "Equal-potential contours; these show the field pattern, not direction of travel."}</p>
              {settings.model === "soft-min" ? <>
                <RangeControl label="Blend radius" value={settings.softMinBlendRadius} min={1} max={67} step={.25} suffix=" logical px" onChange={softMinBlendRadius => {
                  setFitVisibleScale(false);
                  patch({ softMinBlendRadius });
                }}/>
                <RangeControl label="Ring spacing" value={settings.softMinSpacing} min={1} max={40} step={.25} suffix=" logical px" onChange={softMinSpacing => {
                  setFitVisibleScale(false);
                  patch({ softMinSpacing });
                }}/>
                {embedded && <p className="ch-hint">Blend and spacing changes are staged. Press Apply above to recalculate; line widths and colors update immediately.</p>}
                <Toggle checked={settings.softMinQuadratic} onChange={softMinQuadratic => patch({
                  softMinQuadratic,
                  ...(softMinQuadratic ? { softMinArcFit: false, softMinThirdArc: false, softMinFourthArc: false } : {}),
                })}>Finite-support quadratic smooth-min · v2</Toggle>
                {settings.softMinQuadratic && <p className="ch-hint">Keeps isolated rings circular and blends only where nearby vertices compete. It uses the original contour paths and preserves line color, width, opacity, and blend mode.</p>}
                <Toggle checked={settings.softMinArcFit} onChange={softMinArcFit => patch({
                  softMinArcFit, ...(softMinArcFit ? { softMinThirdArc: false, softMinFourthArc: false, softMinQuadratic: false } : {}),
                })}>Fit contours to circular arcs</Toggle>
                {settings.softMinArcFit && <p className="ch-hint">This circular-arc spline fits arcs to the traced contours. Near-straight stretches use short straight joins rather than unstable giant circles.</p>}
                <Toggle checked={settings.softMinThirdArc} onChange={softMinThirdArc => patch({
                  softMinThirdArc, ...(softMinThirdArc ? { softMinArcFit: false, softMinQuadratic: false, softMinFourthArc: false } : {}),
                })}>3rd arc fitting</Toggle>
                {settings.softMinThirdArc && <p className="ch-hint">Original third experiment: strict circular-arc fitting with whole-circle recognition.</p>}
                <Toggle checked={settings.softMinFourthArc} onChange={softMinFourthArc => patch({
                  softMinFourthArc, ...(softMinFourthArc ? { softMinArcFit: false, softMinQuadratic: false, softMinThirdArc: false } : {}),
                })}>I am an idiot arc fitter</Toggle>
                {settings.softMinFourthArc && <p className="ch-hint">
                  Fourth experiment: Delaunay-triangulate the source points, use shared edge midpoints as local guides, then fit the fewest tangent-connected circular arcs that stay within the simplification tolerance. Arc radius is capped by the nearby triangle scale.
                </p>}
                {(settings.softMinThirdArc || settings.softMinFourthArc) && <>
                  <RangeControl label="Arc simplification" value={settings.arcSimplification} min={.5} max={15} step={.5} suffix=" logical px" onChange={arcSimplification => patch({ arcSimplification })}/>
                  <RangeControl label="Minimum compass radius" value={settings.arcMinimumRadius} min={.01} max={100} step={.01} suffix=" logical px" onChange={arcMinimumRadius => patch({ arcMinimumRadius })}/>
                  {settings.softMinFourthArc && <RangeControl label="Max radius / triangle edge" value={settings.triangleArcMaximumRadiusScale} min={.25} max={4} step={.05} suffix=" ×" onChange={triangleArcMaximumRadiusScale => patch({ triangleArcMaximumRadiusScale })}/>}
                  <p className="ch-hint">Circular arcs only. Whole circles are recognized first. No straight-line or original-contour fallback.</p>
                  {result?.cleanFitStats && <p className="ch-hint" role="status">
                    {result.cleanFitStats.fittedPaths} paths fitted · {result.cleanFitStats.arcCount} compass arcs
                    {settings.softMinFourthArc && <> · {result.cleanFitStats.triangleGuideCount} triangle-midpoint guides</>}
                    {result.cleanFitStats.omittedPaths > 0 && <> · {result.cleanFitStats.omittedPaths} paths could not meet these settings and are not drawn. Adjust minimum radius, simplification, or the triangle-radius cap.</>}
                  </p>}
                </>}
                <p className="ch-hint">Logical pixels use a 700px short-edge reference. Preview samples are automatically increased for smoother curves; JPEG export uses the same smooth paths.</p>
              </> : <RangeControl label="Number of rings" value={settings.count} min={2} max={444} step={2} onChange={count => patch({ count })}/>}
              <RangeControl label="Contour line width" value={settings.ringLineWidth} min={.25} max={55} step={.25} suffix=" px" onChange={ringLineWidth => patch({ ringLineWidth })}/>
              <RangeControl label="Line opacity" value={Math.round(settings.opacity * 100)} min={0} max={100} step={1} suffix="%" onChange={opacity => patch({ opacity: opacity / 100 })}/>
              {settings.model !== "soft-min" && <RangeControl label="Field sensitivity" value={settings.sensitivity} min={0} max={200} step={1} suffix="%" onChange={sensitivity => patch({ sensitivity })}/>}
              <label className="ch-color-row single"><span>Ring color</span><input type="color" aria-label="Ring color" value={settings.ringColor} onChange={event => patch({ ringColor: event.currentTarget.value })}/></label>
              <label className="ch-select-row">Blend mode<select value={settings.blend} onChange={event => patch({ blend: event.currentTarget.value as Blend })}>
                <option value="source-over">Normal</option><option value="multiply">Multiply</option><option value="screen">Screen</option>
                <option value="difference">Difference</option><option value="exclusion">Exclusion</option><option value="lighter">Add</option>
              </select></label>
            </div>}
          </section>
          <section className="ch-group">
            {sectionHeader("field", "4 · Field model")}
            {sections.field && <div className="ch-group-body">
              {settings.model === "waves" && <label className="ch-select-row">Wave contours<select value={settings.waveView} onChange={event => patch({ waveView: event.currentTarget.value as WaveView })}>
                <option value="instantaneous">Instantaneous · moving crests</option><option value="amplitude">Interference amplitude · stationary</option>
              </select></label>}
              <label className="ch-select-row">Boundary<select value={settings.boundary} onChange={event => patch({ boundary: event.currentTarget.value as FieldBoundary })}>
                <option value="walls">Bounded · no wrap</option><option value="toroidal">Toroidal · seamless wrap</option>
              </select></label>
              <label className="ch-select-row">Artwork format<select value={settings.aspect} onChange={event => patch({ aspect: event.currentTarget.value as FieldAspect })}>
                <option value="widescreen">HDTV · 16:9</option><option value="square">Square</option>
              </select></label>
              {settings.model !== "soft-min" && <RangeControl label="Universal source strength" value={settings.universalStrength} min={0} max={200} step={1} suffix="%" onChange={universalStrength => patch({ universalStrength })}/>}
              {settings.model !== "soft-min" && <RangeControl label="Field detail" value={settings.steps} min={64} max={260} step={8} onChange={steps => patch({ steps })}/>}
              <p className="ch-hint">{settings.model === "soft-min"
                ? "Soft-min treats every point equally; source polarity, strength, and radius do not affect its rings."
                : "Higher detail calculates more samples. It does not delete or simplify source points."}</p>
            </div>}
          </section>
          <section className="ch-group">
            {sectionHeader("overlays", "5 · Overlay opacity")}
            {sections.overlays && <div className="ch-group-body">
              <RangeControl label="Overlay opacity" value={settings.overlayOpacity} min={0} max={100} step={1} suffix="%" onChange={overlayOpacity => patch({ overlayOpacity })}/>
              <p className="ch-hint">Controls the opacity of grids, equipotential rings, source rings, arrows, and flow lines. It does not fade the field fill or source markers.</p>
            </div>}
          </section>
          <section className="ch-group">
            {sectionHeader("arrows", "6 · Force arrows")}
            {sections.arrows && <div className="ch-group-body">
              <Toggle checked={settings.showArrows} onChange={showArrows => patch({ showArrows })}>Show force arrows</Toggle>
              <RangeControl label="Arrow length" value={settings.arrowLength} min={1} max={444} step={.5} suffix=" px" onChange={arrowLength => patch({ arrowLength })}/>
              <RangeControl label="Arrow width" value={settings.arrowWidth} min={.5} max={55} step={.1} suffix=" px" onChange={arrowWidth => patch({ arrowWidth })}/>
              <Toggle checked={settings.showArrowheads} onChange={showArrowheads => patch({ showArrowheads })}>Show arrowheads</Toggle>
              <RangeControl label="Arrowhead size" value={settings.arrowheadSize} min={.5} max={444} step={.5} suffix=" px" onChange={arrowheadSize => patch({ arrowheadSize })}/>
              <RangeControl label="Arrow density" value={settings.arrowDensity} min={4} max={40} step={1} onChange={arrowDensity => patch({ arrowDensity })}/>
              <label className="ch-color-row single"><span>Force-arrow color</span><input type="color" aria-label="Force-arrow color" value={settings.arrowColor} onChange={event => patch({ arrowColor: event.currentTarget.value })}/></label>
              {settings.model !== "potential" && <p className="ch-hint">Arrows show the downhill gradient of the current distance or wave field, not physical attraction forces.</p>}
            </div>}
          </section>
          <section className="ch-group">
            {sectionHeader("sourceRings", "7 · Source rings")}
            {sections.sourceRings && <div className="ch-group-body">
              <Toggle checked={settings.showSourceRings} onChange={showSourceRings => patch({ showSourceRings })}>Show rings around each source</Toggle>
              <p className="ch-hint">Attractors use the attraction color; repellers use the repulsion color.</p>
              <RangeControl label="Rings per source" value={settings.sourceRingCount} min={1} max={16} step={1} onChange={sourceRingCount => patch({ sourceRingCount })}/>
              <RangeControl label="Source-ring line width" value={settings.sourceRingLineWidth} min={.25} max={55} step={.25} suffix=" px" onChange={sourceRingLineWidth => patch({ sourceRingLineWidth })}/>
              <RangeControl label="Ring distance" value={settings.sourceRingReachPercent} min={0} max={100} step={1}
                displayValue={`${settings.sourceRingReachPercent}% of window width`} onChange={sourceRingReachPercent => patch({ sourceRingReachPercent })}/>
              <RangeControl label="Source-ring opacity" value={settings.sourceRingOpacity} min={0} max={100} step={1} suffix="%" onChange={sourceRingOpacity => patch({ sourceRingOpacity })}/>
            </div>}
          </section>
          <section className="ch-group">
            {sectionHeader("flowLines", "8 · Flow lines")}
            {sections.flowLines && <div className="ch-group-body">
              <Toggle checked={settings.showFlowLines} onChange={showFlowLines => patch({ showFlowLines })}>Show flow lines</Toggle>
              <p className="ch-hint">Follow the combined field away from repellers and toward attractors. Enable force arrows and arrowheads above to read direction.</p>
              <RangeControl label="Flow line count" value={settings.flowLineCount} min={8} max={200} step={4} onChange={flowLineCount => patch({ flowLineCount })}/>
              <RangeControl label="Flow line width" value={settings.flowLineWidth} min={.25} max={55} step={.25} suffix=" px" onChange={flowLineWidth => patch({ flowLineWidth })}/>
              <RangeControl label="Flow line length" value={settings.flowLineLength} min={.1} max={3} step={.1} suffix=" field heights each way" onChange={flowLineLength => patch({ flowLineLength })}/>
              <label className="ch-color-row single"><span>Flow-line color</span><input type="color" aria-label="Flow-line color" value={settings.flowLineColor} onChange={event => patch({ flowLineColor: event.currentTarget.value })}/></label>
              {settings.model !== "potential" && <p className="ch-hint">These paths follow the current field gradient. They do not represent physical forces in distance or wave mode.</p>}
            </div>}
          </section>
          <section className="ch-group">
            {sectionHeader("grids", "9 · Background grid and field mesh")}
            {sections.grids && <div className="ch-group-body">
              <p className="ch-hint">The straight grid is a reference; the displaced mesh shows how the sampled field bends space. Mesh deformation is visual only.</p>
              <Toggle checked={settings.showBackgroundGrid} onChange={showBackgroundGrid => patch({ showBackgroundGrid })}>Show background grid</Toggle>
              <Toggle checked={settings.showDisplacedGrid} onChange={showDisplacedGrid => patch({ showDisplacedGrid })}>Show displaced field mesh</Toggle>
              <RangeControl label="Grid spacing · both grids" value={settings.gridSpacingPercent} min={2} max={25} step={1} suffix="%" onChange={gridSpacingPercent => patch({ gridSpacingPercent })}/>
              <RangeControl label="Background-grid line width" value={settings.backgroundGridLineWidth} min={.25} max={55} step={.05} suffix=" px" onChange={backgroundGridLineWidth => patch({ backgroundGridLineWidth })}/>
              <RangeControl label="Displaced-mesh line width" value={settings.displacedGridLineWidth} min={.25} max={55} step={.05} suffix=" px" onChange={displacedGridLineWidth => patch({ displacedGridLineWidth })}/>
              <RangeControl label="Grid displacement" value={settings.displacementPercent} min={0} max={3000} step={10} suffix="%" onChange={displacementPercent => patch({ displacementPercent })}/>
              <label className="ch-color-row single"><span>Grid-line color</span><input type="color" aria-label="Grid-line color" value={settings.gridColor} onChange={event => patch({ gridColor: event.currentTarget.value })}/></label>
            </div>}
          </section>
          <section className="ch-group" ref={colorsSectionRef}>
            {sectionHeader("colors", "10 · Color key")}
            {sections.colors && <div className="ch-group-body">
              <div className="ch-color-row"><label>Attraction field<input aria-label="Attraction field color" type="color" value={settings.attractionColor} onChange={event => patch({ attractionColor: event.currentTarget.value })}/></label>
                <label>Repulsion field<input aria-label="Repulsion field color" type="color" value={settings.repulsionColor} onChange={event => patch({ repulsionColor: event.currentTarget.value })}/></label></div>
              <div className="ch-color-row"><label>Neutral field<input aria-label="Neutral field color" type="color" value={settings.neutralColor} onChange={event => patch({ neutralColor: event.currentTarget.value })}/></label>
                <label>Background<input aria-label="Background color" type="color" value={settings.background} onChange={event => patch({ background: event.currentTarget.value })}/></label></div>
            </div>}
          </section>
          <section className="ch-group">
            {sectionHeader("wave", "11 · Source-wave settings")}
            {sections.wave && <div className="ch-group-body">
              <p className="ch-hint">Each source emits a wave; these controls do not simulate a vibrating surface or wall reflections.</p>
              <RangeControl label="Wavelength" value={settings.waveLength} min={.025} max={.7} step={.005} onChange={waveLength => patch({ waveLength })}/>
              <RangeControl label="Falloff" value={settings.falloff} min={.1} max={4} step={.1} onChange={falloff => patch({ falloff })}/>
              {settings.waveView === "instantaneous" ? <>
                <RangeControl label="Wave speed · slow to fast" value={settings.waveSpeed} min={.02} max={1} step={.01}
                  displayValue={`${Math.round(settings.waveSpeed * 100)}%`} onChange={waveSpeed => patch({ waveSpeed })}/>
                <RangeControl label="Wave phase" value={settings.wavePhase} min={0} max={Math.PI * 2} step={.001} suffix=" rad"
                  onChange={wavePhase => {
                    wavePhaseRef.current = wavePhase;
                    patch({ wavePhase });
                    requestWaveFrame(wavePhase);
                  }}/>
                <Toggle checked={settings.waveAnimating} onChange={waveAnimating => {
                  if (waveAnimating) {
                    wavePhaseRef.current = settings.wavePhase;
                    patch({ waveAnimating: true });
                  } else {
                    patch({ waveAnimating: false, wavePhase: wavePhaseRef.current });
                  }
                }}>Animate source waves</Toggle>
                <p className="ch-hint">Left is the slowest moving setting; right uses the fastest smooth phase step the device can sustain. The worker prepares the next frame while the current one stays visible. Turn animation off to pause.</p>
              </> : <p className="ch-hint">Interference amplitude is stationary, so phase and animation speed do not apply.</p>}
            </div>}
          </section>
          <section className="ch-group">
            {sectionHeader("clustering", "12 · Source clustering")}
            {sections.clustering && <div className="ch-group-body">
              <p className="ch-hint">Clusters simplify only the field input. Your source points and artwork stay unchanged.</p>
              <Toggle checked={settings.cluster} onChange={cluster => patch({ cluster })}>Cluster nearby sources</Toggle>
              <RangeControl label="Clustering distance" value={settings.clusterDistance} min={.005} max={.25} step={.005} onChange={clusterDistance => patch({ clusterDistance })}/>
              <Toggle checked={settings.preserveStrength} onChange={preserveStrength => patch({ preserveStrength })}>Preserve net source strength</Toggle>
              {result && <div className="ch-cluster-count">{result.sourceCount.toLocaleString()} points → {result.fieldSourceCount.toLocaleString()} field sources</div>}
            </div>}
          </section>
          <section className="ch-performance">
            <CircleHelp size={15}/><span>Calculations run in a cancellable background worker. Color, width, and blend changes reuse the latest contours.</span>
          </section>
          <div className="ch-bottom-actions"><button onClick={() => patch({ ...defaults, sources: randomSources(14, false) })}><RefreshCw size={14}/> Reset workbench</button>
            <button onClick={onSaveClick} disabled={isSaving || (!pendingShareFile && (calculationActive || !result))}><Save size={14}/> {saveButtonText}</button>
          </div>
        </div>}
      </aside>
    </div>
  </main>;
}

export default function ContourHelper() {
  return <ContourHelperChild/>;
}
