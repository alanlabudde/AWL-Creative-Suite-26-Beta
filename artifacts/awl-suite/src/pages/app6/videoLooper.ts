import { Muxer, ArrayBufferTarget } from 'mp4-muxer';

export type EnvelopeMode = 'fixed' | 'sweep' | 'random';

export interface Envelope {
  mode: EnvelopeMode;
  min: number;
  max: number;
  /** Optional identifier for use by host applications. Not persisted to localStorage. */
  parameterId?: string;
}

export type DrawFunction = 'draws-me-lines';

export type AngleSetMode = 'fixed' | 'random-subset';

export type BrushShapeMode = 'fixed' | 'random';

export const ALL_BRUSH_SHAPES = ['Line', 'Circle', 'Square', 'Diamond', 'Triangle', 'Star', 'X', 'Cross'] as const;
export type VLBrushShape = typeof ALL_BRUSH_SHAPES[number];

// ── Resolution + colour-depth presets ─────────────────────────────────────

export const VIDEO_RESOLUTIONS = [
  { label: '720p',  id: '1280x720', w: 1280, h: 720 },
  { label: '480p',  id: '854x480',  w: 854,  h: 480 },
  { label: '360p',  id: '640x360',  w: 640,  h: 360 },
  { label: '240p',  id: '426x240',  w: 426,  h: 240 },
  { label: '180p',  id: '320x180',  w: 320,  h: 180 },
] as const;
export type VideoResolutionId = typeof VIDEO_RESOLUTIONS[number]['id'];

export const COLOR_DEPTH_OPTIONS = [
  { label: 'Full', bits: 32 },
  { label: '256',  bits: 8  },
  { label: '16',   bits: 4  },
  { label: '2',    bits: 1  },
] as const;

// 4×4 Bayer ordered-dither matrix, values 0–15
const BAYER4 = [
  [ 0,  8,  2, 10],
  [12,  4, 14,  6],
  [ 3, 11,  1,  9],
  [15,  7, 13,  5],
] as const;

/**
 * Uniform per-channel quantisation helper.
 * Snaps a normalised value [0,1] to one of `levels` equal steps and returns
 * the result back in [0,255].
 */
function quantChannel(norm: number, levels: number): number {
  return Math.round(Math.round(norm * (levels - 1)) / (levels - 1) * 255);
}

/**
 * Apply 4×4 Bayer ordered dithering to ImageData in place, then quantise each
 * channel uniformly.  Mutates imageData.data.
 *
 * Uniform quantisation means every RGB channel receives the same number of
 * equally-spaced levels:
 *   bits=8  →  8 levels per channel  (uniform 3-bit per channel)
 *   bits=4  →  4 levels per channel  (uniform 2-bit per channel: 0, 85, 170, 255)
 *   bits=1  →  luminance threshold   →  B&W
 *
 * @param imageData  Live ImageData object (mutated in place)
 * @param bits       Target depth: 8, 4, or 1
 */
export function bayerDither(imageData: ImageData, bits: number): void {
  const { data, width, height } = imageData;
  // levels per channel (1-bit uses luminance path, so levels unused there)
  const levels = bits === 8 ? 8 : 4;
  // Spread: how strongly the Bayer threshold perturbs each channel (in 0-255 space)
  // = one quantisation step / 2  →  smoothly fills the gaps between levels
  const step = 255 / (levels - 1);
  const spread = step / 2;

  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++) {
      const i = (y * width + x) * 4;
      // Normalised Bayer offset in (-0.5, 0.5), scaled to ±spread
      const t = ((BAYER4[y & 3][x & 3] + 0.5) / 16 - 0.5) * spread * 2;

      if (bits === 1) {
        const lum = 0.299 * data[i] + 0.587 * data[i+1] + 0.114 * data[i+2];
        const val = (lum + t) > 127.5 ? 255 : 0;
        data[i] = data[i+1] = data[i+2] = val;
      } else {
        // Perturb each channel by the Bayer offset, then snap to `levels` equal steps
        for (let c = 0; c < 3; c++) {
          const perturbed = Math.min(255, Math.max(0, data[i + c] + t));
          data[i + c] = quantChannel(perturbed / 255, levels);
        }
      }
    }
  }
}

/**
 * Reduce colour depth (and optionally apply Bayer ordered dithering) on raw
 * ImageData pixel bytes. Mutates `data` in place.
 *
 * Uniform quantisation: every channel receives the same number of equal steps.
 *   bits=32  →  no-op (full colour)
 *   bits=8   →  8 levels per channel  (≈256 colour, uniform 3-bit per channel)
 *   bits=4   →  4 levels per channel  (uniform 2-bit per channel: 0, 85, 170, 255)
 *   bits=1   →  luminance threshold   →  B&W
 *
 * @param data   Uint8ClampedArray from ImageData
 * @param width  Canvas width in pixels
 * @param height Canvas height in pixels
 * @param bits   Target depth: 8, 4, or 1
 * @param dither Whether to apply Bayer 4×4 ordered dithering before quantising
 */
export function applyColorDepth(
  data: Uint8ClampedArray,
  width: number,
  height: number,
  bits: number,
  dither: boolean,
): void {
  if (dither && bits < 32) {
    // bayerDither handles perturbation + quantisation in one pass
    const tmp = { data, width, height } as ImageData;
    bayerDither(tmp, bits);
    return;
  }

  // No-dither uniform quantise pass
  const levels = bits === 8 ? 8 : 4; // levels per channel for 8-bit and 4-bit
  for (let i = 0; i < data.length; i += 4) {
    if (bits === 1) {
      const lum = 0.299 * data[i] + 0.587 * data[i+1] + 0.114 * data[i+2];
      const val = lum > 127.5 ? 255 : 0;
      data[i] = data[i+1] = data[i+2] = val;
    } else {
      for (let c = 0; c < 3; c++) {
        data[i + c] = quantChannel(data[i + c] / 255, levels);
      }
    }
  }
}

export const ALL_BLEND_MODES: (GlobalCompositeOperation | 'invert')[] = [
  'source-over',
  'multiply',
  'screen',
  'overlay',
  'darken',
  'lighten',
  'color-dodge',
  'color-burn',
  'hard-light',
  'soft-light',
  'difference',
  'exclusion',
  'hue',
  'saturation',
  'color',
  'luminosity',
  'invert',
];

export interface VideoRecipe {
  drawFunction: DrawFunction;
  fps: number;
  duration: number;
  linesPerFrame: number;
  /** Number of draw passes accumulated onto the canvas before one video frame is captured. Default 1. */
  drawPassesPerFrame: number;
  accumulate: boolean;
  lineWidth: Envelope;
  collisionDistance: Envelope;
  /** Drawing opacity 0–1. Supports fixed / sweep / random modes. */
  opacity: Envelope;
  angleSetMode: AngleSetMode;
  blendModeFixed: GlobalCompositeOperation | 'invert';
  blendModeRandom: boolean;
  brushShapeMode: BrushShapeMode;
  brushShapeFixed: VLBrushShape;
  lineSpacing: Envelope;
  /** Output resolution id, e.g. "1280x720". Must match a VIDEO_RESOLUTIONS entry. */
  resolution: VideoResolutionId;
  /** Colour depth: 32 = full colour, 8 = 256 colours, 4 = 16 colours, 1 = B&W. */
  colorDepth: 32 | 8 | 4 | 1;
  /** Bayer ordered dithering — only meaningful when colorDepth is 4 or 1. */
  dither: boolean;
  /** Stretch torus to fill the full output frame (no letterbox / black bars). */
  stretchToFit: boolean;
}

export const DEFAULT_RECIPE: VideoRecipe = {
  drawFunction: 'draws-me-lines',
  fps: 24,
  duration: 5,
  linesPerFrame: 5,
  drawPassesPerFrame: 1,
  accumulate: true,
  lineWidth: { mode: 'fixed', min: 2, max: 44 },
  collisionDistance: { mode: 'fixed', min: 5, max: 5 },
  opacity: { mode: 'fixed', min: 1, max: 1 },
  angleSetMode: 'fixed',
  blendModeFixed: 'source-over',
  blendModeRandom: false,
  brushShapeMode: 'fixed',
  brushShapeFixed: 'Line',
  lineSpacing: { mode: 'fixed', min: 8, max: 8 },
  resolution: '1280x720',
  colorDepth: 32,
  dither: false,
  stretchToFit: false,
};

export function resolveEnvelope(env: Envelope, frameIdx: number, totalFrames: number): number {
  const t = totalFrames <= 1 ? 0 : frameIdx / (totalFrames - 1);
  switch (env.mode) {
    case 'fixed':  return env.min;
    case 'sweep':  return env.min + (env.max - env.min) * t;
    case 'random': return env.min + Math.random() * (env.max - env.min);
  }
}

export function resolveBlendMode(recipe: VideoRecipe): GlobalCompositeOperation | 'invert' {
  if (recipe.blendModeRandom) {
    return ALL_BLEND_MODES[Math.floor(Math.random() * ALL_BLEND_MODES.length)];
  }
  return recipe.blendModeFixed;
}

export function resolveBrushShape(recipe: VideoRecipe): VLBrushShape {
  if (recipe.brushShapeMode === 'random') {
    return ALL_BRUSH_SHAPES[Math.floor(Math.random() * ALL_BRUSH_SHAPES.length)];
  }
  return recipe.brushShapeFixed;
}

const LS_KEY = 'awl_video_recipe_v3';

export function saveRecipe(recipe: VideoRecipe): void {
  try { localStorage.setItem(LS_KEY, JSON.stringify(recipe)); } catch {}
}

function mergeEnvelope(base: Envelope, saved: unknown): Envelope {
  if (
    saved !== null && typeof saved === 'object' &&
    'mode' in (saved as object) && 'min' in (saved as object) && 'max' in (saved as object) &&
    (saved as Envelope).mode in { fixed: 1, sweep: 1, random: 1 } &&
    typeof (saved as Envelope).min === 'number' &&
    typeof (saved as Envelope).max === 'number'
  ) {
    return saved as Envelope;
  }
  return base;
}

function sanitizeRecipe(parsed: Record<string, unknown>): VideoRecipe {
  const VALID_DRAW_FUNCTIONS: DrawFunction[] = ['draws-me-lines'];
  const VALID_ANGLE_MODES: AngleSetMode[] = ['fixed', 'random-subset'];
  const VALID_BRUSH_MODES: BrushShapeMode[] = ['fixed', 'random'];
  const ALL_BLEND_SET = new Set<string>(ALL_BLEND_MODES);

  const drawFunction: DrawFunction =
    VALID_DRAW_FUNCTIONS.includes(parsed.drawFunction as DrawFunction)
      ? (parsed.drawFunction as DrawFunction)
      : DEFAULT_RECIPE.drawFunction;

  const angleSetMode: AngleSetMode =
    VALID_ANGLE_MODES.includes(parsed.angleSetMode as AngleSetMode)
      ? (parsed.angleSetMode as AngleSetMode)
      : DEFAULT_RECIPE.angleSetMode;

  const brushShapeMode: BrushShapeMode =
    VALID_BRUSH_MODES.includes(parsed.brushShapeMode as BrushShapeMode)
      ? (parsed.brushShapeMode as BrushShapeMode)
      : DEFAULT_RECIPE.brushShapeMode;

  const brushShapeFixed: VLBrushShape =
    (ALL_BRUSH_SHAPES as readonly string[]).includes(parsed.brushShapeFixed as string)
      ? (parsed.brushShapeFixed as VLBrushShape)
      : DEFAULT_RECIPE.brushShapeFixed;

  const blendModeFixed: GlobalCompositeOperation | 'invert' =
    ALL_BLEND_SET.has(parsed.blendModeFixed as string)
      ? (parsed.blendModeFixed as GlobalCompositeOperation | 'invert')
      : DEFAULT_RECIPE.blendModeFixed;

  const posNum = (v: unknown, fallback: number): number =>
    typeof v === 'number' && isFinite(v) && v > 0 ? v : fallback;

  const fps         = posNum(parsed.fps,          DEFAULT_RECIPE.fps);
  const duration    = posNum(parsed.duration,     DEFAULT_RECIPE.duration);
  const linesPerFrame = posNum(parsed.linesPerFrame, DEFAULT_RECIPE.linesPerFrame);
  const drawPassesPerFrame = Math.max(1, Math.round(
    typeof parsed.drawPassesPerFrame === 'number' && isFinite(parsed.drawPassesPerFrame)
      ? parsed.drawPassesPerFrame
      : DEFAULT_RECIPE.drawPassesPerFrame
  ));

  const bool = (v: unknown, fallback: boolean): boolean =>
    typeof v === 'boolean' ? v : fallback;
  const accumulate      = bool(parsed.accumulate,      DEFAULT_RECIPE.accumulate);
  const blendModeRandom = bool(parsed.blendModeRandom, DEFAULT_RECIPE.blendModeRandom);
  const dither          = bool(parsed.dither,          DEFAULT_RECIPE.dither);
  const stretchToFit    = bool(parsed.stretchToFit,    DEFAULT_RECIPE.stretchToFit);

  const lineWidth        = mergeEnvelope(DEFAULT_RECIPE.lineWidth,        parsed.lineWidth);
  const cdRaw            = mergeEnvelope(DEFAULT_RECIPE.collisionDistance, parsed.collisionDistance);
  const collisionDistance: Envelope = cdRaw;
  const lineSpacing      = mergeEnvelope(DEFAULT_RECIPE.lineSpacing,      parsed.lineSpacing);
  const opRaw            = mergeEnvelope(DEFAULT_RECIPE.opacity,          parsed.opacity);
  const opacity: Envelope = {
    ...opRaw,
    min: Math.max(0, Math.min(1, opRaw.min)),
    max: Math.max(0, Math.min(1, opRaw.max)),
  };

  const VALID_RESOLUTION_IDS = VIDEO_RESOLUTIONS.map(r => r.id);
  const resolution: VideoResolutionId =
    VALID_RESOLUTION_IDS.includes(parsed.resolution as VideoResolutionId)
      ? (parsed.resolution as VideoResolutionId)
      : DEFAULT_RECIPE.resolution;

  const VALID_DEPTHS = [32, 8, 4, 1] as const;
  const colorDepth: 32 | 8 | 4 | 1 =
    (VALID_DEPTHS as readonly number[]).includes(parsed.colorDepth as number)
      ? (parsed.colorDepth as 32 | 8 | 4 | 1)
      : DEFAULT_RECIPE.colorDepth;

  // Dither is only meaningful for 4-bit or 1-bit; force off for Full/256
  const ditherFinal = (colorDepth === 4 || colorDepth === 1) ? dither : false;

  return {
    drawFunction, fps, duration, linesPerFrame, drawPassesPerFrame, accumulate,
    lineWidth, collisionDistance, opacity, angleSetMode,
    blendModeFixed, blendModeRandom,
    brushShapeMode, brushShapeFixed, lineSpacing,
    resolution, colorDepth, dither: ditherFinal, stretchToFit,
  };
}

export function loadRecipe(): VideoRecipe {
  try {
    const raw = localStorage.getItem(LS_KEY);
    if (raw) {
      const parsed = JSON.parse(raw) as Record<string, unknown>;
      return sanitizeRecipe(parsed);
    }
  } catch {}
  return { ...DEFAULT_RECIPE };
}

// ── Recorder engine ────────────────────────────────────────────────────────

export interface VideoRecorderConfig {
  recipe: VideoRecipe;
  outputCanvas: HTMLCanvasElement;
  onDrawFrame: (frameIdx: number, totalFrames: number) => void;
  onComposite: () => void;
  onProgress: (frame: number, total: number) => void;
  /** Called when recording finishes. The host is responsible for offering save/download UI. */
  onDone: (blob: Blob, fileName: string) => void;
}

export interface VideoRecorderHandle {
  start: () => void;
  stop: () => void;
}

/** Trigger a direct file download in the browser. */
export function downloadVideoBlob(blob: Blob, fileName: string) {
  const url = URL.createObjectURL(blob);
  const a = document.createElement('a');
  a.href = url;
  a.download = fileName;
  a.click();
  // Revoke after a short delay to let the download start
  setTimeout(() => URL.revokeObjectURL(url), 5000);
}

/** Open the native share sheet with the video file (iPad: lets user save to Photos). */
export function shareVideoBlob(blob: Blob, fileName: string, mimeType: string) {
  const file = new File([blob], fileName, { type: mimeType });
  if (navigator.canShare && navigator.canShare({ files: [file] })) {
    navigator.share({ files: [file], title: 'Draw Static Video' }).catch(() => {});
  }
}

/** Lightweight rAF-driven runner for live preview (no MediaRecorder, no output canvas). */
export interface LivePreviewHandle {
  start: () => void;
  stop: () => void;
}

export function createLivePreviewer(config: {
  recipe: VideoRecipe;
  onDrawFrame: (frameIdx: number, totalFrames: number) => void;
  onDone: () => void;
}): LivePreviewHandle {
  const { recipe, onDrawFrame, onDone } = config;
  const totalFrames = Math.round(recipe.fps * recipe.duration);
  const frameDuration = 1000 / recipe.fps;
  let stopped = false;
  let currentFrame = 0;
  let rafHandle = 0;
  let lastFrameTime = 0;

  const stopAll = () => {
    if (stopped) return;
    stopped = true;
    cancelAnimationFrame(rafHandle);
    onDone();
  };

  const rafLoop = (now: DOMHighResTimeStamp) => {
    if (stopped || currentFrame >= totalFrames) {
      stopAll();
      return;
    }
    if (now - lastFrameTime >= frameDuration) {
      lastFrameTime = now;
      onDrawFrame(currentFrame, totalFrames);
      currentFrame++;
    }
    rafHandle = requestAnimationFrame(rafLoop);
  };

  return {
    start() {
      rafHandle = requestAnimationFrame((now) => {
        lastFrameTime = now;
        rafHandle = requestAnimationFrame(rafLoop);
      });
    },
    stop() {
      stopAll();
    },
  };
}

function createVideoRecorderLegacy(config: VideoRecorderConfig): VideoRecorderHandle {
  const { recipe, outputCanvas, onDrawFrame, onComposite, onProgress, onDone } = config;
  const totalFrames = Math.round(recipe.fps * recipe.duration);
  const frameDuration = 1000 / recipe.fps;
  let stopped = false;
  let currentFrame = 0;
  const chunks: Blob[] = [];

  // Prefer MP4 on Apple devices (iPad/iPhone/Safari) — natively playable and
  // saveable to Photos via Share Sheet. Fall back to WebM on other browsers.
  const isApple = /iPad|iPhone|iPod/.test(navigator.userAgent) ||
    (navigator.platform === 'MacIntel' && navigator.maxTouchPoints > 1);
  let mimeType: string;
  if (isApple) {
    mimeType = 'video/mp4;codecs=avc1';
    if (!MediaRecorder.isTypeSupported(mimeType)) mimeType = 'video/mp4';
    if (!MediaRecorder.isTypeSupported(mimeType)) mimeType = 'video/webm;codecs=vp8';
    if (!MediaRecorder.isTypeSupported(mimeType)) mimeType = 'video/webm';
  } else {
    mimeType = 'video/webm;codecs=vp9';
    if (!MediaRecorder.isTypeSupported(mimeType)) mimeType = 'video/webm;codecs=vp8';
    if (!MediaRecorder.isTypeSupported(mimeType)) mimeType = 'video/webm';
    if (!MediaRecorder.isTypeSupported(mimeType)) mimeType = 'video/mp4';
  }

  const stream = outputCanvas.captureStream(recipe.fps);
  let recorder: MediaRecorder;
  try {
    recorder = new MediaRecorder(stream, { mimeType, videoBitsPerSecond: 12_000_000 });
  } catch {
    try {
      recorder = new MediaRecorder(stream, { videoBitsPerSecond: 12_000_000 });
    } catch {
      recorder = new MediaRecorder(stream);
    }
  }

  recorder.ondataavailable = (e) => { if (e.data.size > 0) chunks.push(e.data); };
  recorder.onstop = () => {
    const actualMime = recorder.mimeType || mimeType;
    const blob = new Blob(chunks, { type: actualMime });
    const ext = actualMime.includes('mp4') ? 'mp4' : 'webm';
    const fileName = `draws_me_${Date.now()}.${ext}`;
    // Pass blob back to the caller — they decide when/how to offer save/download.
    onDone(blob, fileName);
  };

  let rafHandle = 0;
  let lastFrameTime = 0;
  let recorderStopped = false;

  const stopAll = () => {
    if (recorderStopped) return;
    recorderStopped = true;
    stopped = true;
    cancelAnimationFrame(rafHandle);
    if (recorder.state !== 'inactive') recorder.stop();
    stream.getTracks().forEach(t => t.stop());
  };

  // rAF-driven loop: checks wall-clock elapsed time to decide when to advance
  // a frame, giving deterministic frame pacing regardless of browser throttling.
  const rafLoop = (now: DOMHighResTimeStamp) => {
    if (stopped || currentFrame >= totalFrames) {
      stopAll();
      return;
    }
    if (now - lastFrameTime >= frameDuration) {
      lastFrameTime = now;
      onDrawFrame(currentFrame, totalFrames);
      onComposite();
      onProgress(currentFrame + 1, totalFrames);
      currentFrame++;
    }
    rafHandle = requestAnimationFrame(rafLoop);
  };

  return {
    start() {
      recorder.start(Math.max(20, Math.round(1000 / recipe.fps)));
      // Initialize progress at 0/total so the UI shows recording has started
      // before any frame is drawn. rafLoop advances to 1/total after first draw.
      onProgress(0, totalFrames);
      rafHandle = requestAnimationFrame((now) => {
        lastFrameTime = now;
        rafHandle = requestAnimationFrame(rafLoop);
      });
    },
    stop() {
      stopAll();
    },
  };
}

/**
 * WebCodecs-based recorder. Assigns explicit PTS (presentation timestamps) to
 * every frame so the output duration matches recipe.duration exactly, regardless
 * of how long each frame takes to compute.
 */
function createVideoRecorderWebCodecs(config: VideoRecorderConfig): VideoRecorderHandle {
  const { recipe, outputCanvas, onDrawFrame, onComposite, onProgress, onDone } = config;
  const totalFrames = Math.round(recipe.fps * recipe.duration);
  const OUT_W = outputCanvas.width;
  const OUT_H = outputCanvas.height;

  let stopped = false;
  let currentFrame = 0;
  let rafHandle = 0;
  let finalizeCalled = false;

  const target = new ArrayBufferTarget();
  const muxer = new Muxer({
    target,
    video: { codec: 'avc', width: OUT_W, height: OUT_H, frameRate: recipe.fps },
    fastStart: 'in-memory',
  });

  const frameDurationUs = Math.round(1_000_000 / recipe.fps);
  let encoderError = false;
  const encoder = new VideoEncoder({
    output: (chunk, meta) => {
      if (finalizeCalled) return;
      // addVideoChunk passes sample.duration which is null from VideoEncoder — use addVideoChunkRaw
      // with an explicit duration so mp4-muxer never sees a non-negative violation.
      const data = new Uint8Array(chunk.byteLength);
      chunk.copyTo(data);
      muxer.addVideoChunkRaw(data, chunk.type, chunk.timestamp, frameDurationUs, meta);
    },
    error: (e) => { encoderError = true; console.error('[VideoEncoder]', e); },
  });

  // Try codecs from most to least capable; configure() may throw synchronously on bad codec
  const codecCandidates = ['avc1.640028', 'avc1.4D001F', 'avc1.42001e'];
  let configured = false;
  for (const codec of codecCandidates) {
    try {
      encoder.configure({ codec, width: OUT_W, height: OUT_H, bitrate: 12_000_000, framerate: recipe.fps });
      configured = true;
      break;
    } catch { /* try next */ }
  }
  if (!configured) {
    encoder.close();
    throw new Error('VideoEncoder: no supported H.264 codec found');
  }

  const finalize = () => {
    if (finalizeCalled) return;
    finalizeCalled = true;
    encoder.flush().then(() => {
      encoder.close();
      muxer.finalize();
      const blob = new Blob([target.buffer], { type: 'video/mp4' });
      onDone(blob, `draws_me_${Date.now()}.mp4`);
    }).catch((e) => console.error('[VideoRecorder] flush error', e));
  };

  const rafLoop = () => {
    if (stopped) return;

    if (currentFrame >= totalFrames) {
      finalize();
      return;
    }

    onDrawFrame(currentFrame, totalFrames);
    onComposite();

    // Explicit PTS in microseconds — correct duration regardless of wall-clock speed
    const timestamp = Math.round(currentFrame * 1_000_000 / recipe.fps);
    try {
      const frame = new VideoFrame(outputCanvas, { timestamp });
      encoder.encode(frame, { keyFrame: currentFrame % 30 === 0 });
      frame.close();
    } catch (e) {
      console.error('[VideoRecorder] encode error', e);
    }

    onProgress(currentFrame + 1, totalFrames);
    currentFrame++;
    rafHandle = requestAnimationFrame(rafLoop);
  };

  return {
    start() {
      onProgress(0, totalFrames);
      rafHandle = requestAnimationFrame(rafLoop);
    },
    stop() {
      if (stopped) return;
      stopped = true;
      cancelAnimationFrame(rafHandle);
      finalize();
    },
  };
}

/** Public factory — uses WebCodecs when available, falls back to MediaRecorder. */
export function createVideoRecorder(config: VideoRecorderConfig): VideoRecorderHandle {
  if (typeof VideoEncoder !== 'undefined' && typeof VideoFrame !== 'undefined') {
    return createVideoRecorderWebCodecs(config);
  }
  return createVideoRecorderLegacy(config);
}
