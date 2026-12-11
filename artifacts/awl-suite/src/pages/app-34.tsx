import { useEffect, useRef, useState, useCallback } from 'react';
import { saveCanvasAs } from '@/lib/saveWithWatermark';
import { Link } from 'wouter';
import { Home, Upload, Download, Play, X, RefreshCw } from 'lucide-react';

type SolverMode = 'eigenmode' | 'fdtd';
type WallMode   = 'bright' | 'dark' | 'midtone';
type ColorMode  = 'chladni' | 'source' | 'spectral' | 'rgb' | 'ripple' | 'schlieren';
type BlendMode  = 'multiply' | 'additive';

interface Cfg {
  solverMode: SolverMode;
  k: number;
  iterations: number;
  hdIterations: number;
  omega: number;
  fdtdSteps: number;
  toroidal: boolean;
  sourceMode: 'center' | 'edge';
  posterize: boolean;
  posterizeLevels: number;
  wallMode: WallMode;
  wallThreshold: number;
  midtoneLow: number;
  midtoneHigh: number;
  colorMode: ColorMode;
  delta: number;
  blendMode: BlendMode;
  boost: number;
}

interface ImgData {
  r: Float32Array; g: Float32Array; b: Float32Array;
  raw: Uint8ClampedArray;
  w: number; h: number;
}

interface ResultData { r: Float32Array; g: Float32Array; b: Float32Array; w: number; h: number; }

const DEFAULTS: Cfg = {
  solverMode: 'fdtd',
  k: 6, iterations: 150, hdIterations: 400,
  omega: 0.1, fdtdSteps: 500, toroidal: false,
  sourceMode: 'edge', posterize: false, posterizeLevels: 4,
  wallMode: 'bright', wallThreshold: 0.5,
  midtoneLow: 0.35, midtoneHigh: 0.65,
  colorMode: 'chladni', delta: 0.5,
  blendMode: 'multiply', boost: 0.4,
};

function extractPixels(img: HTMLImageElement, maxPx: number): ImgData {
  const scale = Math.min(1, maxPx / Math.max(img.naturalWidth, img.naturalHeight));
  const w = Math.round(img.naturalWidth  * scale);
  const h = Math.round(img.naturalHeight * scale);
  const c = document.createElement('canvas');
  c.width = w; c.height = h;
  const ctx = c.getContext('2d')!;
  ctx.drawImage(img, 0, 0, w, h);
  const raw = ctx.getImageData(0, 0, w, h).data;
  const n = w * h;
  const r = new Float32Array(n), g = new Float32Array(n), b = new Float32Array(n);
  for (let i = 0; i < n; i++) {
    r[i] = raw[i * 4] / 255;
    g[i] = raw[i * 4 + 1] / 255;
    b[i] = raw[i * 4 + 2] / 255;
  }
  return { r, g, b, raw, w, h };
}

function paintResult(
  canvas: HTMLCanvasElement,
  res: ResultData,
  srcRaw: Uint8ClampedArray | null,
  colorMode: ColorMode, blendMode: BlendMode, boost: number,
  solverMode: SolverMode,
) {
  const ctx = canvas.getContext('2d');
  if (!ctx) return;
  ctx.fillStyle = '#0a050a';
  ctx.fillRect(0, 0, canvas.width, canvas.height);

  const { r, g, b, w: rW, h: rH } = res;
  const n = rW * rH;
  const off = document.createElement('canvas');
  off.width = rW; off.height = rH;
  const octx = off.getContext('2d')!;
  const id = octx.createImageData(rW, rH);
  const d = id.data;

  // Schlieren: pre-compute directional gradient from snapshot (r channel = snapshot)
  let schlR: Float32Array | null = null, schlG: Float32Array | null = null, schlB: Float32Array | null = null;
  if (colorMode === 'schlieren') {
    schlR = new Float32Array(n); schlG = new Float32Array(n); schlB = new Float32Array(n);
    for (let y = 0; y < rH; y++) {
      for (let x = 0; x < rW; x++) {
        const i = y * rW + x;
        const dx = (r[y * rW + (x < rW - 1 ? x + 1 : x)] - r[y * rW + (x > 0 ? x - 1 : x)]) * 0.5;
        const dy = (r[(y < rH - 1 ? y + 1 : y) * rW + x] - r[(y > 0 ? y - 1 : y) * rW + x]) * 0.5;
        const mag = Math.sqrt(dx * dx + dy * dy);
        const bright = Math.min(1, mag * 6);         // boost so faint fronts are visible
        const angle  = Math.atan2(dy, dx);            // -π … π
        const hue    = ((angle / (2 * Math.PI)) + 1) % 1;  // 0 … 1
        // HSV→RGB with S=1, V=bright
        const h6 = hue * 6; const hi = Math.floor(h6); const f = h6 - hi;
        const p2 = 0, q2 = (1 - f), t2 = f;
        let hr: number, hg: number, hb: number;
        switch (hi % 6) {
          case 0: hr = 1;  hg = t2; hb = p2; break;
          case 1: hr = q2; hg = 1;  hb = p2; break;
          case 2: hr = p2; hg = 1;  hb = t2; break;
          case 3: hr = p2; hg = q2; hb = 1;  break;
          case 4: hr = t2; hg = p2; hb = 1;  break;
          default: hr = 1; hg = p2; hb = q2; break;
        }
        schlR[i] = hr * bright; schlG[i] = hg * bright; schlB[i] = hb * bright;
      }
    }
  }

  for (let i = 0; i < n; i++) {
    const pr = r[i], pg = g[i], pb = b[i];
    let or: number, og: number, ob: number;

    if (colorMode === 'ripple') {
      // Snapshot: 0.5 = zero-crossing, >0.5 = positive crest, <0.5 = negative trough
      const v = pr - 0.5;  // −0.5 … +0.5
      if (v >= 0) {
        // crest: white→yellow as amplitude rises
        const t = v * 2;  // 0→1
        or = 255;
        og = Math.round(255 * (1 - t * 0.15));
        ob = Math.round(255 * (1 - t));
      } else {
        // trough: deep blue
        const t = -v * 2;  // 0→1
        or = Math.round(255 * (1 - t));
        og = Math.round(255 * (1 - t * 0.6));
        ob = 255;
      }
    } else if (colorMode === 'schlieren') {
      or = Math.round(schlR![i] * 255);
      og = Math.round(schlG![i] * 255);
      ob = Math.round(schlB![i] * 255);
    } else if (colorMode === 'chladni') {
      // FDTD: amplitude 0→dark(node) 1→bright(antinode) — direct
      // Eigenmode: 0.5 is zero-crossing (nodal line) → |p−0.5|×2
      const v = solverMode === 'fdtd'
        ? Math.round(pr * 255)
        : Math.round(Math.abs(pr - 0.5) * 510);
      or = og = ob = v;
    } else if (colorMode === 'source' && srcRaw) {
      const pv = solverMode === 'fdtd' ? pr : Math.abs(pr - 0.5) * 2;
      const sr = srcRaw[i * 4], sg = srcRaw[i * 4 + 1], sb = srcRaw[i * 4 + 2];
      if (blendMode === 'multiply') {
        or = Math.round(sr * pv);
        og = Math.round(sg * pv);
        ob = Math.round(sb * pv);
      } else {
        or = Math.min(255, Math.round(sr * pv + pr * boost * 255));
        og = Math.min(255, Math.round(sg * pv + pg * boost * 255));
        ob = Math.min(255, Math.round(sb * pv + pb * boost * 255));
      }
    } else {
      or = Math.round(pr * 255);
      og = Math.round(pg * 255);
      ob = Math.round(pb * 255);
    }

    d[i * 4] = or; d[i * 4 + 1] = og; d[i * 4 + 2] = ob; d[i * 4 + 3] = 255;
  }

  octx.putImageData(id, 0, 0);
  const scale = Math.min(canvas.width / rW, canvas.height / rH);
  const dw = Math.round(rW * scale), dh = Math.round(rH * scale);
  const dx = Math.round((canvas.width  - dw) / 2);
  const dy = Math.round((canvas.height - dh) / 2);
  ctx.drawImage(off, 0, 0, rW, rH, dx, dy, dw, dh);
}

export default function App34() {
  const [cfg, setCfg]         = useState<Cfg>(DEFAULTS);
  const [panelOpen, setPanelOpen] = useState(false);
  const [filename, setFilename]   = useState('');
  const [rendering, setRendering] = useState(false);
  const [exporting, setExporting] = useState(false);
  const [progress, setProgress]   = useState(0);
  const [hasResult, setHasResult] = useState(false);
  const [dragging, setDragging]   = useState(false);
  const [looping, setLooping]     = useState(false);

  const canvasRef    = useRef<HTMLCanvasElement>(null);
  const fileInputRef = useRef<HTMLInputElement>(null);
  const workerRef    = useRef<Worker | null>(null);
  const previewRef   = useRef<ImgData | null>(null);
  const hdRef        = useRef<ImgData | null>(null);
  const resultRef    = useRef<ResultData | null>(null);
  const lastTapRef   = useRef(0);
  const loopingRef   = useRef(false);
  const loopCountRef = useRef(0);
  const cfgRef       = useRef(cfg);
  cfgRef.current = cfg;
  loopingRef.current = looping;

  useEffect(() => {
    const canvas = canvasRef.current!;
    const resize = () => { canvas.width = window.innerWidth; canvas.height = window.innerHeight; };
    resize();
    window.addEventListener('resize', resize);
    return () => { window.removeEventListener('resize', resize); workerRef.current?.terminate(); };
  }, []);

  const set = useCallback(<K extends keyof Cfg>(key: K, val: Cfg[K]) =>
    setCfg(prev => ({ ...prev, [key]: val })), []);

  const loadImage = useCallback((file: File) => {
    const url = URL.createObjectURL(file);
    const img = new Image();
    img.onload = () => {
      URL.revokeObjectURL(url);
      previewRef.current = extractPixels(img, 512);
      const cap = Math.min(Math.max(img.naturalWidth, img.naturalHeight), 4096);
      hdRef.current = extractPixels(img, cap);
      setFilename(file.name);
      setHasResult(false);
      resultRef.current = null;
      const canvas = canvasRef.current;
      if (canvas) {
        const ctx = canvas.getContext('2d')!;
        ctx.fillStyle = '#0a050a';
        ctx.fillRect(0, 0, canvas.width, canvas.height);
        const p = previewRef.current!;
        const sc = Math.min(canvas.width / p.w, canvas.height / p.h);
        const off = document.createElement('canvas');
        off.width = p.w; off.height = p.h;
        const src = off.getContext('2d')!;
        const id = src.createImageData(p.w, p.h);
        for (let i = 0; i < id.data.length; i++) id.data[i] = p.raw[i];
        src.putImageData(id, 0, 0);
        ctx.drawImage(off, 0, 0, p.w, p.h,
          Math.round((canvas.width  - p.w * sc) / 2),
          Math.round((canvas.height - p.h * sc) / 2),
          Math.round(p.w * sc), Math.round(p.h * sc));
      }
    };
    img.src = url;
  }, []);

  const triggerSolve = useCallback((isHD = false) => {
    const data = isHD ? hdRef.current : previewRef.current;
    if (!data) return;
    workerRef.current?.terminate();
    workerRef.current = null;

    const c = cfgRef.current;
    const isFDTD = c.solverMode === 'fdtd';

    const worker = isFDTD
      ? new Worker(new URL('./app34/fdtd.worker.ts', import.meta.url), { type: 'module' })
      : new Worker(new URL('./app34/eigensolver.worker.ts', import.meta.url), { type: 'module' });
    workerRef.current = worker;

    isHD ? setExporting(true) : setRendering(true);
    setProgress(0);

    const rC = new Float32Array(data.r);
    const gC = new Float32Array(data.g);
    const bC = new Float32Array(data.b);

    const baseMsg = {
      type: 'SOLVE',
      r: rC, g: gC, b: bC,
      w: data.w, h: data.h,
      wallMode: c.wallMode, wallThreshold: c.wallThreshold,
      midtoneLow: c.midtoneLow, midtoneHigh: c.midtoneHigh,
      colorMode: c.colorMode, delta: c.delta,
    };

    const phaseShift = isHD ? 0 : (loopCountRef.current * Math.PI / 6) % (2 * Math.PI);
    const msg = isFDTD
      ? { ...baseMsg, omega: c.omega, steps: isHD ? Math.round(c.fdtdSteps * 1.5) : c.fdtdSteps, toroidal: c.toroidal ?? false, sourceMode: c.sourceMode ?? 'edge', posterize: c.posterize ?? false, posterizeLevels: c.posterizeLevels ?? 4, phaseShift }
      : { ...baseMsg, k2: Math.pow(c.k / 20, 2) * 8, iterations: isHD ? c.hdIterations : c.iterations };

    worker.postMessage(msg, [rC.buffer, gC.buffer, bC.buffer]);

    worker.onmessage = (e: MessageEvent) => {
      const m = e.data;
      if (m.type === 'PROGRESS') {
        setProgress(m.percent as number);
      } else if (m.type === 'RESULT') {
        const res: ResultData = { r: m.r, g: m.g, b: m.b, w: data.w, h: data.h };
        resultRef.current = res;
        if (isHD) {
          setExporting(false);
          exportPNG(res, data.raw, c);
        } else {
          setRendering(false);
          setHasResult(true);
          const canvas = canvasRef.current;
          if (canvas) paintResult(canvas, res, data.raw, c.colorMode, c.blendMode, c.boost, c.solverMode);
          // Auto-requeue if looping
          if (loopingRef.current) {
            loopCountRef.current += 1;
            setTimeout(() => { if (loopingRef.current) triggerSolve(false); }, 0);
          }
        }
        setProgress(0);
        worker.terminate();
        workerRef.current = null;
      }
    };
    worker.onerror = () => { setRendering(false); setExporting(false); setProgress(0); workerRef.current = null; };
  }, []);

  async function exportPNG(res: ResultData, srcRaw: Uint8ClampedArray, c: Cfg) {
    const off = document.createElement('canvas');
    off.width = res.w; off.height = res.h;
    paintResult(off, res, srcRaw, c.colorMode, c.blendMode, c.boost, c.solverMode);
    await saveCanvasAs(off, 'Eigenmode', 'eigenmode.png', 'image/png');
  }

  async function savePreviewJPEG(res: ResultData, srcRaw: Uint8ClampedArray, c: Cfg) {
    const off = document.createElement('canvas');
    off.width = res.w; off.height = res.h;
    paintResult(off, res, srcRaw, c.colorMode, c.blendMode, c.boost, c.solverMode);
    await saveCanvasAs(off, 'Eigenmode', 'eigenmode.jpg', 'image/jpeg', 0.93);
  }

  const handleDrop = useCallback((e: React.DragEvent) => {
    e.preventDefault(); setDragging(false);
    const file = e.dataTransfer.files[0];
    if (file && file.type.startsWith('image/')) loadImage(file);
  }, [loadImage]);

  const handleDoubleTap = useCallback(() => {
    const now = Date.now();
    if (now - lastTapRef.current < 350) setPanelOpen(p => !p);
    lastTapRef.current = now;
  }, []);

  const hasImage = !!previewRef.current;
  const isFDTD   = cfg.solverMode === 'fdtd';
  const busy     = rendering || exporting;

  // ── inline sub-components ──────────────────────────────────────────────────

  const Slider = ({
    label, value, min, max, step, display, testid, disabled, onChange,
  }: {
    label: string; value: number; min: number; max: number; step: number;
    display?: string | number; testid: string; disabled?: boolean; onChange: (v: number) => void;
  }) => (
    <div style={{ marginBottom: 12, opacity: disabled ? 0.3 : 1 }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 4 }}>
        <span style={{ fontSize: 11, color: 'rgba(255,200,220,0.55)' }}>{label}</span>
        <span style={{ fontSize: 11, fontFamily: 'monospace', color: 'rgba(255,160,200,0.9)' }}>
          {display ?? value}
        </span>
      </div>
      <input
        data-testid={testid} type="range" min={min} max={max} step={step} value={value}
        disabled={disabled}
        onChange={e => !disabled && onChange(Number(e.target.value))}
        style={{ width: '100%', accentColor: '#e879a0' }}
      />
    </div>
  );

  const ModeBtn = ({ label, active, disabled, testid, onClick }: {
    label: string; active: boolean; disabled?: boolean; testid: string; onClick: () => void;
  }) => (
    <button
      data-testid={testid} disabled={disabled} onClick={onClick}
      style={{
        flex: 1, padding: '6px 4px', fontSize: 10, fontWeight: 600,
        borderRadius: 4, border: 'none', cursor: disabled ? 'default' : 'pointer',
        background: active ? 'rgba(232,121,160,0.85)' : 'rgba(255,255,255,0.08)',
        color: active ? '#fff' : 'rgba(255,200,220,0.5)',
        opacity: disabled ? 0.3 : 1, letterSpacing: '0.03em',
      }}
    >{label}</button>
  );

  const SolverBtn = ({ label, mode, testid }: { label: string; mode: SolverMode; testid: string }) => (
    <button
      data-testid={testid} onClick={() => set('solverMode', mode)}
      style={{
        flex: 1, padding: '8px 6px', fontSize: 11, fontWeight: 700,
        borderRadius: 4, border: 'none', cursor: 'pointer', letterSpacing: '0.05em',
        background: cfg.solverMode === mode ? 'rgba(232,121,160,0.9)' : 'rgba(255,255,255,0.07)',
        color: cfg.solverMode === mode ? '#fff' : 'rgba(255,200,220,0.45)',
      }}
    >{label}</button>
  );

  const Section = ({ title }: { title: string }) => (
    <div style={{ fontSize: 9, fontWeight: 700, letterSpacing: '0.1em', color: 'rgba(232,121,160,0.45)', marginBottom: 8, marginTop: 16, textTransform: 'uppercase' }}>{title}</div>
  );

  const needsThreshold = cfg.wallMode === 'bright' || cfg.wallMode === 'dark';
  const needsMidtone   = cfg.wallMode === 'midtone';
  const lambdaPx       = Math.round(2 * Math.PI / (cfg.omega ?? 0.1));

  return (
    <div
      style={{ position: 'fixed', inset: 0, background: '#0a050a', fontFamily: 'Inter, sans-serif' }}
      onDrop={handleDrop}
      onDragOver={e => { e.preventDefault(); setDragging(true); }}
      onDragLeave={() => setDragging(false)}
    >
      <canvas ref={canvasRef} data-testid="canvas-eigenmode"
        style={{ position: 'absolute', inset: 0 }} onClick={handleDoubleTap} />

      {dragging && (
        <div style={{
          position: 'fixed', inset: 0, zIndex: 50,
          background: 'rgba(232,121,160,0.1)', border: '2px dashed rgba(232,121,160,0.5)',
          display: 'flex', alignItems: 'center', justifyContent: 'center', pointerEvents: 'none',
        }}>
          <span style={{ color: 'rgba(232,121,160,0.9)', fontSize: 20, fontWeight: 600 }}>Drop image</span>
        </div>
      )}

      {!filename && !rendering && (
        <div style={{
          position: 'absolute', inset: 0, display: 'flex', flexDirection: 'column',
          alignItems: 'center', justifyContent: 'center', gap: 12, pointerEvents: 'none',
        }}>
          <Upload size={40} color="rgba(232,121,160,0.3)" />
          <span style={{ color: 'rgba(232,121,160,0.35)', fontSize: 14 }}>Drop an image or tap Import</span>
          <span style={{ color: 'rgba(255,255,255,0.15)', fontSize: 11 }}>Double-tap canvas to open controls</span>
        </div>
      )}

      {/* Top bar */}
      <div style={{
        position: 'fixed', top: 0, left: 0, right: panelOpen ? 300 : 0, height: 44,
        display: 'flex', alignItems: 'center', justifyContent: 'space-between',
        padding: '0 12px', zIndex: 30,
        background: 'linear-gradient(to bottom, rgba(10,5,10,0.92), transparent)',
        transition: 'right 300ms ease',
      }}>
        <Link href="/">
          <button data-testid="button-home" style={{ background: 'none', border: 'none', cursor: 'pointer', color: 'rgba(232,121,160,0.7)', padding: 4 }}>
            <Home size={20} />
          </button>
        </Link>

        <span style={{ fontSize: 11, fontWeight: 600, letterSpacing: '0.12em', color: 'rgba(232,121,160,0.5)', textTransform: 'uppercase' }}>
          {filename
            ? `${filename} · ${isFDTD ? 'FDTD' : 'Eigen'}`
            : `Eigenmode · ${isFDTD ? 'FDTD' : 'Eigen'}`}
        </span>

        <div style={{ display: 'flex', gap: 8, alignItems: 'center' }}>
          <button data-testid="button-import" onClick={() => fileInputRef.current?.click()}
            style={{ background: 'none', border: 'none', cursor: 'pointer', color: 'rgba(232,121,160,0.7)', padding: 4 }}>
            <Upload size={18} />
          </button>
          <button data-testid="button-render" disabled={!hasImage || busy} onClick={() => triggerSolve(false)}
            style={{ background: 'none', border: 'none', padding: 4,
              cursor: (!hasImage || busy) ? 'default' : 'pointer',
              color: (!hasImage || busy) ? 'rgba(232,121,160,0.25)' : 'rgba(232,121,160,0.8)' }}>
            <Play size={18} />
          </button>
          <button data-testid="button-loop-header"
            disabled={!hasImage}
            onClick={() => {
              const next = !looping;
              setLooping(next);
              if (next && !busy) { loopCountRef.current = 0; triggerSolve(false); }
              if (!next) { workerRef.current?.terminate(); workerRef.current = null; setRendering(false); setProgress(0); }
            }}
            style={{
              background: looping ? 'rgba(232,121,160,0.2)' : 'none',
              border: looping ? '1px solid rgba(232,121,160,0.5)' : '1px solid rgba(232,121,160,0.3)',
              borderRadius: 4, padding: '3px 8px',
              cursor: !hasImage ? 'default' : 'pointer',
              opacity: !hasImage ? 0.4 : 1,
              color: looping ? 'rgba(232,121,160,1)' : 'rgba(232,121,160,0.7)',
              display: 'flex', alignItems: 'center', gap: 4,
            }}>
            <RefreshCw size={13} style={{ animation: looping ? 'spin 1.2s linear infinite' : 'none' }} />
            <span style={{ fontSize: 11, fontWeight: 700, letterSpacing: '0.05em' }}>
              {looping ? 'STOP' : 'LOOP'}
            </span>
          </button>
          <button data-testid="button-export" disabled={!hasImage || busy} onClick={() => triggerSolve(true)}
            style={{ background: 'none', border: 'none', padding: 4,
              cursor: (!hasImage || busy) ? 'default' : 'pointer',
              color: (!hasImage || busy) ? 'rgba(232,121,160,0.25)' : 'rgba(232,121,160,0.8)' }}>
            <Download size={18} />
          </button>
        </div>
      </div>

      {/* Progress bar */}
      {busy && (
        <div style={{ position: 'fixed', bottom: 0, left: 0, right: 0, height: 3, background: 'rgba(255,255,255,0.08)', zIndex: 40 }}>
          <div style={{ height: '100%', width: `${progress}%`, background: '#e879a0', transition: 'width 200ms ease' }} />
          <div style={{ position: 'absolute', top: -22, left: '50%', transform: 'translateX(-50%)', fontSize: 10, color: 'rgba(232,121,160,0.7)', whiteSpace: 'nowrap' }}>
            {exporting ? `Exporting HD… ${progress}%` : `Solving… ${progress}%`}
          </div>
        </div>
      )}

      {/* Control panel */}
      <div style={{
        position: 'fixed', top: 0, right: 0, bottom: 0, width: 300,
        background: 'rgba(12,5,10,0.97)', borderLeft: '1px solid rgba(232,121,160,0.15)',
        transform: panelOpen ? 'translateX(0)' : 'translateX(100%)',
        transition: 'transform 300ms ease',
        zIndex: 20, overflowY: 'auto', padding: '52px 16px 40px',
      }}>
        <button data-testid="button-panel-close" onClick={() => setPanelOpen(false)}
          style={{ position: 'absolute', top: 10, right: 12, background: 'none', border: 'none', cursor: 'pointer', color: 'rgba(232,121,160,0.5)' }}>
          <X size={16} />
        </button>

        <div style={{ fontSize: 13, fontWeight: 700, color: 'rgba(232,121,160,0.85)', letterSpacing: '0.08em', marginBottom: 2 }}>EIGENMODE</div>
        <div style={{ fontSize: 10, color: 'rgba(255,255,255,0.2)', marginBottom: 12 }}>Double-tap canvas to toggle panel</div>

        {/* Solver toggle — prominent, top of panel */}
        <div style={{ background: 'rgba(255,255,255,0.04)', borderRadius: 6, padding: '10px 10px 12px', marginBottom: 4 }}>
          <div style={{ fontSize: 9, fontWeight: 700, letterSpacing: '0.1em', color: 'rgba(232,121,160,0.4)', marginBottom: 8, textTransform: 'uppercase' }}>Solver</div>
          <div style={{ display: 'flex', gap: 6 }}>
            <SolverBtn label="Eigenmode" mode="eigenmode" testid="btn-solver-eigen" />
            <SolverBtn label="FDTD wave" mode="fdtd"      testid="btn-solver-fdtd"  />
          </div>
          <div style={{ fontSize: 10, color: 'rgba(255,255,255,0.2)', marginTop: 8, lineHeight: 1.4 }}>
            {isFDTD
              ? 'Wave propagates & bounces off walls. Standing patterns emerge from time-averaged amplitude.'
              : 'Finds the dominant resonance mode of the cavity via iterative relaxation.'}
          </div>
        </div>

        {/* Image */}
        <Section title="Image" />
        <button data-testid="button-import-panel" onClick={() => fileInputRef.current?.click()}
          style={{
            width: '100%', padding: '8px 12px', marginBottom: 6,
            background: 'rgba(232,121,160,0.12)', border: '1px solid rgba(232,121,160,0.25)',
            borderRadius: 4, cursor: 'pointer', color: 'rgba(232,121,160,0.9)', fontSize: 12,
            display: 'flex', alignItems: 'center', gap: 8,
          }}>
          <Upload size={13} />{filename || 'Import image…'}
        </button>

        {/* FDTD-specific controls */}
        <Section title="FDTD Parameters" />
        <Slider label="Frequency  ω" value={cfg.omega} min={0.02} max={0.4} step={0.01}
          display={`${(cfg.omega ?? 0.1).toFixed(2)}  (λ≈${lambdaPx}px)`}
          testid="slider-omega" disabled={!isFDTD} onChange={v => set('omega', v)} />
        <Slider label="Timesteps" value={cfg.fdtdSteps} min={500} max={4000} step={100}
          testid="slider-fdtd-steps" disabled={!isFDTD} onChange={v => set('fdtdSteps', v)} />
        <div style={{ marginBottom: 12, opacity: isFDTD ? 1 : 0.3 }}>
          <div style={{ fontSize: 10, color: 'rgba(255,200,220,0.45)', marginBottom: 6 }}>Wave source</div>
          <div style={{ display: 'flex', gap: 4 }}>
            <ModeBtn label="Center point" active={(cfg.sourceMode ?? 'edge') === 'center'} disabled={!isFDTD}
              testid="btn-src-center" onClick={() => isFDTD && set('sourceMode', 'center')} />
            <ModeBtn label="Edge boundary" active={(cfg.sourceMode ?? 'edge') === 'edge'} disabled={!isFDTD}
              testid="btn-src-edge" onClick={() => isFDTD && set('sourceMode', 'edge')} />
          </div>
          <div style={{ fontSize: 9, color: 'rgba(255,255,255,0.18)', marginTop: 5, lineHeight: 1.4 }}>
            {(cfg.sourceMode ?? 'edge') === 'edge'
              ? 'Drive from all wall boundaries inward — each shape resonates from its own perimeter.'
              : 'Single source at canvas center.'}
          </div>
        </div>

        <div style={{ marginBottom: 12, opacity: isFDTD ? 1 : 0.3 }}>
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 6 }}>
            <span style={{ fontSize: 10, color: 'rgba(255,200,220,0.45)' }}>Posterize zones</span>
            <button
              data-testid="btn-posterize-toggle" disabled={!isFDTD}
              onClick={() => isFDTD && set('posterize', !cfg.posterize)}
              style={{
                padding: '3px 10px', fontSize: 10, fontWeight: 600, borderRadius: 3, border: 'none',
                cursor: isFDTD ? 'pointer' : 'default',
                background: cfg.posterize ? 'rgba(232,121,160,0.85)' : 'rgba(255,255,255,0.08)',
                color: cfg.posterize ? '#fff' : 'rgba(255,200,220,0.45)',
              }}
            >{cfg.posterize ? 'ON' : 'OFF'}</button>
          </div>
          <div style={{ fontSize: 9, color: 'rgba(255,255,255,0.18)', marginBottom: 8, lineHeight: 1.4 }}>
            Splits image into luminance bands. Each band runs an independent simulation at a different ω — so every region resonates differently.
          </div>
          <Slider label="Zones" value={cfg.posterizeLevels ?? 4} min={2} max={8} step={1}
            testid="slider-posterize-levels" disabled={!isFDTD || !cfg.posterize}
            onChange={v => set('posterizeLevels', v)} />
        </div>

        <div style={{ marginBottom: 12, opacity: isFDTD ? 1 : 0.3 }}>
          <div style={{ fontSize: 10, color: 'rgba(255,200,220,0.45)', marginBottom: 6 }}>Canvas boundary</div>
          <div style={{ display: 'flex', gap: 4 }}>
            <ModeBtn label="Dirichlet" active={!cfg.toroidal} disabled={!isFDTD} testid="btn-bc-dirichlet"
              onClick={() => isFDTD && set('toroidal', false)} />
            <ModeBtn label="Toroidal" active={!!cfg.toroidal} disabled={!isFDTD} testid="btn-bc-toroidal"
              onClick={() => isFDTD && set('toroidal', true)} />
          </div>
        </div>

        {/* Eigenmode-specific controls */}
        <Section title="Eigenmode Parameters" />
        <Slider label="Mode complexity  k" value={cfg.k} min={1} max={20} step={1}
          testid="slider-k" disabled={isFDTD} onChange={v => set('k', v)} />
        <Slider label="Preview iterations" value={cfg.iterations} min={50} max={400} step={10}
          testid="slider-iter" disabled={isFDTD} onChange={v => set('iterations', v)} />
        <Slider label="HD iterations" value={cfg.hdIterations} min={100} max={800} step={50}
          testid="slider-hd-iter" disabled={isFDTD} onChange={v => set('hdIterations', v)} />

        {/* Wall mode */}
        <Section title="Wall Mode" />
        <div style={{ display: 'flex', gap: 4, marginBottom: 10 }}>
          {(['bright','dark','midtone'] as WallMode[]).map(m => (
            <ModeBtn key={m} label={m[0].toUpperCase()+m.slice(1)} active={cfg.wallMode===m}
              testid={`btn-wall-${m}`} onClick={() => set('wallMode', m)} />
          ))}
          <ModeBtn label="Hybrid" active={false} disabled testid="btn-wall-hybrid" onClick={() => {}} />
        </div>
        <Slider label="Threshold" value={cfg.wallThreshold} min={0} max={1} step={0.01}
          testid="slider-threshold" disabled={!needsThreshold} onChange={v => set('wallThreshold', v)} />
        <Slider label="Midtone low" value={cfg.midtoneLow} min={0} max={1} step={0.01}
          testid="slider-midlow" disabled={!needsMidtone} onChange={v => set('midtoneLow', v)} />
        <Slider label="Midtone high" value={cfg.midtoneHigh} min={0} max={1} step={0.01}
          testid="slider-midhigh" disabled={!needsMidtone} onChange={v => set('midtoneHigh', v)} />

        {/* Colour mode */}
        <Section title="Colour Mode" />
        <div style={{ display: 'flex', gap: 4, marginBottom: 4 }}>
          {(['chladni','source','spectral','rgb'] as ColorMode[]).map(m => (
            <ModeBtn key={m} label={m === 'rgb' ? 'RGB' : m[0].toUpperCase()+m.slice(1)}
              active={cfg.colorMode===m} testid={`btn-color-${m}`} onClick={() => set('colorMode', m)} />
          ))}
        </div>
        <div style={{ display: 'flex', gap: 4, marginBottom: 10 }}>
          <ModeBtn label="Ripple" active={cfg.colorMode==='ripple'} disabled={!isFDTD}
            testid="btn-color-ripple" onClick={() => isFDTD && set('colorMode', 'ripple')} />
          <ModeBtn label="Schlieren" active={cfg.colorMode==='schlieren'} disabled={!isFDTD}
            testid="btn-color-schlieren" onClick={() => isFDTD && set('colorMode', 'schlieren')} />
          <div style={{ flex: 2, fontSize: 9, color: 'rgba(255,255,255,0.18)', lineHeight: 1.4, paddingLeft: 4 }}>
            {cfg.colorMode === 'ripple'
              ? 'Snapshot: crests white/yellow, troughs blue.'
              : cfg.colorMode === 'schlieren'
              ? 'Gradient direction → hue, steepness → brightness.'
              : 'FDTD only'}
          </div>
        </div>
        <Slider label="δ  Spectral spread" value={cfg.delta} min={0.01} max={2} step={0.01}
          display={cfg.delta.toFixed(2)}
          testid="slider-delta" disabled={cfg.colorMode !== 'spectral'} onChange={v => set('delta', v)} />
        {cfg.colorMode !== 'spectral' && (
          <div style={{ fontSize: 9, color: 'rgba(255,255,255,0.28)', marginTop: -8, marginBottom: 10, lineHeight: 1.4 }}>
            Select <span style={{ color: 'rgba(232,121,160,0.7)' }}>Spectral</span> colour mode to enable
          </div>
        )}
        {cfg.colorMode !== 'source' && (
          <div style={{ fontSize: 9, color: 'rgba(255,255,255,0.28)', marginBottom: 10, lineHeight: 1.4 }}>
            Select <span style={{ color: 'rgba(232,121,160,0.7)' }}>Source</span> colour mode to enable blend options
          </div>
        )}
        <div style={{ marginBottom: 12, opacity: cfg.colorMode === 'source' ? 1 : 0.3 }}>
          <div style={{ fontSize: 10, color: 'rgba(255,200,220,0.45)', marginBottom: 6 }}>Source blend</div>
          <div style={{ display: 'flex', gap: 4 }}>
            {(['multiply','additive'] as BlendMode[]).map(m => (
              <ModeBtn key={m} label={m[0].toUpperCase()+m.slice(1)} active={cfg.blendMode===m}
                testid={`btn-blend-${m}`} disabled={cfg.colorMode !== 'source'}
                onClick={() => cfg.colorMode === 'source' && set('blendMode', m)} />
            ))}
          </div>
        </div>
        <Slider label="Additive boost" value={cfg.boost} min={0} max={1} step={0.01}
          display={cfg.boost.toFixed(2)} testid="slider-boost"
          disabled={cfg.colorMode !== 'source' || cfg.blendMode !== 'additive'}
          onChange={v => set('boost', v)} />

        {/* Render */}
        <Section title="Render" />
        <button data-testid="button-render-panel" disabled={!hasImage || busy || looping} onClick={() => triggerSolve(false)}
          style={{
            width: '100%', padding: '9px 12px', marginBottom: 6,
            background: (hasImage && !busy && !looping) ? 'rgba(232,121,160,0.22)' : 'rgba(255,255,255,0.04)',
            border: '1px solid rgba(232,121,160,0.3)', borderRadius: 4,
            cursor: (!hasImage || busy || looping) ? 'default' : 'pointer',
            color: (hasImage && !busy && !looping) ? 'rgba(232,121,160,1)' : 'rgba(232,121,160,0.3)',
            fontSize: 12, fontWeight: 600, display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 6,
            opacity: !hasImage ? 0.4 : 1,
          }}>
          <Play size={13} /> Render Preview {rendering ? `(${progress}%)` : ''}
        </button>

        {/* ── LOOP button ── big, unmissable ── */}
        <button data-testid="button-loop-panel"
          disabled={!hasImage}
          onClick={() => {
            const next = !looping;
            setLooping(next);
            if (next && !busy) { loopCountRef.current = 0; triggerSolve(false); }
            if (!next) { workerRef.current?.terminate(); workerRef.current = null; setRendering(false); setProgress(0); }
          }}
          style={{
            width: '100%', padding: '13px 12px', marginBottom: 10,
            background: looping ? '#e879a0' : 'rgba(232,121,160,0.15)',
            border: `2px solid ${looping ? '#e879a0' : 'rgba(232,121,160,0.6)'}`,
            borderRadius: 6,
            cursor: !hasImage ? 'default' : 'pointer',
            color: looping ? '#fff' : 'rgba(232,121,160,1)',
            fontSize: 14, fontWeight: 800, letterSpacing: '0.08em',
            display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 8,
            opacity: !hasImage ? 0.4 : 1,
            boxShadow: looping ? '0 0 18px rgba(232,121,160,0.5)' : 'none',
          }}>
          <RefreshCw size={15} style={{ animation: looping ? 'spin 1s linear infinite' : 'none' }} />
          {looping ? 'STOP LOOP' : '▶  LOOP'}
        </button>
        <button data-testid="button-save-preview" disabled={!hasResult || busy}
          onClick={() => {
            const res = resultRef.current;
            const raw = previewRef.current?.raw;
            if (res && raw) savePreviewJPEG(res, raw, cfg);
          }}
          style={{
            width: '100%', padding: '9px 12px', marginBottom: 8,
            background: (hasResult && !busy) ? 'rgba(232,121,160,0.14)' : 'rgba(255,255,255,0.03)',
            border: '1px solid rgba(232,121,160,0.22)', borderRadius: 4,
            cursor: (!hasResult || busy) ? 'default' : 'pointer',
            color: (hasResult && !busy) ? 'rgba(232,121,160,0.9)' : 'rgba(232,121,160,0.25)',
            fontSize: 12, fontWeight: 600, display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 6,
            opacity: !hasResult ? 0.4 : 1,
          }}>
          <Download size={13} /> Save Preview
        </button>
        <button data-testid="button-export-panel" disabled={!hasImage || busy} onClick={() => triggerSolve(true)}
          style={{
            width: '100%', padding: '9px 12px',
            background: 'rgba(255,255,255,0.03)',
            border: '1px solid rgba(232,121,160,0.12)', borderRadius: 4,
            cursor: (!hasImage || busy) ? 'default' : 'pointer',
            color: (hasImage && !busy) ? 'rgba(232,121,160,0.5)' : 'rgba(232,121,160,0.2)',
            fontSize: 12, fontWeight: 600, display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 6,
            opacity: !hasImage ? 0.4 : 1,
          }}>
          <Download size={13} /> Export HD {exporting ? `(${progress}%)` : ''}
        </button>

        {hasResult && !busy && (
          <div style={{ fontSize: 10, color: 'rgba(232,121,160,0.35)', textAlign: 'center', marginTop: 10 }}>
            {previewRef.current?.w}×{previewRef.current?.h}px · {isFDTD ? 'FDTD' : 'Eigenmode'}
          </div>
        )}
      </div>

      <input ref={fileInputRef} type="file" accept="image/*" data-testid="input-file"
        style={{ display: 'none' }}
        onChange={e => { const f = e.target.files?.[0]; if (f) { loadImage(f); e.target.value = ''; } }} />
    </div>
  );
}
