// Triangular Grid lattice — Phase 1 primary implementation.
//
// Mathematical basis:
//   Three families of parallel lines at 30°, 90°, 150° normal directions.
//   Spacing between lines = √3/2 × scale (so triangle side = scale pixels).
//   Intersection points form a standard equilateral-triangle tessellation.
//
// Ancestor shape:
//   Sphinx hexiamond — the only hexiamond that is a rep-tile (rep-4).
//   Composed of 6 equilateral unit triangles: a large upward triangle (4 units)
//   plus a left-leaning rhombus (2 units) on its upper-right.
//   Vertices are pre-centred on the reflex (concave) vertex so that all 7
//   polygon vertices land EXACTLY on triangular lattice intersections.
//
// Coordinate convention:
//   Unit coords use math y-up.  buildConfig applies a y-flip (cy - v.y*scale)
//   so the sphinx base appears at the bottom of the canvas as expected.
//
// Rep-tile property:
//   The sphinx divides into 4 half-scale copies of itself.
//   Two copies keep the same orientation; two are rotated 180°.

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
const _h = Math.sqrt(3) / 2; // height of unit equilateral triangle

// Grid line normal angles for a triangular tessellation.
// These three families (at 30°, 90°, 150°) produce equilateral triangles
// of side = scale when the inter-line spacing is √3/2 × scale.
const GRID_ANGLES_DEG = [30, 90, 150];
const GRID_SPACING = _h; // multiply by scale to get pixel spacing

// Child angles: multiples of 60° plus 180° flip
const CHILD_ANGLES = [0, 60, 120, 180, 240, 300];

// Child scales: halving area = scale ÷ √(rep count); rep-4 → ½
const CHILD_SCALES = [0.5, 1 / Math.sqrt(3), 1];

// ---------------------------------------------------------------------------
// Sphinx hexiamond vertices in unit coordinates (math y-up).
//
// The shape is centred on the reflex vertex (concave notch) so that the
// defaultAnchor (0,0) is a triangular lattice node, giving exact alignment.
//
// Triangular lattice node (I, J) maps to unit coords: (I + J/2, -J · √3/2)
// Each vertex below satisfies this formula for integer I, J:
//
//   Vertex        unit coords     lattice (I, J)
//   bottom-left   (-1.5, -√3/2)      (-2,  1)
//   bottom-right  ( 0.5, -√3/2)      ( 0,  1)
//   reflex notch  (  0,     0  )      ( 0,  0)  ← anchor
//   notch right   (  1,     0  )      ( 1,  0)
//   upper-right   ( 0.5,  √3/2)      ( 1, -1)
//   upper-left    (-0.5,  √3/2)      ( 0, -1)
//   left side     ( -1,     0  )      (-1,  0)
//
// Shape description: large upward triangle (bottom-left, bottom-right,
// upper-left, plus the interior) plus a right-side rhombus (notch right,
// upper-right, and the two notch vertices).
// ---------------------------------------------------------------------------
const SPHINX_UNIT: Point[] = [
  { x: -1.5, y: -_h },  // bottom-left of base
  { x:  0.5, y: -_h },  // bottom-right of base
  { x:  0,   y:  0  },  // reflex vertex (concave notch) — anchor point
  { x:  1,   y:  0  },  // right of rhombus
  { x:  0.5, y:  _h },  // upper-right
  { x: -0.5, y:  _h },  // upper-left (apex region)
  { x: -1,   y:  0  },  // left mid-point
];

// ---------------------------------------------------------------------------
// Node generation
//
// Iterates over all integer (I, J) pairs and computes the canvas position:
//   x = bounds.cx + I · scale + J · scale/2
//   y = bounds.cy + J · (√3/2) · scale   (canvas y-down)
//
// Only nodes inside the viewport (with margin) are included.
// ---------------------------------------------------------------------------
function generateTriangularNodes(bounds: Bounds, scale: number): Point[] {
  const rowH = _h * scale;
  const rowRange = Math.ceil(bounds.height / 2 / rowH) + 3;
  const colRange = Math.ceil(bounds.width / 2 / scale) + 3;

  const nodes: Point[] = [];
  for (let j = -rowRange; j <= rowRange; j++) {
    for (let i = -colRange; i <= colRange; i++) {
      const x = bounds.cx + i * scale + j * (scale / 2);
      const y = bounds.cy + j * rowH;
      const margin = scale * 2;
      if (x < -margin || x > bounds.width + margin) continue;
      if (y < -margin || y > bounds.height + margin) continue;
      nodes.push({ x, y });
    }
  }
  return nodes;
}

function snapToGrid(pt: Point, nodes: Point[]): Point {
  return nearestNode(pt, nodes);
}

// ---------------------------------------------------------------------------
// Candidate shapes
//
// All vertices in the same unit-coord system as SPHINX_UNIT (math y-up,
// anchor at origin = canvas centre).  Every vertex is an exact lattice node
// so the polygon can be reproduced by clicking intersections in draw mode.
//
// Node (I,J) → unit coords: x = I + J/2,  y = -J · (√3/2)
// ---------------------------------------------------------------------------

// Equilateral triangle, side 2 — centred near origin, all three vertices
// are lattice nodes: (-1,0)=(I=-1,J=0), (1,0)=(I=1,J=0), (0,2h)=(I=1,J=-2)
const TRIANGLE_UNIT: Point[] = [
  { x: -1,   y:  0       },   // left  vertex
  { x:  1,   y:  0       },   // right vertex
  { x:  0,   y:  2 * _h  },   // apex
];

// Regular hexagon, side 1 — centred at origin, 6 unit-triangle steps
// (1,0)=(I=1,J=0), (0.5,h)=(I=1,J=-1), (-0.5,h)=(I=0,J=-1),
// (-1,0)=(I=-1,J=0), (-0.5,-h)=(I=-1,J=1), (0.5,-h)=(I=0,J=1)
const HEXAGON_UNIT: Point[] = [
  { x:  1,    y:  0   },
  { x:  0.5,  y:  _h  },
  { x: -0.5,  y:  _h  },
  { x: -1,    y:  0   },
  { x: -0.5,  y: -_h  },
  { x:  0.5,  y: -_h  },
];

// ---------------------------------------------------------------------------
// Register
// ---------------------------------------------------------------------------
const triangularGrid: LatticeDefinition = {
  id: 'triangular',
  label: 'Triangular (Δ)',
  ratio: Math.sqrt(3),
  gridAngles: GRID_ANGLES_DEG,
  gridSpacing: GRID_SPACING,
  spacing: 1,
  description: 'Equilateral triangle tessellation · 6-fold symmetry',
  implemented: true,
  defaultAncestor: TRIANGLE_UNIT,
  defaultAnchor: { x: 0, y: 0 },
  childScales: CHILD_SCALES,
  childAngles: CHILD_ANGLES,
  generateNodes: generateTriangularNodes,
  snapToGrid,
  candidates: [
    { name: 'Equilateral Triangle', verts: TRIANGLE_UNIT  },
    { name: 'Hexagon',              verts: HEXAGON_UNIT   },
  ],
};

registerLattice(triangularGrid);

export default triangularGrid;
