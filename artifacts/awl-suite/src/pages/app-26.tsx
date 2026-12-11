import { useRef, useState, useEffect, useCallback } from 'react';
import { saveCanvasAs } from '@/lib/saveWithWatermark';
import { Link } from 'wouter';
import { Home, RotateCcw, Download, Star, Trash2, ChevronRight, Clipboard } from 'lucide-react';
import './app26/lattices/allLattices';
import { getLattice, getAllLattices } from './app26/lattices/index';
import { initGeometry, disposeGeometry, renderPoly, renderPolyThumbnail, type Vertex } from './app26/geometry';
import {
  GRID_RESOLUTION_FACTORS,
  type GridResolution,
  type Placement,
} from './app26/engine/types';
import { buildFractalLevel, computeFillTransform, MAX_FRACTAL_DEPTH, MAX_FRACTAL_POLYS } from './app26/engine/fractalSubdivide';

// ---------------------------------------------------------------------------
// Constants
// ---------------------------------------------------------------------------
const SCALE = 64;
const HOF_MAX = 20;
const HOF_KEY = (id: string) => `ratioHunter:hof:${id}`;

const GRID_COLORS = [
  'rgba(0,220,230,0.50)',
  'rgba(0,255,210,0.42)',
  'rgba(40,250,255,0.46)',
  'rgba(0,200,255,0.44)',
  'rgba(100,255,245,0.38)',
];

// Distinct hue palette for child polygons
const CHILD_COLORS = [
  { fill: 'rgba(239,68,68,0.20)',   stroke: 'rgba(248,113,113,0.9)'  },
  { fill: 'rgba(34,197,94,0.20)',   stroke: 'rgba(74,222,128,0.9)'   },
  { fill: 'rgba(59,130,246,0.20)',  stroke: 'rgba(96,165,250,0.9)'   },
  { fill: 'rgba(234,179,8,0.20)',   stroke: 'rgba(250,204,21,0.9)'   },
  { fill: 'rgba(168,85,247,0.20)',  stroke: 'rgba(192,132,252,0.9)'  },
  { fill: 'rgba(249,115,22,0.20)',  stroke: 'rgba(251,146,60,0.9)'   },
  { fill: 'rgba(236,72,153,0.20)',  stroke: 'rgba(244,114,182,0.9)'  },
  { fill: 'rgba(20,184,166,0.20)',  stroke: 'rgba(45,212,191,0.9)'   },
];

const GRID_RESOLUTION_OPTIONS: readonly { value: GridResolution; label: string }[] = [
  { value: 'coarse', label: 'Coarse · 2× spacing' },
  { value: 'medium', label: 'Medium · Twin Peaks reference' },
  { value: 'fine', label: 'Fine · ½ spacing' },
];

// ---------------------------------------------------------------------------
// Types
// ---------------------------------------------------------------------------
type VerifyStatus = 'idle' | 'searching' | 'trying' | 'found' | 'not-found';
type CramStatus = 'idle' | 'running' | 'done';
interface HofEntry { id: string; verts: Vertex[]; childrenVerts?: Vertex[][]; placements?: Placement[]; childScale?: number; score: number; latticeId: string; timestamp: number; cram?: boolean; partial?: boolean; targetChildN?: number; }
interface Discovery { shape: Vertex[]; childrenVerts: Vertex[][]; childN: number; placements?: Placement[]; childScale: number; partial?: boolean; targetChildN?: number; }
interface CramResult { count: number; topScale: number; mode: 'best' | 'hier'; childrenVerts: Vertex[][]; placements: Placement[]; }

// ---------------------------------------------------------------------------
// Pentagrid renderer
// ---------------------------------------------------------------------------
function drawLatticeGrid(
  ctx: CanvasRenderingContext2D,
  w: number, h: number, scale: number,
  angles: number[],
  gridSpacing = 1.0,
) {
  const cx = w / 2, cy = h / 2;
  const halfDiag = Math.sqrt(w * w + h * h) / 2;
  const spacing = scale * gridSpacing;
  const lineRange = Math.ceil(halfDiag / spacing) + 2;
  ctx.save();
  for (let fi = 0; fi < angles.length; fi++) {
    const deg = angles[fi];
    const theta = deg * Math.PI / 180;
    const cos = Math.cos(theta), sin = Math.sin(theta);
    const dx = -sin, dy = cos;
    ctx.strokeStyle = GRID_COLORS[fi % GRID_COLORS.length];
    ctx.lineWidth = 1.1;
    ctx.beginPath();
    for (let n = -lineRange; n <= lineRange; n++) {
      const fx = cx + n * spacing * cos, fy = cy + n * spacing * sin;
      ctx.moveTo(fx - dx * halfDiag, fy - dy * halfDiag);
      ctx.lineTo(fx + dx * halfDiag, fy + dy * halfDiag);
    }
    ctx.stroke();
  }
  ctx.restore();
}

// ---------------------------------------------------------------------------
// Hall of Fame persistence
// ---------------------------------------------------------------------------
function loadHof(latticeId: string): HofEntry[] {
  try {
    const raw = localStorage.getItem(HOF_KEY(latticeId));
    if (!raw) return [];
    return JSON.parse(raw) as HofEntry[];
  } catch { return []; }
}

function saveHof(latticeId: string, entries: HofEntry[]): void {
  try { localStorage.setItem(HOF_KEY(latticeId), JSON.stringify(entries)); } catch { /* quota */ }
}

function addHofEntry(latticeId: string, entry: HofEntry, current: HofEntry[]): HofEntry[] {
  const updated = [entry, ...current.filter(e => e.id !== entry.id)]
    .sort((a, b) => b.score - a.score)
    .slice(0, HOF_MAX);
  saveHof(latticeId, updated);
  return updated;
}

// ---------------------------------------------------------------------------
// Hall of Fame thumbnail component
// ---------------------------------------------------------------------------
function HofThumb({ entry, onDelete, onLoad }: { entry: HofEntry; onDelete: () => void; onLoad: () => void }) {
  const ref = useRef<HTMLCanvasElement>(null);
  const W = 72, H = 72;

  useEffect(() => {
    const c = ref.current;
    if (!c) return;
    const ctx = c.getContext('2d');
    if (!ctx) return;
    ctx.fillStyle = '#05050d';
    ctx.fillRect(0, 0, W, H);
    renderPolyThumbnail(ctx, entry.verts, 0, 0, W, H, {
      fillColor: 'rgba(100,90,230,0.22)',
      strokeColor: 'rgba(180,175,255,0.9)',
      strokeWidth: 1.5,
    });
    // Also draw children if saved
    if (entry.childrenVerts && entry.childrenVerts.length > 0) {
      for (let i = 0; i < entry.childrenVerts.length; i++) {
        const col = CHILD_COLORS[i % CHILD_COLORS.length];
        renderPolyThumbnail(ctx, entry.childrenVerts[i], 0, 0, W, H, {
          fillColor: col.fill,
          strokeColor: col.stroke,
          strokeWidth: 1,
        });
      }
    }
  }, [entry.verts, entry.childrenVerts]);

  const ts = new Date(entry.timestamp).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' });

  return (
    <div data-testid={`hof-entry-${entry.id}`}
      onClick={onLoad}
      title="Click to restore on canvas"
      style={{ position: 'relative', border: '1px solid rgba(0,220,230,0.22)', borderRadius: 6, overflow: 'hidden', flexShrink: 0, cursor: 'pointer' }}>
      <canvas ref={ref} width={W} height={H} style={{ display: 'block' }} />
      <div style={{ position: 'absolute', bottom: 2, left: 3, fontSize: 9, color: '#22d3ee', fontFamily: 'monospace', lineHeight: 1.3 }}>
        <div style={{ color: 'rgba(0,200,220,0.5)' }}>{ts}</div>
        {entry.cram && (
          <div style={{ color: '#fbbf24', fontSize: 8, letterSpacing: '0.04em' }}>CRAM</div>
        )}
        {entry.partial && (
          <div style={{ color: '#fb923c', fontSize: 8, letterSpacing: '0.04em' }}>
            NEAR {entry.childrenVerts?.length ?? 0}/{entry.targetChildN ?? '?'}
          </div>
        )}
      </div>
      <button data-testid={`button-delete-hof-${entry.id}`}
        onClick={e => { e.stopPropagation(); onDelete(); }}
        title="Remove"
        style={{ position: 'absolute', top: 3, right: 3, background: 'rgba(0,0,0,0.6)', border: 'none', color: '#f87171', cursor: 'pointer', padding: '1px 4px', borderRadius: 3, fontSize: 11, lineHeight: 1 }}>
        ×
      </button>
    </div>
  );
}

// ---------------------------------------------------------------------------
// Ratio Dial — lattice selector
// ---------------------------------------------------------------------------
function RatioDial({ currentId, onChange }: { currentId: string; onChange: (id: string) => void }) {
  const lattices = getAllLattices();
  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
      <div style={{ fontSize: 10, letterSpacing: '0.1em', color: 'rgba(0,210,230,0.55)', marginBottom: 2 }}>LATTICE</div>
      {lattices.map(l => (
        <button key={l.id}
          data-testid={`button-lattice-${l.id}`}
          onClick={() => l.implemented && onChange(l.id)}
          title={l.description}
          style={{
            display: 'flex', alignItems: 'center', gap: 8,
            background: currentId === l.id ? 'rgba(0,210,230,0.12)' : 'none',
            border: currentId === l.id ? '1px solid rgba(0,210,230,0.35)' : '1px solid rgba(0,210,230,0.08)',
            borderRadius: 5, padding: '5px 8px', cursor: l.implemented ? 'pointer' : 'default',
            color: currentId === l.id ? '#a5f3fc' : (l.implemented ? '#4b6575' : '#283844'),
            fontFamily: 'monospace', fontSize: 11, textAlign: 'left',
          }}>
          <span style={{ minWidth: 28, color: currentId === l.id ? '#22d3ee' : (l.implemented ? '#4b8f9a' : '#283844'), fontSize: 14, fontWeight: 'bold' }}>
            {l.label.split(' ')[0].replace(/[^φδρA-Z△□]/g, '')}
          </span>
          <span style={{ flex: 1 }}>{l.label}</span>
          {!l.implemented && <span style={{ fontSize: 9, color: '#283844' }}>Phase 2</span>}
          {currentId === l.id && <ChevronRight size={10} />}
        </button>
      ))}
    </div>
  );
}

// ---------------------------------------------------------------------------
// Main component
// ---------------------------------------------------------------------------
export default function App26() {
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const workerRef = useRef<Worker | null>(null);
  const cramWorkerRef = useRef<Worker | null>(null);
  const rafRef = useRef<number>(0);
  const nodesRef = useRef<Vertex[]>([]);
  const ancestorRef = useRef<Vertex[]>([]);
  const packingChildrenRef = useRef<Vertex[][] | null>(null);
  const showLatticeRef = useRef(true);
  const latticeIdRef = useRef('triangular');
  const childNRef = useRef(4);
  const allowMirroringRef = useRef(false);
  const gridResolutionRef = useRef<GridResolution>('medium');
  const verifyStartRef = useRef(0);
  const isSweepingRef = useRef(false);

  const [verifyStatus, setVerifyStatus] = useState<VerifyStatus>('idle');
  const [candidateCount, setCandidateCount] = useState(0);
  const [childN, setChildN] = useState(4);
  const [allowMirroring, setAllowMirroring] = useState(false);
  const [gridResolution, setGridResolution] = useState<GridResolution>('medium');
  const [sweepN, setSweepN] = useState<number | null>(null);
  const [sweptNoResult, setSweptNoResult] = useState(false);
  const [elapsedSec, setElapsedSec] = useState(0);
  const [showLattice, setShowLattice] = useState(true);
  const [latticeId, setLatticeId] = useState('triangular');
  const [hof, setHof] = useState<HofEntry[]>(() => loadHof('triangular'));
  const [discovery, setDiscovery] = useState<Discovery | null>(null);
  const discoveryRef = useRef<Discovery | null>(null);
  const [showDiscoveryModal, setShowDiscoveryModal] = useState(false);

  const [fractalDepth, setFractalDepth] = useState(1);
  const fractalDepthRef = useRef(1);
  const [fillField, setFillField] = useState(false);
  const fillFieldRef = useRef(false);
  const fractalPolysRef = useRef<Vertex[][] | null>(null);
  const [reVerifying, setReVerifying] = useState(false);

  const [cramStatus, setCramStatus] = useState<CramStatus>('idle');
  const [cramResult, setCramResult] = useState<CramResult | null>(null);
  const reVerifyingCountRef = useRef(0);

  const drawModeActiveRef = useRef(false);
  const drawnVertsRef = useRef<Vertex[]>([]);
  const hoverNodeRef = useRef<Vertex | null>(null);
  const [drawModeActive, setDrawModeActive] = useState(false);
  const [drawnVerts, setDrawnVerts] = useState<Vertex[]>([]);

  const animTimerRef = useRef<ReturnType<typeof setTimeout> | null>(null);
  const lastChildAddedAtRef = useRef<number>(0);

  const [hiRes, setHiRes] = useState(() => window.devicePixelRatio > 1);
  const dprRef = useRef(window.devicePixelRatio > 1 ? window.devicePixelRatio : 1);

  useEffect(() => { showLatticeRef.current = showLattice; }, [showLattice]);
  useEffect(() => { allowMirroringRef.current = allowMirroring; }, [allowMirroring]);
  useEffect(() => { gridResolutionRef.current = gridResolution; }, [gridResolution]);
  useEffect(() => { discoveryRef.current = discovery; }, [discovery]);
  useEffect(() => { fractalDepthRef.current = fractalDepth; }, [fractalDepth]);
  useEffect(() => { fillFieldRef.current = fillField; }, [fillField]);
  useEffect(() => {
    dprRef.current = hiRes ? window.devicePixelRatio : 1;
    const canvas = canvasRef.current;
    if (!canvas) return;
    // Only resize the physical pixel buffer and restart the draw loop.
    // buildConfig is intentionally skipped: logical dimensions are unchanged
    // (canvas CSS display size stays the same), so grid nodes stay valid and
    // the user's current ancestor/discovery geometry is preserved.
    sizeCanvas(canvas);
    startLoop(canvas);
  }, [hiRes]); // eslint-disable-line react-hooks/exhaustive-deps

  // Recompute cached fractal polygons whenever discovery or depth changes.
  // depth=0 → [parent shape] (works even without placements)
  // depth=1 → null, render loop uses packingChildrenRef (animation-compatible)
  // depth≥2 → buildFractalLevel result (requires placements)
  useEffect(() => {
    const disc = discovery;
    const depth = fractalDepth;
    if (depth === 0) {
      fractalPolysRef.current = disc ? [disc.shape] : null;
      return;
    }
    if (!disc || !disc.placements || disc.placements.length === 0 || depth === 1) {
      fractalPolysRef.current = null;
      return;
    }
    fractalPolysRef.current = buildFractalLevel(disc.shape, disc.placements, disc.childScale, depth);
  }, [discovery, fractalDepth]);

  // ---------------------------------------------------------------------------
  function sizeCanvas(canvas: HTMLCanvasElement) {
    const panel = 280;
    const dpr = dprRef.current;
    const logW = Math.max(100, window.innerWidth - panel);
    const logH = window.innerHeight;
    canvas.width  = logW * dpr;
    canvas.height = logH * dpr;
    // Pin CSS display size to logical dimensions so coordinate space is explicit
    // and unambiguous regardless of DPR or parent layout behaviour.
    canvas.style.width  = logW + 'px';
    canvas.style.height = logH + 'px';
  }

  function buildConfig(canvas: HTMLCanvasElement, lid?: string) {
    const id = lid ?? latticeIdRef.current;
    const lattice = getLattice(id);
    if (!lattice) return null;
    const dpr = dprRef.current;
    const logW = canvas.width / dpr, logH = canvas.height / dpr;
    const bounds = { width: logW, height: logH, cx: logW / 2, cy: logH / 2 };
    const nodes = lattice.generateNodes(bounds, SCALE);
    nodesRef.current = nodes;
    const unitVerts = lattice.defaultAncestor;
    const anchor = lattice.defaultAnchor;
    const ux = anchor ? anchor.x : unitVerts.reduce((s, v) => s + v.x, 0) / unitVerts.length;
    const uy = anchor ? anchor.y : unitVerts.reduce((s, v) => s + v.y, 0) / unitVerts.length;
    const ancestor: Vertex[] = unitVerts.map(v => ({
      x: bounds.cx + (v.x - ux) * SCALE,
      y: bounds.cy - (v.y - uy) * SCALE,
    }));
    ancestorRef.current = ancestor;
    return { ancestor, nodes, lattice, bounds };
  }

  // ---------------------------------------------------------------------------
  function cancelAnimTimer() {
    if (animTimerRef.current !== null) {
      clearTimeout(animTimerRef.current);
      animTimerRef.current = null;
    }
  }

  function revealChildrenStepwise(allChildren: Vertex[][]) {
    cancelAnimTimer();
    packingChildrenRef.current = [];
    let step = 0;
    function addNext() {
      if (step >= allChildren.length) return;
      packingChildrenRef.current = allChildren.slice(0, step + 1);
      lastChildAddedAtRef.current = Date.now();
      step++;
      if (step < allChildren.length) {
        animTimerRef.current = setTimeout(addNext, 700);
      }
    }
    addNext();
  }

  /** Like revealChildrenStepwise but keeps `existing` immediately visible and
   *  only animates the `newOnes` being added on top. */
  function revealChildrenFrom(existing: Vertex[][], newOnes: Vertex[][]) {
    if (newOnes.length === 0) {
      packingChildrenRef.current = [...existing];
      return;
    }
    cancelAnimTimer();
    packingChildrenRef.current = [...existing];
    let step = 0;
    function addNext() {
      if (step >= newOnes.length) return;
      packingChildrenRef.current = [...existing, ...newOnes.slice(0, step + 1)];
      lastChildAddedAtRef.current = Date.now();
      step++;
      if (step < newOnes.length) {
        animTimerRef.current = setTimeout(addNext, 700);
      }
    }
    addNext();
  }

  /** Keep the deepest partial solution visible as an inspectable near miss. */
  function revealPartialStepwise(partial: Vertex[][]) {
    if (partial.length === 0) {
      setVerifyStatus('not-found');
      return;
    }
    cancelAnimTimer();
    // Search attempts are streamed live from the worker; leave the best one
    // visible immediately instead of adding an artificial slow reveal.
    packingChildrenRef.current = partial;
    lastChildAddedAtRef.current = Date.now();
    setVerifyStatus('not-found');
  }

  // ---------------------------------------------------------------------------
  // Promisified single-N worker call used by the sweep.
  // Resolves when the worker responds OR after an 8 s safety timeout.
  // Also resolves immediately if isSweepingRef is cleared (cancellation).
  // ---------------------------------------------------------------------------
  function runSingleVerifyPromise(
    canvas: HTMLCanvasElement,
    n: number,
  ): Promise<{ found: boolean; childrenVerts?: Vertex[][]; placements?: Placement[]; bestPartial?: Vertex[][]; bestPartialPlacements?: Placement[] }> {
    return new Promise((resolve) => {
      let settled = false;
      const settle = (result: { found: boolean; childrenVerts?: Vertex[][]; placements?: Placement[]; bestPartial?: Vertex[][]; bestPartialPlacements?: Placement[] }) => {
        if (settled) return;
        settled = true;
        clearTimeout(safetyTimer);
        clearInterval(cancelPoll);
        resolve(result);
      };

      const id = latticeIdRef.current;
      const childScale = 1 / Math.sqrt(n);
      const dpr = dprRef.current;
      const logW = canvas.width / dpr, logH = canvas.height / dpr;
      const bounds = { cx: logW / 2, cy: logH / 2, width: logW, height: logH };
      const ancestor = ancestorRef.current;

      const worker = new Worker(
        new URL('./app26/ratioHunterWorker.ts', import.meta.url),
        { type: 'module' },
      );
      workerRef.current = worker;

      worker.postMessage({
        type: 'verify',
        parent: ancestor,
        latticeId: id,
        childN: n,
        childScale,
        bounds,
        parentScale: SCALE,
        allowMirroring: allowMirroringRef.current,
        gridResolution: gridResolutionRef.current,
      });

      worker.addEventListener('message', (e: MessageEvent) => {
        const msg = e.data;
        if (msg.type === 'liveAttempt') {
          packingChildrenRef.current = msg.childrenVerts;
          setVerifyStatus('trying');
          setCandidateCount(msg.attemptCount ?? 0);
        } else if (msg.type === 'progress') {
          setCandidateCount(msg.candidateCount);
        } else if (msg.type === 'verifyResult') {
          worker.terminate();
          settle({
            found: msg.found,
            childrenVerts: msg.found ? msg.childrenVerts : undefined,
            placements: msg.found ? msg.placements : undefined,
            bestPartial: !msg.found ? msg.bestPartial : undefined,
            bestPartialPlacements: !msg.found ? msg.bestPartialPlacements : undefined,
          });
        } else if (msg.type === 'error') {
          worker.terminate();
          settle({ found: false });
        }
      });

      // Safety timeout — silently skip this N after 8 s
      const safetyTimer = setTimeout(() => {
        worker.terminate();
        settle({ found: false });
      }, 8000);

      // Cancellation poll — detect isSweepingRef cleared within ~100 ms
      const cancelPoll = setInterval(() => {
        if (!isSweepingRef.current) {
          worker.terminate();
          settle({ found: false });
        }
      }, 100);
    });
  }

  // ---------------------------------------------------------------------------
  // Auto-sweep N=2..20: races through each N as fast as the worker responds,
  // with an 8 s safety cap per N. The worker streams live placement attempts.
  // ---------------------------------------------------------------------------
  async function runSweep() {
    const canvas = canvasRef.current;
    if (!canvas) return;

    // Cancel any ongoing search
    cancelAnimTimer();
    workerRef.current?.terminate();
    workerRef.current = null;
    packingChildrenRef.current = null;
    setDiscovery(null);
    setSweptNoResult(false);
    setSweepN(null);

    // Preserve the drawn shape (mirrors verify() semantics)
    const customAnc = ancestorRef.current.length > 0 ? ancestorRef.current : undefined;
    const cfg = buildConfig(canvas, latticeIdRef.current);
    if (!cfg) return;
    // buildConfig resets ancestorRef to the lattice default — restore custom shape if present
    if (customAnc) ancestorRef.current = customAnc;

    isSweepingRef.current = true;
    setVerifyStatus('searching');
    setCandidateCount(0);
    verifyStartRef.current = Date.now();

    // Track the richest partial seen across all N attempts (most children placed)
    let bestSweepPartial: { childrenVerts: Vertex[][]; placements: Placement[]; n: number } | null = null;

    for (let n = 2; n <= 20; n++) {
      if (!isSweepingRef.current) break;

      childNRef.current = n;
      setChildN(n);
      setSweepN(n);
      setCandidateCount(0);
      packingChildrenRef.current = [];

      const result = await runSingleVerifyPromise(canvas, n);

      if (!isSweepingRef.current) break; // cancelled mid-wait

      if (result.found && result.childrenVerts) {
        isSweepingRef.current = false;
        setSweepN(null);
        setElapsedSec(Math.round((Date.now() - verifyStartRef.current) / 1000));
        setVerifyStatus('found');
        setDiscovery({ shape: ancestorRef.current, childrenVerts: result.childrenVerts, childN: n, placements: result.placements, childScale: 1 / Math.sqrt(n) });
        setFractalDepth(1);
        setShowDiscoveryModal(true);
        packingChildrenRef.current = result.childrenVerts;
        lastChildAddedAtRef.current = Date.now();
        return;
      }

      // Keep the partial with the most children placed across all N attempts
      const partial = result.bestPartial ?? [];
      if (partial.length > 0 && (!bestSweepPartial || partial.length > bestSweepPartial.childrenVerts.length)) {
        bestSweepPartial = { childrenVerts: partial, placements: result.bestPartialPlacements ?? [], n };
      }
    }

    // Sweep finished with nothing found (or was cancelled)
    if (isSweepingRef.current) {
      isSweepingRef.current = false;
      setSweepN(null);
      setSweptNoResult(true);
      setElapsedSec(Math.round((Date.now() - verifyStartRef.current) / 1000));
      setVerifyStatus('not-found');
      // Set partial discovery so DRAW/depth controls work even after a sweep miss.
      // Also populate packingChildrenRef so depth 1 immediately shows children.
      if (bestSweepPartial && bestSweepPartial.childrenVerts.length > 0) {
        packingChildrenRef.current = bestSweepPartial.childrenVerts;
        setDiscovery({
          shape: ancestorRef.current,
          childrenVerts: bestSweepPartial.childrenVerts,
          childN: bestSweepPartial.childrenVerts.length,
          placements: bestSweepPartial.placements.length > 0 ? bestSweepPartial.placements : undefined,
          childScale: 1 / Math.sqrt(bestSweepPartial.n),
          partial: true,
          targetChildN: bestSweepPartial.n,
        });
        setFractalDepth(1);
      }
    } else {
      setSweepN(null);
    }
  }

  // ---------------------------------------------------------------------------
  // CRAM — greedy multi-scale packing
  // ---------------------------------------------------------------------------
  function runCram(mode: 'best' | 'hier' = 'best', opts?: { shuffle?: boolean; continueFrom?: Vertex[][] }) {
    const canvas = canvasRef.current;
    if (!canvas) return;

    // Capture any pieces already on screen before touching anything.
    // continueFrom: fill gaps in an existing result (keeps those pieces as obstacles).
    // Hier: add smaller pieces on top of whatever is already shown.
    // Best: fresh start.
    const existingVerts: Vertex[][] =
      opts?.continueFrom
        ? opts.continueFrom.slice()
        : mode === 'hier'
          ? (packingChildrenRef.current ?? []).slice()
          : [];

    // Stop any running Verify/Sweep/Cram
    isSweepingRef.current = false;
    workerRef.current?.terminate();
    workerRef.current = null;
    cramWorkerRef.current?.terminate();
    cramWorkerRef.current = null;
    setSweepN(null);
    setVerifyStatus('idle');

    cancelAnimTimer();

    if (mode === 'best') {
      // Fresh start for Best — clear everything
      packingChildrenRef.current = null;
      setDiscovery(null);
    }
    // Hier keeps packingChildrenRef as-is so the canvas stays populated
    // while the worker finds new (smaller) pieces to add.

    setCramResult(null);
    setCramStatus('running');
    verifyStartRef.current = Date.now();

    const dpr = dprRef.current;
    const logW = canvas.width / dpr, logH = canvas.height / dpr;
    const bounds = { cx: logW / 2, cy: logH / 2, width: logW, height: logH };

    const worker = new Worker(
      new URL('./app26/cramWorker.ts', import.meta.url),
      { type: 'module' },
    );
    cramWorkerRef.current = worker;

    worker.postMessage({
      type: 'cram',
      parent: ancestorRef.current,
      latticeId: latticeIdRef.current,
      bounds,
      parentScale: SCALE,
      mode,
      existingObstacles: existingVerts,
      shuffle: opts?.shuffle ?? false,
    });

    worker.addEventListener('message', (e: MessageEvent) => {
      const msg = e.data;
      if (msg.type === 'cramResult') {
        cramWorkerRef.current = null;
        // Worker returns only the NEW pieces; merge with whatever was already shown.
        const allVerts: Vertex[][] = [...existingVerts, ...msg.childrenVerts];
        const result: CramResult = {
          count: allVerts.length,
          topScale: msg.topScale,
          mode: msg.mode,
          childrenVerts: allVerts,
          placements: msg.placements,
        };
        setCramResult(result);
        setCramStatus('done');
        setElapsedSec(Math.round((Date.now() - verifyStartRef.current) / 1000));

        if (msg.mode === 'hier') {
          // Keep existing pieces visible; animate only the new additions
          revealChildrenFrom(existingVerts, msg.childrenVerts);
        } else {
          if (msg.count > 0) revealChildrenStepwise(msg.childrenVerts);
          // Enable fractal depth for Best results (all pieces share one scale)
          if (msg.count > 0) {
            setDiscovery({
              shape: ancestorRef.current,
              childrenVerts: msg.childrenVerts,
              childN: msg.count,
              placements: msg.placements,
              childScale: msg.topScale,
            });
            setFractalDepth(1);
          }
        }
      } else if (msg.type === 'error') {
        cramWorkerRef.current = null;
        setCramStatus('idle');
      }
    });
  }

  function saveCramResult() {
    if (!cramResult) return;
    const entry: HofEntry = {
      id: `cram-${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      verts: ancestorRef.current,
      childrenVerts: cramResult.childrenVerts,
      placements: cramResult.placements,
      childScale: cramResult.topScale,
      score: 0.5,
      latticeId,
      timestamp: Date.now(),
      cram: true,
    };
    setHof(prev => addHofEntry(latticeId, entry, prev));
  }

  // ---------------------------------------------------------------------------
  // cancelSearch — kill switch for both Verify and Sweep
  // ---------------------------------------------------------------------------
  function cancelSearch() {
    isSweepingRef.current = false;      // stops sweep loop
    workerRef.current?.terminate();     // kills verify worker immediately
    workerRef.current = null;
    cramWorkerRef.current?.terminate(); // kills cram worker immediately
    cramWorkerRef.current = null;
    setSweepN(null);
    setVerifyStatus('idle');
    setCramStatus('idle');
  }

  const runVerify = useCallback((canvas: HTMLCanvasElement, lid?: string, customAncestor?: Vertex[]) => {
    // Cancel any in-progress sweep / cram before starting a single-N search
    isSweepingRef.current = false;
    setSweepN(null);
    setSweptNoResult(false);
    cancelAnimTimer();
    workerRef.current?.terminate();
    workerRef.current = null;
    cramWorkerRef.current?.terminate();
    cramWorkerRef.current = null;
    packingChildrenRef.current = null;
    setDiscovery(null);
    setCramResult(null);
    setCramStatus('idle');
    setVerifyStatus('searching');
    setCandidateCount(0);
    verifyStartRef.current = Date.now();

    const id = lid ?? latticeIdRef.current;
    const cfg = buildConfig(canvas, id);
    if (!cfg) { setVerifyStatus('idle'); return; }

    const ancestor = customAncestor ?? cfg.ancestor;
    ancestorRef.current = ancestor;

    const n = childNRef.current;
    const childScale = 1 / Math.sqrt(n);
    const dprV = dprRef.current;
    const logWV = canvas.width / dprV, logHV = canvas.height / dprV;
    const bounds = { cx: logWV / 2, cy: logHV / 2, width: logWV, height: logHV };

    const worker = new Worker(
      new URL('./app26/ratioHunterWorker.ts', import.meta.url),
      { type: 'module' },
    );
    workerRef.current = worker;

    worker.postMessage({
      type: 'verify',
      parent: ancestor,
      latticeId: id,
      childN: n,
      childScale,
      bounds,
      parentScale: SCALE,
      allowMirroring: allowMirroringRef.current,
      gridResolution: gridResolutionRef.current,
    });

    worker.addEventListener('message', (e: MessageEvent) => {
      const msg = e.data;
      if (msg.type === 'liveAttempt') {
        packingChildrenRef.current = msg.childrenVerts;
        setVerifyStatus('trying');
        setCandidateCount(msg.attemptCount ?? 0);
      } else if (msg.type === 'progress') {
        setCandidateCount(msg.candidateCount);
        setElapsedSec(Math.round((Date.now() - verifyStartRef.current) / 1000));
      } else if (msg.type === 'verifyResult') {
        const elapsed = Math.round((Date.now() - verifyStartRef.current) / 1000);
        setElapsedSec(elapsed);
        if (msg.found && msg.childrenVerts) {
          packingChildrenRef.current = msg.childrenVerts;
          lastChildAddedAtRef.current = Date.now();
          setVerifyStatus('found');
          setDiscovery({ shape: ancestor, childrenVerts: msg.childrenVerts, childN: n, placements: msg.placements, childScale: 1 / Math.sqrt(n) });
          setFractalDepth(1);
          setShowDiscoveryModal(true);
        } else {
          // Show the deepest partial attempt before reporting failure.
          // Set discovery with both the partial childrenVerts AND their placements
          // so depth 0/1/2+ all work — buildFractalLevel just uses however many
          // transforms are available, leaving gaps where missing children would be.
          const partial: Vertex[][] = msg.bestPartial ?? [];
          const partialPlacements: Placement[] = msg.bestPartialPlacements ?? [];
          if (partial.length > 0) {
            setDiscovery({
              shape: ancestor,
              childrenVerts: partial,
              childN: partial.length,
              placements: partialPlacements.length > 0 ? partialPlacements : undefined,
              childScale: 1 / Math.sqrt(n),
              partial: true,
              targetChildN: n,
            });
            setFractalDepth(1);
          }
          revealPartialStepwise(partial);
        }
        workerRef.current?.terminate();
        workerRef.current = null;
      } else if (msg.type === 'error') {
        console.error('[RatioHunter] worker error:', msg.message);
        setVerifyStatus('not-found');
        workerRef.current?.terminate();
        workerRef.current = null;
      }
    });
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  // ---------------------------------------------------------------------------
  function startLoop(canvas: HTMLCanvasElement) {
    const ctx = canvas.getContext('2d')!;
    function frame() {
      const dpr = dprRef.current;
      const logW = canvas.width / dpr;
      const logH = canvas.height / dpr;
      ctx.setTransform(dpr, 0, 0, dpr, 0, 0);
      ctx.fillStyle = '#05050d';
      ctx.fillRect(0, 0, logW, logH);

      const doFill = fillFieldRef.current;

      if (showLatticeRef.current && !doFill) {
        const lat = getLattice(latticeIdRef.current);
        const angles = lat?.gridAngles ?? [0, 36, 72, 108, 144];
        const gs = lat?.gridSpacing ?? 1.0;
        const placementScale = SCALE / Math.sqrt(childNRef.current);
        drawLatticeGrid(ctx, logW, logH, placementScale, angles, gs * GRID_RESOLUTION_FACTORS[gridResolutionRef.current]);
      }

      const anc = ancestorRef.current;

      // Determine which polygon set to render:
      // fractalPolysRef is non-null for depth=0 ([parent]) or depth>=2 (N^d polys)
      // null for depth=1 → fall through to packingChildrenRef (animation-compatible)
      const fractalPolys = fractalPolysRef.current;
      const displayPolys: Vertex[][] | null = fractalPolys !== null
        ? fractalPolys
        : packingChildrenRef.current;

      // Compute fill-the-field viewport transform when active
      let fillTransform: { scale: number; tx: number; ty: number } | null = null;
      if (doFill) {
        const bboxSrc = (displayPolys && displayPolys.length > 0) ? displayPolys
          : (anc.length > 0 ? [anc] : []);
        if (bboxSrc.length > 0) {
          fillTransform = computeFillTransform(bboxSrc, logW, logH, 0.04);
        }
      }

      if (fillTransform) {
        ctx.save();
        // Compose fill transform on top of the active DPR matrix via ctx.transform
        ctx.transform(fillTransform.scale, 0, 0, fillTransform.scale, fillTransform.tx, fillTransform.ty);
      }

      // Packing children — render BEFORE ancestor so outline overlaps children
      const fractalMode = fractalPolys !== null;
      if (displayPolys && displayPolys.length > 0) {
        if (fractalMode) {
          // Depth 0 (parent only) or depth 2+ (fractal subdivision)
          const depth = fractalDepthRef.current;
          const sw = depth <= 0 ? 1.8 : Math.max(0.4, 2 / depth);
          for (let i = 0; i < displayPolys.length; i++) {
            const col = depth <= 0
              ? { fill: 'rgba(251,191,36,0.06)', stroke: 'rgba(251,191,36,0.55)' }
              : CHILD_COLORS[i % CHILD_COLORS.length];
            renderPoly(ctx, displayPolys[i], { fillColor: col.fill, strokeColor: col.stroke, strokeWidth: sw });
          }
          // Parent outline on top (skip at depth 0 — it IS the parent)
          if (depth > 0 && anc.length > 0 && !doFill) {
            renderPoly(ctx, anc, { fillColor: 'transparent', strokeColor: 'rgba(255,255,255,0.40)', strokeWidth: 1.2 });
          }
        } else {
          // Depth 1 — standard animated reveal path
          const flashAge = Date.now() - lastChildAddedAtRef.current;
          const flashIdx = displayPolys.length - 1; // the most recently added child
          for (let i = 0; i < displayPolys.length; i++) {
            const isFlashing = i === flashIdx && flashAge < 500;
            const col = isFlashing
              ? { fill: 'rgba(255,255,255,0.35)', stroke: 'rgba(255,255,255,0.98)' }
              : CHILD_COLORS[i % CHILD_COLORS.length];
            renderPoly(ctx, displayPolys[i], { fillColor: col.fill, strokeColor: col.stroke, strokeWidth: isFlashing ? 3 : 2 });
          }
          // Ancestor outline bright white on top of children
          if (anc.length > 0) {
            renderPoly(ctx, anc, { fillColor: 'transparent', strokeColor: 'rgba(255,255,255,0.55)', strokeWidth: 1.5 });
          }
        }
      } else {
        // No children yet — show ancestor in gold
        if (anc.length > 0) {
          renderPoly(ctx, anc, { fillColor: 'rgba(251,191,36,0.06)', strokeColor: 'rgba(251,191,36,0.55)', strokeWidth: 1.8 });
        }
      }

      if (fillTransform) ctx.restore();

      // Drawing-mode overlay
      if (drawModeActiveRef.current) {
        const nodes = nodesRef.current;
        ctx.save();
        ctx.fillStyle = 'rgba(0,210,230,0.22)';
        for (const n of nodes) {
          ctx.beginPath();
          ctx.arc(n.x, n.y, 2.5, 0, Math.PI * 2);
          ctx.fill();
        }
        const dv = drawnVertsRef.current;
        const hn = hoverNodeRef.current;
        if (hn) {
          ctx.fillStyle = 'rgba(0,255,200,0.85)';
          ctx.beginPath();
          ctx.arc(hn.x, hn.y, 5, 0, Math.PI * 2);
          ctx.fill();
        }
        if (dv.length > 0) {
          ctx.strokeStyle = 'rgba(0,255,180,0.75)';
          ctx.lineWidth = 2;
          ctx.setLineDash([5, 3]);
          ctx.beginPath();
          ctx.moveTo(dv[0].x, dv[0].y);
          for (let i = 1; i < dv.length; i++) ctx.lineTo(dv[i].x, dv[i].y);
          if (hn) ctx.lineTo(hn.x, hn.y);
          ctx.stroke();
          ctx.setLineDash([]);
          if (dv.length >= 3) {
            ctx.strokeStyle = 'rgba(255,200,0,0.7)';
            ctx.lineWidth = 1.5;
            ctx.beginPath();
            ctx.arc(dv[0].x, dv[0].y, 9, 0, Math.PI * 2);
            ctx.stroke();
          }
          ctx.fillStyle = 'rgba(0,255,180,0.9)';
          for (const v of dv) {
            ctx.beginPath();
            ctx.arc(v.x, v.y, 5, 0, Math.PI * 2);
            ctx.fill();
          }
        }
        ctx.restore();
      }

      rafRef.current = requestAnimationFrame(frame);
    }
    cancelAnimationFrame(rafRef.current);
    rafRef.current = requestAnimationFrame(frame);
  }

  // ---------------------------------------------------------------------------
  useEffect(() => {
    initGeometry();
    const canvas = canvasRef.current!;
    sizeCanvas(canvas);
    startLoop(canvas);
    runVerify(canvas);
    function onResize() {
      sizeCanvas(canvas);
      buildConfig(canvas);
    }
    window.addEventListener('resize', onResize);
    return () => {
      cancelAnimationFrame(rafRef.current);
      workerRef.current?.terminate();
      workerRef.current = null;
      cramWorkerRef.current?.terminate();
      cramWorkerRef.current = null;
      if (animTimerRef.current !== null) { clearTimeout(animTimerRef.current); animTimerRef.current = null; }
      window.removeEventListener('resize', onResize);
      disposeGeometry();
    };
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  // ---------------------------------------------------------------------------
  // Controls
  // ---------------------------------------------------------------------------
  function reset() {
    cancelAnimTimer();
    exitDrawMode();
    packingChildrenRef.current = null;
    setVerifyStatus('idle');
    setDiscovery(null);
    setCramStatus('idle');
    setCramResult(null);
    cramWorkerRef.current?.terminate();
    cramWorkerRef.current = null;
    const canvas = canvasRef.current!;
    runVerify(canvas, latticeId);
  }

  function verify() {
    exitDrawMode();
    const canvas = canvasRef.current!;
    // Preserve the user's drawn shape on retry; fall back to lattice default if none
    const customAnc = ancestorRef.current.length > 0 ? ancestorRef.current : undefined;
    runVerify(canvas, latticeIdRef.current, customAnc);
  }

  function adjustN(delta: number) {
    const next = Math.max(2, Math.min(20, childNRef.current + delta));
    childNRef.current = next;
    setChildN(next);
  }

  function switchLattice(id: string) {
    exitDrawMode();
    setLatticeId(id);
    latticeIdRef.current = id;
    setHof(loadHof(id));
    packingChildrenRef.current = null;
    setVerifyStatus('idle');
    setDiscovery(null);
    const canvas = canvasRef.current!;
    runVerify(canvas, id);
  }

  // ---------------------------------------------------------------------------
  // Drawing mode
  // ---------------------------------------------------------------------------
  function enterDrawMode() {
    cancelAnimTimer();
    // Clear previous result and parent so the canvas is blank for drawing
    packingChildrenRef.current = null;
    ancestorRef.current = [];
    setVerifyStatus('idle');
    setDiscovery(null);
    setCandidateCount(0);
    drawnVertsRef.current = [];
    hoverNodeRef.current = null;
    setDrawnVerts([]);
    setDrawModeActive(true);
    drawModeActiveRef.current = true;
  }

  function exitDrawMode() {
    setDrawModeActive(false);
    drawModeActiveRef.current = false;
    drawnVertsRef.current = [];
    hoverNodeRef.current = null;
    setDrawnVerts([]);
  }

  function handleDrawPointerMove(e: React.PointerEvent<HTMLDivElement>) {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const rect = canvas.getBoundingClientRect();
    // Logical (CSS) pixel coords — the canvas draw space uses DPR scaling via
    // ctx.setTransform, so pointer coords just need CSS pixel offsets.
    const pt = { x: e.clientX - rect.left, y: e.clientY - rect.top };
    const lat = getLattice(latticeIdRef.current);
    if (!lat) return;
    hoverNodeRef.current = lat.snapToGrid(pt, nodesRef.current);
  }

  function handleDrawPointerDown(e: React.PointerEvent<HTMLDivElement>) {
    if (e.button !== 0 && e.pointerType === 'mouse') return;
    const canvas = canvasRef.current;
    if (!canvas) return;
    const rect = canvas.getBoundingClientRect();
    const pt = { x: e.clientX - rect.left, y: e.clientY - rect.top };
    const lat = getLattice(latticeIdRef.current);
    if (!lat) return;
    const snapped = lat.snapToGrid(pt, nodesRef.current);
    const current = drawnVertsRef.current;
    if (current.length >= 3) {
      const first = current[0];
      const dx = snapped.x - first.x;
      const dy = snapped.y - first.y;
      if (Math.sqrt(dx * dx + dy * dy) < SCALE * 0.45) {
        finishDrawing();
        return;
      }
    }
    if (current.length > 0) {
      const last = current[current.length - 1];
      if (Math.abs(snapped.x - last.x) < 1 && Math.abs(snapped.y - last.y) < 1) return;
    }
    const next = [...current, snapped];
    drawnVertsRef.current = next;
    setDrawnVerts(next);
  }

  function undoLastVertex() {
    const current = drawnVertsRef.current;
    if (current.length === 0) return;
    const next = current.slice(0, -1);
    drawnVertsRef.current = next;
    setDrawnVerts(next);
  }

  function finishDrawing() {
    const verts = drawnVertsRef.current;
    if (verts.length < 3) return;
    console.log('[RatioHunter] drawn shape verts:', JSON.stringify(verts));
    exitDrawMode();
    runVerify(canvasRef.current!, latticeIdRef.current, verts);
  }

  function loadCandidate(unitVerts: { x: number; y: number }[]) {
    const canvas = canvasRef.current;
    if (!canvas) return;
    const lat = getLattice(latticeIdRef.current);
    if (!lat) return;
    exitDrawMode();
    const anchor = lat.defaultAnchor;
    const ux = anchor ? anchor.x : unitVerts.reduce((s, v) => s + v.x, 0) / unitVerts.length;
    const uy = anchor ? anchor.y : unitVerts.reduce((s, v) => s + v.y, 0) / unitVerts.length;
    const cx = canvas.width / (2 * dprRef.current);
    const cy = canvas.height / (2 * dprRef.current);
    const screenVerts: Vertex[] = unitVerts.map(v => ({
      x: cx + (v.x - ux) * SCALE,
      y: cy - (v.y - uy) * SCALE,
    }));
    runVerify(canvas, latticeIdRef.current, screenVerts);
  }

  // ---------------------------------------------------------------------------
  // Discovery / Hall of Fame
  // ---------------------------------------------------------------------------
  function saveDiscovery() {
    if (!discovery) return;
    const entry: HofEntry = {
      id: `${Date.now()}-${Math.random().toString(36).slice(2, 7)}`,
      verts: discovery.shape,
      childrenVerts: discovery.childrenVerts,
      placements: discovery.placements,
      childScale: discovery.childScale,
      score: discovery.partial
        ? discovery.childrenVerts.length / Math.max(1, discovery.targetChildN ?? discovery.childN)
        : 1.0,
      latticeId,
      timestamp: Date.now(),
      partial: discovery.partial,
      targetChildN: discovery.targetChildN,
    };
    setHof(prev => addHofEntry(latticeId, entry, prev));
    setShowDiscoveryModal(false);
    // keep discovery alive so fractal depth controls keep working
  }

  function dismissDiscovery() {
    setShowDiscoveryModal(false);
    // keep discovery alive so fractal depth controls keep working
  }

  // Force-apply a given depth immediately using refs (no useEffect delay)
  function applyFractalDepth(depth?: number) {
    const disc = discoveryRef.current;
    const d = depth ?? fractalDepthRef.current;
    // Depth 0: just the parent polygon — no placements required
    if (d === 0) {
      fractalPolysRef.current = disc ? [disc.shape] : null;
      return;
    }
    // Depth 1: render loop uses packingChildrenRef — no fractalPolys needed
    if (d === 1 || !disc || !disc.placements || disc.placements.length === 0) {
      fractalPolysRef.current = null;
      return;
    }
    fractalPolysRef.current = buildFractalLevel(disc.shape, disc.placements, disc.childScale, d);
  }

  function deleteHofEntry(id: string) {
    setHof(prev => {
      const updated = prev.filter(e => e.id !== id);
      saveHof(latticeId, updated);
      return updated;
    });
  }

  function loadHofEntry(entry: HofEntry) {
    cancelAnimTimer();
    // Stop any running worker
    workerRef.current?.terminate();
    workerRef.current = null;
    // Exit draw mode if active
    setDrawModeActive(false);
    drawModeActiveRef.current = false;
    // Restore shape onto canvas
    ancestorRef.current = entry.verts;
    packingChildrenRef.current = entry.childrenVerts ?? null;
    setCandidateCount(0);
    // Reconstruct discovery so fractal depth controls appear
    if (entry.childrenVerts && entry.childrenVerts.length > 0) {
      const n = entry.childrenVerts.length;
      const childScale = entry.childScale ?? 1 / Math.sqrt(n);
      setDiscovery({
        shape: entry.verts,
        childrenVerts: entry.childrenVerts,
        childN: n,
        placements: entry.placements,
        childScale,
        partial: entry.partial,
        targetChildN: entry.targetChildN ?? n,
      });
      setFractalDepth(1);
      setVerifyStatus(entry.partial ? 'not-found' : 'found');
      // Legacy entry: placements were not stored — silently re-verify to regenerate them
      if ((!entry.placements || entry.placements.length === 0) && !entry.partial) {
        repairHofPlacements(entry, n, childScale);
      }
    } else {
      setDiscovery(null);
      setVerifyStatus('idle');
    }
  }

  /** Silently re-verify a legacy HoF entry that has no stored placements.
   *  Uses a dedicated worker so it never touches the main workerRef or UI status. */
  async function repairHofPlacements(entry: HofEntry, n: number, childScale: number) {
    const canvas = canvasRef.current;
    if (!canvas) return;
    // Counter-based concurrency: reVerifying stays true until ALL in-flight repairs finish
    reVerifyingCountRef.current++;
    setReVerifying(true);
    try {
      const result = await new Promise<{ found: boolean; placements?: Placement[] }>((resolve) => {
        const repairWorker = new Worker(
          new URL('./app26/ratioHunterWorker.ts', import.meta.url),
          { type: 'module' },
        );
        const timer = setTimeout(() => { repairWorker.terminate(); resolve({ found: false }); }, 12000);
        repairWorker.addEventListener('message', (e: MessageEvent) => {
          const msg = e.data;
          if (msg.type === 'verifyResult') {
            clearTimeout(timer);
            repairWorker.terminate();
            resolve({ found: msg.found, placements: msg.found ? msg.placements : undefined });
          } else if (msg.type === 'error') {
            clearTimeout(timer);
            repairWorker.terminate();
            resolve({ found: false });
          }
        });
        repairWorker.postMessage({
          type: 'verify',
          parent: entry.verts,
          latticeId: entry.latticeId,
          childN: n,
          childScale,
          bounds: { cx: canvas.width / (2 * dprRef.current), cy: canvas.height / (2 * dprRef.current), width: canvas.width / dprRef.current, height: canvas.height / dprRef.current },
          parentScale: SCALE,
        });
      });

      if (result.found && result.placements && result.placements.length > 0) {
        // Patch live discovery — only if this entry is still the active one.
        setDiscovery(prev => {
          if (prev?.shape !== entry.verts) return prev;
          const patched = { ...prev, placements: result.placements };
          // Also sync the ref immediately so applyFractalDepth / DRAW work
          // in the same tick without waiting for the React re-render.
          discoveryRef.current = patched;
          return patched;
        });
        // Persist to localStorage: read the target lattice fresh to avoid
        // cross-lattice corruption if the user switched lattice while we waited.
        const freshHof = loadHof(entry.latticeId);
        const patchedHof = freshHof.map(e =>
          e.id === entry.id ? { ...e, placements: result.placements, childScale } : e,
        );
        saveHof(entry.latticeId, patchedHof);
        // Only update React state if this lattice is still active.
        if (latticeIdRef.current === entry.latticeId) {
          setHof(patchedHof);
        }
      }
    } finally {
      // Only clear the hint when every in-flight repair has settled
      reVerifyingCountRef.current--;
      if (reVerifyingCountRef.current === 0) setReVerifying(false);
    }
  }

  function copyShapeToClipboard() {
    const verts = ancestorRef.current;
    if (!verts || verts.length === 0) return;
    const data = JSON.stringify({ verts, childrenVerts: packingChildrenRef.current }, null, 2);
    navigator.clipboard.writeText(data).catch(() => {});
    console.log('[RatioHunter] copied shape:', data);
  }

  // ---------------------------------------------------------------------------
  // Export current canvas as PNG
  // ---------------------------------------------------------------------------
  async function saveImage() {
    const canvas = canvasRef.current;
    if (!canvas) return;
    // Export always at full device DPR regardless of on-screen HI-RES toggle.
    // Derive logical dims from live canvas to guarantee exact WYSIWYG framing.
    const exportDpr = window.devicePixelRatio || 1;
    const curDpr = dprRef.current;
    const logWE = canvas.width / curDpr;   // logical width in CSS px
    const logHE = canvas.height / curDpr;  // logical height in CSS px
    const offscreen = document.createElement('canvas');
    offscreen.width = Math.round(logWE * exportDpr);
    offscreen.height = Math.round(logHE * exportDpr);
    const dprE = exportDpr;
    const octx = offscreen.getContext('2d')!;
    octx.setTransform(dprE, 0, 0, dprE, 0, 0);
    octx.fillStyle = '#05050d';
    octx.fillRect(0, 0, logWE, logHE);
    const doFillExport = fillFieldRef.current;
    if (showLatticeRef.current && !doFillExport) {
      const lat = getLattice(latticeIdRef.current);
      const angles = lat?.gridAngles ?? [0, 36, 72, 108, 144];
      const gs = lat?.gridSpacing ?? 1.0;
      const placementScale = SCALE / Math.sqrt(childNRef.current);
      drawLatticeGrid(octx, logWE, logHE, placementScale, angles, gs * GRID_RESOLUTION_FACTORS[gridResolutionRef.current]);
    }
    const anc = ancestorRef.current;
    const fractalPolysExport = fractalPolysRef.current;
    const displayPolysExport: Vertex[][] | null = fractalPolysExport !== null
      ? fractalPolysExport
      : packingChildrenRef.current;
    const bboxSrcExport = (displayPolysExport && displayPolysExport.length > 0)
      ? displayPolysExport : (anc.length > 0 ? [anc] : []);
    const fillTExport = doFillExport && bboxSrcExport.length > 0
      ? computeFillTransform(bboxSrcExport, logWE, logHE, 0.04)
      : null;
    if (fillTExport) { octx.save(); octx.transform(fillTExport.scale, 0, 0, fillTExport.scale, fillTExport.tx, fillTExport.ty); }
    if (displayPolysExport && displayPolysExport.length > 0) {
      const depth = fractalDepthRef.current;
      const sw = fractalPolysExport !== null ? Math.max(0.4, 2 / Math.max(1, depth)) : 2;
      for (let i = 0; i < displayPolysExport.length; i++) {
        const col = (fractalPolysExport !== null && depth <= 0)
          ? { fill: 'rgba(251,191,36,0.06)', stroke: 'rgba(251,191,36,0.55)' }
          : CHILD_COLORS[i % CHILD_COLORS.length];
        renderPoly(octx, displayPolysExport[i], { fillColor: col.fill, strokeColor: col.stroke, strokeWidth: sw });
      }
      if (anc.length > 0 && !(fractalPolysExport !== null && depth <= 0) && !doFillExport) {
        renderPoly(octx, anc, { fillColor: 'transparent', strokeColor: 'rgba(255,255,255,0.55)', strokeWidth: 1.5 });
      }
    } else if (anc.length > 0) {
      renderPoly(octx, anc, { fillColor: 'rgba(251,191,36,0.06)', strokeColor: 'rgba(251,191,36,0.55)', strokeWidth: 1.8 });
    }
    if (fillTExport) octx.restore();
    await saveCanvasAs(offscreen, 'Ratio Hunter — rep-tile', 'ratio-hunter.png', 'image/png');
  }

  // ---------------------------------------------------------------------------
  // Style tokens
  // ---------------------------------------------------------------------------
  const panel: React.CSSProperties = {
    background: '#040810',
    borderLeft: '1px solid rgba(0,210,230,0.12)',
    color: '#67e8f9',
    fontFamily: 'monospace',
    fontSize: 11,
    display: 'flex',
    flexDirection: 'column',
    overflow: 'hidden',
    width: 280,
    flexShrink: 0,
    height: '100vh',
  };

  const sectionLabel: React.CSSProperties = {
    fontSize: 10, letterSpacing: '0.1em', color: 'rgba(0,210,230,0.45)', marginBottom: 6,
  };

  const controlRow: React.CSSProperties = {
    display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginBottom: 4,
  };

  const iconBtn = (active?: boolean): React.CSSProperties => ({
    background: 'none', border: 'none', cursor: 'pointer',
    color: active ? '#22d3ee' : '#4b7d8a', padding: 4,
    display: 'flex', alignItems: 'center',
  });

  const elapsedStr = (() => {
    const m = Math.floor(elapsedSec / 60).toString().padStart(2, '0');
    const s = (elapsedSec % 60).toString().padStart(2, '0');
    return `${m}:${s}`;
  })();

  const statusColor = verifyStatus === 'found' ? '#4ade80' : verifyStatus === 'not-found' ? '#f87171' : (verifyStatus === 'searching' || verifyStatus === 'trying') ? '#facc15' : '#4b7d8a';
  const statusText  = verifyStatus === 'found' ? 'found' : verifyStatus === 'not-found' ? 'not found' : verifyStatus === 'searching' ? 'searching…' : verifyStatus === 'trying' ? 'trying…' : 'idle';

  // ---------------------------------------------------------------------------
  return (
    <div style={{ position: 'fixed', inset: 0, background: '#05050d', display: 'flex', overflow: 'hidden' }}>

      {/* LEFT: Canvas viewport */}
      <div style={{ flex: 1, position: 'relative', overflow: 'hidden' }}>
        {/* CSS size pinned to logical px by sizeCanvas — do not add width/height here */}
        <canvas ref={canvasRef} style={{ display: 'block' }} />

        {drawModeActive && (
          <div
            data-testid="draw-overlay"
            style={{ position: 'absolute', inset: 0, cursor: 'crosshair', zIndex: 5, touchAction: 'none' }}
            onPointerMove={handleDrawPointerMove}
            onPointerDown={handleDrawPointerDown}
          />
        )}

        {drawModeActive && (
          <div style={{
            position: 'absolute', top: 12, left: '50%', transform: 'translateX(-50%)',
            background: 'rgba(4,8,16,0.85)', backdropFilter: 'blur(8px)',
            border: '1px solid rgba(0,220,230,0.3)', borderRadius: 6,
            padding: '5px 14px', fontSize: 10, color: '#22d3ee',
            whiteSpace: 'nowrap', zIndex: 10, letterSpacing: '0.05em',
          }}>
            {drawnVerts.length === 0
              ? 'Click grid nodes to place vertices'
              : drawnVerts.length < 3
                ? `${drawnVerts.length} vertex${drawnVerts.length === 1 ? '' : 'es'} — need at least 3`
                : `${drawnVerts.length} vertices — click first node (gold ring) or Close to finish`}
          </div>
        )}

        {/* Discovery banner */}
        {showDiscoveryModal && discovery && (
          <div data-testid="discovery-banner"
            style={{
              position: 'absolute', inset: 0, display: 'flex', alignItems: 'center', justifyContent: 'center',
              background: 'rgba(4,8,16,0.72)', backdropFilter: 'blur(8px)',
            }}>
            <div style={{ border: '1px solid rgba(74,222,128,0.4)', borderRadius: 10, padding: '28px 32px', textAlign: 'center', background: 'rgba(4,8,24,0.88)', maxWidth: 320 }}>
              <div style={{ fontSize: 18, color: '#4ade80', marginBottom: 8, letterSpacing: '0.05em' }}>✓ REP-TILE FOUND</div>
              <div style={{ color: '#67e8f9', marginBottom: 6 }}>
                <strong style={{ color: '#4ade80' }}>{discovery.childN}</strong> children pack the parent exactly
              </div>
              <div style={{ color: 'rgba(0,200,220,0.6)', fontSize: 10, marginBottom: 20 }}>Save to Hall of Fame to keep this result</div>
              <div style={{ display: 'flex', gap: 10, justifyContent: 'center' }}>
                <button data-testid="button-save-discovery" onClick={saveDiscovery}
                  style={{ padding: '8px 20px', background: 'rgba(74,222,128,0.15)', border: '1px solid rgba(74,222,128,0.4)', borderRadius: 6, color: '#4ade80', cursor: 'pointer', fontFamily: 'monospace', fontSize: 12, display: 'flex', alignItems: 'center', gap: 6 }}>
                  <Star size={13} /> Save
                </button>
                <button data-testid="button-dismiss-discovery" onClick={dismissDiscovery}
                  style={{ padding: '8px 16px', background: 'none', border: '1px solid rgba(0,210,230,0.18)', borderRadius: 6, color: '#4b7d8a', cursor: 'pointer', fontFamily: 'monospace', fontSize: 12 }}>
                  Dismiss
                </button>
              </div>
            </div>
          </div>
        )}

        {/* Legend bar */}
        <div style={{ position: 'absolute', bottom: 14, left: '50%', transform: 'translateX(-50%)', background: 'rgba(4,8,16,0.8)', backdropFilter: 'blur(8px)', border: '1px solid rgba(0,220,230,0.14)', borderRadius: 6, padding: '5px 14px', display: 'flex', gap: 16, whiteSpace: 'nowrap', fontSize: 10, color: '#67e8f9', zIndex: 10 }}>
          <span><span style={{ color: 'rgba(251,191,36,0.8)' }}>——</span> parent</span>
          <span><span style={{ color: 'rgba(74,222,128,0.8)' }}>■</span> child 1</span>
          <span><span style={{ color: 'rgba(96,165,250,0.8)' }}>■</span> child 2</span>
          <span><span style={{ color: 'rgba(0,220,230,0.7)' }}>——</span> lattice</span>
        </div>
      </div>

      {/* RIGHT: Control panel */}
      <div style={panel}>

        {/* Header */}
        <div style={{ padding: '12px 14px 10px', borderBottom: '1px solid rgba(0,210,230,0.10)', display: 'flex', alignItems: 'center', justifyContent: 'space-between', flexShrink: 0 }}>
          <div>
            <div style={{ fontSize: 13, color: '#a5f3fc', letterSpacing: '0.08em' }}>RATIO HUNTER</div>
            <div style={{ fontSize: 9, color: 'rgba(0,200,220,0.4)', marginTop: 2 }}>APP 26 · Rep-tile Discovery Engine</div>
          </div>
          <Link href="/">
            <button data-testid="button-home-app26" title="Home" style={iconBtn()}>
              <Home size={14} />
            </button>
          </Link>
        </div>

        {/* Scrollable body */}
        <div style={{ flex: 1, overflowY: 'auto', padding: '12px 14px', display: 'flex', flexDirection: 'column', gap: 18 }}>

          {/* Controls */}
          <div>
            <div style={sectionLabel}>CONTROLS</div>
            {/* Row 1+2: Cancel covers everything when any search is active */}
            {(verifyStatus === 'searching' || verifyStatus === 'trying' || cramStatus === 'running') ? (
              <div style={{ display: 'flex', gap: 6, marginBottom: 5 }}>
                <button data-testid="button-cancel-search" onClick={cancelSearch}
                  style={{ ...iconBtn(), border: '1px solid rgba(248,113,113,0.45)', borderRadius: 5, padding: '6px 12px', flex: 1, justifyContent: 'center', gap: 5, color: '#f87171', background: 'rgba(248,113,113,0.08)' }}>
                  <span>■</span>
                  <span>{cramStatus === 'running' ? 'Cancel Cram' : 'Cancel'}</span>
                </button>
              </div>
            ) : (
              <>
                {/* Row 1: Verify + Sweep */}
                <div style={{ display: 'flex', gap: 6, marginBottom: 5 }}>
                  <button data-testid="button-verify" onClick={verify}
                    style={{ ...iconBtn(), border: '1px solid rgba(0,210,230,0.22)', borderRadius: 5, padding: '6px 12px', flex: 1, justifyContent: 'center', gap: 5 }}>
                    <span>▷</span>
                    <span>Verify</span>
                  </button>
                  <button data-testid="button-sweep" onClick={runSweep}
                    title="Tries N=2 through 20, with an 8-second worker limit per count. Cancel anytime."
                    style={{ ...iconBtn(), border: '1px solid rgba(167,139,250,0.28)', borderRadius: 5, padding: '6px 12px', flex: 1, justifyContent: 'center', gap: 5 }}>
                    <span>{sweepN !== null ? '⟳' : '⟲'}</span>
                    <span>{sweepN !== null ? `N=${sweepN}…` : 'Sweep 2–20'}</span>
                  </button>
                </div>
                {/* Row 2: CRAM + HIER */}
                <div style={{ display: 'flex', gap: 6, marginBottom: 5 }}>
                  <button data-testid="button-cram" onClick={() => runCram('best')}
                    style={{ ...iconBtn(), border: '1px solid rgba(251,191,36,0.30)', borderRadius: 5, padding: '6px 12px', flex: 1, justifyContent: 'center', gap: 5, color: '#fbbf24' }}>
                    <span>⊞</span>
                    <span>Cram</span>
                  </button>
                  <button data-testid="button-hier-cram" onClick={() => runCram('hier')}
                    style={{ ...iconBtn(), border: '1px solid rgba(251,191,36,0.20)', borderRadius: 5, padding: '6px 12px', flex: 1, justifyContent: 'center', gap: 5, color: 'rgba(251,191,36,0.7)' }}>
                    <span>⊟</span>
                    <span>Hier</span>
                  </button>
                </div>
              </>
            )}
            {/* Row 3: Reset / Save / Copy */}
            <div style={{ display: 'flex', gap: 6 }}>
              <button data-testid="button-reset-search" onClick={reset} title="Reset"
                disabled={sweepN !== null}
                style={{ ...iconBtn(sweepN !== null), border: '1px solid rgba(0,210,230,0.12)', borderRadius: 5, padding: '6px 10px', opacity: sweepN !== null ? 0.4 : 1 }}>
                <RotateCcw size={13} />
              </button>
              <button data-testid="button-save-app26" onClick={saveImage} title="Save image"
                style={{ ...iconBtn(), border: '1px solid rgba(0,210,230,0.12)', borderRadius: 5, padding: '6px 10px' }}>
                <Download size={13} />
              </button>
              <button data-testid="button-copy-shape" onClick={copyShapeToClipboard} title="Copy shape data to clipboard"
                style={{ ...iconBtn(), border: '1px solid rgba(0,210,230,0.12)', borderRadius: 5, padding: '6px 10px' }}>
                <Clipboard size={13} />
              </button>
              <button
                data-testid="button-hires-toggle"
                onClick={() => setHiRes(v => !v)}
                title={hiRes ? 'Hi-Res ON — tap to switch to 1×' : 'Hi-Res OFF — tap for retina quality'}
                style={{
                  ...iconBtn(hiRes),
                  border: `1px solid ${hiRes ? 'rgba(0,210,230,0.4)' : 'rgba(0,210,230,0.12)'}`,
                  borderRadius: 5, padding: '6px 8px', fontSize: 9, letterSpacing: '0.06em',
                  color: hiRes ? '#22d3ee' : '#4b7d8a',
                  background: hiRes ? 'rgba(0,210,230,0.07)' : 'none',
                }}>
                {hiRes ? `${Math.round(window.devicePixelRatio)}× HI` : '1×'}
              </button>
            </div>
          </div>

          {/* Child count N — moved above Result so it's immediately visible */}
          <div>
            <div style={sectionLabel}>CHILDREN (N)</div>
            <div style={{ ...controlRow }}>
              <span style={{ color: '#4b8f9a' }}>N</span>
              <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                <button data-testid="button-n-dec"
                  onClick={() => adjustN(-1)}
                  disabled={childN <= 2}
                  style={{ ...iconBtn(), border: '1px solid rgba(0,210,230,0.18)', borderRadius: 4, padding: '2px 8px', opacity: childN <= 2 ? 0.35 : 1 }}>
                  −
                </button>
                <span data-testid="value-child-n" style={{ color: '#22d3ee', minWidth: 18, textAlign: 'center', fontSize: 13 }}>{childN}</span>
                <button data-testid="button-n-inc"
                  onClick={() => adjustN(+1)}
                  disabled={childN >= 20}
                  style={{ ...iconBtn(), border: '1px solid rgba(0,210,230,0.18)', borderRadius: 4, padding: '2px 8px', opacity: childN >= 20 ? 0.35 : 1 }}>
                  +
                </button>
              </div>
            </div>
            <div style={{ fontSize: 9, color: 'rgba(0,200,220,0.4)', lineHeight: 1.5 }}>
              Equal-size copies only · scale = 1/√N ≈ {(1/Math.sqrt(childN)).toFixed(3)}
            </div>
          </div>

          <div>
            <div style={sectionLabel}>PLACEMENT GRID</div>
            <div style={{ display: 'grid', gridTemplateColumns: '1fr', gap: 4 }}>
              {GRID_RESOLUTION_OPTIONS.map(option => {
                const active = gridResolution === option.value;
                return (
                  <button
                    key={option.value}
                    data-testid={`button-grid-resolution-${option.value}`}
                    onClick={() => setGridResolution(option.value)}
                    title="Controls how finely child placements may snap to the selected lattice."
                    style={{
                      ...iconBtn(active),
                      justifyContent: 'flex-start',
                      border: `1px solid ${active ? 'rgba(0,210,230,0.35)' : 'rgba(0,210,230,0.10)'}`,
                      borderRadius: 4,
                      padding: '5px 8px',
                      color: active ? '#a5f3fc' : '#4b6575',
                      background: active ? 'rgba(0,210,230,0.10)' : 'transparent',
                    }}
                  >
                    {option.label}
                  </button>
                );
              })}
            </div>
            <label style={{ display: 'flex', alignItems: 'center', gap: 7, marginTop: 7, color: '#8ba9b5', fontSize: 10, cursor: 'pointer' }}>
              <input
                data-testid="checkbox-allow-mirroring"
                type="checkbox"
                checked={allowMirroring}
                onChange={event => setAllowMirroring(event.target.checked)}
                style={{ accentColor: '#22d3ee' }}
              />
              Allow mirror flips · Verify/Sweep
            </label>
            <div style={{ fontSize: 9, color: 'rgba(0,200,220,0.4)', lineHeight: 1.5, marginTop: 3 }}>
              Start with rotations only; enable reflections for the next search pass.
            </div>
          </div>

          {/* Result */}
          {(verifyStatus !== 'idle' || cramStatus !== 'idle') && (
            <div>
              <div style={sectionLabel}>RESULT</div>

              {/* Verify / Sweep result */}
              {verifyStatus !== 'idle' && (
                <>
                  <div style={{
                    border: `1px solid ${verifyStatus === 'found' ? 'rgba(74,222,128,0.3)' : verifyStatus === 'not-found' ? 'rgba(248,113,113,0.3)' : 'rgba(250,204,21,0.2)'}`,
                    borderRadius: 6, padding: '8px 10px', fontSize: 11,
                    color: verifyStatus === 'found' ? '#4ade80' : verifyStatus === 'not-found' ? '#f87171' : '#facc15',
                    background: verifyStatus === 'found' ? 'rgba(74,222,128,0.06)' : verifyStatus === 'not-found' ? 'rgba(248,113,113,0.06)' : 'rgba(250,204,21,0.04)',
                    marginBottom: cramStatus !== 'idle' ? 6 : 0,
                  }}>
                    {verifyStatus === 'searching' && sweepN !== null && `Sweeping N=${sweepN}…`}
                    {verifyStatus === 'searching' && sweepN === null && `Enumerating placements… (${candidateCount} found)`}
                    {verifyStatus === 'trying' && sweepN !== null && `Sweep N=${sweepN} · ${candidateCount} placements tested`}
                    {verifyStatus === 'trying' && sweepN === null && `Live attempt · ${candidateCount} placements tested`}
                    {verifyStatus === 'found' && `✓ Rep-tile! ${childN} children pack the parent.`}
                    {verifyStatus === 'not-found' && sweptNoResult && `✗ No exact fit for N=2–20${discovery?.partial ? ` · best ${discovery.childrenVerts.length}/${discovery.targetChildN ?? '?'}` : ''}.`}
                    {verifyStatus === 'not-found' && !sweptNoResult && `✗ No exact fit for N=${childN}${discovery?.partial ? ` · best ${discovery.childrenVerts.length}/${discovery.targetChildN ?? childN}` : ''}.`}
                  </div>
                  {verifyStatus === 'not-found' && (
                    <div style={{ display: 'flex', gap: 5, marginTop: 7 }}>
                      <button
                        data-testid="button-retry-verify"
                        onClick={verify}
                        style={{ flex: 1, padding: '6px 0', background: 'rgba(248,113,113,0.10)', border: '1px solid rgba(248,113,113,0.28)', borderRadius: 5, color: '#f87171', cursor: 'pointer', fontFamily: 'monospace', fontSize: 11, letterSpacing: '0.05em' }}>
                        ↺ Retry
                      </button>
                      {discovery?.partial && (
                        <button
                          data-testid="button-save-near-miss"
                          onClick={saveDiscovery}
                          style={{ flex: 1.2, padding: '6px 4px', background: 'rgba(251,146,60,0.10)', border: '1px solid rgba(251,146,60,0.28)', borderRadius: 5, color: '#fb923c', cursor: 'pointer', fontFamily: 'monospace', fontSize: 10, letterSpacing: '0.03em' }}>
                          Save near miss
                        </button>
                      )}
                    </div>
                  )}
                </>
              )}

              {/* CRAM result */}
              {cramStatus !== 'idle' && (
                <div>
                  <div style={{
                    border: `1px solid ${cramStatus === 'done' ? 'rgba(251,191,36,0.35)' : 'rgba(251,191,36,0.18)'}`,
                    borderRadius: 6, padding: '8px 10px', fontSize: 11,
                    color: cramStatus === 'done' ? '#fbbf24' : 'rgba(251,191,36,0.6)',
                    background: cramStatus === 'done' ? 'rgba(251,191,36,0.06)' : 'rgba(251,191,36,0.03)',
                  }}>
                    {cramStatus === 'running' && 'Cramming… trying scales'}
                    {cramStatus === 'done' && cramResult && cramResult.count > 0 && cramResult.mode === 'best' &&
                      `⊞ Packed ${cramResult.count} pieces (scale ${cramResult.topScale.toFixed(2)}×)`}
                    {cramStatus === 'done' && cramResult && cramResult.count > 0 && cramResult.mode === 'hier' &&
                      `⊟ Hier packed ${cramResult.count} pieces (multi-scale)`}
                    {cramStatus === 'done' && cramResult && cramResult.count === 0 &&
                      'No pieces fit at any scale'}
                  </div>
                  {/* Continue Packing + Reshuffle — always visible when cram is done, greyed when running */}
                  {cramStatus !== 'idle' && (
                    <div style={{ display: 'flex', gap: 5, marginTop: 7 }}>
                      <button
                        data-testid="button-continue-packing"
                        disabled={cramStatus === 'running' || !cramResult || cramResult.count === 0}
                        onClick={() => cramResult && runCram('best', { shuffle: true, continueFrom: cramResult.childrenVerts })}
                        title="Keep existing pieces and try to fill remaining gaps with shuffled candidates"
                        style={{
                          flex: 1, padding: '6px 0',
                          background: 'rgba(251,191,36,0.06)', border: '1px solid rgba(251,191,36,0.25)',
                          borderRadius: 5, color: '#fbbf24', fontFamily: 'monospace', fontSize: 10,
                          letterSpacing: '0.04em', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 4,
                          cursor: (cramStatus === 'running' || !cramResult || cramResult.count === 0) ? 'not-allowed' : 'pointer',
                          opacity: (cramStatus === 'running' || !cramResult || cramResult.count === 0) ? 0.35 : 1,
                        }}>
                        ⊞ Continue
                      </button>
                      <button
                        data-testid="button-reshuffle-cram"
                        disabled={cramStatus === 'running'}
                        onClick={() => runCram('best', { shuffle: true })}
                        title="Restart packing from scratch with randomised candidate order"
                        style={{
                          flex: 1, padding: '6px 0',
                          background: 'rgba(251,191,36,0.06)', border: '1px solid rgba(251,191,36,0.25)',
                          borderRadius: 5, color: '#fbbf24', fontFamily: 'monospace', fontSize: 10,
                          letterSpacing: '0.04em', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 4,
                          cursor: cramStatus === 'running' ? 'not-allowed' : 'pointer',
                          opacity: cramStatus === 'running' ? 0.35 : 1,
                        }}>
                        ↺ Reshuffle
                      </button>
                    </div>
                  )}
                  {cramStatus === 'done' && cramResult && cramResult.count > 0 && (
                    <button
                      data-testid="button-save-cram"
                      onClick={saveCramResult}
                      style={{ marginTop: 5, width: '100%', padding: '6px 0', background: 'rgba(251,191,36,0.08)', border: '1px solid rgba(251,191,36,0.30)', borderRadius: 5, color: '#fbbf24', cursor: 'pointer', fontFamily: 'monospace', fontSize: 11, letterSpacing: '0.05em', display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 5 }}>
                      <Star size={11} /> Save to Hall of Fame
                    </button>
                  )}
                </div>
              )}
            </div>
          )}

          {/* Ratio Dial — lattice selector */}
          <RatioDial currentId={latticeId} onChange={switchLattice} />

          {/* Candidates */}
          {(() => {
            const lat = getLattice(latticeId);
            const cands = lat?.candidates ?? [];
            if (cands.length === 0) return null;
            return (
              <div>
                <div style={sectionLabel}>CANDIDATES</div>
                <div style={{ display: 'flex', flexDirection: 'column', gap: 4 }}>
                  {cands.map(c => (
                    <button key={c.name}
                      data-testid={`button-candidate-${c.name.toLowerCase().replace(/\s+/g, '-')}`}
                      onClick={() => loadCandidate(c.verts)}
                      style={{
                        background: 'none',
                        border: '1px solid rgba(0,210,230,0.18)',
                        borderRadius: 5, padding: '5px 10px',
                        color: '#4b8f9a', cursor: 'pointer',
                        fontFamily: 'monospace', fontSize: 11,
                        textAlign: 'left',
                      }}>
                      {c.name}
                    </button>
                  ))}
                </div>
              </div>
            );
          })()}

          {/* Draw Shape */}
          <div>
            <div style={sectionLabel}>SHAPE</div>
            {!drawModeActive ? (
              <button data-testid="button-draw-shape" onClick={enterDrawMode}
                style={{ ...iconBtn(), border: '1px solid rgba(0,210,230,0.22)', borderRadius: 5, padding: '6px 12px', width: '100%', justifyContent: 'center', gap: 6 }}>
                <span style={{ fontSize: 12 }}>✏</span> Draw Shape
              </button>
            ) : (
              <div style={{ display: 'flex', flexDirection: 'column', gap: 6 }}>
                <div style={{ fontSize: 9, color: 'rgba(0,200,220,0.55)', lineHeight: 1.4 }}>
                  {drawnVerts.length === 0 ? 'Click nodes on the grid' : `${drawnVerts.length} vert${drawnVerts.length === 1 ? '' : 's'} placed`}
                </div>
                <div style={{ display: 'flex', gap: 4 }}>
                  <button data-testid="button-undo-vertex"
                    onClick={undoLastVertex}
                    disabled={drawnVerts.length === 0}
                    style={{ ...iconBtn(), flex: 1, border: '1px solid rgba(0,210,230,0.15)', borderRadius: 5, padding: '5px 4px', justifyContent: 'center', fontSize: 10, opacity: drawnVerts.length === 0 ? 0.35 : 1 }}>
                    Undo
                  </button>
                  <button data-testid="button-close-shape"
                    onClick={finishDrawing}
                    disabled={drawnVerts.length < 3}
                    style={{ ...iconBtn(drawnVerts.length >= 3), flex: 1, border: '1px solid rgba(0,210,230,0.25)', borderRadius: 5, padding: '5px 4px', justifyContent: 'center', fontSize: 10, opacity: drawnVerts.length < 3 ? 0.35 : 1 }}>
                    Close
                  </button>
                  <button data-testid="button-cancel-draw"
                    onClick={exitDrawMode}
                    style={{ ...iconBtn(), border: '1px solid rgba(240,82,82,0.25)', borderRadius: 5, padding: '5px 8px', justifyContent: 'center', color: '#f87171', fontSize: 11 }}>
                    ✕
                  </button>
                </div>
              </div>
            )}
          </div>

          {/* Fractal depth + fill — always visible */}
          <div>
            <div style={sectionLabel}>FRACTAL DEPTH</div>
            <div style={{ ...controlRow }}>
              <span style={{ color: '#4b8f9a' }}>Depth</span>
              <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
                <button data-testid="button-depth-dec"
                  onClick={() => {
                    const next = Math.max(0, fractalDepth - 1);
                    fractalDepthRef.current = next;
                    setFractalDepth(next);
                    applyFractalDepth(next);
                  }}
                  disabled={fractalDepth <= 0}
                  style={{ ...iconBtn(), border: '1px solid rgba(0,210,230,0.18)', borderRadius: 4, padding: '2px 8px', opacity: fractalDepth <= 0 ? 0.35 : 1 }}>
                  −
                </button>
                <span data-testid="value-fractal-depth" style={{ color: '#22d3ee', minWidth: 14, textAlign: 'center', fontSize: 13 }}>{fractalDepth}</span>
                <button data-testid="button-depth-inc"
                  onClick={() => {
                    const next = Math.min(MAX_FRACTAL_DEPTH, fractalDepth + 1);
                    fractalDepthRef.current = next;
                    setFractalDepth(next);
                    applyFractalDepth(next);
                  }}
                  disabled={fractalDepth >= MAX_FRACTAL_DEPTH}
                  style={{ ...iconBtn(), border: '1px solid rgba(0,210,230,0.18)', borderRadius: 4, padding: '2px 8px', opacity: fractalDepth >= MAX_FRACTAL_DEPTH ? 0.35 : 1 }}>
                  +
                </button>
                <button data-testid="button-draw-depth"
                  onClick={() => applyFractalDepth()}
                  style={{
                    ...iconBtn(),
                    border: '1px solid rgba(0,210,230,0.55)',
                    borderRadius: 4,
                    padding: '2px 10px',
                    background: 'rgba(0,210,230,0.12)',
                    color: '#22d3ee',
                    fontFamily: 'monospace',
                    fontSize: 10,
                    letterSpacing: '0.06em',
                    cursor: 'pointer',
                  }}>
                  DRAW
                </button>
              </div>
            </div>
            <div style={{ fontSize: 9, color: 'rgba(0,200,220,0.4)', lineHeight: 1.5 }}>
              {reVerifying && <span style={{ color: 'rgba(250,204,21,0.6)' }}>re-verifying…</span>}
              {!reVerifying && fractalDepth === 0 && 'depth 0 — parent shape only  ·  tap + for children'}
              {!reVerifying && fractalDepth === 1 && !discovery?.partial && 'depth 1 — children  ·  tap + to show grandchildren'}
              {!reVerifying && fractalDepth === 1 && discovery?.partial && 'depth 1 — partial children  ·  gaps expected  ·  tap + for grandchildren'}
              {!reVerifying && fractalDepth >= 2 && discovery && discovery.placements && discovery.placements.length > 0 && (() => { const k = discovery.childN; const count = Math.min(MAX_FRACTAL_POLYS, Math.pow(k, fractalDepth)); return `depth ${fractalDepth} — ${count.toLocaleString()} polygon${count !== 1 ? 's' : ''}${discovery.partial ? '  ·  partial — gaps expected' : ''}`; })()}
              {!reVerifying && fractalDepth >= 2 && discovery && (!discovery.placements || discovery.placements.length === 0) && 'partial — no subdivision data yet'}
              {!reVerifying && fractalDepth >= 2 && !discovery && 'depth ≥2 — run Verify first to enable'}
            </div>
            <button data-testid="button-fill-toggle"
              onClick={() => setFillField(f => !f)}
              style={{
                marginTop: 8, width: '100%', padding: '5px 0',
                background: fillField ? 'rgba(0,210,230,0.14)' : 'none',
                border: `1px solid ${fillField ? 'rgba(0,210,230,0.45)' : 'rgba(0,210,230,0.18)'}`,
                borderRadius: 5, color: fillField ? '#22d3ee' : '#4b8f9a',
                cursor: 'pointer', fontFamily: 'monospace', fontSize: 11,
                letterSpacing: '0.05em',
              }}>
              {fillField ? '⊞ Fill Field: ON' : '⊡ Fill Field: OFF'}
            </button>
          </div>

          {/* Display */}
          <div>
            <div style={sectionLabel}>DISPLAY</div>
            <label style={{ ...controlRow, cursor: 'pointer' }}>
              <span style={{ color: '#4b8f9a' }}>Lattice grid visible</span>
              <input data-testid="toggle-lattice"
                type="checkbox" checked={showLattice}
                onChange={e => setShowLattice(e.target.checked)}
                style={{ accentColor: '#22d3ee', width: 15, height: 15, cursor: 'pointer' }}
              />
            </label>
          </div>

          {/* Hall of Fame */}
          <div style={{ flex: 1 }}>
            <div style={{ ...sectionLabel, display: 'flex', justifyContent: 'space-between', alignItems: 'center' }}>
              <span>HALL OF FAME <span style={{ color: 'rgba(0,210,230,0.3)' }}>({hof.length}/{HOF_MAX})</span></span>
              {hof.length > 0 && (
                <button data-testid="button-clear-hof"
                  onClick={() => { setHof([]); saveHof(latticeId, []); }}
                  title="Clear all"
                  style={{ background: 'none', border: 'none', color: '#f87171', cursor: 'pointer', padding: 0 }}>
                  <Trash2 size={11} />
                </button>
              )}
            </div>
            {hof.length === 0 ? (
              <div style={{ color: 'rgba(0,200,220,0.25)', fontSize: 10, textAlign: 'center', padding: '20px 0', lineHeight: 1.6 }}>
                No shapes saved yet.<br />
                Verify a shape and save it from the discovery banner.
              </div>
            ) : (
              <div style={{ display: 'flex', flexWrap: 'wrap', gap: 6 }}>
                {hof.map(entry => (
                  <HofThumb key={entry.id} entry={entry} onDelete={() => deleteHofEntry(entry.id)} onLoad={() => loadHofEntry(entry)} />
                ))}
              </div>
            )}
          </div>
        </div>

        {/* Telemetry bar */}
        <div style={{ padding: '8px 14px', borderTop: '1px solid rgba(0,210,230,0.10)', flexShrink: 0, display: 'grid', gridTemplateColumns: '1fr 1fr', gap: '4px 8px', fontSize: 10 }}>
          <div><span style={{ color: 'rgba(0,200,220,0.35)' }}>cand </span><span style={{ color: '#67e8f9' }}>{candidateCount}</span></div>
          <div><span style={{ color: 'rgba(0,200,220,0.35)' }}>N </span><span style={{ color: '#67e8f9' }}>{childN}</span></div>
          <div><span style={{ color: 'rgba(0,200,220,0.35)' }}>scale </span><span style={{ color: '#67e8f9' }}>{(1/Math.sqrt(childN)).toFixed(3)}</span></div>
          <div><span style={{ color: 'rgba(0,200,220,0.35)' }}>time </span><span style={{ color: '#67e8f9' }}>{elapsedStr}</span></div>
          <div style={{ gridColumn: '1 / -1', display: 'flex', alignItems: 'center', gap: 6, marginTop: 2 }}>
            <span style={{ width: 7, height: 7, borderRadius: '50%', background: statusColor, display: 'inline-block', flexShrink: 0 }} />
            <span style={{ color: statusColor }}>{statusText}</span>
          </div>
        </div>
      </div>
    </div>
  );
}
