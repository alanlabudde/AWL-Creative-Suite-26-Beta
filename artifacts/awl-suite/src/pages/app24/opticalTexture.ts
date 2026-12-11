import { buildImageGuidance, sampleGuidance, type ImageGuidance } from "./imageGuidance";

export type OpticalPatternStyle = "defects" | "grains" | "interference" | "hybrid" | "josephson";
export type OpticalChargeMode = "half" | "integer" | "mixed";
export type JosephsonPolarity = "alternating" | "positive" | "mixed";
export type OpticalPalette = "full-color" | "monochrome" | "blue-amber" | "teal-magenta" | "custom";
export type OpticalDetail = "ultra" | "fast" | "balanced" | "high" | "full";
type OpticalCanvas = HTMLCanvasElement | OffscreenCanvas;
type OpticalContext = CanvasRenderingContext2D | OffscreenCanvasRenderingContext2D;

function createCanvas(width: number, height: number): OpticalCanvas {
  const canvas = typeof document === "undefined"
    ? new OffscreenCanvas(width, height) : document.createElement("canvas");
  canvas.width = width; canvas.height = height;
  return canvas;
}
function context2d(canvas: OpticalCanvas): OpticalContext | null {
  return canvas.getContext("2d", { willReadFrequently: true }) as OpticalContext | null;
}

export interface OpticalTextureConfig {
  enabled: boolean;
  mapping: "field" | "legacy";
  seed: number;
  style: OpticalPatternStyle;
  chargeMode: OpticalChargeMode;
  josephsonPolarity: JosephsonPolarity;
  defectPairs: number;
  grainSize: number;
  orientation: number;
  analyzerAngle: number;
  order: number;
  boundaryStrength: number;
  waveCount: number;
  structureInfluence: number;
  sourceInfluence: number;
  colorInfluence: number;
  underlyingVisibility: number;
  contrast: number;
  opacity: number;
  softness: number;
  palette: OpticalPalette;
  darkColor: string;
  lightColor: string;
  blendMode: GlobalCompositeOperation;
  detail: OpticalDetail;
}

export const DEFAULT_OPTICAL_TEXTURE: OpticalTextureConfig = {
  enabled: false,
  mapping: "field",
  seed: 14321,
  style: "defects",
  chargeMode: "half",
  josephsonPolarity: "alternating",
  defectPairs: 8,
  grainSize: 110,
  orientation: 25,
  analyzerAngle: 45,
  order: 62,
  boundaryStrength: 45,
  waveCount: 4,
  structureInfluence: 85,
  sourceInfluence: 55,
  colorInfluence: 65,
  underlyingVisibility: 0,
  contrast: 62,
  opacity: 100,
  softness: 0,
  palette: "full-color",
  darkColor: "#101820",
  lightColor: "#f4f0e6",
  blendMode: "source-over",
  detail: "fast",
};

interface Defect {
  x: number;
  y: number;
  charge: number;
}

interface Wave {
  angle: number;
  cos: number;
  sin: number;
  wavelength: number;
  phase: number;
  weight: number;
}

const TAU = Math.PI * 2;

function seededRandom(seed: number): () => number {
  let state = seed >>> 0 || 1;
  return () => {
    state = (Math.imul(state, 1664525) + 1013904223) >>> 0;
    return state / 0x1_0000_0000;
  };
}

function parseHex(hex: string): [number, number, number] {
  const match = /^#?([a-f\d]{2})([a-f\d]{2})([a-f\d]{2})$/i.exec(hex);
  return match
    ? [parseInt(match[1], 16), parseInt(match[2], 16), parseInt(match[3], 16)]
    : [255, 255, 255];
}

function paletteColors(config: OpticalTextureConfig): [[number, number, number], [number, number, number]] {
  if (config.mapping !== "legacy" && config.palette === "monochrome") return [[0, 0, 0], [255, 255, 255]];
  switch (config.palette) {
    case "blue-amber":
      return [[7, 33, 74], [255, 171, 57]];
    case "teal-magenta":
      return [[0, 72, 74], [238, 77, 172]];
    case "custom":
      return [parseHex(config.darkColor), parseHex(config.lightColor)];
    default:
      return [[9, 13, 20], [247, 245, 237]];
  }
}

function makeDefects(
  config: OpticalTextureConfig,
  width: number,
  height: number,
  random: () => number,
  field?: ImageGuidance,
): Defect[] {
  const defects: Defect[] = [];
  const pairCount = Math.max(1, Math.min(24, Math.round(config.defectPairs)));
  for (let pair = 0; pair < pairCount; pair++) {
    let position = { x: random() * width, y: random() * height };
    if (field && config.structureInfluence > 0) {
      let best = -1, chosen = 0;
      for (let attempt = 0; attempt < 16; attempt++) {
        const candidate = Math.floor(random() * field.edge.length);
        const score = field.edge[candidate] * random();
        if (score > best) { best = score; chosen = candidate; }
      }
      const mix = config.structureInfluence / 100;
      position = {
        x: position.x * (1 - mix) + ((chosen % field.width) + 0.5) / field.width * width * mix,
        y: position.y * (1 - mix) + (Math.floor(chosen / field.width) + 0.5) / field.height * height * mix,
      };
    }
    const magnitude = config.chargeMode === "integer"
      ? 1
      : config.chargeMode === "mixed" && random() > 0.55
        ? 1
        : 0.5;
    const angle = random() * TAU;
    const separation = config.grainSize * (0.3 + random() * 1.6);
    const other = {
      x: Math.max(0, Math.min(width, position.x + Math.cos(angle) * separation)),
      y: Math.max(0, Math.min(height, position.y + Math.sin(angle) * separation)),
    };
    defects.push({ ...position, charge: random() > 0.5 ? magnitude : -magnitude });
    defects.push({ ...other, charge: -defects[defects.length - 1].charge });
  }
  return defects;
}

function makeWaves(
  config: OpticalTextureConfig,
  random: () => number,
): Wave[] {
  const count = Math.max(1, Math.min(8, Math.round(config.waveCount)));
  const base = (config.orientation * Math.PI) / 180;
  return Array.from({ length: count }, (_, i) => {
    const angle = base + (random() - 0.5) * 2.2;
    return {
      angle,
      cos: Math.cos(angle),
      sin: Math.sin(angle),
      wavelength: config.grainSize * (0.45 + random() * 1.5),
      phase: random() * TAU,
      weight: 1 / (1 + i * 0.45),
    };
  });
}

export function opticalSampleEdge(detail: OpticalDetail, fullEdge = 2048): number {
  if (detail === "ultra") return 256;
  if (detail === "fast") return 512;
  if (detail === "high") return 1536;
  if (detail === "full") return fullEdge;
  return 960;
}

/** Preserve source-space pattern scale when the working canvas is a draft. */
export function scaleOpticalConfig(config: OpticalTextureConfig, scale: number): OpticalTextureConfig {
  return { ...config, grainSize: config.grainSize * scale, softness: config.softness * scale };
}

/**
 * Generate a seeded nematic director field, convert it through a crossed-
 * analyzer intensity response, and composite it over the current image.
 * Repeated renders with the same seed and settings produce the same texture.
 */
export function drawOpticalTexture(
  canvas: OpticalCanvas,
  config: OpticalTextureConfig,
  onProgress?: (progress: number) => void,
  fullEdge = 2048,
): void {
  if (!config.enabled || canvas.width <= 0 || canvas.height <= 0) return;

  const targetLongEdge = opticalSampleEdge(config.detail, fullEdge);
  const scale = Math.min(1, targetLongEdge / Math.max(canvas.width, canvas.height));
  const width = Math.max(1, Math.round(canvas.width * scale));
  const height = Math.max(1, Math.round(canvas.height * scale));
  const sourceCanvas = createCanvas(width, height);
  const sourceCtx = context2d(sourceCanvas);
  const outputCtx = context2d(canvas);
  if (!sourceCtx || !outputCtx) return;

  sourceCtx.drawImage(canvas, 0, 0, width, height);
  const source = sourceCtx.getImageData(0, 0, width, height).data;
  const fieldMode = config.mapping !== "legacy";
  let field: ImageGuidance | undefined;
  if (fieldMode) {
    const guideScale = Math.min(1, 192 / Math.max(width, height));
    const coarse = createCanvas(Math.max(1, Math.round(width * guideScale)), Math.max(1, Math.round(height * guideScale)));
    const coarseCtx = context2d(coarse);
    if (!coarseCtx) throw new Error("Image guidance canvas is unavailable.");
    coarseCtx.drawImage(sourceCanvas, 0, 0, coarse.width, coarse.height);
    field = buildImageGuidance(coarseCtx.getImageData(0, 0, coarse.width, coarse.height).data,
      coarse.width, coarse.height, config.grainSize / canvas.width * coarse.width * 0.4);
  }
  onProgress?.(12);
  // Spread source structure across a neighborhood instead of reacting only
  // inside the one-pixel edge band. Color boundaries contribute even when
  // their luminance is similar.
  const guideCanvas = createCanvas(width, height);
  const guideCtx = context2d(guideCanvas);
  if (!guideCtx) return;
  const guideRadius = Math.max(1, Math.min(32, config.grainSize * scale * 0.16));
  const pad = Math.ceil(guideRadius * 3);
  const padded = createCanvas(width + pad * 2, height + pad * 2);
  const paddedCtx = context2d(padded);
  if (!paddedCtx) return;
  // Clamp the image border before blurring; transparent blur borders would
  // otherwise introduce false contours around the entire picture.
  paddedCtx.drawImage(sourceCanvas, pad, pad);
  paddedCtx.drawImage(sourceCanvas, 0, 0, 1, height, 0, pad, pad, height);
  paddedCtx.drawImage(sourceCanvas, width - 1, 0, 1, height, pad + width, pad, pad, height);
  paddedCtx.drawImage(sourceCanvas, 0, 0, width, 1, pad, 0, width, pad);
  paddedCtx.drawImage(sourceCanvas, 0, height - 1, width, 1, pad, pad + height, width, pad);
  for (const [sx, dx] of [[0, 0], [width - 1, pad + width]]) {
    for (const [sy, dy] of [[0, 0], [height - 1, pad + height]]) {
      paddedCtx.drawImage(sourceCanvas, sx, sy, 1, 1, dx, dy, pad, pad);
    }
  }
  guideCtx.filter = `blur(${guideRadius}px)`;
  guideCtx.drawImage(padded, -pad, -pad);
  const guide = guideCtx.getImageData(0, 0, width, height).data;
  const lumaField = new Float32Array(width * height);
  const guidanceField = new Float32Array(width * height);
  let lumaTotal = 0;
  let guidanceTotal = 0;
  for (let i = 0; i < lumaField.length; i++) {
    const rgba = i * 4;
    const luma = (source[rgba] * 0.299 + source[rgba + 1] * 0.587 + source[rgba + 2] * 0.114) / 255;
    lumaField[i] = luma;
    lumaTotal += luma;
    const guidance = (guide[rgba] * 0.299 + guide[rgba + 1] * 0.587 + guide[rgba + 2] * 0.114 +
      (guide[rgba] - guide[rgba + 2]) * 0.3 +
      (guide[rgba + 1] - guide[rgba]) * 0.15) / 255;
    guidanceField[i] = guidance;
    guidanceTotal += guidance;
  }
  const imageMidtone = lumaTotal / Math.max(1, lumaField.length);
  const guidanceMidtone = guidanceTotal / Math.max(1, guidanceField.length);
  const texture = sourceCtx.createImageData(width, height);
  const pixels = texture.data;
  const random = seededRandom(config.seed);
  const defects = makeDefects(config, canvas.width, canvas.height, random, field);
  const waves = makeWaves(config, random);
  const kinkCount = Math.max(1, Math.min(24, Math.round(config.defectPairs)));
  const tangentLength = Math.max(canvas.width, canvas.height);
  const josephsonKinks = Array.from({ length: kinkCount }, (_, kink) => ({
    position: -tangentLength / 2 +
      ((kink + 1) / (kinkCount + 1)) * tangentLength +
      (random() - 0.5) * config.grainSize * 0.35,
    polarity: config.josephsonPolarity === "positive"
      ? 1
      : config.josephsonPolarity === "mixed"
        ? (random() > 0.5 ? 1 : -1)
        : kink % 2 === 0 ? 1 : -1,
  }));
  const imageKinks = field ? makeDefects({ ...config, structureInfluence: 100 },
    canvas.width, canvas.height, random, field).filter((_, i) => i % 2 === 0).map((point, i) => {
    const local = sampleGuidance(field, point.x / canvas.width, point.y / canvas.height);
    return { ...point, angle: Math.atan2(local[1], local[0]) / 2,
      strength: local[3], polarity: josephsonKinks[i].polarity };
  }) : [];
  const angle0 = (config.orientation * Math.PI) / 180;
  const analyzer = (config.analyzerAngle * Math.PI) / 180;
  const order = Math.max(0, Math.min(1, config.order / 100));
  const boundaryAmount = Math.max(0, Math.min(1, config.boundaryStrength / 100));
  const structureAmount = Math.max(0, Math.min(1, config.structureInfluence / 100));
  const sourceAmount = Math.max(0, Math.min(1, config.sourceInfluence / 100));
  const colorAmount = config.palette === "full-color"
    ? 1 : fieldMode && config.palette === "monochrome"
      ? 0 : Math.max(0, Math.min(1, config.colorInfluence / 100));
  const [dark, light] = paletteColors(config);
  const grainSize = Math.max(0.5, config.grainSize);
  const domainEnabled = config.style === "grains" || config.style === "hybrid";
  const defectEnabled = config.style === "defects" || config.style === "hybrid";
  const waveEnabled = config.style === "interference" || config.style === "hybrid";
  const josephsonEnabled = config.style === "josephson";
  const domainAngle = (config.orientation * Math.PI) / 180;
  const domainCos = Math.cos(domainAngle);
  const domainSin = Math.sin(domainAngle);
  const seedPhaseA = random() * TAU;
  const seedPhaseB = random() * TAU;
  const disorderAmount = 1 - order;

  for (let sy = 0; sy < height; sy++) {
    if (sy % Math.max(1, Math.floor(height / 20)) === 0) onProgress?.(15 + Math.round(sy / height * 80));
    const y = ((sy + 0.5) / height) * canvas.height;
    for (let sx = 0; sx < width; sx++) {
      const x = ((sx + 0.5) / width) * canvas.width;
      const index = (sy * width + sx) * 4;
      const sourceLuma = lumaField[sy * width + sx];
      const guidance = guidanceField[sy * width + sx];
      const local = field ? sampleGuidance(field, (sx + 0.5) / width, (sy + 0.5) / height) : null;
      const localTone = local ? local[2] : sourceLuma;
      const imageAngle = local && Math.hypot(local[0], local[1]) > 1e-8
        ? Math.atan2(local[1], local[0]) / 2 : angle0;
      const left = Math.max(0, sx - 1);
      const right = Math.min(width - 1, sx + 1);
      const top = Math.max(0, sy - 1);
      const bottom = Math.min(height - 1, sy + 1);
      const tl = guidanceField[top * width + left];
      const tc = guidanceField[top * width + sx];
      const tr = guidanceField[top * width + right];
      const ml = guidanceField[sy * width + left];
      const mr = guidanceField[sy * width + right];
      const bl = guidanceField[bottom * width + left];
      const bc = guidanceField[bottom * width + sx];
      const br = guidanceField[bottom * width + right];
      const gradientX = (tr + 2 * mr + br - tl - 2 * ml - bl) / 8;
      const gradientY = (bl + 2 * bc + br - tl - 2 * tc - tr) / 8;
      const edgeMagnitude = Math.hypot(gradientX, gradientY);
      const edgeResponse = Math.max(0, Math.min(1, (edgeMagnitude - 0.001) / 0.035));
      const contourAngle = Math.atan2(gradientY, gradientX) + Math.PI / 2;
      let director = angle0;

      if (defectEnabled) {
        for (const defect of defects) {
          director += defect.charge * Math.atan2(y - defect.y, x - defect.x);
        }
      }

      if (domainEnabled) {
        const rx = (x * domainCos + y * domainSin) / grainSize;
        const ry = (-x * domainSin + y * domainCos) / grainSize;
        const warp = 0.75 + boundaryAmount * 2.5;
        const n1 = Math.sin((rx + Math.sin(ry * 0.77 + seedPhaseA) * warp) * TAU);
        const n2 = Math.sin((ry + Math.sin(rx * 0.63 + seedPhaseB) * warp) * TAU);
        const boundaryField = Math.sin((n1 + n2) * (2.2 + boundaryAmount * 4.2));
        director += boundaryField * boundaryAmount * (0.45 + disorderAmount * 1.25);
      }

      if (waveEnabled) {
        let waveField = 0;
        let totalWeight = 0;
        for (const wave of waves) {
          const projection = (x * wave.cos + y * wave.sin) / wave.wavelength;
          waveField += Math.sin(projection * TAU + wave.phase) * wave.weight;
          totalWeight += wave.weight;
        }
        director += (waveField / Math.max(1, totalWeight)) * disorderAmount * 1.7;
      }

      if (sourceAmount > 0 && !fieldMode) {
        director += (sourceLuma - imageMidtone) * sourceAmount * 2.2;
      }
      if (!fieldMode) director += (guidance - guidanceMidtone) * structureAmount * TAU;
      if (fieldMode && field) {
        const guidedAngle = imageAngle + angle0;
        const coherentMix = structureAmount * (0.35 + order * 0.65);
        director = Math.atan2(
          Math.sin(director * 2) * (1 - coherentMix) + Math.sin(guidedAngle * 2) * coherentMix,
          Math.cos(director * 2) * (1 - coherentMix) + Math.cos(guidedAngle * 2) * coherentMix,
        ) / 2;
        director += (localTone - field.mean) * sourceAmount * TAU * 1.2;
      } else if (structureAmount > 0 && edgeResponse > 0) {
        // Nematic directions are unoriented: blend doubled angles so contour
        // alignment stays continuous when the image edge direction flips by π.
        const edgeMix = structureAmount * edgeResponse;
        const doubledDirector = director * 2;
        const doubledContour = contourAngle * 2;
        const xAxis = Math.cos(doubledDirector) * (1 - edgeMix) +
          Math.cos(doubledContour) * edgeMix;
        const yAxis = Math.sin(doubledDirector) * (1 - edgeMix) +
          Math.sin(doubledContour) * edgeMix;
        director = Math.atan2(yAxis, xAxis) / 2;
      }

      let intensity: number;
      if (josephsonEnabled) {
        // A gently wavy 0–π interface with localized, alternating or
        // same-polarity semifluxon-like phase kinks along the boundary.
        const centeredX = x - canvas.width / 2;
        const centeredY = y - canvas.height / 2;
        const u = centeredX * domainCos + centeredY * domainSin;
        const v = -centeredX * domainSin + centeredY * domainCos;
        const boundaryWobble = Math.sin((v / grainSize) * TAU + seedPhaseA) *
          grainSize * 0.8 * boundaryAmount;
        const signedDistance = u - boundaryWobble;
        const transitionWidth = Math.max(1, grainSize * (0.025 + (1 - order) * 0.12));
        const stepT = Math.max(0, Math.min(1, (signedDistance + transitionWidth) / (2 * transitionWidth)));
        const generatedPhase = Math.PI * (stepT * stepT * (3 - 2 * stepT));
        const imagePhase = Math.PI * Math.max(
          0,
          Math.min(1, field
            ? (localTone - (field.mean - (0.04 + (1 - order) * 0.4) / 2)) / (0.04 + (1 - order) * 0.4)
            : (guidance - (guidanceMidtone - 0.12)) / 0.24),
        );
        // Image-guided Josephson has no screen-wide diagonal interface.
        // Its domains come entirely from source regions; disturbances sit at
        // source features and use the local image tangent, not a global axis.
        let phase = field ? Math.PI / 2 * (1 - structureAmount) + imagePhase * structureAmount :
          generatedPhase * (1 - structureAmount) + imagePhase * structureAmount;
        const nearBoundary = field
          ? Math.exp(-Math.abs(localTone - field.mean) / 0.12)
          : Math.exp(-Math.abs(signedDistance) / Math.max(1, grainSize * 0.48));
        if (field) {
          const radius = Math.max(4, grainSize * 0.55);
          for (const kink of imageKinks) {
            const dx = x - kink.x, dy = y - kink.y;
            const along = dx * Math.cos(kink.angle + angle0) + dy * Math.sin(kink.angle + angle0);
            const envelope = Math.exp(-(dx * dx + dy * dy) / (2 * radius * radius));
            phase += kink.polarity * Math.PI * Math.tanh(along / (radius * 0.25)) *
              envelope * nearBoundary * boundaryAmount * kink.strength * structureAmount;
          }
        } else {
          for (const kink of josephsonKinks) {
            const alongBoundary = 0.5 + 0.5 * Math.tanh((v - kink.position) / Math.max(1, grainSize * 0.14));
            phase += kink.polarity * Math.PI * alongBoundary * nearBoundary;
          }
        }
        if (sourceAmount > 0) phase += ((field ? localTone : sourceLuma) - 0.5) * sourceAmount * Math.PI;
        intensity = 0.5 + 0.5 * Math.cos(phase - analyzer);
      } else {
        // Crossed-polarizer response for a nematic director. Half-charge
        // defects form two brushes; integer charges form four, without a fixed
        // global vortex count.
        const opticalPhase = 2 * (director - analyzer);
        intensity = Math.sin(opticalPhase) ** 2;
      }
      const contrast = 0.55 + (Math.max(0, Math.min(100, config.contrast)) / 100) * 3.1;
      intensity = Math.max(0, Math.min(1, (intensity - 0.5) * contrast + 0.5));
      if (sourceAmount > 0 && !fieldMode) {
        intensity = intensity * (1 - sourceAmount * 0.65) + sourceLuma * sourceAmount * 0.65;
      }
      if (structureAmount > 0 && !josephsonEnabled && !fieldMode) {
        // Give strong source contours their own visible response, in addition
        // to steering the local nematic director along those contours.
        const contourInk = Math.min(1, edgeResponse * structureAmount * 0.2);
        intensity = intensity * (1 - contourInk) + contourInk;
      }

      const patternR = dark[0] + (light[0] - dark[0]) * intensity;
      const patternG = dark[1] + (light[1] - dark[1]) * intensity;
      const patternB = dark[2] + (light[2] - dark[2]) * intensity;
      // Source hue colors a newly generated intensity field; this is not just
      // the original RGB image multiplied by a mild brightness gain.
      let colorR = source[index], colorG = source[index + 1], colorB = source[index + 2];
      if (field) {
        // Reuse a small extracted image palette, not the pixel's RGB value.
        // Regional field coordinates select colors; generated optics set value.
        const position = (0.5 + 0.5 * Math.sin(imageAngle * 2 + localTone * TAU)) * (field.palette.length - 1);
        const a = Math.floor(position), b = Math.min(field.palette.length - 1, a + 1), t = position - a;
        [colorR, colorG, colorB] = field.palette[a].map((v, c) => v * (1 - t) + field.palette[b][c] * t);
      }
      const peak = Math.max(colorR, colorG, colorB);
      const generatedValue = 255 * (0.06 + intensity * 0.94);
      const imageR = generatedValue * (peak < 8 ? 1 : colorR / peak);
      const imageG = generatedValue * (peak < 8 ? 1 : colorG / peak);
      const imageB = generatedValue * (peak < 8 ? 1 : colorB / peak);
      const r = patternR * (1 - colorAmount) + imageR * colorAmount;
      const g = patternG * (1 - colorAmount) + imageG * colorAmount;
      const b = patternB * (1 - colorAmount) + imageB * colorAmount;
      pixels[index] = r;
      pixels[index + 1] = g;
      pixels[index + 2] = b;
      pixels[index + 3] = 255;
    }
  }

  sourceCtx.putImageData(texture, 0, 0);
  outputCtx.save();
  // Hide the visible base only after all source measurements are captured.
  // The input image continues driving the generated field at zero visibility.
  outputCtx.globalCompositeOperation = "source-over";
  outputCtx.filter = "none";
  outputCtx.globalAlpha = 1 - Math.max(0, Math.min(1, (config.underlyingVisibility ?? 100) / 100));
  outputCtx.fillStyle = "#000000";
  outputCtx.fillRect(0, 0, canvas.width, canvas.height);
  outputCtx.globalAlpha = Math.max(0, Math.min(1, config.opacity / 100));
  outputCtx.globalCompositeOperation = config.blendMode;
  outputCtx.filter = config.softness > 0 ? `blur(${config.softness}px)` : "none";
  outputCtx.drawImage(sourceCanvas, 0, 0, canvas.width, canvas.height);
  outputCtx.restore();
  onProgress?.(100);
}
