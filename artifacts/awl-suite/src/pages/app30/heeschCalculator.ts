import type { Vertex } from '../app26/engine/types';
import { centroid, polyArea, pointInOrOn } from '../app26/engine/polyMath';

function rotateVerts(verts: Vertex[], cx: number, cy: number, deg: number): Vertex[] {
  const rad = (deg * Math.PI) / 180;
  const cos = Math.cos(rad), sin = Math.sin(rad);
  return verts.map(v => ({
    x: cx + (v.x - cx) * cos - (v.y - cy) * sin,
    y: cy + (v.x - cx) * sin + (v.y - cy) * cos,
  }));
}

function translateVerts(verts: Vertex[], dx: number, dy: number): Vertex[] {
  return verts.map(v => ({ x: v.x + dx, y: v.y + dy }));
}

function polysOverlap(a: Vertex[], b: Vertex[], tol: number): boolean {
  let aMinX = Infinity, aMaxX = -Infinity, aMinY = Infinity, aMaxY = -Infinity;
  let bMinX = Infinity, bMaxX = -Infinity, bMinY = Infinity, bMaxY = -Infinity;
  for (const v of a) { aMinX = Math.min(aMinX, v.x); aMaxX = Math.max(aMaxX, v.x); aMinY = Math.min(aMinY, v.y); aMaxY = Math.max(aMaxY, v.y); }
  for (const v of b) { bMinX = Math.min(bMinX, v.x); bMaxX = Math.max(bMaxX, v.x); bMinY = Math.min(bMinY, v.y); bMaxY = Math.max(bMaxY, v.y); }
  if (aMaxX < bMinX - tol || bMaxX < aMinX - tol || aMaxY < bMinY - tol || bMaxY < aMinY - tol) return false;
  for (const v of b) { if (pointInOrOn(v, a, tol)) return true; }
  for (const v of a) { if (pointInOrOn(v, b, tol)) return true; }
  return false;
}

function polysTouching(a: Vertex[], b: Vertex[], tol: number): boolean {
  for (const va of a) {
    for (const vb of b) {
      if (Math.hypot(va.x - vb.x, va.y - vb.y) <= tol) return true;
    }
  }
  return false;
}

export function calcHeeschNumber(
  shape: Vertex[],
  validRotations: number[],
  maxRings: number,
  snapTol = 5,
): { heeschNumber: number; ringData: Vertex[][][] } {
  const shapeRadius = Math.sqrt(polyArea(shape) / Math.PI) * 1.9;
  const ringData: Vertex[][][] = [];
  const allPlaced: Vertex[][] = [shape];
  let frontier: Vertex[][] = [shape];

  const MAX_CANDIDATES = 250;

  for (let ring = 0; ring < maxRings; ring++) {
    const newTiles: Vertex[][] = [];
    const tried = new Set<string>();
    const rawCandidates: Array<{ x: number; y: number }> = [];

    for (const tile of frontier) {
      const n = tile.length;
      for (let i = 0; i < n; i++) {
        const a = tile[i], b = tile[(i + 1) % n];
        const mx = (a.x + b.x) / 2;
        const my = (a.y + b.y) / 2;
        const nx = -(b.y - a.y), ny = b.x - a.x;
        const nLen = Math.sqrt(nx * nx + ny * ny);
        if (nLen < 1e-6) continue;
        for (const mult of [1.0, 0.8, 1.2, 0.6, 1.4]) {
          rawCandidates.push({
            x: mx + (nx / nLen) * shapeRadius * mult,
            y: my + (ny / nLen) * shapeRadius * mult,
          });
        }
      }
      if (rawCandidates.length > MAX_CANDIDATES * 3) break;
    }

    const unique: Array<{ x: number; y: number }> = [];
    for (const c of rawCandidates) {
      if (unique.every(u => Math.hypot(u.x - c.x, u.y - c.y) > snapTol * 2)) {
        unique.push(c);
        if (unique.length >= MAX_CANDIDATES) break;
      }
    }

    for (const cand of unique) {
      let placed = false;
      for (const deg of validRotations) {
        const key = `${Math.round(cand.x / snapTol)},${Math.round(cand.y / snapTol)},${deg}`;
        if (tried.has(key)) continue;
        tried.add(key);

        const sc = centroid(shape);
        let candidate = rotateVerts(shape, sc.x, sc.y, deg);
        const cc = centroid(candidate);
        candidate = translateVerts(candidate, cand.x - cc.x, cand.y - cc.y);

        if (allPlaced.some(p => polysOverlap(p, candidate, snapTol * 0.4))) continue;
        if (!allPlaced.some(p => polysTouching(p, candidate, snapTol * 3.5))) continue;

        newTiles.push(candidate);
        allPlaced.push(candidate);
        placed = true;
        break;
      }
      if (placed && newTiles.length > MAX_CANDIDATES) break;
    }

    if (newTiles.length === 0) break;
    ringData.push(newTiles);
    frontier = newTiles;
  }

  return { heeschNumber: ringData.length, ringData };
}
