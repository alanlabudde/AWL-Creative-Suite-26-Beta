// Triangular lattice packing system.
// Fine scale = SCALE × childScale = 32 px (for rep-4 at SCALE=64).
// Node (I,J) → pixel: x = cx + I·S2 + J·S2/2,  y = cy + J·rowH2
// where S2 = parentScale × childScale,  rowH2 = S2 × √3/2.
// Valid orientations: 6 rotations × 2 reflections = 12 symmetries (dihedral D6).

import type { LatticeSystem, Vertex, Placement, CanvasBounds } from './types';
import { centroid, polyContainedIn } from './polyMath';

const SQRT3_2 = Math.sqrt(3) / 2;

// ---------------------------------------------------------------------------
// Shared helpers
// ---------------------------------------------------------------------------

function reflectVerts(verts: Vertex[]): Vertex[] {
  return verts.map(v => ({ x: -v.x, y: v.y }));
}

function rotateVerts(verts: Vertex[], angleDeg: number): Vertex[] {
  const rad = angleDeg * Math.PI / 180;
  const cos = Math.cos(rad), sin = Math.sin(rad);
  return verts.map(v => ({
    x: v.x * cos - v.y * sin,
    y: v.x * sin + v.y * cos,
  }));
}

/** Round to nearest integer (for node key). */
function key(x: number, y: number): string {
  return `${Math.round(x)},${Math.round(y)}`;
}

function buildNodeSet(nodes: Vertex[]): Set<string> {
  const s = new Set<string>();
  for (const n of nodes) s.add(key(n.x, n.y));
  return s;
}

/** True if point is within 2 px of any fine node in the hash set. */
function isOnNode(p: Vertex, set: Set<string>): boolean {
  const rx = Math.round(p.x), ry = Math.round(p.y);
  for (let dy = -2; dy <= 2; dy++)
    for (let dx = -2; dx <= 2; dx++)
      if (dx * dx + dy * dy <= 4 && set.has(`${rx + dx},${ry + dy}`)) return true;
  return false;
}

// ---------------------------------------------------------------------------
// Triangular system
// ---------------------------------------------------------------------------

const triangularSystem: LatticeSystem = {
  id: 'triangular',
  validRotations: [0, 60, 120, 180, 240, 300],

  generateFineNodes(
    bounds: CanvasBounds,
    parentScale: number,
    childScale: number,
    gridResolutionFactor = 1,
  ): Vertex[] {
    const S2 = parentScale * childScale * gridResolutionFactor;
    const rowH2 = S2 * SQRT3_2;
    const { cx, cy, width, height } = bounds;

    const rowRange = Math.ceil(height / 2 / rowH2) + 4;
    const colRange = Math.ceil(width / 2 / S2) + 4;
    const margin = S2 * 3;

    const nodes: Vertex[] = [];
    for (let j = -rowRange; j <= rowRange; j++) {
      for (let i = -colRange; i <= colRange; i++) {
        const x = cx + i * S2 + j * (S2 / 2);
        const y = cy + j * rowH2;
        if (x < -margin || x > width + margin) continue;
        if (y < -margin || y > height + margin) continue;
        nodes.push({ x, y });
      }
    }
    return nodes;
  },

  findValidPlacements(
    parent: Vertex[],
    childScale: number,
    fineNodes: Vertex[],
    allowMirroring = true,
  ): Placement[] {
    const placements: Placement[] = [];
    const parentCentroid = centroid(parent);

    // Build child template: parent scaled by childScale, centred at origin
    const template0: Vertex[] = parent.map(v => ({
      x: (v.x - parentCentroid.x) * childScale,
      y: (v.y - parentCentroid.y) * childScale,
    }));

    const nodeSet = buildNodeSet(fineNodes);
    const tol = 2; // px tolerance for containment check
    const seen = new Set<string>();

    for (const reflected of (allowMirroring ? [false, true] : [false])) {
      const tmpl = reflected ? reflectVerts(template0) : template0;

      for (const angleDeg of this.validRotations) {
        const rotated = rotateVerts(tmpl, angleDeg);
        // Anchor each vertex of the rotated template at each fine node
        for (let ai = 0; ai < rotated.length; ai++) {
          const av = rotated[ai];
          for (const node of fineNodes) {
            // Translate so rotated[ai] lands exactly at this node
            const tx = node.x - av.x;
            const ty = node.y - av.y;

            // Check all vertices are on fine nodes
            let allOnNode = true;
            for (const rv of rotated) {
              if (!isOnNode({ x: rv.x + tx, y: rv.y + ty }, nodeSet)) {
                allOnNode = false;
                break;
              }
            }
            if (!allOnNode) continue;

            // Build child polygon
            const childVerts = rotated.map(rv => ({ x: rv.x + tx, y: rv.y + ty }));

            // Check child contained within parent
            if (!polyContainedIn(childVerts, parent, tol)) continue;

            // Compute child centroid for placement key
            const cc = centroid(childVerts);
            const placementKey = `${reflected}:${angleDeg}:${Math.round(cc.x)},${Math.round(cc.y)}`;
            if (seen.has(placementKey)) continue;
            seen.add(placementKey);

            placements.push({ angleDeg, reflected, dx: cc.x, dy: cc.y });
          }
        }
      }
    }

    return placements;
  },

  applyPlacement(parent: Vertex[], childScale: number, placement: Placement): Vertex[] {
    const parentCentroid = centroid(parent);
    const { angleDeg, reflected } = placement;
    const rad = angleDeg * Math.PI / 180;
    const cos = Math.cos(rad), sin = Math.sin(rad);

    // Scale from parent centroid, reflect if needed, then rotate
    const transformed = parent.map(v => {
      let sx = (v.x - parentCentroid.x) * childScale;
      let sy = (v.y - parentCentroid.y) * childScale;
      if (reflected) sx = -sx;
      return { x: sx * cos - sy * sin, y: sx * sin + sy * cos };
    });

    // Translate centroid to (dx, dy)
    const rc = centroid(transformed);
    return transformed.map(v => ({
      x: v.x - rc.x + placement.dx,
      y: v.y - rc.y + placement.dy,
    }));
  },
};

export default triangularSystem;
