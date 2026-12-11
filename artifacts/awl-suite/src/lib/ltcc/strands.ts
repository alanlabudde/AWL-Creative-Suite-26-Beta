import type { Graph, Point } from '../conway-way/geometry';
import type { HalfEdgeMesh, TorusDomain } from './types';

/**
 * Open lines ("strands") are drawn lines that do not bound any closed shape, such as a
 * fish tail made of two crossing lines. LTCC operators work on closed faces, so these
 * lines used to be discarded. They are kept here as their own layer and, when they touch
 * a shape, they ride along with that shape through Conway operators.
 */
export interface Strand {
  points: Point[];
  color: string;
  opacity: number;
  /** Graph face index of the shape this line touches, shared by seam-split pieces. */
  attachFace?: number;
  /** Where the line touches that shape (in the same tile coordinates as `points`). */
  anchor?: Point;
}

const edgeKey = (a: number, b: number) => a < b ? `${a}:${b}` : `${b}:${a}`;

/** Find every non-frame edge that no face uses and chain them into polylines. */
export function extractStrands(graph: Graph, domain?: TorusDomain): Strand[] {
  const faceEdges = new Set<string>();
  const vertexFaces = new Map<number, number[]>();
  graph.faces.forEach((loop, face) => loop.forEach((vertex, index) => {
    faceEdges.add(edgeKey(vertex, loop[(index + 1) % loop.length]));
    const list = vertexFaces.get(vertex);
    if (list) { if (!list.includes(face)) list.push(face); } else vertexFaces.set(vertex, [face]);
  }));
  const open = graph.edges.filter(edge => edge.kind !== 'frame' &&
    edge.family !== 'frame' && edge.family !== 'region-partition' && !faceEdges.has(edgeKey(edge.a, edge.b)));
  if (!open.length) return [];

  const adjacency = new Map<number, number[]>();
  open.forEach((edge, index) => {
    for (const vertex of [edge.a, edge.b]) {
      const list = adjacency.get(vertex);
      if (list) list.push(index); else adjacency.set(vertex, [index]);
    }
  });
  const used = new Set<number>();
  const chains: { vertices: number[]; edge: number }[] = [];
  const walk = (startVertex: number, firstEdge: number) => {
    const vertices = [startVertex];
    let vertex = startVertex, edgeIndex = firstEdge;
    while (edgeIndex >= 0 && !used.has(edgeIndex)) {
      used.add(edgeIndex);
      const edge = open[edgeIndex];
      vertex = edge.a === vertex ? edge.b : edge.a;
      vertices.push(vertex);
      const next = adjacency.get(vertex) ?? [];
      // Continue only through simple pass-through points of the open-line network.
      edgeIndex = next.length === 2 && !vertexFaces.has(vertex) ? next.find(e => !used.has(e)) ?? -1 : -1;
    }
    chains.push({ vertices, edge: firstEdge });
  };
  // Start at chain ends (degree != 2 or touching a shape) first, then close remaining loops.
  for (const [vertex, edges] of adjacency) {
    if (edges.length === 2 && !vertexFaces.has(vertex)) continue;
    for (const edge of edges) if (!used.has(edge)) walk(vertex, edge);
  }
  open.forEach((edge, index) => { if (!used.has(index)) walk(edge.a, index); });

  const strands: Strand[] = chains.map(chain => {
    const edge = open[chain.edge];
    const ends = [chain.vertices[0], chain.vertices.at(-1)!];
    const touching = ends.find(vertex => vertexFaces.has(vertex));
    const strand: Strand = {
      points: chain.vertices.map(vertex => ({ ...graph.vertices[vertex] })),
      color: edge.color,
      opacity: edge.opacity ?? 1,
    };
    if (touching !== undefined) {
      // Prefer the smallest touching face: a tail belongs to the fish, not the background.
      const faces = vertexFaces.get(touching)!;
      strand.attachFace = faces.reduce((best, face) =>
        faceArea(graph, face) < faceArea(graph, best) ? face : best, faces[0]);
      strand.anchor = { ...graph.vertices[touching] };
    }
    return strand;
  });

  if (domain) shareSeamAttachments(strands, domain);
  return strands;
}

function faceArea(graph: Graph, face: number): number {
  const loop = graph.faces[face];
  let area = 0;
  for (let index = 0; index < loop.length; index++) {
    const a = graph.vertices[loop[index]], b = graph.vertices[loop[(index + 1) % loop.length]];
    area += a.x * b.y - b.x * a.y;
  }
  return Math.abs(area) / 2;
}

/** Pieces of one line cut at the torus seam share the attachment of the piece that touches a shape. */
function shareSeamAttachments(strands: Strand[], domain: TorusDomain) {
  const tolerance = Math.max(domain.width, domain.height) * 1e-6 + 1e-6;
  const seamKey = (point: Point) => {
    const onX = Math.abs(point.x) <= tolerance || Math.abs(point.x - domain.width) <= tolerance;
    const onY = Math.abs(point.y) <= tolerance || Math.abs(point.y - domain.height) <= tolerance;
    if (!onX && !onY) return null;
    const x = onX ? 0 : point.x, y = onY ? 0 : point.y;
    return `${Math.round(x * 1000)}:${Math.round(y * 1000)}`;
  };
  const parent = strands.map((_, index) => index);
  const find = (value: number): number => parent[value] === value ? value : (parent[value] = find(parent[value]));
  const byKey = new Map<string, number>();
  strands.forEach((strand, index) => {
    for (const point of [strand.points[0], strand.points.at(-1)!]) {
      const key = seamKey(point);
      if (!key) continue;
      const other = byKey.get(key);
      if (other === undefined) byKey.set(key, index);
      else parent[find(index)] = find(other);
    }
  });
  const groups = new Map<number, number[]>();
  strands.forEach((_, index) => {
    const root = find(index);
    const list = groups.get(root);
    if (list) list.push(index); else groups.set(root, [index]);
  });
  for (const members of groups.values()) {
    const owner = members.find(index => strands[index].attachFace !== undefined);
    if (owner === undefined) continue;
    const { attachFace, anchor } = strands[owner];
    // Express the shared anchor in each piece's own tile so it moves with the right image.
    for (const index of members) {
      if (index === owner) continue;
      const first = strands[index].points[0];
      strands[index].attachFace = attachFace;
      strands[index].anchor = {
        x: anchor!.x + Math.round((first.x - anchor!.x) / domain.width) * domain.width,
        y: anchor!.y + Math.round((first.y - anchor!.y) / domain.height) * domain.height,
      };
    }
  }
}

type Box = { minX: number; minY: number; maxX: number; maxY: number };

function meshFaceBoxes(mesh: HalfEdgeMesh, domain?: TorusDomain): Map<number, Box> {
  const boxes = new Map<number, Box>();
  for (const face of mesh.faces.values()) {
    if (face.sourceFaceIndex === undefined) continue;
    const points: Point[] = [];
    let edge = mesh.halfEdges.get(face.halfEdgeId);
    for (let guard = 0; edge && guard < 100_000; guard++) {
      const vertex = mesh.vertices.get(edge.originId);
      if (vertex) {
        const previous = points.at(-1);
        let { x, y } = vertex.pos;
        // Walk the face continuously across the torus seam.
        if (domain && previous) {
          x += Math.round((previous.x - x) / domain.width) * domain.width;
          y += Math.round((previous.y - y) / domain.height) * domain.height;
        }
        points.push({ x, y });
      }
      edge = mesh.halfEdges.get(edge.nextId);
      if (!edge || edge.id === face.halfEdgeId) break;
    }
    if (!points.length) continue;
    const box = boxes.get(face.sourceFaceIndex) ?? { minX: Infinity, minY: Infinity, maxX: -Infinity, maxY: -Infinity };
    for (const point of points) {
      box.minX = Math.min(box.minX, point.x); box.maxX = Math.max(box.maxX, point.x);
      box.minY = Math.min(box.minY, point.y); box.maxY = Math.max(box.maxY, point.y);
    }
    boxes.set(face.sourceFaceIndex, box);
  }
  return boxes;
}

/**
 * Re-place each attached open line relative to what its shape became after the operators:
 * the anchor keeps its relative position inside the shape's bounds, and the line scales
 * with the shape. Unattached lines, and shapes an operator no longer traces, stay put.
 */
export function placeStrands(
  strands: readonly Strand[], sourceMesh: HalfEdgeMesh | null, resultMesh: HalfEdgeMesh | null,
  domain?: TorusDomain,
): Strand[] {
  if (!strands.length || !sourceMesh || !resultMesh || sourceMesh === resultMesh) return [...strands];
  const before = meshFaceBoxes(sourceMesh, domain);
  const after = meshFaceBoxes(resultMesh, domain);
  return strands.map(strand => {
    if (strand.attachFace === undefined || !strand.anchor) return strand;
    const from = before.get(strand.attachFace), to = after.get(strand.attachFace);
    if (!from || !to) return strand;
    const fromW = Math.max(1e-6, from.maxX - from.minX), fromH = Math.max(1e-6, from.maxY - from.minY);
    const toW = to.maxX - to.minX, toH = to.maxY - to.minY;
    if (domain && (toW > domain.width * 0.9 || toH > domain.height * 0.9)) return strand;
    // Bring the anchor to the tile image nearest this face before measuring it.
    let { x: ax, y: ay } = strand.anchor;
    let shiftX = 0, shiftY = 0;
    if (domain) {
      shiftX = Math.round(((from.minX + from.maxX) / 2 - ax) / domain.width) * domain.width;
      shiftY = Math.round(((from.minY + from.maxY) / 2 - ay) / domain.height) * domain.height;
      ax += shiftX; ay += shiftY;
    }
    const u = (ax - from.minX) / fromW, v = (ay - from.minY) / fromH;
    const nx = to.minX + u * toW, ny = to.minY + v * toH;
    const scale = Math.sqrt(Math.max(0, (toW * toH) / (fromW * fromH))) || 1;
    return {
      ...strand,
      anchor: { x: nx - shiftX, y: ny - shiftY },
      points: strand.points.map(point => ({
        x: nx - shiftX + (point.x + shiftX - ax) * scale,
        y: ny - shiftY + (point.y + shiftY - ay) * scale,
      })),
    };
  });
}

/** Move strands from packet coordinates into the mesh's coordinate system (torus meshes are centered). */
export function strandsForMesh(graph: Graph, mesh: HalfEdgeMesh, periodic = !!mesh.toroidalDomain): Strand[] {
  const domain = mesh.toroidalDomain;
  // Seam pieces of one line are paired whenever the drawing is a torus tile, even if no
  // closed shape crosses the seam (then the mesh itself stays frame-locked).
  const strands = extractStrands(graph, periodic ? { width: graph.width, height: graph.height } : undefined);
  if (!domain) return strands;
  const dx = domain.width / 2, dy = domain.height / 2;
  const move = (point: Point) => ({ x: point.x - dx, y: point.y - dy });
  return strands.map(strand => ({
    ...strand,
    points: strand.points.map(move),
    ...(strand.anchor ? { anchor: move(strand.anchor) } : {}),
  }));
}
