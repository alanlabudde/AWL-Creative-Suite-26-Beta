import { Cell, DivisionConfig, LatticeType } from './types';
import { transformCell, transformCellGaussian, transformCellTriangle } from './canonicals';

export const DIVISION_CONFIGS: DivisionConfig[] = [
  // Triangle (Phase 2)
  { mode: 'x2',    D: 4, M: 2,            label: 'D=4  ×2',  lattice: 'triangle',   available: true  },
  // Eisenstein (hex)
  { mode: 'x2',    D: 4, M: 2,            label: 'D=4  ×2',  lattice: 'eisenstein', available: true  },
  { mode: 'sqrt3', D: 3, M: Math.sqrt(3), label: 'D=3  √3',  lattice: 'eisenstein', available: false },
  { mode: 'sqrt7', D: 7, M: Math.sqrt(7), label: 'D=7  √7',  lattice: 'eisenstein', available: false },
  // Gaussian (square)
  { mode: 'x2',    D: 4, M: 2,            label: 'D=4  ×2',  lattice: 'gaussian',   available: true  },
  { mode: 'sqrt2', D: 2, M: Math.sqrt(2), label: 'D=2  √2',  lattice: 'gaussian',   available: false },
  { mode: 'sqrt5', D: 5, M: Math.sqrt(5), label: 'D=5  √5',  lattice: 'gaussian',   available: false },
];

export function getConfigsForLattice(lattice: LatticeType): DivisionConfig[] {
  return DIVISION_CONFIGS.filter(c => c.lattice === lattice);
}

// ── Square / Hex inflation (×2, same formula) ──────────────────────────────────

export function childrenX2(u: number, v: number): Cell[] {
  return [
    { u: 2 * u,     v: 2 * v     },
    { u: 2 * u + 1, v: 2 * v     },
    { u: 2 * u,     v: 2 * v + 1 },
    { u: 2 * u + 1, v: 2 * v + 1 },
  ];
}

export function computeTargetX2(shape: Cell[]): Cell[] {
  const seen = new Set<string>();
  const result: Cell[] = [];
  for (const { u, v } of shape) {
    for (const c of childrenX2(u, v)) {
      const k = `${c.u},${c.v}`;
      if (!seen.has(k)) { seen.add(k); result.push(c); }
    }
  }
  return result;
}

// ── Triangle inflation (×2, parity-aware) ─────────────────────────────────────

/**
 * D=4 (×2 linear) coset decomposition for triangular lattice.
 * Up-pointing parent ▲ (u even) → 3▲ + 1▼ children.
 * Down-pointing parent ▼ (u odd) → 3▼ + 1▲ children.
 * Parity is u%2 (not (u+v)%2). Derived from (i,j,p) mapping: u=2i+p, v=j.
 */
export function inflateD4Triangle(u: number, v: number): Cell[] {
  const ub = 2 * u;
  const vb = 2 * v;
  if (((u % 2) + 2) % 2 === 0) {
    // Up-pointing parent ▲ (u even)
    return [
      { u: ub,     v: vb     },  // ▲
      { u: ub + 1, v: vb     },  // ▼ central
      { u: ub + 2, v: vb     },  // ▲
      { u: ub,     v: vb + 1 },  // ▲
    ];
  } else {
    // Down-pointing parent ▼ (u odd): 3▼ + 1▲ children
    // Derived from vertex geometry: large ▼ has vertices V(2i+2,2j),V(2i+2,2j+2),V(2i,2j+2)
    return [
      { u: ub,     v: vb + 1 },  // ▲ central
      { u: ub - 1, v: vb + 1 },  // ▼
      { u: ub + 1, v: vb     },  // ▼
      { u: ub + 1, v: vb + 1 },  // ▼
    ];
  }
}

export function computeTargetTriangle(shape: Cell[]): Cell[] {
  const seen = new Set<string>();
  const result: Cell[] = [];
  for (const { u, v } of shape) {
    for (const c of inflateD4Triangle(u, v)) {
      const k = `${c.u},${c.v}`;
      if (!seen.has(k)) { seen.add(k); result.push(c); }
    }
  }
  return result;
}

/** Route to the correct target-inflation function by lattice. */
export function computeTarget(shape: Cell[], lattice: LatticeType): Cell[] {
  return lattice === 'triangle' ? computeTargetTriangle(shape) : computeTargetX2(shape);
}

// ── Orientation utilities ──────────────────────────────────────────────────────

function getTransformFn(lattice: LatticeType) {
  if (lattice === 'gaussian') return transformCellGaussian;
  if (lattice === 'triangle') return transformCellTriangle;
  return transformCell;
}

function getOrientationCount(lattice: LatticeType): number {
  return lattice === 'gaussian' ? 8 : 12;
}

// For the triangle lattice, u must be shifted by an EVEN amount when normalizing.
// Odd shifts flip ▲/▼ parity on every cell, turning a coherent shape incoherent.
// evenFloor(n): largest even integer ≤ n.
function evenFloor(n: number): number {
  return n - (((n % 2) + 2) % 2);
}

export function getUniqueOrientations(shape: Cell[], lattice: LatticeType): Cell[][] {
  const seen = new Set<string>();
  const result: Cell[][] = [];
  const transform = getTransformFn(lattice);
  const numOr = getOrientationCount(lattice);

  for (let o = 0; o < numOr; o++) {
    const oriented = shape.map(c => transform(c, o));
    const uMin = Math.min(...oriented.map(c => c.u));
    const vMin = Math.min(...oriented.map(c => c.v));
    // Triangle: shift u only by an even amount to preserve ▲/▼ parity.
    const uShift = lattice === 'triangle' ? evenFloor(uMin) : uMin;
    const norm = oriented
      .map(c => ({ u: c.u - uShift, v: c.v - vMin }))
      .sort((a, b) => a.u - b.u || a.v - b.v);
    const fp = norm.map(c => `${c.u},${c.v}`).join('|');
    if (!seen.has(fp)) { seen.add(fp); result.push(norm); }
  }
  return result;
}

export function extractTransform(
  shape: Cell[], placement: Cell[], lattice: LatticeType,
): { o: number; t: Cell } | null {
  const transform = getTransformFn(lattice);
  const numOr = getOrientationCount(lattice);
  const sortFn = (a: Cell, b: Cell) => a.u - b.u || a.v - b.v;
  const placementSorted = [...placement].sort(sortFn);

  for (let o = 0; o < numOr; o++) {
    const rotSorted = [...shape.map(c => transform(c, o))].sort(sortFn);
    const du = placementSorted[0].u - rotSorted[0].u;
    const dv = placementSorted[0].v - rotSorted[0].v;
    const match = rotSorted.every((c, i) =>
      c.u + du === placementSorted[i].u && c.v + dv === placementSorted[i].v);
    if (match) return { o, t: { u: du, v: dv } };
  }
  return null;
}

export function applyTransform(c: Cell, o: number, t: Cell, lattice: LatticeType): Cell {
  const r = getTransformFn(lattice)(c, o);
  return { u: r.u + t.u, v: r.v + t.v };
}
