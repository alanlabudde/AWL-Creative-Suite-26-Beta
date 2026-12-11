// Lattice abstraction layer for the Ratio Hunter.
// Each geometric universe (Golden, Silver, Plastic, Robinson, etc.) implements
// LatticeDefinition and registers itself here. The engine and renderer are
// completely lattice-agnostic — they only consume the interface below.

export interface Point {
  x: number;
  y: number;
}

export interface Bounds {
  width: number;
  height: number;
  cx: number; // center x
  cy: number; // center y
}

// -----------------------------------------------------------------------
// Core interface: every lattice must implement this.
// Adding a new lattice = write one file that exports this shape.
// -----------------------------------------------------------------------
export interface LatticeDefinition {
  /** Unique machine identifier, e.g. 'golden' | 'silver' | 'plastic' | 'robinson' */
  id: string;

  /** Human-readable display name */
  label: string;

  /** The defining ratio (φ ≈ 1.618, δS ≈ 2.414, ρ ≈ 1.324, …) */
  ratio: number;

  /** Angles (in degrees) of the parallel-line families that form the grid */
  gridAngles: number[];

  /** Base grid line spacing in normalised units (scaled by canvas size at render time) */
  spacing: number;

  /**
   * Multiplier applied to `scale` when drawing grid lines.
   * e.g. triangular grid needs √3/2 so lines are spaced correctly.
   * Defaults to 1.0 if omitted.
   */
  gridSpacing?: number;

  /**
   * If provided, buildConfig centres the ancestor on this point (unit coords)
   * instead of the centroid. Should be a lattice node so ancestor vertices
   * land exactly on grid intersections.
   */
  defaultAnchor?: Point;

  /**
   * Pre-compute lattice node positions (intersection points) visible within
   * `bounds`. Returns an array of {x,y} pixel coordinates centred on
   * (bounds.cx, bounds.cy) at the given `scale` (pixels per normalised unit).
   */
  generateNodes(bounds: Bounds, scale: number): Point[];

  /**
   * Snap an arbitrary canvas point to the nearest lattice node.
   * `nodes` is the array returned by generateNodes for the current viewport.
   */
  snapToGrid(pt: Point, nodes: Point[]): Point;

  /**
   * Default ancestor polygon vertices in *normalised* units
   * (multiply by scale to get canvas pixels).
   * The polygon must be defined counter-clockwise.
   */
  defaultAncestor: Point[];

  /**
   * Valid scale factors for child shapes, expressed as powers of `ratio`.
   * e.g. for Golden: [PHI^-2, PHI^-1, PHI^-0.5, 1, PHI^0.5, PHI^1, PHI^2]
   */
  childScales: number[];

  /**
   * Valid rotation steps in degrees for child shapes.
   * e.g. for Golden Pentagrid: multiples of 36°
   */
  childAngles: number[];

  /**
   * Short description shown in the Ratio Dial UI.
   */
  description: string;

  /**
   * Whether this lattice is fully implemented (true) or a future stub (false).
   * Stubs appear in the UI as "Phase 2" disabled options.
   */
  implemented: boolean;

  /**
   * Named candidate shapes for this lattice, in the same unit-coord system as
   * `defaultAncestor`. The UI renders a button for each; clicking loads that
   * shape as the search ancestor without requiring the user to draw it.
   * Omitting this field (or setting it to []) is valid — no candidate buttons appear.
   */
  candidates?: Array<{ name: string; verts: Point[] }>;
}

// -----------------------------------------------------------------------
// Registry — maps lattice id → definition.
// Call registerLattice() from each lattice file.
// -----------------------------------------------------------------------
const _registry = new Map<string, LatticeDefinition>();

export function registerLattice(def: LatticeDefinition): void {
  _registry.set(def.id, def);
}

export function getLattice(id: string): LatticeDefinition | undefined {
  return _registry.get(id);
}

export function getAllLattices(): LatticeDefinition[] {
  return Array.from(_registry.values());
}

// -----------------------------------------------------------------------
// Shared geometry helpers used by multiple lattice implementations.
// -----------------------------------------------------------------------

/** Euclidean distance between two points. */
export function dist(a: Point, b: Point): number {
  const dx = a.x - b.x;
  const dy = a.y - b.y;
  return Math.sqrt(dx * dx + dy * dy);
}

/** Find the nearest point in `nodes` to `pt`. Returns pt unchanged if nodes is empty. */
export function nearestNode(pt: Point, nodes: Point[]): Point {
  if (nodes.length === 0) return pt;
  let best = nodes[0];
  let bestD = dist(pt, best);
  for (let i = 1; i < nodes.length; i++) {
    const d = dist(pt, nodes[i]);
    if (d < bestD) { bestD = d; best = nodes[i]; }
  }
  return best;
}

/** Rotate a point around an origin by `angleDeg` degrees. */
export function rotatePoint(pt: Point, origin: Point, angleDeg: number): Point {
  const rad = (angleDeg * Math.PI) / 180;
  const cos = Math.cos(rad);
  const sin = Math.sin(rad);
  const dx = pt.x - origin.x;
  const dy = pt.y - origin.y;
  return {
    x: origin.x + dx * cos - dy * sin,
    y: origin.y + dx * sin + dy * cos,
  };
}

/** Scale a point relative to an origin. */
export function scalePoint(pt: Point, origin: Point, factor: number): Point {
  return {
    x: origin.x + (pt.x - origin.x) * factor,
    y: origin.y + (pt.y - origin.y) * factor,
  };
}

/** Centroid of a polygon. */
export function centroid(poly: Point[]): Point {
  let sx = 0, sy = 0;
  for (const p of poly) { sx += p.x; sy += p.y; }
  return { x: sx / poly.length, y: sy / poly.length };
}

/** Shoelace area (signed; positive = counter-clockwise). */
export function signedArea(poly: Point[]): number {
  let a = 0;
  const n = poly.length;
  for (let i = 0; i < n; i++) {
    const j = (i + 1) % n;
    a += poly[i].x * poly[j].y;
    a -= poly[j].x * poly[i].y;
  }
  return a / 2;
}

export function area(poly: Point[]): number {
  return Math.abs(signedArea(poly));
}

// -----------------------------------------------------------------------
// Lattice implementations are NOT imported here to avoid circular deps.
// Import from 'allLattices.ts' in the page component to trigger registration.
// -----------------------------------------------------------------------
