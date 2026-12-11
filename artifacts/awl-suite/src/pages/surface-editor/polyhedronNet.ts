import { earClipTriangulate } from './vendor/polyhedronisme/triangulate.js';

export type Point2 = [number, number];

export interface UnfoldedFace {
  faceIndex: number;
  vertexIds: number[];
  points: Point2[];
}

export interface NetLine {
  edgeKey: string;
  a: Point2;
  b: Point2;
}

export interface PolyhedronNetLayout {
  faces: UnfoldedFace[];
  foldLines: NetLine[];
  cutLines: NetLine[];
  bounds: { minX: number; minY: number; maxX: number; maxY: number };
  overlappingPairs: number;
}

interface FaceEdge {
  faceIndex: number;
  a: number;
  b: number;
  key: string;
}

interface PlacedFace extends UnfoldedFace {
  pointByVertex: Map<number, Point2>;
  center: Point2;
  triangles: Point2[][];
}

interface PlacementCandidate {
  face: PlacedFace;
  parentFace: number;
  edgeKey: string;
  overlapArea: number;
  boundsGrowth: number;
  boundsAspectRatio: number;
}

const MAX_UNFOLD_FACES = 240;
const AREA_EPSILON = 1e-7;
const EDGE_EPSILON = 1e-9;

function edgeKey(a: number, b: number): string {
  return a < b ? `${a}:${b}` : `${b}:${a}`;
}

function point3(vertices: Float32Array, index: number): [number, number, number] {
  const offset = index * 3;
  return [vertices[offset], vertices[offset + 1], vertices[offset + 2]];
}

function subtract3(a: number[], b: number[]): [number, number, number] {
  return [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
}

function dot3(a: number[], b: number[]): number {
  return a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
}

function cross3(a: number[], b: number[]): [number, number, number] {
  return [
    a[1] * b[2] - a[2] * b[1],
    a[2] * b[0] - a[0] * b[2],
    a[0] * b[1] - a[1] * b[0],
  ];
}

function normalize3(value: number[]): [number, number, number] {
  const length = Math.hypot(value[0], value[1], value[2]);
  if (!Number.isFinite(length) || length < EDGE_EPSILON) {
    throw new Error('A face has a degenerate edge and cannot be unfolded.');
  }
  return [value[0] / length, value[1] / length, value[2] / length];
}

function newellNormal(vertices: Float32Array, face: number[]): [number, number, number] {
  let nx = 0;
  let ny = 0;
  let nz = 0;
  for (let index = 0; index < face.length; index += 1) {
    const current = point3(vertices, face[index]);
    const next = point3(vertices, face[(index + 1) % face.length]);
    nx += (current[1] - next[1]) * (current[2] + next[2]);
    ny += (current[2] - next[2]) * (current[0] + next[0]);
    nz += (current[0] - next[0]) * (current[1] + next[1]);
  }
  return normalize3([nx, ny, nz]);
}

function faceCoordinatesFromEdge(
  vertices: Float32Array,
  face: number[],
  edgeA: number,
  edgeB: number,
): { points: Point2[]; center: Point2; edgeLength: number } {
  const origin = point3(vertices, edgeA);
  const edgeVector = subtract3(point3(vertices, edgeB), origin);
  const edgeLength = Math.hypot(...edgeVector);
  if (edgeLength < EDGE_EPSILON) throw new Error('A face contains a zero-length edge.');
  const axisX = normalize3(edgeVector);
  const normal = newellNormal(vertices, face);
  const axisY = normalize3(cross3(normal, axisX));
  const points = face.map(index => {
    const relative = subtract3(point3(vertices, index), origin);
    return [dot3(relative, axisX), dot3(relative, axisY)] as Point2;
  });
  return {
    points,
    center: [
      points.reduce((sum, point) => sum + point[0], 0) / points.length,
      points.reduce((sum, point) => sum + point[1], 0) / points.length,
    ],
    edgeLength,
  };
}

function signedArea(ring: Point2[]): number {
  let area = 0;
  for (let index = 0; index < ring.length; index += 1) {
    const next = ring[(index + 1) % ring.length];
    area += ring[index][0] * next[1] - next[0] * ring[index][1];
  }
  return area / 2;
}

function boundsOfFaces(faces: Iterable<UnfoldedFace>): PolyhedronNetLayout['bounds'] {
  const bounds = { minX: Infinity, minY: Infinity, maxX: -Infinity, maxY: -Infinity };
  for (const face of Array.from(faces)) {
    for (const [x, y] of face.points) {
      bounds.minX = Math.min(bounds.minX, x);
      bounds.minY = Math.min(bounds.minY, y);
      bounds.maxX = Math.max(bounds.maxX, x);
      bounds.maxY = Math.max(bounds.maxY, y);
    }
  }
  return bounds;
}

function boundingBoxArea(faces: Iterable<UnfoldedFace>): number {
  const bounds = boundsOfFaces(faces);
  if (!Number.isFinite(bounds.minX)) return 0;
  return Math.max(0, bounds.maxX - bounds.minX) * Math.max(0, bounds.maxY - bounds.minY);
}

function boundingBoxAspectRatio(faces: Iterable<UnfoldedFace>): number {
  const bounds = boundsOfFaces(faces);
  if (!Number.isFinite(bounds.minX)) return 1;
  const width = Math.max(EDGE_EPSILON, bounds.maxX - bounds.minX);
  const height = Math.max(EDGE_EPSILON, bounds.maxY - bounds.minY);
  return Math.max(width, height) / Math.min(width, height);
}

function placeFaceAcrossEdge(
  vertices: Float32Array,
  childFaceIndex: number,
  faces: number[][],
  edge: FaceEdge,
  parent: PlacedFace,
): PlacedFace {
  const targetA = parent.pointByVertex.get(edge.a);
  const targetB = parent.pointByVertex.get(edge.b);
  if (!targetA || !targetB) throw new Error('The shared edge is missing from the current net.');

  const local = faceCoordinatesFromEdge(vertices, faces[childFaceIndex], edge.a, edge.b);
  const direction: Point2 = [
    (targetB[0] - targetA[0]) / local.edgeLength,
    (targetB[1] - targetA[1]) / local.edgeLength,
  ];
  const perpendicular: Point2 = [-direction[1], direction[0]];
  const parentSide = Math.sign(
    direction[0] * (parent.center[1] - targetA[1])
      - direction[1] * (parent.center[0] - targetA[0]),
  ) || 1;
  const childSide = Math.sign(local.center[1]) || 1;
  const sideMultiplier = -parentSide / childSide;
  const points = local.points.map(([x, y]) => [
    targetA[0] + direction[0] * x + perpendicular[0] * y * sideMultiplier,
    targetA[1] + direction[1] * x + perpendicular[1] * y * sideMultiplier,
  ] as Point2);
  const pointByVertex = new Map<number, Point2>();
  faces[childFaceIndex].forEach((vertexId, index) => pointByVertex.set(vertexId, points[index]));
  const triangles = triangulateFace(points);
  return {
    faceIndex: childFaceIndex,
    vertexIds: faces[childFaceIndex],
    points,
    pointByVertex,
    center: [
      points.reduce((sum, point) => sum + point[0], 0) / points.length,
      points.reduce((sum, point) => sum + point[1], 0) / points.length,
    ],
    triangles,
  };
}

function faceSurfaceArea(vertices: Float32Array, face: number[]): number {
  const local = faceCoordinatesFromEdge(vertices, face, face[0], face[1]);
  return Math.abs(signedArea(local.points));
}

function triangulateFace(points: Point2[]): Point2[][] {
  const indices = earClipTriangulate(points);
  if (indices.length !== points.length - 2) {
    throw new Error('A face could not be triangulated for net overlap checking.');
  }
  return indices.map((triangle: number[]) => triangle.map(index => points[index]));
}

function cross2(a: Point2, b: Point2, point: Point2): number {
  return (b[0] - a[0]) * (point[1] - a[1]) - (b[1] - a[1]) * (point[0] - a[0]);
}

function lineIntersection(start: Point2, end: Point2, a: Point2, b: Point2): Point2 {
  const dx = end[0] - start[0];
  const dy = end[1] - start[1];
  const ex = b[0] - a[0];
  const ey = b[1] - a[1];
  const denominator = dx * ey - dy * ex;
  if (Math.abs(denominator) < EDGE_EPSILON) return end;
  const t = ((a[0] - start[0]) * ey - (a[1] - start[1]) * ex) / denominator;
  return [start[0] + dx * t, start[1] + dy * t];
}

function intersectTriangles(subject: Point2[], clip: Point2[]): number {
  let output = subject.map(point => [point[0], point[1]] as Point2);
  const winding = Math.sign(signedArea(clip)) || 1;
  for (let edgeIndex = 0; edgeIndex < clip.length; edgeIndex += 1) {
    const a = clip[edgeIndex];
    const b = clip[(edgeIndex + 1) % clip.length];
    const input = output;
    output = [];
    if (!input.length) break;
    let start = input[input.length - 1];
    let startInside = winding * cross2(a, b, start) >= -AREA_EPSILON;
    for (const end of input) {
      const endInside = winding * cross2(a, b, end) >= -AREA_EPSILON;
      if (endInside !== startInside) output.push(lineIntersection(start, end, a, b));
      if (endInside) output.push(end);
      start = end;
      startInside = endInside;
    }
  }
  return output.length >= 3 ? Math.abs(signedArea(output)) : 0;
}

function triangleBoundsOverlap(first: Point2[], second: Point2[]): boolean {
  const a = boundsOfFaces([{ faceIndex: 0, vertexIds: [], points: first }]);
  const b = boundsOfFaces([{ faceIndex: 0, vertexIds: [], points: second }]);
  return !(
    a.maxX <= b.minX + AREA_EPSILON
    || b.maxX <= a.minX + AREA_EPSILON
    || a.maxY <= b.minY + AREA_EPSILON
    || b.maxY <= a.minY + AREA_EPSILON
  );
}

function intersectionArea(first: PlacedFace, second: PlacedFace): number {
  let area = 0;
  for (const firstTriangle of first.triangles) {
    for (const secondTriangle of second.triangles) {
      if (triangleBoundsOverlap(firstTriangle, secondTriangle)) {
        area += intersectTriangles(firstTriangle, secondTriangle);
      }
    }
  }
  return area;
}

function buildAdjacency(faces: number[][]): Map<number, FaceEdge[]> {
  const edges = new Map<string, FaceEdge[]>();
  faces.forEach((face, faceIndex) => {
    for (let index = 0; index < face.length; index += 1) {
      const a = face[index];
      const b = face[(index + 1) % face.length];
      const key = edgeKey(a, b);
      const list = edges.get(key) ?? [];
      list.push({ faceIndex, a, b, key });
      edges.set(key, list);
    }
  });

  const adjacency = new Map<number, FaceEdge[]>();
  for (const [key, connected] of Array.from(edges.entries())) {
    for (const edge of connected) {
      const neighbors = adjacency.get(edge.faceIndex) ?? [];
      for (const other of connected) {
        if (other.faceIndex !== edge.faceIndex) {
          neighbors.push({ ...edge, faceIndex: other.faceIndex, key });
          break;
        }
      }
      adjacency.set(edge.faceIndex, neighbors);
    }
  }
  return adjacency;
}

function overlapAgainstPlaced(candidate: PlacedFace, placed: PlacedFace[]): number {
  return placed.reduce((sum, other) => sum + intersectionArea(candidate, other), 0);
}

function compareCandidates(a: PlacementCandidate, b: PlacementCandidate): number {
  const overlapDelta = a.overlapArea - b.overlapArea;
  if (Math.abs(overlapDelta) > AREA_EPSILON) return overlapDelta;
  const aspectDelta = a.boundsAspectRatio - b.boundsAspectRatio;
  if (Math.abs(aspectDelta) > 1e-6) return aspectDelta;
  const boundsDelta = a.boundsGrowth - b.boundsGrowth;
  if (Math.abs(boundsDelta) > AREA_EPSILON) return boundsDelta;
  return a.face.faceIndex - b.face.faceIndex || a.parentFace - b.parentFace;
}

/**
 * Unfold a closed polyhedron into a connected 2D net. A deterministic greedy
 * spanning-tree search prefers placements with no interior overlap, then the
 * smallest added bounding-box area. Edges not in the tree are cut edges.
 */
export function buildPolyhedronNetLayout(
  vertices: Float32Array,
  faces: number[][],
): PolyhedronNetLayout {
  if (!faces.length || !vertices.length) throw new Error('Choose a polyhedron before unfolding a net.');
  if (faces.length > MAX_UNFOLD_FACES) {
    throw new Error(`Net unfolding is limited to ${MAX_UNFOLD_FACES} faces. Simplify the recipe first.`);
  }
  faces.forEach((face, index) => {
    if (face.length < 3 || face.some(vertex => vertex * 3 + 2 >= vertices.length)) {
      throw new Error(`Face ${index + 1} has invalid vertices and cannot be unfolded.`);
    }
  });

  const rootFaceIndex = faces
    .map((face, index) => ({ index, area: faceSurfaceArea(vertices, face) }))
    .sort((a, b) => b.area - a.area || a.index - b.index)[0].index;
  const rootLocal = faceCoordinatesFromEdge(vertices, faces[rootFaceIndex], faces[rootFaceIndex][0], faces[rootFaceIndex][1]);
  const rootPoints = rootLocal.points.map(point => [point[0], point[1]] as Point2);
  const rootPointByVertex = new Map<number, Point2>();
  faces[rootFaceIndex].forEach((vertexId, index) => rootPointByVertex.set(vertexId, rootPoints[index]));
  const root: PlacedFace = {
    faceIndex: rootFaceIndex,
    vertexIds: faces[rootFaceIndex],
    points: rootPoints,
    pointByVertex: rootPointByVertex,
    center: rootLocal.center,
    triangles: triangulateFace(rootPoints),
  };

  const adjacency = buildAdjacency(faces);
  const placed = new Map<number, PlacedFace>([[rootFaceIndex, root]]);
  const treeEdges = new Set<string>();
  let overlappingPairs = 0;

  while (placed.size < faces.length) {
    const candidates: PlacementCandidate[] = [];
    for (let faceIndex = 0; faceIndex < faces.length; faceIndex += 1) {
      if (placed.has(faceIndex)) continue;
      for (const edge of adjacency.get(faceIndex) ?? []) {
        const parent = placed.get(edge.faceIndex);
        if (!parent) continue;
        const candidate = placeFaceAcrossEdge(vertices, faceIndex, faces, edge, parent);
        const placedFaces = Array.from(placed.values());
        const overlapArea = overlapAgainstPlaced(candidate, placedFaces);
        const oldBounds = boundingBoxArea(placedFaces);
        const boundsGrowth = boundingBoxArea([...placedFaces, candidate]) - oldBounds;
        const boundsAspectRatio = boundingBoxAspectRatio([...placedFaces, candidate]);
        candidates.push({
          face: candidate,
          parentFace: edge.faceIndex,
          edgeKey: edge.key,
          overlapArea,
          boundsGrowth,
          boundsAspectRatio,
        });
      }
    }
    if (!candidates.length) {
      throw new Error('These faces are not connected by shared edges, so a single net cannot be formed.');
    }
    candidates.sort(compareCandidates);
    const chosen = candidates[0];
    if (chosen.overlapArea > AREA_EPSILON) overlappingPairs += 1;
    placed.set(chosen.face.faceIndex, chosen.face);
    treeEdges.add(chosen.edgeKey);
  }

  const unfoldedFaces = Array.from(placed.values()).sort((a, b) => a.faceIndex - b.faceIndex);
  const foldLines: NetLine[] = [];
  const cutLines: NetLine[] = [];
  for (const face of unfoldedFaces) {
    for (let index = 0; index < face.points.length; index += 1) {
      const a = face.points[index];
      const b = face.points[(index + 1) % face.points.length];
      const key = edgeKey(face.vertexIds[index], face.vertexIds[(index + 1) % face.vertexIds.length]);
      if (treeEdges.has(key)) {
        if (!foldLines.some(line => line.edgeKey === key)) foldLines.push({ edgeKey: key, a, b });
      } else {
        cutLines.push({ edgeKey: key, a, b });
      }
    }
  }

  return {
    faces: unfoldedFaces.map(({ faceIndex, vertexIds, points }) => ({ faceIndex, vertexIds, points })),
    foldLines,
    cutLines,
    bounds: boundsOfFaces(unfoldedFaces),
    overlappingPairs,
  };
}
