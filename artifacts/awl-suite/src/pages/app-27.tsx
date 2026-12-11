import { useRef, useState, useEffect, useCallback } from 'react';
import { saveCanvasAs } from '@/lib/saveWithWatermark';
import { Link } from 'wouter';
import { Home, Info, Share2, RotateCcw, Play, Pause, X, ChevronLeft, Shuffle, Undo2, Redo2, Grid3x3 } from 'lucide-react';
import { ATTRACTORS, getAttractor, type AttractorDef } from './app27/attractors/index';
import { initFlatTorus, stepFlatTorus, N_SEEDS } from './app27/attractors/toroidal';
import {
  PALETTE_NAMES, type PaletteName,
  getColor, rk4, project, drawGlowPoint, exportCanvas, renderHighResOverlay,
} from './app27/renderer';
import TileStudio from './app27/TileStudio';

// ─── localStorage helpers ────────────────────────────────────────────────────

const LS_KEYS = {
  attractor:  'awl-st27-attractor',
  palette:    'awl-st27-palette',
  customHue:  'awl-st27-customHue',
  fade:       'awl-st27-fade',
  pointSize:  'awl-st27-pointSize',
  glow:       'awl-st27-glow',
  dt:         'awl-st27-dt',
  ppf:        'awl-st27-ppf',
  speed:      'awl-st27-speed',
  rotSpeed:   'awl-st27-rotSpeed',
  autoRot:    'awl-st27-autoRot',
  invertColors: 'awl-st27-invertColors',
  params:     (id: string) => `awl-st27-params-${id}`,
};

function lsGet<T>(key: string, fallback: T, parse?: (v: string) => T): T {
  try {
    const raw = localStorage.getItem(key);
    if (raw === null) return fallback;
    return parse ? parse(raw) : (raw as unknown as T);
  } catch { return fallback; }
}

function lsNum(key: string, fallback: number, min: number, max: number): number {
  const v = Number(localStorage.getItem(key) ?? 'NaN');
  return (Number.isFinite(v) && v >= min && v <= max) ? v : fallback;
}

function loadParams(def: AttractorDef): Record<string, number> {
  const saved = lsGet<Record<string, number>>(
    LS_KEYS.params(def.id),
    def.defaults,
    (v) => JSON.parse(v) as Record<string, number>,
  );
  const merged: Record<string, number> = { ...def.defaults };
  for (const pm of def.params) {
    const v = saved[pm.key];
    if (typeof v === 'number' && Number.isFinite(v) && v >= pm.min && v <= pm.max)
      merged[pm.key] = v;
  }
  return merged;
}

// ─── Thumbnail component ─────────────────────────────────────────────────────

function ThumbnailCanvas({
  def, isSelected, palette, customHue, onClick, onInfo,
}: {
  def: AttractorDef;
  isSelected: boolean;
  palette: PaletteName;
  customHue: number;
  onClick: () => void;
  onInfo: () => void;
}) {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const stateRef  = useRef<[number, number, number]>(def.initState());
  const yawRef    = useRef(0.4);
  const timerRef  = useRef<ReturnType<typeof setInterval> | null>(null);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const W = 80, H = 60;
    canvas.width  = W;
    canvas.height = H;
    const ctx = canvas.getContext('2d')!;


    if (def.id === 'toroidal') {
      ctx.fillStyle = '#0a0a14';
      ctx.fillRect(0, 0, W, H);
      // preview the flat-torus standard map with default params
      const tPts = initFlatTorus(9);
      const kn   = 1.0 / (2 * Math.PI);
      const tw   = 2 * Math.PI * 9;
      for (let step = 0; step < 4000; step++) {
        for (let i = 0; i < N_SEEDS; i++) {
          const base = i * 2;
          const theta = tPts[base];
          let   pm    = tPts[base + 1];
          pm           = ((pm + kn * Math.sin(tw * theta)) % 1 + 1) % 1;
          tPts[base]     = ((theta + pm) % 1 + 1) % 1;
          tPts[base + 1] = pm;
          const [r_, g_, b_] = getColor(pm, 'fire', 200);
          ctx.fillStyle = `rgba(${r_},${g_},${b_},0.6)`;
          ctx.beginPath();
          ctx.arc(tPts[base] * W, pm * H, 0.7, 0, Math.PI * 2);
          ctx.fill();
        }
      }
      return;
    }

    ctx.fillStyle = '#000';
    ctx.fillRect(0, 0, W, H);

    let s = def.initState();
    const params = def.defaults;
    const wu = Math.min(def.warmup, 5000);
    for (let i = 0; i < wu; i++) s = rk4(s, 0.005, def.equations, params);
    stateRef.current = s;

    const render = () => {
      ctx.fillStyle = 'rgba(0,0,0,0.03)';
      ctx.fillRect(0, 0, W, H);
      const scale = def.displayScale * 0.28;
      yawRef.current += 0.003;
      for (let i = 0; i < 200; i++) {
        stateRef.current = rk4(stateRef.current, 0.005, def.equations, params);
        const [px, py, pz] = project(
          stateRef.current[0], stateRef.current[1], stateRef.current[2],
          yawRef.current, 0.3, scale, W / 2, H / 2,
        );
        if (!Number.isFinite(px) || !Number.isFinite(py)) { stateRef.current = def.initState(); continue; }
        const t = Math.max(0, Math.min(1, (pz + 10) / 20));
        const [r, g, b] = getColor(t, palette, customHue);
        ctx.fillStyle = `rgba(${r},${g},${b},0.7)`;
        ctx.beginPath();
        ctx.arc(px, py, 0.7, 0, Math.PI * 2);
        ctx.fill();
      }
    };
    render();
    timerRef.current = setInterval(render, 80);
    return () => { if (timerRef.current) clearInterval(timerRef.current); };
  }, [def, palette, customHue]); // eslint-disable-line react-hooks/exhaustive-deps

  return (
    <div
      style={{
        flexShrink: 0,
        display: 'flex',
        flexDirection: 'column',
        alignItems: 'center',
        gap: 4,
        padding: '6px 8px',
        background: isSelected ? 'rgba(255,255,255,0.12)' : 'rgba(0,0,0,0.4)',
        border: isSelected ? '1px solid rgba(255,255,255,0.4)' : '1px solid rgba(255,255,255,0.08)',
        borderRadius: 8,
        cursor: 'pointer',
        transition: 'border-color 200ms, background 200ms',
        position: 'relative',
      }}
      onClick={onClick}
      role="button"
      data-testid={`button-attractor-${def.id}`}
      title={def.name}
    >
      <canvas ref={canvasRef} width={80} height={60} style={{ borderRadius: 4, display: 'block' }} />
      {/* per-card info button */}
      <button
        data-testid={`button-attractor-info-${def.id}`}
        onClick={e => { e.stopPropagation(); onInfo(); }}
        title={`About ${def.name}`}
        style={{
          position: 'absolute', top: 4, right: 4,
          width: 16, height: 16,
          borderRadius: '50%',
          background: 'rgba(0,0,0,0.6)',
          border: '1px solid rgba(255,255,255,0.2)',
          color: 'rgba(255,255,255,0.5)',
          fontSize: 9,
          lineHeight: '14px',
          textAlign: 'center',
          cursor: 'pointer',
          padding: 0,
        }}
      >
        ?
      </button>
      <span style={{
        fontSize: 9,
        color: isSelected ? '#fff' : 'rgba(255,255,255,0.5)',
        fontFamily: 'monospace',
        letterSpacing: '0.04em',
        textAlign: 'center',
        maxWidth: 80,
        lineHeight: 1.2,
      }}>
        {def.stub ? '✦ ' : ''}{def.name}
        {def.stub && <><br /><span style={{ color: '#f97316', fontSize: 8 }}>SOON</span></>}
      </span>
    </div>
  );
}

// ─── Science modal ───────────────────────────────────────────────────────────

function ScienceModal({ def, onClose }: { def: AttractorDef; onClose: () => void }) {
  return (
    <div
      style={{
        position: 'fixed', inset: 0, zIndex: 100,
        background: 'rgba(0,0,0,0.7)',
        display: 'flex', alignItems: 'flex-end', justifyContent: 'center',
        padding: '0 0 20px 0',
      }}
      onClick={onClose}
    >
      <div
        onClick={e => e.stopPropagation()}
        style={{
          background: '#0e0e1a',
          border: '1px solid rgba(255,255,255,0.12)',
          borderRadius: 16,
          padding: '24px 24px 28px',
          maxWidth: 560,
          width: 'calc(100% - 32px)',
          maxHeight: '70vh',
          overflowY: 'auto',
        }}
      >
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'flex-start', marginBottom: 16 }}>
          <div>
            <div style={{ fontSize: 20, fontWeight: 700, color: '#fff', letterSpacing: '0.02em' }}>
              {def.name}
            </div>
            {def.year > 0 && (
              <div style={{ fontSize: 12, color: 'rgba(255,255,255,0.45)', marginTop: 3 }}>
                {def.discoverer} · {def.year}
              </div>
            )}
          </div>
          <button
            data-testid="button-close-science"
            onClick={onClose}
            style={{ background: 'none', border: 'none', color: 'rgba(255,255,255,0.5)', cursor: 'pointer', padding: 4, marginTop: -4 }}
          >
            <X size={20} />
          </button>
        </div>
        <div style={{ height: 1, background: 'rgba(255,255,255,0.08)', marginBottom: 16 }} />
        <p style={{ fontSize: 14, color: 'rgba(255,255,255,0.8)', lineHeight: 1.7, marginBottom: 16 }}>
          {def.desc}
        </p>
        {def.paramDesc && !def.stub && (
          <>
            <div style={{ fontSize: 11, color: 'rgba(255,255,255,0.35)', letterSpacing: '0.1em', textTransform: 'uppercase', marginBottom: 8 }}>
              Parameters
            </div>
            <p style={{ fontSize: 13, color: 'rgba(255,255,255,0.6)', lineHeight: 1.65 }}>
              {def.paramDesc}
            </p>
          </>
        )}
        {def.stub && (
          <div style={{
            marginTop: 16,
            padding: '12px 16px',
            background: 'rgba(249,115,22,0.08)',
            border: '1px solid rgba(249,115,22,0.25)',
            borderRadius: 8,
            fontSize: 12,
            color: '#fdba74',
          }}>
            This attractor type is coming in a future update. The slot is reserved in the modular architecture so it will appear automatically when ready.
          </div>
        )}
      </div>
    </div>
  );
}

// ─── Control panel ───────────────────────────────────────────────────────────

interface PanelProps {
  def: AttractorDef;
  palette: PaletteName;   setPalette: (v: PaletteName) => void;
  customHue: number;      setCustomHue: (v: number) => void;
  fade: number;           setFade: (v: number) => void;
  pointSize: number;      setPointSize: (v: number) => void;
  glow: number;           setGlow: (v: number) => void;
  dt: number;             setDt: (v: number) => void;
  ppf: number;            setPpf: (v: number) => void;
  speed: number;          setSpeed: (v: number) => void;
  rotSpeed: number;       setRotSpeed: (v: number) => void;
  autoRot: boolean;       setAutoRot: (v: boolean) => void;
  invertColors: boolean;  setInvertColors: (v: boolean) => void;
  paused: boolean;        setPaused: (v: boolean) => void;
  params: Record<string, number>; setParam: (key: string, v: number) => void;
  canUndo: boolean;       onUndoParams: () => void;
  canRedo: boolean;       onRedoParams: () => void;
  onRandomizeParams: () => void;
  onReset: () => void;
  onResetParams: () => void;
  onClose: () => void;
}

function ControlPanel(p: PanelProps) {
  const sec = (label: string) => (
    <div style={{ fontSize: 10, letterSpacing: '0.12em', color: 'rgba(255,255,255,0.3)', textTransform: 'uppercase', marginBottom: 10, marginTop: 18 }}>
      {label}
    </div>
  );

  const row = (label: string, value: string | number, children: React.ReactNode) => (
    <div style={{ marginBottom: 12 }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 5 }}>
        <span style={{ fontSize: 11, color: 'rgba(255,255,255,0.55)' }}>{label}</span>
        <span style={{ fontSize: 11, color: 'rgba(255,255,255,0.75)', fontFamily: 'monospace' }}>{value}</span>
      </div>
      {children}
    </div>
  );

  const slider = (
    v: number, min: number, max: number, step: number,
    onChange: (n: number) => void,
    testid?: string,
  ) => (
    <input
      data-testid={testid}
      type="range" min={min} max={max} step={step} value={v}
      onChange={e => onChange(Number(e.target.value))}
      style={{ width: '100%', accentColor: '#818cf8' }}
    />
  );

  return (
    <div
      data-testid="control-panel"
      style={{
        position: 'fixed', top: 0, right: 0, bottom: 0,
        width: 280,
        background: 'rgba(8,8,18,0.97)',
        borderLeft: '1px solid rgba(255,255,255,0.08)',
        overflowY: 'auto',
        zIndex: 50,
        padding: '16px 16px 32px',
        boxSizing: 'border-box',
      }}
    >
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 6 }}>
        <div style={{ fontSize: 13, fontWeight: 600, color: '#c7d2fe', letterSpacing: '0.06em' }}>
          STRANGER TRACTORS
        </div>
        <button
          data-testid="button-panel-close"
          onClick={p.onClose}
          style={{ background: 'none', border: 'none', color: 'rgba(255,255,255,0.4)', cursor: 'pointer', padding: 4 }}
        >
          <ChevronLeft size={18} />
        </button>
      </div>
      <div style={{ fontSize: 11, color: 'rgba(255,255,255,0.3)', marginBottom: 2 }}>
        {p.def.name}
      </div>

      {sec('Color')}
      <div style={{ marginBottom: 12 }}>
        <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between', marginBottom: 6 }}>
          <span style={{ fontSize: 11, color: 'rgba(255,255,255,0.55)' }}>Palette</span>
          <button
            data-testid="button-invert-colors"
            onClick={() => p.setInvertColors(!p.invertColors)}
            title="Invert colours"
            style={{
              padding: '2px 10px', borderRadius: 10, border: 'none', cursor: 'pointer', fontSize: 11,
              background: p.invertColors ? 'rgba(251,191,36,0.25)' : 'rgba(255,255,255,0.07)',
              color: p.invertColors ? '#fde68a' : 'rgba(255,255,255,0.35)',
            }}
          >
            Invert
          </button>
        </div>
        <div style={{ display: 'flex', gap: 4, flexWrap: 'wrap' }}>
          {PALETTE_NAMES.map(pl => (
            <button
              key={pl}
              data-testid={`button-palette-${pl}`}
              onClick={() => p.setPalette(pl)}
              style={{
                flex: '1 0 auto',
                padding: '4px 6px',
                fontSize: 10,
                background: p.palette === pl ? 'rgba(129,140,248,0.25)' : 'rgba(255,255,255,0.05)',
                border: p.palette === pl ? '1px solid rgba(129,140,248,0.6)' : '1px solid rgba(255,255,255,0.08)',
                borderRadius: 5,
                color: p.palette === pl ? '#c7d2fe' : 'rgba(255,255,255,0.4)',
                cursor: 'pointer',
                textTransform: 'capitalize',
              }}
            >
              {pl}
            </button>
          ))}
        </div>
      </div>
      {p.palette === 'custom' && (
        <div style={{ marginBottom: 12 }}>
          <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 5 }}>
            <span style={{ fontSize: 11, color: 'rgba(255,255,255,0.55)' }}>Hue</span>
            <span style={{ fontSize: 11, color: 'rgba(255,255,255,0.75)', fontFamily: 'monospace' }}>{p.customHue}°</span>
          </div>
          <input
            data-testid="slider-custom-hue"
            type="range" min={0} max={359} step={1} value={p.customHue}
            onChange={e => p.setCustomHue(Number(e.target.value))}
            style={{
              width: '100%',
              accentColor: `hsl(${p.customHue},90%,60%)`,
            }}
          />
        </div>
      )}
      {row('Trail Fade', `${p.fade}%`,  slider(p.fade,      0,   100,  1,      p.setFade,      'slider-fade'))}
      {row('Point Size', p.pointSize.toFixed(1), slider(p.pointSize, 0.5, 4,    0.1,    p.setPointSize, 'slider-point-size'))}
      {row('Glow',       `${p.glow}%`, slider(p.glow,      0,   100,  1,      p.setGlow,      'slider-glow'))}

      {sec('Animation')}
      <div style={{ display: 'flex', gap: 8, marginBottom: 12 }}>
        <button
          data-testid="button-pause"
          onClick={() => p.setPaused(!p.paused)}
          style={{
            flex: 1, padding: '7px 0', borderRadius: 6, border: 'none', cursor: 'pointer',
            background: p.paused ? 'rgba(129,140,248,0.2)' : 'rgba(255,255,255,0.07)',
            color: '#c7d2fe', fontSize: 12, display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 5,
          }}
        >
          {p.paused ? <Play size={13} /> : <Pause size={13} />}
          {p.paused ? 'Resume' : 'Pause'}
        </button>
        <button
          data-testid="button-reset-view"
          onClick={p.onReset}
          title="Reset canvas"
          style={{
            padding: '7px 10px', borderRadius: 6, border: 'none', cursor: 'pointer',
            background: 'rgba(255,255,255,0.07)', color: 'rgba(255,255,255,0.5)',
          }}
        >
          <RotateCcw size={14} />
        </button>
      </div>
      {row('Speed', `${p.speed.toFixed(1)}×`,  slider(p.speed,    0.1, 3,    0.1,    p.setSpeed,     'slider-speed'))}
      {row('Pts/Frame', p.ppf.toString(),        slider(p.ppf,      50,  1500, 50,     p.setPpf,       'slider-ppf'))}
      {row('Step dt', p.dt.toFixed(4),           slider(p.dt,       0.001, 0.025, 0.0005, p.setDt,    'slider-dt'))}
      <div style={{ marginBottom: 12 }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', marginBottom: 5 }}>
          <span style={{ fontSize: 11, color: 'rgba(255,255,255,0.55)' }}>Auto-Rotate</span>
          <button
            data-testid="button-autorot"
            onClick={() => p.setAutoRot(!p.autoRot)}
            style={{
              padding: '2px 10px', borderRadius: 10, border: 'none', cursor: 'pointer', fontSize: 11,
              background: p.autoRot ? 'rgba(129,140,248,0.25)' : 'rgba(255,255,255,0.07)',
              color: p.autoRot ? '#c7d2fe' : 'rgba(255,255,255,0.35)',
            }}
          >
            {p.autoRot ? 'ON' : 'OFF'}
          </button>
        </div>
        {p.autoRot && row('Rot Speed', `${p.rotSpeed.toFixed(1)}`, slider(p.rotSpeed, 0, 5, 0.1, p.setRotSpeed, 'slider-rot-speed'))}
      </div>

      {!p.def.stub && p.def.params.length > 0 && (
        <>
          {sec('Parameters')}
          {/* Randomize + Undo/Redo row */}
          <div style={{ display: 'flex', gap: 6, marginBottom: 12 }}>
            <button
              data-testid="button-randomize-params"
              onClick={p.onRandomizeParams}
              title="Randomize parameters"
              style={{
                flex: 1, padding: '7px 0', borderRadius: 6, border: 'none', cursor: 'pointer',
                background: 'rgba(129,140,248,0.15)', color: '#c7d2fe',
                fontSize: 11, display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 5,
              }}
            >
              <Shuffle size={12} /> Randomize
            </button>
            <button
              data-testid="button-undo-params"
              onClick={p.onUndoParams}
              disabled={!p.canUndo}
              title="Undo parameter change"
              style={{
                padding: '7px 10px', borderRadius: 6, border: 'none', cursor: p.canUndo ? 'pointer' : 'default',
                background: 'rgba(255,255,255,0.06)',
                color: p.canUndo ? 'rgba(255,255,255,0.7)' : 'rgba(255,255,255,0.2)',
              }}
            >
              <Undo2 size={14} />
            </button>
            <button
              data-testid="button-redo-params"
              onClick={p.onRedoParams}
              disabled={!p.canRedo}
              title="Redo parameter change"
              style={{
                padding: '7px 10px', borderRadius: 6, border: 'none', cursor: p.canRedo ? 'pointer' : 'default',
                background: 'rgba(255,255,255,0.06)',
                color: p.canRedo ? 'rgba(255,255,255,0.7)' : 'rgba(255,255,255,0.2)',
              }}
            >
              <Redo2 size={14} />
            </button>
          </div>
          {p.def.params.map(pm => (
            <div key={pm.key}>
              {row(pm.label, p.params[pm.key]?.toFixed(3) ?? '—', (
                <input
                  data-testid={`slider-param-${pm.key}`}
                  type="range" min={pm.min} max={pm.max} step={pm.step}
                  value={p.params[pm.key] ?? pm.min}
                  onChange={e => p.setParam(pm.key, Number(e.target.value))}
                  style={{ width: '100%', accentColor: '#818cf8' }}
                />
              ))}
            </div>
          ))}
          <button
            data-testid="button-reset-params"
            onClick={p.onResetParams}
            style={{
              width: '100%', padding: '7px 0', marginTop: 4,
              borderRadius: 6, border: '1px solid rgba(255,255,255,0.1)',
              background: 'rgba(255,255,255,0.04)', color: 'rgba(255,255,255,0.4)',
              cursor: 'pointer', fontSize: 11,
            }}
          >
            Reset to Default
          </button>
        </>
      )}

      {p.def.stub && (
        <div style={{ marginTop: 24, padding: '14px', background: 'rgba(249,115,22,0.07)', border: '1px solid rgba(249,115,22,0.2)', borderRadius: 8 }}>
          <div style={{ fontSize: 12, color: '#fdba74', fontWeight: 600, marginBottom: 6 }}>Coming Soon</div>
          <div style={{ fontSize: 11, color: 'rgba(253,186,116,0.7)', lineHeight: 1.6 }}>
            Toroidal strange attractor math is in development. The slot is reserved here so it will appear automatically in a future update.
          </div>
        </div>
      )}
    </div>
  );
}

// ─── Main component ──────────────────────────────────────────────────────────

export default function App27() {
  const canvasRef  = useRef<HTMLCanvasElement>(null);
  const ctxRef     = useRef<CanvasRenderingContext2D | null>(null);
  const stateRef        = useRef<[number, number, number]>([0.1, 0, 0]);
  const toroidalPtsRef  = useRef<Float32Array | null>(null);
  const yawRef     = useRef(0.4);
  const pitchRef   = useRef(0.3);
  const rafRef     = useRef(0);
  const pausedRef  = useRef(false);
  const logWRef    = useRef(window.innerWidth);
  const logHRef    = useRef(window.innerHeight);
  const dprRef     = useRef(window.devicePixelRatio || 1);

  const lastTapRef  = useRef(0);
  const tapTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  // ── persisted state ──
  const [selectedId, setSelectedId] = useState<string>(() =>
    lsGet(LS_KEYS.attractor, 'lorenz'),
  );
  const [palette, setPaletteState] = useState<PaletteName>(() =>
    lsGet<PaletteName>(LS_KEYS.palette, 'fire', v =>
      PALETTE_NAMES.includes(v as PaletteName) ? (v as PaletteName) : 'fire'),
  );
  const [customHue,  setCustomHueState]  = useState(() => lsNum(LS_KEYS.customHue, 200, 0, 359));
  const [fade,       setFadeState]       = useState(() => lsNum(LS_KEYS.fade,       35, 0, 100));
  const [pointSize,  setPointSizeState]  = useState(() => lsNum(LS_KEYS.pointSize,  1.5, 0.5, 4));
  const [glow,       setGlowState]       = useState(() => lsNum(LS_KEYS.glow,       55, 0, 100));
  const [dt,         setDtState]         = useState(() => lsNum(LS_KEYS.dt,         0.005, 0.001, 0.025));
  const [ppf,        setPpfState]        = useState(() => lsNum(LS_KEYS.ppf,        1000, 50, 1500));
  const [speed,      setSpeedState]      = useState(() => lsNum(LS_KEYS.speed,      1.0, 0.1, 3));
  const [rotSpeed,   setRotSpeedState]   = useState(() => lsNum(LS_KEYS.rotSpeed,   1.0, 0, 5));
  const [autoRot,    setAutoRotState]    = useState(() => lsGet(LS_KEYS.autoRot, 'true') === 'true');
  const [invertColors, setInvertColorsState] = useState(() => lsGet<string>(LS_KEYS.invertColors, 'false') === 'true');
  const [paused,     setPausedState]     = useState(false);
  const [panelOpen,  setPanelOpen]       = useState(false);
  const [infoDef,    setInfoDef]         = useState<AttractorDef | null>(null);
  const [canUndo,    setCanUndo]         = useState(false);
  const [canRedo,    setCanRedo]         = useState(false);
  const [tileStudioOpen, setTileStudioOpen] = useState(false);

  const def = getAttractor(selectedId) ?? ATTRACTORS[0];
  const [params, setParamsState] = useState<Record<string, number>>(() => loadParams(def));

  const paramHistoryRef   = useRef<Record<string, number>[]>([]);
  const paramCursorRef    = useRef(-1);

  // ── refs matching state for RAF ──
  const paletteRef   = useRef(palette);
  const customHueRef = useRef(customHue);
  const fadeRef      = useRef(fade);
  const pointSizeRef = useRef(pointSize);
  const glowRef      = useRef(glow);
  const dtRef        = useRef(dt);
  const ppfRef       = useRef(ppf);
  const speedRef     = useRef(speed);
  const rotSpeedRef  = useRef(rotSpeed);
  const autoRotRef      = useRef(autoRot);
  const invertColorsRef = useRef(invertColors);
  const paramsRef    = useRef(params);
  const defRef       = useRef(def);

  useEffect(() => { paletteRef.current   = palette;   }, [palette]);
  useEffect(() => { customHueRef.current = customHue; }, [customHue]);
  useEffect(() => { fadeRef.current      = fade;      }, [fade]);
  useEffect(() => { pointSizeRef.current = pointSize; }, [pointSize]);
  useEffect(() => { glowRef.current      = glow;      }, [glow]);
  useEffect(() => { dtRef.current        = dt;        }, [dt]);
  useEffect(() => { ppfRef.current       = ppf;       }, [ppf]);
  useEffect(() => { speedRef.current     = speed;     }, [speed]);
  useEffect(() => { rotSpeedRef.current  = rotSpeed;  }, [rotSpeed]);
  useEffect(() => { autoRotRef.current      = autoRot;      }, [autoRot]);
  useEffect(() => { invertColorsRef.current = invertColors; }, [invertColors]);
  useEffect(() => { paramsRef.current    = params;    }, [params]);
  useEffect(() => { defRef.current       = def;       }, [def]);
  useEffect(() => { pausedRef.current    = paused;    }, [paused]);

  // ── param history helpers ──
  function syncUndoRedo() {
    setCanUndo(paramCursorRef.current > 0);
    setCanRedo(paramCursorRef.current < paramHistoryRef.current.length - 1);
  }

  function pushParamHistory(snapshot: Record<string, number>) {
    paramHistoryRef.current = paramHistoryRef.current.slice(0, paramCursorRef.current + 1);
    paramHistoryRef.current.push(snapshot);
    paramCursorRef.current = paramHistoryRef.current.length - 1;
    syncUndoRedo();
  }

  function initParamHistory(snapshot: Record<string, number>) {
    paramHistoryRef.current = [snapshot];
    paramCursorRef.current  = 0;
    setCanUndo(false);
    setCanRedo(false);
  }

  // ── setters with side-effects ──
  function setPalette(v: PaletteName)   { setPaletteState(v);   localStorage.setItem(LS_KEYS.palette,   v); }
  function setCustomHue(v: number)      { setCustomHueState(v); localStorage.setItem(LS_KEYS.customHue, String(v)); }
  function setFade(v: number)           { setFadeState(v);      localStorage.setItem(LS_KEYS.fade,      String(v)); }
  function setPointSize(v: number)      { setPointSizeState(v); localStorage.setItem(LS_KEYS.pointSize, String(v)); }
  function setGlow(v: number)           { setGlowState(v);      localStorage.setItem(LS_KEYS.glow,      String(v)); }
  function setDt(v: number)             { setDtState(v);        localStorage.setItem(LS_KEYS.dt,        String(v)); }
  function setPpf(v: number)            { setPpfState(v);       localStorage.setItem(LS_KEYS.ppf,       String(v)); }
  function setSpeed(v: number)          { setSpeedState(v);     localStorage.setItem(LS_KEYS.speed,     String(v)); }
  function setRotSpeed(v: number)       { setRotSpeedState(v);  localStorage.setItem(LS_KEYS.rotSpeed,  String(v)); }
  function setAutoRot(v: boolean)       { setAutoRotState(v);      localStorage.setItem(LS_KEYS.autoRot,     String(v)); }
  function setInvertColors(v: boolean) {
    setInvertColorsState(v);
    invertColorsRef.current = v;
    localStorage.setItem(LS_KEYS.invertColors, String(v));
    const ctx = ctxRef.current;
    if (ctx) {
      ctx.fillStyle = v ? '#fff' : '#000';
      ctx.fillRect(0, 0, logWRef.current, logHRef.current);
    }
  }
  function setPaused(v: boolean)        { setPausedState(v);    pausedRef.current = v; }

  function setParam(key: string, v: number) {
    const next = { ...paramsRef.current, [key]: v };
    setParamsState(next);
    localStorage.setItem(LS_KEYS.params(defRef.current.id), JSON.stringify(next));
    pushParamHistory(next);
  }

  function undoParams() {
    if (paramCursorRef.current <= 0) return;
    paramCursorRef.current--;
    const snapshot = paramHistoryRef.current[paramCursorRef.current];
    setParamsState(snapshot);
    paramsRef.current = snapshot;
    localStorage.setItem(LS_KEYS.params(defRef.current.id), JSON.stringify(snapshot));
    syncUndoRedo();
  }

  function redoParams() {
    if (paramCursorRef.current >= paramHistoryRef.current.length - 1) return;
    paramCursorRef.current++;
    const snapshot = paramHistoryRef.current[paramCursorRef.current];
    setParamsState(snapshot);
    paramsRef.current = snapshot;
    localStorage.setItem(LS_KEYS.params(defRef.current.id), JSON.stringify(snapshot));
    syncUndoRedo();
  }

  function randomizeParams() {
    const d = defRef.current;
    const random: Record<string, number> = {};
    for (const pm of d.params) {
      let v = pm.min + Math.random() * (pm.max - pm.min);
      if (pm.step > 0) v = Math.round(v / pm.step) * pm.step;
      random[pm.key] = Math.max(pm.min, Math.min(pm.max, v));
    }
    setParamsState(random);
    paramsRef.current = random;
    localStorage.setItem(LS_KEYS.params(d.id), JSON.stringify(random));
    pushParamHistory(random);
    resetCanvas(d, random);
  }

  // ── canvas sizing ──
  const sizeCanvas = useCallback(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const dpr  = window.devicePixelRatio || 1;
    const logW = window.innerWidth;
    const logH = window.innerHeight;
    dprRef.current = dpr;
    logWRef.current = logW;
    logHRef.current = logH;
    canvas.width  = Math.round(logW * dpr);
    canvas.height = Math.round(logH * dpr);
    canvas.style.width  = `${logW}px`;
    canvas.style.height = `${logH}px`;
    const ctx = canvas.getContext('2d');
    ctxRef.current = ctx;
    if (ctx) {
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.fillStyle = invertColorsRef.current ? '#fff' : '#000';
      ctx.fillRect(0, 0, logW, logH);
    }
  }, []);

  // ── warmup + canvas reset ──
  const resetCanvas = useCallback((newDef?: AttractorDef, newParams?: Record<string, number>) => {
    const d = newDef ?? defRef.current;
    const p = newParams ?? paramsRef.current;
    const canvas = canvasRef.current;
    if (!canvas) return;
    const ctx = ctxRef.current;
    if (!ctx) return;

    ctx.fillStyle = invertColorsRef.current ? '#fff' : '#000';
    ctx.fillRect(0, 0, logWRef.current, logHRef.current);

    if (d.id === 'toroidal') {
      const freq = Math.round(p.freq ?? 9);
      toroidalPtsRef.current = initFlatTorus(freq);
      stateRef.current = d.initState();
      return;
    }

    let s = d.initState();
    for (let i = 0; i < d.warmup; i++) {
      s = rk4(s, 0.005, d.equations, p);
      if (!Number.isFinite(s[0])) { s = d.initState(); break; }
    }
    stateRef.current = s;
    yawRef.current   = 0.4;
    pitchRef.current = 0.3;
  }, []);

  // ── animation loop ──
  const startLoop = useCallback(() => {
    cancelAnimationFrame(rafRef.current);

    const tick = () => {
      rafRef.current = requestAnimationFrame(tick);
      const canvas = canvasRef.current;
      const ctx = ctxRef.current;
      if (!canvas || !ctx || pausedRef.current) return;

      const d      = defRef.current;
      const p      = paramsRef.current;
      const dtV    = dtRef.current;
      const steps  = Math.round(ppfRef.current * speedRef.current);
      const pal    = paletteRef.current;
      const hue    = customHueRef.current;
      const pSize  = pointSizeRef.current;
      const glowV  = glowRef.current;
      const fadeV  = fadeRef.current / 100;
      const cw     = logWRef.current;
      const ch     = logHRef.current;
      const scale  = d.displayScale * Math.min(cw, ch) / 600;

      if (d.stub) return;

      const inv = invertColorsRef.current;
      ctx.fillStyle = inv
        ? `rgba(255,255,255,${Math.max(0.01, fadeV * 0.08)})`
        : `rgba(0,0,0,${Math.max(0.01, fadeV * 0.08)})`;
      ctx.fillRect(0, 0, cw, ch);

      if (autoRotRef.current) {
        yawRef.current += (rotSpeedRef.current / 100) * 0.01;
      }

      const cx = cw / 2, cy = ch / 2;

      // ── flat-torus standard map ───────────────────────────────────────────
      if (d.id === 'toroidal') {
        const K    = p.K    ?? 1.0;
        const freq = Math.round(p.freq ?? 9);
        if (!toroidalPtsRef.current) {
          toroidalPtsRef.current = initFlatTorus(freq);
        }
        const pts = toroidalPtsRef.current;
        const kn  = K / (2 * Math.PI);
        const tw  = 2 * Math.PI * freq;
        // advance all seeds and draw each intermediate position flat on the canvas
        for (let si = 0; si < steps; si++) {
          for (let i = 0; i < N_SEEDS; i++) {
            const base  = i * 2;
            const theta = pts[base];
            let   pm    = pts[base + 1];
            pm           = ((pm + kn * Math.sin(tw * theta)) % 1 + 1) % 1;
            pts[base]     = ((theta + pm) % 1 + 1) % 1;
            pts[base + 1] = pm;
          }
          for (let i = 0; i < N_SEEDS; i++) {
            const theta = pts[i * 2];
            const pm    = pts[i * 2 + 1];
            const px    = theta * cw;
            const py    = pm    * ch;
            let [rr, gg, bb] = getColor(pm, pal, hue);
            if (invertColorsRef.current) { rr = 255 - rr; gg = 255 - gg; bb = 255 - bb; }
            drawGlowPoint(ctx, px, py, rr, gg, bb, pSize, glowV);
          }
        }
        return;
      }

      let s = stateRef.current;
      for (let i = 0; i < steps; i++) {
        s = rk4(s, dtV, d.equations, p);
        if (!Number.isFinite(s[0]) || !Number.isFinite(s[1]) || !Number.isFinite(s[2])) {
          s = d.initState();
          continue;
        }
        const [px, py, pz] = project(s[0], s[1], s[2], yawRef.current, pitchRef.current, scale, cx, cy);
        if (px < -100 || px > cw + 100 || py < -100 || py > ch + 100) continue;
        const t = Math.max(0, Math.min(1, (pz + scale * 0.5) / scale));
        let [r, g, b] = getColor(t, pal, hue);
        if (invertColorsRef.current) { r = 255 - r; g = 255 - g; b = 255 - b; }
        drawGlowPoint(ctx, px, py, r, g, b, pSize, glowV);
      }
      stateRef.current = s;
    };

    rafRef.current = requestAnimationFrame(tick);
  }, []);

  // ── mount / resize ──
  useEffect(() => {
    sizeCanvas();
    resetCanvas();
    startLoop();
    initParamHistory(paramsRef.current);

    const onResize = () => { sizeCanvas(); resetCanvas(); };
    window.addEventListener('resize', onResize);
    return () => {
      cancelAnimationFrame(rafRef.current);
      window.removeEventListener('resize', onResize);
    };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  // ── attractor switch ──
  const selectAttractor = useCallback((id: string) => {
    const newDef = getAttractor(id);
    if (!newDef) return;
    const newParams = loadParams(newDef);
    setSelectedId(id);
    setParamsState(newParams);
    localStorage.setItem(LS_KEYS.attractor, id);
    initParamHistory(newParams);
    setTimeout(() => {
      defRef.current    = newDef;
      paramsRef.current = newParams;
      resetCanvas(newDef, newParams);
    }, 0);
  }, [resetCanvas]); // eslint-disable-line react-hooks/exhaustive-deps

  // ── tap handlers ──
  const handlePointerDown = useCallback((e: React.PointerEvent) => {
    if ((e.target as HTMLElement).closest('[data-ui]')) return;
    const now = Date.now();
    if (now - lastTapRef.current < 300) {
      if (tapTimerRef.current) { clearTimeout(tapTimerRef.current); tapTimerRef.current = null; }
      setPanelOpen(v => !v);
    } else {
      tapTimerRef.current = setTimeout(() => {
        tapTimerRef.current = null;
        setPaused(!pausedRef.current);
      }, 300);
    }
    lastTapRef.current = now;
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  // ── iOS / desktop export — aspect-ratio-safe + high-res overlay ──
  const handleShare = useCallback(async () => {
    const source = canvasRef.current;
    if (!source) return;
    const logW = logWRef.current;
    const logH = logHRef.current;
    const dpr  = dprRef.current;
    // Source canvas backing is already logW*dpr × logH*dpr; cap to 4096.
    const capScale = Math.min(1, 4096 / Math.max(source.width, source.height, 1));
    const sw = Math.round(source.width  * capScale);
    const sh = Math.round(source.height * capScale);
    const off = document.createElement('canvas');
    off.width = sw; off.height = sh;
    const octx = off.getContext('2d')!;
    octx.drawImage(source, 0, 0, sw, sh);
    // Overlay: scale from logical → export coords = dpr * capScale
    const exportScale = dpr * capScale;
    renderHighResOverlay(
      off,
      defRef.current,
      paramsRef.current,
      stateRef.current,
      yawRef.current,
      pitchRef.current,
      logW,
      logH,
      exportScale,
      paletteRef.current,
      customHueRef.current,
      pointSizeRef.current,
      glowRef.current,
    );
    await saveCanvasAs(off, `Stranger Tractors — ${def.name}`, `stranger-tractor-${def.id}-${Date.now()}.png`, 'image/png');
  }, [def.id, def.name]);

  const onResetParams = useCallback(() => {
    setParamsState(def.defaults);
    paramsRef.current = def.defaults;
    localStorage.setItem(LS_KEYS.params(def.id), JSON.stringify(def.defaults));
    pushParamHistory(def.defaults);
  }, [def]); // eslint-disable-line react-hooks/exhaustive-deps

  const onReset = useCallback(() => { resetCanvas(); }, [resetCanvas]);

  // ─── render ───────────────────────────────────────────────────────────────
  return (
    <div style={{ position: 'fixed', inset: 0, background: '#000', overflow: 'hidden', userSelect: 'none' }}>
      {/* Canvas */}
      <canvas
        ref={canvasRef}
        onPointerDown={handlePointerDown}
        style={{ position: 'absolute', inset: 0, display: 'block', touchAction: 'none' }}
      />

      {/* Top-left: Home + About */}
      <div data-ui style={{ position: 'fixed', top: 14, left: 14, zIndex: 40, display: 'flex', gap: 8 }}>
        <Link href="/">
          <button
            data-testid="button-home"
            style={{
              background: 'rgba(0,0,0,0.55)', border: '1px solid rgba(255,255,255,0.12)',
              borderRadius: 8, padding: '7px 10px', cursor: 'pointer', color: 'rgba(255,255,255,0.7)',
              backdropFilter: 'blur(8px)', display: 'flex', alignItems: 'center', gap: 6, fontSize: 12,
            }}
          >
            <Home size={15} /> Home
          </button>
        </Link>
        <button
          data-testid="button-info"
          data-ui
          onClick={() => setInfoDef(def)}
          style={{
            background: 'rgba(0,0,0,0.55)', border: '1px solid rgba(255,255,255,0.12)',
            borderRadius: 8, padding: '7px 10px', cursor: 'pointer', color: 'rgba(255,255,255,0.7)',
            backdropFilter: 'blur(8px)', display: 'flex', alignItems: 'center', gap: 6, fontSize: 12,
          }}
        >
          <Info size={15} /> About
        </button>
      </div>

      {/* Top-right: Tile + Save + Settings */}
      <div data-ui style={{ position: 'fixed', top: 14, right: panelOpen ? 294 : 14, zIndex: 40, display: 'flex', gap: 8, transition: 'right 250ms ease' }}>
        <button
          data-testid="button-tile-studio"
          onClick={() => setTileStudioOpen(true)}
          title="Tile Studio"
          style={{
            background: 'rgba(0,0,0,0.55)', border: '1px solid rgba(255,255,255,0.12)',
            borderRadius: 8, padding: '7px 10px', cursor: 'pointer', color: 'rgba(255,255,255,0.7)',
            backdropFilter: 'blur(8px)', display: 'flex', alignItems: 'center', gap: 6, fontSize: 12,
          }}
        >
          <Grid3x3 size={15} /> Tile
        </button>
        <button
          data-testid="button-share"
          onClick={handleShare}
          style={{
            background: 'rgba(0,0,0,0.55)', border: '1px solid rgba(255,255,255,0.12)',
            borderRadius: 8, padding: '7px 10px', cursor: 'pointer', color: 'rgba(255,255,255,0.7)',
            backdropFilter: 'blur(8px)', display: 'flex', alignItems: 'center', gap: 6, fontSize: 12,
          }}
        >
          <Share2 size={15} /> Save
        </button>
        <button
          data-testid="button-toggle-panel"
          onClick={() => setPanelOpen(v => !v)}
          style={{
            background: 'rgba(0,0,0,0.55)', border: '1px solid rgba(255,255,255,0.12)',
            borderRadius: 8, padding: '7px 10px', cursor: 'pointer', color: 'rgba(255,255,255,0.7)',
            backdropFilter: 'blur(8px)', display: 'flex', alignItems: 'center', gap: 6, fontSize: 12,
          }}
        >
          ⚙
        </button>
      </div>

      {/* Pause indicator */}
      {paused && (
        <div style={{
          position: 'fixed', top: '50%', left: '50%', transform: 'translate(-50%,-50%)',
          pointerEvents: 'none', color: 'rgba(255,255,255,0.25)', fontSize: 14,
          letterSpacing: '0.2em', fontFamily: 'monospace',
        }}>
          PAUSED
        </div>
      )}

      {/* Attractor selector strip — collapses when panel is open */}
      <div
        data-ui
        style={{
          position: 'fixed', bottom: 0, left: 0, right: 0,
          height: 132,
          background: 'linear-gradient(to top, rgba(0,0,0,0.85) 60%, transparent)',
          zIndex: 40,
          display: 'flex', alignItems: 'flex-end',
          transform: panelOpen ? 'translateY(100%)' : 'translateY(0)',
          transition: 'transform 250ms ease',
          pointerEvents: panelOpen ? 'none' : 'auto',
        }}
      >
        <div
          style={{
            display: 'flex', gap: 8, padding: '0 14px 14px',
            overflowX: 'auto', width: '100%',
            scrollbarWidth: 'none',
          }}
        >
          {ATTRACTORS.map(a => (
            <ThumbnailCanvas
              key={a.id}
              def={a}
              isSelected={a.id === selectedId}
              palette={palette}
              customHue={customHue}
              onClick={() => selectAttractor(a.id)}
              onInfo={() => setInfoDef(a)}
            />
          ))}
        </div>
      </div>

      {/* Control panel */}
      {panelOpen && (
        <ControlPanel
          def={def}
          palette={palette}       setPalette={setPalette}
          customHue={customHue}   setCustomHue={setCustomHue}
          fade={fade}             setFade={setFade}
          pointSize={pointSize}   setPointSize={setPointSize}
          glow={glow}             setGlow={setGlow}
          dt={dt}                 setDt={setDt}
          ppf={ppf}               setPpf={setPpf}
          speed={speed}           setSpeed={setSpeed}
          rotSpeed={rotSpeed}     setRotSpeed={setRotSpeed}
          autoRot={autoRot}       setAutoRot={setAutoRot}
          invertColors={invertColors} setInvertColors={setInvertColors}
          paused={paused}         setPaused={setPaused}
          params={params}         setParam={setParam}
          canUndo={canUndo}       onUndoParams={undoParams}
          canRedo={canRedo}       onRedoParams={redoParams}
          onRandomizeParams={randomizeParams}
          onReset={onReset}
          onResetParams={onResetParams}
          onClose={() => setPanelOpen(false)}
        />
      )}

      {/* Science modal */}
      {infoDef && <ScienceModal def={infoDef} onClose={() => setInfoDef(null)} />}

      {/* Tile Studio */}
      {tileStudioOpen && <TileStudio onClose={() => setTileStudioOpen(false)} />}
    </div>
  );
}
