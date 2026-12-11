// Clean-core subset of Gemini's supplied Order-Finding Cruncher Pack.
// Only Plane Hunter and Vertex Clustering are included.
export type OrderFinderMode = 'planeHunter' | 'vertexClustering';

export interface OrderFinderOptions {
  mode: OrderFinderMode;
  targetFaces: number;
  antiNoiseStrength?: number;
  creaseAngleDeg?: number;
}

export interface OrderMesh {
  positions: Float32Array;
  indices: Uint32Array;
  faceGroups?: Int32Array;
}

function computeBounds(pos: Float32Array) {
  let minX = Infinity, minY = Infinity, minZ = Infinity;
  let maxX = -Infinity, maxY = -Infinity, maxZ = -Infinity;
  for (let i = 0; i < pos.length; i += 3) {
    const x = pos[i], y = pos[i + 1], z = pos[i + 2];
    if (x < minX) minX = x; if (x > maxX) maxX = x;
    if (y < minY) minY = y; if (y > maxY) maxY = y;
    if (z < minZ) minZ = z; if (z > maxZ) maxZ = z;
  }
  const cx = (minX + maxX) * 0.5;
  const cy = (minY + maxY) * 0.5;
  const cz = (minZ + maxZ) * 0.5;
  const size = Math.max(maxX - minX, maxY - minY, maxZ - minZ, 1e-4);
  return { minX, minY, minZ, maxX, maxY, maxZ, cx, cy, cz, size };
}

function computeFaceNormals(pos: Float32Array, idx: Uint32Array): Float32Array {
  const triCount = idx.length / 3;
  const normals = new Float32Array(triCount * 3);
  for (let t = 0; t < triCount; t++) {
    const a = idx[t * 3] * 3;
    const b = idx[t * 3 + 1] * 3;
    const c = idx[t * 3 + 2] * 3;
    const abx = pos[b] - pos[a], aby = pos[b + 1] - pos[a + 1], abz = pos[b + 2] - pos[a + 2];
    const acx = pos[c] - pos[a], acy = pos[c + 1] - pos[a + 1], acz = pos[c + 2] - pos[a + 2];
    let nx = aby * acz - abz * acy;
    let ny = abz * acx - abx * acz;
    let nz = abx * acy - aby * acx;
    const len = Math.hypot(nx, ny, nz) || 1;
    normals[t * 3] = nx / len;
    normals[t * 3 + 1] = ny / len;
    normals[t * 3 + 2] = nz / len;
  }
  return normals;
}

function buildVertexAdjacency(vertCount: number, idx: Uint32Array): number[][] {
  const adj: Set<number>[] = Array.from({ length: vertCount }, () => new Set<number>());
  for (let i = 0; i < idx.length; i += 3) {
    const a = idx[i], b = idx[i + 1], c = idx[i + 2];
    adj[a].add(b); adj[a].add(c);
    adj[b].add(a); adj[b].add(c);
    adj[c].add(a); adj[c].add(b);
  }
  return adj.map((s) => Array.from(s));
}

function buildVertexNormals(vertCount: number, pos: Float32Array, idx: Uint32Array): Float32Array {
  const vn = new Float32Array(vertCount * 3);
  const fn = computeFaceNormals(pos, idx);
  for (let t = 0; t < idx.length / 3; t++) {
    const nx = fn[t * 3], ny = fn[t * 3 + 1], nz = fn[t * 3 + 2];
    for (let k = 0; k < 3; k++) {
      const v = idx[t * 3 + k] * 3;
      vn[v] += nx; vn[v + 1] += ny; vn[v + 2] += nz;
    }
  }
  for (let i = 0; i < vertCount; i++) {
    const o = i * 3;
    const len = Math.hypot(vn[o], vn[o + 1], vn[o + 2]) || 1;
    vn[o] /= len; vn[o + 1] /= len; vn[o + 2] /= len;
  }
  return vn;
}

function buildVertexTriangles(vertCount: number, idx: Uint32Array): number[][] {
  const triangles: number[][] = Array.from({ length: vertCount }, () => []);
  for (let t = 0; t < idx.length / 3; t++) {
    triangles[idx[t * 3]].push(t);
    triangles[idx[t * 3 + 1]].push(t);
    triangles[idx[t * 3 + 2]].push(t);
  }
  return triangles;
}

/** Reject a vertex move if any incident triangle collapses or turns over. */
function moveFlipsTriangle(
  vertex: number,
  nx: number,
  ny: number,
  nz: number,
  positions: Float32Array,
  indices: Uint32Array,
  faceNormals: Float32Array,
  incidentTriangles: number[],
): boolean {
  for (const triangle of incidentTriangles) {
    const a = indices[triangle * 3];
    const b = indices[triangle * 3 + 1];
    const c = indices[triangle * 3 + 2];
    const ax = a === vertex ? nx : positions[a * 3];
    const ay = a === vertex ? ny : positions[a * 3 + 1];
    const az = a === vertex ? nz : positions[a * 3 + 2];
    const bx = b === vertex ? nx : positions[b * 3];
    const by = b === vertex ? ny : positions[b * 3 + 1];
    const bz = b === vertex ? nz : positions[b * 3 + 2];
    const cx = c === vertex ? nx : positions[c * 3];
    const cy = c === vertex ? ny : positions[c * 3 + 1];
    const cz = c === vertex ? nz : positions[c * 3 + 2];
    const abx = bx - ax, aby = by - ay, abz = bz - az;
    const acx = cx - ax, acy = cy - ay, acz = cz - az;
    const cxn = aby * acz - abz * acy;
    const cyn = abz * acx - abx * acz;
    const czn = abx * acy - aby * acx;
    const length = Math.hypot(cxn, cyn, czn);
    if (length < 1e-10) return true;
    const alignment = (cxn * faceNormals[triangle * 3]
      + cyn * faceNormals[triangle * 3 + 1]
      + czn * faceNormals[triangle * 3 + 2]) / length;
    if (alignment < 0.25) return true;
  }
  return false;
}

function updateIncidentFaceNormals(
  positions: Float32Array,
  indices: Uint32Array,
  faceNormals: Float32Array,
  incidentTriangles: number[],
): void {
  for (const triangle of incidentTriangles) {
    const a = indices[triangle * 3] * 3;
    const b = indices[triangle * 3 + 1] * 3;
    const c = indices[triangle * 3 + 2] * 3;
    const abx = positions[b] - positions[a], aby = positions[b + 1] - positions[a + 1], abz = positions[b + 2] - positions[a + 2];
    const acx = positions[c] - positions[a], acy = positions[c + 1] - positions[a + 1], acz = positions[c + 2] - positions[a + 2];
    const nx = aby * acz - abz * acy;
    const ny = abz * acx - abx * acz;
    const nz = abx * acy - aby * acx;
    const length = Math.hypot(nx, ny, nz) || 1;
    faceNormals[triangle * 3] = nx / length;
    faceNormals[triangle * 3 + 1] = ny / length;
    faceNormals[triangle * 3 + 2] = nz / length;
  }
}

export function denoiseAndStraighten(
  pos: Float32Array,
  idx: Uint32Array,
  strength = 0.55,
  creaseAngleDeg = 28
): Float32Array {
  const vertCount = pos.length / 3;
  const out = new Float32Array(pos);
  if (strength <= 0) return out;
  const adj = buildVertexAdjacency(vertCount, idx);
  const vTris = buildVertexTriangles(vertCount, idx);
  const cosThresh = Math.cos((creaseAngleDeg * Math.PI) / 180);

  // Move one vertex at a time. Refreshing its face normals prevents a series
  // of individually-safe moves from collectively folding a shared triangle.
  for (let pass = 0; pass < 2; pass++) {
    const fn = computeFaceNormals(out, idx);
    const vn = buildVertexNormals(vertCount, out, idx);
    for (let v = 0; v < vertCount; v++) {
      const neighbors = adj[v];
      if (neighbors.length === 0) continue;
      const vo = v * 3;
      const vnx = vn[vo], vny = vn[vo + 1], vnz = vn[vo + 2];
      let sx = 0, sy = 0, sz = 0, wSum = 0;
      let creaseNeighbors: number[] = [];
      for (const nb of neighbors) {
        const no = nb * 3;
        const dot = vnx * vn[no] + vny * vn[no + 1] + vnz * vn[no + 2];
        if (dot >= cosThresh) {
          const w = Math.max(0.05, dot);
          sx += out[no] * w;
          sy += out[no + 1] * w;
          sz += out[no + 2] * w;
          wSum += w;
        } else {
          creaseNeighbors.push(nb);
        }
      }
      let tx = out[vo], ty = out[vo + 1], tz = out[vo + 2];
      if (wSum > 0) {
        const alpha = strength * 0.45;
        tx = tx * (1 - alpha) + (sx / wSum) * alpha;
        ty = ty * (1 - alpha) + (sy / wSum) * alpha;
        tz = tz * (1 - alpha) + (sz / wSum) * alpha;
      }
      if (creaseNeighbors.length >= 2) {
        const a = creaseNeighbors[0] * 3;
        const b = creaseNeighbors[1] * 3;
        const mx = (out[a] + out[b]) * 0.5;
        const my = (out[a + 1] + out[b + 1]) * 0.5;
        const mz = (out[a + 2] + out[b + 2]) * 0.5;
        const cAlpha = strength * 0.25;
        tx = tx * (1 - cAlpha) + mx * cAlpha;
        ty = ty * (1 - cAlpha) + my * cAlpha;
        tz = tz * (1 - cAlpha) + mz * cAlpha;
      }
      if (!moveFlipsTriangle(v, tx, ty, tz, out, idx, fn, vTris[v])) {
        out[vo] = tx;
        out[vo + 1] = ty;
        out[vo + 2] = tz;
        updateIncidentFaceNormals(out, idx, fn, vTris[v]);
      }
    }
  }
  return out;
}

function manifoldSafeDecimate(mesh: OrderMesh, targetFaces: number): OrderMesh {
  const pos = new Float32Array(mesh.positions);
  const vertCount = pos.length / 3;
  const alive = new Uint8Array(vertCount).fill(1);
  type Tri = [number, number, number];
  let tris: Tri[] = [];
  for (let i = 0; i < mesh.indices.length; i += 3) {
    const a = mesh.indices[i], b = mesh.indices[i + 1], c = mesh.indices[i + 2];
    if (a !== b && b !== c && c !== a) tris.push([a, b, c]);
  }

  for (let pass = 0; pass < 24 && tris.length > targetFaces; pass++) {
    const vNeighbors: Set<number>[] = Array.from({ length: vertCount }, () => new Set<number>());
    const vTris: number[][] = Array.from({ length: vertCount }, () => []);
    const edgeTris = new Map<string, { u: number; v: number; count: number; lenSq: number }>();
    for (let t = 0; t < tris.length; t++) {
      const [a, b, c] = tris[t];
      vNeighbors[a].add(b); vNeighbors[a].add(c);
      vNeighbors[b].add(a); vNeighbors[b].add(c);
      vNeighbors[c].add(a); vNeighbors[c].add(b);
      vTris[a].push(t); vTris[b].push(t); vTris[c].push(t);
      for (const [p, q] of [[a, b], [b, c], [c, a]] as const) {
        const u = Math.min(p, q), v = Math.max(p, q), key = `${u}_${v}`;
        const edge = edgeTris.get(key);
        if (edge) edge.count += 1;
        else {
          const dx = pos[u * 3] - pos[v * 3];
          const dy = pos[u * 3 + 1] - pos[v * 3 + 1];
          const dz = pos[u * 3 + 2] - pos[v * 3 + 2];
          edgeTris.set(key, { u, v, count: 1, lenSq: dx * dx + dy * dy + dz * dz });
        }
      }
    }

    const boundaryOrNonManifold = new Uint8Array(vertCount);
    for (const edge of edgeTris.values()) {
      if (edge.count !== 2) {
        boundaryOrNonManifold[edge.u] = 1;
        boundaryOrNonManifold[edge.v] = 1;
      }
    }
    const candidates = Array.from(edgeTris.values())
      .filter(edge => edge.count === 2)
      .sort((a, b) => a.lenSq - b.lenSq);
    const remap = new Int32Array(vertCount);
    for (let v = 0; v < vertCount; v++) remap[v] = v;
    const locked = new Uint8Array(vertCount);
    const needed = Math.max(1, Math.floor((tris.length - targetFaces) / 2));
    let collapsed = 0;

    for (const edge of candidates) {
      if (collapsed >= needed) break;
      const { u, v } = edge;
      if (!alive[u] || !alive[v] || locked[u] || locked[v]) continue;
      if (boundaryOrNonManifold[u] || boundaryOrNonManifold[v]) continue;
      if (vNeighbors[u].size < 4 || vNeighbors[v].size < 4) continue;

      const common: number[] = [];
      for (const neighbor of vNeighbors[u]) {
        if (vNeighbors[v].has(neighbor)) common.push(neighbor);
      }
      if (common.length !== 2) continue;
      if (vNeighbors[common[0]].size < 4 || vNeighbors[common[1]].size < 4) continue;

      const uFaces = new Set<string>();
      for (const triangle of vTris[u]) {
        const [a, b, c] = tris[triangle];
        if (a === v || b === v || c === v) continue;
        const key = [a, b, c].sort((x, y) => x - y).join('_');
        uFaces.add(key);
      }
      let duplicatesFace = false;
      for (const triangle of vTris[v]) {
        const [a, b, c] = tris[triangle];
        if (a === u || b === u || c === u) continue;
        const key = [a === v ? u : a, b === v ? u : b, c === v ? u : c]
          .sort((x, y) => x - y).join('_');
        if (uFaces.has(key)) { duplicatesFace = true; break; }
      }
      if (duplicatesFace) continue;

      const mx = 0.5 * (pos[u * 3] + pos[v * 3]);
      const my = 0.5 * (pos[u * 3 + 1] + pos[v * 3 + 1]);
      const mz = 0.5 * (pos[u * 3 + 2] + pos[v * 3 + 2]);
      let flips = false;
      const incident = new Set<number>([...vTris[u], ...vTris[v]]);
      for (const triangle of incident) {
        const [a, b, c] = tris[triangle];
        if ((a === u || b === u || c === u) && (a === v || b === v || c === v)) continue;
        const ax = a === u || a === v ? mx : pos[a * 3];
        const ay = a === u || a === v ? my : pos[a * 3 + 1];
        const az = a === u || a === v ? mz : pos[a * 3 + 2];
        const bx = b === u || b === v ? mx : pos[b * 3];
        const by = b === u || b === v ? my : pos[b * 3 + 1];
        const bz = b === u || b === v ? mz : pos[b * 3 + 2];
        const cx = c === u || c === v ? mx : pos[c * 3];
        const cy = c === u || c === v ? my : pos[c * 3 + 1];
        const cz = c === u || c === v ? mz : pos[c * 3 + 2];
        const oabx = pos[b * 3] - pos[a * 3], oaby = pos[b * 3 + 1] - pos[a * 3 + 1], oabz = pos[b * 3 + 2] - pos[a * 3 + 2];
        const oacx = pos[c * 3] - pos[a * 3], oacy = pos[c * 3 + 1] - pos[a * 3 + 1], oacz = pos[c * 3 + 2] - pos[a * 3 + 2];
        const onx = oaby * oacz - oabz * oacy;
        const ony = oabz * oacx - oabx * oacz;
        const onz = oabx * oacy - oaby * oacx;
        const oldLen = Math.hypot(onx, ony, onz);
        const nabx = bx - ax, naby = by - ay, nabz = bz - az;
        const nacx = cx - ax, nacy = cy - ay, nacz = cz - az;
        const nnx = naby * nacz - nabz * nacy;
        const nny = nabz * nacx - nabx * nacz;
        const nnz = nabx * nacy - naby * nacx;
        const newLen = Math.hypot(nnx, nny, nnz);
        if (newLen < 1e-10 || (oldLen > 1e-10 && (onx * nnx + ony * nny + onz * nnz) / (oldLen * newLen) < 0.2)) {
          flips = true;
          break;
        }
      }
      if (flips) continue;

      pos[u * 3] = mx; pos[u * 3 + 1] = my; pos[u * 3 + 2] = mz;
      remap[v] = u;
      alive[v] = 0;
      locked[u] = 1;
      locked[v] = 1;
      for (const neighbor of vNeighbors[u]) locked[neighbor] = 1;
      for (const neighbor of vNeighbors[v]) locked[neighbor] = 1;
      collapsed += 1;
    }

    if (collapsed === 0) break;
    const next: Tri[] = [];
    for (const [a0, b0, c0] of tris) {
      const a = remap[a0], b = remap[b0], c = remap[c0];
      if (a !== b && b !== c && c !== a) next.push([a, b, c]);
    }
    tris = next;
  }

  const compactMap = new Map<number, number>();
  const positions: number[] = [];
  const indices = new Uint32Array(tris.length * 3);
  const compact = (old: number): number => {
    let next = compactMap.get(old);
    if (next === undefined) {
      next = positions.length / 3;
      compactMap.set(old, next);
      positions.push(pos[old * 3], pos[old * 3 + 1], pos[old * 3 + 2]);
    }
    return next;
  };
  for (let t = 0; t < tris.length; t++) {
    indices[t * 3] = compact(tris[t][0]);
    indices[t * 3 + 1] = compact(tris[t][1]);
    indices[t * 3 + 2] = compact(tris[t][2]);
  }
  return { positions: new Float32Array(positions), indices };
}

function runPlaneHunter(mesh: OrderMesh, opts: OrderFinderOptions): OrderMesh {
  const cleanPos = denoiseAndStraighten(
    mesh.positions, mesh.indices,
    opts.antiNoiseStrength ?? 0.6,
    opts.creaseAngleDeg ?? 28
  );
  const targetFaces = Math.max(1, Math.floor(opts.targetFaces));
  const decimateTarget = Math.max(targetFaces * 2, 120);
  const working = mesh.indices.length / 3 > decimateTarget
    ? manifoldSafeDecimate({ positions: cleanPos, indices: mesh.indices }, decimateTarget)
    : { positions: cleanPos, indices: mesh.indices };
  const pos = new Float32Array(working.positions);
  const idx = working.indices;
  const triCount = idx.length / 3;
  const fn = computeFaceNormals(pos, idx);
  const edgeMap = new Map<string, number[]>();
  for (let t = 0; t < triCount; t++) {
    const tri = [idx[t * 3], idx[t * 3 + 1], idx[t * 3 + 2]];
    for (let e = 0; e < 3; e++) {
      const u = Math.min(tri[e], tri[(e + 1) % 3]);
      const v = Math.max(tri[e], tri[(e + 1) % 3]);
      const key = `${u}_${v}`;
      let list = edgeMap.get(key);
      if (!list) { list = []; edgeMap.set(key, list); }
      list.push(t);
    }
  }
  const triAdj: number[][] = Array.from({ length: triCount }, () => []);
  for (const list of edgeMap.values()) {
    if (list.length === 2) {
      triAdj[list[0]].push(list[1]);
      triAdj[list[1]].push(list[0]);
    }
  }
  const cosAngle = Math.cos(((opts.creaseAngleDeg ?? 28) * Math.PI) / 180);
  const group = new Int32Array(triCount).fill(-1);
  let groupCount = 0;
  const groupNormals: [number, number, number][] = [];
  const groupCentroids: [number, number, number][] = [];
  for (let t = 0; t < triCount; t++) {
    if (group[t] !== -1) continue;
    const gId = groupCount++;
    const queue = [t];
    group[t] = gId;
    let snx = 0, sny = 0, snz = 0;
    let scx = 0, scy = 0, scz = 0;
    let count = 0;
    while (queue.length > 0) {
      const cur = queue.pop()!;
      const nx = fn[cur * 3], ny = fn[cur * 3 + 1], nz = fn[cur * 3 + 2];
      snx += nx; sny += ny; snz += nz;
      const a = idx[cur * 3] * 3, b = idx[cur * 3 + 1] * 3, c = idx[cur * 3 + 2] * 3;
      scx += (pos[a] + pos[b] + pos[c]) / 3;
      scy += (pos[a + 1] + pos[b + 1] + pos[c + 1]) / 3;
      scz += (pos[a + 2] + pos[b + 2] + pos[c + 2]) / 3;
      count++;
      const len = Math.hypot(snx, sny, snz) || 1;
      const anx = snx / len, any = sny / len, anz = snz / len;
      for (const nb of triAdj[cur]) {
        if (group[nb] !== -1) continue;
        const dot = anx * fn[nb * 3] + any * fn[nb * 3 + 1] + anz * fn[nb * 3 + 2];
        if (dot >= cosAngle) {
          group[nb] = gId;
          queue.push(nb);
        }
      }
    }
    const len = Math.hypot(snx, sny, snz) || 1;
    groupNormals.push([snx / len, sny / len, snz / len]);
    groupCentroids.push([scx / count, scy / count, scz / count]);
  }
  const vertCount = pos.length / 3;
  const accum = new Float32Array(vertCount * 3);
  const counts = new Uint32Array(vertCount);
  for (let t = 0; t < triCount; t++) {
    const gId = group[t];
    const [nx, ny, nz] = groupNormals[gId];
    const [cx, cy, cz] = groupCentroids[gId];
    for (let k = 0; k < 3; k++) {
      const v = idx[t * 3 + k];
      const vo = v * 3;
      const dist = (pos[vo] - cx) * nx + (pos[vo + 1] - cy) * ny + (pos[vo + 2] - cz) * nz;
      accum[vo] += pos[vo] - dist * nx;
      accum[vo + 1] += pos[vo + 1] - dist * ny;
      accum[vo + 2] += pos[vo + 2] - dist * nz;
      counts[v]++;
    }
  }
  const vTris = buildVertexTriangles(vertCount, idx);
  for (let v = 0; v < vertCount; v++) {
    if (counts[v] > 0) {
      const vo = v * 3;
      const tx = accum[vo] / counts[v];
      const ty = accum[vo + 1] / counts[v];
      const tz = accum[vo + 2] / counts[v];
      if (!moveFlipsTriangle(v, tx, ty, tz, pos, idx, fn, vTris[v])) {
        pos[vo] = tx; pos[vo + 1] = ty; pos[vo + 2] = tz;
        updateIncidentFaceNormals(pos, idx, fn, vTris[v]);
      } else {
        const hx = 0.5 * (pos[vo] + tx);
        const hy = 0.5 * (pos[vo + 1] + ty);
        const hz = 0.5 * (pos[vo + 2] + tz);
        if (!moveFlipsTriangle(v, hx, hy, hz, pos, idx, fn, vTris[v])) {
          pos[vo] = hx; pos[vo + 1] = hy; pos[vo + 2] = hz;
          updateIncidentFaceNormals(pos, idx, fn, vTris[v]);
        }
      }
    }
  }
  return { positions: pos, indices: idx, faceGroups: group };
}

function runVertexClustering(mesh: OrderMesh, opts: OrderFinderOptions): OrderMesh {
  const { minX, minY, minZ, size } = computeBounds(mesh.positions);
  const res = Math.max(4, Math.min(40, Math.round(Math.cbrt(opts.targetFaces * 2.2))));
  const cellSize = size / res;
  const cellMap = new Map<string, { sx: number; sy: number; sz: number; count: number; id: number }>();
  const vertRemap = new Int32Array(mesh.positions.length / 3);
  let nextId = 0;
  for (let v = 0; v < vertRemap.length; v++) {
    const x = mesh.positions[v * 3];
    const y = mesh.positions[v * 3 + 1];
    const z = mesh.positions[v * 3 + 2];
    const gx = Math.floor((x - minX) / cellSize);
    const gy = Math.floor((y - minY) / cellSize);
    const gz = Math.floor((z - minZ) / cellSize);
    const key = `${gx}_${gy}_${gz}`;
    let cell = cellMap.get(key);
    if (!cell) {
      cell = { sx: 0, sy: 0, sz: 0, count: 0, id: nextId++ };
      cellMap.set(key, cell);
    }
    cell.sx += x; cell.sy += y; cell.sz += z; cell.count++;
    vertRemap[v] = cell.id;
  }
  const outPos = new Float32Array(nextId * 3);
  for (const cell of cellMap.values()) {
    outPos[cell.id * 3] = cell.sx / cell.count;
    outPos[cell.id * 3 + 1] = cell.sy / cell.count;
    outPos[cell.id * 3 + 2] = cell.sz / cell.count;
  }
  const outIdx: number[] = [];
  for (let i = 0; i < mesh.indices.length; i += 3) {
    const a = vertRemap[mesh.indices[i]];
    const b = vertRemap[mesh.indices[i + 1]];
    const c = vertRemap[mesh.indices[i + 2]];
    if (a !== b && b !== c && c !== a) outIdx.push(a, b, c);
  }
  return { positions: outPos, indices: new Uint32Array(outIdx) };
}

export function applyOrderFinder(mesh: OrderMesh, opts: OrderFinderOptions): OrderMesh {
  switch (opts.mode) {
    case 'planeHunter': return runPlaneHunter(mesh, opts);
    case 'vertexClustering': return runVertexClustering(mesh, opts);
    default: return mesh;
  }
}
