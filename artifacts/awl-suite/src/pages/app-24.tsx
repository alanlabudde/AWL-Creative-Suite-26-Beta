import { useRef, useState, useEffect, useCallback } from "react";
import { saveCanvasAs } from "@/lib/saveWithWatermark";
import { Link } from "wouter";
import { Home, Download, Upload, X, ChevronRight, ChevronLeft, Undo2, Redo2, Eye, Shuffle } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Slider } from "@/components/ui/slider";
import { Checkbox } from "@/components/ui/checkbox";
import { Label } from "@/components/ui/label";
import { Input } from "@/components/ui/input";
import { Separator } from "@/components/ui/separator";
import {
  DEFAULT_OPTICAL_TEXTURE,
  drawOpticalTexture,
  opticalSampleEdge,
  scaleOpticalConfig,
  type OpticalTextureConfig,
} from "./app24/opticalTexture";
import { OpticalRenderer } from "./app24/opticalRenderer";
import {
  Select,
  SelectContent,
  SelectItem,
  SelectTrigger,
  SelectValue,
} from "@/components/ui/select";

// ─── Types ────────────────────────────────────────────────────────────────────

interface EffectsConfig {
  // Mezzotint Overlay
  enableMezzotint: boolean;
  mezzotintColor: string;
  mezzotintIntensity: number;
  mezzotintDotSize: number;
  mezzotintClumping: number;

  // Noise Filter
  enableNoiseFilter: boolean;
  noisePixelSize: number;
  noisePercentage: number;
  noiseOpacity: number;
  noiseFrequencyVariation: number;
  noiseClumping: number;

  // Dithering
  enableDithering: boolean;
  ditherDotSize: number;
  ditherIntensity: number;

  // Graphic Effects
  enableSilhouette: boolean;
  enableGlow: boolean;
  glowIntensity: number;
  enableInversion: boolean;
  enableScratch: boolean;
  enableDust: boolean;
  dustIntensity: number;
  dustSize: number;
  enableSolarization: boolean;
  enableHSLShift: boolean;
  hueShift: number;
  saturationShift: number;
  lightnessShift: number;
  channelRemap: "normal" | "swap-rb" | "swap-gr" | "grayscale-lum" | "grayscale-avg" | "invert-channels";
  sharpening: number;
  opticalTexture: OpticalTextureConfig;

  // ── Future effect slots ──────────────────────────────────────────────────
  // Add new fields here; default them in DEFAULT_CONFIG below.
  // Each section in the panel is isolated so adding a new one is just
  // appending a new <Section> block in the EffectsPanel component.
}

const DEFAULT_CONFIG: EffectsConfig = {
  enableMezzotint: false,
  mezzotintColor: "#000000",
  mezzotintIntensity: 50,
  mezzotintDotSize: 3,
  mezzotintClumping: 30,

  enableNoiseFilter: false,
  noisePixelSize: 2,
  noisePercentage: 30,
  noiseOpacity: 0.5,
  noiseFrequencyVariation: 20,
  noiseClumping: 0,

  enableDithering: false,
  ditherDotSize: 2,
  ditherIntensity: 50,

  enableSilhouette: false,
  enableGlow: false,
  glowIntensity: 30,
  enableInversion: false,
  enableScratch: false,
  enableDust: false,
  dustIntensity: 30,
  dustSize: 30,
  enableSolarization: false,
  enableHSLShift: false,
  hueShift: 0,
  saturationShift: 0,
  lightnessShift: 0,
  channelRemap: "normal",
  sharpening: 0,
  opticalTexture: DEFAULT_OPTICAL_TEXTURE,
};

// ─── Helpers ─────────────────────────────────────────────────────────────────

const hexToRgb = (hex: string) => {
  const r = /^#?([a-f\d]{2})([a-f\d]{2})([a-f\d]{2})$/i.exec(hex);
  return r
    ? { r: parseInt(r[1], 16), g: parseInt(r[2], 16), b: parseInt(r[3], 16) }
    : { r: 0, g: 0, b: 0 };
};

const simplexNoise = (x: number, y: number): number => {
  const n = Math.sin(x * 12.9898 + y * 78.233) * 43758.5453;
  return n - Math.floor(n);
};

function containImageRect(
  sourceWidth: number,
  sourceHeight: number,
  targetWidth: number,
  targetHeight: number,
): { x: number; y: number; width: number; height: number } {
  if (
    sourceWidth <= 0 || sourceHeight <= 0 ||
    targetWidth <= 0 || targetHeight <= 0
  ) {
    return { x: 0, y: 0, width: targetWidth, height: targetHeight };
  }

  const scale = Math.min(targetWidth / sourceWidth, targetHeight / sourceHeight);
  const width = sourceWidth * scale;
  const height = sourceHeight * scale;
  return {
    x: (targetWidth - width) / 2,
    y: (targetHeight - height) / 2,
    width,
    height,
  };
}

// ─── Effects rendering engine ─────────────────────────────────────────────────

function applyAllEffects(
  canvas: HTMLCanvasElement,
  image: HTMLImageElement,
  cfg: EffectsConfig,
  mezzotintCache: HTMLCanvasElement | null,
  includeOptical = true,
) {
  const ctx = canvas.getContext("2d");
  if (!ctx) return;

  // 1. Fit the source without stretching it. Imported canvas dimensions normally
  // match the image aspect, but containment also protects imports with rotated
  // metadata or rounded dimensions from being elongated.
  ctx.clearRect(0, 0, canvas.width, canvas.height);
  const imageRect = containImageRect(
    image.naturalWidth || image.width,
    image.naturalHeight || image.height,
    canvas.width,
    canvas.height,
  );
  ctx.drawImage(image, imageRect.x, imageRect.y, imageRect.width, imageRect.height);

  // 2. Mezzotint overlay (drawn on top as a composited layer)
  if (cfg.enableMezzotint && mezzotintCache) {
    ctx.drawImage(mezzotintCache, 0, 0, canvas.width, canvas.height);
  }

  // 3. Noise filter (pixel manipulation)
  if (cfg.enableNoiseFilter) {
    const imageData = ctx.getImageData(0, 0, canvas.width, canvas.height);
    const data = imageData.data;
    const basePixelSize = Math.max(1, Math.round(cfg.noisePixelSize));
    const noiseThreshold = cfg.noisePercentage / 100;
    const clumpingIntensity = cfg.noiseClumping / 100;

    for (let i = 0; i < data.length; i += 4) {
      const pixelIdx = i / 4;
      const pixelX = pixelIdx % canvas.width;
      const pixelY = Math.floor(pixelIdx / canvas.width);
      let shouldApplyNoise = Math.random() < noiseThreshold;
      if (clumpingIntensity > 0 && cfg.noiseClumping > 0) {
        const clumpNoise = simplexNoise(
          pixelX * 0.01 * (1 + clumpingIntensity),
          pixelY * 0.01 * (1 + clumpingIntensity)
        );
        const clumpThreshold = clumpingIntensity * 0.5 + 0.25;
        shouldApplyNoise = clumpNoise > (1 - noiseThreshold) && clumpNoise > clumpThreshold;
      }
      if (shouldApplyNoise) {
        const noise = Math.random() > 0.5 ? 255 : 0;
        data[i]     = Math.round(data[i]     + (noise - 128) * cfg.noiseOpacity);
        data[i + 1] = Math.round(data[i + 1] + (noise - 128) * cfg.noiseOpacity);
        data[i + 2] = Math.round(data[i + 2] + (noise - 128) * cfg.noiseOpacity);
      }
    }

    // Pixelation pass
    const pixelData = imageData.data;
    const tempData = new Uint8ClampedArray(pixelData);
    const freqVar = cfg.noiseFrequencyVariation / 100;
    for (let y = 0; y < canvas.height; y += basePixelSize) {
      for (let x = 0; x < canvas.width; x += basePixelSize) {
        let pixelSize = basePixelSize;
        if (freqVar > 0) {
          const varNoise = simplexNoise(x * 0.02, y * 0.02);
          pixelSize = Math.max(1, Math.round(basePixelSize * (1 + (varNoise - 0.5) * freqVar)));
        }
        let r = 0, g = 0, b = 0, a = 0, count = 0;
        for (let py = 0; py < pixelSize && y + py < canvas.height; py++) {
          for (let px = 0; px < pixelSize && x + px < canvas.width; px++) {
            const idx = ((y + py) * canvas.width + (x + px)) * 4;
            r += tempData[idx]; g += tempData[idx + 1];
            b += tempData[idx + 2]; a += tempData[idx + 3];
            count++;
          }
        }
        if (count > 0) {
          r = Math.round(r / count); g = Math.round(g / count);
          b = Math.round(b / count); a = Math.round(a / count);
          for (let py = 0; py < pixelSize && y + py < canvas.height; py++) {
            for (let px = 0; px < pixelSize && x + px < canvas.width; px++) {
              const idx = ((y + py) * canvas.width + (x + px)) * 4;
              pixelData[idx] = r; pixelData[idx + 1] = g;
              pixelData[idx + 2] = b; pixelData[idx + 3] = a;
            }
          }
        }
      }
    }
    ctx.putImageData(imageData, 0, 0);
  }

  // 4. Dithering
  if (cfg.enableDithering && cfg.ditherIntensity > 0) {
    const ditherImageData = ctx.getImageData(0, 0, canvas.width, canvas.height);
    const ditherData = ditherImageData.data;
    const dotSize = Math.max(1, Math.round(cfg.ditherDotSize));
    const bayerPattern = [[0, 128], [192, 64]];
    const scale = cfg.ditherIntensity / 100;
    for (let i = 0; i < ditherData.length; i += 4) {
      const pixelIdx = i / 4;
      const bx = Math.floor((pixelIdx % canvas.width) / dotSize) % 2;
      const by = Math.floor(Math.floor(pixelIdx / canvas.width) / dotSize) % 2;
      const dv = ((bayerPattern[by][bx] / 255) - 0.5) * scale;
      ditherData[i]     = Math.max(0, Math.min(255, Math.round(ditherData[i]     + dv * 127)));
      ditherData[i + 1] = Math.max(0, Math.min(255, Math.round(ditherData[i + 1] + dv * 127)));
      ditherData[i + 2] = Math.max(0, Math.min(255, Math.round(ditherData[i + 2] + dv * 127)));
    }
    ctx.putImageData(ditherImageData, 0, 0);
  }

  // 5. Pixel-level graphic effects (single getImageData pass where possible)
  const effectsImageData = ctx.getImageData(0, 0, canvas.width, canvas.height);
  const d = effectsImageData.data;

  // Silhouette
  if (cfg.enableSilhouette) {
    for (let i = 0; i < d.length; i += 4) {
      const bw = (d[i] * 0.299 + d[i + 1] * 0.587 + d[i + 2] * 0.114) > 127 ? 255 : 0;
      d[i] = bw; d[i + 1] = bw; d[i + 2] = bw;
    }
  }

  // Glow
  if (cfg.enableGlow && cfg.glowIntensity > 0) {
    const glowRadius = Math.max(1, Math.round((cfg.glowIntensity / 100) * 20));
    const glowStrength = cfg.glowIntensity * 1.2;
    const bloom = new Uint8ClampedArray(d.length);
    bloom.set(d);
    const sampleStep = cfg.glowIntensity > 50 ? 1 : 2;
    for (let i = 0; i < d.length; i += 4 * sampleStep) {
      const brightness = d[i] * 0.299 + d[i + 1] * 0.587 + d[i + 2] * 0.114;
      if (brightness > 200) {
        const pi = i / 4;
        const px = pi % canvas.width;
        const py = Math.floor(pi / canvas.width);
        const dirs = [
          [0, -glowRadius], [0, glowRadius], [-glowRadius, 0], [glowRadius, 0],
          [-glowRadius, -glowRadius], [glowRadius, -glowRadius],
          [-glowRadius, glowRadius], [glowRadius, glowRadius],
        ];
        dirs.forEach(([dx, dy]) => {
          const nx = (px + dx + canvas.width) % canvas.width;
          const ny = (py + dy + canvas.height) % canvas.height;
          const ni = (ny * canvas.width + nx) * 4;
          const ga = glowStrength * 0.5;
          bloom[ni]     = Math.min(255, bloom[ni]     + ga);
          bloom[ni + 1] = Math.min(255, bloom[ni + 1] + ga);
          bloom[ni + 2] = Math.min(255, bloom[ni + 2] + ga);
        });
      }
    }
    for (let i = 0; i < d.length; i += 4) {
      d[i] = bloom[i]; d[i + 1] = bloom[i + 1]; d[i + 2] = bloom[i + 2];
    }
  }

  // Inversion
  if (cfg.enableInversion) {
    for (let i = 0; i < d.length; i += 4) {
      d[i] = 255 - d[i]; d[i + 1] = 255 - d[i + 1]; d[i + 2] = 255 - d[i + 2];
    }
  }

  // Solarization (Man Ray)
  if (cfg.enableSolarization) {
    for (let i = 0; i < d.length; i += 4) {
      const brightness = d[i] * 0.299 + d[i + 1] * 0.587 + d[i + 2] * 0.114;
      if (brightness < 128) {
        d[i] = 255 - d[i]; d[i + 1] = 255 - d[i + 1]; d[i + 2] = 255 - d[i + 2];
      }
    }
  }

  // Sharpening
  if (cfg.sharpening > 0) {
    const sharpenAmt = cfg.sharpening / 100;
    const tmp = new Uint8ClampedArray(d.length);
    tmp.set(d);
    for (let i = 0; i < d.length; i += 4) {
      const pi = i / 4;
      const px = pi % canvas.width;
      const py = Math.floor(pi / canvas.width);
      const ri = (py * canvas.width + ((px + 1) % canvas.width)) * 4;
      const li = (py * canvas.width + ((px - 1 + canvas.width) % canvas.width)) * 4;
      const di = (((py + 1) % canvas.height) * canvas.width + px) * 4;
      const ui = (((py - 1 + canvas.height) % canvas.height) * canvas.width + px) * 4;
      for (let c = 0; c < 3; c++) {
        const avg = (tmp[ri + c] + tmp[li + c] + tmp[di + c] + tmp[ui + c]) / 4;
        d[i + c] = Math.max(0, Math.min(255, Math.round(d[i + c] + (d[i + c] - avg) * sharpenAmt * 0.5)));
      }
    }
  }

  // Dust & Debris
  if (cfg.enableDust && cfg.dustIntensity > 0) {
    const dustDensity = (cfg.dustIntensity / 100) * 0.05;
    const dustRadius = Math.max(1, Math.round((cfg.dustSize / 100) * 5));
    for (let i = 0; i < d.length; i += 4) {
      if (Math.random() < dustDensity) {
        const pi = i / 4;
        const px = pi % canvas.width;
        const py = Math.floor(pi / canvas.width);
        const op = Math.random() * 0.4;
        const dc = Math.random() > 0.5 ? 255 : 0;
        for (let c = 0; c < 3; c++) d[i + c] = Math.round(d[i + c] * (1 - op) + dc * op);
        for (let dy = -dustRadius; dy <= dustRadius; dy++) {
          for (let dx = -dustRadius; dx <= dustRadius; dx++) {
            if (dx === 0 && dy === 0) continue;
            const nx = (px + dx + canvas.width) % canvas.width;
            const ny = (py + dy + canvas.height) % canvas.height;
            const ni = (ny * canvas.width + nx) * 4;
            const fo = op * (1 - Math.sqrt(dx * dx + dy * dy) / (dustRadius * 1.5));
            if (fo > 0.01) {
              for (let c = 0; c < 3; c++) d[ni + c] = Math.round(d[ni + c] * (1 - fo) + dc * fo);
            }
          }
        }
      }
    }
  }

  // Scratches
  if (cfg.enableScratch) {
    const numScratches = Math.floor(Math.random() * 3) + 1;
    for (let s = 0; s < numScratches; s++) {
      const sx = Math.random() * canvas.width;
      const sy = Math.random() * canvas.height;
      const len = Math.random() * 200 + 50;
      const angle = Math.random() * Math.PI * 2;
      for (let step = 0; step < len; step++) {
        const x = Math.round(sx + Math.cos(angle) * step);
        const y = Math.round(sy + Math.sin(angle) * step);
        if (x >= 0 && x < canvas.width && y >= 0 && y < canvas.height) {
          const idx = (y * canvas.width + x) * 4;
          const sc = 200 + Math.random() * 55;
          for (let c = 0; c < 3; c++) {
            d[idx + c] = Math.max(0, Math.min(255, Math.round(d[idx + c] * 0.6 + sc * 0.4)));
          }
        }
      }
    }
  }

  // HSL Shift
  if (cfg.enableHSLShift) {
    for (let i = 0; i < d.length; i += 4) {
      const r = d[i], g = d[i + 1], b = d[i + 2];
      const max = Math.max(r, g, b) / 255;
      const min = Math.min(r, g, b) / 255;
      let l = (max + min) / 2;
      let h = 0, s = 0;
      if (max !== min) {
        const diff = max - min;
        s = l > 0.5 ? diff / (2 - max - min) : diff / (max + min);
        switch (max) {
          case r / 255: h = (g / 255 - b / 255) / diff + (g < b ? 6 : 0); break;
          case g / 255: h = (b / 255 - r / 255) / diff + 2; break;
          case b / 255: h = (r / 255 - g / 255) / diff + 4; break;
        }
        h /= 6;
      }
      h = ((h * 360 + cfg.hueShift + 360) % 360);
      s = Math.max(0, Math.min(1, s + cfg.saturationShift / 100));
      const lShift = Math.max(-1, Math.min(1, cfg.lightnessShift / 100));
      l = l + (lShift > 0 ? (1 - l) * lShift : l * lShift);
      const c2 = (1 - Math.abs(2 * l - 1)) * s;
      const hp = h / 60;
      const x2 = c2 * (1 - Math.abs(hp % 2 - 1));
      let r2 = 0, g2 = 0, b2 = 0;
      if (hp < 1) { r2 = c2; g2 = x2; }
      else if (hp < 2) { r2 = x2; g2 = c2; }
      else if (hp < 3) { g2 = c2; b2 = x2; }
      else if (hp < 4) { g2 = x2; b2 = c2; }
      else if (hp < 5) { r2 = x2; b2 = c2; }
      else { r2 = c2; b2 = x2; }
      const m = l - c2 / 2;
      d[i] = Math.round((r2 + m) * 255);
      d[i + 1] = Math.round((g2 + m) * 255);
      d[i + 2] = Math.round((b2 + m) * 255);
    }
  }

  // Channel Remap
  if (cfg.channelRemap !== "normal") {
    for (let i = 0; i < d.length; i += 4) {
      const r = d[i], g = d[i + 1], b = d[i + 2];
      switch (cfg.channelRemap) {
        case "swap-rb":   d[i] = b; d[i + 2] = r; break;
        case "swap-gr":   d[i] = g; d[i + 1] = r; break;
        case "grayscale-lum": { const lum = Math.round(0.299 * r + 0.587 * g + 0.114 * b); d[i] = lum; d[i+1] = lum; d[i+2] = lum; break; }
        case "grayscale-avg": { const avg = Math.round((r + g + b) / 3); d[i] = avg; d[i+1] = avg; d[i+2] = avg; break; }
        case "invert-channels": d[i] = 255 - b; d[i + 1] = 255 - r; d[i + 2] = 255 - g; break;
      }
    }
  }

  ctx.putImageData(effectsImageData, 0, 0);
  if (includeOptical) drawOpticalTexture(canvas, cfg.opticalTexture);
}

// Generate a mezzotint overlay canvas
function buildMezzotintCache(
  width: number,
  height: number,
  cfg: EffectsConfig
): HTMLCanvasElement {
  const cache = document.createElement("canvas");
  cache.width = width;
  cache.height = height;
  const ctx = cache.getContext("2d");
  if (!ctx) return cache;

  const rgb = hexToRgb(cfg.mezzotintColor);
  const dotsPerArea = (cfg.mezzotintIntensity / 100) * 20;
  const totalArea = width * height;
  const numDots = Math.floor((totalArea / 10000) * dotsPerArea);
  const clumpingFactor = cfg.mezzotintClumping / 100;
  const numClusters = Math.max(1, Math.floor(50 * (1 - clumpingFactor * 0.9)));
  const clusters: { x: number; y: number }[] = [];
  for (let i = 0; i < numClusters; i++) {
    clusters.push({ x: Math.random() * width, y: Math.random() * height });
  }
  for (let i = 0; i < numDots; i++) {
    let x: number, y: number;
    if (clumpingFactor > 0 && clusters.length > 0) {
      const cl = clusters[Math.floor(Math.random() * clusters.length)];
      const spread = (1 - clumpingFactor) * 200 + 20;
      const angle = Math.random() * Math.PI * 2;
      const dist = (Math.random() + Math.random()) * spread / 2;
      x = ((cl.x + Math.cos(angle) * dist) % width + width) % width;
      y = ((cl.y + Math.sin(angle) * dist) % height + height) % height;
    } else {
      x = Math.random() * width;
      y = Math.random() * height;
    }
    const op = 0.6 * (0.3 + Math.random() * 0.7);
    const sz = cfg.mezzotintDotSize * (0.7 + Math.random() * 0.6);
    ctx.fillStyle = `rgba(${rgb.r},${rgb.g},${rgb.b},${op})`;
    ctx.beginPath();
    ctx.arc(x, y, sz / 2, 0, Math.PI * 2);
    ctx.fill();
  }
  return cache;
}

// ─── Section heading helper ───────────────────────────────────────────────────

function SectionHeading({ title }: { title: string }) {
  return <h2 className="text-sm font-semibold text-slate-200 uppercase tracking-wider">{title}</h2>;
}

// ─── Slider row helper ────────────────────────────────────────────────────────

function SliderRow({
  label,
  value,
  min,
  max,
  step,
  format,
  onChange,
  testId,
}: {
  label: string;
  value: number;
  min: number;
  max: number;
  step: number;
  format?: (v: number) => string;
  onChange: (v: number) => void;
  testId?: string;
}) {
  return (
    <div className="space-y-1">
      <div className="flex items-center justify-between">
        <Label className="text-xs text-slate-300">{label}</Label>
        <span className="text-xs font-mono text-slate-400">
          {format ? format(value) : value}
        </span>
      </div>
      <Slider
        min={min}
        max={max}
        step={step}
        value={[value]}
        onValueChange={([v]) => onChange(v)}
        data-testid={testId}
      />
    </div>
  );
}

// ─── Toggle row helper ────────────────────────────────────────────────────────

function ToggleRow({
  label,
  checked,
  onChange,
  testId,
}: {
  label: string;
  checked: boolean;
  onChange: (v: boolean) => void;
  testId?: string;
}) {
  return (
    <div className="flex items-center justify-between py-0.5">
      <Label className="text-xs text-slate-300 cursor-pointer">{label}</Label>
      <Checkbox
        checked={checked}
        onCheckedChange={(v) => onChange(v === true)}
        data-testid={testId}
      />
    </div>
  );
}

const OPTICAL_QUALITIES = ["ultra", "fast", "balanced", "high", "full"] as const;
const OPTICAL_QUALITY_NAMES = ["Ultra draft", "Draft", "Standard", "Fine", "Full output attempt"];

function OpticalTextureControls({
  optical,
  onChange,
  onRegenerate,
  onFullExport,
  fullExportLabel,
  fullExportBusy,
  previewDimensions,
}: {
  optical: OpticalTextureConfig;
  onChange: (patch: Partial<OpticalTextureConfig>) => void;
  onRegenerate: () => void;
  onFullExport: () => void;
  fullExportLabel: string;
  fullExportBusy: boolean;
  previewDimensions: string;
}) {
  return (
    <div className="space-y-3" data-testid="section-optical-texture">
      <div className="flex items-center justify-between">
        <SectionHeading title="Optical Texture" />
        <Checkbox
          checked={optical.enabled}
          onCheckedChange={(v) => onChange({ enabled: v === true })}
          data-testid="checkbox-optical-texture"
        />
      </div>
      {optical.enabled && (
        <div className="space-y-3 pl-1">
          <p className="text-xs leading-snug text-slate-400">
            Image-guided mode builds a smooth orientation field and a small image-derived palette, without copying the photograph into the texture.
          </p>
          <div className="space-y-1">
            <Label className="text-xs text-slate-300">Image mapping</Label>
            <Select value={optical.mapping} onValueChange={v => onChange({ mapping: v as OpticalTextureConfig["mapping"] })}>
              <SelectTrigger className="bg-slate-800 border-slate-600 text-slate-200" data-testid="select-optical-mapping"><SelectValue /></SelectTrigger>
              <SelectContent className="bg-slate-800 border-slate-600 text-slate-200">
                <SelectItem value="field">Image-guided texture</SelectItem>
                <SelectItem value="legacy">Previous overlay-style experiment</SelectItem>
              </SelectContent>
            </Select>
          </div>
          <SliderRow label="Preview quality"
            value={Math.max(0, OPTICAL_QUALITIES.indexOf(optical.detail))}
            min={0} max={4} step={1}
            format={v => OPTICAL_QUALITY_NAMES[v]}
            onChange={v => onChange({ detail: OPTICAL_QUALITIES[v] })}
            testId="slider-optical-quality" />
          <p className="text-xs leading-snug text-slate-400">
            Ultra draft is fastest. Full attempts the selected output resolution. Save at the top saves this preview at its actual dimensions.
          </p>
          <p className="text-xs text-cyan-200" data-testid="optical-preview-dimensions">{previewDimensions}</p>
          <Button size="sm" variant="outline" className="w-full border-slate-600 text-slate-200"
            onClick={onFullExport} disabled={fullExportBusy} data-testid="button-optical-full-export">
            <Download className="mr-1 h-3 w-3" />{fullExportLabel}
          </Button>
          <p className="text-xs leading-snug text-slate-400">
            Optional: prepare full output without changing your draft. When ready, tap this button again to save the full JPEG.
          </p>

          <div className="space-y-1">
            <Label className="text-xs text-slate-300">Field type</Label>
            <Select
              value={optical.style}
              onValueChange={(v) => onChange({ style: v as OpticalTextureConfig["style"] })}
            >
              <SelectTrigger className="bg-slate-800 border-slate-600 text-slate-200" data-testid="select-optical-style">
                <SelectValue />
              </SelectTrigger>
              <SelectContent className="bg-slate-800 border-slate-600 text-slate-200">
                <SelectItem value="defects">Nematic defects</SelectItem>
                <SelectItem value="grains">Grain domains</SelectItem>
                <SelectItem value="interference">Interference fringes</SelectItem>
                <SelectItem value="hybrid">Hybrid field</SelectItem>
                <SelectItem value="josephson">Josephson 0–π boundary</SelectItem>
              </SelectContent>
            </Select>
          </div>

          {(optical.style === "defects" || optical.style === "hybrid" || optical.style === "josephson") && (
            <SliderRow
              label={optical.style === "josephson" ? "Semifluxon kinks" : "Defect pairs"}
              value={optical.defectPairs}
              min={1}
              max={24}
              step={1}
              format={(v) => `${v}`}
              onChange={(v) => onChange({ defectPairs: v })}
              testId="slider-optical-defects"
            />
          )}

          {(optical.style === "defects" || optical.style === "hybrid") && (
            <div className="space-y-1">
              <Label className="text-xs text-slate-300">Defect charge</Label>
              <Select
                value={optical.chargeMode}
                onValueChange={(v) => onChange({ chargeMode: v as OpticalTextureConfig["chargeMode"] })}
              >
                <SelectTrigger className="bg-slate-800 border-slate-600 text-slate-200" data-testid="select-optical-charge">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent className="bg-slate-800 border-slate-600 text-slate-200">
                  <SelectItem value="half">Half charge (±½)</SelectItem>
                  <SelectItem value="integer">Integer charge (±1)</SelectItem>
                  <SelectItem value="mixed">Mixed charges</SelectItem>
                </SelectContent>
              </Select>
            </div>
          )}

          {optical.style === "josephson" && (
            <div className="space-y-1">
              <Label className="text-xs text-slate-300">Semifluxon polarity</Label>
              <Select
                value={optical.josephsonPolarity}
                onValueChange={(v) => onChange({ josephsonPolarity: v as OpticalTextureConfig["josephsonPolarity"] })}
              >
                <SelectTrigger className="bg-slate-800 border-slate-600 text-slate-200" data-testid="select-josephson-polarity">
                  <SelectValue />
                </SelectTrigger>
                <SelectContent className="bg-slate-800 border-slate-600 text-slate-200">
                  <SelectItem value="alternating">Alternating signs</SelectItem>
                  <SelectItem value="positive">Same sign</SelectItem>
                  <SelectItem value="mixed">Random signs</SelectItem>
                </SelectContent>
              </Select>
            </div>
          )}

          <SliderRow label="Grain / fringe scale" value={optical.grainSize} min={20} max={400} step={1}
            format={(v) => `${v}px`} onChange={(v) => onChange({ grainSize: v })}
            testId="slider-optical-scale" />
          <SliderRow label={optical.mapping === "field" && optical.style === "josephson" ? "Local kink rotation" : "Director angle"}
            value={optical.orientation} min={-180} max={180} step={1}
            format={(v) => `${v}°`} onChange={(v) => onChange({ orientation: v })}
            testId="slider-optical-orientation" />
          <SliderRow label={optical.style === "josephson" ? "Phase offset" : "Analyzer angle"}
            value={optical.analyzerAngle} min={-180} max={180} step={1}
            format={(v) => `${v}°`} onChange={(v) => onChange({ analyzerAngle: v })}
            testId="slider-optical-analyzer" />
          <SliderRow label="Order / coherence" value={optical.order} min={0} max={100} step={1}
            format={(v) => `${v}%`} onChange={(v) => onChange({ order: v })}
            testId="slider-optical-order" />
          {(optical.style === "grains" || optical.style === "hybrid" || optical.style === "josephson") && <SliderRow
            label={optical.style === "josephson"
              ? optical.mapping === "field" ? "Local boundary disturbance" : "Boundary waviness"
              : "Grain-boundary strength"}
            value={optical.boundaryStrength} min={0} max={100} step={1}
            format={(v) => `${v}%`} onChange={(v) => onChange({ boundaryStrength: v })}
            testId="slider-optical-boundary" />}
          {(optical.style === "interference" || optical.style === "hybrid") && (
            <SliderRow label="Wave count" value={optical.waveCount} min={1} max={8} step={1}
              format={(v) => `${v}`} onChange={(v) => onChange({ waveCount: v })}
              testId="slider-optical-waves" />
          )}
          <SliderRow label="Follow image contours" value={optical.structureInfluence} min={0} max={100} step={1}
            format={(v) => `${v}%`} onChange={(v) => onChange({ structureInfluence: v })}
            testId="slider-optical-structure" />
          <SliderRow label={optical.mapping === "field" ? "Image tone → field" : "Image brightness influence"} value={optical.sourceInfluence} min={0} max={100} step={1}
            format={(v) => `${v}%`} onChange={(v) => onChange({ sourceInfluence: v })}
            testId="slider-optical-source" />
          {optical.palette !== "full-color" && !(optical.mapping === "field" && optical.palette === "monochrome") && <SliderRow label={optical.mapping === "field" ? "Source palette blend" : "Use image colors"} value={optical.colorInfluence} min={0} max={100} step={1}
            format={(v) => `${v}%`} onChange={(v) => onChange({ colorInfluence: v })}
            testId="slider-optical-colors" />}
          <SliderRow label="Contrast" value={optical.contrast} min={0} max={100} step={1}
            format={(v) => `${v}%`} onChange={(v) => onChange({ contrast: v })}
            testId="slider-optical-contrast" />
          <SliderRow label="Texture opacity" value={optical.opacity} min={0} max={100} step={1}
            format={(v) => `${v}%`} onChange={(v) => onChange({ opacity: v })}
            testId="slider-optical-opacity" />
          <SliderRow label="Underlying image visibility" value={optical.underlyingVisibility} min={0} max={100} step={1}
            format={(v) => `${v}%`} onChange={(v) => onChange({ underlyingVisibility: v })}
            testId="slider-optical-underlying" />
          <p className="text-xs leading-snug text-slate-400">
            0% shows the texture on black without the original underneath. The image still drives the texture.
          </p>
          <SliderRow label="Softness" value={optical.softness} min={0} max={16} step={1}
            format={(v) => `${v}px`} onChange={(v) => onChange({ softness: v })}
            testId="slider-optical-softness" />

          <div className="space-y-1">
            <Label className="text-xs text-slate-300">Color treatment</Label>
            <Select
              value={optical.palette}
              onValueChange={(v) => onChange({ palette: v as OpticalTextureConfig["palette"] })}
            >
              <SelectTrigger className="bg-slate-800 border-slate-600 text-slate-200" data-testid="select-optical-palette">
                <SelectValue />
              </SelectTrigger>
              <SelectContent className="bg-slate-800 border-slate-600 text-slate-200">
                <SelectItem value="full-color">Full color (image palette)</SelectItem>
                <SelectItem value="monochrome">Monochrome</SelectItem>
                <SelectItem value="blue-amber">Polarized blue / amber</SelectItem>
                <SelectItem value="teal-magenta">Teal / magenta</SelectItem>
                <SelectItem value="custom">Custom two-color</SelectItem>
              </SelectContent>
            </Select>
          </div>
          {optical.palette === "custom" && (
            <div className="grid grid-cols-2 gap-3">
              <div className="space-y-1">
                <Label className="text-xs text-slate-300">Dark color</Label>
                <Input type="color" value={optical.darkColor}
                  onChange={(e) => onChange({ darkColor: e.target.value })}
                  className="h-8 w-full" data-testid="input-optical-dark-color" />
              </div>
              <div className="space-y-1">
                <Label className="text-xs text-slate-300">Light color</Label>
                <Input type="color" value={optical.lightColor}
                  onChange={(e) => onChange({ lightColor: e.target.value })}
                  className="h-8 w-full" data-testid="input-optical-light-color" />
              </div>
            </div>
          )}

          <div className="space-y-1">
            <Label className="text-xs text-slate-300">Composite</Label>
            <Select
              value={optical.blendMode}
              onValueChange={(v) => onChange({ blendMode: v as GlobalCompositeOperation })}
            >
              <SelectTrigger className="bg-slate-800 border-slate-600 text-slate-200" data-testid="select-optical-composite">
                <SelectValue />
              </SelectTrigger>
              <SelectContent className="bg-slate-800 border-slate-600 text-slate-200">
                <SelectItem value="source-over">Normal</SelectItem>
                <SelectItem value="screen">Screen</SelectItem>
                <SelectItem value="multiply">Multiply</SelectItem>
                <SelectItem value="overlay">Overlay</SelectItem>
                <SelectItem value="soft-light">Soft light</SelectItem>
                <SelectItem value="difference">Difference</SelectItem>
                <SelectItem value="exclusion">Exclusion</SelectItem>
              </SelectContent>
            </Select>
          </div>

          <Button
            size="sm"
            variant="outline"
            className="w-full border-slate-600 text-slate-200"
            onClick={onRegenerate}
            data-testid="button-optical-regenerate"
          >
            <Shuffle className="h-3 w-3 mr-1" />
            New arrangement
          </Button>
        </div>
      )}
    </div>
  );
}

// ─── Blend pixel math (shared by preview and apply) ──────────────────────────

function runBlendOnCanvas(
  canvas: HTMLCanvasElement,
  blendImage: HTMLImageElement,
  blendMode: BlendMode,
  blendStrength: number
): void {
  if (blendMode === "off" || blendStrength <= 0) return;
  const ctx = canvas.getContext("2d");
  if (!ctx) return;
  const w = canvas.width;
  const h = canvas.height;
  const t = blendStrength / 100;

  const blendCanvas = document.createElement("canvas");
  blendCanvas.width = w;
  blendCanvas.height = h;
  const blendCtx = blendCanvas.getContext("2d")!;
  const blendRect = containImageRect(
    blendImage.naturalWidth || blendImage.width,
    blendImage.naturalHeight || blendImage.height,
    w,
    h,
  );
  blendCtx.drawImage(blendImage, blendRect.x, blendRect.y, blendRect.width, blendRect.height);

  if (blendMode === "add" || blendMode === "subtract" || blendMode === "dissolve") {
    const origData = ctx.getImageData(0, 0, w, h);
    const blendData = blendCtx.getImageData(0, 0, w, h);
    const d = origData.data;
    const b = blendData.data;
    for (let i = 0; i < d.length; i += 4) {
      if (blendMode === "dissolve") {
        if (b[i + 3] > 0 && Math.random() < t) {
          d[i] = b[i]; d[i + 1] = b[i + 1]; d[i + 2] = b[i + 2];
        }
      } else {
        let r, g, bv;
        if (blendMode === "add") {
          r  = Math.min(255, d[i]     + b[i]);
          g  = Math.min(255, d[i + 1] + b[i + 1]);
          bv = Math.min(255, d[i + 2] + b[i + 2]);
        } else {
          r  = Math.max(0, d[i]     - b[i]);
          g  = Math.max(0, d[i + 1] - b[i + 1]);
          bv = Math.max(0, d[i + 2] - b[i + 2]);
        }
        d[i]     = Math.round(d[i]     * (1 - t) + r  * t);
        d[i + 1] = Math.round(d[i + 1] * (1 - t) + g  * t);
        d[i + 2] = Math.round(d[i + 2] * (1 - t) + bv * t);
      }
    }
    ctx.putImageData(origData, 0, 0);
  } else {
    const origData = ctx.getImageData(0, 0, w, h);
    const resultCanvas = document.createElement("canvas");
    resultCanvas.width = w;
    resultCanvas.height = h;
    const resultCtx = resultCanvas.getContext("2d")!;
    resultCtx.drawImage(canvas, 0, 0);
    resultCtx.globalCompositeOperation = blendMode as GlobalCompositeOperation;
    resultCtx.drawImage(blendCanvas, 0, 0);
    const blendedData = resultCtx.getImageData(0, 0, w, h);
    const orig = origData.data;
    const blended = blendedData.data;
    for (let i = 0; i < orig.length; i += 4) {
      orig[i]     = Math.round(orig[i]     * (1 - t) + blended[i]     * t);
      orig[i + 1] = Math.round(orig[i + 1] * (1 - t) + blended[i + 1] * t);
      orig[i + 2] = Math.round(orig[i + 2] * (1 - t) + blended[i + 2] * t);
    }
    ctx.putImageData(origData, 0, 0);
  }
}

// ─── Effects Panel ────────────────────────────────────────────────────────────

type BlendMode = "off" | "multiply" | "screen" | "overlay" | "soft-light" | "hard-light" |
  "darken" | "lighten" | "difference" | "exclusion" | "add" | "subtract" | "dissolve";

const BLEND_MODES: { value: BlendMode; label: string }[] = [
  { value: "off",       label: "Off"        },
  { value: "multiply",   label: "Multiply"   },
  { value: "screen",     label: "Screen"     },
  { value: "overlay",    label: "Overlay"    },
  { value: "soft-light", label: "Soft Light" },
  { value: "hard-light", label: "Hard Light" },
  { value: "darken",     label: "Darken"     },
  { value: "lighten",    label: "Lighten"    },
  { value: "difference", label: "Difference" },
  { value: "exclusion",  label: "Exclusion"  },
  { value: "add",        label: "Add"        },
  { value: "subtract",   label: "Subtract"   },
  { value: "dissolve",   label: "Dissolve"   },
];

// Compute CSS display dimensions so the canvas always fills the available space
// (like object-fit: contain — scale up small images, scale down large ones).
function computeDisplaySize(
  canvasW: number,
  canvasH: number,
  isPanelOpen: boolean
): { w: number; h: number } {
  const panelWidth = isPanelOpen ? 400 : 0;
  const availW = window.innerWidth - panelWidth - 40;
  const availH = window.innerHeight - 40;
  const scale = Math.min(availW / canvasW, availH / canvasH);
  return {
    w: Math.max(1, Math.round(canvasW * scale)),
    h: Math.max(1, Math.round(canvasH * scale)),
  };
}

function computeExportDimensions(
  sourceWidth: number,
  sourceHeight: number,
  maxLongEdge: number,
): { width: number; height: number } {
  const sourceLongEdge = Math.max(sourceWidth, sourceHeight);
  const scale = Math.min(1, maxLongEdge / Math.max(1, sourceLongEdge));
  return {
    width: Math.max(1, Math.round(sourceWidth * scale)),
    height: Math.max(1, Math.round(sourceHeight * scale)),
  };
}

function formatMegapixels(width: number, height: number): string {
  return `${((width * height) / 1_000_000).toFixed(1)} MP`;
}

function EffectsPanel({
  cfg,
  onChange,
  onClose,
  onExport,
  onImport,
  hasImage,
  blendImage,
  blendThumbUrl,
  blendMode,
  blendStrength,
  onBlendImageImport,
  onBlendModeChange,
  onBlendStrengthChange,
  onBlendPreview,
  onBlendApply,
  canUndo,
  canRedo,
  onUndo,
  onRedo,
  exportMaxLongEdge,
  exportWidth,
  exportHeight,
  resolutionWarning,
  onExportMaxLongEdgeChange,
  onOpticalChange,
  onOpticalRegenerate,
  exportLabel,
  exportBusy,
  onFullExport,
  fullExportLabel,
  fullExportBusy,
  previewDimensions,
}: {
  cfg: EffectsConfig;
  onChange: (patch: Partial<EffectsConfig>) => void;
  onClose: () => void;
  onExport: () => void;
  onImport: () => void;
  hasImage: boolean;
  blendImage: HTMLImageElement | null;
  blendThumbUrl: string | null;
  blendMode: BlendMode;
  blendStrength: number;
  onBlendImageImport: () => void;
  onBlendModeChange: (mode: BlendMode) => void;
  onBlendStrengthChange: (strength: number) => void;
  onBlendPreview: () => void;
  onBlendApply: () => void;
  canUndo: boolean;
  canRedo: boolean;
  onUndo: () => void;
  onRedo: () => void;
  exportMaxLongEdge: number;
  exportWidth: number;
  exportHeight: number;
  resolutionWarning: string | null;
  onExportMaxLongEdgeChange: (pixels: number) => void;
  onOpticalChange: (patch: Partial<OpticalTextureConfig>) => void;
  onOpticalRegenerate: () => void;
  exportLabel: string;
  exportBusy: boolean;
  onFullExport: () => void;
  fullExportLabel: string;
  fullExportBusy: boolean;
  previewDimensions: string;
}) {
  const optical = { ...DEFAULT_OPTICAL_TEXTURE, ...cfg.opticalTexture };

  return (
    <div
      className="fixed right-0 top-0 h-full w-[340px] md:w-[400px] bg-slate-900 border-l border-slate-700 z-50 flex flex-col overflow-hidden shadow-2xl"
      data-testid="panel-effects"
    >
      {/* Header row with a clearly labeled, high-contrast close action */}
      <div className="px-4 pt-3 pb-2 shrink-0">
        <div className="flex items-center justify-between">
          <span className="text-sm font-semibold text-slate-200">Effects</span>
          <Button
            size="sm"
            variant="outline"
            onClick={onClose}
            data-testid="button-panel-close"
            aria-label="Close Effects panel"
            className="h-9 border-red-400 bg-red-950 px-3 text-white hover:bg-red-900 hover:text-white"
          >
            <X className="mr-1 h-4 w-4" />
            Close
          </Button>
        </div>
        <div className="mt-3 flex gap-2">
          <Button
            size="sm"
            variant="outline"
            onClick={onImport}
            data-testid="button-panel-import"
            className="flex-1"
          >
            <Upload className="h-3 w-3 mr-1" />
            {hasImage ? "Replace" : "Import"}
          </Button>
          {hasImage && (
            <Button
              size="sm"
              variant="default"
              onClick={onExport}
              disabled={exportBusy}
              data-testid="button-panel-export"
              className="flex-1"
            >
              <Download className="h-3 w-3 mr-1" />
              {exportLabel}
            </Button>
          )}
        </div>
      </div>

      {/* Undo / Redo toolbar */}
      <div className="flex items-center gap-2 px-4 pb-3 border-b border-slate-700 shrink-0">
        <Button
          size="sm"
          variant="outline"
          onClick={onUndo}
          disabled={!canUndo}
          data-testid="button-undo"
          className="flex-1 border-slate-600 text-slate-300"
        >
          <Undo2 className="h-3 w-3 mr-1" />
          Undo
        </Button>
        <Button
          size="sm"
          variant="outline"
          onClick={onRedo}
          disabled={!canRedo}
          data-testid="button-redo"
          className="flex-1 border-slate-600 text-slate-300"
        >
          <Redo2 className="h-3 w-3 mr-1" />
          Redo
        </Button>
      </div>

      {/* Scrollable controls */}
      <div className="flex-1 overflow-y-auto px-4 py-4 space-y-5">

        {hasImage && (
          <div className="space-y-2 rounded-md border border-slate-700 bg-slate-800/50 p-3">
            <SliderRow
              label={`Full JPEG target · ${exportWidth} × ${exportHeight}`}
              value={exportMaxLongEdge}
              min={512}
              max={2048}
              step={64}
              format={(v) => `${v}px max side`}
              onChange={onExportMaxLongEdgeChange}
              testId="slider-export-resolution"
            />
            <p className="text-[11px] leading-snug text-slate-400">
              Full-output default: 2048px long edge. Smaller images stay native size; proportions are preserved. Draft saves use the preview dimensions shown below.
            </p>
            {resolutionWarning && (
              <p className="text-[11px] leading-snug text-amber-300" role="status" data-testid="export-resolution-warning">
                {resolutionWarning}
              </p>
            )}
          </div>
        )}

        <div className="rounded-md border border-cyan-900/70 bg-slate-800/30 p-3">
          <OpticalTextureControls
            optical={optical}
            onChange={onOpticalChange}
            onRegenerate={onOpticalRegenerate}
            onFullExport={onFullExport}
            fullExportLabel={fullExportLabel}
            fullExportBusy={fullExportBusy}
            previewDimensions={previewDimensions}
          />
        </div>

        {/* ── Mezzotint Overlay ────────────────────────────────────────── */}
        <div className="space-y-3">
          <div className="flex items-center justify-between">
            <SectionHeading title="Mezzotint Overlay" />
            <Checkbox
              checked={cfg.enableMezzotint}
              onCheckedChange={(v) => onChange({ enableMezzotint: v === true })}
              data-testid="checkbox-mezzotint"
            />
          </div>
          {cfg.enableMezzotint && (
            <div className="space-y-3 pl-1">
              <div className="space-y-1">
                <Label className="text-xs text-slate-300">Colour</Label>
                <Input
                  type="color"
                  value={cfg.mezzotintColor}
                  onChange={(e) => onChange({ mezzotintColor: e.target.value })}
                  className="h-8 w-full"
                  data-testid="input-mezzotint-color"
                />
              </div>
              <SliderRow label="Intensity" value={cfg.mezzotintIntensity} min={0} max={100} step={1}
                format={(v) => `${v}%`} onChange={(v) => onChange({ mezzotintIntensity: v })}
                testId="slider-mezzotint-intensity" />
              <SliderRow label="Dot Size" value={cfg.mezzotintDotSize} min={1} max={10} step={0.5}
                format={(v) => `${v}px`} onChange={(v) => onChange({ mezzotintDotSize: v })}
                testId="slider-mezzotint-dotsize" />
              <SliderRow label="Clumping" value={cfg.mezzotintClumping} min={0} max={100} step={1}
                format={(v) => `${v}%`} onChange={(v) => onChange({ mezzotintClumping: v })}
                testId="slider-mezzotint-clumping" />
            </div>
          )}
        </div>

        <Separator className="bg-slate-700" />

        {/* ── Noise Filter ─────────────────────────────────────────────── */}
        <div className="space-y-3">
          <div className="flex items-center justify-between">
            <SectionHeading title="Noise Filter" />
            <Checkbox
              checked={cfg.enableNoiseFilter}
              onCheckedChange={(v) => onChange({ enableNoiseFilter: v === true })}
              data-testid="checkbox-noise"
            />
          </div>
          {cfg.enableNoiseFilter && (
            <div className="space-y-3 pl-1">
              <SliderRow label="Pixel Size" value={cfg.noisePixelSize} min={1} max={20} step={1}
                format={(v) => `${v}px`} onChange={(v) => onChange({ noisePixelSize: v })}
                testId="slider-noise-pixelsize" />
              <SliderRow label="Density" value={cfg.noisePercentage} min={0} max={100} step={1}
                format={(v) => `${v}%`} onChange={(v) => onChange({ noisePercentage: v })}
                testId="slider-noise-density" />
              <SliderRow label="Opacity" value={cfg.noiseOpacity} min={0} max={1} step={0.01}
                format={(v) => `${Math.round(v * 100)}%`} onChange={(v) => onChange({ noiseOpacity: v })}
                testId="slider-noise-opacity" />
              <SliderRow label="Frequency Variation" value={cfg.noiseFrequencyVariation} min={0} max={100} step={1}
                format={(v) => `${v}%`} onChange={(v) => onChange({ noiseFrequencyVariation: v })}
                testId="slider-noise-freqvar" />
              <SliderRow label="Clumping" value={cfg.noiseClumping} min={0} max={100} step={1}
                format={(v) => `${v}%`} onChange={(v) => onChange({ noiseClumping: v })}
                testId="slider-noise-clumping" />
            </div>
          )}
        </div>

        <Separator className="bg-slate-700" />

        {/* ── Dithering ────────────────────────────────────────────────── */}
        <div className="space-y-3">
          <div className="flex items-center justify-between">
            <SectionHeading title="Dithering" />
            <Checkbox
              checked={cfg.enableDithering}
              onCheckedChange={(v) => onChange({ enableDithering: v === true })}
              data-testid="checkbox-dithering"
            />
          </div>
          {cfg.enableDithering && (
            <div className="space-y-3 pl-1">
              {/* Dot Size — slider for quick sweep, number input for precision up to 333 */}
              <div className="space-y-1">
                <div className="flex items-center justify-between gap-2">
                  <Label className="text-xs text-slate-300 shrink-0">Dot Size</Label>
                  <Input
                    type="number"
                    min={1}
                    max={333}
                    value={cfg.ditherDotSize}
                    onChange={(e) => {
                      const v = Math.max(1, Math.min(333, Number(e.target.value) || 1));
                      onChange({ ditherDotSize: v });
                    }}
                    className="w-20 h-7 text-xs font-mono bg-slate-800 border-slate-600 text-slate-200 text-right px-2"
                    data-testid="input-dither-dotsize"
                  />
                </div>
                <Slider
                  min={1}
                  max={333}
                  step={1}
                  value={[Math.min(cfg.ditherDotSize, 333)]}
                  onValueChange={([v]) => onChange({ ditherDotSize: v })}
                  data-testid="slider-dither-dotsize"
                />
              </div>
              <SliderRow label="Intensity" value={cfg.ditherIntensity} min={0} max={100} step={1}
                format={(v) => `${v}%`} onChange={(v) => onChange({ ditherIntensity: v })}
                testId="slider-dither-intensity" />
            </div>
          )}
        </div>

        <Separator className="bg-slate-700" />

        {/* ── Graphic Effects ───────────────────────────────────────────── */}
        <div className="space-y-3">
          <SectionHeading title="Graphic Effects" />
          <div className="space-y-2 pl-1">
            <ToggleRow label="Silhouette" checked={cfg.enableSilhouette}
              onChange={(v) => onChange({ enableSilhouette: v })} testId="checkbox-silhouette" />
            <ToggleRow label="Glow" checked={cfg.enableGlow}
              onChange={(v) => onChange({ enableGlow: v })} testId="checkbox-glow" />
            {cfg.enableGlow && (
              <div className="pl-4">
                <SliderRow label="Halo Intensity" value={cfg.glowIntensity} min={0} max={100} step={1}
                  format={(v) => `${v}%`} onChange={(v) => onChange({ glowIntensity: v })}
                  testId="slider-glow-intensity" />
              </div>
            )}
            <ToggleRow label="Inversion" checked={cfg.enableInversion}
              onChange={(v) => onChange({ enableInversion: v })} testId="checkbox-inversion" />
            <ToggleRow label="Scratches" checked={cfg.enableScratch}
              onChange={(v) => onChange({ enableScratch: v })} testId="checkbox-scratches" />
            <ToggleRow label="Dust & Debris" checked={cfg.enableDust}
              onChange={(v) => onChange({ enableDust: v })} testId="checkbox-dust" />
            {cfg.enableDust && (
              <div className="pl-4 space-y-3">
                <SliderRow label="Amount" value={cfg.dustIntensity} min={0} max={100} step={1}
                  format={(v) => `${v}%`} onChange={(v) => onChange({ dustIntensity: v })}
                  testId="slider-dust-intensity" />
                <SliderRow label="Size" value={cfg.dustSize} min={0} max={100} step={1}
                  format={(v) => `${v}%`} onChange={(v) => onChange({ dustSize: v })}
                  testId="slider-dust-size" />
              </div>
            )}
            <ToggleRow label="Solarization (Man Ray)" checked={cfg.enableSolarization}
              onChange={(v) => onChange({ enableSolarization: v })} testId="checkbox-solarization" />
          </div>
        </div>

        <Separator className="bg-slate-700" />

        <Separator className="bg-slate-700" />

        {/* ── HSL Shift ────────────────────────────────────────────────── */}
        <div className="space-y-3">
          <div className="flex items-center justify-between">
            <SectionHeading title="HSL Shift" />
            <Checkbox
              checked={cfg.enableHSLShift}
              onCheckedChange={(v) => onChange({ enableHSLShift: v === true })}
              data-testid="checkbox-hsl"
            />
          </div>
          {cfg.enableHSLShift && (
            <div className="space-y-3 pl-1">
              <SliderRow label="Hue" value={cfg.hueShift} min={-180} max={180} step={1}
                format={(v) => `${v}°`} onChange={(v) => onChange({ hueShift: v })}
                testId="slider-hue" />
              <SliderRow label="Saturation" value={cfg.saturationShift} min={-100} max={100} step={1}
                format={(v) => `${v}%`} onChange={(v) => onChange({ saturationShift: v })}
                testId="slider-saturation" />
              <SliderRow label="Lightness" value={cfg.lightnessShift} min={-100} max={100} step={1}
                format={(v) => `${v}%`} onChange={(v) => onChange({ lightnessShift: v })}
                testId="slider-lightness" />
            </div>
          )}
        </div>

        <Separator className="bg-slate-700" />

        {/* ── Colour Channels ───────────────────────────────────────────── */}
        <div className="space-y-3">
          <SectionHeading title="Colour Channels" />
          <Select
            value={cfg.channelRemap}
            onValueChange={(v) => onChange({ channelRemap: v as EffectsConfig["channelRemap"] })}
          >
            <SelectTrigger className="bg-slate-800 border-slate-600 text-slate-200" data-testid="select-channel-remap">
              <SelectValue />
            </SelectTrigger>
            <SelectContent className="bg-slate-800 border-slate-600 text-slate-200">
              <SelectItem value="normal">Normal</SelectItem>
              <SelectItem value="swap-rb">Swap R / B</SelectItem>
              <SelectItem value="swap-gr">Swap G / R</SelectItem>
              <SelectItem value="grayscale-lum">Grayscale (Luminosity)</SelectItem>
              <SelectItem value="grayscale-avg">Grayscale (Average)</SelectItem>
              <SelectItem value="invert-channels">Invert Channels</SelectItem>
            </SelectContent>
          </Select>
        </div>

        <Separator className="bg-slate-700" />

        {/* ── Sharpening ───────────────────────────────────────────────── */}
        <div className="space-y-3">
          <SectionHeading title="Sharpening" />
          <SliderRow label="Amount" value={cfg.sharpening} min={0} max={100} step={1}
            format={(v) => `${v}%`} onChange={(v) => onChange({ sharpening: v })}
            testId="slider-sharpening" />
        </div>

        <Separator className="bg-slate-700" />

        {/* ── Blend ────────────────────────────────────────────────────── */}
        <div className="space-y-3">
          <SectionHeading title="Blend" />

          {/* Second image import + thumbnail */}
          <div className="flex items-center gap-3">
            <Button
              size="sm"
              variant="outline"
              className="border-slate-600 text-slate-200 shrink-0"
              onClick={onBlendImageImport}
              data-testid="button-blend-import"
              disabled={!hasImage}
            >
              <Upload className="h-3 w-3 mr-1" />
              {blendImage ? "Replace" : "Load image"}
            </Button>
            {blendImage && (
              <div
                className="w-12 h-12 rounded overflow-hidden border border-slate-600 shrink-0"
                data-testid="blend-thumbnail"
              >
                <img
                  src={blendThumbUrl ?? undefined}
                  alt="blend"
                  className="w-full h-full object-cover"
                />
              </div>
            )}
            {!hasImage && (
              <span className="text-xs text-slate-500">Import a primary image first</span>
            )}
          </div>

          {/* Controls — only visible once second image is loaded */}
          {blendImage && (
            <div className="space-y-3 pl-1">
              {/* Mode dropdown */}
              <div className="space-y-1">
                <Label className="text-xs text-slate-300">Mode</Label>
                <Select
                  value={blendMode}
                  onValueChange={(v) => onBlendModeChange(v as BlendMode)}
                >
                  <SelectTrigger
                    className="bg-slate-800 border-slate-600 text-slate-200"
                    data-testid="select-blend-mode"
                  >
                    <SelectValue />
                  </SelectTrigger>
                  <SelectContent className="bg-slate-800 border-slate-600 text-slate-200">
                    {BLEND_MODES.map((m) => (
                      <SelectItem key={m.value} value={m.value}>
                        {m.label}
                      </SelectItem>
                    ))}
                  </SelectContent>
                </Select>
              </div>

              {/* Strength */}
              <SliderRow
                label="Strength"
                value={blendStrength}
                min={0}
                max={100}
                step={1}
                format={(v) => `${v}%`}
                onChange={onBlendStrengthChange}
                testId="slider-blend-strength"
              />

              {/* Preview + Apply buttons */}
              <div className="flex gap-2">
                <Button
                  size="sm"
                  variant="outline"
                  className="flex-1 border-slate-500 text-slate-200"
                  onClick={onBlendPreview}
                  data-testid="button-blend-preview"
                >
                  <Eye className="h-3 w-3 mr-1" />
                  Preview
                </Button>
                <Button
                  size="sm"
                  className="flex-1 bg-indigo-700 text-white"
                  onClick={onBlendApply}
                  disabled={optical.enabled}
                  data-testid="button-blend-apply"
                >
                  Apply
                </Button>
              </div>
              <p className="text-xs text-slate-500">
                {optical.enabled
                  ? "Optical Texture: save the draft, switch to Full and save, or prepare full output separately. Apply is disabled so a draft cannot replace your source."
                  : "Preview shows the blend; Apply bakes it permanently."}
              </p>
            </div>
          )}
        </div>

        {/*
          ── Future Effects Slot ──────────────────────────────────────────
          To add a new effect:
          1. Add fields to EffectsConfig and DEFAULT_CONFIG above
          2. Add the rendering logic to applyAllEffects() above
          3. Add a new section block here between a <Separator> pair
        */}

        {/* Spacer at the bottom */}
        <div className="h-6" />
      </div>
    </div>
  );
}

// ─── Main Component ───────────────────────────────────────────────────────────

export default function App24() {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const blendFileInputRef = useRef<HTMLInputElement>(null);
  const [image, setImage] = useState<HTMLImageElement | null>(null);
  const [cfg, setCfg] = useState<EffectsConfig>(DEFAULT_CONFIG);
  const [panelOpen, setPanelOpen] = useState(false);
  const [canvasDisplaySize, setCanvasDisplaySize] = useState<{ w: number; h: number } | null>(null);
  const [canvasPixelSize, setCanvasPixelSize] = useState({ w: 300, h: 150 });
  const [importedImagePixelSize, setImportedImagePixelSize] = useState({ w: 300, h: 150 });
  const [exportMaxLongEdge, setExportMaxLongEdge] = useState(2048);
  const mezzotintCacheRef = useRef<HTMLCanvasElement | null>(null);
  const mezzotintKeyRef = useRef<string>("");
  const renderTimeoutRef = useRef<NodeJS.Timeout | null>(null);
  const opticalRendererRef = useRef(new OpticalRenderer());
  const renderEpochRef = useRef(0);
  const exportEdgeRef = useRef(exportMaxLongEdge);
  exportEdgeRef.current = exportMaxLongEdge;
  const preparedExportRef = useRef<HTMLCanvasElement | null>(null);
  const exportingRef = useRef(false);
  const [exportReady, setExportReady] = useState(false);
  const [previewReady, setPreviewReady] = useState(false);
  const [renderStatus, setRenderStatus] = useState({
    phase: "idle", progress: 0, message: "",
  });

  const cancelTextureWork = useCallback(() => {
    renderEpochRef.current++;
    opticalRendererRef.current.cancel();
    if (renderTimeoutRef.current) clearTimeout(renderTimeoutRef.current);
    exportingRef.current = false;
    setRenderStatus({ phase: "cancelled", progress: 0, message: "Cancelled. The last completed image is still displayed." });
  }, []);
  useEffect(() => () => opticalRendererRef.current.cancel(), []);

  // ── Image history (undo/redo) ────────────────────────────────────────────────
  const imageHistoryRef = useRef<string[]>([]);
  const historyIndexRef = useRef<number>(-1);
  const [canUndo, setCanUndo] = useState(false);
  const [canRedo, setCanRedo] = useState(false);

  const pushHistory = useCallback((dataUrl: string) => {
    const history = imageHistoryRef.current;
    const idx = historyIndexRef.current;
    // Discard redo stack beyond current position
    const trimmed = history.slice(0, idx + 1);
    trimmed.push(dataUrl);
    // Keep at most 20 states
    if (trimmed.length > 20) trimmed.shift();
    imageHistoryRef.current = trimmed;
    historyIndexRef.current = trimmed.length - 1;
    setCanUndo(historyIndexRef.current > 0);
    setCanRedo(false);
  }, []);

  const performUndo = useCallback(() => {
    const idx = historyIndexRef.current;
    if (idx <= 0) return;
    historyIndexRef.current = idx - 1;
    const dataUrl = imageHistoryRef.current[historyIndexRef.current];
    const img = new Image();
    img.onload = () => setImage(img);
    img.src = dataUrl;
    setCanUndo(historyIndexRef.current > 0);
    setCanRedo(true);
  }, []);

  const performRedo = useCallback(() => {
    const idx = historyIndexRef.current;
    const history = imageHistoryRef.current;
    if (idx >= history.length - 1) return;
    historyIndexRef.current = idx + 1;
    const dataUrl = history[historyIndexRef.current];
    const img = new Image();
    img.onload = () => setImage(img);
    img.src = dataUrl;
    setCanUndo(true);
    setCanRedo(historyIndexRef.current < history.length - 1);
  }, []);

  // ── Blend state ─────────────────────────────────────────────────────────────
  const [blendImage, setBlendImage] = useState<HTMLImageElement | null>(null);
  const [blendThumbUrl, setBlendThumbUrl] = useState<string | null>(null);
  const [blendMode, setBlendMode] = useState<BlendMode>("multiply");
  const [blendStrength, setBlendStrength] = useState(80);
  // Clean snapshot: canvas state after effects, before blend — shared by preview, apply, and the live preview effect
  const cleanSnapshotRef = useRef<HTMLCanvasElement | null>(null);

  const handleBlendImport = (file: File) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      setBlendImage(img);
      // Generate a tiny data URL for the thumbnail so the revoked blob URL is never needed again
      const maxThumb = 96;
      const scale = Math.min(maxThumb / img.naturalWidth, maxThumb / img.naturalHeight, 1);
      const tw = Math.max(1, Math.round(img.naturalWidth * scale));
      const th = Math.max(1, Math.round(img.naturalHeight * scale));
      const tc = document.createElement("canvas");
      tc.width = tw; tc.height = th;
      const tcx = tc.getContext("2d");
      if (tcx) { tcx.drawImage(img, 0, 0, tw, th); setBlendThumbUrl(tc.toDataURL()); }
      URL.revokeObjectURL(url);
    };
    img.src = url;
  };

  const previewBlend = useCallback(() => {
    const canvas = canvasRef.current;
    if (!canvas || !blendImage) return;
    const snap = cleanSnapshotRef.current;
    if (!snap) return;
    const work = document.createElement("canvas");
    work.width = snap.width; work.height = snap.height;
    work.getContext("2d")?.drawImage(snap, 0, 0);
    runBlendOnCanvas(work, blendImage, blendMode, blendStrength);
    canvas.getContext("2d")?.drawImage(work, 0, 0, canvas.width, canvas.height);
  }, [blendImage, blendMode, blendStrength]);

  const applyBlend = useCallback(() => {
    const canvas = canvasRef.current;
    if (!canvas || !blendImage) return;
    if (cfgRef.current.opticalTexture.enabled) {
      setRenderStatus({ phase: "error", progress: 0, message: "Use the JPEG save controls for this optical composite. Apply cannot bake a draft back into your source." });
      return;
    }
    const ctx = canvas.getContext("2d");
    const snap = cleanSnapshotRef.current;
    // Restore clean state first so the baked result is a single blend, not double
    if (ctx && snap) ctx.drawImage(snap, 0, 0, canvas.width, canvas.height);
    runBlendOnCanvas(canvas, blendImage, blendMode, blendStrength);
    // Bake: capture canvas → push to history → update base image
    const dataUrl = canvas.toDataURL();
    pushHistory(dataUrl);
    const bakedImg = new Image();
    bakedImg.onload = () => setImage(bakedImg);
    bakedImg.src = dataUrl;
    // The result is now part of the base image. Turn blending off so the
    // render effect does not apply the same imported image a second time.
    setBlendMode("off");
  }, [blendImage, blendMode, blendStrength, pushHistory]);

  // Rebuild mezzotint cache when its settings change
  const mezzotintKey = JSON.stringify({
    enableMezzotint: cfg.enableMezzotint,
    mezzotintColor: cfg.mezzotintColor,
    mezzotintIntensity: cfg.mezzotintIntensity,
    mezzotintDotSize: cfg.mezzotintDotSize,
    mezzotintClumping: cfg.mezzotintClumping,
  });

  useEffect(() => {
    if (!cfg.enableMezzotint) {
      mezzotintCacheRef.current = null;
      mezzotintKeyRef.current = "";
      return;
    }
    if (mezzotintKey === mezzotintKeyRef.current && mezzotintCacheRef.current) return;
    mezzotintKeyRef.current = mezzotintKey;
    const canvas = canvasRef.current;
    const w = canvas?.width || 1;
    const h = canvas?.height || 1;
    mezzotintCacheRef.current = buildMezzotintCache(w, h, cfg);
  }, [mezzotintKey, cfg.enableMezzotint, canvasPixelSize.w, canvasPixelSize.h]);

  // The core render — always reads from the latest refs so it stays stable
  const cfgRef = useRef(cfg);
  const imageRef = useRef(image);
  cfgRef.current = cfg;
  imageRef.current = image;

  // Blend refs — kept in sync so the stable render callback always has fresh values
  const blendImageRef = useRef(blendImage);
  const blendModeRef = useRef(blendMode);
  const blendStrengthRef = useRef(blendStrength);
  const blendPreviewTimerRef = useRef<NodeJS.Timeout | null>(null);
  blendImageRef.current = blendImage;
  blendModeRef.current = blendMode;
  blendStrengthRef.current = blendStrength;

  const render = useCallback(async () => {
    const canvas = canvasRef.current;
    const img = imageRef.current;
    if (!canvas || !img) return;
    const epoch = ++renderEpochRef.current;
    const config = { ...cfgRef.current, opticalTexture: { ...DEFAULT_OPTICAL_TEXTURE, ...cfgRef.current.opticalTexture } };
    const scratch = document.createElement("canvas");
    const workingSize = config.opticalTexture.enabled
      ? computeExportDimensions(canvas.width, canvas.height, opticalSampleEdge(config.opticalTexture.detail, exportEdgeRef.current))
      : { width: canvas.width, height: canvas.height };
    scratch.width = workingSize.width; scratch.height = workingSize.height;
    try {
      if (config.opticalTexture.enabled) {
        setRenderStatus({ phase: "preview", progress: 0, message: "Building image-guided texture…" });
        await new Promise<void>(resolve => requestAnimationFrame(() => resolve()));
        if (epoch !== renderEpochRef.current) return;
      }
      // Build offscreen; incomplete or cancelled work never replaces the view.
      applyAllEffects(scratch, img, config, mezzotintCacheRef.current, false);
      if (config.opticalTexture.enabled) {
        const bitmap = await opticalRendererRef.current.render(scratch,
          scaleOpticalConfig(config.opticalTexture, scratch.width / canvas.width),
          exportEdgeRef.current, progress => {
            if (epoch === renderEpochRef.current) setRenderStatus({ phase: "preview", progress, message: "Building image-guided texture…" });
          });
        if (epoch !== renderEpochRef.current) { bitmap.close(); return; }
        scratch.getContext("2d")!.drawImage(bitmap, 0, 0);
        bitmap.close();
      }
      if (epoch !== renderEpochRef.current) return;
      const cleanCtx = scratch.getContext("2d");
      if (!cleanCtx) throw new Error("Preview canvas is unavailable.");
      const clean = document.createElement("canvas");
      clean.width = scratch.width; clean.height = scratch.height;
      clean.getContext("2d")?.drawImage(scratch, 0, 0);
      cleanSnapshotRef.current = clean;
      if (blendImageRef.current) runBlendOnCanvas(scratch, blendImageRef.current, blendModeRef.current, blendStrengthRef.current);
      canvas.getContext("2d")?.drawImage(scratch, 0, 0, canvas.width, canvas.height);
      setPreviewReady(true);
      const fieldEdge = Math.min(Math.max(canvas.width, canvas.height), opticalSampleEdge(config.opticalTexture.detail, exportEdgeRef.current));
      setRenderStatus(config.opticalTexture.enabled
        ? { phase: "ready", progress: 100, message: `${OPTICAL_QUALITY_NAMES[OPTICAL_QUALITIES.indexOf(config.opticalTexture.detail)]} ready · ${fieldEdge}px texture field` }
        : { phase: "idle", progress: 0, message: "" });
    } catch (error) {
      if (epoch !== renderEpochRef.current || (error instanceof DOMException && error.name === "AbortError")) return;
      setRenderStatus({ phase: "error", progress: 0, message: error instanceof Error ? error.message : String(error) });
    }
  }, []);

  // Debounced render — fires 180ms after the last config change, keeping sliders smooth
  useEffect(() => {
    setPreviewReady(false);
    renderEpochRef.current++;
    opticalRendererRef.current.cancel();
    exportingRef.current = false;
    if (renderTimeoutRef.current) clearTimeout(renderTimeoutRef.current);
    if (image && cfg.opticalTexture.enabled) setRenderStatus({ phase: "waiting", progress: 0, message: "Waiting for settings to settle…" });
    renderTimeoutRef.current = setTimeout(() => { void render(); }, 220);
    return () => {
      if (renderTimeoutRef.current) clearTimeout(renderTimeoutRef.current);
    };
  }, [cfg, image, exportMaxLongEdge, render]);

  useEffect(() => {
    preparedExportRef.current = null;
    setExportReady(false);
    if (exportingRef.current) cancelTextureWork();
  }, [cfg, image, exportMaxLongEdge, blendImage, blendMode, blendStrength, cancelTextureWork]);

  // Fast live blend preview — fires when blend params change without re-running applyAllEffects.
  // Restores the clean snapshot then blends on top in ~120 ms.
  useEffect(() => {
    if (!blendImage) return;
    const canvas = canvasRef.current;
    if (!canvas) return;
    if (blendPreviewTimerRef.current) clearTimeout(blendPreviewTimerRef.current);
    blendPreviewTimerRef.current = setTimeout(() => {
      const ctx = canvas.getContext("2d");
      const snap = cleanSnapshotRef.current;
      if (!ctx || !snap) return;
      const work = document.createElement("canvas");
      work.width = snap.width; work.height = snap.height;
      work.getContext("2d")?.drawImage(snap, 0, 0);
      runBlendOnCanvas(work, blendImage, blendMode, blendStrength);
      ctx.drawImage(work, 0, 0, canvas.width, canvas.height);
    }, 120);
    return () => {
      if (blendPreviewTimerRef.current) clearTimeout(blendPreviewTimerRef.current);
    };
  }, [blendMode, blendStrength, blendImage]);

  // Keep canvas CSS display size in sync with the available viewport space,
  // the panel state, and the image dimensions (handles resize + panel toggle).
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || !image) return;
    const update = () =>
      setCanvasDisplaySize(computeDisplaySize(canvas.width, canvas.height, panelOpen));
    update();
    window.addEventListener("resize", update);
    return () => window.removeEventListener("resize", update);
  }, [panelOpen, image]);

  // iOS Safari silently refuses canvas allocations above ~16MP — clamp to stay safe
  const MAX_CANVAS_AREA = 16_777_216;

  const handleImport = (file: File) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      setImportedImagePixelSize({ w: img.naturalWidth, h: img.naturalHeight });
      // Clamp canvas dimensions so they never exceed the iOS safe canvas area limit
      const rawArea = img.naturalWidth * img.naturalHeight;
      let canvasW = img.naturalWidth;
      let canvasH = img.naturalHeight;
      if (rawArea > MAX_CANVAS_AREA) {
        const scale = Math.sqrt(MAX_CANVAS_AREA / rawArea);
        canvasW = Math.floor(img.naturalWidth * scale);
        canvasH = Math.floor(img.naturalHeight * scale);
      }
      // The canvas is not mounted until the first image is selected. Keep its
      // backing-store dimensions in React state so that first import and later
      // replacements both get the correct pixel size before rendering.
      setCanvasPixelSize({ w: canvasW, h: canvasH });
      mezzotintCacheRef.current = null;
      mezzotintKeyRef.current = "";
      setCanvasDisplaySize(computeDisplaySize(canvasW, canvasH, panelOpen));
      setImage(img);
      // Push initial image state to history (at clamped size)
      const tmpCanvas = document.createElement("canvas");
      tmpCanvas.width = canvasW;
      tmpCanvas.height = canvasH;
      const tmpCtx = tmpCanvas.getContext("2d");
      if (tmpCtx) {
        tmpCtx.drawImage(img, 0, 0, canvasW, canvasH);
        pushHistory(tmpCanvas.toDataURL());
      }
      URL.revokeObjectURL(url);
    };
    img.src = url;
  };

  const handleExport = async () => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    if (cfg.opticalTexture.enabled && !preparedExportRef.current) {
      if (!imageRef.current) return;
      if (renderTimeoutRef.current) clearTimeout(renderTimeoutRef.current);
      opticalRendererRef.current.cancel();
      const epoch = ++renderEpochRef.current;
      exportingRef.current = true;
      setRenderStatus({ phase: "export", progress: 0, message: "Preparing full-output JPEG. Preview quality is not used." });
      try {
        await new Promise<void>(resolve => requestAnimationFrame(() => resolve()));
        if (epoch !== renderEpochRef.current) return;
        const source = document.createElement("canvas");
        const dimensions = computeExportDimensions(canvas.width, canvas.height, exportEdgeRef.current);
        source.width = dimensions.width; source.height = dimensions.height;
        applyAllEffects(source, imageRef.current, cfgRef.current, mezzotintCacheRef.current, false);
        const bitmap = await opticalRendererRef.current.render(source,
          scaleOpticalConfig({ ...cfgRef.current.opticalTexture, detail: "full" }, source.width / canvas.width), exportEdgeRef.current,
          progress => {
            if (epoch === renderEpochRef.current) setRenderStatus({ phase: "export", progress, message: "Preparing full-output JPEG…" });
          }, dimensions);
        if (epoch !== renderEpochRef.current) { bitmap.close(); return; }
        const prepared = document.createElement("canvas");
        prepared.width = dimensions.width; prepared.height = dimensions.height;
        const ctx = prepared.getContext("2d");
        if (!ctx) { bitmap.close(); throw new Error("JPEG preparation canvas is unavailable."); }
        ctx.drawImage(bitmap, 0, 0); bitmap.close();
        if (blendImageRef.current) runBlendOnCanvas(prepared, blendImageRef.current, blendModeRef.current, blendStrengthRef.current);
        preparedExportRef.current = prepared;
        exportingRef.current = false;
        setExportReady(true);
        setRenderStatus({ phase: "ready", progress: 100, message: `Full-output JPEG ready · ${dimensions.width} × ${dimensions.height}. Tap Save full-output JPEG in Optical Texture.` });
      } catch (error) {
        if (epoch !== renderEpochRef.current || (error instanceof DOMException && error.name === "AbortError")) return;
        exportingRef.current = false;
        setRenderStatus({ phase: "error", progress: 0, message: error instanceof Error ? error.message : String(error) });
      }
      return;
    }
    const source = cfg.opticalTexture.enabled ? preparedExportRef.current! : canvas;
    const { width, height } = computeExportDimensions(
      source.width,
      source.height,
      exportMaxLongEdge,
    );
    const exportCanvas = document.createElement("canvas");
    exportCanvas.width = width;
    exportCanvas.height = height;
    const ctx = exportCanvas.getContext("2d");
    if (!ctx) return;
    ctx.imageSmoothingEnabled = true;
    ctx.imageSmoothingQuality = "high";
    ctx.drawImage(source, 0, 0, width, height);
    try { await saveCanvasAs(
      exportCanvas,
      "Effects Lab Export",
      `effects-lab-${width}x${height}-${Date.now()}.jpg`,
      "image/jpeg",
      0.95,
    ); } catch (error) {
      setRenderStatus({ phase: "error", progress: 0, message: error instanceof Error ? error.message : String(error) });
    }
  };

  const handleSavePreview = async () => {
    const snapshot = cleanSnapshotRef.current;
    if (!snapshot || !previewReady) return;
    const output = document.createElement("canvas");
    output.width = snapshot.width; output.height = snapshot.height;
    const ctx = output.getContext("2d");
    if (!ctx) return;
    ctx.drawImage(snapshot, 0, 0);
    if (blendImageRef.current) runBlendOnCanvas(output, blendImageRef.current, blendModeRef.current, blendStrengthRef.current);
    const kind = cfg.opticalTexture.detail === "full" ? "full" : "draft";
    try {
      await saveCanvasAs(output, "Effects Lab Export",
        `effects-lab-${kind}-${output.width}x${output.height}-${Date.now()}.jpg`, "image/jpeg", 0.95);
    } catch (error) {
      setRenderStatus({ phase: "error", progress: 0, message: error instanceof Error ? error.message : String(error) });
    }
  };
  const fullExportLabel = renderStatus.phase === "export" ? "Preparing full output…" :
    exportReady ? "Save full-output JPEG" : "Prepare full-output JPEG";
  const exportLabel = cfg.opticalTexture.enabled
    ? cfg.opticalTexture.detail === "full" ? "Save full JPEG" : "Save draft JPEG"
    : "Save";
  const primaryExportBusy = cfg.opticalTexture.enabled && (!previewReady || renderStatus.phase === "export");
  const onPrimaryExport = cfg.opticalTexture.enabled ? handleSavePreview : handleExport;
  const snapshot = cleanSnapshotRef.current;
  const previewDimensions = snapshot && previewReady
    ? `Preview JPEG: ${snapshot.width} × ${snapshot.height}px`
    : "Preview JPEG: waiting for this render to finish";

  const exportDimensions = computeExportDimensions(
    canvasPixelSize.w,
    canvasPixelSize.h,
    exportMaxLongEdge,
  );
  const sourceWasReduced =
    importedImagePixelSize.w > exportDimensions.width ||
    importedImagePixelSize.h > exportDimensions.height;
  const blendWasReduced = blendImage !== null && (
    blendImage.naturalWidth > exportDimensions.width ||
    blendImage.naturalHeight > exportDimensions.height
  );
  const resolutionWarningParts: string[] = [];
  if (sourceWasReduced) {
    resolutionWarningParts.push(
      `Image reduced: ${importedImagePixelSize.w} × ${importedImagePixelSize.h} (${formatMegapixels(importedImagePixelSize.w, importedImagePixelSize.h)}) → ${exportDimensions.width} × ${exportDimensions.height} (${formatMegapixels(exportDimensions.width, exportDimensions.height)}).`,
    );
  }
  if (blendWasReduced && blendImage) {
    resolutionWarningParts.push(
      `Blend image (${blendImage.naturalWidth} × ${blendImage.naturalHeight}) is also reduced to fit.`,
    );
  }
  const resolutionWarning = resolutionWarningParts.length
    ? resolutionWarningParts.join(" ")
    : null;

  // Double-tap to toggle panel
  const tapTimerRef = useRef<NodeJS.Timeout | null>(null);
  const tapCountRef = useRef(0);
  const handleCanvasTap = () => {
    tapCountRef.current++;
    if (tapTimerRef.current) clearTimeout(tapTimerRef.current);
    tapTimerRef.current = setTimeout(() => {
      if (tapCountRef.current >= 2) setPanelOpen((p) => !p);
      tapCountRef.current = 0;
    }, 300);
  };

  const patchCfg = (patch: Partial<EffectsConfig>) =>
    setCfg((prev) => ({ ...prev, ...patch }));
  const patchOptical = (patch: Partial<OpticalTextureConfig>) =>
    setCfg((prev) => ({
      ...prev,
      opticalTexture: { ...DEFAULT_OPTICAL_TEXTURE, ...prev.opticalTexture, ...patch },
    }));
  const regenerateOptical = () =>
    patchOptical({ seed: Math.floor(Math.random() * 0x7fffffff) });

  return (
    <div className="fixed inset-0 bg-zinc-950 overflow-hidden flex items-center justify-center"
      style={{ paddingRight: panelOpen ? 400 : 0, transition: "padding-right 300ms ease" }}
    >
      {renderStatus.phase !== "idle" && (
        <div className={`fixed bottom-3 left-3 z-[60] max-w-[min(440px,90vw)] rounded-md border p-3 text-xs shadow-lg ${
          renderStatus.phase === "error" ? "border-red-500 bg-red-950 text-white" : "border-slate-600 bg-slate-950/95 text-slate-200"
        }`} data-testid="optical-render-status" role="status" aria-live="polite">
          <div>{renderStatus.message}</div>
          {["waiting", "preview", "export"].includes(renderStatus.phase) && (
            <div className="mt-2 flex items-center gap-3">
              <progress max={100} value={renderStatus.progress} className="h-2 w-40" />
              <span>{renderStatus.progress}%</span>
              <Button size="sm" variant="outline" onClick={cancelTextureWork} data-testid="button-optical-cancel">Cancel</Button>
            </div>
          )}
        </div>
      )}
      {/* Centred image area */}
      <div className="relative flex items-center justify-center">
        {image ? (
          <canvas
            ref={canvasRef}
            width={canvasPixelSize.w}
            height={canvasPixelSize.h}
            onClick={handleCanvasTap}
            data-testid="canvas-effects"
            style={{
              display: "block",
              // Explicit CSS dimensions fill the viewport (contain behaviour — scales up AND down)
              width:  canvasDisplaySize?.w,
              height: canvasDisplaySize?.h,
              border: "1px solid rgb(71 85 105)",       /* slate-600 */
              boxShadow: "0 0 0 1px rgb(15 23 42)",      /* slate-950 outer ring */
              cursor: "pointer",
            }}
          />
        ) : (
          /* Placeholder shown before any image is imported */
          <div
            className="flex flex-col items-center justify-center gap-6 border border-dashed border-slate-700 rounded"
            style={{ width: 320, height: 240 }}
          >
            <p className="text-slate-500 text-sm">Import an image to begin</p>
            <Button
              size="lg"
              className="bg-slate-800 text-white border border-slate-600"
              onClick={() => fileInputRef.current?.click()}
              data-testid="button-import-prompt"
            >
              <Upload className="h-4 w-4 mr-2" />
              Import Image
            </Button>
            <p className="text-slate-700 text-xs">Double-tap to open effects panel</p>
          </div>
        )}
      </div>

      {/* Top-left: Home */}
      <div className="fixed top-3 left-3 z-40">
        <Link href="/">
          <Button size="icon" variant="ghost" className="bg-black/50 text-white" data-testid="button-home">
            <Home className="h-4 w-4" />
          </Button>
        </Link>
      </div>

      {/* Top-right: action buttons (when panel is closed) */}
      {!panelOpen && (
        <div className="fixed top-3 right-3 z-40 flex gap-2">
          <Button
            size="sm"
            variant="ghost"
            className="bg-black/50 text-white"
            onClick={() => fileInputRef.current?.click()}
            data-testid="button-import-top"
          >
            <Upload className="h-3 w-3 mr-1" />
            {image ? "Replace" : "Import"}
          </Button>
          {image && (
            <Button
              size="sm"
              variant="ghost"
              className="bg-black/50 text-white"
            onClick={onPrimaryExport}
            disabled={primaryExportBusy}
              data-testid="button-export-top"
            >
              <Download className="h-3 w-3 mr-1" />
            {exportLabel}
            </Button>
          )}
          <Button
            size="icon"
            variant="ghost"
            className="bg-black/50 text-white"
            onClick={() => setPanelOpen(true)}
            data-testid="button-open-panel"
          >
            <ChevronLeft className="h-4 w-4" />
          </Button>
        </div>
      )}

      {/* Slide-in effects panel */}
      {panelOpen && (
        <EffectsPanel
          cfg={cfg}
          onChange={patchCfg}
          onClose={() => setPanelOpen(false)}
          onExport={onPrimaryExport}
          onImport={() => fileInputRef.current?.click()}
          hasImage={!!image}
          blendImage={blendImage}
          blendThumbUrl={blendThumbUrl}
          blendMode={blendMode}
          blendStrength={blendStrength}
          onBlendImageImport={() => blendFileInputRef.current?.click()}
          onBlendModeChange={setBlendMode}
          onBlendStrengthChange={setBlendStrength}
          onBlendPreview={previewBlend}
          onBlendApply={applyBlend}
          canUndo={canUndo}
          canRedo={canRedo}
          onUndo={performUndo}
          onRedo={performRedo}
          exportMaxLongEdge={exportMaxLongEdge}
          exportWidth={exportDimensions.width}
          exportHeight={exportDimensions.height}
          resolutionWarning={resolutionWarning}
          onExportMaxLongEdgeChange={setExportMaxLongEdge}
          onOpticalChange={patchOptical}
          onOpticalRegenerate={regenerateOptical}
          exportLabel={exportLabel}
          exportBusy={primaryExportBusy}
          onFullExport={handleExport}
          fullExportLabel={fullExportLabel}
          fullExportBusy={renderStatus.phase === "export"}
          previewDimensions={previewDimensions}
        />
      )}

      {/* Hidden file input — primary image */}
      <input
        ref={fileInputRef}
        type="file"
        accept="image/*"
        style={{ display: "none" }}
        onChange={(e) => {
          const file = e.target.files?.[0];
          if (file) handleImport(file);
          e.target.value = "";
        }}
        data-testid="input-file"
      />

      {/* Hidden file input — blend image */}
      <input
        ref={blendFileInputRef}
        type="file"
        accept="image/*"
        style={{ display: "none" }}
        onChange={(e) => {
          const file = e.target.files?.[0];
          if (file) handleBlendImport(file);
          e.target.value = "";
        }}
        data-testid="input-blend-file"
      />
    </div>
  );
}
