import { useRef, useState, useEffect, useCallback } from 'react';
import { Link } from 'wouter';
import { Home, Settings, Play, Square, Save, Trash2, RotateCcw, Zap } from 'lucide-react';
import { Button } from '@/components/ui/button';
import { Slider } from '@/components/ui/slider';
import { checkGPUSupport } from './app30/gpuManager';
import {
  initDB,
  saveDiscovery,
  getAllDiscoveries,
  deleteDiscovery,
  type Discovery,
} from './app30/gemini/storageManager';
import { renderGeometricWorkspace, projectToScreen } from './app30/gemini/canvasRenderer';
import { loadCatalogPreset, getActivePrototiles } from './app30/gemini/catalogManager';
import { subdivideSphinx } from './app30/gemini/sphinxSubdivider';
import type { Vertex } from './app30/gemini/types';

const LATTICE_OPTIONS = [
  { id: 'triangular', label: 'Triangular', color: '#00dcff', angles: [0, 60, 120] },
  { id: 'square',     label: 'Square',     color: '#00ff88', angles: [0, 90] },
  { id: 'golden',     label: 'Golden (φ)', color: '#ffcc00', angles: [0, 36, 72, 108, 144] },
  { id: 'silver',     label: 'Silver (δs)', color: '#cc88ff', angles: [0, 45, 90, 135] },
  { id: 'bronze',     label: 'Bronze (δb)', color: '#ff8844', angles: [0, 30, 60, 90, 120, 150] },
];

const DEFAULT_PRESET: Record<string, string> = {
  triangular: 'sphinx',
  square: 'tromino',
  golden: 'penrose',
  silver: 'beenker',
  bronze: 'sphinx',
};

const LATTICE_PRESETS: Record<string, Array<{ key: string; label: string }>> = {
  triangular: [{ key: 'sphinx',   label: 'Sphinx (Hexiamond)' }],
  square:     [{ key: 'tromino',  label: 'L-Tromino' }],
  golden:     [{ key: 'penrose',  label: 'Penrose Rhombs (N=2)' }],
  silver:     [{ key: 'beenker',  label: 'Ammann-Beenker (N=2)' }],
  bronze:     [{ key: 'sphinx',   label: 'Sphinx (start)' }],
};

const TAXONOMY_COLORS = { perfect: '#00ff88', 'near-miss': '#ffcc00', fractal: '#ff6644' };

function drawGrid(ctx: CanvasRenderingContext2D, w: number, h: number, latticeId: string) {
  const angles = LATTICE_OPTIONS.find(l => l.id === latticeId)?.angles ?? [0, 60, 120];
  const spacing = 60;
  const halfDiag = Math.sqrt(w * w + h * h) / 2;
  const n = Math.ceil(halfDiag / spacing) + 2;
  ctx.save();
  ctx.translate(w / 2, h / 2);
  ctx.strokeStyle = 'rgba(0,200,255,0.05)';
  ctx.lineWidth = 0.7;
  for (const deg of angles) {
    const th = (deg * Math.PI) / 180;
    const cos = Math.cos(th), sin = Math.sin(th);
    const dx = -sin, dy = cos;
    for (let i = -n; i <= n; i++) {
      const fx = i * spacing * cos, fy = i * spacing * sin;
      ctx.beginPath();
      ctx.moveTo(fx - dx * halfDiag, fy - dy * halfDiag);
      ctx.lineTo(fx + dx * halfDiag, fy + dy * halfDiag);
      ctx.stroke();
    }
  }
  ctx.restore();
}

function screenCentroid(verts: Vertex[], scale: number, latticeId: string) {
  if (!verts.length) return { x: 0, y: 0 };
  let sx = 0, sy = 0;
  for (const v of verts) {
    const p = projectToScreen(v.coords, scale, 0, 0, latticeId);
    sx += p.x; sy += p.y;
  }
  return { x: sx / verts.length, y: sy / verts.length };
}

export default function App30() {
  const canvasRef  = useRef<HTMLCanvasElement>(null);
  const workerRef  = useRef<Worker | null>(null);
  const rafRef     = useRef<number>(0);
  const shapeRef      = useRef<Vertex[]>([]);
  const ringsRef      = useRef<Vertex[][][]>([]);
  const subdivRef     = useRef<{ outer: Vertex[]; tiles: Vertex[][] } | null>(null);
  const latRef        = useRef('triangular');
  const scaleRef      = useRef(40);
  const maxRingsRef = useRef(3);

  const [isRunning,   setIsRunning]   = useState(false);
  const [latticeId,   setLatticeId]   = useState('triangular');
  const [presetKey,   setPresetKey]   = useState('sphinx');
  const [searchMode,  setSearchMode]  = useState<'planar' | 'recursive'>('planar');
  const [heeschNum,   setHeeschNum]   = useState(0);
  const [temperature, setTemperature] = useState(100);
  const [iterPerSec,  setIterPerSec]  = useState(0);
  const [showPanel,   setShowPanel]   = useState(false);
  const [activeTab,   setActiveTab]   = useState<'controls' | 'discoveries'>('controls');
  const [initTemp,    setInitTemp]    = useState(100);
  const [coolingRate, setCoolingRate] = useState(0.995);
  const [maxRings,    setMaxRings]    = useState(3);
  const [renderScale, setRenderScale] = useState(40);
  const [taxonomy,    setTaxonomy]    = useState<'perfect' | 'near-miss' | 'fractal'>('near-miss');
  const [discoveries, setDiscoveries] = useState<Discovery[]>([]);
  const [gpuAvailable,setGpuAvailable]= useState(false);
  const [saveMsg,     setSaveMsg]     = useState('');

  useEffect(() => {
    initDB().then(() => getAllDiscoveries()).then(setDiscoveries).catch(console.warn);
    checkGPUSupport().then(s => setGpuAvailable(s.available));
  }, []);

  // Load catalog shape and build subdivision display immediately — no SA needed
  const loadPreviewShape = useCallback((preset: string, _lat: string) => {
    try {
      loadCatalogPreset(preset);
      const tiles = getActivePrototiles();
      if (!tiles.length) return;
      const shape: Vertex[] = tiles[0].vertices.map(v => ({ coords: [...v.coords] }));
      shapeRef.current = shape;
      ringsRef.current = [];
      // Sphinx is a rep-tile: show M=2 outer boundary with 4 inner copies
      const subdiv = subdivideSphinx(shape);
      subdivRef.current = { outer: subdiv.outerBoundary, tiles: subdiv.subTiles };
      setHeeschNum(0);
      setTaxonomy('fractal');
    } catch (err) {
      console.warn('Preview load failed:', err);
    }
  }, []);

  // Show sphinx subdivision the moment the page loads
  useEffect(() => { loadPreviewShape('sphinx', 'triangular'); }, [loadPreviewShape]);

  useEffect(() => {
    workerRef.current = new Worker(
      new URL('./app30/searchWorker.ts', import.meta.url),
      { type: 'module' }
    );
    workerRef.current.onmessage = (e) => {
      const { type, shape, temperature: t, heeschNumber: h, ringData, iterPerSec: ips } = e.data;
      if (type === 'UPDATE') {
        shapeRef.current = shape ?? [];
        ringsRef.current  = ringData ?? [];
        setTemperature(Math.round(t * 10) / 10);
        setHeeschNum(h);
        setIterPerSec(ips);
        const rings = maxRingsRef.current;
        if (h >= rings) setTaxonomy('perfect');
        else if (h >= 2) setTaxonomy('near-miss');
        else setTaxonomy('fractal');
      }
    };
    return () => { workerRef.current?.terminate(); workerRef.current = null; };
  }, []);

  useEffect(() => {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const resize = () => { if (canvas) { canvas.width = window.innerWidth; canvas.height = window.innerHeight; } };
    resize();
    window.addEventListener('resize', resize);
    let alive = true;
    const SUB_COLORS = ['#00dcff', '#00ff88', '#ffcc00', '#cc88ff'];

    function drawPoly(ctx: CanvasRenderingContext2D, verts: Vertex[], sc: number, ox: number, oy: number, lat: string) {
      if (verts.length < 3) return;
      ctx.beginPath();
      const p0 = projectToScreen(verts[0].coords, sc, ox, oy, lat);
      ctx.moveTo(p0.x, p0.y);
      for (let i = 1; i < verts.length; i++) {
        const p = projectToScreen(verts[i].coords, sc, ox, oy, lat);
        ctx.lineTo(p.x, p.y);
      }
      ctx.closePath();
    }

    const draw = () => {
      if (!alive || !canvas) return;
      const ctx = canvas.getContext('2d');
      if (!ctx) return;
      const { width: w, height: h } = canvas;
      ctx.fillStyle = '#050510';
      ctx.fillRect(0, 0, w, h);
      drawGrid(ctx, w, h, latRef.current);

      const sc  = scaleRef.current;
      const lat = latRef.current;

      // Subdivision preview mode (shown before SA starts)
      const subdiv = subdivRef.current;
      if (subdiv && subdiv.outer.length > 0) {
        // Centre on the outer M=2 boundary
        const c = screenCentroid(subdiv.outer, sc, lat);
        const ox = w / 2 - c.x;
        const oy = h / 2 - c.y;

        // Draw 4 sub-tiles with distinct colors
        subdiv.tiles.forEach((tile, i) => {
          drawPoly(ctx, tile, sc, ox, oy, lat);
          ctx.fillStyle = SUB_COLORS[i % SUB_COLORS.length] + 'cc';
          ctx.fill();
          ctx.strokeStyle = '#00000066';
          ctx.lineWidth = 1.5;
          ctx.stroke();
        });

        // Draw outer M=2 boundary as white outline on top
        drawPoly(ctx, subdiv.outer, sc, ox, oy, lat);
        ctx.strokeStyle = 'rgba(255,255,255,0.7)';
        ctx.lineWidth = 2.5;
        ctx.stroke();
      } else {
        // SA running mode — use renderGeometricWorkspace as before
        const shape = shapeRef.current;
        if (shape.length > 0) {
          const c = screenCentroid(shape, sc, lat);
          renderGeometricWorkspace(ctx, shape, ringsRef.current, sc, w / 2 - c.x, h / 2 - c.y, lat);
        }
      }

      rafRef.current = requestAnimationFrame(draw);
    };
    rafRef.current = requestAnimationFrame(draw);
    return () => { alive = false; cancelAnimationFrame(rafRef.current); window.removeEventListener('resize', resize); };
  }, []);

  useEffect(() => { latRef.current = latticeId; },   [latticeId]);
  useEffect(() => { scaleRef.current = renderScale; }, [renderScale]);
  useEffect(() => { maxRingsRef.current = maxRings; }, [maxRings]);

  const handleStart = useCallback(() => {
    if (!workerRef.current) return;
    workerRef.current.postMessage({ type: 'START', latticeId, presetKey, temperature: initTemp, coolingRate, maxRings });
    setIsRunning(true);
    setHeeschNum(0);
  }, [latticeId, presetKey, initTemp, coolingRate, maxRings]);

  const handleStop = useCallback(() => {
    workerRef.current?.postMessage({ type: 'STOP' });
    setIsRunning(false);
  }, []);

  const handleReset = useCallback(() => {
    workerRef.current?.postMessage({ type: 'STOP' });
    setIsRunning(false);
    shapeRef.current = []; ringsRef.current = [];
    setHeeschNum(0); setTemperature(initTemp);
  }, [initTemp]);

  const handleLatticeChange = useCallback((id: string) => {
    setLatticeId(id); latRef.current = id;
    const preset = DEFAULT_PRESET[id] ?? 'sphinx';
    setPresetKey(preset);
    if (isRunning) workerRef.current?.postMessage({ type: 'SET_PARAMS', latticeId: id });
  }, [isRunning]);

  const handleCanvasClick = useCallback(() => {
    if (isRunning) handleStop(); else handleStart();
  }, [isRunning, handleStart, handleStop]);

  const handleCanvasDoubleClick = useCallback((e: React.MouseEvent) => {
    e.preventDefault();
    setShowPanel(p => !p);
  }, []);

  const handleSave = useCallback(async () => {
    const shape = shapeRef.current;
    if (!shape.length) { setSaveMsg('Nothing to save.'); return; }
    const d: Discovery = {
      id: `${Date.now()}-${Math.random().toString(36).slice(2)}`,
      shapeVerts: shape.map(v => ({ x: v.coords[0] ?? 0, y: v.coords[1] ?? 0 })),
      heeschNumber: heeschNum,
      taxonomy,
      timestamp: Date.now(),
      latticeId,
    };
    try {
      await saveDiscovery(d);
      setDiscoveries(await getAllDiscoveries());
      setSaveMsg('Saved!');
      setTimeout(() => setSaveMsg(''), 2000);
    } catch { setSaveMsg('Save failed.'); }
  }, [heeschNum, taxonomy, latticeId]);

  const handleDelete = useCallback(async (id: string) => {
    await deleteDiscovery(id);
    setDiscoveries(await getAllDiscoveries());
  }, []);

  const latticeColor = LATTICE_OPTIONS.find(l => l.id === latticeId)?.color ?? '#00dcff';
  const tColor = TAXONOMY_COLORS[taxonomy];
  const panelRight = showPanel ? 0 : -640;

  return (
    <div style={{ width: '100vw', height: '100vh', background: '#050510', overflow: 'hidden', position: 'relative' }}>
      <canvas
        ref={canvasRef}
        style={{ position: 'absolute', inset: 0, cursor: 'crosshair' }}
        onClick={handleCanvasClick}
        onDoubleClick={handleCanvasDoubleClick}
        data-testid="canvas-main"
      />

      <Link href="/">
        <Button size="icon" variant="ghost"
          style={{ position: 'absolute', top: 12, left: 12, color: '#aaa', zIndex: 10 }}
          data-testid="button-home">
          <Home size={18} />
        </Button>
      </Link>

      {gpuAvailable && (
        <div style={{ position: 'absolute', top: 16, left: 52, display: 'flex', alignItems: 'center', gap: 4,
          color: '#00ff88', fontSize: 10, fontFamily: 'Roboto Mono, monospace', zIndex: 10 }}>
          <Zap size={11} />GPU
        </div>
      )}

      <Button size="icon" variant="ghost"
        style={{ position: 'absolute', top: 12, right: 12, color: '#aaa', zIndex: 30 }}
        onClick={() => setShowPanel(p => !p)}
        data-testid="button-panel-toggle">
        <Settings size={18} />
      </Button>

      {/* Status bar */}
      <div style={{
        position: 'absolute', bottom: 0, left: 0, right: 0, height: 36,
        background: 'rgba(5,5,16,0.9)', borderTop: '1px solid rgba(0,200,255,0.08)',
        display: 'flex', alignItems: 'center', gap: 20, paddingLeft: 20, zIndex: 10,
        fontFamily: 'Roboto Mono, monospace', fontSize: 12,
      }}>
        <span style={{ color: latticeColor }}>{LATTICE_OPTIONS.find(l => l.id === latticeId)?.label}</span>
        <span style={{ color: tColor }}>H = {heeschNum}</span>
        <span style={{ color: '#777' }}>T = {temperature.toFixed(1)}</span>
        <span style={{ color: '#777' }}>{iterPerSec.toLocaleString()} it/s</span>
        <span style={{ marginLeft: 'auto', marginRight: 16, color: tColor, fontSize: 10, textTransform: 'uppercase', fontWeight: 'bold' }}>
          {taxonomy}
        </span>
        {isRunning && <span style={{ color: '#00ff88', marginRight: 16, fontSize: 10 }}>● SEARCHING</span>}
      </div>

      {/* Hint */}
      {!isRunning && shapeRef.current.length === 0 && (
        <div style={{
          position: 'absolute', top: '50%', left: '50%', transform: 'translate(-50%,-50%)',
          color: 'rgba(0,200,255,0.25)', fontFamily: 'Inter, sans-serif', fontSize: 13,
          textAlign: 'center', pointerEvents: 'none', zIndex: 5, letterSpacing: 1,
        }}>
          Click canvas to start · Double-click for controls
        </div>
      )}

      {/* Control panel */}
      <div style={{
        position: 'absolute', top: 0, right: panelRight, bottom: 0, width: 640,
        background: 'rgba(8,8,24,0.97)', borderLeft: '1px solid rgba(0,200,255,0.12)',
        transition: 'right 0.3s ease', zIndex: 20, overflowY: 'auto',
        display: 'flex', flexDirection: 'column',
      }}>
        {/* Panel header */}
        <div style={{
          padding: '14px 20px', borderBottom: '1px solid rgba(0,200,255,0.1)',
          display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexShrink: 0,
        }}>
          <span style={{ color: '#ddd', fontFamily: 'Inter, sans-serif', fontWeight: 600, fontSize: 14 }}>
            GIFS Engine — Phase 1
          </span>
          <div style={{ display: 'flex', gap: 6 }}>
            <Button size="sm" variant="ghost" onClick={isRunning ? handleStop : handleStart}
              style={{ color: isRunning ? '#ff5555' : '#00ff88', fontSize: 11 }}
              data-testid="button-play-stop">
              {isRunning
                ? <><Square size={11} style={{ marginRight: 4 }} />Stop</>
                : <><Play size={11} style={{ marginRight: 4 }} />Start</>}
            </Button>
            <Button size="sm" variant="ghost" onClick={handleReset}
              style={{ color: '#888', fontSize: 11 }} data-testid="button-reset">
              <RotateCcw size={11} style={{ marginRight: 4 }} />Reset
            </Button>
          </div>
        </div>

        {/* Tabs */}
        <div style={{ display: 'flex', borderBottom: '1px solid rgba(0,200,255,0.08)', flexShrink: 0 }}>
          {(['controls', 'discoveries'] as const).map(t => (
            <button key={t} onClick={() => setActiveTab(t)} data-testid={`tab-${t}`} style={{
              flex: 1, padding: '9px 0', background: 'none', border: 'none', cursor: 'pointer',
              color: activeTab === t ? '#00dcff' : '#555',
              borderBottom: `2px solid ${activeTab === t ? '#00dcff' : 'transparent'}`,
              fontFamily: 'Inter, sans-serif', fontSize: 11, textTransform: 'uppercase', letterSpacing: 1,
            }}>{t}</button>
          ))}
        </div>

        {activeTab === 'controls' && (
          <div style={{ padding: 20, display: 'flex', flexDirection: 'column', gap: 18, overflowY: 'auto' }}>

            {/* Search mode */}
            <div>
              <div style={{ color: '#666', fontSize: 10, fontFamily: 'Inter, sans-serif', textTransform: 'uppercase', letterSpacing: 1, marginBottom: 8 }}>
                Search Mode
              </div>
              <div style={{ display: 'flex', gap: 8 }}>
                {(['planar', 'recursive'] as const).map(m => (
                  <button key={m} onClick={() => setSearchMode(m)} data-testid={`mode-${m}`} style={{
                    flex: 1, padding: '7px 0',
                    border: `1px solid ${searchMode === m ? '#00dcff' : 'rgba(0,200,255,0.15)'}`,
                    background: searchMode === m ? 'rgba(0,220,255,0.07)' : 'transparent',
                    color: searchMode === m ? '#00dcff' : '#555',
                    borderRadius: 4, cursor: 'pointer',
                    fontFamily: 'Inter, sans-serif', fontSize: 10, textTransform: 'uppercase', letterSpacing: 1,
                  }}>
                    {m === 'planar' ? 'Standard Planar' : 'Recursive Self-Tile'}
                  </button>
                ))}
              </div>
            </div>

            {/* Lattice */}
            <div>
              <div style={{ color: '#666', fontSize: 10, fontFamily: 'Inter, sans-serif', textTransform: 'uppercase', letterSpacing: 1, marginBottom: 8 }}>
                Lattice
              </div>
              <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 6 }}>
                {LATTICE_OPTIONS.map(l => (
                  <button key={l.id} onClick={() => handleLatticeChange(l.id)} data-testid={`lattice-${l.id}`} style={{
                    padding: '8px 10px',
                    border: `1px solid ${latticeId === l.id ? l.color : 'rgba(255,255,255,0.07)'}`,
                    background: latticeId === l.id ? `${l.color}12` : 'transparent',
                    color: latticeId === l.id ? l.color : '#555',
                    borderRadius: 4, cursor: 'pointer',
                    fontFamily: 'Inter, sans-serif', fontSize: 11, textAlign: 'left',
                  }}>{l.label}</button>
                ))}
              </div>
            </div>

            {/* Preset */}
            <div>
              <div style={{ color: '#666', fontSize: 10, fontFamily: 'Inter, sans-serif', textTransform: 'uppercase', letterSpacing: 1, marginBottom: 8 }}>
                Seed Shape
              </div>
              <div style={{ display: 'flex', flexDirection: 'column', gap: 5 }}>
                {(LATTICE_PRESETS[latticeId] ?? []).map(p => (
                  <button key={p.key} onClick={() => setPresetKey(p.key)} data-testid={`preset-${p.key}`} style={{
                    padding: '8px 12px',
                    border: `1px solid ${presetKey === p.key ? latticeColor : 'rgba(255,255,255,0.07)'}`,
                    background: presetKey === p.key ? `${latticeColor}10` : 'transparent',
                    color: presetKey === p.key ? latticeColor : '#555',
                    borderRadius: 4, cursor: 'pointer',
                    fontFamily: 'Inter, sans-serif', fontSize: 11, textAlign: 'left',
                  }}>{p.label}</button>
                ))}
              </div>
            </div>

            {/* SA params */}
            <div style={{ display: 'grid', gridTemplateColumns: '1fr 1fr', gap: 16 }}>
              {[
                { label: `Init Temp: ${initTemp}`, min: 10, max: 500, step: 10, val: initTemp, set: setInitTemp, id: 'init-temp', noWorker: true },
                { label: `Cooling: ${coolingRate.toFixed(4)}`, min: 0.990, max: 0.9999, step: 0.0001, val: coolingRate,
                  set: (v: number) => { setCoolingRate(v); workerRef.current?.postMessage({ type: 'SET_PARAMS', coolingRate: v }); }, id: 'cooling' },
                { label: `Max Rings: ${maxRings}`, min: 1, max: 6, step: 1, val: maxRings,
                  set: (v: number) => { setMaxRings(v); workerRef.current?.postMessage({ type: 'SET_PARAMS', maxRings: v }); }, id: 'max-rings' },
                { label: `Scale: ${renderScale}px`, min: 15, max: 150, step: 5, val: renderScale, set: setRenderScale, id: 'scale', noWorker: true },
              ].map(({ label, min, max, step, val, set, id }) => (
                <div key={id}>
                  <div style={{ color: '#777', fontSize: 10, fontFamily: 'Roboto Mono, monospace', marginBottom: 6 }}>{label}</div>
                  <Slider min={min} max={max} step={step} value={[val]} onValueChange={([v]) => set(v as never)}
                    className="mt-1" data-testid={`slider-${id}`} />
                </div>
              ))}
            </div>

            {/* Save */}
            <div style={{ display: 'flex', alignItems: 'center', gap: 10 }}>
              <Button size="sm" variant="outline" onClick={handleSave}
                style={{ color: '#00ff88', borderColor: 'rgba(0,255,136,0.25)' }}
                data-testid="button-save">
                <Save size={11} style={{ marginRight: 4 }} />Save Discovery
              </Button>
              {saveMsg && <span style={{ color: '#00ff88', fontSize: 11, fontFamily: 'Roboto Mono, monospace' }}>{saveMsg}</span>}
            </div>

            {/* Taxonomy card */}
            <div style={{
              padding: '12px 16px', borderRadius: 6,
              border: `1px solid ${tColor}33`, background: `${tColor}07`,
            }}>
              <div style={{ color: '#555', fontSize: 9, fontFamily: 'Roboto Mono, monospace', textTransform: 'uppercase', letterSpacing: 1, marginBottom: 4 }}>
                Classification
              </div>
              <div style={{ color: tColor, fontFamily: 'Roboto Mono, monospace', fontSize: 13, fontWeight: 'bold' }}>
                {taxonomy === 'perfect' ? 'Perfect Tiler' : taxonomy === 'near-miss' ? 'Near-Miss' : 'Heesch-0 / Fractal'}
              </div>
              <div style={{ color: '#444', fontSize: 10, marginTop: 4 }}>
                H = {heeschNum} ring{heeschNum !== 1 ? 's' : ''} · {latticeId} · {searchMode}
              </div>
            </div>

          </div>
        )}

        {activeTab === 'discoveries' && (
          <div style={{ padding: 20, overflowY: 'auto' }}>
            {discoveries.length === 0
              ? <div style={{ color: '#333', fontFamily: 'Roboto Mono, monospace', fontSize: 12, textAlign: 'center', paddingTop: 48 }}>
                  No discoveries saved yet.
                </div>
              : <div style={{ display: 'flex', flexDirection: 'column', gap: 7 }}>
                  {[...discoveries].reverse().map(d => (
                    <div key={d.id} style={{
                      padding: '10px 14px', borderRadius: 5,
                      border: `1px solid ${TAXONOMY_COLORS[d.taxonomy]}28`,
                      background: `${TAXONOMY_COLORS[d.taxonomy]}05`,
                      display: 'flex', alignItems: 'center', justifyContent: 'space-between',
                    }}>
                      <div>
                        <div style={{ color: TAXONOMY_COLORS[d.taxonomy], fontSize: 10, fontFamily: 'Roboto Mono, monospace', textTransform: 'uppercase' }}>
                          {d.taxonomy}
                        </div>
                        <div style={{ color: '#555', fontSize: 10, marginTop: 2 }}>
                          H={d.heeschNumber} · {d.latticeId} · {new Date(d.timestamp).toLocaleDateString()}
                        </div>
                      </div>
                      <Button size="icon" variant="ghost" onClick={() => handleDelete(d.id)}
                        style={{ color: '#444' }} data-testid={`button-delete-${d.id}`}>
                        <Trash2 size={12} />
                      </Button>
                    </div>
                  ))}
                </div>
            }
          </div>
        )}
      </div>
    </div>
  );
}
