import { useEffect, useRef, useState, useCallback } from "react";
import { useLocation } from "wouter";

// ─── Integer lattice core ─────────────────────────────────────────────────────

type Cell = { a: number; b: number };
type Shape = Cell[];

const cellKey = (c: Cell) => `${c.a},${c.b}`;
const fromKey = (k: string): Cell => { const [a,b]=k.split(",").map(Number); return {a,b}; };
const shapeToSet = (s: Shape): Set<string> => new Set(s.map(cellKey));
const placementId = (s: Shape): string => s.map(cellKey).sort().join("|");

function rotateCell(c: Cell, r: 0|1|2|3): Cell {
  switch(r){case 0:return{a:c.a,b:c.b};case 1:return{a:-c.b,b:c.a};case 2:return{a:-c.a,b:-c.b};case 3:return{a:c.b,b:-c.a};}
}
const rotateShape = (s: Shape, r: 0|1|2|3): Shape => s.map(c=>rotateCell(c,r));
const translateShape = (s: Shape, da: number, db: number): Shape => s.map(c=>({a:c.a+da,b:c.b+db}));

function getBoundary(occupied: Set<string>): Set<string> {
  const b = new Set<string>();
  for (const k of occupied) {
    const {a,b:bv} = fromKey(k);
    for (const n of [{a:a+1,b:bv},{a:a-1,b:bv},{a,b:bv+1},{a,b:bv-1}]) {
      const nk = cellKey(n);
      if (!occupied.has(nk)) b.add(nk);
    }
  }
  return b;
}

function getValidPlacements(shape: Shape, occupied: Set<string>): Shape[] {
  const boundary = getBoundary(occupied);
  const seen = new Set<string>();
  const result: Shape[] = [];
  for (let r = 0; r < 4; r++) {
    const rotated = rotateShape(shape, r as 0|1|2|3);
    for (const anchor of rotated) {
      for (const bk of boundary) {
        const bt = fromKey(bk);
        const placed = translateShape(rotated, bt.a-anchor.a, bt.b-anchor.b);
        const norm = placementId(placed);
        if (seen.has(norm)) continue;
        seen.add(norm);
        if (placed.some(c=>occupied.has(cellKey(c)))) continue;
        if (!placed.some(c=>boundary.has(cellKey(c)))) continue;
        result.push(placed);
      }
    }
  }
  return result;
}

function findCompleteCover(shape: Shape, occupied: Set<string>, boundary: Set<string>): Shape[] | null {
  const allCandidates = getValidPlacements(shape, occupied);
  const coverIndex = new Map<string,number[]>();
  for (const bk of boundary) coverIndex.set(bk,[]);
  for (let i=0;i<allCandidates.length;i++) {
    for (const c of allCandidates[i]) {
      const ck = cellKey(c);
      if (coverIndex.has(ck)) coverIndex.get(ck)!.push(i);
    }
  }
  const boundaryKeys = [...boundary].sort((x,y)=>(coverIndex.get(x)?.length??0)-(coverIndex.get(y)?.length??0));
  const localOccupied = new Set(occupied);
  const placed: Shape[] = [];
  const placedKeys: string[][] = [];
  const uncovered = new Set(boundary);
  const deadline = Date.now() + 3000;

  function bt(): boolean {
    if (Date.now()>deadline) return false;
    if (uncovered.size===0) return true;
    let target="";
    for (const bk of boundaryKeys) { if(uncovered.has(bk)){target=bk;break;} }
    if (!target) return false;
    const candidateIndices = coverIndex.get(target)??[];
    for (const idx of candidateIndices) {
      const cand = allCandidates[idx];
      if (cand.some(c=>localOccupied.has(cellKey(c)))) continue;
      const keys = cand.map(cellKey);
      for (const k of keys){localOccupied.add(k);uncovered.delete(k);}
      placed.push(cand); placedKeys.push(keys);
      if (bt()) return true;
      placed.pop(); placedKeys.pop();
      for (const k of keys){localOccupied.delete(k);if(boundary.has(k))uncovered.add(k);}
    }
    return false;
  }
  return bt() ? [...placed] : null;
}

// ─── Compute rings, returning cells grouped by ring index ─────────────────────

type RingData = { ring: number; cells: Shape; complete: boolean };
type HeeschData = { heesch: number | "∞"; rings: RingData[]; centerCells: Shape };

function computeRings(shape: Shape, maxRings = 4): HeeschData {
  let occupied = shapeToSet(shape);
  const rings: RingData[] = [];
  for (let r=1;r<=maxRings;r++) {
    const boundary = getBoundary(occupied);
    const cover = findCompleteCover(shape, occupied, boundary);
    if (!cover) {
      // Partial: show what we could place greedily
      const partial = getValidPlacements(shape, occupied).slice(0, 40);
      const partialCells: Cell[] = [];
      const partOcc = new Set(occupied);
      for (const p of partial) {
        if (!p.some(c=>partOcc.has(cellKey(c)))) {
          p.forEach(c=>{partOcc.add(cellKey(c));partialCells.push(c);});
        }
      }
      rings.push({ ring: r, cells: partialCells, complete: false });
      return { heesch: r-1, rings, centerCells: shape };
    }
    const ringCells = cover.flat();
    rings.push({ ring: r, cells: ringCells, complete: true });
    for (const c of ringCells) occupied.add(cellKey(c));
  }
  return { heesch: "∞", rings, centerCells: shape };
}

// ─── Known shapes ─────────────────────────────────────────────────────────────

const SHAPES: Record<string, { label: string; cells: Shape; color: string }> = {
  domino: {
    label: "1×2 Domino",
    color: "#22d3ee",
    cells: [{a:0,b:0},{a:1,b:0}],
  },
  square2x2: {
    label: "2×2 Square",
    color: "#a78bfa",
    cells: [{a:0,b:0},{a:1,b:0},{a:0,b:1},{a:1,b:1}],
  },
  lTromino: {
    label: "L-Tromino",
    color: "#34d399",
    cells: [{a:0,b:0},{a:1,b:0},{a:0,b:1}],
  },
  cross: {
    label: "Cross",
    color: "#fb923c",
    cells: [{a:0,b:0},{a:1,b:0},{a:-1,b:0},{a:0,b:1},{a:0,b:-1}],
  },
};

// Ring colours: center, ring1, ring2, ring3, ring4+partial
const RING_COLORS = ["#f8fafc","#22d3ee","#fbbf24","#f97316","#ef4444"];
const GAP_COLOR = "#7f1d1d";

// ─── Canvas renderer ──────────────────────────────────────────────────────────

function drawRings(
  ctx: CanvasRenderingContext2D,
  w: number,
  h: number,
  data: HeeschData,
  cellSize: number,
) {
  ctx.clearRect(0,0,w,h);
  ctx.fillStyle = "#0a0f1e";
  ctx.fillRect(0,0,w,h);

  const cx = Math.floor(w/2);
  const cy = Math.floor(h/2);
  const gap = Math.max(2, Math.floor(cellSize*0.1));

  function toScreen(c: Cell) {
    return { x: cx + c.a*cellSize, y: cy - c.b*cellSize };
  }

  function drawCell(c: Cell, color: string, alpha=1) {
    const {x,y} = toScreen(c);
    ctx.globalAlpha = alpha;
    ctx.fillStyle = color;
    ctx.beginPath();
    ctx.roundRect(x+gap, y+gap, cellSize-gap*2, cellSize-gap*2, 3);
    ctx.fill();
    ctx.globalAlpha = 1;
  }

  // Draw rings
  for (let ri=0; ri<data.rings.length; ri++) {
    const ring = data.rings[ri];
    const color = ring.complete ? RING_COLORS[ri+1] ?? RING_COLORS[4] : GAP_COLOR;
    for (const c of ring.cells) drawCell(c, color, ring.complete ? 0.75 : 0.45);
  }

  // Draw center on top (always bright)
  for (const c of data.centerCells) drawCell(c, RING_COLORS[0]);

  // Subtle grid dots
  ctx.globalAlpha = 0.07;
  ctx.fillStyle = "#94a3b8";
  const cols = Math.ceil(w/cellSize)+2;
  const rows = Math.ceil(h/cellSize)+2;
  const startA = -Math.floor(cols/2)-1;
  const startB = -Math.floor(rows/2)-1;
  for (let a=startA; a<startA+cols+2; a++) {
    for (let b=startB; b<startB+rows+2; b++) {
      const {x,y} = toScreen({a,b});
      if(x>=-4&&x<=w+4&&y>=-4&&y<=h+4) {
        ctx.beginPath();
        ctx.arc(x+cellSize/2, y+cellSize/2, 1.5, 0, Math.PI*2);
        ctx.fill();
      }
    }
  }
  ctx.globalAlpha = 1;
}

// ─── Component ────────────────────────────────────────────────────────────────

export default function App31() {
  const [, setLocation] = useLocation();
  const canvasRef = useRef<HTMLCanvasElement>(null);
  const [selectedShape, setSelectedShape] = useState<string>("lTromino");
  const [cellSize, setCellSize] = useState(32);
  const [maxRings, setMaxRings] = useState(4);
  const [result, setResult] = useState<HeeschData | null>(null);
  const [computing, setComputing] = useState(false);

  const compute = useCallback(() => {
    const shape = SHAPES[selectedShape];
    if (!shape) return;
    setComputing(true);
    setTimeout(() => {
      const data = computeRings(shape.cells, maxRings);
      setResult(data);
      setComputing(false);
    }, 10);
  }, [selectedShape, maxRings]);

  useEffect(() => { compute(); }, [compute]);

  useEffect(() => {
    if (!result || !canvasRef.current) return;
    const canvas = canvasRef.current;
    const ctx = canvas.getContext("2d");
    if (!ctx) return;
    canvas.width = canvas.offsetWidth * window.devicePixelRatio;
    canvas.height = canvas.offsetHeight * window.devicePixelRatio;
    ctx.scale(window.devicePixelRatio, window.devicePixelRatio);
    drawRings(ctx, canvas.offsetWidth, canvas.offsetHeight, result, cellSize);
  }, [result, cellSize]);

  useEffect(() => {
    const onResize = () => {
      if (!result || !canvasRef.current) return;
      const canvas = canvasRef.current;
      const ctx = canvas.getContext("2d");
      if (!ctx) return;
      canvas.width = canvas.offsetWidth * window.devicePixelRatio;
      canvas.height = canvas.offsetHeight * window.devicePixelRatio;
      ctx.scale(window.devicePixelRatio, window.devicePixelRatio);
      drawRings(ctx, canvas.offsetWidth, canvas.offsetHeight, result, cellSize);
    };
    window.addEventListener("resize", onResize);
    return () => window.removeEventListener("resize", onResize);
  }, [result, cellSize]);

  const shape = SHAPES[selectedShape];

  return (
    <div style={{ position:"fixed", inset:0, background:"#0a0f1e", fontFamily:"Inter, sans-serif", overflow:"hidden" }}>

      {/* Canvas */}
      <canvas
        ref={canvasRef}
        style={{ position:"absolute", inset:0, width:"100%", height:"100%" }}
      />

      {/* Back button */}
      <button
        onClick={() => setLocation("/")}
        style={{
          position:"absolute", top:16, left:16,
          padding:"6px 14px", background:"rgba(255,255,255,0.07)",
          border:"1px solid rgba(255,255,255,0.15)", borderRadius:6,
          color:"#94a3b8", fontSize:12, cursor:"pointer",
        }}
      >
        ← Home
      </button>

      {/* Info panel — top right */}
      <div style={{
        position:"absolute", top:16, right:16,
        background:"rgba(10,15,30,0.88)", border:"1px solid rgba(255,255,255,0.1)",
        borderRadius:10, padding:"14px 18px", minWidth:200,
        backdropFilter:"blur(8px)",
      }}>
        <div style={{ color:"#f8fafc", fontSize:14, fontWeight:700, marginBottom:8 }}>
          {shape?.label}
        </div>

        {computing ? (
          <div style={{ color:"#64748b", fontSize:12 }}>Computing…</div>
        ) : result && (
          <>
            <div style={{
              fontSize:22, fontWeight:800, marginBottom:8,
              color: result.heesch === "∞" ? "#34d399" : "#f97316",
            }}>
              H = {result.heesch}
            </div>

            {/* Legend */}
            <div style={{ display:"flex", flexDirection:"column", gap:4 }}>
              <LegendRow color={RING_COLORS[0]} label={`Center (${result.centerCells.length} cells)`} />
              {result.rings.map((r, i) => (
                <LegendRow
                  key={r.ring}
                  color={r.complete ? (RING_COLORS[i+1]??RING_COLORS[4]) : GAP_COLOR}
                  label={`Ring ${r.ring}: ${r.complete ? `${r.cells.length} cells ✓` : `${r.cells.length} cells (incomplete)`}`}
                />
              ))}
            </div>

            {result.heesch === "∞" && (
              <div style={{ marginTop:8, fontSize:11, color:"#64748b" }}>
                No failure in {maxRings} rings — perfect tiler
              </div>
            )}
          </>
        )}
      </div>

      {/* Controls — bottom */}
      <div style={{
        position:"absolute", bottom:20, left:"50%", transform:"translateX(-50%)",
        background:"rgba(10,15,30,0.88)", border:"1px solid rgba(255,255,255,0.1)",
        borderRadius:10, padding:"12px 16px", backdropFilter:"blur(8px)",
        display:"flex", gap:8, alignItems:"center", flexWrap:"wrap", justifyContent:"center",
      }}>
        {/* Shape selector */}
        {Object.entries(SHAPES).map(([id, s]) => (
          <button
            key={id}
            onClick={() => setSelectedShape(id)}
            style={{
              padding:"6px 12px",
              background: selectedShape===id ? "rgba(255,255,255,0.15)" : "rgba(255,255,255,0.04)",
              border: selectedShape===id ? `1px solid ${s.color}` : "1px solid rgba(255,255,255,0.1)",
              borderRadius:6, color: selectedShape===id ? s.color : "#64748b",
              fontSize:12, fontWeight:600, cursor:"pointer",
            }}
          >
            {s.label}
          </button>
        ))}

        {/* Separator */}
        <div style={{ width:1, height:24, background:"rgba(255,255,255,0.1)" }} />

        {/* Cell size */}
        <div style={{ display:"flex", alignItems:"center", gap:6 }}>
          <span style={{ color:"#64748b", fontSize:11 }}>Size</span>
          <input
            type="range" min={12} max={64} step={4} value={cellSize}
            onChange={e => setCellSize(Number(e.target.value))}
            style={{ width:70, accentColor:"#22d3ee" }}
          />
          <span style={{ color:"#94a3b8", fontSize:11, fontFamily:"monospace" }}>{cellSize}px</span>
        </div>

        {/* Rings */}
        <div style={{ display:"flex", alignItems:"center", gap:6 }}>
          <span style={{ color:"#64748b", fontSize:11 }}>Rings</span>
          <input
            type="range" min={1} max={6} step={1} value={maxRings}
            onChange={e => setMaxRings(Number(e.target.value))}
            style={{ width:70, accentColor:"#22d3ee" }}
          />
          <span style={{ color:"#94a3b8", fontSize:11, fontFamily:"monospace" }}>{maxRings}</span>
        </div>
      </div>
    </div>
  );
}

function LegendRow({ color, label }: { color: string; label: string }) {
  return (
    <div style={{ display:"flex", alignItems:"center", gap:6 }}>
      <div style={{ width:10, height:10, borderRadius:2, background:color, flexShrink:0 }} />
      <span style={{ color:"#94a3b8", fontSize:11 }}>{label}</span>
    </div>
  );
}
