import { useRef, useState, useEffect, useCallback } from "react";
import { saveCanvasAs } from "@/lib/saveWithWatermark";
import { Link } from "wouter";
import {
  Home, Upload, Download, ChevronLeft, Undo2, Redo2, X, Eraser, Pencil,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { Slider } from "@/components/ui/slider";
import { Label } from "@/components/ui/label";
import { Separator } from "@/components/ui/separator";

// ── Constants ─────────────────────────────────────────────────────────────────

const MAX_CANVAS_AREA = 16_777_216;
const STAMP_SIZE = 64;
const PAD_DISPLAY = 192;
const MAX_PAD_HISTORY = 20;

const CMYK_CHANNELS = [
  { label: "C", color: [0, 255, 255] as const,   classicAngle: 15 },
  { label: "M", color: [255, 0, 255] as const,   classicAngle: 75 },
  { label: "Y", color: [255, 255, 0] as const,   classicAngle: 0  },
  { label: "K", color: [0, 0, 0]     as const,   classicAngle: 45 },
] as const;

// ── Helpers ───────────────────────────────────────────────────────────────────

function computeDisplaySize(cw: number, ch: number, panelOpen: boolean) {
  const panelW = panelOpen ? 400 : 0;
  const availW = window.innerWidth - panelW - 40;
  const availH = window.innerHeight - 40;
  const scale = Math.min(availW / cw, availH / ch);
  return { w: Math.max(1, Math.round(cw * scale)), h: Math.max(1, Math.round(ch * scale)) };
}

// ── Halftone renderer ─────────────────────────────────────────────────────────

function renderHalftone(
  outputCanvas: HTMLCanvasElement,
  srcImage: HTMLImageElement,
  stampCanvas: HTMLCanvasElement,
  cellSize: number,
  useClassicAngles: boolean,
) {
  const w = outputCanvas.width;
  const h = outputCanvas.height;
  const ctx = outputCanvas.getContext("2d");
  if (!ctx || w === 0 || h === 0) return;

  // Read source image at output resolution
  const srcTmp = document.createElement("canvas");
  srcTmp.width = w; srcTmp.height = h;
  const srcCtx = srcTmp.getContext("2d")!;
  srcCtx.drawImage(srcImage, 0, 0, w, h);
  const srcData = srcCtx.getImageData(0, 0, w, h).data;

  // White background
  ctx.fillStyle = "#ffffff";
  ctx.fillRect(0, 0, w, h);

  const diagonal = Math.ceil(Math.sqrt(w * w + h * h));
  const cx = w / 2, cy = h / 2;
  const maxG = diagonal / 2 + cellSize * 2;

  for (let chIdx = 0; chIdx < 4; chIdx++) {
    const ch = CMYK_CHANNELS[chIdx];
    const angle = (useClassicAngles ? ch.classicAngle : 0) * Math.PI / 180;
    const cosA = Math.cos(angle), sinA = Math.sin(angle);
    const [cr, cg, cb] = ch.color;

    // Build colored stamp: white bg, channel-color ink
    const cStamp = document.createElement("canvas");
    cStamp.width = STAMP_SIZE; cStamp.height = STAMP_SIZE;
    const csCtx = cStamp.getContext("2d")!;
    csCtx.drawImage(stampCanvas, 0, 0);
    const csId = csCtx.getImageData(0, 0, STAMP_SIZE, STAMP_SIZE);
    const csd = csId.data;
    for (let i = 0; i < csd.length; i += 4) {
      const lum = csd[i] * 0.299 + csd[i + 1] * 0.587 + csd[i + 2] * 0.114;
      const ink = (255 - lum) / 255; // 0=white (no ink), 1=black (full ink)
      csd[i]     = Math.round(255 * (1 - ink) + cr * ink);
      csd[i + 1] = Math.round(255 * (1 - ink) + cg * ink);
      csd[i + 2] = Math.round(255 * (1 - ink) + cb * ink);
      csd[i + 3] = 255;
    }
    csCtx.putImageData(csId, 0, 0);

    // Channel canvas (white)
    const chCanvas = document.createElement("canvas");
    chCanvas.width = w; chCanvas.height = h;
    const chCtx = chCanvas.getContext("2d")!;
    chCtx.fillStyle = "#ffffff";
    chCtx.fillRect(0, 0, w, h);

    // Stamp at each rotated grid point
    for (let gy = -maxG; gy <= maxG; gy += cellSize) {
      for (let gx = -maxG; gx <= maxG; gx += cellSize) {
        const canvasX = cx + gx * cosA - gy * sinA;
        const canvasY = cy + gx * sinA + gy * cosA;

        if (canvasX < -cellSize * 2 || canvasX > w + cellSize * 2) continue;
        if (canvasY < -cellSize * 2 || canvasY > h + cellSize * 2) continue;

        // Sample channel value at this canvas position
        const px = Math.max(0, Math.min(w - 1, Math.round(canvasX)));
        const py = Math.max(0, Math.min(h - 1, Math.round(canvasY)));
        const si = (py * w + px) * 4;
        const r = srcData[si] / 255;
        const g = srcData[si + 1] / 255;
        const b = srcData[si + 2] / 255;
        const k = 1 - Math.max(r, g, b);
        const den = k >= 1 ? 1 : 1 - k;
        const chVal = chIdx === 3 ? k : k >= 1 ? 0 : (chIdx === 0 ? (1 - r - k) : chIdx === 1 ? (1 - g - k) : (1 - b - k)) / den;

        if (chVal < 0.02) continue;
        const sz = chVal * cellSize * 0.95;
        if (sz < 0.5) continue;

        chCtx.drawImage(cStamp, canvasX - sz / 2, canvasY - sz / 2, sz, sz);
      }
    }

    // Multiply channel onto output (CMYK ink layering)
    ctx.globalCompositeOperation = "multiply";
    ctx.drawImage(chCanvas, 0, 0);
  }

  ctx.globalCompositeOperation = "source-over";
}

// ── Component ─────────────────────────────────────────────────────────────────

export default function App25() {
  const canvasRef    = useRef<HTMLCanvasElement>(null);
  const stampPadRef  = useRef<HTMLCanvasElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const imgRef       = useRef<HTMLImageElement | null>(null);
  const renderTimer  = useRef<ReturnType<typeof setTimeout> | null>(null);

  const [image,           setImage]           = useState<HTMLImageElement | null>(null);
  const [panelOpen,       setPanelOpen]       = useState(false);
  const [displaySize,     setDisplaySize]     = useState<{ w: number; h: number } | null>(null);
  const [cellSize,        setCellSize]        = useState(30);
  const [useClassicAngles,setUseClassicAngles]= useState(true);
  const [drawMode,        setDrawMode]        = useState<"draw" | "erase">("draw");
  const [stampVersion,    setStampVersion]    = useState(0);
  const [isPointerDown,   setIsPointerDown]   = useState(false);

  // Pad undo/redo
  const padHistRef  = useRef<ImageData[]>([]);
  const padIdxRef   = useRef(-1);
  const [padCanUndo, setPadCanUndo] = useState(false);
  const [padCanRedo, setPadCanRedo] = useState(false);

  // Image undo/redo
  const imgHistRef  = useRef<string[]>([]);
  const imgIdxRef   = useRef(-1);
  const [imgCanUndo, setImgCanUndo] = useState(false);
  const [imgCanRedo, setImgCanRedo] = useState(false);

  // ── Init stamp with filled circle ────────────────────────────────────────
  useEffect(() => {
    const pad = stampPadRef.current;
    if (!pad) return;
    const ctx = pad.getContext("2d");
    if (!ctx) return;
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(0, 0, STAMP_SIZE, STAMP_SIZE);
    ctx.fillStyle = "#000000";
    ctx.beginPath();
    ctx.arc(STAMP_SIZE / 2, STAMP_SIZE / 2, STAMP_SIZE / 2 - 6, 0, Math.PI * 2);
    ctx.fill();
    const init = ctx.getImageData(0, 0, STAMP_SIZE, STAMP_SIZE);
    padHistRef.current = [init];
    padIdxRef.current  = 0;
    setPadCanUndo(false);
    setPadCanRedo(false);
  }, []);

  // ── Display size ──────────────────────────────────────────────────────────
  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas || !image) return;
    const update = () =>
      setDisplaySize(computeDisplaySize(canvas.width, canvas.height, panelOpen));
    update();
    window.addEventListener("resize", update);
    return () => window.removeEventListener("resize", update);
  }, [panelOpen, image]);

  // ── Debounced halftone render ─────────────────────────────────────────────
  const triggerRender = useCallback(() => {
    if (renderTimer.current) clearTimeout(renderTimer.current);
    renderTimer.current = setTimeout(() => {
      const canvas = canvasRef.current;
      const stamp  = stampPadRef.current;
      const img    = imgRef.current;
      if (!canvas || !stamp || !img) return;
      renderHalftone(canvas, img, stamp, cellSize, useClassicAngles);
    }, 150);
  }, [cellSize, useClassicAngles]);

  useEffect(() => {
    if (image) triggerRender();
  }, [image, cellSize, useClassicAngles, stampVersion, triggerRender]);

  useEffect(() => () => { if (renderTimer.current) clearTimeout(renderTimer.current); }, []);

  // ── Pad history ───────────────────────────────────────────────────────────
  const pushPadHistory = useCallback(() => {
    const pad = stampPadRef.current;
    if (!pad) return;
    const ctx = pad.getContext("2d");
    if (!ctx) return;
    const snap    = ctx.getImageData(0, 0, STAMP_SIZE, STAMP_SIZE);
    const trimmed = padHistRef.current.slice(0, padIdxRef.current + 1);
    trimmed.push(snap);
    if (trimmed.length > MAX_PAD_HISTORY) trimmed.shift();
    padHistRef.current = trimmed;
    padIdxRef.current  = trimmed.length - 1;
    setPadCanUndo(trimmed.length > 1);
    setPadCanRedo(false);
  }, []);

  const padUndo = useCallback(() => {
    const pad  = stampPadRef.current;
    const hist = padHistRef.current;
    const idx  = padIdxRef.current;
    if (!pad || idx <= 0) return;
    const ctx = pad.getContext("2d");
    if (!ctx) return;
    padIdxRef.current = idx - 1;
    ctx.putImageData(hist[idx - 1], 0, 0);
    setPadCanUndo(idx - 1 > 0);
    setPadCanRedo(true);
    setStampVersion(v => v + 1);
  }, []);

  const padRedo = useCallback(() => {
    const pad  = stampPadRef.current;
    const hist = padHistRef.current;
    const idx  = padIdxRef.current;
    if (!pad || idx >= hist.length - 1) return;
    const ctx = pad.getContext("2d");
    if (!ctx) return;
    padIdxRef.current = idx + 1;
    ctx.putImageData(hist[idx + 1], 0, 0);
    setPadCanUndo(true);
    setPadCanRedo(idx + 1 < hist.length - 1);
    setStampVersion(v => v + 1);
  }, []);

  // ── Stamp drawing ─────────────────────────────────────────────────────────
  const drawOnPad = useCallback((e: React.PointerEvent<HTMLCanvasElement>) => {
    const pad = stampPadRef.current;
    if (!pad) return;
    const ctx  = pad.getContext("2d");
    if (!ctx)  return;
    const rect = pad.getBoundingClientRect();
    const x    = (e.clientX - rect.left) * (STAMP_SIZE / rect.width);
    const y    = (e.clientY - rect.top)  * (STAMP_SIZE / rect.height);
    ctx.fillStyle = drawMode === "draw" ? "#000000" : "#ffffff";
    ctx.beginPath();
    ctx.arc(x, y, drawMode === "draw" ? 4 : 6, 0, Math.PI * 2);
    ctx.fill();
  }, [drawMode]);

  const handlePadDown = useCallback((e: React.PointerEvent<HTMLCanvasElement>) => {
    e.preventDefault();
    (e.currentTarget as HTMLCanvasElement).setPointerCapture(e.pointerId);
    setIsPointerDown(true);
    drawOnPad(e);
  }, [drawOnPad]);

  const handlePadMove = useCallback((e: React.PointerEvent<HTMLCanvasElement>) => {
    e.preventDefault();
    if (!isPointerDown) return;
    drawOnPad(e);
  }, [drawOnPad, isPointerDown]);

  const handlePadUp = useCallback((e: React.PointerEvent<HTMLCanvasElement>) => {
    e.preventDefault();
    if (!isPointerDown) return;
    setIsPointerDown(false);
    // Push the post-stroke state so redo can restore it
    pushPadHistory();
    setStampVersion(v => v + 1);
  }, [isPointerDown, pushPadHistory]);

  // ── Preset shapes ─────────────────────────────────────────────────────────
  const drawPreset = useCallback((shape: "cross" | "circle" | "diamond" | "square" | "ring" | "star" | "sphere") => {
    const pad = stampPadRef.current;
    if (!pad) return;
    const ctx = pad.getContext("2d");
    if (!ctx) return;
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(0, 0, STAMP_SIZE, STAMP_SIZE);
    ctx.fillStyle = "#000000";
    const m = 8, s = STAMP_SIZE, h2 = s / 2;
    switch (shape) {
      case "cross":
        ctx.fillRect(m, h2 - 5, s - 2 * m, 10);
        ctx.fillRect(h2 - 5, m, 10, s - 2 * m);
        break;
      case "circle":
        ctx.beginPath();
        ctx.arc(h2, h2, h2 - m, 0, Math.PI * 2);
        ctx.fill();
        break;
      case "diamond":
        ctx.beginPath();
        ctx.moveTo(h2, m); ctx.lineTo(s - m, h2);
        ctx.lineTo(h2, s - m); ctx.lineTo(m, h2);
        ctx.closePath();
        ctx.fill();
        break;
      case "square":
        ctx.fillRect(m, m, s - 2 * m, s - 2 * m);
        break;
      case "ring":
        ctx.beginPath();
        ctx.arc(h2, h2, h2 - m, 0, Math.PI * 2);
        ctx.fill();
        ctx.fillStyle = "#ffffff";
        ctx.beginPath();
        ctx.arc(h2, h2, h2 - m - 8, 0, Math.PI * 2);
        ctx.fill();
        break;
      case "star": {
        const pts = 5, outer = h2 - m, inner = outer * 0.45;
        ctx.beginPath();
        for (let i = 0; i < pts * 2; i++) {
          const r = i % 2 === 0 ? outer : inner;
          const a = (i * Math.PI) / pts - Math.PI / 2;
          i === 0 ? ctx.moveTo(h2 + r * Math.cos(a), h2 + r * Math.sin(a))
                  : ctx.lineTo(h2 + r * Math.cos(a), h2 + r * Math.sin(a));
        }
        ctx.closePath();
        ctx.fill();
        break;
      }
      case "sphere": {
        // Per-pixel Phong lighting on a 3D sphere
        // Light from top-left-front: L = (-0.5, -0.6, 0.6) normalised
        const lRaw = [-0.5, -0.6, 0.6];
        const lLen = Math.sqrt(lRaw[0]**2 + lRaw[1]**2 + lRaw[2]**2);
        const [lx, ly, lz] = lRaw.map(v => v / lLen);
        const radius = h2 - m;
        const imgData = ctx.getImageData(0, 0, s, s);
        const px4 = imgData.data;
        for (let py = 0; py < s; py++) {
          for (let ppx = 0; ppx < s; ppx++) {
            const nx = (ppx - h2) / radius;
            const ny = (py  - h2) / radius;
            const n2 = nx * nx + ny * ny;
            const idx = (py * s + ppx) * 4;
            if (n2 > 1) {
              // Outside sphere — white (no ink)
              px4[idx] = px4[idx+1] = px4[idx+2] = 255;
            } else {
              const nz   = Math.sqrt(1 - n2);
              const diff = Math.max(0, nx*lx + ny*ly + nz*lz);          // N·L
              const rz   = 2 * diff * nz - lz;                          // reflect z
              const spec = Math.pow(Math.max(0, rz), 28);               // specular
              const bright = Math.min(1, 0.05 + 0.70 * diff + 0.45 * spec);
              // bright=1 → white (no ink), bright=0 → black (full ink)
              const val = Math.round((1 - bright) * 255);
              px4[idx] = px4[idx+1] = px4[idx+2] = val;
            }
            px4[idx+3] = 255;
          }
        }
        ctx.putImageData(imgData, 0, 0);
        break;
      }
    }
    // Push post-draw state so undo/redo works correctly
    pushPadHistory();
    setStampVersion(v => v + 1);
  }, [pushPadHistory]);

  const clearPad = useCallback(() => {
    const pad = stampPadRef.current;
    if (!pad) return;
    const ctx = pad.getContext("2d");
    if (!ctx) return;
    ctx.fillStyle = "#ffffff";
    ctx.fillRect(0, 0, STAMP_SIZE, STAMP_SIZE);
    // Push post-clear state
    pushPadHistory();
    setStampVersion(v => v + 1);
  }, [pushPadHistory]);

  // ── Image history ─────────────────────────────────────────────────────────
  const pushImgHistory = useCallback((dataUrl: string) => {
    const trimmed = imgHistRef.current.slice(0, imgIdxRef.current + 1);
    trimmed.push(dataUrl);
    if (trimmed.length > 10) trimmed.shift();
    imgHistRef.current = trimmed;
    imgIdxRef.current  = trimmed.length - 1;
    setImgCanUndo(trimmed.length > 1);
    setImgCanRedo(false);
  }, []);

  const loadImgFromUrl = useCallback((dataUrl: string, undo: boolean, redo: boolean) => {
    const img = new Image();
    img.onload = () => {
      // Clamp restored image (history data URLs are already clamped, but resize canvas explicitly)
      let cw = img.naturalWidth, ch = img.naturalHeight;
      const area = cw * ch;
      if (area > MAX_CANVAS_AREA) {
        const s = Math.sqrt(MAX_CANVAS_AREA / area);
        cw = Math.floor(cw * s);
        ch = Math.floor(ch * s);
      }
      const canvas = canvasRef.current;
      if (canvas) {
        canvas.width  = cw;
        canvas.height = ch;
        setDisplaySize(computeDisplaySize(cw, ch, panelOpen));
      }
      imgRef.current = img;
      setImage(img);
    };
    img.src = dataUrl;
    setImgCanUndo(undo);
    setImgCanRedo(redo);
  }, [panelOpen]);

  const imgUndo = useCallback(() => {
    const hist = imgHistRef.current;
    const idx  = imgIdxRef.current;
    if (idx <= 0) return;
    imgIdxRef.current = idx - 1;
    loadImgFromUrl(hist[idx - 1], idx - 1 > 0, true);
  }, [loadImgFromUrl]);

  const imgRedo = useCallback(() => {
    const hist = imgHistRef.current;
    const idx  = imgIdxRef.current;
    if (idx >= hist.length - 1) return;
    imgIdxRef.current = idx + 1;
    loadImgFromUrl(hist[idx + 1], true, idx + 1 < hist.length - 1);
  }, [loadImgFromUrl]);

  // ── Import ────────────────────────────────────────────────────────────────
  const handleImport = useCallback((file: File) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      let cw = img.naturalWidth, ch = img.naturalHeight;
      const area = cw * ch;
      if (area > MAX_CANVAS_AREA) {
        const s = Math.sqrt(MAX_CANVAS_AREA / area);
        cw = Math.floor(cw * s);
        ch = Math.floor(ch * s);
      }
      const canvas = canvasRef.current;
      if (canvas) {
        canvas.width  = cw;
        canvas.height = ch;
        setDisplaySize(computeDisplaySize(cw, ch, panelOpen));
      }
      imgRef.current = img;
      setImage(img);
      // Capture clamped data URL for history
      const tmp = document.createElement("canvas");
      tmp.width = cw; tmp.height = ch;
      tmp.getContext("2d")!.drawImage(img, 0, 0, cw, ch);
      pushImgHistory(tmp.toDataURL());
      URL.revokeObjectURL(url);
    };
    img.onerror = () => URL.revokeObjectURL(url);
    img.src = url;
  }, [panelOpen, pushImgHistory]);

  // ── Export ────────────────────────────────────────────────────────────────
  const handleExport = useCallback(async () => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    await saveCanvasAs(canvas, "Custom Halftone", `halftone-${Date.now()}.png`, "image/png");
  }, []);

  // ── JSX ───────────────────────────────────────────────────────────────────
  return (
    <div
      className="fixed inset-0 bg-zinc-950 overflow-hidden flex items-center justify-center select-none"
      style={{ paddingRight: panelOpen ? 400 : 0, transition: "padding-right 300ms ease" }}
    >
      {/* ── Canvas / Placeholder ─────────────────────────────────────────── */}
      {image ? (
        <canvas
          ref={canvasRef}
          data-testid="canvas-halftone"
          onClick={() => setPanelOpen(o => !o)}
          style={{
            display: "block",
            width:  displaySize?.w,
            height: displaySize?.h,
            border: "1px solid rgb(51 65 85)",
            cursor: "pointer",
          }}
        />
      ) : (
        <div
          className="flex flex-col items-center justify-center gap-5 border border-dashed border-slate-700 rounded"
          style={{ width: 300, height: 220 }}
          onClick={() => setPanelOpen(o => !o)}
        >
          <p className="text-slate-500 text-sm">Import an image to begin</p>
          <Button
            size="lg"
            variant="outline"
            className="border-slate-600 text-slate-300"
            onClick={(e) => { e.stopPropagation(); fileInputRef.current?.click(); }}
            data-testid="button-import-prompt"
          >
            <Upload className="h-4 w-4 mr-2" />
            Import Image
          </Button>
          <p className="text-slate-600 text-xs">Tap to open controls</p>
        </div>
      )}

      {/* ── Panel open tab ───────────────────────────────────────────────── */}
      {!panelOpen && (
        <button
          className="fixed right-0 top-1/2 -translate-y-1/2 bg-slate-800 border border-r-0 border-slate-700 rounded-l px-1 py-3 text-slate-400 z-40"
          onClick={() => setPanelOpen(true)}
          data-testid="button-open-panel-tab"
        >
          <ChevronLeft className="h-4 w-4" />
        </button>
      )}

      {/* ── Control panel ────────────────────────────────────────────────── */}
      <div
        className="fixed right-0 top-0 h-full w-[340px] md:w-[400px] bg-slate-900 border-l border-slate-700 z-50 flex flex-col shadow-2xl"
        style={{
          transform: panelOpen ? "translateX(0)" : "translateX(100%)",
          transition: "transform 300ms ease",
        }}
      >
        {/* Header */}
        <div className="flex items-center justify-between px-4 pt-3 pb-2 shrink-0">
          <span className="text-sm font-semibold text-slate-200 tracking-wide">Custom Halftone</span>
          <div className="flex items-center gap-2">
            <Button
              size="sm" variant="outline"
              className="border-slate-600 text-slate-300"
              onClick={() => fileInputRef.current?.click()}
              data-testid="button-panel-import"
            >
              <Upload className="h-3 w-3 mr-1" />
              {image ? "Replace" : "Import"}
            </Button>
            {image && (
              <Button
                size="sm" variant="default"
                onClick={handleExport}
                data-testid="button-panel-export"
              >
                <Download className="h-3 w-3 mr-1" />
                Save
              </Button>
            )}
            <Button
              size="icon" variant="ghost"
              onClick={() => setPanelOpen(false)}
              data-testid="button-close-panel"
            >
              <X className="h-4 w-4" />
            </Button>
          </div>
        </div>

        {/* Image undo/redo */}
        <div className="flex gap-2 px-4 pb-2 shrink-0">
          <Button
            size="sm" variant="outline"
            className="flex-1 border-slate-600 text-slate-300"
            disabled={!imgCanUndo}
            onClick={imgUndo}
            data-testid="button-img-undo"
          >
            <Undo2 className="h-3 w-3 mr-1" /> Undo
          </Button>
          <Button
            size="sm" variant="outline"
            className="flex-1 border-slate-600 text-slate-300"
            disabled={!imgCanRedo}
            onClick={imgRedo}
            data-testid="button-img-redo"
          >
            Redo <Redo2 className="h-3 w-3 ml-1" />
          </Button>
        </div>

        <Separator className="bg-slate-700 shrink-0" />

        {/* Scrollable body */}
        <div className="flex-1 overflow-y-auto px-4 py-3 space-y-4">

          {/* ── Stamp section ──────────────────────────────────────────────── */}
          <div className="space-y-3">
            <h2 className="text-xs font-semibold text-slate-400 uppercase tracking-wider">Stamp Shape</h2>

            {/* Draw / Erase toggle */}
            <div className="flex gap-2">
              <Button
                size="sm" variant={drawMode === "draw" ? "default" : "outline"}
                className="flex-1 border-slate-600 text-slate-200"
                onClick={() => setDrawMode("draw")}
                data-testid="button-draw-mode"
              >
                <Pencil className="h-3 w-3 mr-1" /> Draw
              </Button>
              <Button
                size="sm" variant={drawMode === "erase" ? "default" : "outline"}
                className="flex-1 border-slate-600 text-slate-200"
                onClick={() => setDrawMode("erase")}
                data-testid="button-erase-mode"
              >
                <Eraser className="h-3 w-3 mr-1" /> Erase
              </Button>
            </div>

            {/* Stamp pad */}
            <div
              className="mx-auto rounded overflow-hidden border border-slate-600"
              style={{ width: PAD_DISPLAY, height: PAD_DISPLAY }}
            >
              <canvas
                ref={stampPadRef}
                width={STAMP_SIZE}
                height={STAMP_SIZE}
                style={{
                  display: "block",
                  width:  PAD_DISPLAY,
                  height: PAD_DISPLAY,
                  imageRendering: "pixelated",
                  cursor: drawMode === "erase" ? "cell" : "crosshair",
                  touchAction: "none",
                }}
                onPointerDown={handlePadDown}
                onPointerMove={handlePadMove}
                onPointerUp={handlePadUp}
                onPointerLeave={handlePadUp}
                data-testid="canvas-stamp-pad"
              />
            </div>

            {/* Pad undo / redo / clear */}
            <div className="flex gap-2">
              <Button
                size="sm" variant="outline"
                className="flex-1 border-slate-600 text-slate-300"
                disabled={!padCanUndo}
                onClick={padUndo}
                data-testid="button-pad-undo"
              >
                <Undo2 className="h-3 w-3 mr-1" /> Undo
              </Button>
              <Button
                size="sm" variant="outline"
                className="flex-1 border-slate-600 text-slate-300"
                disabled={!padCanRedo}
                onClick={padRedo}
                data-testid="button-pad-redo"
              >
                Redo <Redo2 className="h-3 w-3 ml-1" />
              </Button>
              <Button
                size="sm" variant="outline"
                className="border-slate-600 text-slate-400"
                onClick={clearPad}
                data-testid="button-pad-clear"
              >
                Clear
              </Button>
            </div>

            {/* Preset shapes */}
            <div className="space-y-1">
              <Label className="text-xs text-slate-400">Presets</Label>
              <div className="grid grid-cols-3 gap-1">
                {(["circle", "cross", "diamond", "square", "ring", "star", "sphere"] as const).map((shape) => (
                  <Button
                    key={shape}
                    size="sm"
                    variant="outline"
                    className="border-slate-600 text-slate-300 text-xs capitalize"
                    onClick={() => drawPreset(shape)}
                    data-testid={`button-preset-${shape}`}
                  >
                    {shape}
                  </Button>
                ))}
              </div>
            </div>
          </div>

          <Separator className="bg-slate-700" />

          {/* ── Halftone section ────────────────────────────────────────────── */}
          <div className="space-y-3">
            <h2 className="text-xs font-semibold text-slate-400 uppercase tracking-wider">Halftone</h2>

            {/* Cell size */}
            <div className="space-y-2">
              <div className="flex items-center justify-between">
                <Label className="text-xs text-slate-300">Cell Size</Label>
                <span className="text-xs font-mono text-slate-400">{cellSize}px</span>
              </div>
              <Slider
                min={8} max={333} step={1}
                value={[cellSize]}
                onValueChange={([v]) => setCellSize(v)}
                data-testid="slider-cell-size"
              />
            </div>

            {/* Screen angles */}
            <div className="space-y-2">
              <Label className="text-xs text-slate-300">Screen Angles</Label>
              <div className="flex gap-2">
                <Button
                  size="sm" variant={useClassicAngles ? "default" : "outline"}
                  className="flex-1 border-slate-600 text-slate-200 text-xs"
                  onClick={() => setUseClassicAngles(true)}
                  data-testid="button-angles-classic"
                >
                  Classic CMYK
                </Button>
                <Button
                  size="sm" variant={!useClassicAngles ? "default" : "outline"}
                  className="flex-1 border-slate-600 text-slate-200 text-xs"
                  onClick={() => setUseClassicAngles(false)}
                  data-testid="button-angles-aligned"
                >
                  Aligned
                </Button>
              </div>
              <p className="text-[11px] text-slate-500 font-mono">
                {useClassicAngles ? "C 15°  M 75°  Y 0°  K 45°" : "All channels at 0°"}
              </p>
            </div>

            {/* CMYK channel swatches */}
            <div className="flex gap-1">
              {CMYK_CHANNELS.map(ch => (
                <div
                  key={ch.label}
                  className="flex-1 rounded text-center text-xs py-1 font-mono font-semibold"
                  style={{
                    backgroundColor: `rgb(${ch.color[0]},${ch.color[1]},${ch.color[2]})`,
                    color: ch.label === "K" ? "#fff" : "#111",
                  }}
                >
                  {ch.label}
                  {useClassicAngles && (
                    <span className="block text-[10px] opacity-70">{ch.classicAngle}°</span>
                  )}
                </div>
              ))}
            </div>
          </div>

          <Separator className="bg-slate-700" />

          {/* Home */}
          <Link href="/">
            <Button
              size="sm" variant="ghost"
              className="text-slate-400 w-full"
              data-testid="button-home"
            >
              <Home className="h-3 w-3 mr-1" /> Home
            </Button>
          </Link>

          <div className="h-4" />
        </div>
      </div>

      {/* Hidden file input */}
      <input
        ref={fileInputRef}
        type="file"
        accept="image/*"
        style={{ display: "none" }}
        onChange={e => {
          const file = e.target.files?.[0];
          if (file) handleImport(file);
          e.target.value = "";
        }}
        data-testid="input-file"
      />
    </div>
  );
}
