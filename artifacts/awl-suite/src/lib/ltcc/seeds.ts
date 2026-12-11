import type {
  EdgeCurve, EdgeMetadata, Face, FaceMetadata, HalfEdge, HalfEdgeMesh,
  MeshBuildOptions, Vec3, Vertex,
} from './types';

const EPS = 1e-12;
export const Z_AXIS: Vec3 = { x: 0, y: 0, z: 1 };

export function undirectedEdgeKey(a: number, b: number): string {
  return a < b ? `${a}:${b}` : `${b}:${a}`;
}

export function normalize(v: Vec3, fallback: Vec3 = { x: 1, y: 0, z: 0 }): Vec3 {
  const size = Math.hypot(v.x, v.y, v.z);
  return size > EPS ? { x: v.x / size, y: v.y / size, z: v.z / size } : fallback;
}

function makeStraightCurve(p0: Vec3, p1: Vec3, tension: number): EdgeCurve {
  const direction = normalize({ x: p1.x - p0.x, y: p1.y - p0.y, z: p1.z - p0.z });
  return { p0: { ...p0 }, p1: { ...p1 }, t0: direction, t1: direction, tension, inflect: false };
}

function area2(points: Vec3[]): number {
  let value = 0;
  for (let i = 0; i < points.length; i++) {
    const a = points[i], b = points[(i + 1) % points.length];
    value += a.x * b.y - b.x * a.y;
  }
  return value;
}

function pointInPolygon(point: Vec3, points: Vec3[]): boolean {
  let inside = false;
  for (let i = 0, j = points.length - 1; i < points.length; j = i++) {
    const a = points[i], b = points[j];
    if ((a.y > point.y) !== (b.y > point.y) &&
        point.x < (b.x - a.x) * (point.y - a.y) / (b.y - a.y) + a.x) inside = !inside;
  }
  return inside;
}

/** Area centroid with an interior ear fallback for concave 2D loops. */
export function computeSafeCentroid(points: Vec3[], dimension: '2d' | '3d'): Vec3 {
  if (points.length < 3) throw new Error('A face needs at least three vertices.');
  if (dimension === '3d') {
    const sum = points.reduce((acc, p) => ({ x: acc.x + p.x, y: acc.y + p.y, z: acc.z + p.z }),
      { x: 0, y: 0, z: 0 });
    return { x: sum.x / points.length, y: sum.y / points.length, z: sum.z / points.length };
  }

  let twiceArea = 0, cx = 0, cy = 0;
  let minX = Infinity, maxX = -Infinity, minY = Infinity, maxY = -Infinity;
  for (let i = 0; i < points.length; i++) {
    const a = points[i], b = points[(i + 1) % points.length];
    const cross = a.x * b.y - b.x * a.y;
    twiceArea += cross;
    cx += (a.x + b.x) * cross;
    cy += (a.y + b.y) * cross;
    minX = Math.min(minX, a.x); maxX = Math.max(maxX, a.x);
    minY = Math.min(minY, a.y); maxY = Math.max(maxY, a.y);
  }
  const extent = Math.max(maxX - minX, maxY - minY, Number.MIN_VALUE);
  if (Math.abs(twiceArea) > extent * extent * 1e-14) {
    const candidate = { x: cx / (3 * twiceArea), y: cy / (3 * twiceArea), z: 0 };
    if (Number.isFinite(candidate.x) && Number.isFinite(candidate.y) && pointInPolygon(candidate, points)) return candidate;
  }

  const sign = twiceArea >= 0 ? 1 : -1;
  for (let i = 0; i < points.length; i++) {
    const a = points[(i + points.length - 1) % points.length];
    const b = points[i], c = points[(i + 1) % points.length];
    const turn = (b.x - a.x) * (c.y - b.y) - (b.y - a.y) * (c.x - b.x);
    if (turn * sign <= extent * extent * 1e-14) continue;
    const candidate = { x: (a.x + b.x + c.x) / 3, y: (a.y + b.y + c.y) / 3, z: 0 };
    if (pointInPolygon(candidate, points)) return candidate;
  }

  throw new Error('Could not find an interior point for this face.');
}

function mergeMetadata(a?: EdgeMetadata, b?: EdgeMetadata): EdgeMetadata {
  const colors = [...new Set([
    ...(a?.sourceColors ?? []), ...(a?.color && a.stroke !== false ? [a.color] : []),
    ...(b?.sourceColors ?? []), ...(b?.color && b.stroke !== false ? [b.color] : []),
  ])];
  return {
    ...(a?.color ?? b?.color ? { color: a?.color ?? b?.color } : {}),
    ...(colors.length ? { sourceColors: colors } : {}),
    ...(a?.family ?? b?.family ? { family: a?.family ?? b?.family } : {}),
    ...(a?.stroke === false && b?.stroke === false ? { stroke: false } : {}),
  };
}

export function buildHalfEdgeMesh(
  positions: Vec3[],
  faceLoops: number[][],
  dimension: '2d' | '3d' = '2d',
  defaultTension = 0.33,
  options: MeshBuildOptions = {},
): HalfEdgeMesh {
  if (!Number.isFinite(defaultTension) || defaultTension < 0 || defaultTension > 2) {
    throw new Error('Default curve tension must be between 0 and 2.');
  }

  const vertices = new Map<number, Vertex>();
  positions.forEach((position, id) => {
    if (![position.x, position.y, position.z].every(Number.isFinite)) {
      throw new Error(`Vertex ${id} has a non-finite coordinate.`);
    }
    vertices.set(id, {
      id,
      pos: { x: position.x, y: position.y, z: dimension === '2d' ? 0 : position.z },
      halfEdgeId: null,
      isBoundary: false,
    });
  });

  const halfEdges = new Map<number, HalfEdge>();
  const faces = new Map<number, Face>();
  const directed = new Map<string, number>();
  const undirectedUse = new Map<string, number>();
  let nextHalfEdgeId = 0;

  faceLoops.forEach((loop, faceId) => {
    if (loop.length < 3) throw new Error(`Face ${faceId} needs at least three vertices.`);
    if (new Set(loop).size !== loop.length) throw new Error(`Face ${faceId} repeats a vertex.`);
    for (const id of loop) if (!vertices.has(id)) throw new Error(`Face ${faceId} references missing vertex ${id}.`);

    const points = loop.map(id => vertices.get(id)!.pos);
    const centroid = computeSafeCentroid(points, dimension);
    let normal = Z_AXIS;
    if (dimension === '2d' && area2(points) < 0) normal = { x: 0, y: 0, z: -1 };
    if (dimension === '3d') {
      let nx = 0, ny = 0, nz = 0;
      for (let i = 0; i < points.length; i++) {
        const a = points[i], b = points[(i + 1) % points.length];
        nx += (a.y - b.y) * (a.z + b.z);
        ny += (a.z - b.z) * (a.x + b.x);
        nz += (a.x - b.x) * (a.y + b.y);
      }
      normal = normalize({ x: nx, y: ny, z: nz }, Z_AXIS);
    }

    const loopIds = loop.map(() => nextHalfEdgeId++);
    faces.set(faceId, {
      id: faceId, halfEdgeId: loopIds[0], normal, centroid,
      ...(options.faceMetadata?.[faceId] ?? {}),
    });

    for (let i = 0; i < loop.length; i++) {
      const originId = loop[i], destId = loop[(i + 1) % loop.length];
      const key = `${originId}->${destId}`;
      if (directed.has(key)) throw new Error(`Duplicate directed half-edge ${key}.`);
      const undirected = undirectedEdgeKey(originId, destId);
      const uses = (undirectedUse.get(undirected) ?? 0) + 1;
      if (uses > 2) throw new Error(`Edge ${undirected} is used by more than two faces.`);
      undirectedUse.set(undirected, uses);

      const style = options.edgeMetadata?.get(undirected);
      const edge: HalfEdge = {
        id: loopIds[i], originId, twinId: null,
        nextId: loopIds[(i + 1) % loop.length],
        prevId: loopIds[(i + loop.length - 1) % loop.length],
        faceId, isBoundary: true,
        curve: makeStraightCurve(vertices.get(originId)!.pos, vertices.get(destId)!.pos, defaultTension),
        ...(style?.color ? { color: style.color } : {}),
        ...(style?.sourceColors ? { sourceColors: [...new Set(style.sourceColors)] } : {}),
        ...(style?.family ? { family: style.family } : {}),
        ...(style?.stroke === false ? { stroke: false } : {}),
      };
      halfEdges.set(edge.id, edge);
      directed.set(key, edge.id);
      if (vertices.get(originId)!.halfEdgeId === null) vertices.get(originId)!.halfEdgeId = edge.id;

      const reverseId = directed.get(`${destId}->${originId}`);
      if (reverseId !== undefined) {
        edge.twinId = reverseId;
        edge.isBoundary = false;
        const twin = halfEdges.get(reverseId)!;
        twin.twinId = edge.id;
        twin.isBoundary = false;
        const merged = mergeMetadata(twin, edge);
        if (merged.color) { edge.color = merged.color; twin.color = merged.color; }
        if (merged.sourceColors) {
          edge.sourceColors = [...merged.sourceColors];
          twin.sourceColors = [...merged.sourceColors];
        }
        if (merged.family) { edge.family = merged.family; twin.family = merged.family; }
      }
    }
  });

  for (const edge of halfEdges.values()) {
    if (edge.isBoundary) {
      vertices.get(edge.originId)!.isBoundary = true;
      vertices.get(halfEdges.get(edge.nextId)!.originId)!.isBoundary = true;
    }
  }
  return {
    dimension, vertices, halfEdges, faces,
    ...(options.importFrame ? { importFrame: { ...options.importFrame } } : {}),
    ...(options.toroidalDomain ? { toroidalDomain: { ...options.toroidalDomain } } : {}),
  };
}

export function buildPolygonSeed(sides: number, radius = 150): HalfEdgeMesh {
  const count = Math.floor(sides);
  if (!Number.isFinite(count) || count < 3 || count > 128) throw new Error('Polygon seed sides must be between 3 and 128.');
  if (!Number.isFinite(radius) || radius <= 0) throw new Error('Polygon seed radius must be positive.');
  const positions: Vec3[] = [], loop: number[] = [];
  for (let i = 0; i < count; i++) {
    const angle = -Math.PI / 2 + 2 * Math.PI * i / count;
    positions.push({ x: Math.cos(angle) * radius, y: Math.sin(angle) * radius, z: 0 });
    loop.push(i);
  }
  return buildHalfEdgeMesh(positions, [loop]);
}

export function buildSquareGridSeed(
  cols = 4, rows = 4, cellSize = 80, toroidal = false,
): HalfEdgeMesh {
  if (![cols, rows, cellSize].every(Number.isFinite) || cols < 1 || rows < 1 ||
      cols > 32 || rows > 32 || cellSize <= 0) throw new Error('Invalid square-grid seed dimensions.');
  const positions: Vec3[] = [], faces: number[][] = [];
  const columns = toroidal ? cols : cols + 1, rowCount = toroidal ? rows : rows + 1;
  const offsetX = -cols * cellSize / 2, offsetY = -rows * cellSize / 2;
  for (let row = 0; row < rowCount; row++) for (let col = 0; col < columns; col++) {
    positions.push({ x: offsetX + col * cellSize, y: offsetY + row * cellSize, z: 0 });
  }
  for (let row = 0; row < rows; row++) for (let col = 0; col < cols; col++) {
    const nextRow = toroidal ? (row + 1) % rows : row + 1;
    const nextCol = toroidal ? (col + 1) % cols : col + 1;
    faces.push([
      row * columns + col,
      row * columns + nextCol,
      nextRow * columns + nextCol,
      nextRow * columns + col,
    ]);
  }
  return buildHalfEdgeMesh(positions, faces);
}

export function buildHexGridSeed(rings = 2, hexRadius = 55): HalfEdgeMesh {
  if (!Number.isInteger(rings) || rings < 0 || rings > 16 || !Number.isFinite(hexRadius) || hexRadius <= 0) {
    throw new Error('Invalid hex-grid seed dimensions.');
  }
  const positions: Vec3[] = [], faceLoops: number[][] = [], lookup = new Map<string, number>();
  const getVertex = (x: number, y: number) => {
    const key = `${Math.round(x * 1e8)}:${Math.round(y * 1e8)}`;
    const existing = lookup.get(key);
    if (existing !== undefined) return existing;
    const id = positions.length;
    positions.push({ x, y, z: 0 });
    lookup.set(key, id);
    return id;
  };
  const sqrt3 = Math.sqrt(3);
  for (let q = -rings; q <= rings; q++) {
    const rMin = Math.max(-rings, -q - rings), rMax = Math.min(rings, -q + rings);
    for (let r = rMin; r <= rMax; r++) {
      const cx = hexRadius * sqrt3 * (q + r / 2), cy = hexRadius * 1.5 * r;
      const loop: number[] = [];
      for (let i = 0; i < 6; i++) {
        const angle = (Math.PI / 180) * (60 * i - 30);
        loop.push(getVertex(cx + hexRadius * Math.cos(angle), cy + hexRadius * Math.sin(angle)));
      }
      faceLoops.push(loop);
    }
  }
  return buildHalfEdgeMesh(positions, faceLoops);
}

export function buildOctagonalSquareSeed(cols = 3, rows = 3, side = 46): HalfEdgeMesh {
  if (!Number.isInteger(cols) || !Number.isInteger(rows) || cols < 1 || rows < 1 || cols > 12 || rows > 12 || !Number.isFinite(side) || side <= 0) {
    throw new Error('Invalid octagonal-square seed dimensions.');
  }
  const positions: Vec3[] = [], faceLoops: number[][] = [], lookup = new Map<string, number>();
  const getVertex = (x: number, y: number) => {
    const key = `${Math.round(x * 1e6)}:${Math.round(y * 1e6)}`;
    const existing = lookup.get(key);
    if (existing !== undefined) return existing;
    const id = positions.length;
    positions.push({ x, y, z: 0 });
    lookup.set(key, id);
    return id;
  };
  const h = side / 2;
  const a = side * (1 + Math.SQRT2) / 2;
  const step = 2 * a;
  const originX = -((cols - 1) * step) / 2;
  const originY = -((rows - 1) * step) / 2;

  for (let row = 0; row < rows; row++) for (let col = 0; col < cols; col++) {
    const cx = originX + col * step, cy = originY + row * step;
    faceLoops.push([
      getVertex(cx + a, cy - h),
      getVertex(cx + a, cy + h),
      getVertex(cx + h, cy + a),
      getVertex(cx - h, cy + a),
      getVertex(cx - a, cy + h),
      getVertex(cx - a, cy - h),
      getVertex(cx - h, cy - a),
      getVertex(cx + h, cy - a),
    ]);
  }
  for (let row = 0; row < rows - 1; row++) for (let col = 0; col < cols - 1; col++) {
    const cx = originX + col * step + a, cy = originY + row * step + a;
    const d = a - h;
    faceLoops.push([
      getVertex(cx, cy - d),
      getVertex(cx + d, cy),
      getVertex(cx, cy + d),
      getVertex(cx - d, cy),
    ]);
  }
  return buildHalfEdgeMesh(positions, faceLoops);
}

export function buildPenrosePatchSeed(subdivisions = 2, radius = 180): HalfEdgeMesh {
  const PHI = (1 + Math.sqrt(5)) / 2;
  type Tri = { type: 'A' | 'B'; a: Vec3; b: Vec3; c: Vec3 };
  const mix = (p: Vec3, q: Vec3, t: number): Vec3 => ({
    x: p.x + (q.x - p.x) * t, y: p.y + (q.y - p.y) * t, z: 0,
  });

  // 10 Type-A Robinson triangles around a 5-fold sun.
  let tris: Tri[] = [];
  for (let i = 0; i < 10; i++) {
    const angle0 = (2 * i - 1) * Math.PI / 10;
    const angle1 = (2 * i + 1) * Math.PI / 10;
    const b: Vec3 = { x: radius * Math.cos(angle0), y: radius * Math.sin(angle0), z: 0 };
    const c: Vec3 = { x: radius * Math.cos(angle1), y: radius * Math.sin(angle1), z: 0 };
    const origin: Vec3 = { x: 0, y: 0, z: 0 };
    tris.push(i % 2 === 0 ? { type: 'A', a: origin, b, c } : { type: 'A', a: origin, b: c, c: b });
  }

  for (let step = 0; step < subdivisions; step++) {
    const next: Tri[] = [];
    for (const t of tris) {
      if (t.type === 'A') {
        const p = mix(t.a, t.b, 1 / PHI);
        next.push({ type: 'A', a: t.c, b: p, c: t.b });
        next.push({ type: 'B', a: p, b: t.c, c: t.a });
      } else {
        const q = mix(t.b, t.a, 1 / PHI);
        const r = mix(t.b, t.c, 1 / PHI);
        next.push({ type: 'B', a: r, b: t.c, c: t.a });
        next.push({ type: 'B', a: q, b: r, c: t.b });
        next.push({ type: 'A', a: r, b: q, c: t.a });
      }
    }
    tris = next;
  }

  const positions: Vec3[] = [], lookup = new Map<string, number>();
  const getVertex = (p: Vec3) => {
    const key = `${Math.round(p.x * 1e5)}:${Math.round(p.y * 1e5)}`;
    const existing = lookup.get(key);
    if (existing !== undefined) return existing;
    const id = positions.length;
    positions.push({ x: p.x, y: p.y, z: 0 });
    lookup.set(key, id);
    return id;
  };

  // Glue matching half-rhombuses along their shared base (b, c) into full rhombuses.
  const byBase = new Map<string, { type: 'A' | 'B'; aId: number; bId: number; cId: number }[]>();
  for (const t of tris) {
    const aId = getVertex(t.a), bId = getVertex(t.b), cId = getVertex(t.c);
    const key = `${t.type}:${undirectedEdgeKey(bId, cId)}`;
    const list = byBase.get(key) ?? [];
    list.push({ type: t.type, aId, bId, cId });
    byBase.set(key, list);
  }

  const faceLoops: number[][] = [];
  for (const pair of byBase.values()) {
    if (pair.length !== 2) continue;
    const [first, second] = pair;
    const loop = [first.aId, first.bId, second.aId, first.cId];
    if (area2(loop.map(id => positions[id])) < 0) loop.reverse();
    faceLoops.push(loop);
  }
  return buildHalfEdgeMesh(positions, faceLoops);
}

export function createSeedFromCode(seedCode: string | null, toroidal = false): HalfEdgeMesh {
  const code = (seedCode ?? 'S').toUpperCase();
  if (code === 'S') return buildSquareGridSeed(4, 4, 80, toroidal);
  if (code === 'H') {
    if (toroidal) throw new Error('Toroidal seed mode is currently supported only for S.');
    return buildHexGridSeed(2, 55);
  }
  if (code === 'O') {
    if (toroidal) throw new Error('Toroidal seed mode is currently supported only for S.');
    return buildOctagonalSquareSeed(3, 3, 46);
  }
  if (code === 'P') {
    if (toroidal) throw new Error('Toroidal seed mode is currently supported only for S.');
    return buildPenrosePatchSeed(2, 180);
  }
  const polygon = code.match(/^P(\d+)$/);
  if (polygon) {
    if (toroidal) throw new Error('Toroidal seed mode is currently supported only for S.');
    return buildPolygonSeed(Number(polygon[1]), 160);
  }
  throw new Error(`Unknown seed '${seedCode}'. Use S, H, O, P, or Pn (such as P6).`);
}
