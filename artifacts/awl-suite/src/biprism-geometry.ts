export type Point3 = {
  x: number;
  y: number;
  z: number;
};

export type BiprismFaceKind = 'triangle' | 'parallelogram';

export type BiprismFace = {
  id: string;
  kind: BiprismFaceKind;
  vertices: number[];
  boundary: 'external' | 'internal';
};

export type BiprismEdge = {
  a: number;
  b: number;
  boundary: 'external' | 'internal';
};

export type BiprismParameters = {
  sideLength: number;
  shortDiagonal: number;
  acuteAngleRad: number;
  acuteAngleDeg: number;
  apexAngleDeg: number;
  ridgeHeight: number;
};

export type BiprismPrototile = {
  vertices: Point3[];
  faces: BiprismFace[];
  edges: BiprismEdge[];
  parameters: BiprismParameters;
};

export type BiprismBounds = {
  minX: number;
  maxX: number;
  minY: number;
  maxY: number;
  minZ: number;
  maxZ: number;
};

export type BiprismInstance = {
  id: string;
  layer: number;
  u: number;
  v: number;
  rotationRad: number;
  translation: Point3;
  vertices: Point3[];
};

export type BiprismWaffleStack = {
  tile: BiprismPrototile;
  instances: BiprismInstance[];
  bounds: BiprismBounds;
  radius: number;
  layerCount: number;
  layerIndices: number[];
};

export type BiprismWaffleValidation = {
  ok: boolean;
  issues: string[];
  metrics: {
    instanceCount: number;
    layerCount: number;
    tilesPerLayer: number;
    matchedTriangularFacePairs: number;
    expectedTriangularFacePairs: number;
    maximumInterLayerPlaneError: number;
    twistAngleDeg: number;
  };
};

export type BiprismValidation = {
  ok: boolean;
  issues: string[];
  metrics: {
    vertexCount: number;
    externalFaceCount: number;
    triangleCount: number;
    parallelogramCount: number;
    externalEdgeCount: number;
    sharedFaceSideSigns: [number, number];
  };
};

const EPSILON = 1e-8;
const SQRT2 = Math.sqrt(2);
const SQRT14 = Math.sqrt(14);

/**
 * The source-backed Conway construction uses a rhombus made from two
 * triangles with sides sqrt(2), sqrt(2), 1. The resulting acute angle is
 * arccos(3/4), which is also the twist between successive waffle layers.
 */
export const SCD_RHOMBUS_SIDE = SQRT2;
export const SCD_RHOMBUS_SHORT_DIAGONAL = 1;
export const SCD_RHOMBUS_ACUTE_ANGLE_RAD = Math.acos(3 / 4);
export const SCD_RHOMBUS_ACUTE_ANGLE_DEG = SCD_RHOMBUS_ACUTE_ANGLE_RAD * 180 / Math.PI;
export const SCD_DEFAULT_APEX_ANGLE_DEG = 30;

function add(a: Point3, b: Point3): Point3 {
  return { x: a.x + b.x, y: a.y + b.y, z: a.z + b.z };
}

function scale(point: Point3, amount: number): Point3 {
  return { x: point.x * amount, y: point.y * amount, z: point.z * amount };
}

function subtract(a: Point3, b: Point3): Point3 {
  return { x: a.x - b.x, y: a.y - b.y, z: a.z - b.z };
}

function dot(a: Point3, b: Point3) {
  return a.x * b.x + a.y * b.y + a.z * b.z;
}

function cross(a: Point3, b: Point3): Point3 {
  return {
    x: a.y * b.z - a.z * b.y,
    y: a.z * b.x - a.x * b.z,
    z: a.x * b.y - a.y * b.x,
  };
}

function length(point: Point3) {
  return Math.hypot(point.x, point.y, point.z);
}

function distance(a: Point3, b: Point3) {
  return length(subtract(a, b));
}

function midpoint(a: Point3, b: Point3): Point3 {
  return scale(add(a, b), 0.5);
}

function average(points: Point3[]): Point3 {
  if (points.length === 0) return { x: 0, y: 0, z: 0 };
  return scale(
    points.reduce((sum, point) => add(sum, point), { x: 0, y: 0, z: 0 }),
    1 / points.length,
  );
}

function nearlyEqual(a: number, b: number, tolerance = EPSILON) {
  return Math.abs(a - b) <= tolerance;
}

function rotateZ(point: Point3, angleRad: number): Point3 {
  const cosine = Math.cos(angleRad);
  const sine = Math.sin(angleRad);
  return {
    x: point.x * cosine - point.y * sine,
    y: point.x * sine + point.y * cosine,
    z: point.z,
  };
}

function faceNormal(face: BiprismFace, vertices: Point3[]): Point3 {
  const [first, second, third] = face.vertices.map(index => vertices[index]);
  return cross(subtract(second, first), subtract(third, first));
}

function signedDistanceToFace(face: BiprismFace, point: Point3, vertices: Point3[]) {
  const normal = faceNormal(face, vertices);
  const normalLength = length(normal);
  if (normalLength <= EPSILON) return 0;
  return dot(normal, subtract(point, vertices[face.vertices[0]])) / normalLength;
}

function orientExternalFace(face: BiprismFace, vertices: Point3[], solidCenter: Point3): BiprismFace {
  const faceCenter = average(face.vertices.map(index => vertices[index]));
  const normal = faceNormal(face, vertices);
  const towardCenter = subtract(solidCenter, faceCenter);
  return dot(normal, towardCenter) > 0
    ? { ...face, vertices: [...face.vertices].reverse() }
    : face;
}

function makeEdges(faces: BiprismFace[]): BiprismEdge[] {
  const edges = new Map<string, BiprismEdge>();
  faces.forEach(face => {
    if (face.boundary !== 'external') return;
    face.vertices.forEach((a, index) => {
      const b = face.vertices[(index + 1) % face.vertices.length];
      const low = Math.min(a, b);
      const high = Math.max(a, b);
      const key = `${low}:${high}`;
      if (!edges.has(key)) edges.set(key, { a: low, b: high, boundary: 'external' });
    });
  });
  return Array.from(edges.values());
}

/**
 * Build the eight-vertex rhombic biprism from Conway's construction.
 *
 * The shared rhombus is the parallelogram (0, a, a+b, b). The two ridge
 * edges sit above and below opposite edge midpoints, so the two prism halves
 * lie on opposite sides of the shared plane.
 */
export function createSchmittConwayDanzerBiprism(
  apexAngleDeg = SCD_DEFAULT_APEX_ANGLE_DEG,
): BiprismPrototile {
  const safeApexAngle = Math.max(1, Math.min(179, apexAngleDeg));
  const apexAngleRad = safeApexAngle * Math.PI / 180;
  const ridgeHeight = SCD_RHOMBUS_SIDE / (2 * Math.tan(apexAngleRad / 2));

  const a: Point3 = { x: SQRT2, y: 0, z: 0 };
  const b: Point3 = { x: 3 * SQRT2 / 4, y: SQRT14 / 4, z: 0 };
  const zero: Point3 = { x: 0, y: 0, z: 0 };
  const normal: Point3 = { x: 0, y: 0, z: 1 };

  // c and d are above/below opposite rhombus-edge midpoints.
  const c = add(midpoint(zero, b), scale(normal, ridgeHeight));
  const d = add(midpoint(zero, a), scale(normal, -ridgeHeight));

  const vertices = [
    zero,
    a,
    b,
    add(a, b),
    c,
    add(a, c),
    d,
    add(b, d),
  ];

  const rawFaces: BiprismFace[] = [
    {
      id: 'shared-rhombus',
      kind: 'parallelogram',
      vertices: [0, 1, 3, 2],
      boundary: 'internal',
    },
    {
      id: 'prism-a-triangle-0',
      kind: 'triangle',
      vertices: [0, 2, 4],
      boundary: 'external',
    },
    {
      id: 'prism-a-triangle-1',
      kind: 'triangle',
      vertices: [1, 3, 5],
      boundary: 'external',
    },
    {
      id: 'prism-a-side-0',
      kind: 'parallelogram',
      vertices: [0, 1, 5, 4],
      boundary: 'external',
    },
    {
      id: 'prism-a-side-1',
      kind: 'parallelogram',
      vertices: [2, 3, 5, 4],
      boundary: 'external',
    },
    {
      id: 'prism-b-triangle-0',
      kind: 'triangle',
      vertices: [0, 1, 6],
      boundary: 'external',
    },
    {
      id: 'prism-b-triangle-1',
      kind: 'triangle',
      vertices: [2, 3, 7],
      boundary: 'external',
    },
    {
      id: 'prism-b-side-0',
      kind: 'parallelogram',
      vertices: [0, 2, 7, 6],
      boundary: 'external',
    },
    {
      id: 'prism-b-side-1',
      kind: 'parallelogram',
      vertices: [1, 3, 7, 6],
      boundary: 'external',
    },
  ];

  const solidCenter = average(vertices);
  const faces = rawFaces.map(face => face.boundary === 'external'
    ? orientExternalFace(face, vertices, solidCenter)
    : face);

  return {
    vertices,
    faces,
    edges: makeEdges(faces),
    parameters: {
      sideLength: SCD_RHOMBUS_SIDE,
      shortDiagonal: SCD_RHOMBUS_SHORT_DIAGONAL,
      acuteAngleRad: SCD_RHOMBUS_ACUTE_ANGLE_RAD,
      acuteAngleDeg: SCD_RHOMBUS_ACUTE_ANGLE_DEG,
      apexAngleDeg: safeApexAngle,
      ridgeHeight,
    },
  };
}

export const SCD_BIPRISM_DEFAULT = createSchmittConwayDanzerBiprism();

export function getBiprismBounds(tile: BiprismPrototile = SCD_BIPRISM_DEFAULT): BiprismBounds {
  return tile.vertices.reduce(
    (bounds, point) => ({
      minX: Math.min(bounds.minX, point.x),
      maxX: Math.max(bounds.maxX, point.x),
      minY: Math.min(bounds.minY, point.y),
      maxY: Math.max(bounds.maxY, point.y),
      minZ: Math.min(bounds.minZ, point.z),
      maxZ: Math.max(bounds.maxZ, point.z),
    }),
    {
      minX: Infinity,
      maxX: -Infinity,
      minY: Infinity,
      maxY: -Infinity,
      minZ: Infinity,
      maxZ: -Infinity,
    },
  );
}

function getPointBounds(points: Point3[]): BiprismBounds {
  return points.reduce(
    (bounds, point) => ({
      minX: Math.min(bounds.minX, point.x),
      maxX: Math.max(bounds.maxX, point.x),
      minY: Math.min(bounds.minY, point.y),
      maxY: Math.max(bounds.maxY, point.y),
      minZ: Math.min(bounds.minZ, point.z),
      maxZ: Math.max(bounds.maxZ, point.z),
    }),
    {
      minX: Infinity,
      maxX: -Infinity,
      minY: Infinity,
      maxY: -Infinity,
      minZ: Infinity,
      maxZ: -Infinity,
    },
  );
}

/**
 * Return the rigid frame for one periodic waffle layer.
 *
 * A layer at index k is rotated by -k*phi. Its origin is obtained by walking
 * through the upper ridge vector of every preceding layer. Consequently each
 * base plane is one ridge height above the previous one, while the corrugated
 * top and bottom surfaces coincide.
 */
export function getSCDLayerFrame(
  layer: number,
  tile: BiprismPrototile = SCD_BIPRISM_DEFAULT,
): { rotationRad: number; origin: Point3 } {
  const integerLayer = Math.trunc(layer);
  const phi = tile.parameters.acuteAngleRad;
  const upperRidgeOffset = tile.vertices[4];
  let origin: Point3 = { x: 0, y: 0, z: 0 };

  if (integerLayer > 0) {
    for (let index = 0; index < integerLayer; index += 1) {
      origin = add(origin, rotateZ(upperRidgeOffset, -index * phi));
    }
  } else if (integerLayer < 0) {
    for (let index = -1; index >= integerLayer; index -= 1) {
      origin = subtract(origin, rotateZ(upperRidgeOffset, -index * phi));
    }
  }

  return {
    rotationRad: -integerLayer * phi,
    origin,
  };
}

/**
 * Build a finite window cut from the SCD tiling.
 *
 * Each individual layer is the exact periodic translation lattice generated
 * by a and b. Layers are then advanced through the source-backed ridge
 * registration and twisted by the rhombus acute angle.
 */
export function createSCDWaffleStack(options: {
  radius?: number;
  layerCount?: number;
  tile?: BiprismPrototile;
} = {}): BiprismWaffleStack {
  const tile = options.tile ?? SCD_BIPRISM_DEFAULT;
  const radius = Math.max(0, Math.min(6, Math.trunc(options.radius ?? 2)));
  const layerCount = Math.max(1, Math.min(9, Math.trunc(options.layerCount ?? 3)));
  const firstLayer = -Math.floor((layerCount - 1) / 2);
  const layerIndices = Array.from({ length: layerCount }, (_, index) => firstLayer + index);
  const a = tile.vertices[1];
  const b = tile.vertices[2];
  const instances: BiprismInstance[] = [];

  layerIndices.forEach(layer => {
    const frame = getSCDLayerFrame(layer, tile);
    for (let u = -radius; u <= radius; u += 1) {
      for (let v = -radius; v <= radius; v += 1) {
        const latticeOffset = rotateZ(
          add(scale(a, u), scale(b, v)),
          frame.rotationRad,
        );
        const translation = add(frame.origin, latticeOffset);
        instances.push({
          id: `layer-${layer}-u-${u}-v-${v}`,
          layer,
          u,
          v,
          rotationRad: frame.rotationRad,
          translation,
          vertices: tile.vertices.map(point => add(rotateZ(point, frame.rotationRad), translation)),
        });
      }
    }
  });

  return {
    tile,
    instances,
    bounds: getPointBounds(instances.flatMap(instance => instance.vertices)),
    radius,
    layerCount,
    layerIndices,
  };
}

/**
 * Build a compact display specimen from the same SCD layers.
 *
 * This intentionally preserves each layer's exact twist and vertical
 * placement, but recenters the finite window of every layer around the same
 * XY centroid. It is a presentation mode, not a replacement for the
 * registered waffle stack: the per-layer XY recentering removes the lateral
 * walk that makes a finite registered sample read as an open hourglass.
 */
export function createSCDCompactCubeStack(options: {
  radius?: number;
  layerCount?: number;
  tile?: BiprismPrototile;
} = {}): BiprismWaffleStack {
  const source = createSCDWaffleStack({
    radius: options.radius ?? 3,
    layerCount: options.layerCount ?? 7,
    tile: options.tile,
  });
  const layerCenters = new Map<number, Point3>();

  source.layerIndices.forEach(layer => {
    const points = source.instances
      .filter(instance => instance.layer === layer)
      .flatMap(instance => instance.vertices);
    layerCenters.set(layer, average(points));
  });

  const centeredLayers = source.instances.map(instance => {
    const center = layerCenters.get(instance.layer) ?? { x: 0, y: 0, z: 0 };
    const shift = { x: center.x, y: center.y, z: 0 };
    return {
      ...instance,
      translation: subtract(instance.translation, shift),
      vertices: instance.vertices.map(point => subtract(point, shift)),
    };
  });

  const centeredBounds = getPointBounds(centeredLayers.flatMap(instance => instance.vertices));
  const specimenCenter: Point3 = {
    x: (centeredBounds.minX + centeredBounds.maxX) / 2,
    y: (centeredBounds.minY + centeredBounds.maxY) / 2,
    z: (centeredBounds.minZ + centeredBounds.maxZ) / 2,
  };
  const instances = centeredLayers.map(instance => ({
    ...instance,
    translation: subtract(instance.translation, specimenCenter),
    vertices: instance.vertices.map(point => subtract(point, specimenCenter)),
  }));

  return {
    ...source,
    instances,
    bounds: getPointBounds(instances.flatMap(instance => instance.vertices)),
  };
}

function quantizedPointKey(point: Point3, precision = 1e-7) {
  const quantize = (value: number) => Math.round(value / precision);
  return `${quantize(point.x)},${quantize(point.y)},${quantize(point.z)}`;
}

function facePositionKey(points: Point3[]) {
  return points.map(point => quantizedPointKey(point)).sort().join('|');
}

function transformedFacePoints(
  tile: BiprismPrototile,
  faceId: string,
  layer: number,
  u: number,
  v: number,
): Point3[] {
  const face = tile.faces.find(candidate => candidate.id === faceId);
  if (!face) return [];
  const frame = getSCDLayerFrame(layer, tile);
  const latticeOffset = rotateZ(
    add(scale(tile.vertices[1], u), scale(tile.vertices[2], v)),
    frame.rotationRad,
  );
  const translation = add(frame.origin, latticeOffset);
  return face.vertices.map(index => add(rotateZ(tile.vertices[index], frame.rotationRad), translation));
}

function planeMatchError(first: Point3[], second: Point3[]) {
  if (first.length < 3 || second.length < 3) return Infinity;
  const normalA = cross(subtract(first[1], first[0]), subtract(first[2], first[0]));
  const normalB = cross(subtract(second[1], second[0]), subtract(second[2], second[0]));
  const lengthA = length(normalA);
  const lengthB = length(normalB);
  if (lengthA <= EPSILON || lengthB <= EPSILON) return Infinity;
  const unitA = scale(normalA, 1 / lengthA);
  const unitB = scale(normalB, 1 / lengthB);
  const normalError = Math.abs(dot(unitA, unitB) + 1);
  const pointError = Math.max(
    ...second.map(point => Math.abs(dot(unitA, subtract(point, first[0])))),
  );
  return Math.max(normalError, pointError);
}

/**
 * Validate both placement stages: triangular sharing inside every periodic
 * layer and coincident corrugated planes between successive twisted layers.
 */
export function validateSCDWaffleStack(stack: BiprismWaffleStack): BiprismWaffleValidation {
  const issues: string[] = [];
  const triangleFaces = stack.tile.faces.filter(
    face => face.boundary === 'external' && face.kind === 'triangle',
  );
  const triangularFaceCounts = new Map<string, number>();

  stack.instances.forEach(instance => {
    triangleFaces.forEach(face => {
      const key = facePositionKey(face.vertices.map(index => instance.vertices[index]));
      triangularFaceCounts.set(key, (triangularFaceCounts.get(key) ?? 0) + 1);
    });
  });

  const overMatchedFaces = Array.from(triangularFaceCounts.values()).filter(count => count > 2);
  if (overMatchedFaces.length > 0) {
    issues.push(`${overMatchedFaces.length} triangular faces are shared by more than two tiles.`);
  }

  const matchedTriangularFacePairs = Array.from(triangularFaceCounts.values())
    .filter(count => count === 2)
    .length;
  const sideLength = stack.radius * 2 + 1;
  const expectedTriangularFacePairs = stack.layerCount * 2 * sideLength * (sideLength - 1);
  if (matchedTriangularFacePairs !== expectedTriangularFacePairs) {
    issues.push(
      `Expected ${expectedTriangularFacePairs} shared triangular face pairs, found ${matchedTriangularFacePairs}.`,
    );
  }

  let maximumInterLayerPlaneError = 0;
  for (let index = 0; index < stack.layerIndices.length - 1; index += 1) {
    const lowerLayer = stack.layerIndices[index];
    const upperLayer = stack.layerIndices[index + 1];
    const firstRoof = transformedFacePoints(stack.tile, 'prism-a-side-0', lowerLayer, 0, 0);
    const firstFloor = transformedFacePoints(stack.tile, 'prism-b-side-0', upperLayer, 0, 0);
    const secondRoof = transformedFacePoints(stack.tile, 'prism-a-side-1', lowerLayer, 0, 0);
    const secondFloor = transformedFacePoints(stack.tile, 'prism-b-side-1', upperLayer, -1, 0);
    maximumInterLayerPlaneError = Math.max(
      maximumInterLayerPlaneError,
      planeMatchError(firstRoof, firstFloor),
      planeMatchError(secondRoof, secondFloor),
    );
  }
  if (maximumInterLayerPlaneError > 1e-7) {
    issues.push(`Inter-layer corrugated planes miss by ${maximumInterLayerPlaneError}.`);
  }

  return {
    ok: issues.length === 0,
    issues,
    metrics: {
      instanceCount: stack.instances.length,
      layerCount: stack.layerCount,
      tilesPerLayer: sideLength * sideLength,
      matchedTriangularFacePairs,
      expectedTriangularFacePairs,
      maximumInterLayerPlaneError,
      twistAngleDeg: stack.tile.parameters.acuteAngleDeg,
    },
  };
}

/**
 * Validate the facts that the generated prototile must satisfy before it is
 * allowed into a renderer: topology, planar parallelograms, opposite prism
 * sides, and convex outward-facing exterior planes.
 */
export function validateSchmittConwayDanzerBiprism(
  tile: BiprismPrototile = SCD_BIPRISM_DEFAULT,
): BiprismValidation {
  const issues: string[] = [];
  const externalFaces = tile.faces.filter(face => face.boundary === 'external');
  const triangles = externalFaces.filter(face => face.kind === 'triangle');
  const parallelograms = externalFaces.filter(face => face.kind === 'parallelogram');
  const internalFaces = tile.faces.filter(face => face.boundary === 'internal');
  const sharedFace = internalFaces.find(face => face.id === 'shared-rhombus');

  if (tile.vertices.length !== 8) issues.push(`Expected 8 vertices, found ${tile.vertices.length}.`);
  if (externalFaces.length !== 8) issues.push(`Expected 8 exterior faces, found ${externalFaces.length}.`);
  if (triangles.length !== 4) issues.push(`Expected 4 exterior triangles, found ${triangles.length}.`);
  if (parallelograms.length !== 4) {
    issues.push(`Expected 4 exterior parallelograms, found ${parallelograms.length}.`);
  }
  if (internalFaces.length !== 1) issues.push(`Expected 1 internal gluing face, found ${internalFaces.length}.`);

  tile.faces.forEach(face => {
    const indexes = new Set(face.vertices);
    if (indexes.size !== face.vertices.length) {
      issues.push(`${face.id} repeats a vertex.`);
    }
    if (face.vertices.some(index => index < 0 || index >= tile.vertices.length)) {
      issues.push(`${face.id} references a vertex outside the tile.`);
    }
    if (length(faceNormal(face, tile.vertices)) <= EPSILON) {
      issues.push(`${face.id} is degenerate.`);
    }
  });

  parallelograms.forEach(face => {
    const [a, b, c, d] = face.vertices.map(index => tile.vertices[index]);
    const planeNormal = cross(subtract(b, a), subtract(c, a));
    const normalLength = length(planeNormal);
    if (normalLength <= EPSILON) return;
    const coplanarity = Math.abs(dot(planeNormal, subtract(d, a))) / normalLength;
    if (coplanarity > 1e-7) issues.push(`${face.id} is not planar.`);
    if (distance(add(a, c), add(b, d)) > 1e-7) {
      issues.push(`${face.id} is not a parallelogram.`);
    }
  });

  let sharedFaceSideSigns: [number, number] = [0, 0];
  if (sharedFace) {
    const offsets = tile.vertices
      .map((point, index) => ({ point, index }))
      .filter(({ index }) => !sharedFace.vertices.includes(index))
      .map(({ point }) => signedDistanceToFace(sharedFace, point, tile.vertices))
      .filter(offset => Math.abs(offset) > EPSILON);
    const positive = offsets.filter(offset => offset > 0);
    const negative = offsets.filter(offset => offset < 0);
    if (positive.length === 0 || negative.length === 0) {
      issues.push('The two prism halves do not lie on opposite sides of the shared face.');
    }
    sharedFaceSideSigns = [
      positive.length > 0 ? 1 : 0,
      negative.length > 0 ? -1 : 0,
    ];
  } else {
    issues.push('The internal shared rhombus is missing.');
  }

  const solidCenter = average(tile.vertices);
  externalFaces.forEach(face => {
    const faceCenter = average(face.vertices.map(index => tile.vertices[index]));
    const normal = faceNormal(face, tile.vertices);
    const normalLength = length(normal);
    if (normalLength <= EPSILON) return;
    const towardCenter = dot(normal, subtract(solidCenter, faceCenter));
    if (towardCenter > 1e-7) issues.push(`${face.id} is oriented inward.`);
    tile.vertices.forEach((point, index) => {
      if (face.vertices.includes(index)) return;
      const signedDistance = signedDistanceToFace(face, point, tile.vertices);
      if (signedDistance > 1e-7) {
        issues.push(`${face.id} is not an outward boundary plane.`);
      }
    });
  });

  return {
    ok: issues.length === 0,
    issues,
    metrics: {
      vertexCount: tile.vertices.length,
      externalFaceCount: externalFaces.length,
      triangleCount: triangles.length,
      parallelogramCount: parallelograms.length,
      externalEdgeCount: tile.edges.length,
      sharedFaceSideSigns,
    },
  };
}

export const SCD_BIPRISM_VALIDATION = validateSchmittConwayDanzerBiprism(SCD_BIPRISM_DEFAULT);