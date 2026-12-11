/**
 * Exact space-filling solid definitions.
 *
 * This module intentionally has no dependency on the SCD biprism geometry.
 * Each future solid can register its own cell, lattice basis, and validation
 * rules without changing the renderer.
 */

export type SolidPoint3 = {
  x: number;
  y: number;
  z: number;
};

export type LatticeIndex = [number, number, number];

export type SpaceFillingSolidId = 'rhombic-dodecahedron';

export type SolidFace = {
  id: string;
  vertices: number[];
};

export type SolidEdge = {
  a: number;
  b: number;
};

export type SpaceFillingSolidDefinition = {
  id: SpaceFillingSolidId;
  name: string;
  latticeName: string;
  vertices: SolidPoint3[];
  faces: SolidFace[];
  edges: SolidEdge[];
  latticeBasis: [SolidPoint3, SolidPoint3, SolidPoint3];
};

export type SpaceFillingCell = {
  id: string;
  latticeIndex: LatticeIndex;
  center: SolidPoint3;
  vertices: SolidPoint3[];
  faces: SolidFace[];
  edges: SolidEdge[];
  growthLayer: number;
};

export type SpaceFillingLatticeSite = {
  id: string;
  latticeIndex: LatticeIndex;
  center: SolidPoint3;
  growthLayer: number;
};

export type SpaceFillingLatticeLink = {
  id: string;
  siteAId: string;
  siteBId: string;
  a: SolidPoint3;
  b: SolidPoint3;
  midpoint: SolidPoint3;
  direction: LatticeIndex;
  sourceFaceId: string;
  targetFaceId: string;
};

export type SolidBounds = {
  minX: number;
  maxX: number;
  minY: number;
  maxY: number;
  minZ: number;
  maxZ: number;
};

export type SpaceFillingScene = {
  definition: SpaceFillingSolidDefinition;
  cells: SpaceFillingCell[];
  sites: SpaceFillingLatticeSite[];
  links: SpaceFillingLatticeLink[];
  bounds: SolidBounds;
  radius: number;
  growthLayers: number;
};

export type SpaceFillingValidation = {
  ok: boolean;
  issues: string[];
  metrics: {
    vertexCount: number;
    faceCount: number;
    edgeCount: number;
    edgeLength: number;
    latticeNeighborDistance: number;
    faceSharingError: number;
  };
};

const EPSILON = 1e-8;

function subtract(a: SolidPoint3, b: SolidPoint3): SolidPoint3 {
  return { x: a.x - b.x, y: a.y - b.y, z: a.z - b.z };
}

function add(a: SolidPoint3, b: SolidPoint3): SolidPoint3 {
  return { x: a.x + b.x, y: a.y + b.y, z: a.z + b.z };
}

function scale(point: SolidPoint3, amount: number): SolidPoint3 {
  return { x: point.x * amount, y: point.y * amount, z: point.z * amount };
}

function dot(a: SolidPoint3, b: SolidPoint3) {
  return a.x * b.x + a.y * b.y + a.z * b.z;
}

function cross(a: SolidPoint3, b: SolidPoint3): SolidPoint3 {
  return {
    x: a.y * b.z - a.z * b.y,
    y: a.z * b.x - a.x * b.z,
    z: a.x * b.y - a.y * b.x,
  };
}

function length(point: SolidPoint3) {
  return Math.hypot(point.x, point.y, point.z);
}

function distance(a: SolidPoint3, b: SolidPoint3) {
  return length(subtract(a, b));
}

function average(points: SolidPoint3[]): SolidPoint3 {
  if (points.length === 0) return { x: 0, y: 0, z: 0 };
  return scale(
    points.reduce((sum, point) => add(sum, point), { x: 0, y: 0, z: 0 }),
    1 / points.length,
  );
}

function faceNormal(face: SolidFace, vertices: SolidPoint3[]): SolidPoint3 {
  const [first, second, third] = face.vertices.map(index => vertices[index]);
  return cross(subtract(second, first), subtract(third, first));
}

function faceCenter(face: SolidFace, vertices: SolidPoint3[]): SolidPoint3 {
  return average(face.vertices.map(index => vertices[index]));
}

function orientOutward(face: SolidFace, vertices: SolidPoint3[]): SolidFace {
  const normal = faceNormal(face, vertices);
  const center = faceCenter(face, vertices);
  return dot(normal, center) < 0
    ? { ...face, vertices: [...face.vertices].reverse() }
    : face;
}

function makeEdges(faces: SolidFace[]): SolidEdge[] {
  const edges = new Map<string, SolidEdge>();
  faces.forEach(face => {
    face.vertices.forEach((a, index) => {
      const b = face.vertices[(index + 1) % face.vertices.length];
      const low = Math.min(a, b);
      const high = Math.max(a, b);
      const key = `${low}:${high}`;
      if (!edges.has(key)) edges.set(key, { a: low, b: high });
    });
  });
  return Array.from(edges.values());
}

function sortFaceVertices(
  indexes: number[],
  vertices: SolidPoint3[],
  normal: SolidPoint3,
): number[] {
  const center = average(indexes.map(index => vertices[index]));
  const unitNormal = scale(normal, 1 / Math.max(EPSILON, length(normal)));
  const reference = Math.abs(unitNormal.z) < 0.9
    ? { x: 0, y: 0, z: 1 }
    : { x: 1, y: 0, z: 0 };
  const axisA = cross(unitNormal, reference);
  const axisB = cross(unitNormal, axisA);
  return [...indexes].sort((first, second) => {
    const a = subtract(vertices[first], center);
    const b = subtract(vertices[second], center);
    const angleA = Math.atan2(dot(a, axisB), dot(a, axisA));
    const angleB = Math.atan2(dot(b, axisB), dot(b, axisA));
    return angleA - angleB;
  });
}

/**
 * The exact cell from the supplied reference:
 * six vertices at (±2,0,0) and permutations, plus the eight (±1,±1,±1)
 * vertices. Its twelve faces lie on ±x±y=2, ±x±z=2, and ±y±z=2.
 */
function createRhombicDodecahedronDefinition(): SpaceFillingSolidDefinition {
  const vertices: SolidPoint3[] = [
    { x: 2, y: 0, z: 0 }, { x: -2, y: 0, z: 0 },
    { x: 0, y: 2, z: 0 }, { x: 0, y: -2, z: 0 },
    { x: 0, y: 0, z: 2 }, { x: 0, y: 0, z: -2 },
    { x: 1, y: 1, z: 1 }, { x: 1, y: 1, z: -1 },
    { x: 1, y: -1, z: 1 }, { x: 1, y: -1, z: -1 },
    { x: -1, y: 1, z: 1 }, { x: -1, y: 1, z: -1 },
    { x: -1, y: -1, z: 1 }, { x: -1, y: -1, z: -1 },
  ];

  const coordinatePairs: Array<[number, number]> = [[0, 1], [0, 2], [1, 2]];
  const faces: SolidFace[] = [];
  coordinatePairs.forEach(([firstAxis, secondAxis]) => {
    for (const firstSign of [-1, 1]) {
      for (const secondSign of [-1, 1]) {
        const indexes = vertices
          .map((vertex, index) => ({
            index,
            value: firstSign * vertex[['x', 'y', 'z'][firstAxis] as 'x' | 'y' | 'z']
              + secondSign * vertex[['x', 'y', 'z'][secondAxis] as 'x' | 'y' | 'z'],
          }))
          .filter(candidate => Math.abs(candidate.value - 2) <= EPSILON)
          .map(candidate => candidate.index);
        const normal: SolidPoint3 = {
          x: firstAxis === 0 ? firstSign : secondAxis === 0 ? secondSign : 0,
          y: firstAxis === 1 ? firstSign : secondAxis === 1 ? secondSign : 0,
          z: firstAxis === 2 ? firstSign : secondAxis === 2 ? secondSign : 0,
        };
        faces.push(orientOutward({
          id: `face-${firstAxis}${secondAxis}-${firstSign > 0 ? '+' : '-'}${secondSign > 0 ? '+' : '-'}`,
          vertices: sortFaceVertices(indexes, vertices, normal),
        }, vertices));
      }
    }
  });

  const definition: SpaceFillingSolidDefinition = {
    id: 'rhombic-dodecahedron',
    name: 'Rhombic dodecahedron',
    latticeName: 'FCC Voronoi lattice',
    vertices,
    faces,
    edges: makeEdges(faces),
    latticeBasis: [
      { x: 2, y: 2, z: 0 },
      { x: 2, y: 0, z: 2 },
      { x: 0, y: 2, z: 2 },
    ],
  };
  return definition;
}

export const SPACE_FILLING_SOLIDS: Record<SpaceFillingSolidId, SpaceFillingSolidDefinition> = {
  'rhombic-dodecahedron': createRhombicDodecahedronDefinition(),
};

export const RHOMBIC_DODECAHEDRON = SPACE_FILLING_SOLIDS['rhombic-dodecahedron'];

function latticeCenter(index: [number, number, number]): SolidPoint3 {
  return {
    x: 2 * index[0],
    y: 2 * index[1],
    z: 2 * index[2],
  };
}

export const FCC_NEIGHBOR_OFFSETS: LatticeIndex[] = [
  [-1, -1, 0], [-1, 1, 0], [1, -1, 0], [1, 1, 0],
  [-1, 0, -1], [-1, 0, 1], [1, 0, -1], [1, 0, 1],
  [0, -1, -1], [0, -1, 1], [0, 1, -1], [0, 1, 1],
];

function latticeIndexKey(index: LatticeIndex) {
  return `${index[0]},${index[1]},${index[2]}`;
}

function addLatticeIndex(first: LatticeIndex, second: LatticeIndex): LatticeIndex {
  return [
    first[0] + second[0],
    first[1] + second[1],
    first[2] + second[2],
  ];
}

function subtractLatticeIndex(first: LatticeIndex, second: LatticeIndex): LatticeIndex {
  return [
    first[0] - second[0],
    first[1] - second[1],
    first[2] - second[2],
  ];
}

function findSharedFace(
  definition: SpaceFillingSolidDefinition,
  centerOffset: SolidPoint3,
): { id: string; center: SolidPoint3 } {
  const expectedCenter = scale(centerOffset, 0.5);
  let closestFace = definition.faces[0];
  let closestCenter = faceCenter(closestFace, definition.vertices);
  let closestDistance = distance(closestCenter, expectedCenter);
  definition.faces.slice(1).forEach(face => {
    const candidateCenter = faceCenter(face, definition.vertices);
    const candidateDistance = distance(candidateCenter, expectedCenter);
    if (candidateDistance < closestDistance) {
      closestFace = face;
      closestCenter = candidateCenter;
      closestDistance = candidateDistance;
    }
  });
  return { id: closestFace.id, center: closestCenter };
}

function getBounds(points: SolidPoint3[]): SolidBounds {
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
 * Build a finite FCC cluster by face-adjacency layers.
 *
 * The lattice indices are the even-parity FCC coordinates after scaling the
 * physical centers by 1/2. Every accepted neighbor shares one rhombic face,
 * so the returned cell order is also a deterministic construction order.
 */
export function createSpaceFillingScene(
  solidId: SpaceFillingSolidId = 'rhombic-dodecahedron',
  options: { radius?: number; layers?: number } = {},
): SpaceFillingScene {
  const definition = SPACE_FILLING_SOLIDS[solidId];
  const growthLayers = Math.max(
    0,
    Math.min(6, Math.trunc(options.layers ?? options.radius ?? 0)),
  );
  const sites: SpaceFillingLatticeSite[] = [{
    id: `${definition.id}-0-0-0`,
    latticeIndex: [0, 0, 0],
    center: latticeCenter([0, 0, 0]),
    growthLayer: 0,
  }];
  const visited = new Set<string>([latticeIndexKey([0, 0, 0])]);
  for (let cursor = 0; cursor < sites.length; cursor += 1) {
    const site = sites[cursor];
    if (site.growthLayer >= growthLayers) continue;
    FCC_NEIGHBOR_OFFSETS.forEach(offset => {
      const latticeIndex = addLatticeIndex(site.latticeIndex, offset);
      const key = latticeIndexKey(latticeIndex);
      if (visited.has(key)) return;
      visited.add(key);
      sites.push({
        id: `${definition.id}-${latticeIndex[0]}-${latticeIndex[1]}-${latticeIndex[2]}`,
        latticeIndex,
        center: latticeCenter(latticeIndex),
        growthLayer: site.growthLayer + 1,
      });
    });
  }

  const cells = sites.map(site => {
    const center = site.center;
    return {
      id: site.id,
      latticeIndex: site.latticeIndex,
      center,
      vertices: definition.vertices.map(vertex => add(vertex, center)),
      faces: definition.faces,
      edges: definition.edges,
      growthLayer: site.growthLayer,
    };
  });

  const siteByKey = new Map(
    sites.map(site => [latticeIndexKey(site.latticeIndex), site]),
  );
  const links: SpaceFillingLatticeLink[] = [];
  sites.forEach(site => {
    FCC_NEIGHBOR_OFFSETS.forEach(offset => {
      const neighborIndex = addLatticeIndex(site.latticeIndex, offset);
      const neighbor = siteByKey.get(latticeIndexKey(neighborIndex));
      if (!neighbor || site.id > neighbor.id) return;
      const centerOffset = subtract(neighbor.center, site.center);
      const sourceFace = findSharedFace(definition, centerOffset);
      const targetFace = findSharedFace(definition, scale(centerOffset, -1));
      links.push({
        id: `${site.id}|${neighbor.id}`,
        siteAId: site.id,
        siteBId: neighbor.id,
        a: site.center,
        b: neighbor.center,
        midpoint: scale(add(site.center, neighbor.center), 0.5),
        direction: offset,
        sourceFaceId: sourceFace.id,
        targetFaceId: targetFace.id,
      });
    });
  });

  return {
    definition,
    cells,
    sites,
    links,
    bounds: getBounds(cells.flatMap(cell => cell.vertices)),
    radius: growthLayers,
    growthLayers,
  };
}

function quantizedPointKey(point: SolidPoint3) {
  return `${Math.round(point.x * 1e7)},${Math.round(point.y * 1e7)},${Math.round(point.z * 1e7)}`;
}

export function validateSpaceFillingSolid(
  definition: SpaceFillingSolidDefinition = RHOMBIC_DODECAHEDRON,
): SpaceFillingValidation {
  const issues: string[] = [];
  const edgeLengths = definition.edges.map(edge => (
    distance(definition.vertices[edge.a], definition.vertices[edge.b])
  ));
  const edgeLength = edgeLengths[0] ?? 0;
  const faceSharingError = Math.max(
    ...definition.latticeBasis.map(translation => {
      const sourceFaceKeys = new Set<string>();
      definition.faces.forEach(face => {
        sourceFaceKeys.add(face.vertices.map(index => quantizedPointKey(definition.vertices[index])).sort().join('|'));
      });
      const translatedKeys = new Set<string>();
      definition.faces.forEach(face => {
        translatedKeys.add(face.vertices
          .map(index => quantizedPointKey(add(definition.vertices[index], translation)))
          .sort()
          .join('|'));
      });
      let closest = Infinity;
      sourceFaceKeys.forEach(sourceKey => {
        translatedKeys.forEach(targetKey => {
          if (sourceKey === targetKey) closest = 0;
        });
      });
      return closest;
    }),
    0,
  );

  if (definition.vertices.length !== 14) issues.push(`Expected 14 vertices, found ${definition.vertices.length}.`);
  if (definition.faces.length !== 12) issues.push(`Expected 12 faces, found ${definition.faces.length}.`);
  if (definition.edges.length !== 24) issues.push(`Expected 24 edges, found ${definition.edges.length}.`);
  if (edgeLengths.some(lengthValue => Math.abs(lengthValue - edgeLength) > 1e-7)) {
    issues.push('Edges do not share one common length.');
  }
  definition.faces.forEach(face => {
    if (face.vertices.length !== 4) issues.push(`${face.id} is not a rhombus boundary.`);
    if (new Set(face.vertices).size !== face.vertices.length) issues.push(`${face.id} repeats a vertex.`);
    const normal = faceNormal(face, definition.vertices);
    if (length(normal) <= EPSILON) issues.push(`${face.id} is degenerate.`);
    const first = definition.vertices[face.vertices[0]];
    if (face.vertices.some(index => Math.abs(dot(normal, subtract(definition.vertices[index], first))) > 1e-7)) {
      issues.push(`${face.id} is not planar.`);
    }
  });

  return {
    ok: issues.length === 0,
    issues,
    metrics: {
      vertexCount: definition.vertices.length,
      faceCount: definition.faces.length,
      edgeCount: definition.edges.length,
      edgeLength,
      latticeNeighborDistance: length(definition.latticeBasis[0]),
      faceSharingError,
    },
  };
}

export const RHOMBIC_DODECAHEDRON_VALIDATION = validateSpaceFillingSolid();