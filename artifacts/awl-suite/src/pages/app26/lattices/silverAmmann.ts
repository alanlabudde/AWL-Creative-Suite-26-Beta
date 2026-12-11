// Silver Ratio — Ammann-Beenker lattice (Phase 2 → implemented).
//
// Mathematical basis:
//   δS = 1 + √2 ≈ 2.41421 (Silver Ratio)
//   Grid: 4 families of parallel lines at 0°, 45°, 90°, 135°
//   Symmetry: 8-fold octagonal (Ammann-Beenker quasicrystal)
//
// Node generation:
//   Same line-intersection algorithm as the Golden Pentagrid, but with
//   4 families (C(4,2) = 6 pairs) instead of 5.
//
// Prototiles (Ammann-Beenker):
//   Square: side = 1, all angles 90°
//   Thin rhombus: side = 1, angles 45° and 135°
//   Together they tile the plane aperiodically.

import {
  registerLattice,
  nearestNode,
  type LatticeDefinition,
  type Point,
  type Bounds,
} from './index';

const SILVER = 1 + Math.sqrt(2); // ≈ 2.41421356

// 4 grid families at 45° intervals
const GRID_ANGLES_DEG = [0, 45, 90, 135];

// Child scales: powers of δS
const CHILD_SCALES: number[] = [
  Math.pow(SILVER, -2),   // ≈ 0.172
  Math.pow(SILVER, -1),   // ≈ 0.414
  1,
  Math.pow(SILVER, 1),    // ≈ 2.414
  Math.pow(SILVER, 2),    // ≈ 5.828
];

// Child angles: multiples of 45° (8-fold symmetry)
const CHILD_ANGLES: number[] = [0, 45, 90, 135, 180, 225, 270, 315];

// ---------------------------------------------------------------------------
// Ammann-Beenker node generation
//
// Identical algorithm to the Golden Pentagrid, but with 4 families.
// Line equation for family k at index n:
//   x·cos(θ_k) + y·sin(θ_k) = n · spacing
//
// Intersection of (family i, index ni) and (family j, index nj):
//   det = sin(θ_j)·cos(θ_i) - sin(θ_i)·cos(θ_j)
//   x   = cx + (ni·sin(θ_j) - nj·sin(θ_i)) · spacing / det
//   y   = cy + (nj·cos(θ_i) - ni·cos(θ_j)) · spacing / det
// ---------------------------------------------------------------------------
function generateAmmannNodes(bounds: Bounds, scale: number): Point[] {
  const spacing = scale;
  const halfDiag = Math.sqrt(bounds.width * bounds.width + bounds.height * bounds.height) / 2;
  const lineRange = Math.ceil(halfDiag / spacing) + 2;

  const angles = GRID_ANGLES_DEG.map(d => (d * Math.PI) / 180);
  const cos = angles.map(Math.cos);
  const sin = angles.map(Math.sin);

  const seen = new Set<string>();
  const nodes: Point[] = [];

  for (let i = 0; i < 4; i++) {
    for (let j = i + 1; j < 4; j++) {
      const det = sin[j] * cos[i] - sin[i] * cos[j];
      if (Math.abs(det) < 1e-10) continue; // parallel families

      for (let ni = -lineRange; ni <= lineRange; ni++) {
        for (let nj = -lineRange; nj <= lineRange; nj++) {
          const x = bounds.cx + (ni * sin[j] - nj * sin[i]) * spacing / det;
          const y = bounds.cy + (nj * cos[i] - ni * cos[j]) * spacing / det;

          const margin = spacing * 2;
          if (x < -margin || x > bounds.width + margin) continue;
          if (y < -margin || y > bounds.height + margin) continue;

          const key = `${Math.round(x * 2)},${Math.round(y * 2)}`;
          if (seen.has(key)) continue;
          seen.add(key);
          nodes.push({ x, y });
        }
      }
    }
  }

  return nodes;
}

// ---------------------------------------------------------------------------
// Candidate shapes (unit coords, math y-up, CCW)
// ---------------------------------------------------------------------------

// Ammann-Beenker unit square (side = 1)
const SQUARE_UNIT: Point[] = [
  { x: 0, y: 0 },
  { x: 1, y: 0 },
  { x: 1, y: 1 },
  { x: 0, y: 1 },
];

// Ammann-Beenker thin rhombus (side = 1, angles 45° / 135°)
// Vertices: origin, unit right, unit right + unit at 45°, unit at 45°
const _r45 = Math.SQRT2 / 2; // sin45° = cos45° = √2/2
const RHOMBUS_UNIT: Point[] = [
  { x: 0,        y: 0        },
  { x: 1,        y: 0        },
  { x: 1 + _r45, y: _r45     },
  { x: _r45,     y: _r45     },
];

// ---------------------------------------------------------------------------
// Register
// ---------------------------------------------------------------------------
const silverAmmann: LatticeDefinition = {
  id: 'silver',
  label: 'Silver (δS)',
  ratio: SILVER,
  gridAngles: GRID_ANGLES_DEG,
  spacing: 1,
  description: 'Ammann-Beenker octagonal grid · δS ≈ 2.414',
  implemented: true,
  defaultAncestor: SQUARE_UNIT,
  childScales: CHILD_SCALES,
  childAngles: CHILD_ANGLES,
  generateNodes: generateAmmannNodes,
  snapToGrid(pt: Point, nodes: Point[]): Point { return nearestNode(pt, nodes); },
  candidates: [
    { name: 'Square',   verts: SQUARE_UNIT  },
    { name: 'Rhombus',  verts: RHOMBUS_UNIT },
  ],
};

registerLattice(silverAmmann);
export default silverAmmann;
