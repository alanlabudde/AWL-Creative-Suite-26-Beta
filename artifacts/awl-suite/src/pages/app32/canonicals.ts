// ============================================================
// CANONICAL FORM — Eisenstein lattice, 12 orientations (6 rotations × 2 reflections)
// All formulas verified against Eisenstein rotation algebra.
// Used by all engines for shape deduplication and fingerprinting.
// ============================================================

import { Cell } from './types';

/**
 * Apply one of 12 Eisenstein symmetry orientations to a cell.
 * orientationIndex 0-5: pure rotations (60° steps).
 * orientationIndex 6-11: reflection then rotation.
 */
export function transformCell(cell: Cell, orientationIndex: number): Cell {
  const { u, v } = cell;
  const rotation = orientationIndex % 6;
  const isReflected = orientationIndex >= 6;

  // Reflection: swap u and v (mirror across u=v line)
  let tu = isReflected ? v : u;
  let tv = isReflected ? u : v;

  // Exact integer 60° rotation steps
  switch (rotation) {
    case 0: return { u: tu,       v: tv       };
    case 1: return { u: tu - tv,  v: tu       };
    case 2: return { u: -tv,      v: tu - tv  };
    case 3: return { u: -tu,      v: -tv      };
    case 4: return { u: tv - tu,  v: -tu      };
    case 5: return { u: tv,       v: tv - tu  };
    default: return { u: tu,      v: tv       };
  }
}

/**
 * Apply one of 8 Gaussian (square lattice) symmetry orientations.
 * orientationIndex 0-3: pure rotations (90° steps).
 * orientationIndex 4-7: reflection then rotation.
 */
export function transformCellGaussian(cell: Cell, orientationIndex: number): Cell {
  const { u: x, v: y } = cell;
  const rotation = orientationIndex % 4;
  const isReflected = orientationIndex >= 4;

  let tx = isReflected ? y : x;
  let ty = isReflected ? x : y;

  switch (rotation) {
    case 0: return { u: tx,  v: ty  };
    case 1: return { u: -ty, v: tx  };
    case 2: return { u: -tx, v: -ty };
    case 3: return { u: ty,  v: -tx };
    default: return { u: tx, v: ty  };
  }
}

/**
 * Apply one of 12 triangular lattice symmetry orientations to a cell.
 * orientationIndex 0-5: pure rotations (60° steps via generator R).
 * orientationIndex 6-11: chiral reflection then rotation.
 * Generator R: p=((u%2)+2)%2, u'=-(2v+p+1), v'=floor((u+1)/2)+v
 * Reflection: v → -v - p  (preserves u, hence preserves ▲/▼ parity)
 */
export function transformCellTriangle(cell: Cell, orientationIndex: number): Cell {
  let u = cell.u;
  let v = cell.v;

  if (orientationIndex >= 6) {
    // Correct reflection: about vertical axis → (u,v) → (-u−2v−2, v)
    // This preserves ▲/▼ parity (even/odd u) and maps lattice cells to lattice cells.
    // The old formula (v = -v − p) was wrong — it produced disconnected shapes.
    u = -u - 2 * v - 2;
    // v is unchanged
  }

  const rotation = orientationIndex % 6;
  if (rotation === 0) return { u, v };

  let u_curr = u;
  let v_curr = v;
  for (let step = 0; step < rotation; step++) {
    const p = ((u_curr % 2) + 2) % 2;
    const next_u = -(2 * v_curr + p + 1);
    const next_v = Math.floor((u_curr + 1) / 2) + v_curr;
    u_curr = next_u;
    v_curr = next_v;
  }

  return { u: u_curr, v: v_curr };
}

/**
 * Canonical fingerprint for any triangular polyiamond (12 orientations).
 */
// For the triangle lattice, normalization MUST shift u by an even amount only.
// Shifting by odd du flips every cell's ▲/▼ parity, making distinct orientations
// look identical and producing geometrically incoherent shapes.
// evenFloor(n) = largest even integer ≤ n.
function evenFloor(n: number): number {
  return n - (((n % 2) + 2) % 2);
}

export function getCanonicalFingerprintTriangle(shape: Cell[]): string {
  if (shape.length === 0) return '';
  let best: Cell[] | null = null;

  for (let o = 0; o < 12; o++) {
    const oriented = shape.map(c => transformCellTriangle(c, o));
    const uMin = Math.min(...oriented.map(c => c.u));
    const vMin = Math.min(...oriented.map(c => c.v));
    // Shift u by the largest even number ≤ uMin so parity is preserved.
    const uShift = evenFloor(uMin);
    const normalized = oriented
      .map(c => ({ u: c.u - uShift, v: c.v - vMin }))
      .sort((a, b) => a.u - b.u || a.v - b.v);

    if (best === null || isLexSmaller(normalized, best)) {
      best = normalized;
    }
  }

  return best!.map(c => `${c.u},${c.v}`).join('|');
}

function isLexSmaller(a: Cell[], b: Cell[]): boolean {
  for (let i = 0; i < a.length; i++) {
    if (a[i].u !== b[i].u) return a[i].u < b[i].u;
    if (a[i].v !== b[i].v) return a[i].v < b[i].v;
  }
  return false;
}

/**
 * Canonical fingerprint for any Eisenstein polyform.
 * Invariant under all 12 orientations and any translation.
 */
export function getCanonicalFingerprint(shape: Cell[]): string {
  if (shape.length === 0) return '';
  let best: Cell[] | null = null;

  for (let o = 0; o < 12; o++) {
    const oriented = shape.map(c => transformCell(c, o));
    const uMin = Math.min(...oriented.map(c => c.u));
    const vMin = Math.min(...oriented.map(c => c.v));
    const normalized = oriented
      .map(c => ({ u: c.u - uMin, v: c.v - vMin }))
      .sort((a, b) => a.u - b.u || a.v - b.v);

    if (best === null || isLexSmaller(normalized, best)) {
      best = normalized;
    }
  }

  return best!.map(c => `${c.u},${c.v}`).join('|');
}

/**
 * Canonical fingerprint for Gaussian polyominoes (8 orientations).
 */
export function getCanonicalFingerprintGaussian(shape: Cell[]): string {
  if (shape.length === 0) return '';
  let best: Cell[] | null = null;

  for (let o = 0; o < 8; o++) {
    const oriented = shape.map(c => transformCellGaussian(c, o));
    const uMin = Math.min(...oriented.map(c => c.u));
    const vMin = Math.min(...oriented.map(c => c.v));
    const normalized = oriented
      .map(c => ({ u: c.u - uMin, v: c.v - vMin }))
      .sort((a, b) => a.u - b.u || a.v - b.v);

    if (best === null || isLexSmaller(normalized, best)) {
      best = normalized;
    }
  }

  return best!.map(c => `${c.u},${c.v}`).join('|');
}
