// Square Grid lattice — secondary implementation for rep-tile search.
//
// Grid:  axis-aligned square tessellation; spacing = scale pixels.
// Ancestor: L-tromino (3 unit squares in an L-shape).
//   Vertices (CCW, math y-up, anchor at corner origin):
//   (0,0), (2,0), (2,1), (1,1), (1,2), (0,2)
//   Area = 3 unit² — an exact rep-4 shape (4 half-scale copies tile it).
//
// Coordinate convention: same y-flip as triangularGrid
//   (buildConfig applies cy - v.y × scale).

import {
  registerLattice,
  nearestNode,
  type LatticeDefinition,
  type Point,
  type Bounds,
} from './index';

// ---------------------------------------------------------------------------
// Node generation — square lattice, (I, J) → pixel (cx + I·scale, cy + J·scale)
// ---------------------------------------------------------------------------
function generateSquareNodes(bounds: Bounds, scale: number): Point[] {
  const rowRange = Math.ceil(bounds.height / 2 / scale) + 3;
  const colRange = Math.ceil(bounds.width / 2 / scale) + 3;
  const margin = scale * 2;
  const nodes: Point[] = [];
  for (let j = -rowRange; j <= rowRange; j++) {
    for (let i = -colRange; i <= colRange; i++) {
      const x = bounds.cx + i * scale;
      const y = bounds.cy + j * scale;
      if (x < -margin || x > bounds.width + margin) continue;
      if (y < -margin || y > bounds.height + margin) continue;
      nodes.push({ x, y });
    }
  }
  return nodes;
}

// ---------------------------------------------------------------------------
// Candidate shapes — unit coords (math y-up, anchor at origin)
// ---------------------------------------------------------------------------

// L-tromino: 3 unit squares in an L, anchor at bottom-left corner.
// Vertices trace the boundary CCW in math y-up coords.
const LTROMINO_UNIT: Point[] = [
  { x: 0, y: 0 },   // bottom-left (anchor)
  { x: 2, y: 0 },   // bottom-right
  { x: 2, y: 1 },   // notch right
  { x: 1, y: 1 },   // notch inner
  { x: 1, y: 2 },   // top-right
  { x: 0, y: 2 },   // top-left
];

// 2×2 square — rep-4 trivially (4 unit squares)
const SQUARE_UNIT: Point[] = [
  { x: 0, y: 0 },
  { x: 2, y: 0 },
  { x: 2, y: 2 },
  { x: 0, y: 2 },
];

// P-pentomino (5 unit squares) — rep-4 candidate
const P_PENTO_UNIT: Point[] = [
  { x: 0, y: 0 },
  { x: 2, y: 0 },
  { x: 2, y: 2 },
  { x: 1, y: 2 },
  { x: 1, y: 3 },
  { x: 0, y: 3 },
];

// ---------------------------------------------------------------------------
// Register
// ---------------------------------------------------------------------------
const squareGrid: LatticeDefinition = {
  id: 'square',
  label: 'Square (□)',
  ratio: Math.SQRT2,
  gridAngles: [0, 90],
  gridSpacing: 1.0,
  spacing: 1,
  description: 'Axis-aligned square tessellation · L-tromino ancestor · rep-4',
  implemented: true,
  defaultAncestor: LTROMINO_UNIT,
  defaultAnchor: { x: 0, y: 0 },
  childScales: [0.5, 1 / Math.SQRT2, 1],
  childAngles: [0, 90, 180, 270],
  generateNodes: generateSquareNodes,
  snapToGrid: (pt: Point, nodes: Point[]) => nearestNode(pt, nodes),
  candidates: [
    { name: 'L-tromino',   verts: LTROMINO_UNIT  },
    { name: '2×2 Square',  verts: SQUARE_UNIT    },
    { name: 'P-pentomino', verts: P_PENTO_UNIT   },
  ],
};

registerLattice(squareGrid);

export default squareGrid;
