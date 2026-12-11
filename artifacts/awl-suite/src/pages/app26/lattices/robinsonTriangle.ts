// Robinson Triangle lattice (Phase 2 → implemented).
//
// Mathematical basis:
//   φ ≈ 1.618 (Golden Ratio), same node set as the Golden Pentagrid.
//   Two triangle types form the Penrose P3 / P2 tiling:
//     Thick (golden gnomon): angles 36°-72°-72°, base=1, legs=φ
//     Thin  (silver gnomon): angles 36°-36°-108°, base=φ, legs=1
//   Composite shapes:
//     Kite : two thick triangles → angles 72°-72°-72°-144°
//     Dart : two thin  triangles → angles 36°-72°-36°-216° (reflex at notch)
//
// Node generation:
//   Robinson triangle vertices ARE the Penrose (Pentagrid) vertex set.
//   We reuse generatePentagridNodes from goldenPentagrid.

import {
  registerLattice,
  nearestNode,
  type LatticeDefinition,
  type Point,
  type Bounds,
} from './index';
import { generatePentagridNodes, PHI } from './goldenPentagrid';

// ---------------------------------------------------------------------------
// Trig constants (exact where possible)
// ---------------------------------------------------------------------------
const _sin36 = Math.sin((36 * Math.PI) / 180);  // = sqrt(1 - (φ/2)²) ≈ 0.5878
const _cos36 = PHI / 2;                          // cos36° = φ/2 (exact)   ≈ 0.8090
const _sin72 = Math.sin((72 * Math.PI) / 180);   // = 2·sin36·cos36       ≈ 0.9511
const _cos72 = Math.cos((72 * Math.PI) / 180);   // = 2cos²36 - 1         ≈ 0.3090

// Height of thick triangle (base=1, legs=φ, apex 36°):  h = φ·sin72°
const _hThick = PHI * _sin72;       // ≈ 1.5388

// Height of thin triangle (base=φ, legs=1, apex 108°):  h = sin36°
const _hThin = _sin36;              // ≈ 0.5878

// ---------------------------------------------------------------------------
// Shape definitions (unit coords, math y-up, CCW)
// ---------------------------------------------------------------------------

// Thick Robinson triangle (36°-72°-72°)
// Base along x-axis, 36° apex at top.
const THICK_UNIT: Point[] = [
  { x: 0,   y: 0        },  // left base vertex, 72°
  { x: 1,   y: 0        },  // right base vertex, 72°
  { x: 0.5, y: _hThick  },  // apex, 36°
];

// Thin Robinson triangle (36°-36°-108°)
// Base (length φ) along x-axis, 108° apex at top.
const THIN_UNIT: Point[] = [
  { x: 0,       y: 0       },  // left base vertex, 36°
  { x: PHI,     y: 0       },  // right base vertex, 36°
  { x: PHI / 2, y: _hThin  },  // apex, 108°
];

// ---------------------------------------------------------------------------
// Kite (two thick triangles sharing a long leg φ)
//
// Verified angles: tail=144°, two wings=72°, head=72°.
// Construction: reflect thick triangle about right leg (B→C).
//   Original: A=(0,0), B=(1,0), C=(0.5,_hThick)
//   Reflected apex A' = complement through BC.
//
// Coordinate derivation:
//   BC direction = (C−B)/φ = (−0.5/φ, _hThick/φ)
//   A reflected about BC → T_tail
//
// Cleaner direct form (axis of symmetry = y-axis through midpoint of base):
//   Tail T=(0,0), wings at (±sin72°, cos72°), head H=(0,φ)
// ---------------------------------------------------------------------------
const KITE_UNIT: Point[] = [
  { x: 0,       y: 0       },  // tail, 144°
  { x: _sin72,  y: _cos72  },  // right wing, 72°
  { x: 0,       y: PHI     },  // head, 72°
  { x: -_sin72, y: _cos72  },  // left wing, 72°
];

// ---------------------------------------------------------------------------
// Dart (two thin triangles sharing a short leg of length 1)
//
// Verified angles: two wings=36°, head=72°, notch=216° (reflex).
// Axis of symmetry passes through the 72° head and the 216° notch.
//
// Coordinate derivation:
//   Thin T1: A=(−φ/2,0), B=(φ/2,0), C=(0,_hThin)
//   Reflect A about leg CB → A' = (cos72°, _hThin + sin72°)
//   Dart CCW order: A, B, A', C
// ---------------------------------------------------------------------------
const DART_UNIT: Point[] = [
  { x: -_cos36,          y: 0              },  // left wing, 36°
  { x:  _cos36,          y: 0              },  // head, 72°
  { x:  _cos72,          y: _hThin + _sin72 },  // right upper, 36°
  { x:  0,               y: _hThin         },  // notch, 216° (reflex)
];

// ---------------------------------------------------------------------------
// Child scale / angle options
// ---------------------------------------------------------------------------
const CHILD_SCALES: number[] = [
  Math.pow(PHI, -2),  // ≈ 0.382
  Math.pow(PHI, -1),  // ≈ 0.618
  1,
  Math.pow(PHI,  1),  // ≈ 1.618
  Math.pow(PHI,  2),  // ≈ 2.618
];

const CHILD_ANGLES: number[] = [0, 36, 72, 108, 144, 180, 216, 252, 288, 324];

// ---------------------------------------------------------------------------
// Register
// ---------------------------------------------------------------------------
const robinsonTriangle: LatticeDefinition = {
  id: 'robinson',
  label: 'Robinson △',
  ratio: PHI,
  gridAngles: [0, 36, 72, 108, 144],
  spacing: 1,
  description: 'Robinson triangle · Penrose P3 · φ ≈ 1.618',
  implemented: true,
  defaultAncestor: THICK_UNIT,
  childScales: CHILD_SCALES,
  childAngles: CHILD_ANGLES,
  generateNodes(bounds: Bounds, scale: number): Point[] {
    return generatePentagridNodes(bounds, scale);
  },
  snapToGrid(pt: Point, nodes: Point[]): Point {
    return nearestNode(pt, nodes);
  },
  candidates: [
    { name: 'Thick △',  verts: THICK_UNIT },
    { name: 'Thin △',   verts: THIN_UNIT  },
    { name: 'Kite',     verts: KITE_UNIT  },
    { name: 'Dart',     verts: DART_UNIT  },
  ],
};

registerLattice(robinsonTriangle);
export default robinsonTriangle;
