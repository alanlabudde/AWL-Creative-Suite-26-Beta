import { useCallback, useEffect, useMemo, useRef, useState, type KeyboardEvent, type PointerEvent, type RefObject } from "react";
import { Link } from "wouter";
import { saveCanvasAs } from "@/lib/saveWithWatermark";
import {
  aspectScale,
  adaptiveFieldSteps,
  createRandomSources,
  potentialRange,
  sampleGradient,
  samplePotential,
  wrap01,
  type FieldAspect,
  type FieldBoundary,
  type FieldSource,
} from "./field-model";
import FieldVisualControls, { type FieldVisualOptions } from "./field-visual-controls";
import { drawFieldArrow, periodicOffsets } from "./field-arrows";
import { contourLevels, effectiveContourCount, traceFlowLines } from "./field-lines";
import { SourceTeleporter, TELEPORT_DEFAULTS, type TeleportOptions, type SourceJump } from "./field-teleport";
import TeleportControls from "./teleport-controls";
import { gridLinePositions, meshDisplacement } from "./field-mesh";
import { drawTrailMarks, TRAIL_DEFAULTS, TrailRecorder, type TrailOptions } from "./field-trails";
import BodyControls, { DEFAULT_BODY_RANDOMIZATION, type BodyRandomizationState, type BodyKind, type ObjectRandomizationOptions, type PhysicsSettings } from "./body-controls";
import { defaultOneSettings, populateDefaultOne } from "./default-one";
import DefaultOneHelp from "./default-one-help";
import { tibetanLoveSettings } from "./playground-presets";
import { BodyPhysics, DEFAULT_PHYSICS, PHYSICS_STEP, drawPhysics, type BodyStats } from "./body-physics";
import ClumpingControls from "./clumping-controls";
import { DEFAULT_CLUMPING_SETTINGS, type ClumpingMode, type ClumpingSettings } from "./clumping";
import { CLUMP_FLASH_MS } from "./clump-colors";
import { canStepThisFrame, retainFrameRemainder } from "./live-performance";
import { findVisibleClearSize } from "./visible-outline-overlap";
import { type ConnectorEdit, type ConnectorMode } from "./body-connectors";
import { SceneHistory, type PlaygroundScene } from "./scene-history";
import { DEFAULT_SWISS_CROSS_CURVE, type BodySelection } from "./body-shape-curves";
import "./field-playground.css";

type Tool = "select" | "attractor" | "repeller";

type PlaygroundOptions = FieldVisualOptions & {
  boundary: FieldBoundary;
  aspect: FieldAspect;
};

const FIELD_STEPS = 76;
const ARROW_STEPS = 22;
const EXPORT_FIELD_STEPS = 256;

function parseHexColor(hex: string): [number, number, number] {
  const normalized = hex.replace("#", "");
  const value = normalized.length === 3
    ? normalized.split("").map((part) => part + part).join("")
    : normalized;
  return [
    Number.parseInt(value.slice(0, 2), 16) || 0,
    Number.parseInt(value.slice(2, 4), 16) || 0,
    Number.parseInt(value.slice(4, 6), 16) || 0,
  ];
}

function mixRgb(a: [number, number, number], b: [number, number, number], amount: number) {
  return a.map((component, index) => component + (b[index] - component) * amount) as [number, number, number];
}

function drawContours(
  ctx: CanvasRenderingContext2D,
  values: Float32Array,
  width: number,
  height: number,
  fieldSteps: number,
  count: number,
  sensitivity: number,
  color: string,
  styleScale: number,
  lineWidth: number,
  toroidal: boolean,
) {
  const cellW = width / fieldSteps;
  const cellH = height / fieldSteps;
  const levels = contourLevels(values, count, sensitivity);
  const paths = levels.map(() => new Path2D());
  const corners = new Float64Array(4);
  const intersections = new Float64Array(8);
  // Visit each cell once and only consider levels crossing its value range.
  // Scanning the entire mesh separately for 444 rings made export needlessly
  // expensive and allocated millions of short-lived corner objects.
  for (let y = 0; y < fieldSteps; y++) {
    for (let x = 0; x < fieldSteps; x++) {
      const i = y * (fieldSteps + 1) + x;
      corners[0] = values[i];
      corners[1] = values[i + 1];
      corners[2] = values[i + fieldSteps + 2];
      corners[3] = values[i + fieldSteps + 1];
      const low = Math.min(corners[0], corners[1], corners[2], corners[3]);
      const high = Math.max(corners[0], corners[1], corners[2], corners[3]);
      let left = 0, right = levels.length;
      while (left < right) {
        const mid = (left + right) >>> 1;
        if (levels[mid] <= low) left = mid + 1;
        else right = mid;
      }
      for (let levelIndex = left; levelIndex < levels.length && levels[levelIndex] <= high; levelIndex++) {
        const level = levels[levelIndex];
        let hits = 0;
        for (let edge = 0; edge < 4; edge++) {
          const a = corners[edge];
          const b = corners[(edge + 1) % 4];
          if ((a < level && b >= level) || (b < level && a >= level)) {
            const t = (level - a) / (b - a);
            intersections[hits++] = (x + (edge === 0 ? t : edge === 1 ? 1 : edge === 2 ? 1 - t : 0)) * cellW;
            intersections[hits++] = (y + (edge === 0 ? 0 : edge === 1 ? t : edge === 2 ? 1 : 1 - t)) * cellH;
          }
        }
        for (let j = 0; j + 3 < hits; j += 4) {
          paths[levelIndex].moveTo(intersections[j], intersections[j + 1]);
          paths[levelIndex].lineTo(intersections[j + 2], intersections[j + 3]);
        }
      }
    }
  }
  const strokeWidth = lineWidth * styleScale;
  const offsets = periodicOffsets({
    minX: -strokeWidth / 2, minY: -strokeWidth / 2,
    maxX: width + strokeWidth / 2, maxY: height + strokeWidth / 2,
  }, width, height, toroidal);
  levels.forEach((level, index) => {
    ctx.strokeStyle = color;
    ctx.globalAlpha = 0.82;
    ctx.lineWidth = strokeWidth;
    ctx.setLineDash(level < 0 ? [3 * styleScale, 3 * styleScale] : []);
    for (const offset of offsets) {
      ctx.save();
      ctx.translate(offset.x, offset.y);
      ctx.stroke(paths[index]);
      ctx.restore();
    }
  });
  ctx.globalAlpha = 1;
  ctx.setLineDash([]);
}

function drawSourceRings(
  ctx: CanvasRenderingContext2D,
  sources: readonly FieldSource[],
  width: number,
  height: number,
  toroidal: boolean,
  count: number,
  opacity: number,
  lineWidth: number,
  styleScale: number,
  colors: FieldVisualOptions["colors"],
) {
  if (count < 1 || opacity <= 0) return;
  const xOffsets = toroidal ? [-width, 0, width] : [0];
  const yOffsets = toroidal ? [-height, 0, height] : [0];
  for (const source of sources) {
    const strength = Math.abs(source.strength);
    if (strength < 0.005) continue;
    const color = source.strength > 0 ? colors.attraction : colors.repulsion;
    const centerX = source.x * width;
    const centerY = source.y * height;
    const outerRadius = Math.max(1, source.radius * height * Math.sqrt(Math.min(1, strength)));
    ctx.save();
    ctx.strokeStyle = color;
    ctx.lineWidth = lineWidth * styleScale;
    ctx.globalAlpha = opacity / 100 * Math.min(1, strength);
    if (source.strength < 0) ctx.setLineDash([3 * styleScale, 3 * styleScale]);
    for (let ring = 1; ring <= count; ring++) {
      const radius = outerRadius * ring / count;
      for (const offsetX of xOffsets) for (const offsetY of yOffsets) {
        ctx.beginPath();
        ctx.arc(centerX + offsetX, centerY + offsetY, radius, 0, Math.PI * 2);
        ctx.stroke();
      }
    }
    ctx.restore();
  }
}

function drawField(
  canvas: HTMLCanvasElement,
  sources: FieldSource[],
  selectedId: number | null,
  options: PlaygroundOptions,
  target?: { width: number; height: number; styleScale: number; fieldSteps: number },
) {
  const rect = canvas.getBoundingClientRect();
  const w = target?.width ?? rect.width;
  const h = target?.height ?? rect.height;
  if (!w || !h) return;
  const styleScale = target?.styleScale ?? 1;
  const sourceCount = sources.filter(source => Math.abs(source.strength) > 1e-6).length;
  const fieldSteps = target?.fieldSteps ?? adaptiveFieldSteps(FIELD_STEPS, options.fieldSensitivity, sourceCount);
  const dpr = target ? 1 : Math.min(window.devicePixelRatio || 1, 2);
  const width = Math.round(w * dpr);
  const height = Math.round(h * dpr);
  if (canvas.width !== width || canvas.height !== height) {
    canvas.width = width;
    canvas.height = height;
  }
  const ctx = canvas.getContext("2d");
  if (!ctx) return;
  ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
  const field = new Float32Array((fieldSteps + 1) * (fieldSteps + 1));
  for (let y = 0; y <= fieldSteps; y++) {
    for (let x = 0; x <= fieldSteps; x++) {
      field[y * (fieldSteps + 1) + x] = samplePotential(
        x / fieldSteps,
        y / fieldSteps,
        sources,
        options.boundary,
        options.aspect,
        options.fieldSensitivity,
        sourceCount,
      );
    }
  }
  const range = potentialRange(sources);
  const image = ctx.createImageData(fieldSteps + 1, fieldSteps + 1);
  const background = parseHexColor(options.colors.background);
  const neutral = mixRgb(background, parseHexColor(options.colors.neutral), 0.22);
  const attraction = parseHexColor(options.colors.attraction);
  const repulsion = parseHexColor(options.colors.repulsion);
  for (let i = 0; i < field.length; i++) {
    const t = Math.max(-1, Math.min(1, field[i] / range));
    const color = t >= 0 ? repulsion : attraction;
    const blend = Math.pow(Math.abs(t), 0.64) * 0.82;
    const mixed = options.showGradient ? mixRgb(neutral, color, blend) : background;
    image.data[i * 4] = mixed[0];
    image.data[i * 4 + 1] = mixed[1];
    image.data[i * 4 + 2] = mixed[2];
    image.data[i * 4 + 3] = 255;
  }
  const texture = document.createElement("canvas");
  texture.width = fieldSteps + 1;
  texture.height = fieldSteps + 1;
  texture.getContext("2d")?.putImageData(image, 0, 0);
  ctx.imageSmoothingEnabled = true;
  ctx.drawImage(texture, 0, 0, w, h);

  const overlayCanvas = document.createElement("canvas");
  overlayCanvas.width = width;
  overlayCanvas.height = height;
  const overlayCtx = overlayCanvas.getContext("2d");
  if (!overlayCtx) return;
  overlayCtx.setTransform(dpr, 0, 0, dpr, 0, 0);

  const gridSpacing = Math.max(4, Math.min(w, h) * options.gridSpacingPercent / 100);
  const gridLineWidth = options.gridLineWidth * styleScale;
  if (options.showBackgroundGrid) {
    overlayCtx.save();
    overlayCtx.strokeStyle = options.colors.grid;
    overlayCtx.globalAlpha = 0.43;
    overlayCtx.lineWidth = gridLineWidth;
    for (let x = 0; x <= w; x += gridSpacing) {
      overlayCtx.beginPath();
      overlayCtx.moveTo(x, 0);
      overlayCtx.lineTo(x, h);
      overlayCtx.stroke();
    }
    for (let y = 0; y <= h; y += gridSpacing) {
      overlayCtx.beginPath();
      overlayCtx.moveTo(0, y);
      overlayCtx.lineTo(w, y);
      overlayCtx.stroke();
    }
    overlayCtx.restore();
  }

  if (options.showDisplacedGrid) {
    overlayCtx.strokeStyle = options.colors.grid;
    overlayCtx.globalAlpha = 0.74;
    overlayCtx.lineWidth = gridLineWidth;
    const meshSamples = target ? 192 : 96;
    const toroidal = options.boundary === "toroidal";
    const verticalLines = gridLinePositions(w, gridSpacing, toroidal);
    const horizontalLines = gridLinePositions(h, gridSpacing, toroidal);
    for (const vertical of [true, false]) {
      const positions = vertical ? verticalLines : horizontalLines;
      for (const fixed of positions) {
        const path = new Path2D();
        let minX = Infinity, minY = Infinity, maxX = -Infinity, maxY = -Infinity;
        for (let step = 0; step <= meshSamples; step++) {
          const t = step / meshSamples;
          const x = vertical ? fixed : t;
          const y = vertical ? t : fixed;
          const gradient = sampleGradient(x, y, sources, options.boundary, options.aspect, 0.002,
            options.fieldSensitivity, sourceCount);
          const displacement = meshDisplacement(gradient, options.aspect, options.displacementPercent);
          const px = (x + displacement.x) * w, py = (y + displacement.y) * h;
          minX = Math.min(minX, px); maxX = Math.max(maxX, px);
          minY = Math.min(minY, py); maxY = Math.max(maxY, py);
          if (step === 0) path.moveTo(px, py);
          else path.lineTo(px, py);
        }
        const margin = overlayCtx.lineWidth / 2;
        for (const offset of periodicOffsets({
          minX: minX - margin, maxX: maxX + margin, minY: minY - margin, maxY: maxY + margin,
        }, w, h, toroidal)) {
          overlayCtx.save(); overlayCtx.translate(offset.x, offset.y); overlayCtx.stroke(path); overlayCtx.restore();
        }
      }
    }
    overlayCtx.globalAlpha = 1;
  }

  if (options.showRings) {
    drawContours(overlayCtx, field, w, h, fieldSteps,
      effectiveContourCount(options.ringCount, options.fieldSensitivity, sourceCount),
      Math.min(100, options.fieldSensitivity / 2), options.colors.rings, styleScale,
      options.ringLineWidth, options.boundary === "toroidal");
  }

  if (options.showSourceRings) {
    drawSourceRings(overlayCtx, sources, w, h, options.boundary === "toroidal",
      options.sourceRingCount, options.sourceRingOpacity, options.ringLineWidth, styleScale, options.colors);
  }

  if (options.showFlowLines) {
    const paths = traceFlowLines(field, fieldSteps, sources, options.boundary, options.aspect,
      options.flowLineCount, options.flowLineLength);
    overlayCtx.save();
    overlayCtx.strokeStyle = options.colors.flowLines;
    overlayCtx.lineWidth = options.flowLineWidth * styleScale;
    overlayCtx.globalAlpha = .8;
    overlayCtx.lineCap = "round";
    overlayCtx.beginPath();
    for (const points of paths) for (let i = 1; i < points.length; i++) {
      const a = points[i - 1], b = points[i];
      // Keep each segment short and copy only the images that intersect the tile.
      const x = (options.boundary === "toroidal" ? wrap01(a.x) : a.x) * w;
      const y = (options.boundary === "toroidal" ? wrap01(a.y) : a.y) * h;
      const endX = x + (b.x - a.x) * w, endY = y + (b.y - a.y) * h;
      const margin = overlayCtx.lineWidth / 2;
      for (const offset of periodicOffsets({
        minX: Math.min(x, endX) - margin, maxX: Math.max(x, endX) + margin,
        minY: Math.min(y, endY) - margin, maxY: Math.max(y, endY) + margin,
      }, w, h, options.boundary === "toroidal")) {
        overlayCtx.moveTo(x + offset.x, y + offset.y);
        overlayCtx.lineTo(endX + offset.x, endY + offset.y);
      }
    }
    overlayCtx.stroke();
    overlayCtx.restore();
  }

  if (options.showArrows) {
    const arrowLength = Math.max(1, options.arrowLength) * styleScale;
    const arrowWidth = Math.max(0.5, options.arrowWidth) * styleScale;
    for (let row = 0; row < ARROW_STEPS; row++) {
      for (let column = 0; column < ARROW_STEPS; column++) {
        const x = (column + 0.5) / ARROW_STEPS;
        const y = (row + 0.5) / ARROW_STEPS;
        const gradient = sampleGradient(x, y, sources, options.boundary, options.aspect, 0.002,
          options.fieldSensitivity, sourceCount);
        const forceX = -gradient.x;
        const forceY = -gradient.y;
        const magnitude = Math.hypot(forceX, forceY);
        const px = x * w;
        const py = y * h;
        if (magnitude < 0.00005) {
          overlayCtx.beginPath();
          overlayCtx.arc(px, py, 1, 0, Math.PI * 2);
          overlayCtx.fillStyle = options.colors.arrows;
          overlayCtx.fill();
          continue;
        }
        const unitX = forceX / magnitude;
        const unitY = forceY / magnitude;
        drawFieldArrow(overlayCtx, w, h, options.boundary === "toroidal",
          { x: px, y: py }, { x: unitX, y: unitY }, arrowLength, arrowWidth,
          options.showArrowheads ? options.arrowheadSize * styleScale : 0, options.colors.arrows);
      }
    }
  }

  ctx.save();
  ctx.globalAlpha = Math.max(0, Math.min(100, options.overlayOpacity)) / 100;
  ctx.drawImage(overlayCanvas, 0, 0, w, h);
  ctx.restore();

  if (options.showSourceMarkers) for (const source of sources) {
    const color = source.strength > 0.005
      ? options.colors.attraction
      : source.strength < -0.005 ? options.colors.repulsion : options.colors.neutral;
    const glyph = source.strength > 0.005 ? "+" : source.strength < -0.005 ? "−" : "·";
    const points = [[source.x, source.y]];
    if (options.boundary === "toroidal") {
      if (source.x < 0.06) points.push([source.x + 1, source.y]);
      if (source.x > 0.94) points.push([source.x - 1, source.y]);
      if (source.y < 0.06) points.push([source.x, source.y + 1]);
      if (source.y > 0.94) points.push([source.x, source.y - 1]);
      if (source.x < 0.06 && source.y < 0.06) points.push([source.x + 1, source.y + 1]);
      if (source.x > 0.94 && source.y < 0.06) points.push([source.x - 1, source.y + 1]);
      if (source.x < 0.06 && source.y > 0.94) points.push([source.x + 1, source.y - 1]);
      if (source.x > 0.94 && source.y > 0.94) points.push([source.x - 1, source.y - 1]);
    }
    for (const [sx, sy] of points) {
      const px = sx * w;
      const py = sy * h;
      const radius = 9 * styleScale;
      ctx.beginPath();
      ctx.arc(px, py, radius + (source.id === selectedId ? 5 : 0), 0, Math.PI * 2);
      ctx.strokeStyle = source.id === selectedId ? "rgba(255,250,226,.72)" : "rgba(255,255,255,.2)";
      ctx.lineWidth = styleScale;
      ctx.stroke();
      ctx.beginPath();
      ctx.arc(px, py, radius, 0, Math.PI * 2);
      ctx.fillStyle = "#142e38";
      ctx.fill();
      ctx.strokeStyle = color;
      ctx.lineWidth = (source.strength === 0 ? 1.4 : 2) * styleScale;
      if (source.strength === 0) ctx.setLineDash([2, 2]);
      ctx.stroke();
      ctx.setLineDash([]);
      ctx.fillStyle = color;
      ctx.font = `500 ${14 * styleScale}px monospace`;
      ctx.textAlign = "center";
      ctx.textBaseline = "middle";
      ctx.fillText(glyph, px, py - 0.5);
    }
  }
}

function FieldCanvas({
  canvasRef,
  trailRecorder,
  trailRevision,
  physics,
  physicsSettings,
  bodyStats,
  bodyRevision,
  showBodies,
  trails,
  onPerformance,
  teleport,
  teleporter,
  onTeleport,
  moveSources,
  selectionEnabled,
  placingBody,
  onPlaceBody,
  onBodyChange,
  onBodyStats,
  sources,
  selectedId,
  options,
  aspect,
  tool,
  onAdd,
  onSelect,
  onMove,
  onRemove,
  onEditStart,
  onEditEnd,
  connectionArmed,
  pendingConnectionId,
  onConnectionPick,
  onCancelConnection,
}: {
  canvasRef: RefObject<HTMLCanvasElement>;
  trailRecorder: TrailRecorder;
  trailRevision: number;
  physics: BodyPhysics;
  physicsSettings: PhysicsSettings;
  bodyStats: BodyStats;
  bodyRevision: number;
  showBodies: boolean;
  trails: TrailOptions;
  onPerformance: (level: "ready" | "good" | "slow" | "struggling", frameMs: number) => void;
  teleport: TeleportOptions;
  teleporter: SourceTeleporter;
  onTeleport: (jumps: SourceJump[]) => void;
  moveSources: boolean;
  selectionEnabled: boolean;
  placingBody: boolean;
  onPlaceBody: (x: number, y: number) => void;
  onBodyChange: () => void;
  onBodyStats: (stats: BodyStats) => void;
  sources: FieldSource[];
  selectedId: number | null;
  options: PlaygroundOptions;
  aspect: FieldAspect;
  tool: Tool;
  onAdd: (x: number, y: number, type: Exclude<Tool, "select">) => void;
  onSelect: (id: number | null) => void;
  onMove: (id: number, x: number, y: number) => void;
  onRemove: (id: number) => void;
  onEditStart: () => PlaygroundScene;
  onEditEnd: (before: PlaygroundScene) => void;
  connectionArmed: boolean;
  pendingConnectionId: number | null;
  onConnectionPick: (id: number) => void;
  onCancelConnection: () => void;
}) {
  const dragId = useRef<number | null>(null);
  const draggingBody = useRef(false);
  const activePointer = useRef<number | null>(null);
  const editBefore = useRef<PlaygroundScene | null>(null);
  const editEndCallback = useRef(onEditEnd);
  const trailCanvasRef = useRef<HTMLCanvasElement>(null);
  const bodyCanvasRef = useRef<HTMLCanvasElement>(null);
  const statsCallback = useRef(onBodyStats);
  const performanceCallback = useRef(onPerformance);
  const teleportCallback = useRef(onTeleport);
  statsCallback.current = onBodyStats;
  performanceCallback.current = onPerformance;
  teleportCallback.current = onTeleport;
  editEndCallback.current = onEditEnd;
  const propsRef = useRef({ sources, selectedId, options, trails, showBodies, teleport, physicsSettings });
  propsRef.current = { sources, selectedId, options, trails, showBodies, teleport, physicsSettings };

  const paint = useCallback(() => {
    if (canvasRef.current) {
      const state = propsRef.current;
      drawField(canvasRef.current, state.sources, state.selectedId, state.options);
    }
  }, []);

  useEffect(() => {
    paint();
    const observer = new ResizeObserver(paint);
    if (canvasRef.current) observer.observe(canvasRef.current);
    return () => observer.disconnect();
  }, [paint, sources, selectedId, options]);

  const paintBodies = useCallback(() => {
    const canvas = bodyCanvasRef.current;
    if (!canvas) return;
    const rect = canvas.getBoundingClientRect();
    const fast = propsRef.current.physicsSettings.running && propsRef.current.physicsSettings.fastLivePreview === true;
    const dpr = Math.min(window.devicePixelRatio || 1, fast ? 1 : 2);
    const width = Math.round(rect.width * dpr), height = Math.round(rect.height * dpr);
    if (!width || !height) return;
    if (canvas.width !== width || canvas.height !== height) { canvas.width = width; canvas.height = height; }
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    ctx.clearRect(0, 0, rect.width, rect.height);
    if (propsRef.current.showBodies) {
      drawPhysics(ctx, physics, rect.width, rect.height,
        propsRef.current.physicsSettings.showCollisionOutlines, true, 1,
        propsRef.current.physicsSettings.running && propsRef.current.physicsSettings.fastLivePreview === true);
      const pointer = physics.pointer.point;
      if (pointer) {
        const x = pointer.x * rect.width, y = pointer.y * rect.height, radius = pointer.radius * rect.height / physics.height;
        ctx.save();
        ctx.strokeStyle = "#fff4b5";
        ctx.fillStyle = "rgba(255,244,181,.16)";
        ctx.lineWidth = 2;
        for (const offset of periodicOffsets({
          minX: x - radius - 2, maxX: x + radius + 2, minY: y - radius - 2, maxY: y + radius + 2,
        }, rect.width, rect.height, physics.boundary === "toroidal")) {
          ctx.beginPath(); ctx.arc(x + offset.x, y + offset.y, radius, 0, Math.PI * 2);
          ctx.fill(); ctx.stroke();
          const centerX = x + offset.x, centerY = y + offset.y, cross = Math.max(5, radius * .35);
          ctx.beginPath();
          ctx.moveTo(centerX - cross, centerY); ctx.lineTo(centerX + cross, centerY);
          ctx.moveTo(centerX, centerY - cross); ctx.lineTo(centerX, centerY + cross);
          ctx.stroke();
        }
        ctx.restore();
      }
    }
  }, [physics]);

  const endInteraction = useCallback(() => {
    const before = editBefore.current;
    editBefore.current = null;
    activePointer.current = null;
    dragId.current = null;
    draggingBody.current = false;
    physics.release();
    if (canvasRef.current) canvasRef.current.dataset.interaction = "none";
    paintBodies();
    if (before) editEndCallback.current(before);
  }, [physics, paintBodies]);

  useEffect(() => {
    window.addEventListener("blur", endInteraction);
    window.addEventListener("pagehide", endInteraction);
    const onVisibility = () => { if (document.hidden) endInteraction(); };
    document.addEventListener("visibilitychange", onVisibility);
    return () => {
      window.removeEventListener("blur", endInteraction);
      window.removeEventListener("pagehide", endInteraction);
      document.removeEventListener("visibilitychange", onVisibility);
      physics.release();
    };
  }, [endInteraction, physics]);

  useEffect(() => { if (!physicsSettings.running) endInteraction(); }, [physicsSettings.running, endInteraction]);
  useEffect(() => {
    if (!physicsSettings.pointerBumper && !draggingBody.current && dragId.current === null) endInteraction();
  }, [physicsSettings.pointerBumper, endInteraction]);
  useEffect(() => endInteraction(), [aspect, options.boundary, endInteraction]);
  useEffect(() => {
    if (activePointer.current !== null) endInteraction();
  }, [selectionEnabled, endInteraction]);

  const paintTrails = useCallback((start = 0, clear = false) => {
    if (!propsRef.current.trails.visible) return;
    const canvas = trailCanvasRef.current;
    if (!canvas) return;
    const rect = canvas.getBoundingClientRect();
    const dpr = Math.min(window.devicePixelRatio || 1, 2);
    const width = Math.round(rect.width * dpr), height = Math.round(rect.height * dpr);
    if (!width || !height) return;
    const resized = canvas.width !== width || canvas.height !== height;
    if (resized) { canvas.width = width; canvas.height = height; }
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
    if (clear || resized) {
      ctx.clearRect(0, 0, rect.width, rect.height);
      drawTrailMarks(ctx, physics, trailRecorder.marks, rect.width, rect.height, propsRef.current.trails, 1);
    } else {
      drawTrailMarks(ctx, physics, trailRecorder.marks.slice(start), rect.width, rect.height, propsRef.current.trails, 1);
    }
  }, [physics, trailRecorder]);

  useEffect(() => {
    paintBodies();
    // Pausing during the brief formation flash must not leave it stuck inverted.
    const flashTimer = !physicsSettings.running
      ? window.setTimeout(paintBodies, CLUMP_FLASH_MS + 16) : undefined;
    const observer = new ResizeObserver(paintBodies);
    if (bodyCanvasRef.current) observer.observe(bodyCanvasRef.current);
    return () => {
      observer.disconnect();
      if (flashTimer !== undefined) window.clearTimeout(flashTimer);
    };
  }, [paintBodies, aspect, bodyRevision, bodyStats.count, physicsSettings, options.boundary, showBodies]);

  useEffect(() => {
    paintTrails(0, true);
    const observer = new ResizeObserver(() => paintTrails(0, true));
    if (trailCanvasRef.current) observer.observe(trailCanvasRef.current);
    return () => observer.disconnect();
  }, [paintTrails, trailRevision, trails, aspect]);

  useEffect(() => {
    if (!physicsSettings.running || !bodyStats.count) {
      performanceCallback.current(bodyStats.count ? "good" : "ready", 0);
      return;
    }
    let raf = 0, previous = performance.now(), accumulator = 0, lastStats = 0, lastPerformance = 0;
    let averageWorkMs = 0;
    const frame = (now: number) => {
      const workStart = performance.now();
      // A resumed/backgrounded tab never tries to catch up minutes of physics.
      accumulator += Math.min(50, now - previous);
      previous = now;
      let steps = 0;
      const trailStart = trailRecorder.marks.length;
      const trailRevisionBefore = trailRecorder.revision;
      while (accumulator >= PHYSICS_STEP && canStepThisFrame(steps, performance.now() - workStart)) {
        physics.step();
        const jumps = dragId.current === null
          ? teleporter.advance(physics, propsRef.current.teleport, PHYSICS_STEP) : [];
        if (jumps.length) teleportCallback.current(jumps);
        trailRecorder.advance(physics, propsRef.current.trails, PHYSICS_STEP);
        accumulator -= PHYSICS_STEP;
        steps++;
      }
      const slowed = accumulator >= PHYSICS_STEP;
      if (slowed) accumulator = retainFrameRemainder(accumulator, PHYSICS_STEP);
      // Draw new trail paint once per displayed frame, not once per physics step.
      if (trailRecorder.revision !== trailRevisionBefore) paintTrails(0, true);
      else if (trailRecorder.marks.length > trailStart) paintTrails(trailStart);
      paintBodies();
      const workMs = performance.now() - workStart;
      averageWorkMs = averageWorkMs ? averageWorkMs * 0.85 + workMs * 0.15 : workMs;
      if (now - lastPerformance > 500) {
        const level = averageWorkMs > 24
          ? "struggling" : slowed || averageWorkMs > 12 ? "slow" : "good";
        performanceCallback.current(level, averageWorkMs);
        lastPerformance = now;
      }
      if (now - lastStats > 200) {
        statsCallback.current(physics.stats);
        lastStats = now;
      }
      raf = requestAnimationFrame(frame);
    };
    raf = requestAnimationFrame(frame);
    return () => cancelAnimationFrame(raf);
  }, [physics, physicsSettings.running, bodyStats.count, paintBodies, paintTrails, trailRecorder, teleporter]);

  const pointFromEvent = (event: PointerEvent<HTMLCanvasElement>) => {
    const rect = event.currentTarget.getBoundingClientRect();
    let x = (event.clientX - rect.left) / rect.width;
    let y = (event.clientY - rect.top) / rect.height;
    if (options.boundary === "toroidal") {
      x = wrap01(x);
      y = wrap01(y);
    } else {
      x = Math.max(0, Math.min(1, x));
      y = Math.max(0, Math.min(1, y));
    }
    return { x, y };
  };
  const nearestSource = (x: number, y: number) =>
    sources.reduce<{ id: number; distance: number } | null>((nearest, source) => {
      const dx = options.boundary === "toroidal" ? Math.min(Math.abs(x - source.x), 1 - Math.abs(x - source.x)) : Math.abs(x - source.x);
      const dy = options.boundary === "toroidal" ? Math.min(Math.abs(y - source.y), 1 - Math.abs(y - source.y)) : Math.abs(y - source.y);
      const distance = Math.hypot(dx * aspectScale(aspect), dy);
      return distance < (nearest?.distance ?? 0.055) ? { id: source.id, distance } : nearest;
    }, null);

  return (
    <div
      className="tf-canvas-wrap"
      data-tool={tool}
      style={{
        aspectRatio: aspect === "widescreen" ? "16 / 9" : "1",
        width: aspect === "widescreen" ? "100%" : "56.25%",
        marginInline: "auto",
      }}
    >
      <canvas
        ref={canvasRef}
        className="tf-canvas"
        tabIndex={0}
        role="application"
        aria-label="Interactive scalar potential field. Drag a source or select an add tool and tap to place one."
        onPointerDown={(event) => {
          if (activePointer.current !== null || !event.isPrimary || event.button !== 0) return;
          event.preventDefault();
          event.currentTarget.focus({ preventScroll: true });
          const point = pointFromEvent(event);
          if (connectionArmed) {
            const hit = physics.hit(point.x, point.y);
            if (hit) onConnectionPick(hit.shape.id);
            else onBodyStats(physics.stats);
            return;
          }
          const markerHit = options.showSourceMarkers ? nearestSource(point.x, point.y) : null;
          const hit = markerHit && (moveSources || !physicsSettings.lockField) ? markerHit : null;
          if (tool !== "select") {
            onAdd(point.x, point.y, tool);
            return;
          }
          if (placingBody) {
            onPlaceBody(point.x, point.y);
            return;
          }
          activePointer.current = event.pointerId;
          if (!selectionEnabled) {
            onSelect(null);
            const height = event.currentTarget.getBoundingClientRect().height;
            physics.pointer.start(point.x, point.y, 18 * physics.height / height,
              physics.width, physics.height, options.boundary === "toroidal");
            event.currentTarget.dataset.interaction = "bumper";
            event.currentTarget.setPointerCapture(event.pointerId);
            paintBodies();
            return;
          }
          if (hit) {
            physics.release();
            physics.selectedId = null;
            onSelect(hit.id);
            if (moveSources) {
              editBefore.current = onEditStart();
              dragId.current = hit.id;
              event.currentTarget.setPointerCapture(event.pointerId);
            }
          } else {
            if (!markerHit) onSelect(null);
            const before = onEditStart();
            draggingBody.current = physics.grab(point.x, point.y);
            if (draggingBody.current) editBefore.current = before;
            event.currentTarget.dataset.interaction = draggingBody.current ? "drag" : physics.pointer.point ? "bumper" : "none";
            event.currentTarget.setPointerCapture(event.pointerId);
            paintBodies();
          }
          onBodyChange();
        }}
        onPointerMove={(event) => {
          if (activePointer.current !== event.pointerId) return;
          const point = pointFromEvent(event);
          if (dragId.current !== null && moveSources) onMove(dragId.current, point.x, point.y);
          if (draggingBody.current) {
            physics.moveGrab(point.x, point.y);
            if (!physicsSettings.running) paintBodies();
          }
          if (physics.pointer.point) {
            physics.pointer.move(point.x, point.y, physics.width, physics.height, options.boundary === "toroidal");
            paintBodies();
          }
        }}
        onPointerUp={(event) => {
          if (activePointer.current !== event.pointerId) return;
          endInteraction();
          onBodyChange();
        }}
        onPointerCancel={(event) => {
          if (activePointer.current === event.pointerId) endInteraction();
        }}
        onLostPointerCapture={(event) => {
          if (activePointer.current === event.pointerId) endInteraction();
        }}
        onKeyDown={(event: KeyboardEvent<HTMLCanvasElement>) => {
          if (event.key === "Escape" && connectionArmed) {
            event.preventDefault();
            onCancelConnection();
            return;
          }
          if ((event.key === "Enter" || event.key === " ") && tool !== "select") {
            event.preventDefault();
            onAdd(0.5, 0.5, tool);
            return;
          }
          if ((event.key === "Delete" || event.key === "Backspace") && physics.selectedId !== null) {
            event.preventDefault();
            const before = onEditStart();
            physics.removeSelected();
            onEditEnd(before);
            onBodyChange();
            return;
          }
          if (!selectedId) return;
          const source = sources.find((entry) => entry.id === selectedId);
          if (!source) return;
          if (event.key === "Delete" || event.key === "Backspace") {
            event.preventDefault();
            onRemove(selectedId);
            return;
          }
          if (!moveSources) return;
          const step = event.shiftKey ? 0.05 : 0.01;
          const moves: Record<string, [number, number]> = {
            ArrowLeft: [-step, 0], ArrowRight: [step, 0],
            ArrowUp: [0, -step], ArrowDown: [0, step],
          };
          const move = moves[event.key];
          if (move) {
            event.preventDefault();
            const before = onEditStart();
            const x = source.x + move[0];
            const y = source.y + move[1];
            onMove(
              selectedId,
              options.boundary === "toroidal" ? wrap01(x) : Math.max(0, Math.min(1, x)),
              options.boundary === "toroidal" ? wrap01(y) : Math.max(0, Math.min(1, y)),
            );
            onEditEnd(before);
          }
        }}
      />
      <canvas ref={trailCanvasRef} className="tf-trail-canvas" style={{ visibility: trails.visible ? "visible" : "hidden" }} aria-hidden="true" />
      <canvas ref={bodyCanvasRef} className="tf-body-canvas" aria-hidden="true" />
      <div className="tf-canvas-hint">
        {connectionArmed ? pendingConnectionId === null ? "CONNECT: TAP FIRST OBJECT" : "CONNECT: TAP SECOND OBJECT"
          : tool !== "select" ? `TAP FIELD TO PLACE ${tool.toUpperCase()}` : placingBody ? "TAP FIELD TO PLACE SHAPES" : !selectionEnabled ? "SELECTION OFF · HOLD AND MOVE TO BUMP OBJECTS" : moveSources ? "DRAG SOURCES OR BODIES" : "SELECTION ON · DRAG OBJECTS OR LINKS"}
      </div>
    </div>
  );
}

function SourceCard({
  source,
  selected,
  onSelect,
  onChange,
  onDelete,
}: {
  source: FieldSource;
  selected: boolean;
  onSelect: () => void;
  onChange: (patch: Partial<FieldSource>) => void;
  onDelete: () => void;
}) {
  const kind = source.strength > 0.005 ? "attract" : source.strength < -0.005 ? "repel" : "neutral";
  return (
    <article
      className="tf-source"
      data-source-id={source.id}
      data-source-x={source.x}
      data-source-y={source.y}
      style={selected ? { borderColor: "#9bb7aa" } : undefined}
    >
      <div className="tf-source-top">
        <div className="tf-source-name">
          <span className={`tf-source-glyph ${kind}`}>{kind === "attract" ? "+" : kind === "repel" ? "−" : "·"}</span>
          <button className="tf-source-select" type="button" aria-pressed={selected} onClick={onSelect}>Source {String(source.id).padStart(2, "0")}</button>
        </div>
        <button className="tf-delete" type="button" onClick={(event) => { event.stopPropagation(); onDelete(); }} aria-label={`Delete source ${source.id}`} title="Delete source">×</button>
      </div>
      <div className="tf-slider-block">
        <div className="tf-slider-meta"><span>Strength · signed</span><strong>{source.strength === 0 ? "0.00 · neutral" : `${source.strength > 0 ? "+" : ""}${source.strength.toFixed(2)}`}</strong></div>
        <input className="tf-range strength" aria-label={`Source ${source.id} strength`} type="range" min="-1" max="1" step="0.01" value={source.strength} onChange={(event) => onChange({ strength: Number(event.target.value) })} />
        <div className="tf-strength-scale"><span>− repel</span><span>0 neutral</span><span>attract +</span></div>
      </div>
      <div className="tf-slider-block">
        <div className="tf-slider-meta"><span>Falloff scale</span><strong>{Math.round(source.radius * 100)}%</strong></div>
        <input className="tf-range" aria-label={`Source ${source.id} falloff scale`} type="range" min="0.08" max="0.48" step="0.01" value={source.radius} onChange={(event) => onChange({ radius: Number(event.target.value) })} />
      </div>
    </article>
  );
}

export default function FieldPlayground() {
  const [physics] = useState(() => new BodyPhysics());
  const [trailRecorder] = useState(() => new TrailRecorder());
  const [teleporter] = useState(() => new SourceTeleporter());
  const [teleport, setTeleport] = useState<TeleportOptions>({ ...TELEPORT_DEFAULTS });
  const [teleportStatus, setTeleportStatus] = useState("");
  const [physicsSettings, setPhysicsSettings] = useState<PhysicsSettings>({ ...DEFAULT_PHYSICS });
  const [selectionEnabled, setSelectionEnabled] = useState(true);
  const [clumpingSettings, setClumpingSettings] = useState<ClumpingSettings>({ ...DEFAULT_CLUMPING_SETTINGS });
  const [bodyKind, setBodyKind] = useState<BodySelection>("circle");
  const [universalBodyKind, setUniversalBodyKind] = useState<BodySelection>("circle");
  const [universalBodyKinds, setUniversalBodyKinds] = useState<BodySelection[]>(["circle"]);
  const [randomization, setRandomization] = useState<BodyRandomizationState>(() => structuredClone(DEFAULT_BODY_RANDOMIZATION));
  const [defaultOneReport, setDefaultOneReport] = useState<{
    attractorCount: number; baseColor: string; minWidth: number; maxWidth: number;
  } | null>(null);
  useEffect(() => {
    if (!defaultOneReport) return;
    const timeout = window.setTimeout(() => setDefaultOneReport(null), 1000);
    return () => window.clearTimeout(timeout);
  }, [defaultOneReport]);
  const [connectorMode, setConnectorMode] = useState<ConnectorMode>("strut");
  const [connectionArmed, setConnectionArmed] = useState(false);
  const [pendingConnectionId, setPendingConnectionId] = useState<number | null>(null);
  const [connectionStatus, setConnectionStatus] = useState("");
  const [placingBody, setPlacingBody] = useState(false);
  const [dispersalCount, setDispersalCount] = useState(8);
  const [dispersalStatus, setDispersalStatus] = useState("");
  const [packingStatus, setPackingStatus] = useState("");
  const [resizeWarning, setResizeWarning] = useState<{ scale: number; selectedId: number | null; overlaps: number } | null>(null);
  const [resizeStatus, setResizeStatus] = useState("");
  const [isSettlingResize, setIsSettlingResize] = useState(false);
  const [outlineFitCanResume, setOutlineFitCanResume] = useState(false);
  const outlineFitTargetRef = useRef<{ selectedId: number | null } | null>(null);
  const sizeGestureRef = useRef<{ before: PlaygroundScene; startScale: number; selectedId: number | null } | null>(null);
  const resizeBeforeRef = useRef<PlaygroundScene | null>(null);
  const resizeRunRef = useRef(0);
  const resizeWasRunningRef = useRef(false);
  const [isDispersing, setIsDispersing] = useState(false);
  const cancelDispersal = useRef(false);
  const [trails, setTrails] = useState<TrailOptions>({ ...TRAIL_DEFAULTS });
  const [trailRevision, setTrailRevision] = useState(0);
  const [showBodies, setShowBodies] = useState(true);
  const [selectedOnly, setSelectedOnly] = useState(false);
  const [showSceneObjects, setShowSceneObjects] = useState(true);
  const [showFieldAndGrid, setShowFieldAndGrid] = useState(true);
  const [performance, setPerformance] = useState<{ level: "ready" | "good" | "slow" | "struggling"; frameMs: number }>({ level: "ready", frameMs: 0 });
  const [bodyStats, setBodyStats] = useState<BodyStats>({
    count: 0, contacts: 0, seamContacts: 0, clumps: 0, formingClumps: 0, clumpedBodies: 0,
    clumpBuildFailures: 0, clumpBuildWarning: null,
  });
  const [bodyRevision, setBodyRevision] = useState(0);
  const [sources, setSources] = useState<FieldSource[]>(() => createRandomSources());
  const [sourcesExpanded, setSourcesExpanded] = useState(false);
  const [selectedId, setSelectedId] = useState<number | null>(1);
  const [sceneHistory] = useState(() => new SceneHistory());
  const [, setSceneHistoryRevision] = useState(0);
  const moveSources = !physicsSettings.lockField;
  const [attractorDispersalCount, setAttractorDispersalCount] = useState(8);
  const [repellerDispersalCount, setRepellerDispersalCount] = useState(8);
  const [tool, setTool] = useState<Tool>("select");
  const [boundary, setBoundary] = useState<FieldBoundary>("toroidal");
  const [aspect, setAspect] = useState<FieldAspect>("widescreen");
  const [visualOptions, setVisualOptions] = useState<FieldVisualOptions>({
    showBackgroundGrid: false,
    showDisplacedGrid: false,
    displacementPercent: 400,
    showRings: true,
    showSourceRings: false,
    showArrows: false,
    showArrowheads: false,
    showFlowLines: false,
    flowLineCount: 48,
    flowLineWidth: 1,
    flowLineLength: .8,
    showSourceMarkers: true,
    showGradient: false,
    ringCount: 8,
    fieldSensitivity: 100,
    sourceRingCount: 4,
    sourceRingOpacity: 45,
    overlayOpacity: 100,
    arrowLength: 7,
    arrowWidth: 1,
    arrowheadSize: 5,
    ringLineWidth: 1,
    gridSpacingPercent: 6,
    gridLineWidth: 0.65,
    colors: {
      attraction: "#4c8bac",
      repulsion: "#dc7745",
      neutral: "#52717a",
      arrows: "#f1f6e5",
      rings: "#7fd8dc",
      flowLines: "#eac888",
      grid: "#9bb7b4",
      background: "#10242e",
    },
  });
  const [exporting, setExporting] = useState(false);
  const [exportStatus, setExportStatus] = useState("");
  const nextId = useRef(sources.length + 1);
  const fieldCanvasRef = useRef<HTMLCanvasElement>(null);
  const options = useMemo<PlaygroundOptions>(() => ({ boundary, aspect, ...visualOptions }), [boundary, aspect, visualOptions]);
  const displayOptions = useMemo<PlaygroundOptions>(() => ({
    ...options,
    showGradient: options.showGradient && showFieldAndGrid,
    showBackgroundGrid: options.showBackgroundGrid && showFieldAndGrid,
    showDisplacedGrid: options.showDisplacedGrid && showFieldAndGrid,
    showRings: options.showRings && showFieldAndGrid,
    showSourceRings: options.showSourceRings && showFieldAndGrid,
    showFlowLines: options.showFlowLines && showFieldAndGrid,
    showArrows: options.showArrows && showFieldAndGrid,
    showArrowheads: options.showArrowheads && showFieldAndGrid,
    showSourceMarkers: options.showSourceMarkers && showSceneObjects && showFieldAndGrid,
  }), [options, showSceneObjects, showFieldAndGrid]);
  const captureScene = useCallback((includeTrails = false): PlaygroundScene => ({
    sources: sources.map(source => ({ ...source })),
    bodies: physics.snapshotScene(),
    aspect,
    boundary,
    selectedSourceId: selectedId,
    controls: structuredClone({
      physics: physicsSettings, trails, randomization, bodyKind, universalBodyKind, universalBodyKinds,
      showBodies, showSceneObjects, showFieldAndGrid, selectedOnly,
    }),
    ...(includeTrails ? { trailMarks: trailRecorder.snapshot() } : {}),
  }), [physics, sources, aspect, boundary, selectedId, physicsSettings, trails, randomization, bodyKind,
    universalBodyKind, universalBodyKinds, showBodies, showSceneObjects, showFieldAndGrid, selectedOnly, trailRecorder]);
  const commitSceneEdit = useCallback((before: PlaygroundScene, after: PlaygroundScene = captureScene()) => {
    sceneHistory.commit(before, after);
    setSceneHistoryRevision(value => value + 1);
  }, [captureScene, sceneHistory]);
  const finishSizeGesture = useCallback((requestedSize: number) => {
    const gesture = sizeGestureRef.current;
    sizeGestureRef.current = null;
    physics.setDeferRigidClumpRebuild(false);
    if (!gesture) return;
    /*
     * Packing prompt paused per user request. Previous overlap-warning behavior:
     *
     * if (requestedSize > gesture.startScale + 0.005 &&
     *     physics.countOverlappingPairs() > 0 &&
     *     !physics.settings.allowVisualOverlap) {
     *   resizeBeforeRef.current = gesture.before;
     *   resizeWasRunningRef.current = physics.settings.running;
     *   setResizeWarning({ scale: requestedSize, selectedId: gesture.selectedId, overlaps });
     * }
     *
     * Keep resizing free of collision scans and popup interruptions for now.
     */
    resizeBeforeRef.current = null;
    setResizeWarning(null);
    setResizeStatus("");
    commitSceneEdit(gesture.before);
    setBodyStats(physics.stats);
    setBodyRevision(value => value + 1);
  }, [commitSceneEdit, physics]);

  const acceptFuzzyResize = useCallback(() => {
    const before = resizeBeforeRef.current;
    setResizeWarning(null);
    setResizeStatus("Fuzzy Packing enabled; the larger visible size is kept.");
    const settings = { ...physics.settings, allowVisualOverlap: true, running: resizeWasRunningRef.current };
    physics.configure(settings, sources, boundary, aspect, visualOptions.fieldSensitivity);
    setPhysicsSettings(settings);
    if (before) {
      const after = captureScene();
      after.controls = { ...(after.controls ?? before.controls!), physics: settings };
      commitSceneEdit(before, after);
    }
    resizeBeforeRef.current = null;
    setBodyStats(physics.stats);
    setBodyRevision(value => value + 1);
  }, [aspect, boundary, captureScene, commitSceneEdit, physics, sources, visualOptions.fieldSensitivity]);

  const dismissResizeWarning = useCallback(() => {
    const before = resizeBeforeRef.current;
    setResizeWarning(null);
    setResizeStatus("");
    const settings = { ...physics.settings, running: resizeWasRunningRef.current };
    physics.configure(settings, sources, boundary, aspect, visualOptions.fieldSensitivity);
    setPhysicsSettings(settings);
    if (before) {
      const after = captureScene();
      after.controls = { ...(after.controls ?? before.controls!), physics: settings };
      commitSceneEdit(before, after);
    }
    resizeBeforeRef.current = null;
    setBodyStats(physics.stats);
    setBodyRevision(value => value + 1);
  }, [aspect, boundary, captureScene, commitSceneEdit, physics, sources, visualOptions.fieldSensitivity]);

  const cancelResizeSettle = useCallback(() => {
    resizeRunRef.current++;
    setIsSettlingResize(false);
    setResizeWarning(null);
    const settings = { ...physics.settings, running: resizeWasRunningRef.current };
    physics.configure(settings, sources, boundary, aspect, visualOptions.fieldSensitivity);
    setPhysicsSettings(settings);
    const before = resizeBeforeRef.current;
    if (before) {
      const after = captureScene();
      after.controls = { ...(after.controls ?? before.controls!), physics: settings };
      commitSceneEdit(before, after);
    }
    resizeBeforeRef.current = null;
    setResizeStatus("Search stopped; the current object positions and sizes were kept.");
  }, [aspect, boundary, captureScene, commitSceneEdit, physics, sources, visualOptions.fieldSensitivity]);

  const forceVisibleOutlinesApart = useCallback(async () => {
    const target = outlineFitTargetRef.current;
    if (!target) return;
    const before = resizeBeforeRef.current ?? captureScene();
    resizeBeforeRef.current = before;
    const runId = ++resizeRunRef.current;
    setOutlineFitCanResume(false);
    setIsSettlingResize(true);
    setResizeStatus("Pausing motion and checking the rendered outlines…");
    const paused = { ...physics.settings, running: false };
    physics.configure(paused, sources, boundary, aspect, visualOptions.fieldSensitivity);
    setPhysicsSettings(paused);

    const canvasHeight = document.querySelector<HTMLCanvasElement>(".tf-body-canvas")?.getBoundingClientRect().height ?? 560;
    const worldUnitsPerPixel = physics.height / Math.max(1, canvasHeight);
    const selected = target.selectedId === null
      ? null
      : physics.shapes.find(shape => shape.id === target.selectedId) ?? null;
    if (target.selectedId !== null && !selected) {
      const restore = { ...physics.settings, running: resizeWasRunningRef.current };
      physics.configure(restore, sources, boundary, aspect, visualOptions.fieldSensitivity);
      setPhysicsSettings(restore);
      setIsSettlingResize(false);
      setResizeStatus("The selected object no longer exists; no size was changed.");
      resizeBeforeRef.current = null;
      return;
    }
    const startingSize = selected
      ? selected.size / (selected.baseSize * selected.variationScale)
      : physics.settings.sizeScale;
    let result: Awaited<ReturnType<typeof findVisibleClearSize>>;
    try {
      result = await findVisibleClearSize({
        startingSize,
        minimumSize: 0.1,
        countOverlapsAt: size => physics.countVisibleOutlineOverlapsAt(size, target.selectedId, worldUnitsPerPixel),
        cancelled: () => resizeRunRef.current !== runId,
        onProgress: (size, overlapPairs, checks) => {
          setResizeStatus(`Checking rendered outlines · ${overlapPairs} overlapping pairs · ${Math.round(size * 100)}% · check ${checks}`);
        },
      });
    } catch (error) {
      if (resizeRunRef.current !== runId) return;
      const restore = { ...physics.settings, running: resizeWasRunningRef.current };
      physics.configure(restore, sources, boundary, aspect, visualOptions.fieldSensitivity);
      setPhysicsSettings(restore);
      setIsSettlingResize(false);
      setResizeStatus(`Could not verify the visible outlines: ${error instanceof Error ? error.message : String(error)}. No size was changed.`);
      resizeBeforeRef.current = null;
      return;
    }
    if (resizeRunRef.current !== runId) return;

    if (result.outcome !== "clear") {
      setIsSettlingResize(false);
      setResizeStatus(result.outcome === "no-clear-size"
        ? `The visible outlines still overlap at the 10% minimum (${result.overlapPairs} pairs). The arrangement stayed in place.`
        : "Outline check cancelled; the arrangement stayed in place.");
      setOutlineFitCanResume(resizeWasRunningRef.current);
      const after = captureScene();
      after.controls = { ...(after.controls ?? before.controls!), physics: { ...physics.settings, running: false } };
      commitSceneEdit(before, after);
      resizeBeforeRef.current = null;
      return;
    }

    let finalSize = result.size;
    const applyFinalSize = (size: number) => {
      if (selected) physics.setSelectedSizeScale(selected.id, size);
      else {
        const next = { ...physics.settings, running: false, sizeScale: size };
        physics.configure(next, sources, boundary, aspect, visualOptions.fieldSensitivity);
        setPhysicsSettings(next);
      }
    };
    applyFinalSize(finalSize);
    let finalOverlaps = physics.countVisibleOutlineOverlapsAt(finalSize, target.selectedId, worldUnitsPerPixel);
    let finalChecks = 0;
    while (finalOverlaps > 0 && finalSize > 0.1 && finalChecks < 80) {
      finalSize = Math.max(0.1, finalSize * 0.95);
      applyFinalSize(finalSize);
      finalOverlaps = physics.countVisibleOutlineOverlapsAt(finalSize, target.selectedId, worldUnitsPerPixel);
      finalChecks++;
    }
    setIsSettlingResize(false);
    setPhysicsSettings(current => ({ ...current, running: false }));
    if (finalOverlaps === 0) {
      const after = captureScene();
      after.controls = { ...(after.controls ?? before.controls!), physics: { ...physics.settings, running: false } };
      commitSceneEdit(before, after);
      setResizeStatus(`No visible outline overlaps at ${Math.round(finalSize * 100)}%. Motion is paused so the checked arrangement stays in place.`);
      setOutlineFitCanResume(resizeWasRunningRef.current);
    } else {
      setResizeStatus(`Visible outlines still overlap (${finalOverlaps} pairs) at the 10% minimum. The scene is paused for inspection.`);
    }
    resizeBeforeRef.current = null;
    setBodyStats(physics.stats);
    setBodyRevision(value => value + 1);
  }, [aspect, boundary, captureScene, commitSceneEdit, physics, sources, visualOptions.fieldSensitivity]);

  const startOutlineShrinkFromWarning = useCallback(() => {
    if (!resizeWarning) return;
    outlineFitTargetRef.current = { selectedId: resizeWarning.selectedId };
    setResizeWarning(null);
    setResizeStatus("");
    void forceVisibleOutlinesApart();
  }, [forceVisibleOutlinesApart, resizeWarning]);

  const resumeAfterOutlineFit = useCallback(() => {
    const settings = { ...physics.settings, running: true };
    physics.configure(settings, sources, boundary, aspect, visualOptions.fieldSensitivity);
    setPhysicsSettings(settings);
    setOutlineFitCanResume(false);
    setResizeStatus("Simulation resumed; moving objects can overlap again if their motion brings them together.");
  }, [aspect, boundary, physics, sources, visualOptions.fieldSensitivity]);
  const cancelConnection = () => {
    setConnectionArmed(false);
    setPendingConnectionId(null);
    setConnectionStatus("");
  };
  const pickConnectionEndpoint = (id: number) => {
    if (pendingConnectionId === null) {
      physics.selectedId = id;
      physics.selectedConnectorId = null;
      setPendingConnectionId(id);
      setConnectionStatus(`First object selected · ${physics.shapes.find(shape => shape.id === id)?.kind ?? "object"}. Tap a second object.`);
      refreshBodies();
      return;
    }
    if (pendingConnectionId === id) {
      setPendingConnectionId(null);
      setConnectionStatus("Choose two different objects.");
      return;
    }
    const before = captureScene();
    const connector = physics.connectBodies(pendingConnectionId, id, connectorMode);
    setPendingConnectionId(null);
    if (connector) {
      commitSceneEdit(before);
      setConnectionArmed(false);
      setConnectionStatus(connector.mode === "strut" ? "Rigid strut connected." : "Spring connected. Drag either end; turn Run on for stretch and bounce.");
    } else {
      setConnectionStatus("Those objects are already connected.");
    }
    refreshBodies();
  };
  const restoreScene = useCallback((snapshot: PlaygroundScene) => {
    teleporter.clear();
    cancelDispersal.current = true;
    setConnectionArmed(false);
    setPendingConnectionId(null);
    setConnectionStatus("");
    setDefaultOneReport(null);
    const previousSettings = snapshot.controls?.physics ?? physicsSettings;
    const paused = {
      ...previousSettings, running: false,
      objectLimit: snapshot.bodies.objectLimit ?? previousSettings.objectLimit,
      connectorScale: snapshot.bodies.connectorScale ?? previousSettings.connectorScale,
      solidConnectors: snapshot.bodies.solidConnectors ?? previousSettings.solidConnectors,
    };
    if (snapshot.controls) {
      const controls = structuredClone(snapshot.controls);
      setTrails(controls.trails);
      setRandomization(controls.randomization);
      setBodyKind(controls.bodyKind);
      setUniversalBodyKind(controls.universalBodyKind);
      setUniversalBodyKinds(controls.universalBodyKinds ?? [controls.universalBodyKind]);
      setShowBodies(controls.showBodies);
      setShowSceneObjects(controls.showSceneObjects);
      setShowFieldAndGrid(controls.showFieldAndGrid);
      setSelectedOnly(controls.selectedOnly ?? false);
    }
    if (snapshot.trailMarks) {
      trailRecorder.restore(snapshot.trailMarks);
      setTrailRevision(value => value + 1);
    }
    setPhysicsSettings(paused);
    physics.configure(paused, snapshot.sources, snapshot.boundary, snapshot.aspect, visualOptions.fieldSensitivity);
    physics.restoreScene(snapshot.bodies);
    setSources(snapshot.sources.map(source => ({ ...source })));
    setSelectedId(snapshot.selectedSourceId);
    setAspect(snapshot.aspect);
    setBoundary(snapshot.boundary);
    nextId.current = Math.max(0, ...snapshot.sources.map(source => source.id)) + 1;
    setTool("select");
    setPlacingBody(false);
    setBodyStats(physics.stats);
    setBodyRevision(value => value + 1);
    setSceneHistoryRevision(value => value + 1);
  }, [teleporter, physicsSettings, physics, visualOptions.fieldSensitivity, trailRecorder]);
  const undoScene = () => {
    const previous = sceneHistory.undo(captureScene(true));
    if (previous) restoreScene(previous);
    setSceneHistoryRevision(value => value + 1);
  };
  const redoScene = () => {
    const next = sceneHistory.redo(captureScene(true));
    if (next) restoreScene(next);
    setSceneHistoryRevision(value => value + 1);
  };
  const changeWorld = (nextAspect: FieldAspect, nextBoundary: FieldBoundary) => {
    const before = captureScene();
    commitSceneEdit(before, { ...before, aspect: nextAspect, boundary: nextBoundary });
    setAspect(nextAspect);
    setBoundary(nextBoundary);
  };

  useEffect(() => {
    physics.configure(physicsSettings, sources, boundary, aspect, visualOptions.fieldSensitivity);
    setBodyStats(physics.stats);
    setBodyRevision((value) => value + 1);
    if (trailRecorder.syncObjectColors(physics)) {
      setTrailRevision(value => value + 1);
    }
  }, [physics, physicsSettings, sources, boundary, aspect, trailRecorder, visualOptions.fieldSensitivity]);
  useEffect(() => {
    physics.configureClumping(clumpingSettings);
    setBodyStats(physics.stats);
  }, [physics, clumpingSettings]);
  useEffect(() => () => physics.dispose(), [physics]);
  const updateBodyStats = useCallback((stats: BodyStats) => {
    setBodyStats((old) => old.count === stats.count && old.contacts === stats.contacts
      && old.seamContacts === stats.seamContacts && old.clumps === stats.clumps
      && old.formingClumps === stats.formingClumps && old.clumpedBodies === stats.clumpedBodies
      && old.clumpBuildFailures === stats.clumpBuildFailures
      && old.clumpBuildWarning === stats.clumpBuildWarning ? old : stats);
  }, []);
  const patchClumping = (patch: Partial<ClumpingSettings>) =>
    setClumpingSettings(current => ({ ...current, ...patch }));
  const setClumpingMode = (mode: ClumpingMode) => patchClumping({ mode });
  const updatePerformance = useCallback((level: typeof performance.level, frameMs: number) => {
    setPerformance(current => current.level === level && Math.abs(current.frameMs - frameMs) < 2
      ? current : { level, frameMs });
  }, []);
  const patchTrails = (patch: Partial<TrailOptions>) => setTrails(current => ({ ...current, ...patch }));
  const patchTeleport = (patch: Partial<TeleportOptions>) => {
    teleporter.clear();
    setTeleport(current => ({ ...current, ...patch }));
    setTeleportStatus("");
  };
  const applyTeleports = useCallback((jumps: SourceJump[]) => {
    const byId = new Map(jumps.map(jump => [jump.id, jump]));
    // Update physics immediately so further substeps see the new source positions;
    // React then redraws field layers from precisely the same snapshot.
    const updated = physics.sources.map(source => {
      const jump = byId.get(source.id);
      return jump ? { ...source, x: jump.x, y: jump.y } : source;
    });
    physics.sources = updated;
    setSources(updated);
    setTeleportStatus(`Moved ${jumps.length} source${jumps.length === 1 ? "" : "s"}: ${jumps.map(jump =>
      `${jump.id} (${jump.reason === "settled" ? "settled bodies" : "repeller deflections"})`).join(", ")}.`);
  }, [physics]);
  const refreshBodies = () => {
    updateBodyStats(physics.stats);
    setBodyRevision((value) => value + 1);
  };
  const applyDefaultOne = () => {
    const before = captureScene(true);
    cancelDispersal.current = true;
    cancelConnection();
    teleporter.clear();
    setTeleportStatus("");
    setTool("select");
    setPlacingBody(false);
    setSelectedId(null);
    const preset = defaultOneSettings(physicsSettings, trails);
    // Apply the size limits and palette before creating/randomizing objects.
    setRandomization(preset.randomization);
    setPhysicsSettings(preset.physics);
    setTrails(preset.trails);
    setBodyKind("circle");
    setUniversalBodyKind("circle");
    setUniversalBodyKinds(["circle"]);
    setShowBodies(true);
    setShowSceneObjects(true);
    physics.configure(preset.physics, preset.sources, boundary, aspect, visualOptions.fieldSensitivity);
    populateDefaultOne(physics);
    setSources(preset.sources);
    nextId.current = preset.sources.length + 1;
    trailRecorder.clear();
    setTrailRevision(value => value + 1);
    setDispersalStatus("");
    const after = {
      ...captureScene(true), sources: preset.sources, selectedSourceId: null,
      controls: {
        physics: structuredClone(preset.physics), trails: { ...preset.trails },
        randomization: structuredClone(preset.randomization), bodyKind: "circle" as const,
        universalBodyKind: "circle" as const, universalBodyKinds: ["circle"] as BodyKind[],
        showBodies: true, showSceneObjects: true, showFieldAndGrid, selectedOnly,
      },
    };
    commitSceneEdit(before, after);
    setDefaultOneReport({
      attractorCount: preset.attractorCount, baseColor: preset.physics.universalColor,
      minWidth: preset.trails.minLineWidth, maxWidth: preset.trails.maxLineWidth,
    });
    refreshBodies();
  };
  const applyTibetanLove = () => {
    const before = captureScene(true);
    cancelDispersal.current = true;
    cancelConnection();
    teleporter.clear();
    setTeleportStatus("");
    setTool("select");
    setPlacingBody(false);
    setSelectedId(null);
    setSelectedOnly(false);
    setShowBodies(true);
    setShowSceneObjects(true);
    setShowFieldAndGrid(false);

    const preset = tibetanLoveSettings(physicsSettings);
    const nextRandomization = {
      ...randomization,
      randomizeShapes: false,
      allowedKinds: ["circle"] as BodyKind[],
    };
    setPhysicsSettings(preset);
    setRandomization(nextRandomization);
    setBodyKind("circle");
    setUniversalBodyKind("circle");
    setUniversalBodyKinds(["circle"]);
    physics.configure(preset, sources, boundary, aspect, visualOptions.fieldSensitivity);
    const result = physics.setObjectCount(184, ["circle"]);
    physics.applyUniversalVisualPreset();
    physics.deselectBody();
    setPackingStatus(result.placed < result.requested
      ? `Tibetan Love: ${result.placed} active · ${result.parked} set aside and recoverable.`
      : "");
    setDispersalStatus("");

    const after: PlaygroundScene = {
      ...captureScene(true),
      selectedSourceId: null,
      controls: {
        physics: structuredClone(preset),
        trails: { ...trails },
        randomization: structuredClone(nextRandomization),
        bodyKind: "circle",
        universalBodyKind: "circle",
        universalBodyKinds: ["circle"],
        showBodies: true,
        showSceneObjects: true,
        showFieldAndGrid: false,
        selectedOnly: false,
      },
    };
    commitSceneEdit(before, after);
    setBodyStats(physics.stats);
    setBodyRevision(value => value + 1);
  };
  const runCollisionDemo = () => {
    const before = captureScene();
    cancelDispersal.current = true;
    trailRecorder.clear();
    setTrailRevision(value => value + 1);
    setDispersalStatus("");
    const settings = { ...physicsSettings, running: true, fieldStrength: 0 };
    setPhysicsSettings(settings);
    setVisualOptions((current) => ({ ...current, fieldSensitivity: 0 }));
    physics.configure(settings, sources, boundary, aspect, 0);
    physics.demo();
    commitSceneEdit(before);
    setTool("select");
    setPlacingBody(false);
    setSelectedId(null);
    refreshBodies();
  };
  const updateAllBodyKinds = (kindsOrKind: readonly BodySelection[] | BodySelection) => {
    const kinds = Array.from(new Set(Array.isArray(kindsOrKind) ? kindsOrKind : [kindsOrKind]));
    if (!kinds.length) return;
    const kind = kinds[0];
    if (!physics.shapes.length) {
      setUniversalBodyKind(kind);
      setUniversalBodyKinds(kinds);
      setBodyKind(kind);
      setRandomization(current => ({ ...current, allowedKinds: kinds, randomizeShapes: kinds.length > 1 }));
      return;
    }
    const before = captureScene();
    physics.setAllShapesToKinds(kinds);
    setUniversalBodyKind(kind);
    setUniversalBodyKinds(kinds);
    setBodyKind(kind);
    const nextRandomization = { ...randomization, allowedKinds: kinds, randomizeShapes: kinds.length > 1 };
    setRandomization(nextRandomization);
    const after = captureScene();
    if (after.controls) after.controls = {
      ...after.controls, bodyKind: kind, universalBodyKind: kind,
      universalBodyKinds: kinds, randomization: nextRandomization,
    };
    commitSceneEdit(before, after);
    if (trailRecorder.syncObjectColors(physics)) setTrailRevision(value => value + 1);
    refreshBodies();
  };
  const randomizeExistingObjects = (options: ObjectRandomizationOptions) => {
    if (!physics.shapes.length || !options.kinds.length) return;
    const before = captureScene();
    const randomized = physics.randomizeExisting(options);
    commitSceneEdit(before);
    setDispersalStatus(`Randomized ${randomized} existing objects.`);
    if (trailRecorder.syncObjectColors(physics)) setTrailRevision(value => value + 1);
    refreshBodies();
  };
  const updateSelectedObjectColor = (color: string | null) => {
    if (physics.selectedId === null) return;
    const before = captureScene();
    if (!physics.setObjectColorOverride(physics.selectedId, color)) return;
    commitSceneEdit(before);
    if (trailRecorder.syncObjectColors(physics)) setTrailRevision(value => value + 1);
    refreshBodies();
  };
  const updateSelectedOnlyColor = (color: string | null) => {
    if (physics.selectedId === null) return;
    const before = captureScene();
    if (!physics.setSelectedColorOverride(physics.selectedId, color)) return;
    commitSceneEdit(before);
    if (trailRecorder.syncObjectColors(physics)) setTrailRevision(value => value + 1);
    refreshBodies();
  };
  const runDispersal = async (options: ObjectRandomizationOptions) => {
    if (isDispersing) return;
    const before = captureScene();
    cancelDispersal.current = false;
    setIsDispersing(true);
    setDispersalStatus("Adding objects in small batches…");
    try {
      const result = await physics.disperse(bodyKind, dispersalCount, {
        kinds: options.kinds,
        varySize: options.varySize,
        minimumSizePercent: options.minimumSizePercent,
        maximumSizePercent: options.maximumSizePercent,
        reduceCountToFit: options.reduceCountToFit,
        shouldCancel: () => cancelDispersal.current,
        onProgress: added => {
          if (added % 4 === 0) {
            setDispersalStatus(`Added ${added} of ${dispersalCount} requested…`);
            refreshBodies();
          }
        },
      });
      if (result.added > 0) commitSceneEdit(before);
      setDispersalStatus(`Added ${result.added} of ${result.requested} objects.${
        result.reason === "limit" ? ` Reached the ${physicsSettings.objectLimit}-object budget.`
          : result.reason === "space" ? " Could not find more clear collision space; try smaller objects, Fuzzy Packing, or a larger field."
            : result.reason === "cancelled" ? " Dispersal stopped."
              : result.reason === "no-shapes" ? " Select at least one shape to randomize."
              : ""
      }`);
    } catch (error) {
      setDispersalStatus(error instanceof Error ? `Dispersal stopped: ${error.message}` : "Dispersal stopped unexpectedly.");
    } finally {
      setIsDispersing(false);
      refreshBodies();
    }
  };

  const patchVisualOptions = (patch: Partial<FieldVisualOptions>) => {
    setVisualOptions((current) => ({
      ...current,
      ...patch,
      colors: patch.colors ? { ...current.colors, ...patch.colors } : current.colors,
    }));
  };

  const addSource = (x: number, y: number, type: Exclude<Tool, "select">) => {
    const before = captureScene();
    const source: FieldSource = { id: nextId.current++, x, y, strength: type === "attractor" ? 0.65 : -0.65, radius: 0.24 };
    const updated = [...sources, source];
    setSources(updated);
    setSelectedId(source.id);
    setTool("select");
    commitSceneEdit(before, { ...before, sources: updated, selectedSourceId: source.id });
  };
  const disperseSources = (type: Exclude<Tool, "select">, count: number) => {
    const before = captureScene();
    const strength = type === "attractor" ? 0.65 : -0.65;
    const additions = Array.from({ length: count }, () => ({
      id: nextId.current++,
      x: Math.random(),
      y: Math.random(),
      strength,
      radius: 0.24,
    }));
    const updated = [...sources, ...additions];
    setSources(updated);
    setSelectedId(additions[0]?.id ?? null);
    setTool("select");
    setPlacingBody(false);
    commitSceneEdit(before, { ...before, sources: updated, selectedSourceId: additions[0]?.id ?? null });
  };
  const updateSource = (id: number, patch: Partial<FieldSource>) =>
    setSources((current) => current.map((source) => source.id === id ? { ...source, ...patch } : source));
  const reset = () => {
    const before = captureScene();
    const freshSources = createRandomSources();
    setSources(freshSources);
    setSelectedId(1);
    setTool("select");
    nextId.current = freshSources.length + 1;
    setAspect("widescreen");
    commitSceneEdit(before, {
      ...before, sources: freshSources, selectedSourceId: 1, aspect: "widescreen",
    });
  };
  const clear = () => {
    const before = captureScene();
    setSources([]);
    setSelectedId(null);
    setTool("select");
    commitSceneEdit(before, { ...before, sources: [], selectedSourceId: null });
  };
  const saveJpeg = async () => {
    if (exporting) return;
    setExporting(true);
    setExportStatus("Preparing full-size JPEG…");
    try {
      const longEdge = 2048;
      const width = longEdge;
      const height = aspect === "widescreen" ? Math.round(longEdge * 9 / 16) : longEdge;
      const previewRect = fieldCanvasRef.current?.getBoundingClientRect();
      const styleScale = width / Math.max(1, previewRect?.width ?? 800);
      const exportCanvas = document.createElement("canvas");
      drawField(exportCanvas, sources, selectedId, displayOptions, {
        width,
        height,
        styleScale,
        fieldSteps: EXPORT_FIELD_STEPS,
      });
      const exportContext = exportCanvas.getContext("2d");
      if (exportContext) {
        if (trails.visible) drawTrailMarks(exportContext, physics, trailRecorder.marks, width, height, trails,
          width / Math.max(1, previewRect?.width ?? 800));
        if (showBodies && showSceneObjects) drawPhysics(exportContext, physics, width, height, false, false, styleScale);
      }
      const dimensions = `${width} × ${height}`;
      const result = await saveCanvasAs(
        exportCanvas,
        "Alexander Field",
        `alexander-field-${aspect === "widescreen" ? "hdtv" : "square"}-${width}x${height}-${Date.now()}.jpg`,
        "image/jpeg",
        1,
      );
      if (result.outcome === "shared") setExportStatus(`Shared ${dimensions} JPEG.`);
      else if (result.outcome === "downloaded") setExportStatus(`Downloaded ${dimensions} JPEG.`);
      else if (result.outcome === "cancelled") setExportStatus("Save cancelled.");
      else setExportStatus("Could not save the JPEG. Please try again.");
    } catch (error) {
      setExportStatus(error instanceof Error ? `JPEG export failed: ${error.message}` : "JPEG export failed.");
    } finally {
      setExporting(false);
    }
  };

  return (
    <main className="tf-playground">
      {resizeWarning && <aside className="tf-resize-warning" role="alertdialog"
        aria-modal="false" aria-labelledby="tf-resize-warning-title" aria-describedby="tf-resize-warning-description">
        <strong id="tf-resize-warning-title">Objects overlap at this size</strong>
        <p id="tf-resize-warning-description">
          {resizeWarning.overlaps} collision pairs at {Math.round(resizeWarning.scale * 100)}%. Keep this size with Fuzzy Packing, or shrink in place until the visible fills and outlines no longer overlap.
        </p>
        <small>The strict option pauses motion and changes size only. It does not spread, move, or remove objects. Fuzzy Packing keeps the current size.</small>
        <div>
          <button type="button" onClick={acceptFuzzyResize}>Yes, use Fuzzy Packing</button>
          <button type="button" onClick={startOutlineShrinkFromWarning}>Force outlines not to overlap</button>
          <button type="button" onClick={dismissResizeWarning}>Dismiss</button>
        </div>
      </aside>}
      {resizeStatus && <aside className="tf-resize-warning" role="status" aria-live="polite">
        <strong>{isSettlingResize ? "Checking visible outlines" : "Resize result"}</strong>
        <p>{resizeStatus}</p>
        {isSettlingResize
          ? <button type="button" onClick={cancelResizeSettle}>Stop search</button>
          : <>
            {outlineFitCanResume && <button type="button" onClick={resumeAfterOutlineFit}>Resume simulation</button>}
            <button type="button" onClick={() => setResizeStatus("")}>Dismiss</button>
          </>}
      </aside>}
      <div className="tf-shell">
        <header className="tf-topline">
          <Link
            href="/"
            className="tf-brand-link"
            aria-label="Return to AWL Creative Suite home"
            title="Return to the AWL Creative Suite home"
          >
            <div className="tf-brand"><span className="tf-brand-mark">AWL</span><span>AWL Creative Suite</span></div>
          </Link>
          <div className="tf-credit">
            <span>Thanks to <a href="https://github.com/liabru/matter-js" target="_blank" rel="noreferrer">Liam Brummitt and contributors</a> for Matter.js · <a href="https://github.com/liabru/matter-js/blob/master/LICENSE" target="_blank" rel="noreferrer">MIT License</a></span>
            <span>Alexander adapted by Alan LaBudde with Replit AI</span>
          </div>
        </header>
        <div className="tf-heading-row">
          <div>
            <div className="tf-eyebrow">Interactive laboratory · 2D periodic space</div>
            <h1 className="tf-title">Alexander</h1>
            <p className="tf-subtitle">Toroidal Physics Playground · Drag real rigid bodies through a field of attraction and repulsion.</p>
          </div>
          <div className="tf-status"><span className="tf-status-dot" />{physicsSettings.running ? "PHYSICS RUNNING" : "PHYSICS PAUSED"}</div>
        </div>

        <div className="tf-layout">
          <section className="tf-stage-card" aria-label="Field visualization">
            <div className="tf-stage-head">
              <span className="tf-stage-label">Potential surface · live sample</span>
              <div className="tf-stage-toggles">
                <div className="tf-quick-view-controls" role="group" aria-label="Quick view controls">
                  <button
                    type="button"
                    aria-label="Clear trails"
                    title="Clear all painted motion trails"
                    onClick={() => { trailRecorder.clear(); setTrailRevision(value => value + 1); }}
                  >
                    Clear trails
                  </button>
                  <button
                    className="tf-save-jpeg"
                    type="button"
                    aria-label="Save JPEG to Camera Roll"
                    title="Save full-quality JPEG to Camera Roll"
                    disabled={exporting}
                    onClick={saveJpeg}
                  >
                    {exporting ? "Saving…" : "Save JPEG"}
                  </button>
                  <button
                    type="button"
                    aria-label={showSceneObjects ? "Hide all objects" : "Show all objects"}
                    aria-pressed={!showSceneObjects}
                    title="Toggle bodies and source markers"
                    onClick={() => setShowSceneObjects(current => !current)}
                  >
                    {showSceneObjects ? "Hide objects" : "Show objects"}
                  </button>
                  <button
                    type="button"
                    className="tf-selection-toggle"
                    aria-label={`Selection ${selectionEnabled ? "On" : "Off"}`}
                    aria-pressed={selectionEnabled}
                    title={selectionEnabled
                      ? "Selection is on: press objects to drag or flick. Switch off to use the circular bumper."
                      : "Selection is off: hold and move anywhere to push objects with the circular bumper."}
                    onClick={() => {
                      setSelectionEnabled(value => !value);
                      physics.release();
                    }}
                  >
                    Selection {selectionEnabled ? "On" : "Off"}
                  </button>
                  <button
                    type="button"
                    aria-label={connectionArmed ? "Cancel object connection" : "Connect objects"}
                    aria-pressed={connectionArmed}
                    title="Tap two objects to connect them using the selected link type"
                    onClick={() => {
                      if (connectionArmed) cancelConnection();
                      else {
                        setTool("select");
                        setPlacingBody(false);
                        setConnectionStatus("");
                        setPendingConnectionId(null);
                        setConnectionArmed(true);
                      }
                    }}
                  >
                    {connectionArmed ? "Cancel link" : "Connect"}
                  </button>
                  <button
                    type="button"
                    aria-label={showFieldAndGrid ? "Hide field sources and grid" : "Show field sources and grid"}
                    aria-pressed={!showFieldAndGrid}
                    title="Toggle the field background, source markers, force visuals, and grids; bodies and trails stay visible"
                    onClick={() => setShowFieldAndGrid(current => !current)}
                  >
                    {showFieldAndGrid ? "Hide field + grid" : "Show field + grid"}
                  </button>
                  <button
                    type="button"
                    className="tf-freeze-toggle"
                    aria-label={physicsSettings.running ? "Freeze screen" : "Unfreeze screen"}
                    aria-pressed={!physicsSettings.running}
                    title="Freeze motion and trails, then display full opacity and directional coloring. Resume to return to the live view."
                    onClick={() => setPhysicsSettings(current => ({ ...current, running: !current.running }))}
                  >
                    {physicsSettings.running ? "Freeze & finalize" : "Resume"}
                  </button>
                  <label style={{ fontSize: 11, display: "flex", alignItems: "center", gap: 4 }}>
                    <input type="checkbox" aria-label="Fast live view"
                      checked={physicsSettings.fastLivePreview === true}
                      onChange={event => setPhysicsSettings(current => ({ ...current, fastLivePreview: event.target.checked }))} />
                    Fast live view
                  </label>
                </div>
                <div className="tf-history-controls" role="group" aria-label="Scene undo and redo">
                  <button type="button" aria-label="Undo" title="Undo last scene edit" disabled={!sceneHistory.canUndo} onClick={undoScene}>↶</button>
                  <button type="button" aria-label="Redo" title="Redo scene edit" disabled={!sceneHistory.canRedo} onClick={redoScene}>↷</button>
                </div>
                <div className="tf-boundary-toggle" role="group" aria-label="World shape">
                  <button type="button" aria-pressed={aspect === "square"} onClick={() => changeWorld("square", boundary)}>SQUARE</button>
                  <button type="button" aria-pressed={aspect === "widescreen"} onClick={() => changeWorld("widescreen", boundary)}>HDTV</button>
                </div>
                <div className="tf-boundary-toggle" role="group" aria-label="Display boundary">
                  <button type="button" aria-label="Apply Default 1" onClick={applyDefaultOne} disabled={isDispersing}>DEFAULT 1</button>
                  <button type="button" aria-pressed={boundary === "toroidal"} onClick={() => changeWorld(aspect, "toroidal")}>TOROIDAL</button>
                  <button type="button" aria-pressed={boundary === "walls"} onClick={() => changeWorld(aspect, "walls")}>WALLS</button>
                </div>
              </div>
            </div>
            <ClumpingControls
              settings={clumpingSettings}
              bodyCount={physics.shapes.length}
              clumps={bodyStats.clumps}
              formingClumps={bodyStats.formingClumps}
              clumpedBodies={bodyStats.clumpedBodies}
              clumpBuildFailures={bodyStats.clumpBuildFailures}
              clumpBuildWarning={bodyStats.clumpBuildWarning}
              onMode={setClumpingMode}
              onPatch={patchClumping}
            />
            {defaultOneReport && <DefaultOneHelp report={defaultOneReport} />}
            <FieldCanvas
              canvasRef={fieldCanvasRef}
              trailRecorder={trailRecorder}
              trailRevision={trailRevision}
              physics={physics}
              physicsSettings={physicsSettings}
              bodyStats={bodyStats}
              bodyRevision={bodyRevision}
               showBodies={showBodies && showSceneObjects}
              trails={trails}
              onPerformance={updatePerformance}
              teleport={teleport}
              teleporter={teleporter}
              onTeleport={applyTeleports}
              placingBody={placingBody}
              selectionEnabled={selectionEnabled}
              onBodyStats={updateBodyStats}
              onBodyChange={refreshBodies}
              connectionArmed={connectionArmed}
              pendingConnectionId={pendingConnectionId}
              onConnectionPick={pickConnectionEndpoint}
              onCancelConnection={cancelConnection}
              onPlaceBody={(x, y) => {
                const before = captureScene();
                physics.configure(physicsSettings, sources, boundary, aspect, visualOptions.fieldSensitivity);
                const selectedShapeKind = physics.shapes.find(shape => shape.id === physics.selectedId)?.kind ?? bodyKind;
                const addedKind = physics.kindForNextObject(selectedOnly ? [selectedShapeKind] : universalBodyKinds);
                const added = physics.add(addedKind, x, y);
                if (added) commitSceneEdit(before);
                setDispersalStatus(added ? ""
                  : physics.shapes.length >= physicsSettings.objectLimit
                    ? `Object budget reached (${physicsSettings.objectLimit}).`
                    : physicsSettings.packingMode === "fit-aware"
                      ? "No clear space at that position. Tap an open area or use the object budget to try placement elsewhere."
                      : `Object budget reached (${physicsSettings.objectLimit}).`);
                setSelectedId(null);
                refreshBodies();
              }}
              sources={sources}
              selectedId={selectedId}
              moveSources={moveSources}
               options={displayOptions}
              aspect={aspect}
              tool={tool}
              onAdd={addSource}
              onSelect={setSelectedId}
              onMove={(id, x, y) => updateSource(id, { x, y })}
              onRemove={(id) => {
                const before = captureScene();
                const updated = sources.filter((entry) => entry.id !== id);
                setSources(updated);
                if (selectedId === id) setSelectedId(null);
                commitSceneEdit(before, {
                  ...before, sources: updated,
                  selectedSourceId: selectedId === id ? null : selectedId,
                });
              }}
              onEditStart={captureScene}
              onEditEnd={commitSceneEdit}
            />
            <div className="tf-legend" aria-label="Potential legend">
              <span className="tf-legend-item"><i className="tf-swatch attract" />Attraction · low −V</span>
              <span className="tf-legend-item"><i className="tf-swatch repel" />Repulsion · high +V</span>
              <span className="tf-legend-item"><i className="tf-swatch neutral" />Neutral · 0</span>
              <span style={{ marginLeft: "auto" }} role="status" aria-label="Body collision statistics">
                {bodyStats.count} BODIES · {physics.connectors.length} LINKS · {bodyStats.contacts} CONTACTS · {bodyStats.seamContacts} ACROSS SEAMS
              </span>
            </div>
          </section>

          <aside className="tf-panel">
            <nav className="tf-menu-jump" aria-label="Menu sections">
              <label className="tf-menu-preset">
                <span>Presets</span>
                <select aria-label="Presets" value="" onChange={event => {
                  if (event.currentTarget.value === "tibetan-love") applyTibetanLove();
                }}>
                  <option value="">Choose a preset</option>
                  <option value="tibetan-love">Tibetan Love</option>
                </select>
              </label>
              <span className="tf-menu-jump-label">Jump to</span>
              <div className="tf-menu-jump-list">
                <a href="#tf-menu-objects" data-category="objects" onClick={(event) => {
                  event.preventDefault();
                  const target = document.getElementById("tf-menu-objects");
                  target?.scrollIntoView({ behavior: "smooth", block: "start" });
                  target?.focus({ preventScroll: true });
                }}>Objects &amp; size</a>
                <a href="#tf-menu-appearance" data-category="appearance" onClick={(event) => {
                  event.preventDefault();
                  const target = document.getElementById("tf-menu-appearance");
                  target?.scrollIntoView({ behavior: "smooth", block: "start" });
                  target?.focus({ preventScroll: true });
                }}>Object appearance</a>
                <a href="#tf-menu-motion" data-category="motion" onClick={(event) => {
                  event.preventDefault();
                  const target = document.getElementById("tf-menu-motion");
                  target?.scrollIntoView({ behavior: "smooth", block: "start" });
                  target?.focus({ preventScroll: true });
                }}>Motion &amp; interaction</a>
                <a href="#tf-menu-sources" data-category="sources" onClick={(event) => {
                  event.preventDefault();
                  const target = document.getElementById("tf-menu-sources");
                  target?.scrollIntoView({ behavior: "smooth", block: "start" });
                  target?.focus({ preventScroll: true });
                }}>Field sources</a>
                <a href="#tf-menu-graphics" data-category="graphics" onClick={(event) => {
                  event.preventDefault();
                  const target = document.getElementById("tf-menu-graphics");
                  target?.scrollIntoView({ behavior: "smooth", block: "start" });
                  target?.focus({ preventScroll: true });
                }}>Field graphics</a>
                <a href="#tf-menu-trails" data-category="trails" onClick={(event) => {
                  event.preventDefault();
                  const target = document.getElementById("tf-menu-trails");
                  target?.scrollIntoView({ behavior: "smooth", block: "start" });
                  target?.focus({ preventScroll: true });
                }}>Trails</a>
              </div>
            </nav>
            <BodyControls
              settings={physicsSettings}
              randomization={randomization}
              selectedOnly={selectedOnly}
              onSelectedOnly={setSelectedOnly}
              onApplySelected={() => {
                const id = physics.selectedId;
                const shape = physics.shapes.find(item => item.id === id);
                if (id === null || !shape) return;
                const before = captureScene();
                const objectGravity = shape.objectGravityOverride ?? physicsSettings.universalObjectGravity;
                physics.setSelectedObjectGravity(id, objectGravity);
                physics.deselectBody();
                commitSceneEdit(before);
                refreshBodies();
              }}
              onConvertSelectedToBezier={() => {
                const id = physics.selectedId;
                if (id === null) return;
                const before = captureScene();
                if (physics.setSelectedCurveSettings(id, { ...DEFAULT_SWISS_CROSS_CURVE })) {
                  commitSceneEdit(before);
                  refreshBodies();
                }
              }}
              onConvertKindToBezier={(kind) => {
                const before = captureScene();
                let shape = physics.shapes.find(item => item.id === physics.selectedId);
                if (!shape) shape = physics.add(kind, .5, .5, undefined, 1, undefined, { skipFitCheck: true }) ?? physics.shapes[0];
                if (!shape) return;
                physics.setSelectedShapeKind(shape.id, kind);
                physics.selectedId = shape.id;
                physics.setSelectedCurveSettings(shape.id, shape.curveSettings ?? { ...DEFAULT_SWISS_CROSS_CURVE });
                commitSceneEdit(before);
                refreshBodies();
              }}
              onSelectedCurveSettings={(curveSettings) => {
                const id = physics.selectedId;
                if (id === null) return;
                const before = captureScene();
                if (physics.setSelectedCurveSettings(id, curveSettings)) {
                  commitSceneEdit(before);
                  refreshBodies();
                }
              }}
              onRandomizationPatch={patch => setRandomization(current => ({ ...current, ...patch }))}
              onSizeGestureEnd={finishSizeGesture}
              onPatch={(patch) => {
                if (patch.sizeScale !== undefined) {
                  if (!sizeGestureRef.current) {
                    const targetId = selectedOnly ? physics.selectedId : null;
                    const target = targetId === null ? null : physics.shapes.find(shape => shape.id === targetId);
                    setResizeStatus("");
                    setOutlineFitCanResume(false);
                    physics.setDeferRigidClumpRebuild(true);
                    sizeGestureRef.current = {
                      before: captureScene(),
                      startScale: target ? target.size / (target.baseSize * target.variationScale) : physicsSettings.sizeScale,
                      selectedId: targetId,
                    };
                  }
                }
                if (patch.packingMode !== undefined || patch.rotationConstraints !== undefined) {
                  const before = captureScene();
                  const settings = { ...physicsSettings, ...patch };
                  physics.configure(settings, sources, boundary, aspect, visualOptions.fieldSensitivity);
                  setPhysicsSettings(settings);
                  const after = captureScene();
                  after.controls = { ...(after.controls ?? before.controls!), physics: settings };
                  commitSceneEdit(before, after);
                  if (patch.packingMode === "fit-aware") {
                    const overlaps = physics.countOverlappingPairs();
                    setPackingStatus(overlaps
                      ? `${overlaps} existing object pairs overlap. They were left in place; new placements will avoid them.`
                      : "No current object overlaps detected.");
                  } else if (patch.packingMode === "old") {
                    setPackingStatus("Old method restored. Existing positions and trails were left unchanged.");
                  }
                  refreshBodies();
                  return;
                }
                const scopedKeys = [
                  "sizeScale", "weightScale", "objectOpacity", "directionRandomization",
                  "bodyOutlineWidth", "bodyOutlineColor", "headingMarkerWidth", "headingMarkerColor", "showHeadingMarkers",
                  "universalObjectGravity",
                ] as const;
                const hasScopedSetting = scopedKeys.some(key => patch[key] !== undefined);
                if (selectedOnly && hasScopedSetting && physics.selectedId !== null) {
                  const before = captureScene();
                  const id = physics.selectedId;
                  if (patch.sizeScale !== undefined) physics.setSelectedSizeScale(id, patch.sizeScale);
                  if (patch.weightScale !== undefined) physics.setSelectedWeightScale(id, patch.weightScale);
                  if (patch.objectOpacity !== undefined) physics.setSelectedOpacity(id, patch.objectOpacity);
                  if (patch.directionRandomization !== undefined) {
                    physics.setSelectedDirectionRandomization(id, patch.directionRandomization);
                  }
                  if (patch.universalObjectGravity !== undefined) {
                    physics.setSelectedObjectGravity(id, patch.universalObjectGravity);
                  }
                  const selectedStylePatch = {
                    ...(patch.bodyOutlineWidth !== undefined ? { bodyOutlineWidth: patch.bodyOutlineWidth } : {}),
                    ...(patch.bodyOutlineColor !== undefined ? { bodyOutlineColor: patch.bodyOutlineColor } : {}),
                    ...(patch.headingMarkerWidth !== undefined ? { headingMarkerWidth: patch.headingMarkerWidth } : {}),
                    ...(patch.headingMarkerColor !== undefined ? { headingMarkerColor: patch.headingMarkerColor } : {}),
                    ...(patch.showHeadingMarkers !== undefined ? { showHeadingMarkers: patch.showHeadingMarkers } : {}),
                  };
                  if (Object.keys(selectedStylePatch).length) physics.setSelectedObjectStyle(id, selectedStylePatch);
                  commitSceneEdit(before);
                  refreshBodies();
                  const remaining = { ...patch };
                  for (const key of scopedKeys) delete remaining[key];
                  if (Object.keys(remaining).length === 0) return;
                  patch = remaining;
                }
                if (patch.solidConnectors !== undefined) {
                  const before = captureScene();
                  const settings = { ...physicsSettings, ...patch };
                  physics.configure(settings, sources, boundary, aspect, visualOptions.fieldSensitivity);
                  setPhysicsSettings(settings);
                  commitSceneEdit(before);
                  refreshBodies();
                  return;
                }
                if (patch.objectLimit !== undefined) {
                  cancelDispersal.current = true;
                  const result = physics.setObjectCount(patch.objectLimit, universalBodyKinds);
                  setPackingStatus(result.placed < result.requested
                    ? `Fit-aware mode: placed ${result.placed} of ${result.requested}; ${result.parked} remain set aside and recoverable.`
                    : "");
                  setDispersalStatus("");
                  refreshBodies();
                }
                setPhysicsSettings((old) => ({ ...old, ...patch }));
              }}
              onDistributeRotationAngles={() => {
                const before = captureScene();
                physics.distributeRotationAngles();
                commitSceneEdit(before);
                refreshBodies();
              }}
              universalKind={universalBodyKind}
              universalKinds={universalBodyKinds}
              onUniversalKind={(kind) => {
                if (selectedOnly && physics.selectedId !== null) {
                  const before = captureScene();
                  if (physics.setSelectedShapeKind(physics.selectedId, kind)) {
                    commitSceneEdit(before);
                    if (trailRecorder.syncObjectColors(physics)) setTrailRevision(value => value + 1);
                    refreshBodies();
                  }
                  return;
                }
                updateAllBodyKinds(kind);
              }}
              onUniversalKinds={(kinds) => updateAllBodyKinds(kinds)}
              onRandomizeExisting={randomizeExistingObjects}
              selectedBody={(() => {
                const shape = physics.shapes.find(item => item.id === physics.selectedId);
                return shape ? {
                  kind: shape.kind, baseColor: shape.assignedColor, colorOverride: shape.colorOverride,
                  color: shape.color, selectedColorOverride: shape.selectedColorOverride,
                  sizeScalePercent: Math.round(shape.size / (shape.baseSize * shape.variationScale) * 100),
                  weightScalePercent: Math.round(shape.master.density / shape.baseDensity * 100),
                  opacity: shape.opacityOverride ?? physicsSettings.objectOpacity,
                  directionRandomization: Math.round(shape.directionLevel),
                  outlineWidth: shape.outlineWidthOverride ?? physicsSettings.bodyOutlineWidth,
                  outlineColor: shape.outlineColorOverride ?? physicsSettings.bodyOutlineColor,
                  headingWidth: shape.headingWidthOverride ?? physicsSettings.headingMarkerWidth,
                  headingColor: shape.headingColorOverride ?? physicsSettings.headingMarkerColor,
                  showHeading: shape.showHeadingOverride ?? physicsSettings.showHeadingMarkers,
                  objectGravityPercent: shape.objectGravityOverride ?? physicsSettings.universalObjectGravity,
                   curveSettings: shape.curveSettings ? { ...shape.curveSettings } : null,
                } : null;
              })()}
              onSelectedOnlyColor={updateSelectedOnlyColor}
              onSelectedBodyColor={updateSelectedObjectColor}
              placing={placingBody}
              onPlace={() => {
                setPlacingBody((value) => !value);
                setTool("select");
                setConnectionArmed(false);
                setPendingConnectionId(null);
              }}
              onClear={() => {
                const before = captureScene();
                cancelDispersal.current = true;
                physics.clear();
                commitSceneEdit(before);
                setDispersalStatus("");
                refreshBodies();
              }}
              onDemo={runCollisionDemo}
              onStep={() => {
                setPhysicsSettings((old) => ({ ...old, running: false }));
                physics.step();
                refreshBodies();
              }}
              bodyCount={bodyStats.count}
              parkedCount={physics.parkedCount}
              packingStatus={packingStatus}
              onCheckPacking={() => {
                const overlaps = physics.countOverlappingPairs();
                setPackingStatus(overlaps
                  ? `${overlaps} overlapping object pairs detected using the current collision outlines.`
                  : "No overlapping object pairs detected.");
              }}
              dispersalCount={dispersalCount}
              onDispersalCount={setDispersalCount}
              onDisperse={runDispersal}
              dispersalStatus={dispersalStatus}
              isDispersing={isDispersing}
              onCancelDisperse={() => { cancelDispersal.current = true; }}
              showBodies={showBodies}
              onShowBodies={setShowBodies}
              performanceLevel={performance.level}
              performanceMessage={performance.level === "ready"
                ? "Ready · add objects to see live performance."
                : performance.level === "good"
                  ? `Keeping up · ${performance.frameMs.toFixed(1)} ms/frame.${physicsSettings.fastLivePreview === true && physicsSettings.running ? " Fast live view simplifies body opacity and directional coloring; Freeze & finalize or JPEG uses full appearance." : ""}`
                  : performance.level === "slow"
                    ? `Simulation time slows to keep controls responsive · ${performance.frameMs.toFixed(1)} ms/frame. Sizes and object count stay unchanged.`
                    : `Heavy collision load · ${performance.frameMs.toFixed(1)} ms/frame. Simulation time slows rather than catching up. Freeze & finalize shows full appearance; nothing is removed.`}
              trails={trails}
              onTrailPatch={patchTrails}
              onClearTrails={() => { trailRecorder.clear(); setTrailRevision(value => value + 1); }}
              connectorMode={connectorMode}
              onConnectorMode={setConnectorMode}
              connectionArmed={connectionArmed}
              pendingConnectionId={pendingConnectionId}
              connectionStatus={connectionStatus}
              onToggleConnection={() => {
                if (connectionArmed) cancelConnection();
                else {
                  setTool("select");
                  setPlacingBody(false);
                  setConnectionStatus("");
                  setPendingConnectionId(null);
                  setConnectionArmed(true);
                }
              }}
              onCancelConnection={cancelConnection}
              selectedConnector={physics.connectors.find(connector => connector.id === physics.selectedConnectorId) ?? null}
              connectedBodyCount={(() => {
                const selectedLink = physics.connectors.find(connector => connector.id === physics.selectedConnectorId);
                const rootId = physics.selectedId ?? selectedLink?.bodyAId ?? null;
                return rootId === null ? 0 : physics.connectedShapes(rootId).length;
              })()}
              onEditConnector={(id, patch) => {
                const before = captureScene();
                if (physics.updateConnector(id, patch)) {
                  commitSceneEdit(before);
                  refreshBodies();
                }
              }}
              onRemoveConnector={(id) => {
                const before = captureScene();
                if (physics.removeConnector(id)) {
                  commitSceneEdit(before);
                  refreshBodies();
                }
              }}
            />
            <button className="tf-action tf-delete-body" type="button" disabled={physics.selectedId === null || physics.selectedConnectorId !== null} onClick={() => {
              const before = captureScene();
              physics.removeSelected();
              commitSceneEdit(before);
              refreshBodies();
            }}>Delete selected body</button>
            <div className="tf-source-category category-sources">
            <h3 className="tf-menu-category category-sources" id="tf-menu-sources" tabIndex={-1}>Field sources</h3>
            <button
              className="tf-source-disclosure"
              type="button"
              aria-expanded={sourcesExpanded}
              aria-controls="tf-source-list"
              onClick={() => setSourcesExpanded((open) => !open)}
            >
              <span className="tf-panel-title">Field sources</span>
              <span className="tf-count">{sources.length} total</span>
              <span className="tf-source-disclosure-icon" aria-hidden="true">{sourcesExpanded ? "−" : "+"}</span>
            </button>
            <div className="tf-source-influence-toggles" role="group" aria-label="Field source influence">
              <label className="tf-slider-meta" htmlFor="tf-universal-field-strength">
                <span>Universal field-point strength</span>
                <strong>{Math.round(physicsSettings.fieldStrength * 100)}%</strong>
              </label>
              <input
                id="tf-universal-field-strength"
                className="tf-range strength"
                type="range"
                min="0"
                max="400"
                step="1"
                value={Math.round(physicsSettings.fieldStrength * 100)}
                aria-label="Universal field-point strength"
                onChange={event => setPhysicsSettings(current => ({
                  ...current, fieldStrength: Number(event.currentTarget.value) / 100,
                }))}
              />
              <p className="tf-source-move-note">Scales the push or pull from every fixed field point without changing its individual setting. 100% preserves current strength; field sensitivity controls local detail separately.</p>
              <label className="tf-check">
                <input
                  type="checkbox"
                  aria-label="Attractors influence objects"
                  checked={physicsSettings.attractorsEnabled}
                  onChange={event => {
                    const checked = event.currentTarget.checked;
                    setPhysicsSettings(current => ({ ...current, attractorsEnabled: checked }));
                  }}
                />
                <span>Attractors influence objects</span>
              </label>
              <label className="tf-check">
                <input
                  type="checkbox"
                  aria-label="Repellers influence objects"
                  checked={physicsSettings.repellersEnabled}
                  onChange={event => {
                    const checked = event.currentTarget.checked;
                    setPhysicsSettings(current => ({ ...current, repellersEnabled: checked }));
                  }}
                />
                <span>Repellers influence objects</span>
              </label>
              <p className="tf-source-move-note">Turn both off to let objects move and collide without field forces. Their visual markers and field graphics are unchanged.</p>
            </div>
            <button
              className="tf-tool tf-source-move-toggle"
              type="button"
              aria-pressed={moveSources}
              onClick={() => {
                setPhysicsSettings(current => ({ ...current, lockField: !current.lockField }));
                setTool("select");
                setPlacingBody(false);
              }}
            >
              <span className={`tf-source-toggle-light${moveSources ? " is-on" : ""}`} aria-hidden="true" />
              Move field sources · {moveSources ? "On" : "Off"}
            </button>
            <p className="tf-source-move-note">
              {moveSources
                ? "Drag source markers to move them. Turn this off to lock source positions while you drag bodies."
                : "Source positions are locked; you can still select cards and adjust their strength and range."}
            </p>
            <TeleportControls options={teleport} onPatch={patchTeleport} status={teleportStatus} />
            <div className="tf-source-dispersal">
              <div className="tf-source-scatter-control">
                <label className="tf-slider-meta" htmlFor="tf-attractor-count">
                  <span>Random attractors to add</span><strong>{attractorDispersalCount}</strong>
                </label>
                <input id="tf-attractor-count" className="tf-range" type="range" min="1" max="50" step="1" value={attractorDispersalCount} aria-label="Random attractors to add" onChange={(event) => setAttractorDispersalCount(Number(event.target.value))} />
                <button className="tf-tool" type="button" aria-label="Randomly place attractors" onClick={() => disperseSources("attractor", attractorDispersalCount)}>
                  <span className="tf-tool-symbol attract">+</span>Randomly place attractors
                </button>
              </div>
              <div className="tf-source-scatter-control">
                <label className="tf-slider-meta" htmlFor="tf-repeller-count">
                  <span>Random repellers to add</span><strong>{repellerDispersalCount}</strong>
                </label>
                <input id="tf-repeller-count" className="tf-range strength" type="range" min="1" max="50" step="1" value={repellerDispersalCount} aria-label="Random repellers to add" onChange={(event) => setRepellerDispersalCount(Number(event.target.value))} />
                <button className="tf-tool" type="button" aria-label="Randomly place repellers" onClick={() => disperseSources("repeller", repellerDispersalCount)}>
                  <span className="tf-tool-symbol repel">−</span>Randomly place repellers
                </button>
              </div>
            </div>
            <div className="tf-tool-row">
              <button className="tf-tool" type="button" aria-pressed={tool === "attractor"} onClick={() => { setConnectionArmed(false); setPendingConnectionId(null); setTool(tool === "attractor" ? "select" : "attractor"); setPlacingBody(false); }}><span className="tf-tool-symbol attract">+</span>Add attractor</button>
              <button className="tf-tool" type="button" aria-pressed={tool === "repeller"} onClick={() => { setConnectionArmed(false); setPendingConnectionId(null); setTool(tool === "repeller" ? "select" : "repeller"); setPlacingBody(false); }}><span className="tf-tool-symbol repel">−</span>Add repeller</button>
            </div>
            <p className="tf-help">{tool === "select" ? `Choose a source card to tune, ${moveSources ? "drag its marker to move it, or drag a body." : "source markers are locked, but bodies remain draggable."} Add tools place one source on the next tap.` : `Tap anywhere in the field to place an ${tool}.`}</p>
            <div className="tf-source-list" id="tf-source-list" hidden={!sourcesExpanded}>
              {sources.length ? sources.map((source) => (
                <SourceCard
                  key={source.id}
                  source={source}
                  selected={selectedId === source.id}
                  onSelect={() => setSelectedId(source.id)}
                  onChange={(patch) => updateSource(source.id, patch)}
                  onDelete={() => {
                    setSources((current) => current.filter((entry) => entry.id !== source.id));
                    if (selectedId === source.id) setSelectedId(null);
                  }}
                />
              )) : <div className="tf-empty">The field is quiet. Use random dispersal, or select an add tool and tap the canvas.</div>}
            </div>
            <button className="tf-action tf-source-clear" type="button" onClick={clear} disabled={sources.length === 0}>Clear all attractors and repellers</button>
            </div>

            <h3 className="tf-menu-category category-graphics tf-graphics-category" id="tf-menu-graphics" tabIndex={-1}>Field graphics</h3>
            <FieldVisualControls options={visualOptions} onPatch={patchVisualOptions} />
            <div className="tf-actions">
              <button className="tf-action" type="button" onClick={reset}>Reset example</button>
              <button className="tf-action tf-save-action" type="button" onClick={saveJpeg} disabled={exporting}>
                {exporting ? "Preparing JPEG…" : `Save JPEG · 2048 × ${aspect === "widescreen" ? 1152 : 2048}`}
              </button>
            </div>
            <p className="tf-export-note" role="status" aria-live="polite">
              {exportStatus || "Full-size 2048px long edge · JPEG 100% · share to Camera Roll on iPad"}
            </p>
            <div className="tf-footnote"><span className="tf-footnote-mark">i</span><span>Matter.js handles every body contact, including dynamic periodic copies at opposite edges. Concave objects use poly-decomp. Set the object budget up to 200; live performance feedback warns when the simulation slows. Motion speed is limited to reduce tunnelling.</span></div>
          </aside>
        </div>
        <footer className="tf-footer"><span>MATTER.JS + POLY-DECOMP · FIXED 120Hz SIMULATION</span><span>PERIODIC BODY IMAGES · SHARED FIELD FORCES</span></footer>
      </div>
    </main>
  );
}
