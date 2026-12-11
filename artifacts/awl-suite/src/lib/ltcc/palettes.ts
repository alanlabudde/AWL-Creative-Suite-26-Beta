import type { Graph } from '../conway-way/geometry';
import { colorFaces } from '../conway-way/coloring';
import { fillPalettes, monochromePalette } from '../conway-way/fills';
import type { HalfEdgeMesh } from './types';

export type LtccFillMode = 'inherit' | 'palette' | 'single' | 'transparent';
export type LtccFillSettings = {
  mode: LtccFillMode;
  paletteId: string;
  color: string;
  assignment: 'adjacent' | 'random' | 'conway-structure';
  seed: number;
  opacity: number;
};

export type LtccStructureEstimate = {
  applied: boolean;
  groups: number;
  ruleLabel: string;
  ruleRoles: number;
  roleLabels: string[];
  facesWithSourceAncestry: number;
  totalFaces: number;
  symmetryOrbits: number;
  symmetryCoverage: number;
  symmetryTransforms: string[];
  reason?: string;
};

export type LtccColorizeOptions = {
  allowConwayStructure?: boolean;
  sourceMesh?: HalfEdgeMesh | null;
  operation?: string;
};

export function ltccPaletteColors(paletteId: string, color: string): string[] {
  return paletteId === 'monochrome'
    ? monochromePalette(color)
    : (fillPalettes.find(item => item.id === paletteId) ?? fillPalettes[0]).colors;
}

function faceLoops(mesh: HalfEdgeMesh): number[][] {
  return [...mesh.faces.values()].map(face => {
    const loop: number[] = [];
    let current = face.halfEdgeId, guard = 0;
    do {
      const edge = mesh.halfEdges.get(current);
      if (!edge) throw new Error(`LTCC face ${face.id} has a broken boundary.`);
      loop.push(edge.originId);
      current = edge.nextId;
      if (++guard > mesh.halfEdges.size) throw new Error(`LTCC face ${face.id} boundary did not close.`);
    } while (current !== face.halfEdgeId);
    return loop;
  });
}

function polygonArea(mesh: HalfEdgeMesh, loop: number[]) {
  let twiceArea = 0;
  for (let index = 0; index < loop.length; index++) {
    const a = mesh.vertices.get(loop[index])?.pos;
    const b = mesh.vertices.get(loop[(index + 1) % loop.length])?.pos;
    if (!a || !b) return 0;
    twiceArea += a.x * b.y - b.x * a.y;
  }
  return Math.abs(twiceArea) / 2;
}

function relativeAreaClass(area: number, totalArea: number) {
  const share = totalArea > 0 ? area / totalArea : 0;
  return Math.round(Math.log2(Math.max(share, 1e-12)) * 4);
}

function ltccRuleLabel(operation: string) {
  const names: Record<string, string> = {
    a: 'Ambo', d: 'Dual', k: 'Kis', t: 'Truncation', b: 'Bevel',
    g: 'Gyro', s: 'Snub', j: 'Join', o: 'Ortho', m: 'Meta', e: 'Expand',
    r: 'Truchet routing',
  };
  const [code, parameter] = operation.split(':');
  const label = names[code] ?? `LTCC rule ${code}`;
  return `${label} (${code}${parameter ? ` · ${parameter}` : ''})`;
}

function generatedRoleHint(operation: string) {
  const [code] = operation.split(':');
  const hints: Record<string, string> = {
    a: 'ambo vertex-face candidate',
    d: 'dual-cell candidate',
    k: 'Kis hub-or-sector candidate',
    t: 'truncation cap candidate',
    b: 'bevel connector candidate',
    r: 'Truchet route-cell candidate',
    g: 'gyro-sector candidate',
    s: 'snub-fan candidate',
    j: 'join-connector candidate',
    o: 'ortho-cell candidate',
    m: 'meta-subdivision candidate',
    e: 'expand-gap-fill candidate',
  };
  return hints[code] ?? 'generated-face candidate';
}

function polygonPerimeter(mesh: HalfEdgeMesh, loop: number[]) {
  let perimeter = 0;
  for (let index = 0; index < loop.length; index++) {
    const a = mesh.vertices.get(loop[index])?.pos;
    const b = mesh.vertices.get(loop[(index + 1) % loop.length])?.pos;
    if (!a || !b) return 0;
    perimeter += Math.hypot(a.x - b.x, a.y - b.y);
  }
  return perimeter;
}

function faceCenter(mesh: HalfEdgeMesh, loop: number[]) {
  const points = loop.map(index => mesh.vertices.get(index)?.pos).filter(
    (point): point is NonNullable<typeof point> => point !== undefined,
  );
  if (!points.length) return { x: 0, y: 0 };
  return {
    x: points.reduce((sum, point) => sum + point.x, 0) / points.length,
    y: points.reduce((sum, point) => sum + point.y, 0) / points.length,
  };
}

/** Rotation-, reflection-, and scale-tolerant signature for fuzzy face-role matching. */
function faceShapeSignature(mesh: HalfEdgeMesh, loop: number[], area: number, totalArea: number) {
  const perimeter = polygonPerimeter(mesh, loop);
  const ratios = loop.map((vertexId, index) => {
    const a = mesh.vertices.get(vertexId)?.pos;
    const b = mesh.vertices.get(loop[(index + 1) % loop.length])?.pos;
    return a && b && perimeter > 0 ? Math.hypot(a.x - b.x, a.y - b.y) / perimeter : 0;
  }).sort((a, b) => a - b);
  const edgeShape = ratios.map(ratio => Math.round(ratio * 64)).join(',');
  const compactness = perimeter > 0 ? area / (perimeter * perimeter) : 0;
  return `${loop.length}:e${edgeShape}:c${Math.round(compactness * 1000)}:a${relativeAreaClass(area, totalArea)}`;
}

type SymmetryRecord = {
  base: string;
  center: { x: number; y: number };
};

function findApproximateSymmetry(
  records: SymmetryRecord[],
  diagonal: number,
  typicalEdge: number,
  center: { x: number; y: number },
) {
  const parents = records.map((_, index) => index);
  const find = (index: number): number => {
    if (parents[index] !== index) parents[index] = find(parents[index]);
    return parents[index];
  };
  const union = (a: number, b: number) => {
    const rootA = find(a), rootB = find(b);
    if (rootA !== rootB) parents[rootB] = rootA;
  };
  const symmetryTransforms: string[] = [];
  if (records.length < 2 || diagonal <= 0)
    return { components: records.map((_, index) => [index]), symmetryTransforms };

  const tolerance = Math.max(diagonal * 0.003, typicalEdge * 0.12, 1e-9);
  const cellSize = tolerance;
  const buckets = new Map<string, number[]>();
  const bucketKey = (base: string, x: number, y: number) =>
    `${base}|${Math.floor(x / cellSize)},${Math.floor(y / cellSize)}`;
  records.forEach((record, index) => {
    const key = bucketKey(record.base, record.center.x, record.center.y);
    buckets.set(key, [...(buckets.get(key) ?? []), index]);
  });
  const candidates: Array<{ name: string; transform: (x: number, y: number) => [number, number] }> = [];
  for (let order = 2; order <= 8; order++) {
    const angle = (2 * Math.PI) / order;
    const cos = Math.cos(angle), sin = Math.sin(angle);
    candidates.push({
      name: `${order}-fold rotation`,
      transform: (x, y) => [x * cos - y * sin, x * sin + y * cos],
    });
  }
  for (let step = 0; step < 8; step++) {
    const angle = (step * Math.PI) / 8;
    const cos = Math.cos(2 * angle), sin = Math.sin(2 * angle);
    candidates.push({
      name: `mirror axis ${step * 22.5}°`,
      transform: (x, y) => [x * cos + y * sin, x * sin - y * cos],
    });
  }
  const minimumMatches = Math.max(2, Math.ceil(records.length * 0.08));
  for (const candidate of candidates) {
    const pairs: Array<[number, number]> = [];
    const matched = new Set<number>();
    for (let index = 0; index < records.length; index++) {
      const record = records[index];
      const x = record.center.x - center.x, y = record.center.y - center.y;
      const [rotatedX, rotatedY] = candidate.transform(x, y);
      const targetX = rotatedX + center.x, targetY = rotatedY + center.y;
      let bestIndex = -1, bestDistance = tolerance;
      const bucketX = Math.floor(targetX / cellSize), bucketY = Math.floor(targetY / cellSize);
      for (let dx = -1; dx <= 1; dx++) for (let dy = -1; dy <= 1; dy++) {
        const nearby = buckets.get(`${record.base}|${bucketX + dx},${bucketY + dy}`) ?? [];
        for (const candidateIndex of nearby) {
          if (candidateIndex === index) continue;
          const candidateCenter = records[candidateIndex].center;
          const distance = Math.hypot(candidateCenter.x - targetX, candidateCenter.y - targetY);
          if (distance <= bestDistance) {
            bestIndex = candidateIndex;
            bestDistance = distance;
          }
        }
      }
      if (bestIndex >= 0) {
        pairs.push([index, bestIndex]);
        matched.add(index);
        matched.add(bestIndex);
      }
    }
    if (matched.size < minimumMatches) continue;
    symmetryTransforms.push(candidate.name);
    pairs.forEach(([a, b]) => union(a, b));
  }
  const componentMap = new Map<number, number[]>();
  records.forEach((_, index) => {
    const root = find(index);
    componentMap.set(root, [...(componentMap.get(root) ?? []), index]);
  });
  return { components: [...componentMap.values()], symmetryTransforms };
}

function stableHash(value: string) {
  let hash = 0x811c9dc5;
  for (let index = 0; index < value.length; index++)
    hash = Math.imul(hash ^ value.charCodeAt(index), 0x01000193);
  return hash >>> 0;
}

/** Fuzzy Conway-role and geometric-symmetry grouping, deterministic for a given mesh and seed. */
export function estimateLtccStructureColors(
  mesh: HalfEdgeMesh,
  palette: string[],
  seed: number,
  sourceMesh?: HalfEdgeMesh | null,
  operation = 'single-step',
) {
  if (palette.length < 1 || new Set(palette).size !== palette.length)
    throw new Error('Use a palette with distinct colors.');
  const faces = [...mesh.faces.values()];
  const loops = faceLoops(mesh);
  const areas = loops.map(loop => polygonArea(mesh, loop));
  const perimeters = loops.map(loop => polygonPerimeter(mesh, loop));
  const centers = loops.map(loop => faceCenter(mesh, loop));
  const totalArea = areas.reduce((sum, area) => sum + area, 0);
  const sourceFaces = sourceMesh ? [...sourceMesh.faces.values()] : [];
  const sourceLoops = sourceMesh ? faceLoops(sourceMesh) : [];
  const sourceAreas = sourceMesh ? sourceLoops.map(loop => polygonArea(sourceMesh, loop)) : [];
  const sourceTotalArea = sourceAreas.reduce((sum, area) => sum + area, 0);
  const sourceShapeByIndex = new Map<number, string>();
  sourceFaces.forEach((face, index) => {
    const shape = faceShapeSignature(sourceMesh!, sourceLoops[index], sourceAreas[index], sourceTotalArea);
    sourceShapeByIndex.set(face.id, shape);
    if (face.sourceFaceIndex !== undefined) sourceShapeByIndex.set(face.sourceFaceIndex, shape);
  });
  const sourceShapeByLayer = new Map<number, string>();
  if (sourceMesh) {
    for (const layerId of new Set(sourceFaces.map(face => face.layerId).filter((id): id is number => id !== undefined))) {
      const layerShapes = sourceFaces.flatMap((face, index) =>
        face.layerId === layerId
          ? [faceShapeSignature(sourceMesh, sourceLoops[index], sourceAreas[index], sourceTotalArea)]
          : []);
      sourceShapeByLayer.set(layerId, [...new Set(layerShapes)].sort().join(','));
    }
  }
  let facesWithSourceAncestry = 0;
  const ruleLabel = ltccRuleLabel(operation);
  const ruleRoles = faces.map((face, index) => {
    const sourceShape = face.sourceFaceIndex === undefined
      ? undefined
      : sourceShapeByIndex.get(face.sourceFaceIndex);
    const layerShape = sourceShape === undefined && face.layerId !== undefined
      ? sourceShapeByLayer.get(face.layerId)
      : undefined;
    if (sourceShape !== undefined || layerShape !== undefined) facesWithSourceAncestry++;
    const parentShape = sourceShape ?? layerShape ?? 'source-unknown';
    const hasSourceAncestry = sourceShape !== undefined || layerShape !== undefined;
    const role = hasSourceAncestry ? 'source-face-derived' : generatedRoleHint(operation);
    const resultShape = faceShapeSignature(mesh, loops[index], areas[index], totalArea);
    return {
      role,
      base: `${operation}|${role}|${parentShape}|${resultShape}`,
      center: centers[index],
    };
  });
  const meanEdgeLengths = loops.map((loop, index) => perimeters[index] / Math.max(1, loop.length)).sort((a, b) => a - b);
  const typicalEdge = meanEdgeLengths.length ? meanEdgeLengths[Math.floor(meanEdgeLengths.length / 2)] : 0;
  const bounds = [...mesh.vertices.values()].reduce((result, vertex) => ({
    minX: Math.min(result.minX, vertex.pos.x),
    maxX: Math.max(result.maxX, vertex.pos.x),
    minY: Math.min(result.minY, vertex.pos.y),
    maxY: Math.max(result.maxY, vertex.pos.y),
  }), { minX: Infinity, maxX: -Infinity, minY: Infinity, maxY: -Infinity });
  const { minX, maxX, minY, maxY } = bounds;
  const diagonal = Math.hypot(maxX - minX, maxY - minY);
  const symmetry = findApproximateSymmetry(ruleRoles, diagonal, typicalEdge, {
    x: (minX + maxX) / 2, y: (minY + maxY) / 2,
  });
  const componentByFace = new Map<number, number[]>();
  for (const component of symmetry.components) for (const index of component) componentByFace.set(index, component);
  const keys = ruleRoles.map((record, index) => {
    const component = componentByFace.get(index) ?? [index];
    if (component.length < 2) return `${record.base}|unmatched`;
    const canonicalCenter = component.map(member => {
      const point = centers[member];
      return `${Math.round(((point.x - minX) / Math.max(diagonal, 1e-9)) * 1000)}:${Math.round(((point.y - minY) / Math.max(diagonal, 1e-9)) * 1000)}`;
    }).sort()[0];
    return `${record.base}|orbit:${canonicalCenter}`;
  });
  const symmetryOrbits = symmetry.components.filter(component => component.length > 1);
  const symmetryCoverage = symmetryOrbits.reduce((sum, component) => sum + component.length, 0);
  return {
    colors: keys.map(key => palette[stableHash(`${seed}|${key}`) % palette.length]),
    estimate: {
      applied: true,
      groups: new Set(keys).size,
      ruleLabel,
      ruleRoles: new Set(ruleRoles.map(record => record.role)).size,
      roleLabels: [...new Set(ruleRoles.map(record => record.role))].sort(),
      facesWithSourceAncestry,
      totalFaces: faces.length,
      symmetryOrbits: symmetryOrbits.length,
      symmetryCoverage,
      symmetryTransforms: symmetry.symmetryTransforms,
    } satisfies LtccStructureEstimate,
  };
}

/** Applies a color-only result-layer treatment without mutating source topology or fills. */
export function colorizeLtccMesh(
  mesh: HalfEdgeMesh,
  settings: LtccFillSettings,
  options: LtccColorizeOptions = {},
): HalfEdgeMesh {
  const faces = [...mesh.faces.entries()];
  if (settings.mode === 'inherit') {
    const multiplier = Math.max(0, Math.min(1, settings.opacity));
    const seamFills = new Map<number, NonNullable<(typeof faces)[number][1]['fill']>>();
    for (const [, face] of faces) {
      if (face.seamGroupId === undefined || !face.fill) continue;
      if (!seamFills.has(face.seamGroupId)) seamFills.set(face.seamGroupId, face.fill);
    }
    if (multiplier === 1 && seamFills.size === 0) return mesh;
    return {
      ...mesh,
      faces: new Map(faces.map(([id, face]) => [id, {
        ...face,
        fill: (() => {
          const fill = face.seamGroupId === undefined ? face.fill : seamFills.get(face.seamGroupId) ?? face.fill;
          return fill ? { ...fill, opacity: fill.opacity * multiplier } : fill;
        })(),
      }])),
    };
  }
  if (settings.mode === 'transparent') {
    return { ...mesh, faces: new Map(faces.map(([id, face]) => [id, { ...face, fill: null }])) };
  }

  const palette = settings.mode === 'single' ? [settings.color] : ltccPaletteColors(settings.paletteId, settings.color);
  if (!palette.length) throw new Error('Choose a fill color or a non-empty palette.');
  const structure = settings.mode === 'palette' && settings.assignment === 'conway-structure'
    && options.allowConwayStructure
    ? estimateLtccStructureColors(mesh, palette, settings.seed, options.sourceMesh, options.operation)
    : undefined;
  const colors = settings.mode === 'single'
    ? faces.map(() => settings.color)
    : structure?.colors ?? colorFaces(
      { faces: faceLoops(mesh) } as unknown as Graph,
      settings.assignment === 'random' ? 'random' : 'adjacent',
      palette, settings.seed,
    );
  const seamColors = new Map<number, string>();
  const coherentColors = colors.map((color, index) => {
    const seamGroupId = faces[index][1].seamGroupId;
    if (seamGroupId === undefined) return color;
    const existing = seamColors.get(seamGroupId);
    if (existing) return existing;
    seamColors.set(seamGroupId, color);
    return color;
  });
  const opacity = Math.max(0, Math.min(1, settings.opacity));
  return {
    ...mesh,
    faces: new Map(faces.map(([id, face], index) => [
      id, { ...face, fill: { color: coherentColors[index], opacity } },
    ])),
  };
}
