import { useCallback } from 'react';
import { MoonObject, GravNode } from './types';
import { pickGRInterval, computeRakeOffsets, drawStampShape } from './stampUtils';
import type { BrushShape } from './stampUtils';
import { getComplementaryColor, getTertiaryColor, adjustColorBrightness, interpolateColor } from './colorUtils';
import { applyDrawCtx, resetDrawCtx } from './torusDrawing';
import { getGhostOffsets } from './torusWrap';
import { drawEnsoBrush, type EnsoStroke } from './ensoBrush';
import { createStreamingMotionStroke, unwrapMotionCoordinate, type MotionSpeedRange } from './motionEnso';

// ── Refs needed for gravity physics ──────────────────────────────────────────
export interface GravityPenRefs {
  moonsRef: React.MutableRefObject<MoonObject[]>;
  gravNodesRef: React.MutableRefObject<GravNode[]>;
  gravGRef: React.MutableRefObject<number>;
  gravMoonMassLogRef: React.MutableRefObject<number>;
  globalMoonMassActiveRef: React.MutableRefObject<boolean>;
  globalMoonMassValueRef: React.MutableRefObject<number>;
  gravMaxSpeedRef: React.MutableRefObject<number>;
  gravMinDistRef: React.MutableRefObject<number>;
  // Canvas refs
  canvasRef: React.MutableRefObject<HTMLCanvasElement | null>;
  exportCanvasRef: React.MutableRefObject<HTMLCanvasElement>;
  exportCanvasSizedRef: React.MutableRefObject<boolean>;
  torusOffsetRef: React.MutableRefObject<{ x: number; y: number }>;
  // Colour refs
  globalColorActiveRef: React.MutableRefObject<boolean>;
  globalColorRef: React.MutableRefObject<string>;
  // Rake refs
  rakeEnabledRef: React.MutableRefObject<boolean>;
  rakeNodesRef: React.MutableRefObject<number>;
  rakeSpacingRef: React.MutableRefObject<number>;
  ensoMotionRangesRef: React.MutableRefObject<Record<string, MotionSpeedRange>>;
  ensoMotionPrevRef: React.MutableRefObject<Record<string, { x: number; y: number }>>;
  ensoMotionBeforeRef: React.MutableRefObject<Record<string, { x: number; y: number }>>;
  ensoMotionRawPrevRef: React.MutableRefObject<Record<string, { x: number; y: number }>>;
  ensoMotionSpeedsRef: React.MutableRefObject<Record<string, number>>;
  ensoMotionBeforeSpeedsRef: React.MutableRefObject<Record<string, number>>;
  // Bloom eyedropper ref (not used in step/draw but kept for completeness)
  bloomEyedropperRef?: React.MutableRefObject<boolean>;
}

// ── Drawing state (React state values captured at render time) ────────────────
export interface GravityPenDrawState {
  TORUS_SIZE: number;
  /** Vertical torus period; defaults to TORUS_SIZE (square). */
  TORUS_HEIGHT?: number;
  exportMultiplier: number;
  lineWidth: number;
  lineOpacity: number;
  effectiveLineCap: CanvasLineCap;
  permanentTrail: boolean;
  bgTransparent: boolean;
  bgColor: string;
  fadeFactor: number;
  connectTrails: boolean;
  brushShape: BrushShape;
  stampSpacing: number;
  rotateToPath: boolean;
  // Colour
  alternatingColors: boolean;
  alternatePixels: number;
  tertiaryColors: boolean;
  tertiaryDegrees: number;
  colorGradation: boolean;
  gradationColorA: string;
  gradationColorB: string;
  gradationDistance: number;
  grColorEnabled: boolean;
  grColorScale: number;
  grColorSpread: number;
  // Speed/velocity
  speedBrightness: boolean;
  brightnessOffset: number;
  velocityWidth: boolean;
  velocityWidthMin: number;
  velocityWidthMax: number;
  velocityWidthReverse: boolean;
  // Jitter
  jitterSize: boolean;
  jitterSizeMin: number;
  jitterSizeMax: number;
  jitterDistance: boolean;
  jitterDistanceMin: number;
  jitterDistanceMax: number;
  // Arrows
  showArrows: boolean;
  arrowSize: number;
  arrowSpacing: number;
  // Dash
  dashEnabled: boolean;
  dashOnLength: number;
  dashOffLength: number;
  dashGREnabled: boolean;
  // Blend + opacity
  blendMode: GlobalCompositeOperation | "invert";
  fineOpacity: number;
  ensoTrailBrushEnabled: boolean;
  ensoDryBrush: number;
  ensoVelocitySensitive: boolean;
  ensoVelocityResponse: number;
  ensoBristleSpread: number;
  ensoBristleDiameter: number;
  ensoOuterBristlesThin: boolean;
  ensoBristleCount: number;
  ensoBristleOpacityVariation: number;
  ensoPalette: import("./ensoStyle").EnsoPalette;
  ensoSecondaryColor: string;
  ensoInkDepletion: boolean;
  ensoOpacityFade: number;
}

// ── Thin drawing-function wrappers (resolved in app-6.tsx) ────────────────────
export interface GravityPenDrawFns {
  drawArrow: (ctx: CanvasRenderingContext2D, x: number, y: number, angle: number, size: number, color: string, offsetX: number, offsetY: number) => void;
  drawExportArrow: (ctx: CanvasRenderingContext2D, x: number, y: number, angle: number, size: number, scale: number, torusSize: number, torusHeight?: number) => void;
  drawTorusLine: (ctx: CanvasRenderingContext2D, x1: number, y1: number, x2: number, y2: number, offsetX: number, offsetY: number, source?: string) => void;
  drawExportTorusLine: (ctx: CanvasRenderingContext2D, x1: number, y1: number, x2: number, y2: number, scale: number, torusSize: number, torusHeight?: number) => void;
  /** Optional structural recorder hook: receives the centerline stroke, never bristles. */
  recordEnso?: (stroke: EnsoStroke, source: string) => void;
}

export function useGravityPen(
  refs: GravityPenRefs,
  state: GravityPenDrawState,
  fns: GravityPenDrawFns,
) {
  const {
    moonsRef, gravNodesRef, gravGRef, gravMoonMassLogRef,
    globalMoonMassActiveRef, globalMoonMassValueRef,
    gravMaxSpeedRef, gravMinDistRef,
    canvasRef, exportCanvasRef, exportCanvasSizedRef, torusOffsetRef,
    globalColorActiveRef, globalColorRef,
    rakeEnabledRef, rakeNodesRef, rakeSpacingRef,
    ensoMotionRangesRef, ensoMotionPrevRef,
    ensoMotionBeforeRef,
    ensoMotionRawPrevRef,
    ensoMotionSpeedsRef, ensoMotionBeforeSpeedsRef,
  } = refs;

  const {
    TORUS_SIZE, TORUS_HEIGHT: TORUS_HEIGHT_IN, exportMultiplier, lineWidth, lineOpacity, effectiveLineCap,
    permanentTrail, bgTransparent, bgColor, fadeFactor, connectTrails,
    brushShape, stampSpacing, rotateToPath,
    alternatingColors, alternatePixels, tertiaryColors, tertiaryDegrees,
    colorGradation, gradationColorA, gradationColorB, gradationDistance,
    grColorEnabled, grColorScale, grColorSpread,
    speedBrightness, brightnessOffset,
    velocityWidth, velocityWidthMin, velocityWidthMax, velocityWidthReverse,
    jitterSize, jitterSizeMin, jitterSizeMax,
    jitterDistance, jitterDistanceMin, jitterDistanceMax,
    showArrows, arrowSize, arrowSpacing,
    dashEnabled, dashOnLength, dashOffLength, dashGREnabled,
    blendMode, fineOpacity,
    ensoTrailBrushEnabled, ensoDryBrush, ensoVelocitySensitive, ensoVelocityResponse,
    ensoBristleSpread, ensoBristleDiameter, ensoOuterBristlesThin, ensoBristleCount,
    ensoBristleOpacityVariation, ensoPalette, ensoSecondaryColor, ensoInkDepletion, ensoOpacityFade,
  } = state;

  const TORUS_HEIGHT = TORUS_HEIGHT_IN && TORUS_HEIGHT_IN > 0 ? TORUS_HEIGHT_IN : TORUS_SIZE;

  const { drawArrow, drawExportArrow, drawTorusLine, drawExportTorusLine } = fns;

  // ── Physics step — n-body gravity with torus wrapping ─────────────────────
  const gravityPenStep = useCallback((dt: number) => {
    const moons = moonsRef.current;
    if (moons.length === 0) return;
    const G = gravGRef.current;
    const globalMoonMass = Math.pow(10, gravMoonMassLogRef.current);
    const moonMassOverride = globalMoonMassActiveRef.current ? globalMoonMassValueRef.current : null;
    const maxSpeed = gravMaxSpeedRef.current;
    const minDist = gravMinDistRef.current;
    const nodes = gravNodesRef.current;
    const T = TORUS_SIZE;
    const halfT = T / 2;
    const H = TORUS_HEIGHT;
    const halfH = H / 2;

    // Minimum-image displacement, independently per axis (HDTV is not square).
    const minImgX = (d: number) => {
      d = ((d % T) + T) % T;
      if (d > halfT) d -= T;
      return d;
    };
    const minImgY = (d: number) => {
      d = ((d % H) + H) % H;
      if (d > halfH) d -= H;
      return d;
    };

    const ax = new Float64Array(moons.length);
    const ay = new Float64Array(moons.length);

    for (let i = 0; i < moons.length; i++) {
      const m = moons[i];
      for (const nd of nodes) {
        const ndx = minImgX(nd.x - m.x);
        const ndy = minImgY(nd.y - m.y);
        const nr2 = Math.max(minDist * minDist, ndx * ndx + ndy * ndy);
        const nr = Math.sqrt(nr2);
        const nf = G * nd.mass / nr2;
        ax[i] += nf * ndx / nr;
        ay[i] += nf * ndy / nr;
      }

      for (let j = i + 1; j < moons.length; j++) {
        const o = moons[j];
        const mdx = minImgX(o.x - m.x);
        const mdy = minImgY(o.y - m.y);
        const mr2 = Math.max(minDist * minDist, mdx * mdx + mdy * mdy);
        const mr = Math.sqrt(mr2);
        const mf = G / mr2;
        const effI = moonMassOverride ?? (o.mass * globalMoonMass);
        const effJ = moonMassOverride ?? (m.mass * globalMoonMass);
        ax[i] += mf * effI * mdx / mr;
        ay[i] += mf * effI * mdy / mr;
        ax[j] -= mf * effJ * mdx / mr;
        ay[j] -= mf * effJ * mdy / mr;
      }
    }

    for (let i = 0; i < moons.length; i++) {
      const m = moons[i];
      m.vx += ax[i] * dt;
      m.vy += ay[i] * dt;
      const spd = Math.sqrt(m.vx * m.vx + m.vy * m.vy);
      if (spd > maxSpeed) { m.vx *= maxSpeed / spd; m.vy *= maxSpeed / spd; }
      m.prevX = m.x;
      m.prevY = m.y;
      const newX = ((m.x + m.vx * dt) % T + T) % T;
      const newY = ((m.y + m.vy * dt) % H + H) % H;
      const crossed = Math.abs(newX - m.prevX) > halfT || Math.abs(newY - m.prevY) > halfH;
      m.x = newX;
      m.y = newY;
      m.crossedBoundary = crossed;
      m.hasPrev = true;
    }
  }, [TORUS_SIZE, TORUS_HEIGHT, moonsRef, gravNodesRef, gravGRef, gravMoonMassLogRef, globalMoonMassActiveRef, globalMoonMassValueRef, gravMaxSpeedRef, gravMinDistRef]);

  // ── Trail draw — moon trails on main + export canvas ─────────────────────
  const gravityPenDraw = useCallback(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    const moons = moonsRef.current;
    const activeMoonKeys = new Set(moons.map(moon => `gravity-${moon.id}`));
    for (const key of Object.keys(ensoMotionPrevRef.current)) {
      if (key.startsWith("gravity-") && !activeMoonKeys.has(key)) {
        delete ensoMotionPrevRef.current[key];
        delete ensoMotionBeforeRef.current[key];
        delete ensoMotionRawPrevRef.current[key];
        delete ensoMotionRangesRef.current[key];
        delete ensoMotionSpeedsRef.current[key];
        delete ensoMotionBeforeSpeedsRef.current[key];
      }
    }
    if (moons.length === 0) return;

    const offsetX = torusOffsetRef.current.x;
    const offsetY = torusOffsetRef.current.y;
    const scale = exportMultiplier;
    const exportCanvas = exportCanvasRef.current;
    const exportCtx = exportCanvasSizedRef.current && exportCanvas.width === TORUS_SIZE * scale && exportCanvas.height === TORUS_HEIGHT * scale
      ? exportCanvas.getContext("2d")
      : null;

    if (!permanentTrail && !bgTransparent) {
      const r = parseInt(bgColor.slice(1, 3), 16);
      const g = parseInt(bgColor.slice(3, 5), 16);
      const b = parseInt(bgColor.slice(5, 7), 16);
      ctx.fillStyle = `rgba(${r},${g},${b},${fadeFactor})`;
      ctx.fillRect(offsetX, offsetY, TORUS_SIZE, TORUS_HEIGHT);
      if (exportCtx) {
        exportCtx.fillStyle = `rgba(${r},${g},${b},${fadeFactor})`;
        exportCtx.fillRect(0, 0, TORUS_SIZE * scale, TORUS_HEIGHT * scale);
      }
    }

    // Apply blend mode + effective opacity once for all moon drawing this frame.
    // Must come after the fade fillRect (which should always use source-over).
    const effectiveOpacity = lineOpacity * fineOpacity;
    applyDrawCtx(ctx, exportCtx, blendMode, effectiveOpacity);

    const halfT = TORUS_SIZE / 2;
    const halfH = TORUS_HEIGHT / 2;
    const torusDims = { width: TORUS_SIZE, height: TORUS_HEIGHT };

    for (const moon of moons) {
      if (!moon.hasPrev) continue;

      let miDx = moon.x - moon.prevX;
      let miDy = moon.y - moon.prevY;
      if (miDx > halfT) miDx -= TORUS_SIZE;
      else if (miDx < -halfT) miDx += TORUS_SIZE;
      if (miDy > halfH) miDy -= TORUS_HEIGHT;
      else if (miDy < -halfH) miDy += TORUS_HEIGHT;
      const segLen = Math.hypot(miDx, miDy);

      const effToX = moon.prevX + miDx;
      const effToY = moon.prevY + miDy;

      if (dashEnabled && segLen > 0) {
        moon.dashAccum += segLen;
        const penIsDown = moon.dashPenDown;
        const threshold = penIsDown
          ? (dashGREnabled ? moon.dashGROnThresh : dashOnLength)
          : (dashGREnabled ? moon.dashGROffThresh : dashOffLength);
        if (moon.dashAccum >= threshold) {
          moon.dashPenDown = !penIsDown;
          moon.dashAccum = 0;
          if (dashGREnabled) {
            if (penIsDown) moon.dashGROffThresh = pickGRInterval(grColorScale, grColorSpread);
            else moon.dashGROnThresh = pickGRInterval(grColorScale, grColorSpread);
          }
        }
        if (!moon.dashPenDown) {
          if (ensoTrailBrushEnabled) {
            delete ensoMotionPrevRef.current[`gravity-${moon.id}`];
            delete ensoMotionBeforeRef.current[`gravity-${moon.id}`];
            delete ensoMotionRawPrevRef.current[`gravity-${moon.id}`];
            delete ensoMotionSpeedsRef.current[`gravity-${moon.id}`];
            delete ensoMotionBeforeSpeedsRef.current[`gravity-${moon.id}`];
          }
          continue;
        }
      }

      const baseColor = globalColorActiveRef.current ? globalColorRef.current : moon.color;
      let color = baseColor;

      if (colorGradation && segLen > 0) {
        moon.gradDistAccum += segLen;
        const fullCycle = gradationDistance * 2;
        const posInCycle = moon.gradDistAccum % fullCycle;
        const progress = posInCycle < gradationDistance
          ? posInCycle / gradationDistance
          : 1 - (posInCycle - gradationDistance) / gradationDistance;
        color = interpolateColor(gradationColorA, gradationColorB, progress);
        if (alternatingColors) {
          moon.gradAltAccum += segLen;
          const grGradThresh = grColorEnabled ? moon.grGradThresh : alternatePixels;
          if (moon.gradAltAccum >= grGradThresh) {
            moon.gradAltFlipped = !moon.gradAltFlipped;
            moon.gradAltAccum = 0;
            if (grColorEnabled) moon.grGradThresh = pickGRInterval(grColorScale, grColorSpread);
          }
          if (moon.gradAltFlipped) color = getComplementaryColor(color);
        }
      } else if ((alternatingColors || tertiaryColors) && segLen > 0) {
        moon.distAccum += segLen;
        const grNormThresh = grColorEnabled ? moon.grThresh : alternatePixels;
        if (moon.distAccum >= grNormThresh) {
          moon.colorFlipped = !moon.colorFlipped;
          moon.distAccum = 0;
          if (grColorEnabled) moon.grThresh = pickGRInterval(grColorScale, grColorSpread);
        }
        if (moon.colorFlipped) {
          color = tertiaryColors ? getTertiaryColor(baseColor, tertiaryDegrees) : getComplementaryColor(baseColor);
        }
      }

      if (speedBrightness && segLen > 0) {
        const sr = moon.speedRange;
        if (segLen < sr.min) sr.min = segLen;
        if (segLen > sr.max) sr.max = segLen;
        sr.min = sr.min * sr.decay + segLen * (1 - sr.decay) * 0.1;
        sr.max = sr.max * sr.decay + segLen * (1 - sr.decay) * 0.1;
        const spread = Math.max(sr.max - sr.min, 0.5);
        const factor = Math.min(1, Math.max(0, (segLen - sr.min) / spread));
        color = adjustColorBrightness(color, factor, brightnessOffset);
      }

      let effectiveLineWidth = lineWidth;
      if (velocityWidth && segLen > 0) {
        const vr = moon.velWRange;
        if (segLen < vr.min) vr.min = segLen;
        if (segLen > vr.max) vr.max = segLen;
        vr.min = vr.min * vr.decay + segLen * (1 - vr.decay) * 0.1;
        vr.max = vr.max * vr.decay + segLen * (1 - vr.decay) * 0.1;
        const spread = Math.max(vr.max - vr.min, 0.5);
        const factor = Math.min(1, Math.max(0, (segLen - vr.min) / spread));
        effectiveLineWidth = velocityWidthReverse
          ? velocityWidthMin + factor * (velocityWidthMax - velocityWidthMin)
          : velocityWidthMax - factor * (velocityWidthMax - velocityWidthMin);
      }

      if (jitterSize) {
        effectiveLineWidth = jitterSizeMin + Math.random() * (jitterSizeMax - jitterSizeMin);
      }

      let drawMoonX = effToX;
      let drawMoonY = effToY;
      if (jitterDistance && segLen > 0) {
        const jAmt = jitterDistanceMin + Math.random() * (jitterDistanceMax - jitterDistanceMin);
        const jAng = Math.random() * 2 * Math.PI;
        drawMoonX += Math.cos(jAng) * jAmt;
        drawMoonY += Math.sin(jAng) * jAmt;
      }

      const rakeTines = rakeEnabledRef.current
        ? computeRakeOffsets(moon.prevX, moon.prevY, drawMoonX, drawMoonY, rakeNodesRef.current, rakeSpacingRef.current)
        : [{ px: 0, py: 0 }];

      if (ensoTrailBrushEnabled) {
        const trailKey = `gravity-${moon.id}`;
        const lastMotionPoint = ensoMotionPrevRef.current[trailKey];
        const beforeMotionPoint = ensoMotionBeforeRef.current[trailKey];
        const lastRawMotionPoint = ensoMotionRawPrevRef.current[trailKey];
        const motionSpeed = Math.hypot(moon.vx, moon.vy);
        const fromSpeed = ensoMotionSpeedsRef.current[trailKey] ?? motionSpeed;
        const beforeSpeed = ensoMotionBeforeSpeedsRef.current[trailKey] ?? fromSpeed;
        const from = lastMotionPoint ?? { x: moon.prevX, y: moon.prevY };
        let toX = effToX;
        let toY = effToY;
        if (lastRawMotionPoint) {
          toX = unwrapMotionCoordinate(toX, lastRawMotionPoint.x, TORUS_SIZE);
          toY = unwrapMotionCoordinate(toY, lastRawMotionPoint.y, TORUS_HEIGHT);
        }
        const to = { x: toX, y: toY };
        const jitterDx = drawMoonX - effToX;
        const jitterDy = drawMoonY - effToY;
        const drawnTo = { x: to.x + jitterDx, y: to.y + jitterDy };
        ensoMotionPrevRef.current[trailKey] = drawnTo;
        ensoMotionRawPrevRef.current[trailKey] = to;
        if (lastMotionPoint) {
          ensoMotionBeforeRef.current[trailKey] = lastMotionPoint;
          ensoMotionBeforeSpeedsRef.current[trailKey] = fromSpeed;
        }
        ensoMotionSpeedsRef.current[trailKey] = motionSpeed;
        const range = ensoMotionRangesRef.current[trailKey] ??= { min: Infinity, max: 0 };
        const stroke = createStreamingMotionStroke(
          from, drawnTo, motionSpeed, range,
          {
            color, width: effectiveLineWidth, opacity: 1,
            dryBrush: ensoDryBrush / 100,
            velocitySensitive: ensoVelocitySensitive,
            velocityResponse: ensoVelocityResponse,
            seed: 29009 + moon.id,
            velocityWidth, velocityWidthMin, velocityWidthMax, velocityWidthReverse,
            resolvedWidth: jitterSize ? effectiveLineWidth : undefined,
            bristleSpread: ensoBristleSpread,
            bristleOpacityVariation: ensoBristleOpacityVariation / 100,
            bristleDiameter: ensoBristleDiameter,
            bristleCount: ensoBristleCount,
            outerBristlesThin: ensoOuterBristlesThin,
            palette: ensoPalette, secondaryColor: ensoSecondaryColor,
            inkDepletion: ensoInkDepletion, opacityFade: ensoOpacityFade / 100,
          },
          beforeMotionPoint,
          fromSpeed,
          beforeSpeed,
        );
        for (const tine of rakeTines) {
          const rakeStroke = tine.px === 0 && tine.py === 0 ? stroke : {
            ...stroke,
            points: stroke.points.map(point => ({
              ...point, x: point.x + tine.px, y: point.y + tine.py,
            })),
          };
          drawEnsoBrush(ctx, rakeStroke, torusDims, 1, offsetX, offsetY, effectiveLineCap);
          if (exportCtx) drawEnsoBrush(exportCtx, rakeStroke, torusDims, scale, 0, 0, effectiveLineCap);
        }
        fns.recordEnso?.(stroke, trailKey);
        if (showArrows && segLen > 0) {
          moon.arrowDist += segLen;
          if (moon.arrowDist >= arrowSpacing) {
            moon.arrowDist = 0;
            const angle = Math.atan2(drawMoonY - moon.prevY, drawMoonX - moon.prevX);
            drawArrow(ctx, drawMoonX, drawMoonY, angle, arrowSize, color, offsetX, offsetY);
            if (exportCtx) drawExportArrow(exportCtx, drawMoonX, drawMoonY, angle, arrowSize, scale, TORUS_SIZE, TORUS_HEIGHT);
          }
        }
      } else if (connectTrails) {
        if (brushShape !== "Line") {
          const msdx = drawMoonX - moon.prevX, msdy = drawMoonY - moon.prevY;
          const msLen = Math.hypot(msdx, msdy);
          const msAccumBefore = moon.stampAccum;
          moon.stampAccum = msLen > 0.001 ? (msAccumBefore + msLen) % stampSpacing : msAccumBefore;
          ctx.fillStyle = color;
          if (msLen > 0.001) {
            const msAngle = rotateToPath ? Math.atan2(msdy, msdx) : 0;
            const mux = msdx / msLen, muy = msdy / msLen;
            let msd = stampSpacing - msAccumBefore;
            if (msd <= 0) msd += stampSpacing;
            while (msd <= msLen) {
              for (const tine of rakeTines) {
                const sx = moon.prevX + mux * msd + tine.px;
                const sy = moon.prevY + muy * msd + tine.py;
                const wx = ((sx % TORUS_SIZE) + TORUS_SIZE) % TORUS_SIZE;
                const wy = ((sy % TORUS_HEIGHT) + TORUS_HEIGHT) % TORUS_HEIGHT;
                for (const { dx: gx, dy: gy } of getGhostOffsets(wx, wy, effectiveLineWidth / 2, TORUS_SIZE, TORUS_HEIGHT)) {
                  drawStampShape(ctx, offsetX + wx + gx, offsetY + wy + gy, effectiveLineWidth, msAngle, brushShape);
                }
                if (exportCtx) {
                  exportCtx.fillStyle = color;
                  drawStampShape(exportCtx, wx * scale, wy * scale, effectiveLineWidth * scale, msAngle, brushShape);
                }
              }
              msd += stampSpacing;
            }
          }
        } else {
          ctx.strokeStyle = color;
          ctx.lineWidth = effectiveLineWidth;
          ctx.lineCap = effectiveLineCap;
          if (exportCtx) {
            exportCtx.strokeStyle = color;
            exportCtx.lineWidth = effectiveLineWidth * scale;
            exportCtx.lineCap = effectiveLineCap;
          }
          for (const tine of rakeTines) {
            drawTorusLine(ctx, moon.prevX + tine.px, moon.prevY + tine.py, drawMoonX + tine.px, drawMoonY + tine.py, offsetX, offsetY, `gravity-${moon.id}`);
            if (exportCtx) {
              drawExportTorusLine(exportCtx, moon.prevX + tine.px, moon.prevY + tine.py, drawMoonX + tine.px, drawMoonY + tine.py, scale, TORUS_SIZE, TORUS_HEIGHT);
            }
          }
        }

        if (showArrows && segLen > 0) {
          moon.arrowDist += segLen;
          if (moon.arrowDist >= arrowSpacing) {
            moon.arrowDist = 0;
            const angle = Math.atan2(drawMoonY - moon.prevY, drawMoonX - moon.prevX);
            drawArrow(ctx, drawMoonX, drawMoonY, angle, arrowSize, color, offsetX, offsetY);
            if (exportCtx) {
              exportCtx.strokeStyle = color;
              exportCtx.lineWidth = effectiveLineWidth * scale;
              drawExportArrow(exportCtx, drawMoonX, drawMoonY, angle, arrowSize, scale, TORUS_SIZE, TORUS_HEIGHT);
            }
          }
        }
      } else {
        ctx.fillStyle = color;
        for (const tine of rakeTines) {
          const tineDotX = drawMoonX + tine.px;
          const tineDotY = drawMoonY + tine.py;
          const wrX = ((tineDotX % TORUS_SIZE) + TORUS_SIZE) % TORUS_SIZE;
          const wrY = ((tineDotY % TORUS_HEIGHT) + TORUS_HEIGHT) % TORUS_HEIGHT;
          const dotGhosts = getGhostOffsets(wrX, wrY, effectiveLineWidth / 2, TORUS_SIZE, TORUS_HEIGHT);
          if (brushShape !== "Line") {
            for (const { dx: gx, dy: gy } of dotGhosts) {
              drawStampShape(ctx, offsetX + wrX + gx, offsetY + wrY + gy, effectiveLineWidth, 0, brushShape);
            }
            if (exportCtx) {
              drawStampShape(exportCtx, wrX * scale, wrY * scale, effectiveLineWidth * scale, 0, brushShape);
            }
          } else {
            for (const { dx: gx, dy: gy } of dotGhosts) {
              ctx.beginPath();
              ctx.arc(offsetX + wrX + gx, offsetY + wrY + gy, effectiveLineWidth, 0, 2 * Math.PI);
              ctx.fill();
            }
            if (exportCtx) {
              exportCtx.fillStyle = color;
              exportCtx.beginPath();
              exportCtx.arc(wrX * scale, wrY * scale, effectiveLineWidth * scale, 0, 2 * Math.PI);
              exportCtx.fill();
            }
          }
        }
      }
    }

    resetDrawCtx(ctx, exportCtx);
  }, [
    TORUS_SIZE, exportMultiplier, lineWidth, lineOpacity, effectiveLineCap,
    permanentTrail, bgTransparent, bgColor, fadeFactor, connectTrails,
    brushShape, stampSpacing, rotateToPath,
    alternatingColors, alternatePixels, tertiaryColors, tertiaryDegrees,
    colorGradation, gradationColorA, gradationColorB, gradationDistance,
    grColorEnabled, grColorScale, grColorSpread,
    speedBrightness, brightnessOffset,
    velocityWidth, velocityWidthMin, velocityWidthMax, velocityWidthReverse,
    jitterSize, jitterSizeMin, jitterSizeMax,
    jitterDistance, jitterDistanceMin, jitterDistanceMax,
    showArrows, arrowSize, arrowSpacing,
    dashEnabled, dashOnLength, dashOffLength, dashGREnabled,
    blendMode, fineOpacity,
    ensoTrailBrushEnabled, ensoDryBrush, ensoVelocitySensitive, ensoVelocityResponse,
    ensoBristleSpread, ensoBristleDiameter, ensoOuterBristlesThin, ensoBristleCount,
    ensoBristleOpacityVariation, ensoPalette, ensoSecondaryColor, ensoInkDepletion, ensoOpacityFade,
    drawArrow, drawExportArrow, drawTorusLine, drawExportTorusLine,
    canvasRef, exportCanvasRef, exportCanvasSizedRef, torusOffsetRef,
    moonsRef, globalColorActiveRef, globalColorRef,
    rakeEnabledRef, rakeNodesRef, rakeSpacingRef,
    ensoMotionRangesRef, ensoMotionPrevRef,
    ensoMotionBeforeRef,
    ensoMotionRawPrevRef,
    ensoMotionSpeedsRef, ensoMotionBeforeSpeedsRef,
    TORUS_HEIGHT,
  ]);

  return { gravityPenStep, gravityPenDraw };
}
