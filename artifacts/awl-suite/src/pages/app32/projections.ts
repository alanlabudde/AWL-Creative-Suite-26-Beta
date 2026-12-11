import { Cell } from './types';

export interface PixelCoord { px: number; py: number; }

// ── EISENSTEIN (hex) projections ──────────────────────────────────────────────

export function toScreen(u: number, v: number, cx: number, cy: number, cellSize: number): PixelCoord {
  return {
    px: cx + cellSize * (u - 0.5 * v),
    py: cy - cellSize * (0.8660254037844386 * v),
  };
}

export function fromScreen(px: number, py: number, cx: number, cy: number, cellSize: number): Cell {
  const v_cont = (2.0 * (cy - py)) / (1.7320508075688772 * cellSize);
  const u_cont = (px - cx) / cellSize + 0.5 * v_cont;
  return { u: Math.round(u_cont), v: Math.round(v_cont) };
}

export function getHexVertices(px: number, py: number, cellSize: number): PixelCoord[] {
  const r = cellSize / 1.7320508075688772;
  const h = r * 0.5;
  const w = r * 0.8660254037844386;
  return [
    { px: px,     py: py - r },
    { px: px + w, py: py - h },
    { px: px + w, py: py + h },
    { px: px,     py: py + r },
    { px: px - w, py: py + h },
    { px: px - w, py: py - h },
  ];
}

// ── GAUSSIAN (square) projections ─────────────────────────────────────────────

export function toScreenSquare(u: number, v: number, cx: number, cy: number, cellSize: number): PixelCoord {
  return { px: cx + u * cellSize, py: cy - v * cellSize };
}

export function fromScreenSquare(px: number, py: number, cx: number, cy: number, cellSize: number): Cell {
  return { u: Math.round((px - cx) / cellSize), v: Math.round((cy - py) / cellSize) };
}

export function getSquareVertices(px: number, py: number, cellSize: number): PixelCoord[] {
  const h = cellSize * 0.5;
  return [
    { px: px - h, py: py - h },
    { px: px + h, py: py - h },
    { px: px + h, py: py + h },
    { px: px - h, py: py + h },
  ];
}

// ── TRIANGLE projections ───────────────────────────────────────────────────────
// Parity p = u%2: 0 → up-pointing ▲ (u even), 1 → down-pointing ▼ (u odd).
// Correct adjacency: ▲(u,v) edge-neighbors are ▼(u+1,v), ▼(u-1,v), ▼(u+1,v-1).
//                    ▼(u,v) edge-neighbors are ▲(u-1,v), ▲(u+1,v), ▲(u-1,v+1).
//
// Forward: px = cx + s*(u+v+1)/2
//          py = cy − s*√3/2*v − s*√3/6*(1+p)

/**
 * Triangle lattice forward projection — exact centroid position.
 * px = cx + s*(u+v+1)/2
 * py = cy − s*√3/2*v − s*√3/6*(1 + (u%2))
 */
export function toScreenTriangle(u: number, v: number, cx: number, cy: number, s: number): PixelCoord {
  const p = ((u % 2) + 2) % 2;  // 0 for ▲ (u even), 1 for ▼ (u odd)
  return {
    px: cx + s * (u + v + 1) / 2,
    py: cy - (s * 0.8660254037844386) * v - (s * 0.28867513459481287) * (1 + p),
  };
}

/**
 * Triangle lattice inverse projection — deconstructs canvas clicks back to (u,v).
 * Uses nearest-centroid search over a local neighbourhood for robustness.
 */
export function fromScreenTriangle(px: number, py: number, cx: number, cy: number, s: number): Cell {
  // A ≈ u+v,  B ≈ v + (1+p)/3  where p = u%2 ∈ {0,1}
  const A = 2 * (px - cx) / s - 1;
  const B = 2 * (cy - py) / (s * 1.7320508075688772);

  // First estimate of v: since B = v + (1+p)/3 ∈ [v+1/3, v+2/3], floor(B-1/3) = v
  const v0 = Math.floor(B - 1 / 3);
  const u0 = Math.round(A - v0);

  // Search ±1 in each direction; find closest centroid
  let bestU = u0, bestV = v0, bestDist = Infinity;
  for (let dv = -1; dv <= 1; dv++) {
    for (let du = -2; du <= 2; du++) {
      const uc = u0 + du;
      const vc = v0 + dv;
      const { px: cpx, py: cpy } = toScreenTriangle(uc, vc, cx, cy, s);
      const dist = (px - cpx) ** 2 + (py - cpy) ** 2;
      if (dist < bestDist) { bestDist = dist; bestU = uc; bestV = vc; }
    }
  }
  return { u: bestU, v: bestV };
}

/**
 * Returns the 3 screen vertices of a triangle cell (u,v).
 * u%2===0 → up-pointing ▲, u%2===1 → down-pointing ▼.
 */
export function getTriangleVertices(u: number, v: number, cx: number, cy: number, s: number): PixelCoord[] {
  const { px, py } = toScreenTriangle(u, v, cx, cy, s);
  const isUp = ((u % 2) + 2) % 2 === 0;  // true when u is even
  const h_apex = s * 0.5773502691896257;   // s*√3/3 — centroid to tip
  const h_base = s * 0.28867513459481287;  // s*√3/6 — centroid to flat edge

  if (isUp) {
    return [
      { px,           py: py - h_apex },
      { px: px - s/2, py: py + h_base },
      { px: px + s/2, py: py + h_base },
    ];
  } else {
    return [
      { px,           py: py + h_apex },
      { px: px - s/2, py: py - h_base },
      { px: px + s/2, py: py - h_base },
    ];
  }
}
