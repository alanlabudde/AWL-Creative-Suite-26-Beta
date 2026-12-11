// Golden Ratio Pentagrid lattice — Phase 1 reference implementation.
//
// Mathematical basis:
//   φ = (1 + √5) / 2 ≈ 1.618 (Golden Ratio)
//   Grid: 5 families of parallel lines at 0°, 36°, 72°, 108°, 144° (Pentagrid)
//   Vertex snapping: a point snaps to the nearest intersection of any two
//   non-parallel grid-line families.
//
// Ancestor shape:
//   Sphinx hexiamond — the classic rep-tile made of 6 equilateral triangles.
//   Polygon vertices verified via shoelace theorem: area = 6 × (√3/4) = 3√3/2
//   for unit triangle side = 1. The sphinx is non-convex (one reflex vertex).
//
// Rep-tile property:
//   The sphinx can be divided into 4 smaller copies of itself (scale ½).
//   Our hunter searches for NEW arrangements, starting from this known ancestor.

import {
  registerLattice,
  nearestNode,
  type LatticeDefinition,
  type Point,
  type Bounds,
} from './index';

// ---------------------------------------------------------------------------
// Constants
// ---------------------------------------------------------------------------
export const PHI = (1 + Math.sqrt(5)) / 2; // ≈ 1.618033988749895

// Pentagrid: 5 families of lines at multiples of 36°
const GRID_ANGLES_DEG = [0, 36, 72, 108, 144];

// Valid child scale factors: powers of φ from φ^-2 to φ^2 in 0.5 steps
const CHILD_SCALES: number[] = [
  Math.pow(PHI, -2),   // ≈ 0.382
  Math.pow(PHI, -1.5), // ≈ 0.486
  Math.pow(PHI, -1),   // ≈ 0.618
  Math.pow(PHI, -0.5), // ≈ 0.786
  1,
  Math.pow(PHI, 0.5),  // ≈ 1.272
  Math.pow(PHI, 1),    // ≈ 1.618
  Math.pow(PHI, 1.5),  // ≈ 2.058
  Math.pow(PHI, 2),    // ≈ 2.618
];

// Valid rotation steps: multiples of 36° (Pentagrid symmetry)
const CHILD_ANGLES: number[] = [0, 36, 72, 108, 144, 180, 216, 252, 288, 324];

// ---------------------------------------------------------------------------
// Sphinx hexiamond vertices (normalised, unit equilateral triangle side = 1)
//
// Derivation: two parallelograms sharing an edge.
//   Lower parallelogram:  (0,0),(2,0),(1.5,h),(0.5,h)  — triangles T1,T2,T3
//   Upper parallelogram:  (0.5,h),(2.5,h),(2,2h),(1,2h) — triangles T4,T5,T6
// Shared edge: (0.5,h)→(1.5,h) (interior after union)
// Outer polygon (7 vertices, CCW): area = 3√3/2 ✓
// ---------------------------------------------------------------------------
const _h = Math.sqrt(3) / 2; // height of unit equilateral triangle

const SPHINX_UNIT: Point[] = [
  { x: 0,   y: 0      },
  { x: 2,   y: 0      },
  { x: 1.5, y: _h     }, // reflex vertex (concave notch on right side)
  { x: 2.5, y: _h     },
  { x: 2,   y: 2 * _h },
  { x: 1,   y: 2 * _h },
  { x: 0.5, y: _h     },
];

// ---------------------------------------------------------------------------
// Pentagrid node generation
//
// Strategy: for each pair of non-parallel grid families (i,j), compute the
// intersection of line n_i from family i and line n_j from family j, for a
// range of integer indices n_i, n_j centred on the viewport. This gives the
// full set of valid Pentagrid vertices.
//
// Line equation for family k at index n:
//   x·cos(θ_k) + y·sin(θ_k) = n · spacing
//
// Intersection of (family i, index n_i) and (family j, index n_j):
//   det = sin(θ_j - θ_i)
//   x = (n_i·sin(θ_j) - n_j·sin(θ_i)) · spacing / det
//   y = (n_j·cos(θ_i) - n_i·cos(θ_j)) · spacing / det
// ---------------------------------------------------------------------------

export function generatePentagridNodes(bounds: Bounds, scale: number): Point[] {
  const spacing = scale; // 1 normalised unit = scale pixels
  const halfDiag = Math.sqrt(bounds.width * bounds.width + bounds.height * bounds.height) / 2;
  // How many line indices do we need on each side to cover the viewport?
  const lineRange = Math.ceil(halfDiag / spacing) + 2;

  const angles = GRID_ANGLES_DEG.map(d => (d * Math.PI) / 180);
  const cos = angles.map(Math.cos);
  const sin = angles.map(Math.sin);

  const seen = new Set<string>();
  const nodes: Point[] = [];

  for (let i = 0; i < 5; i++) {
    for (let j = i + 1; j < 5; j++) {
      const det = sin[j] * cos[i] - sin[i] * cos[j]; // = sin(θ_j - θ_i)
      if (Math.abs(det) < 1e-10) continue; // parallel (shouldn't happen with 36° spacing)

      for (let ni = -lineRange; ni <= lineRange; ni++) {
        for (let nj = -lineRange; nj <= lineRange; nj++) {
          // Intersection in viewport-centred coords
          const x = bounds.cx + (ni * sin[j] - nj * sin[i]) * spacing / det;
          const y = bounds.cy + (nj * cos[i] - ni * cos[j]) * spacing / det;

          // Clip to viewport with margin
          const margin = spacing * 2;
          if (x < -margin || x > bounds.width + margin) continue;
          if (y < -margin || y > bounds.height + margin) continue;

          // Deduplicate (round to ~0.5px precision)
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
// Snap to nearest Pentagrid node
// ---------------------------------------------------------------------------
function snapToGrid(pt: Point, nodes: Point[]): Point {
  return nearestNode(pt, nodes);
}

// ---------------------------------------------------------------------------
// Register
// ---------------------------------------------------------------------------
const goldenPentagrid: LatticeDefinition = {
  id: 'golden',
  label: 'Golden (φ)',
  ratio: PHI,
  gridAngles: GRID_ANGLES_DEG,
  spacing: 1,
  description: 'Five-fold Pentagrid · φ ≈ 1.618',
  implemented: true,
  defaultAncestor: SPHINX_UNIT,
  childScales: CHILD_SCALES,
  childAngles: CHILD_ANGLES,
  generateNodes: generatePentagridNodes,
  snapToGrid,
  candidates: [
    { name: 'Sphinx', verts: SPHINX_UNIT },
  ],
};

registerLattice(goldenPentagrid);

export default goldenPentagrid;
