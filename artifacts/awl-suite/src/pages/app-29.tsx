import { useRef, useState, useEffect, useCallback } from "react";
import { saveCanvasAs } from "@/lib/saveWithWatermark";
import { Link } from "wouter";
import { Home, Video, Square, Upload, ChevronDown, ChevronUp, X, Camera, Play } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Slider } from "@/components/ui/slider";
import {
  glitchRegistry,
  type GlitchEffect,
  type GlitchExtras,
  type GlitchImageSource,
} from "./app29/glitchEffects";

// ─── Ease functions ────────────────────────────────────────────────────────────
const EASES: Record<string, (t: number) => number> = {
  linear: (t) => t,
  sine: (t) => (1 - Math.cos(t * Math.PI)) / 2,
  elastic: (t) => {
    if (t === 0 || t === 1) return t;
    return Math.pow(2, -10 * t) * Math.sin(((t - 0.075) * Math.PI * 2) / 0.3) + 1;
  },
};

// ─── Motion effect definitions ────────────────────────────────────────────────
interface MotionState {
  enabled: boolean;
  ease: string;
  params: Record<string, number>;
}

const MOTION_DEFAULTS: Record<
  string,
  {
    label: string;
    params: Record<string, { label: string; min: number; max: number; step: number; default: number; showButtons?: boolean }>;
  }
> = {
  rotate: {
    label: "Rotate",
    params: { speed: { label: "Revolutions / loop", min: 0.1, max: 4, step: 0.1, default: 1, showButtons: true } },
  },
  zoom: {
    label: "Zoom",
    params: {
      minZoom: { label: "Min Zoom", min: 0.1, max: 2.0, step: 0.05, default: 1.0 },
      maxZoom: { label: "Max Zoom", min: 0.1, max: 4.0, step: 0.05, default: 1.4 },
    },
  },
  sineTrans: {
    label: "Sine Translate",
    params: {
      amplitude: { label: "Amplitude (px)", min: 0, max: 1111, step: 1, default: 120 },
      angle: { label: "Direction (°)", min: 0, max: 360, step: 1, default: 0 },
    },
  },
  circDrift: {
    label: "Circular Drift",
    params: { radius: { label: "Radius (px)", min: 0, max: 1111, step: 1, default: 100 } },
  },
  linearPan: {
    label: "Linear Pan",
    params: {
      angle: { label: "Direction (°)", min: 0, max: 359, step: 1, default: 0 },
      speed: { label: "Tiles / loop",  min: 1, max: 8,   step: 1, default: 1 },
    },
  },
};

function buildMotionDefaults(): Record<string, MotionState> {
  const out: Record<string, MotionState> = {};
  for (const [id, def] of Object.entries(MOTION_DEFAULTS)) {
    const params: Record<string, number> = {};
    for (const [k, v] of Object.entries(def.params)) params[k] = v.default;
    out[id] = { enabled: false, ease: "sine", params };
  }
  return out;
}

function buildGlitchDefaults(): Record<string, { enabled: boolean; params: Record<string, number> }> {
  const out: Record<string, { enabled: boolean; params: Record<string, number> }> = {};
  for (const ef of glitchRegistry) {
    out[ef.id] = { enabled: false, params: { ...ef.defaultParams } };
  }
  return out;
}

// ─── Helpers ──────────────────────────────────────────────────────────────────
const MAX_DIM = 4096;
const MAX_AREA = 16_000_000;

function clampDimensions(w: number, h: number): { w: number; h: number } {
  if (w > MAX_DIM) { h = Math.round(h * MAX_DIM / w); w = MAX_DIM; }
  if (h > MAX_DIM) { w = Math.round(w * MAX_DIM / h); h = MAX_DIM; }
  if (w * h > MAX_AREA) {
    const scale = Math.sqrt(MAX_AREA / (w * h));
    w = Math.round(w * scale);
    h = Math.round(h * scale);
  }
  return { w, h };
}

function releaseMotionImage(source: GlitchImageSource | null) {
  if (source && "close" in source && typeof source.close === "function") {
    source.close();
  }
}

// ─── Component ────────────────────────────────────────────────────────────────
export default function App29() {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const animRef = useRef<number>(0);
  const startTimeRef = useRef<number>(0);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const mediaRecorderRef = useRef<MediaRecorder | null>(null);
  const recordedChunksRef = useRef<Blob[]>([]);

  // Source image
  const imageBitmapRef = useRef<GlitchImageSource | null>(null);
  const tileSizeRef = useRef<{ w: number; h: number }>({ w: 200, h: 200 });

  // Three offscreen buffers:
  // trailCanvas  — previous complete frame (end of last cycle); Motion Trail reads this
  // midCanvas    — current frame just after main draw, before post-effects; RGB Split reads this
  // scratchCanvas — general-purpose temp buffer for effects that need one
  const trailCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const midCanvasRef = useRef<HTMLCanvasElement | null>(null);
  const scratchCanvasRef = useRef<HTMLCanvasElement | null>(null);

  // Stutter: freeze canvas holds the frame that stutter replays
  const stutterFreezeRef = useRef<HTMLCanvasElement | null>(null);
  const stutterHoldRef = useRef<number>(0);

  // Pingpong
  const [pingPong, setPingPong] = useState(false);
  const pingPongRef = useRef(false);

  // Loop duration
  const [loopDuration, setLoopDuration] = useState(10);
  const loopDurationRef = useRef(10);

  // Motion + Glitch state — also kept in refs for RAF
  const [motionState, setMotionState] = useState<Record<string, MotionState>>(buildMotionDefaults);
  const motionRef = useRef(motionState);

  const [glitchState, setGlitchState] = useState(buildGlitchDefaults);
  const glitchRef = useRef(glitchState);

  // Recording
  const [isRecording, setIsRecording] = useState(false);
  const [videoReady, setVideoReady] = useState<File | null>(null);
  const [recStatus, setRecStatus] = useState("");

  // UI
  const [panelOpen, setPanelOpen] = useState(true);
  const [openSection, setOpenSection] = useState<"motion" | "glitch" | "recording" | null>("motion");
  const [imageLoaded, setImageLoaded] = useState(false);
  const [isDragOver, setIsDragOver] = useState(false);
  const [isPaused, setIsPaused] = useState(false);
  const isPausedRef = useRef(false);

  // Keep refs in sync
  useEffect(() => { pingPongRef.current = pingPong; }, [pingPong]);
  useEffect(() => { loopDurationRef.current = loopDuration; }, [loopDuration]);
  useEffect(() => { motionRef.current = motionState; }, [motionState]);
  useEffect(() => { glitchRef.current = glitchState; }, [glitchState]);
  useEffect(() => { isPausedRef.current = isPaused; }, [isPaused]);

  // Keep glitch state in sync if the registry gains new effects (e.g. after a hot-reload)
  useEffect(() => {
    setGlitchState((prev) => {
      let changed = false;
      const next = { ...prev };
      for (const ef of glitchRegistry) {
        if (!next[ef.id]) {
          next[ef.id] = { enabled: false, params: { ...ef.defaultParams } };
          changed = true;
        }
      }
      return changed ? next : prev;
    });
  }, []);

  // ─── Canvas sizing ─────────────────────────────────────────────────────────
  const setupCanvas = useCallback(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const dpr = window.devicePixelRatio || 1;
    let cw = window.innerWidth;
    let ch = window.innerHeight;
    // Cap total pixel area at 16MP
    if (cw * ch * dpr * dpr > MAX_AREA) {
      const scale = Math.sqrt(MAX_AREA / (cw * ch * dpr * dpr));
      cw = Math.round(cw * scale);
      ch = Math.round(ch * scale);
    }
    const pw = Math.round(cw * dpr);
    const ph = Math.round(ch * dpr);
    canvas.width = pw;
    canvas.height = ph;
    canvas.style.width = `${window.innerWidth}px`;
    canvas.style.height = `${window.innerHeight}px`;

    // Resize all offscreen buffers to match
    for (const ref of [trailCanvasRef, midCanvasRef, scratchCanvasRef, stutterFreezeRef]) {
      if (ref.current) { ref.current.width = pw; ref.current.height = ph; }
    }
  }, []);

  // ─── Init ─────────────────────────────────────────────────────────────────
  useEffect(() => {
    let destroyed = false;
    trailCanvasRef.current = document.createElement("canvas");
    midCanvasRef.current = document.createElement("canvas");
    scratchCanvasRef.current = document.createElement("canvas");
    stutterFreezeRef.current = document.createElement("canvas");
    setupCanvas();

    const onResize = () => setupCanvas();
    window.addEventListener("resize", onResize);

    // ── Render loop (defined here so it closes over `destroyed`) ─────────────
    const canvas = canvasRef.current;
    if (!canvas) return;
    const render = () => {
      if (destroyed) return;
      animRef.current = requestAnimationFrame(render);
      const ctx = canvas.getContext("2d");
      if (!ctx) return;

      if (isPausedRef.current) return;

      const now = performance.now() / 1000;
      const t = now - startTimeRef.current;
      const dur = loopDurationRef.current;
      const rawPhase = (t % dur) / dur;
      const phase = pingPongRef.current ? Math.sin(rawPhase * Math.PI) : rawPhase;

      const W = canvas.width;
      const H = canvas.height;
      const cx = W / 2;
      const cy = H / 2;

      const motion = motionRef.current;
      const glitch = glitchRef.current;
      const imgBmp = imageBitmapRef.current;

      const trailC = trailCanvasRef.current;
      const midC = midCanvasRef.current;
      const scratchC = scratchCanvasRef.current;
      const freezeC = stutterFreezeRef.current;
      const freezeCtx = freezeC?.getContext("2d");

      const extras: GlitchExtras = {
        trailCanvas: trailC,
        midCanvas: midC,
        scratchCanvas: scratchC,
        t,
        rawPhase,
        loopDuration: dur,
      };

      // ── Stutter: if in hold, replay frozen frame and skip the rest ──────────
      const stutterCfg = glitch["stutter"];
      if (stutterCfg?.enabled && stutterHoldRef.current > 0) {
        stutterHoldRef.current--;
        if (freezeC) {
          ctx.clearRect(0, 0, W, H);
          ctx.drawImage(freezeC, 0, 0);
        }
        return;
      }
      // Maybe enter a stutter hold next
      if (stutterCfg?.enabled) {
        const prob = (stutterCfg.params.probability ?? 0.6) / 60;
        if (Math.random() < prob) {
          stutterHoldRef.current = Math.max(1, Math.floor(Math.random() * (stutterCfg.params.maxFrames ?? 12)));
        }
      }

      // ── Clear canvas ────────────────────────────────────────────────────────
      ctx.clearRect(0, 0, W, H);
      ctx.save();

      // ── Linear Pan: computed in screen-space BEFORE any rotate/zoom ─────────
      // Applying the pan here (folded into the initial center translate) keeps it
      // fully decoupled from Rotate and Zoom. At the loop wrap, rotate/zoom reset
      // independently and the pan's tile-periodic wrap remains seamless with no
      // compound discontinuity between effects.
      // Uses rawPhase (linear 0→1) rather than the ping-pong-shaped phase so that
      // the offset at loop-end is exactly N × tile-width — guaranteeing a seamless
      // tile-periodic wrap regardless of ping-pong mode.
      let panX = 0, panY = 0;
      if (motion.linearPan?.enabled) {
        const { w: tw, h: th } = tileSizeRef.current;
        const speed = Math.round(motion.linearPan.params.speed ?? 1);
        const rad = ((motion.linearPan.params.angle ?? 0) * Math.PI) / 180;
        // Round tile counts to the nearest integer so the offset at rawPhase=1
        // is always an exact multiple of (tw, th). This guarantees a seamless
        // tile-periodic wrap at every angle, not just cardinal directions.
        // (e.g. 45° at speed 2 → dx=1, dy=1 instead of dx≈1.41, dy≈1.41)
        const dx = Math.round(speed * Math.cos(rad));
        const dy = Math.round(speed * Math.sin(rad));
        panX = rawPhase * tw * dx;
        panY = rawPhase * th * dy;
      }
      ctx.translate(cx + panX, cy + panY);

      // ── Pre-draw effects (vibrate only — hue rotate is now post) ────────────
      for (const ef of glitchRegistry.filter((e) => e.order === "pre")) {
        const cfg = glitch[ef.id];
        if (!cfg?.enabled) continue;
        ef.apply(ctx, canvas, phase, cfg.params, imgBmp, extras);
      }

      // ── Motion transforms ───────────────────────────────────────────────────
      const easeP = (id: string, p: number) =>
        (EASES[motion[id]?.ease ?? "sine"] ?? EASES.sine)(p);

      if (motion.rotate?.enabled) {
        const ep = easeP("rotate", phase);
        ctx.rotate(ep * (motion.rotate.params.speed ?? 1) * Math.PI * 2);
      }

      let currentZoomScale = 1.0;
      if (motion.zoom?.enabled) {
        const ep = easeP("zoom", phase);
        const minZ = motion.zoom.params.minZoom ?? 1.0;
        const maxZ = motion.zoom.params.maxZoom ?? 1.4;
        currentZoomScale = minZ + (maxZ - minZ) * Math.sin(ep * Math.PI);
        ctx.scale(currentZoomScale, currentZoomScale);
      }

      if (motion.sineTrans?.enabled) {
        const ep = easeP("sineTrans", phase);
        const amp = motion.sineTrans.params.amplitude ?? 120;
        const rad = ((motion.sineTrans.params.angle ?? 0) * Math.PI) / 180;
        const d = Math.sin(ep * Math.PI * 2) * amp;
        ctx.translate(Math.cos(rad) * d, Math.sin(rad) * d);
      }

      if (motion.circDrift?.enabled) {
        const ep = easeP("circDrift", phase);
        const r = motion.circDrift.params.radius ?? 100;
        ctx.translate(Math.cos(ep * Math.PI * 2) * r, Math.sin(ep * Math.PI * 2) * r);
      }

      // ── Tiled draw ──────────────────────────────────────────────────────────
      const safeScale = Math.max(0.05, currentZoomScale);

      // Extra tiles needed to cover the maximum translation offset from any
      // active motion effect (linearPan, sineTrans, circDrift all shift the
      // canvas origin — the tile region must extend by that extra amount).
      const _tw = imgBmp ? tileSizeRef.current.w : 200;
      const _th = imgBmp ? tileSizeRef.current.h : 200;
      let extraCols = 0, extraRows = 0;
      if (motion.linearPan?.enabled) {
        const speed = Math.round(motion.linearPan.params.speed ?? 1);
        const rad = ((motion.linearPan.params.angle ?? 0) * Math.PI) / 180;
        // Use the same rounded dx/dy as the pan transform so padding matches exactly
        extraCols = Math.max(extraCols, Math.abs(Math.round(speed * Math.cos(rad))) + 1);
        extraRows = Math.max(extraRows, Math.abs(Math.round(speed * Math.sin(rad))) + 1);
      }
      if (motion.sineTrans?.enabled) {
        const amp = motion.sineTrans.params.amplitude ?? 120;
        extraCols = Math.max(extraCols, Math.ceil(amp / _tw) + 1);
        extraRows = Math.max(extraRows, Math.ceil(amp / _th) + 1);
      }
      if (motion.circDrift?.enabled) {
        const driftR = motion.circDrift.params.radius ?? 100;
        extraCols = Math.max(extraCols, Math.ceil(driftR / _tw) + 1);
        extraRows = Math.max(extraRows, Math.ceil(driftR / _th) + 1);
      }

      if (imgBmp) {
        const { w: tw, h: th } = tileSizeRef.current;
        const halfDiag = Math.sqrt(W * W + H * H) / 2 / safeScale;
        const cols = Math.ceil(halfDiag / tw) + 2 + extraCols;
        const rows = Math.ceil(halfDiag / th) + 2 + extraRows;
        for (let r = -rows; r <= rows; r++) {
          for (let c = -cols; c <= cols; c++) {
            ctx.drawImage(imgBmp, c * tw, r * th, tw, th);
          }
        }
      } else {
        const tw = 200, th = 200;
        const halfDiag = Math.sqrt(W * W + H * H) / 2 / safeScale;
        const cols = Math.ceil(halfDiag / tw) + 2 + extraCols;
        const rows = Math.ceil(halfDiag / th) + 2 + extraRows;
        for (let r = -rows; r <= rows; r++) {
          for (let c = -cols; c <= cols; c++) {
            const hue = ((r + c + Math.floor(t * 15)) * 47) % 360;
            ctx.fillStyle = `hsl(${hue},55%,18%)`;
            ctx.fillRect(c * tw, r * th, tw, th);
            ctx.strokeStyle = `hsl(${hue},55%,35%)`;
            ctx.lineWidth = 2;
            ctx.strokeRect(c * tw + 4, r * th + 4, tw - 8, th - 8);
          }
        }
      }

      ctx.restore();

      // ── Snapshot to midCanvas BEFORE post-effects (RGB Split source) ────────
      if (midC && midC.width > 0) {
        const mCtx = midC.getContext("2d");
        if (mCtx) {
          mCtx.clearRect(0, 0, W, H);
          mCtx.drawImage(canvas, 0, 0);
        }
      }

      // ── Post-draw effects ───────────────────────────────────────────────────
      for (const ef of glitchRegistry.filter((e) => e.order === "post")) {
        if (ef.id === "stutter") continue;
        const cfg = glitch[ef.id];
        if (!cfg?.enabled) continue;
        ef.apply(ctx, canvas, phase, cfg.params, imgBmp, extras);
      }

      // ── Update trailCanvas with this frame's final output ───────────────────
      if (trailC && trailC.width > 0) {
        const tCtx = trailC.getContext("2d");
        if (tCtx) {
          tCtx.clearRect(0, 0, W, H);
          tCtx.drawImage(canvas, 0, 0);
        }
      }

      // ── Update stutter freeze canvas ────────────────────────────────────────
      if (freezeC && freezeCtx && freezeC.width > 0) {
        freezeCtx.clearRect(0, 0, W, H);
        freezeCtx.drawImage(canvas, 0, 0);
      }
    };

    animRef.current = requestAnimationFrame(render);

    return () => {
      destroyed = true;
      window.removeEventListener("resize", onResize);
      if (animRef.current) cancelAnimationFrame(animRef.current);
      releaseMotionImage(imageBitmapRef.current);
      imageBitmapRef.current = null; // prevent closed bitmap from being drawn
    };
  }, [setupCanvas]);

  // ─── Load image ────────────────────────────────────────────────────────────
  const loadFile = useCallback(async (file: File) => {
    if (!file.type.startsWith("image/")) {
      setRecStatus("Please choose an image file");
      return;
    }
    const url = URL.createObjectURL(file);
    try {
      const image = new Image();
      image.decoding = "async";
      await new Promise<void>((resolve, reject) => {
        image.onload = () => resolve();
        image.onerror = () => reject(new Error("Image could not be decoded"));
        image.src = url;
      });
      const { w, h } = clampDimensions(image.naturalWidth, image.naturalHeight);
      let source: GlitchImageSource = image;
      if (w !== image.naturalWidth || h !== image.naturalHeight) {
        const tmp = document.createElement("canvas");
        tmp.width = w;
        tmp.height = h;
        tmp.getContext("2d")!.drawImage(image, 0, 0, w, h);
        source = tmp;
      }
      releaseMotionImage(imageBitmapRef.current);
      imageBitmapRef.current = source;
      tileSizeRef.current = { w, h };
      setImageLoaded(true);
      setRecStatus("");
      startTimeRef.current = performance.now() / 1000;
    } catch {
      setRecStatus("Could not load that image");
    } finally {
      URL.revokeObjectURL(url);
    }
  }, []);


  // ─── Recording ─────────────────────────────────────────────────────────────
  const startRecording = useCallback(() => {
    const canvas = canvasRef.current;
    if (!canvas || isRecording) return;
    recordedChunksRef.current = [];
    let mimeType = "";
    for (const t of ["video/mp4", "video/webm;codecs=vp9", "video/webm;codecs=vp8", "video/webm"]) {
      if (MediaRecorder.isTypeSupported(t)) { mimeType = t; break; }
    }
    try {
      const stream = canvas.captureStream(30);
      const opts: MediaRecorderOptions = { videoBitsPerSecond: 16_000_000 };
      if (mimeType) opts.mimeType = mimeType;
      let mr: MediaRecorder;
      try {
        mr = new MediaRecorder(stream, opts);
      } catch {
        mr = new MediaRecorder(stream, { videoBitsPerSecond: 8_000_000 });
      }
      mr.ondataavailable = (e) => { if (e.data.size > 0) recordedChunksRef.current.push(e.data); };
      mr.onstop = () => {
        const actualMime = mr.mimeType || mimeType || "video/mp4";
        const ext = actualMime.includes("mp4") ? "mp4" : "webm";
        const blob = new Blob(recordedChunksRef.current, { type: actualMime });
        const file = new File([blob], `motion_loop_${Date.now()}.${ext}`, { type: actualMime });
        setVideoReady(file);
        setRecStatus("Ready to save!");
        setIsRecording(false);
      };
      mediaRecorderRef.current = mr;
      mr.start(100);
      setIsRecording(true);
      setRecStatus(`Recording ${loopDurationRef.current}s loop…`);
      setTimeout(() => { if (mr.state === "recording") mr.stop(); }, loopDurationRef.current * 1000);
    } catch {
      setRecStatus("Recording not supported on this device");
    }
  }, [isRecording]);

  const saveVideo = useCallback(async () => {
    if (!videoReady) return;
    const canShare = navigator.canShare?.({ files: [videoReady] });
    if (canShare) {
      try { await navigator.share({ files: [videoReady], title: "Motion Loop" }); setVideoReady(null); setRecStatus("Saved!"); return; }
      catch {}
    }
    const url = URL.createObjectURL(videoReady);
    const a = document.createElement("a");
    a.href = url; a.download = videoReady.name; a.click();
    URL.revokeObjectURL(url);
    setVideoReady(null);
    setRecStatus("Downloaded!");
  }, [videoReady]);

  // ─── Save JPEG ─────────────────────────────────────────────────────────────
  const saveJpeg = useCallback(async () => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    await saveCanvasAs(canvas, "Motion Loop", `motion_loop_${Date.now()}.jpg`);
  }, []);

  // ─── Drag & drop ───────────────────────────────────────────────────────────
  const onDrop = useCallback((e: React.DragEvent) => {
    e.preventDefault(); setIsDragOver(false);
    const file = e.dataTransfer.files[0];
    if (file) loadFile(file);
  }, [loadFile]);

  // ─── State updaters ─────────────────────────────────────────────────────────
  const setMotionParam = (id: string, key: string, val: number) =>
    setMotionState((s) => ({ ...s, [id]: { ...s[id], params: { ...s[id].params, [key]: val } } }));
  const setMotionEnabled = (id: string, en: boolean) =>
    setMotionState((s) => ({ ...s, [id]: { ...s[id], enabled: en } }));
  const setMotionEase = (id: string, ease: string) =>
    setMotionState((s) => ({ ...s, [id]: { ...s[id], ease } }));
  const setGlitchParam = (id: string, key: string, val: number) =>
    setGlitchState((s) => ({ ...s, [id]: { ...s[id], params: { ...s[id].params, [key]: val } } }));
  const setGlitchEnabled = (id: string, en: boolean) =>
    setGlitchState((s) => ({ ...s, [id]: { ...s[id], enabled: en } }));

  const toggleSection = (s: typeof openSection) =>
    setOpenSection((prev) => (prev === s ? null : s));

  // ─── Render ────────────────────────────────────────────────────────────────
  return (
    <div className="relative w-screen h-screen overflow-hidden bg-black">
      {/* Canvas */}
      <canvas
        ref={canvasRef}
        className="absolute inset-0"
        style={{ touchAction: "none" }}
        onClick={() => setIsPaused((p) => !p)}
        onDragOver={(e) => { e.preventDefault(); setIsDragOver(true); }}
        onDragLeave={() => setIsDragOver(false)}
        onDrop={onDrop}
        data-testid="canvas-main"
      />

      {/* Pause overlay */}
      {isPaused && (
        <div
          className="absolute inset-0 z-40 flex flex-col items-center justify-center gap-4"
          style={{ background: "rgba(0,0,0,0.45)" }}
          onClick={() => setIsPaused(false)}
        >
          <div
            className="flex flex-col items-center gap-4 px-8 py-6 rounded-xl"
            style={{ background: "rgba(0,0,0,0.7)", backdropFilter: "blur(12px)" }}
            onClick={(e) => e.stopPropagation()}
          >
            <Play className="w-8 h-8 text-amber-400/60" />
            <p className="text-white/70 text-sm">Tap anywhere to resume</p>
            <Button
              size="default"
              className="bg-amber-500 hover:bg-amber-400 text-black font-bold px-6 gap-2"
              onClick={(e) => { e.stopPropagation(); saveJpeg(); }}
              data-testid="button-save-jpeg"
            >
              <Camera className="w-4 h-4" />
              Save JPEG
            </Button>
          </div>
        </div>
      )}

      {/* Drop overlay */}
      {isDragOver && (
        <div className="absolute inset-0 flex items-center justify-center bg-black/60 border-4 border-dashed border-amber-400 z-50 pointer-events-none">
          <p className="text-amber-300 text-2xl font-bold">Drop image to load</p>
        </div>
      )}

      {/* No-image hint */}
      {!imageLoaded && !isDragOver && (
        <div className="absolute inset-0 flex flex-col items-center justify-center gap-3 pointer-events-none z-10">
          <p className="text-white/40 text-base">Drop an image or tap Upload to begin</p>
        </div>
      )}

      {/* Top-left controls */}
      <div className="absolute top-3 left-3 z-30 flex gap-2">
        <Link href="/">
          <Button size="icon" variant="ghost" className="bg-black/50 text-white hover:bg-black/70" data-testid="button-home">
            <Home className="w-4 h-4" />
          </Button>
        </Link>
        <label
          htmlFor="motion-loop-image-upload"
          className="inline-flex h-10 w-10 cursor-pointer items-center justify-center rounded-md bg-black/50 text-amber-400 hover:bg-black/70"
          data-testid="button-upload"
          aria-label="Upload image"
        >
          <Upload className="w-4 h-4" />
        </label>
        <input
          id="motion-loop-image-upload"
          ref={fileInputRef}
          type="file"
          accept="image/*"
          className="absolute h-px w-px opacity-0"
          onClick={(e) => { e.currentTarget.value = ""; }}
          onChange={(e) => {
            const file = e.currentTarget.files?.[0];
            e.currentTarget.value = "";
            if (file) void loadFile(file);
          }}
        />
      </div>

      {/* Panel toggle */}
      <div className="absolute top-3 right-3 z-30">
        <Button size="sm" variant="ghost"
          className="bg-black/60 text-amber-400 border border-amber-900 hover:bg-black/80 text-xs px-3"
          onClick={() => setPanelOpen((p) => !p)}
          data-testid="button-panel-toggle"
        >
          {panelOpen ? "Hide Controls" : "Show Controls"}
        </Button>
      </div>

      {/* Side panel */}
      {panelOpen && (
        <div
          className="absolute top-0 right-0 h-full w-72 bg-black/85 border-l border-amber-900/40 overflow-y-auto z-20 flex flex-col"
          style={{ backdropFilter: "blur(8px)" }}
        >
          {/* Header */}
          <div className="p-3 border-b border-amber-900/30">
            <p className="text-amber-400 font-bold text-sm tracking-widest uppercase">Motion Loop Studio</p>
            <p className="text-white/40 text-xs mt-0.5">App 29</p>
          </div>

          {/* Ping-pong global toggle */}
          <div className="px-3 py-2 border-b border-white/5 flex items-center justify-between">
            <span className="text-white/70 text-xs">Ping-pong loop</span>
            <ToggleChip on={pingPong} onToggle={() => setPingPong((p) => !p)} testId="button-pingpong" />
          </div>

          {/* ── Motion ── */}
          <SectionHeader label="Motion" open={openSection === "motion"} onToggle={() => toggleSection("motion")} />
          {openSection === "motion" && (
            <div className="px-3 pb-3 space-y-4">
              {Object.entries(MOTION_DEFAULTS).map(([id, def]) => {
                const ms = motionState[id];
                return (
                  <div key={id} className="space-y-2">
                    <div className="flex items-center justify-between">
                      <span className="text-white/80 text-xs font-semibold">{def.label}</span>
                      <ToggleChip on={ms.enabled} onToggle={() => setMotionEnabled(id, !ms.enabled)} testId={`button-motion-${id}`} />
                    </div>
                    {ms.enabled && (
                      <>
                        {Object.entries(def.params).map(([key, meta]) =>
                          id === "linearPan" && key === "angle" ? (
                            <AngleSpinner
                              key={key}
                              value={ms.params[key]}
                              onChange={(v) => setMotionParam(id, key, v)}
                            />
                          ) : (
                            <SliderRow key={key} label={meta.label} value={ms.params[key]}
                              min={meta.min} max={meta.max} step={meta.step}
                              showButtons={meta.showButtons}
                              onChange={(v) => setMotionParam(id, key, v)} />
                          )
                        )}
                        {/* Linear pan uses raw phase for seamless looping — ease doesn't apply */}
                        {id !== "linearPan" && (
                          <div className="flex gap-1 pt-1">
                            {Object.keys(EASES).map((e) => (
                              <button key={e} onClick={() => setMotionEase(id, e)}
                                className={`text-xs px-2 py-0.5 rounded border capitalize transition-colors ${ms.ease === e ? "bg-amber-500/20 border-amber-500 text-amber-300" : "border-white/10 text-white/40 hover:text-white/60"}`}
                                data-testid={`button-ease-${id}-${e}`}>{e}</button>
                            ))}
                          </div>
                        )}
                      </>
                    )}
                  </div>
                );
              })}
            </div>
          )}

          {/* ── Glitch ── */}
          <SectionHeader label="Glitch" open={openSection === "glitch"} onToggle={() => toggleSection("glitch")} />
          {openSection === "glitch" && (
            <div className="px-3 pb-3 space-y-4">
              {glitchRegistry.map((ef: GlitchEffect) => {
                const cfg = glitchState[ef.id];
                if (!cfg) return null;
                return (
                  <div key={ef.id} className="space-y-2">
                    <div className="flex items-center justify-between">
                      <span className="text-white/80 text-xs font-semibold">{ef.label}</span>
                      <ToggleChip on={cfg.enabled} onToggle={() => setGlitchEnabled(ef.id, !cfg.enabled)} testId={`button-glitch-${ef.id}`} />
                    </div>
                    {cfg.enabled && (
                      <div className="space-y-2 pl-2 border-l border-amber-900/30">
                        {Object.entries(ef.paramMeta).map(([key, meta]) => {
                          if (meta.options) {
                            return (
                              <div key={key} className="space-y-1">
                                <p className="text-white/40 text-xs">{meta.label}</p>
                                <div className="flex gap-1 flex-wrap">
                                  {meta.options.map((opt) => (
                                    <button key={opt.value}
                                      onClick={() => setGlitchParam(ef.id, key, opt.value)}
                                      className={`text-xs px-2 py-0.5 rounded border transition-colors ${Math.round(cfg.params[key]) === opt.value ? "bg-amber-500/20 border-amber-500 text-amber-300" : "border-white/10 text-white/40 hover:text-white/60"}`}
                                      data-testid={`button-glitch-${ef.id}-${key}-${opt.value}`}>{opt.label}</button>
                                  ))}
                                </div>
                              </div>
                            );
                          }
                          // Conditionally hide angle/freq for irrelevant vibrate sub-types
                          if (ef.id === "vibrate" && key === "angle" && Math.round(cfg.params.subType ?? 0) === 0) return null;
                          if (ef.id === "vibrate" && key === "freq" && Math.round(cfg.params.subType ?? 0) !== 2) return null;
                          return (
                            <SliderRow key={key} label={meta.label} value={cfg.params[key]}
                              min={meta.min} max={meta.max} step={meta.step}
                              onChange={(v) => setGlitchParam(ef.id, key, v)} />
                          );
                        })}
                      </div>
                    )}
                  </div>
                );
              })}
            </div>
          )}

          {/* ── Recording ── */}
          <SectionHeader label="Recording" open={openSection === "recording"} onToggle={() => toggleSection("recording")} />
          {openSection === "recording" && (
            <div className="px-3 pb-4 space-y-3">
              <SliderRow
                label={`Loop Duration: ${loopDuration}s`}
                value={loopDuration} min={1} max={20} step={1}
                onChange={(v) => {
                  setLoopDuration(v);
                  loopDurationRef.current = v;
                  startTimeRef.current = performance.now() / 1000;
                }}
              />
              {!isRecording && !videoReady && (
                <Button size="sm" className="w-full bg-amber-600 hover:bg-amber-700 text-white font-semibold text-xs"
                  onClick={startRecording} data-testid="button-record">
                  <Video className="w-3 h-3 mr-1" />
                  Record {loopDuration}s Loop
                </Button>
              )}
              {isRecording && (
                <Button size="sm" className="w-full bg-red-600 hover:bg-red-700 text-white font-semibold text-xs"
                  onClick={() => { mediaRecorderRef.current?.stop(); setIsRecording(false); }}
                  data-testid="button-stop">
                  <Square className="w-3 h-3 mr-1" />
                  Stop Recording
                </Button>
              )}
              {videoReady && (
                <div className="space-y-2">
                  <Button size="sm" className="w-full bg-green-700 hover:bg-green-600 text-white font-semibold text-xs"
                    onClick={saveVideo} data-testid="button-save">
                    Save / Share Video
                  </Button>
                  <Button size="sm" variant="ghost" className="w-full text-white/40 text-xs"
                    onClick={() => { setVideoReady(null); setRecStatus(""); }} data-testid="button-discard">
                    <X className="w-3 h-3 mr-1" />Discard
                  </Button>
                </div>
              )}
              {recStatus && (
                <p className="text-xs text-amber-300 font-mono" data-testid="text-rec-status">{recStatus}</p>
              )}
            </div>
          )}

          <div className="flex-1" />
          <div className="p-3 border-t border-white/5">
            <p className="text-white/20 text-xs text-center">Drag & drop or tap Upload to load image</p>
          </div>
        </div>
      )}
    </div>
  );
}

// ─── Sub-components ───────────────────────────────────────────────────────────

function SectionHeader({ label, open, onToggle }: { label: string; open: boolean; onToggle: () => void }) {
  return (
    <button onClick={onToggle}
      className="w-full flex items-center justify-between px-3 py-2 border-t border-b border-white/5 text-white/60 hover:text-white/90 hover:bg-white/5 transition-colors"
      data-testid={`button-section-${label.toLowerCase()}`}>
      <span className="text-xs font-bold tracking-wider uppercase">{label}</span>
      {open ? <ChevronUp className="w-3 h-3" /> : <ChevronDown className="w-3 h-3" />}
    </button>
  );
}

function ToggleChip({ on, onToggle, testId }: { on: boolean; onToggle: () => void; testId: string }) {
  return (
    <button onClick={onToggle}
      className={`text-xs px-2 py-0.5 rounded border font-mono transition-colors ${on ? "bg-amber-500 border-amber-400 text-black font-bold" : "border-white/20 text-white/40 hover:text-white/60"}`}
      data-testid={testId}>
      {on ? "ON" : "OFF"}
    </button>
  );
}

function SliderRow({ label, value, min, max, step, showButtons, onChange }: {
  label: string; value: number | undefined; min: number; max: number; step: number;
  showButtons?: boolean;
  onChange: (v: number) => void;
}) {
  const safe = value ?? min;
  const display = step < 0.1 ? safe.toFixed(2) : step < 1 ? safe.toFixed(1) : Math.round(safe).toString();
  const nudge = (dir: 1 | -1) => {
    const next = Math.round((safe + dir * step) * 1000) / 1000;
    onChange(Math.min(max, Math.max(min, next)));
  };
  return (
    <div className="space-y-1">
      <div className="flex justify-between items-center">
        <span className="text-white/50 text-xs">{label}</span>
        <div className="flex items-center gap-1">
          {showButtons && (
            <button
              onClick={() => nudge(-1)}
              className="w-5 h-5 flex items-center justify-center rounded border border-white/10 text-white/50 hover:text-white/90 text-xs transition-colors"
              title={`-${step}`}
            >▼</button>
          )}
          <span className="text-white/70 text-xs font-mono">{display}</span>
          {showButtons && (
            <button
              onClick={() => nudge(1)}
              className="w-5 h-5 flex items-center justify-center rounded border border-white/10 text-white/50 hover:text-white/90 text-xs transition-colors"
              title={`+${step}`}
            >▲</button>
          )}
        </div>
      </div>
      <Slider min={min} max={max} step={step} value={[safe]}
        onValueChange={([v]) => onChange(v)} className="w-full" />
    </div>
  );
}

function AngleSpinner({ value, onChange }: { value: number | undefined; onChange: (v: number) => void }) {
  const deg = Math.round(value ?? 0);
  const wrap = (v: number) => ((v % 360) + 360) % 360;
  const presets = [
    { label: "→", angle: 0,   title: "Right" },
    { label: "↓", angle: 90,  title: "Down"  },
    { label: "←", angle: 180, title: "Left"  },
    { label: "↑", angle: 270, title: "Up"    },
  ];
  return (
    <div className="space-y-1.5">
      <div className="flex items-center justify-between">
        <span className="text-white/50 text-xs">Direction (°)</span>
        <div className="flex items-center gap-1">
          <button
            onClick={() => onChange(wrap(deg - 1))}
            className="w-5 h-5 flex items-center justify-center rounded border border-white/10 text-white/50 hover:text-white/90 text-xs transition-colors"
            data-testid="button-linear-pan-angle-down"
            title="Decrease 1°"
          >▼</button>
          <input
            type="number"
            value={deg}
            min={0}
            max={359}
            onChange={(e) => onChange(wrap(parseInt(e.target.value) || 0))}
            className="w-14 text-center bg-white/5 border border-white/10 rounded text-white/90 text-xs font-mono py-0.5 focus:outline-none focus:border-amber-500/60"
            data-testid="input-linear-pan-angle"
          />
          <button
            onClick={() => onChange(wrap(deg + 1))}
            className="w-5 h-5 flex items-center justify-center rounded border border-white/10 text-white/50 hover:text-white/90 text-xs transition-colors"
            data-testid="button-linear-pan-angle-up"
            title="Increase 1°"
          >▲</button>
        </div>
      </div>
      <div className="flex gap-1">
        {presets.map((p) => (
          <button
            key={p.label}
            onClick={() => onChange(p.angle)}
            title={p.title}
            className={`flex-1 text-xs py-0.5 rounded border transition-colors ${deg === p.angle ? "bg-amber-500/20 border-amber-500 text-amber-300" : "border-white/10 text-white/40 hover:text-white/60"}`}
            data-testid={`button-linear-pan-preset-${p.angle}`}
          >{p.label}</button>
        ))}
      </div>
    </div>
  );
}
