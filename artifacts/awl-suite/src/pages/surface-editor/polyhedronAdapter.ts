import {
  generatePoly,
  parseOpList,
  setOpParser,
} from './vendor/polyhedronisme/parser.js';
import { project2dface } from './vendor/polyhedronisme/geo.js';
import { earClipTriangulate } from './vendor/polyhedronisme/triangulate.js';
import {
  isFaceSharedClusterRecipe,
  isSpaceFillingAssemblyRecipe,
  isStaticSpaceTilingRecipe,
} from './space-filling';
import { RHOMBIC_DODECAHEDRON } from '../../space-filling-solids';

export interface PolyhedronRenderData {
  recipe: string;
  name: string;
  vertexCount: number;
  edgeCount: number;
  faceCount: number;
  cellCount?: number;
  isCellAssembly?: boolean;
  /** Component transforms, including XYZ stretch, are already baked into this assembly. */
  stretchBaked?: boolean;
  tilingLayerCounts?: number[];
  faces: number[][];
  faceBirthStages: Uint8Array;
  conwayStageLabels: string[];
  vertices: Float32Array;
  fillPositions: Float32Array;
  fillUvs: Float32Array;
  fillFaceIndices: Uint32Array;
  /** Optional mapping from triangle faces back to original polygon color panels. */
  faceColorGroups?: Uint32Array;
  topologySource?: 'logical-polygons' | 'surface-triangles' | 'legacy-triangles';
  edgePositions: Float32Array;
}

interface PolyhedronHistoryNode {
  faces: number[][];
  faceNames?: string[];
  _op?: string;
  _parent?: PolyhedronHistoryNode;
}

interface RecipeOperation {
  op: string;
  args: number[];
}

const OPERATION_LABELS: Record<string, string> = {
  a: 'Ambo',
  c: 'Chamfer',
  d: 'Dual',
  g: 'Gyro',
  k: 'Kis',
  n: 'Inset',
  p: 'Propellor',
  q: 'Quinto',
  r: 'Reflect',
  w: 'Whirl',
  x: 'Extrude',
  l: 'Loft',
  L: 'Lace',
  I: 'Join-lace',
  K: 'Stake',
  H: 'Hollow',
  u: 'Triangular subdivision',
  C: 'Canonicalize',
  S: 'Symmetrize',
  A: 'Adjust',
};

function sameFaceTopology(left: number[][], right: number[][]): boolean {
  return left.length === right.length && left.every((face, index) => {
    const other = right[index];
    return face.length === other.length && face.every((vertex, vertexIndex) => vertex === other[vertexIndex]);
  });
}

function inheritedFaceIndex(op: string, faceName: string, parentFaceCount: number): number | null {
  const patterns: Record<string, RegExp> = {
    a: /^orig(\d+)$/,
    c: /^orig(\d+)$/,
    k: /^f(\d+)$/,
    n: /^(?:ex)?(\d+)$/,
    p: /^in(\d+)$/,
    w: /^c(\d+)$/,
    q: /^f_in_(\d+)$/,
    L: /^f_in_(\d+)$/,
    I: /^f_in_(\d+)$/,
  };
  const match = patterns[op]?.exec(faceName);
  if (!match) return null;
  const index = Number(match[1]);
  return Number.isInteger(index) && index >= 0 && index < parentFaceCount ? index : null;
}

interface FaceGenerationHistory { stages: Uint8Array; labels: string[] }

function buildFaceBirthStages(node: PolyhedronHistoryNode, seedHistory?: FaceGenerationHistory): FaceGenerationHistory {
  const parent = node._parent;
  if (!parent || !parent.faces?.length) {
    if (seedHistory) {
      if (seedHistory.stages.length !== node.faces.length) throw new Error('Source face history does not match its polygon faces.');
      return { stages: seedHistory.stages.slice(), labels: [...seedHistory.labels] };
    }
    return { stages: new Uint8Array(node.faces.length), labels: ['Seed'] };
  }

  const parentHistory = buildFaceBirthStages(parent, seedHistory);
  if (sameFaceTopology(node.faces, parent.faces)) return parentHistory;

  const operationLabel = OPERATION_LABELS[node._op ?? ''] ?? `Operation ${node._op ?? ''}`.trim();
  const birthStage = Math.min(255, parentHistory.labels.length);
  const labels = [...parentHistory.labels, operationLabel];
  const stages = new Uint8Array(node.faces.length);
  node.faces.forEach((_, faceIndex) => {
    const inherited = inheritedFaceIndex(
      node._op ?? '',
      node.faceNames?.[faceIndex] ?? '',
      parent.faces.length,
    );
    stages[faceIndex] = inherited === null
      ? birthStage
      : parentHistory.stages[inherited] ?? 0;
  });
  return { stages, labels };
}

const MAX_RECIPE_LENGTH = 120;
const MAX_RECIPE_OPERATIONS = 10;
const MAX_RESULT_FACES = 12_000;
const MAX_RESULT_VERTICES = 12_000;
const SPACE_FILLING_MAX_DEPTH = 2;
const SPACE_FILLING_MAX_CELLS = 64;
const STATIC_TILING_MAX_CELLS = 400;
const FACE_CLUSTER_MAX_CELLS = 200;
const STATIC_TILING_MAX_LAYERS = 12;
const GEOMETRY_KEY_SCALE = 100_000;
const SPACE_FILLING_DISPLAY_NAMES: Record<string, string> = {
  C: 'Cube',
  P3: 'Triangular prism',
  P4: 'Square prism (cube)',
  P6: 'Hexagonal prism',
  daC: 'Rhombic dodecahedron',
  tO: 'Truncated octahedron',
  J26: 'Gyrobifastigium',
};

/**
 * Polyhedronisme's recipe grammar is intentionally small: single-letter
 * operators, optionally followed by one number or a comma-separated argument
 * list. This parser provides that same input shape without bringing its viewer
 * or a parser-generator runtime into the app.
 */
function parseRecipe(source: string): RecipeOperation[] {
  const operations: RecipeOperation[] = [];
  let cursor = 0;

  while (cursor < source.length) {
    const op = source[cursor];
    if (!/[a-z]/i.test(op)) {
      throw new Error(`Expected a seed or operation near “${source.slice(cursor)}”.`);
    }
    cursor += 1;
    const args: number[] = [];

    if (source[cursor] === '(') {
      cursor += 1;
      let expectNumber = true;
      while (cursor < source.length && source[cursor] !== ')') {
        if (!expectNumber) {
          if (source[cursor] !== ',') {
            throw new Error('Separate recipe numbers with commas.');
          }
          cursor += 1;
        }
        const match = source.slice(cursor).match(/^-?(?:\d+\.?\d*|\.\d+)/);
        if (!match) throw new Error('Recipe parameters must be numbers.');
        const value = Number(match[0]);
        if (!Number.isFinite(value)) throw new Error('Recipe parameters must be finite numbers.');
        args.push(value);
        cursor += match[0].length;
        expectNumber = false;
      }
      if (source[cursor] !== ')' || expectNumber) {
        throw new Error('Close each parameter list after its final number.');
      }
      cursor += 1;
    } else {
      const match = source.slice(cursor).match(/^-?(?:\d+\.?\d*|\.\d+)/);
      if (match) {
        args.push(Number(match[0]));
        cursor += match[0].length;
      }
    }

    operations.push({ op, args });
    if (operations.length > 32) {
      throw new Error('That recipe expands into too many operations for this editor.');
    }
  }

  if (operations.length === 0) throw new Error('Choose a seed, such as C for cube or I for icosahedron.');
  return operations;
}

setOpParser({ parse: parseRecipe });

function validateRecipe(recipe: string): RecipeOperation[] {
  const compactRecipe = recipe.replace(/\s+/g, '');
  if (compactRecipe.length > MAX_RECIPE_LENGTH) {
    throw new Error(`Recipes are limited to ${MAX_RECIPE_LENGTH} characters.`);
  }
  const operations = parseOpList(compactRecipe) as RecipeOperation[];
  if (operations.length > MAX_RECIPE_OPERATIONS) {
    throw new Error(`Keep recipes to ${MAX_RECIPE_OPERATIONS} seeds and operations for responsive editing.`);
  }
  const base = operations[operations.length - 1];
  if (!'TCOIDPAYJUV'.includes(base.op)) {
    throw new Error('The recipe needs a supported seed at the end: T, C, O, I, D, P, A, Y, J, U, or V.');
  }

  const baseCount = base.args[0];
  if (['P', 'A', 'Y', 'U', 'V'].includes(base.op)
    && (!Number.isInteger(baseCount) || baseCount < 3 || baseCount > 32)) {
    throw new Error('Prism, antiprism, pyramid, and cupola seeds need a side count from 3 to 32.');
  }
  if (base.op === 'J' && (!Number.isInteger(baseCount) || baseCount < 1 || baseCount > 92)) {
    throw new Error('Johnson solid seeds are numbered J1 through J92.');
  }

  for (const operation of operations.slice(0, -1)) {
    if (operation.args.some(value => Math.abs(value) > 1000)) {
      throw new Error('Recipe parameters must stay within ±1000.');
    }
    if (operation.op === 'u') {
      const [m = 2, n = 0] = operation.args;
      if (m < 0 || n < 0 || m > 6 || n > 6 || m * m + m * n + n * n > 48) {
        throw new Error('Triangular subdivision is limited to keep geometry generation responsive.');
      }
    }
    if (['k', 'n', 'x', 'l'].includes(operation.op) && operation.args[0] !== undefined) {
      if (operation.args[0] < 0 || operation.args[0] > 32) {
        throw new Error('Face selection values must be between 0 and 32.');
      }
    }
    if (operation.op === 'C' && operation.args[0] !== undefined
      && (operation.args[0] < 2 || operation.args[0] > 40)) {
      throw new Error('Canonicalization is limited to 2–40 iterations in this interactive editor.');
    }
    if (operation.op === 'S' && operation.args[0] !== undefined
      && (operation.args[0] < 1 || operation.args[0] > 60)) {
      throw new Error('Symmetrization is limited to 1–60 iterations in this interactive editor.');
    }
    if (operation.op === 'A' && operation.args[0] !== undefined
      && (operation.args[0] < 1 || operation.args[0] > 60)) {
      throw new Error('Adjustment is limited to 1–60 iterations in this interactive editor.');
    }
  }

  return operations;
}

function pushTriangle(
  positions: number[],
  uvs: number[],
  face: number[],
  projected: number[][],
  triangle: number[],
  vertices: number[][],
): void {
  let minX = Infinity;
  let maxX = -Infinity;
  let minY = Infinity;
  let maxY = -Infinity;
  for (const point of projected) {
    minX = Math.min(minX, point[0]);
    maxX = Math.max(maxX, point[0]);
    minY = Math.min(minY, point[1]);
    maxY = Math.max(maxY, point[1]);
  }
  const width = Math.max(maxX - minX, 1e-6);
  const height = Math.max(maxY - minY, 1e-6);

  for (const localIndex of triangle) {
    const vertex = vertices[face[localIndex]];
    const point = projected[localIndex];
    positions.push(vertex[0], vertex[1], vertex[2]);
    uvs.push((point[0] - minX) / width, 1 - (point[1] - minY) / height);
  }
}

interface RenderMeshInput {
  recipe: string;
  name: string;
  vertices: number[][];
  faces: number[][];
  faceBirthStages: Uint8Array;
  conwayStageLabels: string[];
  visibleFaces?: boolean[];
  cellCount?: number;
  isCellAssembly?: boolean;
  tilingLayerCounts?: number[];
}

export function buildRenderDataFromMesh(input: RenderMeshInput): PolyhedronRenderData {
  const {
    recipe, name, vertices, faces, faceBirthStages, conwayStageLabels,
    visibleFaces, cellCount, isCellAssembly, tilingLayerCounts,
  } = input;
  const faceVisibility = visibleFaces ?? faces.map(() => true);
  if (vertices.length > MAX_RESULT_VERTICES || faces.length > MAX_RESULT_FACES) {
    throw new Error(`This arrangement produced ${vertices.length} vertices and ${faces.length} faces, above the interactive safety limit.`);
  }
  if (!vertices.length || !faces.length) {
    throw new Error('That recipe did not produce a renderable solid.');
  }

  const positions: number[] = [];
  const uvs: number[] = [];
  const fillFaceIndices: number[] = [];
  for (let faceIndex = 0; faceIndex < faces.length; faceIndex += 1) {
    if (!faceVisibility[faceIndex]) continue;
    const face = faces[faceIndex];
    if (face.length < 3) continue;
    const projected = project2dface(face.map(index => vertices[index]));
    const triangles = face.length === 3
      ? [[0, 1, 2]]
      : earClipTriangulate(projected);
    if (triangles.length !== face.length - 2) {
      throw new Error(`Could not triangulate one face of ${name || recipe}; try a different operation or seed.`);
    }
    for (const triangle of triangles) {
      if (triangle.length === 3) {
        pushTriangle(positions, uvs, face, projected, triangle, vertices);
        fillFaceIndices.push(faceIndex, faceIndex, faceIndex);
      }
    }
  }

  const edgeMap = new Map<string, [number, number]>();
  faces.forEach(face => {
    for (let index = 0; index < face.length; index += 1) {
      const a = face[index];
      const b = face[(index + 1) % face.length];
      edgeMap.set(a < b ? `${a}~${b}` : `${b}~${a}`, [a, b]);
    }
  });
  const edges = Array.from(edgeMap.values());
  const edgePositions: number[] = [];
  for (const [start, end] of edges) {
    const a = vertices[start];
    const b = vertices[end];
    edgePositions.push(a[0], a[1], a[2], b[0], b[1], b[2]);
  }

  return {
    recipe,
    name,
    vertexCount: vertices.length,
    edgeCount: edges.length,
    faceCount: faces.length,
    ...(cellCount === undefined ? {} : { cellCount }),
    ...(isCellAssembly ? { isCellAssembly: true } : {}),
    ...(tilingLayerCounts ? { tilingLayerCounts: [...tilingLayerCounts] } : {}),
    faces: faces.map(face => [...face]),
    faceBirthStages,
    conwayStageLabels,
    vertices: Float32Array.from(vertices.flat()),
    fillPositions: Float32Array.from(positions),
    fillUvs: Float32Array.from(uvs),
    fillFaceIndices: Uint32Array.from(fillFaceIndices),
    edgePositions: Float32Array.from(edgePositions),
  };
}

type CellKind = 'octahedron' | 'tetrahedron' | 'dodecahedron';
interface PlacedCell {
  kind: CellKind;
  depth: number;
  vertices: number[][];
  faces: number[][];
}

function pointKey(point: number[]): string {
  return point.map(value => Math.round(value * GEOMETRY_KEY_SCALE)).join(',');
}

function sortedGeometryKey(points: number[][]): string {
  return points.map(pointKey).sort().join(';');
}

function cellCenter(vertices: number[][]): number[] {
  const total = vertices.reduce((sum, point) => [
    sum[0] + point[0],
    sum[1] + point[1],
    sum[2] + point[2],
  ], [0, 0, 0]);
  return total.map(value => value / vertices.length);
}

function subtract3(a: number[], b: number[]): number[] {
  return [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
}

function dot3(a: number[], b: number[]): number {
  return a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
}

function cross3(a: number[], b: number[]): number[] {
  return [
    a[1] * b[2] - a[2] * b[1],
    a[2] * b[0] - a[0] * b[2],
    a[0] * b[1] - a[1] * b[0],
  ];
}

function normalize3(vector: number[]): number[] {
  const length = Math.hypot(vector[0], vector[1], vector[2]);
  if (length < 1e-10) throw new Error('Could not align a cell face: its edge has zero length.');
  return vector.map(value => value / length);
}

function outwardFace(vertices: number[][], sourceFace: number[]): { face: number[]; normal: number[] } {
  const center = cellCenter(vertices);
  const faceCenter = cellCenter(sourceFace.map(index => vertices[index]));
  const edgeA = subtract3(vertices[sourceFace[1]], vertices[sourceFace[0]]);
  const edgeB = subtract3(vertices[sourceFace[2]], vertices[sourceFace[0]]);
  let normal = normalize3(cross3(edgeA, edgeB));
  let face = [...sourceFace];
  if (dot3(normal, subtract3(faceCenter, center)) < 0) {
    face = [face[0], ...face.slice(1).reverse()];
    normal = normal.map(value => -value);
  }
  return { face, normal };
}

function edgeLength(vertices: number[][], faces: number[][]): number {
  for (const face of faces) {
    if (face.length >= 2) {
      return Math.hypot(...subtract3(vertices[face[0]], vertices[face[1]]));
    }
  }
  throw new Error('A space-filling cell has no measurable edge.');
}

function normalizedCell(data: PolyhedronRenderData, kind: CellKind): PlacedCell {
  const vertices = Array.from({ length: data.vertexCount }, (_, index) => [
    data.vertices[index * 3],
    data.vertices[index * 3 + 1],
    data.vertices[index * 3 + 2],
  ]);
  const scale = 1 / edgeLength(vertices, data.faces);
  return {
    kind,
    depth: 0,
    vertices: vertices.map(point => point.map(value => value * scale)),
    faces: data.faces.map(face => [...face]),
  };
}

function attachCellAcrossFace(
  source: PlacedCell,
  target: PlacedCell,
  targetFaceIndices: number[],
): PlacedCell {
  const sourceFace = outwardFace(source.vertices, source.faces[0]).face;
  const targetOutward = outwardFace(target.vertices, targetFaceIndices);
  const targetFace = [...targetOutward.face];
  const desiredNormal = targetOutward.normal.map(value => -value);
  const targetRawNormal = normalize3(cross3(
    subtract3(target.vertices[targetFace[1]], target.vertices[targetFace[0]]),
    subtract3(target.vertices[targetFace[2]], target.vertices[targetFace[0]]),
  ));
  if (dot3(targetRawNormal, desiredNormal) < 0) {
    targetFace.splice(1, targetFace.length - 1, ...targetFace.slice(1).reverse());
  }

  const sourceOrigin = source.vertices[sourceFace[0]];
  const sourceU = normalize3(subtract3(source.vertices[sourceFace[1]], sourceOrigin));
  const sourceNormal = normalize3(cross3(
    subtract3(source.vertices[sourceFace[1]], sourceOrigin),
    subtract3(source.vertices[sourceFace[2]], sourceOrigin),
  ));
  const sourceV = cross3(sourceNormal, sourceU);

  const targetOrigin = target.vertices[targetFace[0]];
  const targetU = normalize3(subtract3(target.vertices[targetFace[1]], targetOrigin));
  const targetV = cross3(desiredNormal, targetU);

  const vertices = source.vertices.map(point => {
    const delta = subtract3(point, sourceOrigin);
    const localU = dot3(delta, sourceU);
    const localV = dot3(delta, sourceV);
    const localN = dot3(delta, sourceNormal);
    return [
      targetOrigin[0] + targetU[0] * localU + targetV[0] * localV + desiredNormal[0] * localN,
      targetOrigin[1] + targetU[1] * localU + targetV[1] * localV + desiredNormal[1] * localN,
      targetOrigin[2] + targetU[2] * localU + targetV[2] * localV + desiredNormal[2] * localN,
    ];
  });

  return {
    kind: source.kind,
    depth: target.depth + 1,
    vertices,
    faces: source.faces.map(face => [...face]),
  };
}

function reflectCellAcrossFace(target: PlacedCell, targetFaceIndices: number[]): PlacedCell {
  const { face, normal } = outwardFace(target.vertices, targetFaceIndices);
  const faceCenter = cellCenter(face.map(index => target.vertices[index]));
  const planeOffset = dot3(normal, faceCenter);
  const vertices = target.vertices.map(point => {
    const distance = planeOffset - dot3(normal, point);
    return [
      point[0] + 2 * distance * normal[0],
      point[1] + 2 * distance * normal[1],
      point[2] + 2 * distance * normal[2],
    ];
  });
  face.forEach(index => {
    vertices[index] = [...target.vertices[index]];
  });
  return {
    kind: target.kind,
    depth: target.depth + 1,
    vertices,
    faces: target.faces.map(sourceFace => [
      sourceFace[0],
      ...sourceFace.slice(1).reverse(),
    ]),
  };
}

interface ConvexCellMetrics {
  center: number[];
  radius: number;
  faceNormals: number[][];
  edgeDirections: number[][];
}

function convexCellMetrics(cell: PlacedCell): ConvexCellMetrics {
  const center = cellCenter(cell.vertices);
  const radius = Math.max(...cell.vertices.map(point => Math.hypot(...subtract3(point, center))));
  const faceNormals = new Map<string, number[]>();
  const edgeDirections = new Map<string, number[]>();
  for (const sourceFace of cell.faces) {
    const { face, normal } = outwardFace(cell.vertices, sourceFace);
    faceNormals.set(pointKey(normal), normal);
    for (let index = 0; index < face.length; index += 1) {
      let direction = normalize3(subtract3(
        cell.vertices[face[(index + 1) % face.length]],
        cell.vertices[face[index]],
      ));
      const firstNonZero = direction.find(value => Math.abs(value) > 1e-7) ?? 1;
      if (firstNonZero < 0) direction = direction.map(value => -value);
      edgeDirections.set(pointKey(direction), direction);
    }
  }
  return {
    center,
    radius,
    faceNormals: Array.from(faceNormals.values()),
    edgeDirections: Array.from(edgeDirections.values()),
  };
}

function projectionRange(vertices: number[][], axis: number[]): [number, number] {
  let min = Infinity;
  let max = -Infinity;
  for (const point of vertices) {
    const projection = dot3(point, axis);
    min = Math.min(min, projection);
    max = Math.max(max, projection);
  }
  return [min, max];
}

function cellsOverlapInterior(
  first: PlacedCell,
  second: PlacedCell,
  metricsCache: Map<PlacedCell, ConvexCellMetrics>,
): boolean {
  let firstMetrics = metricsCache.get(first);
  if (!firstMetrics) {
    firstMetrics = convexCellMetrics(first);
    metricsCache.set(first, firstMetrics);
  }
  let secondMetrics = metricsCache.get(second);
  if (!secondMetrics) {
    secondMetrics = convexCellMetrics(second);
    metricsCache.set(second, secondMetrics);
  }

  if (Math.hypot(...subtract3(firstMetrics.center, secondMetrics.center))
    >= firstMetrics.radius + secondMetrics.radius - 1e-6) {
    return false;
  }

  const separates = (axis: number[]): boolean => {
    const length = Math.hypot(...axis);
    if (length < 1e-8) return false;
    const unit = axis.map(value => value / length);
    const [firstMin, firstMax] = projectionRange(first.vertices, unit);
    const [secondMin, secondMax] = projectionRange(second.vertices, unit);
    return firstMax <= secondMin + 1e-5 || secondMax <= firstMin + 1e-5;
  };

  for (const axis of [...firstMetrics.faceNormals, ...secondMetrics.faceNormals]) {
    if (separates(axis)) return false;
  }
  for (const firstEdge of firstMetrics.edgeDirections) {
    for (const secondEdge of secondMetrics.edgeDirections) {
      if (separates(cross3(firstEdge, secondEdge))) return false;
    }
  }
  return true;
}

interface FaceClusterShells {
  shells: PlacedCell[][];
  cumulativeCounts: number[];
}

function enumerateFaceSharedDodecahedronShells(
  base: PolyhedronRenderData,
  maxCells = FACE_CLUSTER_MAX_CELLS,
): FaceClusterShells {
  const seed = normalizedCell(base, 'dodecahedron');
  const shells: PlacedCell[][] = [[seed]];
  const cumulativeCounts = [1];
  const seenCells = new Set([sortedGeometryKey(seed.vertices)]);
  const metricsCache = new Map<PlacedCell, ConvexCellMetrics>();
  metricsCache.set(seed, convexCellMetrics(seed));
  let frontier = shells[0];
  let placed = [...frontier];

  for (let layer = 1; layer <= STATIC_TILING_MAX_LAYERS; layer += 1) {
    const candidates = new Map<string, PlacedCell>();
    for (const target of frontier) {
      for (const face of target.faces) {
        const candidate = reflectCellAcrossFace(target, face);
        candidate.depth = layer;
        const key = sortedGeometryKey(candidate.vertices);
        if (seenCells.has(key) || candidates.has(key)) continue;
        if (placed.some(existing => cellsOverlapInterior(candidate, existing, metricsCache))) continue;
        candidates.set(key, candidate);
      }
    }

    const orderedCandidates = Array.from(candidates.entries())
      .sort(([left], [right]) => left.localeCompare(right))
      .map(([, cell]) => cell);
    let next: PlacedCell[] = [];
    if (layer === 1) {
      const byCenter = new Map(orderedCandidates.map(cell => [
        pointKey(cellCenter(cell.vertices)),
        cell,
      ]));
      const visitedCenters = new Set<string>();
      const oppositePairs: PlacedCell[][] = [];
      for (const cell of orderedCandidates) {
        const center = cellCenter(cell.vertices);
        const centerKey = pointKey(center);
        if (visitedCenters.has(centerKey)) continue;
        const oppositeKey = pointKey(center.map(value => -value));
        const opposite = byCenter.get(oppositeKey);
        if (!opposite || opposite === cell) continue;
        visitedCenters.add(centerKey);
        visitedCenters.add(oppositeKey);
        oppositePairs.push([cell, opposite]);
      }
      const conflicts = oppositePairs.map((pair, index) => oppositePairs.map((other, otherIndex) =>
        index !== otherIndex && pair.some(first =>
          other.some(second => cellsOverlapInterior(first, second, metricsCache)),
        ),
      ));
      let bestPairs: number[] = [];
      const searchPairs = (index: number, chosen: number[]) => {
        if (chosen.length + oppositePairs.length - index <= bestPairs.length) return;
        if (index === oppositePairs.length) {
          if (chosen.length > bestPairs.length) bestPairs = [...chosen];
          return;
        }
        if (chosen.every(selected => !conflicts[selected][index])) {
          searchPairs(index + 1, [...chosen, index]);
        }
        searchPairs(index + 1, chosen);
      };
      searchPairs(0, []);
      next = bestPairs.flatMap(index => oppositePairs[index]);
    } else {
      for (const candidate of orderedCandidates) {
        if (next.some(existing => cellsOverlapInterior(candidate, existing, metricsCache))) continue;
        next.push(candidate);
      }
    }
    if (!next.length || placed.length + next.length > maxCells) break;
    for (const cell of next) {
      seenCells.add(sortedGeometryKey(cell.vertices));
      metricsCache.set(cell, convexCellMetrics(cell));
    }
    shells.push(next);
    cumulativeCounts.push(placed.length + next.length);
    placed = [...placed, ...next];
    frontier = next;
  }

  return { shells, cumulativeCounts };
}

function withTilingLayerCounts(
  data: PolyhedronRenderData,
  recipe: string,
): PolyhedronRenderData {
  if (isStaticSpaceTilingRecipe(recipe)) {
    const maxCells = Math.min(
      STATIC_TILING_MAX_CELLS,
      Math.floor(MAX_RESULT_VERTICES / Math.max(1, data.vertexCount)),
      Math.floor(MAX_RESULT_FACES / Math.max(1, data.faceCount)),
    );
    const { cumulativeCounts } = enumerateStaticTilingShells(data, maxCells);
    return { ...data, tilingLayerCounts: cumulativeCounts };
  }
  if (isFaceSharedClusterRecipe(recipe)) {
    const maxCells = Math.min(
      FACE_CLUSTER_MAX_CELLS,
      Math.floor(MAX_RESULT_VERTICES / Math.max(1, data.vertexCount)),
      Math.floor(MAX_RESULT_FACES / Math.max(1, data.faceCount)),
    );
    const { cumulativeCounts } = enumerateFaceSharedDodecahedronShells(data, maxCells);
    return { ...data, tilingLayerCounts: cumulativeCounts };
  }
  return data;
}

function buildFaceSharedDodecahedronCluster(
  base: PolyhedronRenderData,
  recipe: string,
  requestedLayer: number,
): PolyhedronRenderData {
  const maxCells = Math.min(
    FACE_CLUSTER_MAX_CELLS,
    Math.floor(MAX_RESULT_VERTICES / Math.max(1, base.vertexCount)),
    Math.floor(MAX_RESULT_FACES / Math.max(1, base.faceCount)),
  );
  const { shells, cumulativeCounts } = enumerateFaceSharedDodecahedronShells(base, maxCells);
  const layer = Math.max(0, Math.min(
    shells.length - 1,
    Math.round(Number.isFinite(requestedLayer) ? requestedLayer : 0),
  ));
  const vertices: number[][] = [];
  const vertexIndexByKey = new Map<string, number>();
  const faces: number[][] = [];
  const faceBirthStages: number[] = [];
  const faceOccurrences = new Map<string, number>();
  for (const shell of shells.slice(0, layer + 1)) {
    for (const cell of shell) {
      const localToGlobal = cell.vertices.map(point => {
        const key = pointKey(point);
        const existing = vertexIndexByKey.get(key);
        if (existing !== undefined) return existing;
        const index = vertices.length;
        vertices.push(point);
        vertexIndexByKey.set(key, index);
        return index;
      });
      for (const localFace of cell.faces) {
        const face = localFace.map(index => localToGlobal[index]);
        faces.push(face);
        faceBirthStages.push(cell.depth);
        const key = face.map(index => String(index)).sort().join(':');
        faceOccurrences.set(key, (faceOccurrences.get(key) ?? 0) + 1);
      }
    }
  }
  const visibleFaces = faces.map(face => {
    const key = face.map(index => String(index)).sort().join(':');
    return faceOccurrences.get(key) === 1;
  });
  const cellCount = cumulativeCounts[layer];
  return buildRenderDataFromMesh({
    recipe,
    name: `Dodecahedron face-sharing cluster · ${cellCount} solids`,
    vertices,
    faces,
    faceBirthStages: Uint8Array.from(faceBirthStages),
    conwayStageLabels: Array.from(
      { length: layer + 1 },
      (_, index) => index === 0 ? 'Center solid' : `Face-sharing cluster layer ${index}`,
    ),
    visibleFaces,
    cellCount,
    isCellAssembly: true,
    tilingLayerCounts: cumulativeCounts,
  });
}

function buildTetraOctaHoneycomb(recipe: string): PolyhedronRenderData {
  const octaTemplate = normalizedCell(buildPolyhedronRenderData('O'), 'octahedron');
  const tetraTemplate = normalizedCell(buildPolyhedronRenderData('T'), 'tetrahedron');
  const cells: PlacedCell[] = [{ ...octaTemplate, depth: 0 }];
  const seenCells = new Set([`octahedron:${sortedGeometryKey(octaTemplate.vertices)}`]);
  const visitedFaces = new Set<string>();

  for (let index = 0; index < cells.length; index += 1) {
    const current = cells[index];
    if (current.depth >= SPACE_FILLING_MAX_DEPTH) continue;
    const neighborTemplate = current.kind === 'octahedron' ? tetraTemplate : octaTemplate;

    for (const face of current.faces) {
      const key = sortedGeometryKey(face.map(vertex => current.vertices[vertex]));
      if (visitedFaces.has(key)) continue;
      visitedFaces.add(key);
      const neighbor = attachCellAcrossFace(neighborTemplate, current, face);
      const cellKey = `${neighbor.kind}:${sortedGeometryKey(neighbor.vertices)}`;
      if (seenCells.has(cellKey)) continue;
      if (cells.length >= SPACE_FILLING_MAX_CELLS) {
        throw new Error('The finite honeycomb preview reached its safety limit.');
      }
      seenCells.add(cellKey);
      cells.push(neighbor);
    }
  }

  const vertices: number[][] = [];
  const vertexIndexByKey = new Map<string, number>();
  const faces: number[][] = [];
  const faceBirthStages: number[] = [];
  const faceOccurrences = new Map<string, number>();

  for (const cell of cells) {
    const localToGlobal = cell.vertices.map(point => {
      const key = pointKey(point);
      const existing = vertexIndexByKey.get(key);
      if (existing !== undefined) return existing;
      const index = vertices.length;
      vertices.push(point);
      vertexIndexByKey.set(key, index);
      return index;
    });
    for (const localFace of cell.faces) {
      const face = localFace.map(index => localToGlobal[index]);
      faces.push(face);
      faceBirthStages.push(cell.kind === 'octahedron' ? 0 : 1);
      const faceKey = face.map(index => String(index)).sort().join(':');
      faceOccurrences.set(faceKey, (faceOccurrences.get(faceKey) ?? 0) + 1);
    }
  }

  const visibleFaces = faces.map(face => {
    const faceKey = face.map(index => String(index)).sort().join(':');
    return faceOccurrences.get(faceKey) === 1;
  });
  const octaCount = cells.filter(cell => cell.kind === 'octahedron').length;
  const tetraCount = cells.length - octaCount;
  const labels = [
    `Octahedron cells (${octaCount})`,
    `Tetrahedron cells (${tetraCount})`,
  ];
  return buildRenderDataFromMesh({
    recipe,
    name: `Tetrahedron–octahedron honeycomb sample · ${cells.length} cells`,
    vertices,
    faces,
    faceBirthStages: Uint8Array.from(faceBirthStages),
    conwayStageLabels: labels,
    visibleFaces,
    cellCount: cells.length,
    isCellAssembly: true,
  });
}

interface StaticTilingShells {
  shells: number[][][];
  cumulativeCounts: number[];
}

function staticTilingNeighborOffsets(data: PolyhedronRenderData): number[][] {
  const vertices = Array.from({ length: data.vertexCount }, (_, index) => [
    data.vertices[index * 3],
    data.vertices[index * 3 + 1],
    data.vertices[index * 3 + 2],
  ]);
  const center = cellCenter(vertices);
  const offsets = new Map<string, number[]>();
  for (const face of data.faces) {
    const faceCenter = cellCenter(face.map(index => vertices[index]));
    const offset = faceCenter.map((value, axis) => (value - center[axis]) * 2);
    if (Math.hypot(...offset) < 1e-8) continue;
    offsets.set(pointKey(offset), offset);
  }
  return Array.from(offsets.values());
}

function enumerateStaticTilingShells(
  data: PolyhedronRenderData,
  maxCells = STATIC_TILING_MAX_CELLS,
): StaticTilingShells {
  const neighborOffsets = staticTilingNeighborOffsets(data);
  if (neighborOffsets.length < 4) {
    throw new Error('This cell does not expose enough verified face-neighbor directions to tile space.');
  }

  const shells: number[][][] = [[[0, 0, 0]]];
  const cumulativeCounts = [1];
  const seen = new Set([pointKey([0, 0, 0])]);
  let frontier = shells[0];

  for (let layer = 1; layer <= STATIC_TILING_MAX_LAYERS; layer += 1) {
    const nextByKey = new Map<string, number[]>();
    for (const center of frontier) {
      for (const offset of neighborOffsets) {
        const candidate = center.map((value, axis) => value + offset[axis]);
        const key = pointKey(candidate);
        if (!seen.has(key)) nextByKey.set(key, candidate);
      }
    }
    const next = Array.from(nextByKey.values());
    if (!next.length || cumulativeCounts[cumulativeCounts.length - 1] + next.length > maxCells) break;
    next.forEach(center => seen.add(pointKey(center)));
    shells.push(next);
    cumulativeCounts.push(cumulativeCounts[cumulativeCounts.length - 1] + next.length);
    frontier = next;
  }
  return { shells, cumulativeCounts };
}

function buildStaticSpaceTiling(
  base: PolyhedronRenderData,
  recipe: string,
  requestedLayer: number,
): PolyhedronRenderData {
  const maxCells = Math.min(
    STATIC_TILING_MAX_CELLS,
    Math.floor(MAX_RESULT_VERTICES / Math.max(1, base.vertexCount)),
    Math.floor(MAX_RESULT_FACES / Math.max(1, base.faceCount)),
  );
  const { shells, cumulativeCounts } = enumerateStaticTilingShells(base, maxCells);
  const layer = Math.max(0, Math.min(
    shells.length - 1,
    Math.round(Number.isFinite(requestedLayer) ? requestedLayer : 0),
  ));
  const centersByLayer = shells.slice(0, layer + 1);
  const vertices: number[][] = [];
  const vertexIndexByKey = new Map<string, number>();
  const faces: number[][] = [];
  const faceBirthStages: number[] = [];
  const faceOccurrences = new Map<string, number>();

  centersByLayer.forEach((shell, layerIndex) => {
    for (const center of shell) {
      const localToGlobal = Array.from({ length: base.vertexCount }, (_, localIndex) => {
        const point = [
          base.vertices[localIndex * 3] + center[0],
          base.vertices[localIndex * 3 + 1] + center[1],
          base.vertices[localIndex * 3 + 2] + center[2],
        ];
        const key = pointKey(point);
        const existing = vertexIndexByKey.get(key);
        if (existing !== undefined) return existing;
        const index = vertices.length;
        vertices.push(point);
        vertexIndexByKey.set(key, index);
        return index;
      });
      for (const localFace of base.faces) {
        const face = localFace.map(index => localToGlobal[index]);
        faces.push(face);
        faceBirthStages.push(layerIndex);
        const key = face.map(index => String(index)).sort().join(':');
        faceOccurrences.set(key, (faceOccurrences.get(key) ?? 0) + 1);
      }
    }
  });

  const visibleFaces = faces.map(face => {
    const key = face.map(index => String(index)).sort().join(':');
    return faceOccurrences.get(key) === 1;
  });
  const cellCount = cumulativeCounts[layer];
  const layerLabels = Array.from(
    { length: layer + 1 },
    (_, index) => index === 0 ? 'Center cell' : `Neighbor shell ${index}`,
  );
  return buildRenderDataFromMesh({
    recipe,
    name: `${base.name} tiling · ${cellCount} cells`,
    vertices,
    faces,
    faceBirthStages: Uint8Array.from(faceBirthStages),
    conwayStageLabels: layerLabels,
    visibleFaces,
    cellCount,
    isCellAssembly: true,
    tilingLayerCounts: cumulativeCounts,
  });
}

function buildExactTruncatedOctahedron(recipe: string): PolyhedronRenderData {
  const coordinateValues = [-2, -1, 0, 1, 2];
  const vertices: number[][] = [];
  for (const x of coordinateValues) {
    for (const y of coordinateValues) {
      for (const z of coordinateValues) {
        const point = [x, y, z];
        const magnitudes = point.map(Math.abs).sort((left, right) => left - right);
        if (magnitudes[0] !== 0 || magnitudes[1] !== 1 || magnitudes[2] !== 2) continue;
        vertices.push(point.map(value => value / Math.sqrt(5)));
      }
    }
  }
  const faces = [
    [1, 0, 2, 3],
    [8, 4, 0, 1, 5, 10],
    [6, 2, 0, 4, 9, 11],
    [12, 5, 1, 3, 7, 14],
    [7, 3, 2, 6, 13, 15],
    [9, 4, 8, 16],
    [10, 5, 12, 17],
    [13, 6, 11, 18],
    [14, 7, 15, 19],
    [20, 16, 8, 10, 17, 21],
    [18, 11, 9, 16, 20, 22],
    [21, 17, 12, 14, 19, 23],
    [19, 15, 13, 18, 22, 23],
    [22, 20, 21, 23],
  ];
  const data = buildRenderDataFromMesh({
    recipe,
    name: 'Truncated octahedron',
    vertices,
    faces,
    faceBirthStages: new Uint8Array(faces.length),
    conwayStageLabels: ['Seed'],
  });
  return withTilingLayerCounts(data, recipe);
}

/** Generate bounded face/edge buffers from the upstream Conway geometry engine. */
export interface PolyhedronBuildOptions {
  tileIn3D?: boolean;
  tilingLayers?: number;
}

/** Apply the existing Conway engine to a session-generated shape instead of a stock seed. */
export function buildGeneratedConwayRenderData(
  source: PolyhedronRenderData, operators: string, recipe: string,
): PolyhedronRenderData {
  if (source.topologySource === 'legacy-triangles'
    || (!source.topologySource && source.conwayStageLabels[0] === 'SDF blend')) {
    throw new Error('This mesh has no verified polygon boundaries. Re-add the original polyhedron from Object Library before applying Conway. The existing object and saved originals have not been changed.');
  }
  const spec = `${operators}C`;
  validateRecipe(spec);
  const vertices = Array.from({ length: source.vertexCount }, (_, i) =>
    Array.from(source.vertices.subarray(i * 3, i * 3 + 3)));
  const poly = generatePoly(spec, { vertices, faces: source.faces, name: source.name });
  if (!poly.vertices.flat().every(Number.isFinite)) throw new Error('Conway produced invalid coordinates for this shape.');
  const history = buildFaceBirthStages(poly as PolyhedronHistoryNode, {
    stages: source.faceBirthStages, labels: source.conwayStageLabels,
  });
  return {
    ...buildRenderDataFromMesh({
      recipe, name: poly.name, vertices: poly.vertices, faces: poly.faces,
      faceBirthStages: history.stages, conwayStageLabels: history.labels,
    }),
    stretchBaked: true,
  };
}

export function buildPolyhedronRenderData(
  recipe: string,
  options: PolyhedronBuildOptions = {},
): PolyhedronRenderData {
  const compactRecipe = recipe.replace(/\s+/g, '');
  if (options.tileIn3D) {
    if (isStaticSpaceTilingRecipe(compactRecipe)) {
      const base = buildPolyhedronRenderData(compactRecipe);
      return buildStaticSpaceTiling(base, compactRecipe, options.tilingLayers ?? 0);
    }
    if (isFaceSharedClusterRecipe(compactRecipe)) {
      const base = buildPolyhedronRenderData(compactRecipe);
      return buildFaceSharedDodecahedronCluster(base, compactRecipe, options.tilingLayers ?? 0);
    }
    throw new Error('This shape has no verified static space-tiling rule or face-sharing cluster yet.');
  }
  if (isSpaceFillingAssemblyRecipe(compactRecipe)) {
    return buildTetraOctaHoneycomb(compactRecipe);
  }
  if (compactRecipe === 'daC') {
    // Polyhedronisme's dual-of-ambo cuboctahedron has the right face count,
    // but its nominal rhombi are not planar. Use the exact FCC Voronoi cell
    // shared with the Heisenberg lattice so each face is one true rhombus and
    // the unfolded net has matching edge lengths.
    const scale = 0.5;
    const vertices = RHOMBIC_DODECAHEDRON.vertices.map(point => [
      point.x * scale,
      point.y * scale,
      point.z * scale,
    ]);
    const faces = RHOMBIC_DODECAHEDRON.faces.map(face => [...face.vertices]);
    return withTilingLayerCounts(buildRenderDataFromMesh({
      recipe: compactRecipe,
      name: RHOMBIC_DODECAHEDRON.name,
      vertices,
      faces,
      faceBirthStages: new Uint8Array(faces.length),
      conwayStageLabels: ['Seed'],
    }), compactRecipe);
  }
  if (compactRecipe === 'tO') {
    // Use the exact Archimedean coordinates. The vendored Conway-derived
    // recipe has the right face counts but unequal edge lengths, which causes
    // its square and hexagonal neighbors to miss each other in a lattice.
    return buildExactTruncatedOctahedron(compactRecipe);
  }
  validateRecipe(compactRecipe);

  // The upstream engine writes human-readable progress to the console. Keep
  // repeated slider/recipe edits from flooding the app console.
  const originalLog = console.log;
  let polyhedron: ReturnType<typeof generatePoly>;
  console.log = () => undefined;
  try {
    polyhedron = generatePoly(compactRecipe);
  } finally {
    console.log = originalLog;
  }

  if (polyhedron.vertices.length > MAX_RESULT_VERTICES || polyhedron.faces.length > MAX_RESULT_FACES) {
    throw new Error(`This operation produced ${polyhedron.vertices.length} vertices and ${polyhedron.faces.length} faces, above the interactive safety limit.`);
  }
  if (!polyhedron.vertices.length || !polyhedron.faces.length) {
    throw new Error('That recipe did not produce a renderable solid.');
  }
  const faceHistory = buildFaceBirthStages(polyhedron as PolyhedronHistoryNode);
  return withTilingLayerCounts(buildRenderDataFromMesh({
    recipe: compactRecipe,
    name: SPACE_FILLING_DISPLAY_NAMES[compactRecipe] ?? polyhedron.name ?? compactRecipe,
    vertices: polyhedron.vertices,
    faces: polyhedron.faces,
    faceBirthStages: faceHistory.stages,
    conwayStageLabels: faceHistory.labels,
  }), compactRecipe);
}
