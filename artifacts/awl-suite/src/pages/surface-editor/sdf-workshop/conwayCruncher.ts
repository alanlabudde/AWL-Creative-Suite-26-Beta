export type CruncherMode = 'off' | 'adaptive' | 'icosa' | 'tetra' | 'j26';

export interface CruncherMesh {
  positions: Float32Array;
  indices: Uint32Array;
}

export type SdfEvaluator = (x: number, y: number, z: number) => number;

export interface CruncherOptions {
  mode: CruncherMode;
  targetFaces: number;
  boundRadius: number;
  evaluateSdf?: SdfEvaluator;
}

export function runConwayCruncher(
  input: CruncherMesh,
  options: CruncherOptions
): CruncherMesh {
  if (options.mode === 'off') return input;

  if (options.mode === 'adaptive' || !options.evaluateSdf) {
    return adaptiveDecimate(input, Math.max(24, Math.floor(options.targetFaces)));
  }

  const base =
    options.mode === 'tetra'
      ? buildTetrahedron()
      : options.mode === 'j26'
      ? buildJ26Gyrobifastigium()
      : buildIcosahedron();

  let mesh = base;
  const maxFaces = Math.max(24, Math.min(600, Math.floor(options.targetFaces)));
  while (mesh.indices.length / 3 < maxFaces * 0.65) {
    mesh = subdivideMidpoint(mesh);
  }

  return shrinkWrapToSdf(mesh, options.evaluateSdf, options.boundRadius);
}

function adaptiveDecimate(input: CruncherMesh, targetFaces: number): CruncherMesh {
  const welded = weldVertices(input, 1e-4);
  const pos = Array.from(welded.positions);
  const vertCount = pos.length / 3;
  const alive = new Uint8Array(vertCount).fill(1);

  type Tri = [number, number, number];
  let tris: Tri[] = [];
  for (let i = 0; i < welded.indices.length; i += 3) {
    const a = welded.indices[i];
    const b = welded.indices[i + 1];
    const c = welded.indices[i + 2];
    if (a !== b && b !== c && c !== a) tris.push([a, b, c]);
  }

  let guard = 0;
  while (tris.length > targetFaces && guard < 40) {
    guard++;
    const edgeMap = new Map<string, { u: number; v: number; lenSq: number }>();

    for (let i = 0; i < tris.length; i++) {
      const [a, b, c] = tris[i];
      const pairs: [number, number][] = [
        [a, b],
        [b, c],
        [c, a],
      ];
      for (const [p, q] of pairs) {
        const u = Math.min(p, q);
        const v = Math.max(p, q);
        const key = `${u}_${v}`;
        if (!edgeMap.has(key)) {
          const dx = pos[u * 3] - pos[v * 3];
          const dy = pos[u * 3 + 1] - pos[v * 3 + 1];
          const dz = pos[u * 3 + 2] - pos[v * 3 + 2];
          edgeMap.set(key, { u, v, lenSq: dx * dx + dy * dy + dz * dz });
        }
      }
    }

    const edges = Array.from(edgeMap.values()).sort((a, b) => a.lenSq - b.lenSq);
    const remap = new Int32Array(vertCount);
    for (let i = 0; i < vertCount; i++) remap[i] = i;

    const locked = new Uint8Array(vertCount);
    const needed = Math.max(1, Math.floor((tris.length - targetFaces) / 2));
    let collapsed = 0;

    for (const e of edges) {
      if (collapsed >= needed) break;
      if (!alive[e.u] || !alive[e.v] || locked[e.u] || locked[e.v]) continue;

      pos[e.u * 3] = 0.5 * (pos[e.u * 3] + pos[e.v * 3]);
      pos[e.u * 3 + 1] = 0.5 * (pos[e.u * 3 + 1] + pos[e.v * 3 + 1]);
      pos[e.u * 3 + 2] = 0.5 * (pos[e.u * 3 + 2] + pos[e.v * 3 + 2]);
      remap[e.v] = e.u;
      alive[e.v] = 0;
      locked[e.u] = 1;
      locked[e.v] = 1;
      collapsed++;
    }

    if (collapsed === 0) break;

    const nextTris: Tri[] = [];
    for (let i = 0; i < tris.length; i++) {
      const a = remap[tris[i][0]];
      const b = remap[tris[i][1]];
      const c = remap[tris[i][2]];
      if (a !== b && b !== c && c !== a) {
        nextTris.push([a, b, c]);
      }
    }
    tris = nextTris;
  }

  return compactMesh(pos, tris);
}

function shrinkWrapToSdf(
  cage: CruncherMesh,
  sdf: SdfEvaluator,
  boundRadius: number
): CruncherMesh {
  const out = new Float32Array(cage.positions.length);
  const eps = boundRadius * 0.015;

  for (let i = 0; i < cage.positions.length; i += 3) {
    let dx = cage.positions[i];
    let dy = cage.positions[i + 1];
    let dz = cage.positions[i + 2];
    const len = Math.hypot(dx, dy, dz) || 1;
    dx /= len;
    dy /= len;
    dz /= len;

    let t = boundRadius * 1.15;
    let prevT = t;
    const steps = 40;
    const stepSize = t / steps;
    let hit = false;

    for (let s = 1; s <= steps; s++) {
      t = boundRadius * 1.15 - s * stepSize;
      const d = sdf(dx * t, dy * t, dz * t);
      if (d <= 0) {
        let lo = t;
        let hi = prevT;
        for (let b = 0; b < 8; b++) {
          const mid = 0.5 * (lo + hi);
          if (sdf(dx * mid, dy * mid, dz * mid) <= 0) lo = mid;
          else hi = mid;
        }
        t = 0.5 * (lo + hi);
        hit = true;
        break;
      }
      prevT = t;
    }

    let px = dx * (hit ? t : boundRadius * 0.5);
    let py = dy * (hit ? t : boundRadius * 0.5);
    let pz = dz * (hit ? t : boundRadius * 0.5);

    for (let k = 0; k < 4; k++) {
      const d = sdf(px, py, pz);
      if (Math.abs(d) < 1e-4) break;
      const gx = sdf(px + eps, py, pz) - sdf(px - eps, py, pz);
      const gy = sdf(px, py + eps, pz) - sdf(px, py - eps, pz);
      const gz = sdf(px, py, pz + eps) - sdf(px, py, pz - eps);
      const glen = Math.hypot(gx, gy, gz) || 1;
      px -= (d * gx) / glen;
      py -= (d * gy) / glen;
      pz -= (d * gz) / glen;
    }

    out[i] = px;
    out[i + 1] = py;
    out[i + 2] = pz;
  }

  return { positions: out, indices: new Uint32Array(cage.indices) };
}

function buildTetrahedron(): CruncherMesh {
  return {
    positions: new Float32Array([
      1, 1, 1,
      -1, -1, 1,
      -1, 1, -1,
      1, -1, -1,
    ]),
    indices: new Uint32Array([
      0, 2, 1,
      0, 1, 3,
      0, 3, 2,
      1, 2, 3,
    ]),
  };
}

function buildIcosahedron(): CruncherMesh {
  const t = (1 + Math.sqrt(5)) / 2;
  return {
    positions: new Float32Array([
      -1, t, 0,   1, t, 0,   -1, -t, 0,   1, -t, 0,
       0, -1, t,  0, 1, t,    0, -1, -t,  0, 1, -t,
       t, 0, -1,  t, 0, 1,   -t, 0, -1,  -t, 0, 1,
    ]),
    indices: new Uint32Array([
      0, 11, 5,  0, 5, 1,   0, 1, 7,   0, 7, 10,  0, 10, 11,
      1, 5, 9,   5, 11, 4,  11, 10, 2, 10, 7, 6,  7, 1, 8,
      3, 9, 4,   3, 4, 2,   3, 2, 6,   3, 6, 8,   3, 8, 9,
      4, 9, 5,   2, 4, 11,  6, 2, 10,  8, 6, 7,   9, 8, 1,
    ]),
  };
}

function buildJ26Gyrobifastigium(): CruncherMesh {
  const h = Math.sqrt(3);
  return {
    positions: new Float32Array([
      -1,  0, -1, // 0: waist back-left
       1,  0, -1, // 1: waist back-right
       1,  0,  1, // 2: waist front-right
      -1,  0,  1, // 3: waist front-left
      -1,  h,  0, // 4: top ridge left
       1,  h,  0, // 5: top ridge right
       0, -h, -1, // 6: bottom ridge back
       0, -h,  1, // 7: bottom ridge front
    ]),
    indices: new Uint32Array([
      // Top triangles (CCW outward)
      4, 0, 3,
      5, 2, 1,
      // Top squares (CCW outward)
      0, 4, 5,  0, 5, 1,
      3, 2, 5,  3, 5, 4,
      // Bottom triangles (fixed to CCW outward)
      0, 1, 6,
      2, 3, 7,
      // Bottom squares (fixed to CCW outward)
      0, 6, 7,  0, 7, 3,
      1, 2, 7,  1, 7, 6,
    ]),
  };
}

function subdivideMidpoint(mesh: CruncherMesh): CruncherMesh {
  const pos = Array.from(mesh.positions);
  const midCache = new Map<string, number>();
  const newIndices: number[] = [];

  const getMid = (a: number, b: number): number => {
    const key = a < b ? `${a}_${b}` : `${b}_${a}`;
    const hit = midCache.get(key);
    if (hit !== undefined) return hit;
    const idx = pos.length / 3;
    pos.push(
      0.5 * (pos[a * 3] + pos[b * 3]),
      0.5 * (pos[a * 3 + 1] + pos[b * 3 + 1]),
      0.5 * (pos[a * 3 + 2] + pos[b * 3 + 2])
    );
    midCache.set(key, idx);
    return idx;
  };

  for (let i = 0; i < mesh.indices.length; i += 3) {
    const a = mesh.indices[i];
    const b = mesh.indices[i + 1];
    const c = mesh.indices[i + 2];
    const ab = getMid(a, b);
    const bc = getMid(b, c);
    const ca = getMid(c, a);
    newIndices.push(a, ab, ca, b, bc, ab, c, ca, bc, ab, bc, ca);
  }

  return {
    positions: new Float32Array(pos),
    indices: new Uint32Array(newIndices),
  };
}

function weldVertices(mesh: CruncherMesh, eps: number): CruncherMesh {
  const inv = 1 / eps;
  const map = new Map<string, number>();
  const outPos: number[] = [];
  const outIdx = new Uint32Array(mesh.indices.length);

  for (let i = 0; i < mesh.indices.length; i++) {
    const vi = mesh.indices[i];
    const x = mesh.positions[vi * 3];
    const y = mesh.positions[vi * 3 + 1];
    const z = mesh.positions[vi * 3 + 2];
    const key = `${Math.round(x * inv)}_${Math.round(y * inv)}_${Math.round(z * inv)}`;
    let ni = map.get(key);
    if (ni === undefined) {
      ni = outPos.length / 3;
      outPos.push(x, y, z);
      map.set(key, ni);
    }
    outIdx[i] = ni;
  }

  return { positions: new Float32Array(outPos), indices: outIdx };
}

function compactMesh(pos: number[], tris: [number, number, number][]): CruncherMesh {
  const map = new Map<number, number>();
  const outPos: number[] = [];
  const outIdx = new Uint32Array(tris.length * 3);

  const getNew = (oldIdx: number): number => {
    let ni = map.get(oldIdx);
    if (ni === undefined) {
      ni = outPos.length / 3;
      outPos.push(pos[oldIdx * 3], pos[oldIdx * 3 + 1], pos[oldIdx * 3 + 2]);
      map.set(oldIdx, ni);
    }
    return ni;
  };

  for (let i = 0; i < tris.length; i++) {
    outIdx[i * 3] = getNew(tris[i][0]);
    outIdx[i * 3 + 1] = getNew(tris[i][1]);
    outIdx[i * 3 + 2] = getNew(tris[i][2]);
  }

  return { positions: new Float32Array(outPos), indices: outIdx };
}
