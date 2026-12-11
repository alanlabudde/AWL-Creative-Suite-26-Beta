import { applyOrderFinder, type OrderFinderOptions, type OrderMesh } from './orderFinder';

function validateMesh(mesh: OrderMesh) {
  if (!mesh.positions.length || mesh.positions.length % 3 || mesh.indices.length % 3 ||
      !mesh.positions.every(Number.isFinite) ||
      !mesh.indices.every(index => index < mesh.positions.length / 3)) {
    throw new Error('Order Finder received invalid mesh coordinates or triangle indices.');
  }
}

/** Share vertices within tolerance, including across neighboring hash-cell boundaries. */
export function weldOrderMesh(mesh: OrderMesh, tolerance = 1e-6): OrderMesh {
  validateMesh(mesh);
  if (!Number.isFinite(tolerance) || tolerance <= 0) throw new Error('Invalid weld tolerance.');
  const positions: number[] = [];
  const cells = new Map<string, number[]>();
  const remap = new Uint32Array(mesh.positions.length / 3);
  const toleranceSq = tolerance * tolerance;
  for (let v = 0; v < remap.length; v++) {
    const x = mesh.positions[v * 3], y = mesh.positions[v * 3 + 1], z = mesh.positions[v * 3 + 2];
    const gx = Math.floor(x / tolerance), gy = Math.floor(y / tolerance), gz = Math.floor(z / tolerance);
    let match = -1;
    search: for (let dz = -1; dz <= 1; dz++) for (let dy = -1; dy <= 1; dy++) for (let dx = -1; dx <= 1; dx++) {
      const candidates = cells.get(`${gx + dx},${gy + dy},${gz + dz}`);
      if (!candidates) continue;
      for (const index of candidates) {
        if ((positions[index * 3] - x) ** 2 + (positions[index * 3 + 1] - y) ** 2 +
            (positions[index * 3 + 2] - z) ** 2 <= toleranceSq) {
          match = index;
          break search;
        }
      }
    }
    if (match === -1) {
      match = positions.length / 3;
      positions.push(x, y, z);
      const key = `${gx},${gy},${gz}`;
      const bucket = cells.get(key);
      if (bucket) bucket.push(match);
      else cells.set(key, [match]);
    }
    remap[v] = match;
  }
  return {
    positions: Float32Array.from(positions),
    indices: Uint32Array.from(mesh.indices, index => remap[index]),
    faceGroups: mesh.faceGroups,
  };
}

/** Remove collapsed, zero-area and duplicate triangles; do not invent topology repairs. */
export function cleanOrderMesh(mesh: OrderMesh): OrderMesh {
  const welded = weldOrderMesh(mesh);
  const p = welded.positions;
  const kept: number[] = [], groups: number[] = [];
  const seen = new Set<string>();
  for (let i = 0; i < welded.indices.length; i += 3) {
    const a = welded.indices[i], b = welded.indices[i + 1], c = welded.indices[i + 2];
    if (a === b || b === c || c === a) continue;
    const abx = p[b * 3] - p[a * 3], aby = p[b * 3 + 1] - p[a * 3 + 1], abz = p[b * 3 + 2] - p[a * 3 + 2];
    const acx = p[c * 3] - p[a * 3], acy = p[c * 3 + 1] - p[a * 3 + 1], acz = p[c * 3 + 2] - p[a * 3 + 2];
    const areaSq = (aby * acz - abz * acy) ** 2 + (abz * acx - abx * acz) ** 2 + (abx * acy - aby * acx) ** 2;
    const edgeScaleSq = Math.max(abx ** 2 + aby ** 2 + abz ** 2, acx ** 2 + acy ** 2 + acz ** 2);
    if (areaSq <= Math.max(1e-24, edgeScaleSq ** 2 * 1e-14)) continue;
    const key = [a, b, c].sort((x, y) => x - y).join(',');
    if (seen.has(key)) continue;
    seen.add(key);
    kept.push(a, b, c);
    if (welded.faceGroups) groups.push(welded.faceGroups[i / 3]);
  }
  if (!kept.length) throw new Error('Order Finder collapsed every triangle. Try a higher target or another mode.');
  const positions: number[] = [], remap = new Map<number, number>();
  const indices = Uint32Array.from(kept, old => {
    let index = remap.get(old);
    if (index === undefined) {
      index = positions.length / 3;
      remap.set(old, index);
      positions.push(p[old * 3], p[old * 3 + 1], p[old * 3 + 2]);
    }
    return index;
  });
  return {
    positions: Float32Array.from(positions), indices,
    ...(welded.faceGroups ? { faceGroups: Int32Array.from(groups) } : {}),
  };
}

/** Best-effort fan caps for simple one-face boundary loops only. */
function capSimpleBoundaryLoops(mesh: OrderMesh): OrderMesh {
  const edgeCounts = new Map<string, number>();
  const triangleCount = mesh.indices.length / 3;
  for (let t = 0; t < triangleCount; t++) {
    const a = mesh.indices[t * 3], b = mesh.indices[t * 3 + 1], c = mesh.indices[t * 3 + 2];
    for (const [u, v] of [[a, b], [b, c], [c, a]] as const) {
      const key = u < v ? `${u}_${v}` : `${v}_${u}`;
      edgeCounts.set(key, (edgeCounts.get(key) ?? 0) + 1);
    }
  }

  // Reverse the mesh's directed boundary edges so cap triangles oppose them.
  const next = new Map<number, number[]>();
  for (let t = 0; t < triangleCount; t++) {
    const a = mesh.indices[t * 3], b = mesh.indices[t * 3 + 1], c = mesh.indices[t * 3 + 2];
    for (const [u, v] of [[a, b], [b, c], [c, a]] as const) {
      const key = u < v ? `${u}_${v}` : `${v}_${u}`;
      if (edgeCounts.get(key) !== 1) continue;
      const outgoing = next.get(v);
      if (outgoing) outgoing.push(u);
      else next.set(v, [u]);
    }
  }
  if (next.size === 0) return mesh;

  const extraPositions: number[] = [];
  const extraIndices: number[] = [];
  const visited = new Set<number>();
  const baseVertexCount = mesh.positions.length / 3;
  for (const start of next.keys()) {
    if (visited.has(start)) continue;
    const loop: number[] = [];
    const local = new Set<number>();
    let current: number | undefined = start;
    let closed = false;
    while (current !== undefined && !local.has(current)) {
      local.add(current);
      loop.push(current);
      const outgoing = next.get(current);
      if (!outgoing || outgoing.length !== 1) break;
      current = outgoing[0];
      if (current === start) { closed = true; break; }
    }
    for (const vertex of local) visited.add(vertex);
    if (!closed || loop.length < 3) continue;

    let cx = 0, cy = 0, cz = 0;
    for (const vertex of loop) {
      cx += mesh.positions[vertex * 3];
      cy += mesh.positions[vertex * 3 + 1];
      cz += mesh.positions[vertex * 3 + 2];
    }
    const center = baseVertexCount + extraPositions.length / 3;
    extraPositions.push(cx / loop.length, cy / loop.length, cz / loop.length);
    for (let i = 0; i < loop.length; i++) {
      extraIndices.push(loop[i], loop[(i + 1) % loop.length], center);
    }
  }
  if (!extraIndices.length) return mesh;

  const positions = new Float32Array(mesh.positions.length + extraPositions.length);
  positions.set(mesh.positions);
  positions.set(extraPositions, mesh.positions.length);
  const indices = new Uint32Array(mesh.indices.length + extraIndices.length);
  indices.set(mesh.indices);
  indices.set(extraIndices, mesh.indices.length);
  return { positions, indices };
}

/** Make adjacent faces traverse their shared two-face edges in opposite directions. */
function unifyTriangleWinding(mesh: OrderMesh): OrderMesh {
  const indices = new Uint32Array(mesh.indices);
  const triangleCount = indices.length / 3;
  const edgeMap = new Map<string, { triangle: number; u: number; v: number }[]>();
  for (let t = 0; t < triangleCount; t++) {
    const a = indices[t * 3], b = indices[t * 3 + 1], c = indices[t * 3 + 2];
    for (const [u, v] of [[a, b], [b, c], [c, a]] as const) {
      const key = u < v ? `${u}_${v}` : `${v}_${u}`;
      const faces = edgeMap.get(key);
      if (faces) faces.push({ triangle: t, u, v });
      else edgeMap.set(key, [{ triangle: t, u, v }]);
    }
  }

  const adjacent: { triangle: number; sameDirection: boolean }[][] =
    Array.from({ length: triangleCount }, () => []);
  for (const faces of edgeMap.values()) {
    if (faces.length !== 2) continue;
    const [a, b] = faces;
    const sameDirection = a.u === b.u && a.v === b.v;
    adjacent[a.triangle].push({ triangle: b.triangle, sameDirection });
    adjacent[b.triangle].push({ triangle: a.triangle, sameDirection });
  }

  const visited = new Uint8Array(triangleCount);
  const flipped = new Uint8Array(triangleCount);
  for (let start = 0; start < triangleCount; start++) {
    if (visited[start]) continue;
    visited[start] = 1;
    const queue = [start];
    while (queue.length) {
      const current = queue.pop()!;
      for (const edge of adjacent[current]) {
        if (visited[edge.triangle]) continue;
        visited[edge.triangle] = 1;
        flipped[edge.triangle] = flipped[current] ^ (edge.sameDirection ? 1 : 0);
        if (flipped[edge.triangle]) {
          const offset = edge.triangle * 3;
          const temp = indices[offset + 1];
          indices[offset + 1] = indices[offset + 2];
          indices[offset + 2] = temp;
        }
        queue.push(edge.triangle);
      }
    }
  }
  return { ...mesh, indices };
}

export function runSafeOrderFinder(mesh: OrderMesh, options: OrderFinderOptions): OrderMesh {
  // Clean input too: Marching Cubes may emit coincident corners at grid-aligned surfaces.
  const input = cleanOrderMesh(mesh);
  const result = cleanOrderMesh(applyOrderFinder(input, options));
  if (options.mode !== 'planeHunter') return result;
  const consistentlyWound = unifyTriangleWinding(result);
  return cleanOrderMesh(unifyTriangleWinding(capSimpleBoundaryLoops(consistentlyWound)));
}
