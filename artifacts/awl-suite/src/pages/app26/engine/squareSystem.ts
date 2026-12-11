// Square lattice packing system.
// Fine scale = SCALE × childScale = 32 px (for rep-4 at SCALE=64).
// Node (I,J) → pixel: x = cx + I·S2,  y = cy + J·S2
// Valid orientations: 4 rotations × 2 reflections = 8 symmetries (dihedral D4).

import type { LatticeSystem, Vertex, Placement, CanvasBounds } from './types';
import { centroid, polyContainedIn } from './polyMath';

// ---------------------------------------------------------------------------
// Helpers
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

function key(x: number, y: number): string {
  return `${Math.round(x)},${Math.round(y)}`;
}

function buildNodeSet(nodes: Vertex[]): Set<string> {
  const s = new Set<string>();
  for (const n of nodes) s.add(key(n.x, n.y));
  return s;
}

function isOnNode(p: Vertex, set: Set<string>): boolean {
  const rx = Math.round(p.x), ry = Math.round(p.y);
  for (let dy = -2; dy <= 2; dy++)
    for (let dx = -2; dx <= 2; dx++)
      if (dx * dx + dy * dy <= 4 && set.has(`${rx + dx},${ry + dy}`)) return true;
  return false;
}

// ---------------------------------------------------------------------------
// Square system
// ---------------------------------------------------------------------------

const squareSystem: LatticeSystem = {
  id: 'square',
  validRotations: [0, 90, 180, 270],

  generateFineNodes(
    bounds: CanvasBounds,
    parentScale: number,
    childScale: number,
    gridResolutionFactor = 1,
  ): Vertex[] {
    const S2 = parentScale * childScale * gridResolutionFactor;
    const { cx, cy, width, height } = bounds;

    const rowRange = Math.ceil(height / 2 / S2) + 4;
    const colRange = Math.ceil(width / 2 / S2) + 4;
    const margin = S2 * 3;

    const nodes: Vertex[] = [];
    for (let j = -rowRange; j <= rowRange; j++) {
      for (let i = -colRange; i <= colRange; i++) {
        const x = cx + i * S2;
        const y = cy + j * S2;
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

    const template0: Vertex[] = parent.map(v => ({
      x: (v.x - parentCentroid.x) * childScale,
      y: (v.y - parentCentroid.y) * childScale,
    }));

    const nodeSet = buildNodeSet(fineNodes);
    const tol = 2;
    const seen = new Set<string>();

    for (const reflected of (allowMirroring ? [false, true] : [false])) {
      const tmpl = reflected ? reflectVerts(template0) : template0;

      for (const angleDeg of this.validRotations) {
        const rotated = rotateVerts(tmpl, angleDeg);
        for (let ai = 0; ai < rotated.length; ai++) {
          const av = rotated[ai];
          for (const node of fineNodes) {
            const tx = node.x - av.x;
            const ty = node.y - av.y;

            let allOnNode = true;
            for (const rv of rotated) {
              if (!isOnNode({ x: rv.x + tx, y: rv.y + ty }, nodeSet)) {
                allOnNode = false;
                break;
              }
            }
            if (!allOnNode) continue;

            const childVerts = rotated.map(rv => ({ x: rv.x + tx, y: rv.y + ty }));

            if (!polyContainedIn(childVerts, parent, tol)) continue;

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

    const transformed = parent.map(v => {
      // 1. Scale from parent centroid
      let sx = (v.x - parentCentroid.x) * childScale;
      let sy = (v.y - parentCentroid.y) * childScale;
      // 2. Reflect (x → −x) if needed
      if (reflected) sx = -sx;
      // 3. Rotate
      return { x: sx * cos - sy * sin, y: sx * sin + sy * cos };
    });

    const rc = centroid(transformed);
    return transformed.map(v => ({
      x: v.x - rc.x + placement.dx,
      y: v.y - rc.y + placement.dy,
    }));
  },
};

export default squareSystem;
