import type { StagedPolyhedron } from '../objectSelection';
import type { PolyhedronRenderData } from '../polyhedronAdapter';
import { preparePrototype, scaffoldPoses, type PackingPrototype } from './geometry';
import { MAX_PACKING_BODIES } from './limits';

const MAX_PACKING_VERTICES = 12_000;
const MAX_PACKING_FACES = 12_000;

export interface MixedPackingBodies {
  selection: StagedPolyhedron[];
  sources: PolyhedronRenderData[];
  prototypes: PackingPrototype[];
  bodyScales: number[];
  total: number;
}

export interface ShapeStretch {
  x: number;
  y: number;
  z: number;
}

export type PackingSourceResolver = (recipe: string) => PolyhedronRenderData | undefined;

function stretchRenderData(source: PolyhedronRenderData, stretch: ShapeStretch): PolyhedronRenderData {
  const scaleTriples = (values: Float32Array) => {
    const scaled = Float32Array.from(values);
    for (let index = 0; index < scaled.length; index += 3) {
      scaled[index] *= stretch.x;
      scaled[index + 1] *= stretch.y;
      scaled[index + 2] *= stretch.z;
    }
    return scaled;
  };
  return {
    ...source,
    vertices: scaleTriples(source.vertices),
    fillPositions: scaleTriples(source.fillPositions),
    edgePositions: scaleTriples(source.edgePositions),
  };
}

export async function buildMixedPackingBodies(
  selection: StagedPolyhedron[],
  stretch: ShapeStretch = { x: 1, y: 1, z: 1 },
  bodyScales: number[] = [],
  allowSingleBody = false,
  resolveSource?: PackingSourceResolver,
): Promise<MixedPackingBodies> {
  const normalized = selection.flatMap(item => {
    if (!item || typeof item.recipe !== 'string' || !item.recipe.trim()) return [];
    if (!Number.isFinite(item.count) || typeof item.label !== 'string') {
      throw new Error('The staged object selection contains an invalid quantity or label. Reopen Choose objects and apply it again.');
    }
    return [{
      recipe: item.recipe.replace(/\s+/g, ''),
      label: item.label.slice(0, 120),
      count: Math.max(1, Math.min(200, Math.round(item.count))),
    }];
  });
  if (![stretch.x, stretch.y, stretch.z].every(value => Number.isFinite(value) && Math.abs(value) > 1e-4)) {
    throw new Error('Stretch settings must be finite and non-zero before packing.');
  }
  if (!normalized.length) throw new Error('Choose at least one solid in the object picker first.');

  const total = normalized.reduce((sum, item) => sum + item.count, 0);
  if (total < (allowSingleBody ? 1 : 2)) {
    throw new Error(allowSingleBody
      ? 'Choose at least one object to start Scatter & Attract.'
      : 'Fuzzy packing needs at least two selected objects.');
  }
  if (total > MAX_PACKING_BODIES) {
    throw new Error(`This selection contains ${total} objects. Multi-shape fuzzy packing currently allows up to ${MAX_PACKING_BODIES}; reduce the quantities in Choose objects.`);
  }

  const { buildPolyhedronRenderData } = await import('../polyhedronAdapter');
  const uniqueSources = new Map<string, PolyhedronRenderData>();
  const uniquePrototypes = new Map<string, PackingPrototype>();
  const expandedSources: PolyhedronRenderData[] = [];
  const expandedPrototypes: PackingPrototype[] = [];
  const expandedScales: number[] = [];
  let expandedVertices = 0;
  let expandedFaces = 0;

  for (const item of normalized) {
    let baseSource = uniqueSources.get(item.recipe);
    if (!baseSource) {
      try {
        baseSource = resolveSource?.(item.recipe);
        if (!baseSource && item.recipe.startsWith('sdf:')) {
          throw new Error('This generated SDF mesh is no longer available in this session. Load the saved shape onto Stage again, then retry.');
        }
        baseSource ??= buildPolyhedronRenderData(item.recipe);
      } catch (error) {
        throw new Error(`Could not build ${item.label} (${item.recipe}): ${error instanceof Error ? error.message : String(error)}`);
      }
      uniqueSources.set(item.recipe, baseSource);
    }
    expandedVertices += baseSource.vertexCount * item.count;
    expandedFaces += baseSource.faceCount * item.count;
    if (expandedVertices > MAX_PACKING_VERTICES || expandedFaces > MAX_PACKING_FACES) {
      throw new Error(`This object set exceeds the safe geometry budget (${MAX_PACKING_VERTICES} vertices / ${MAX_PACKING_FACES} faces). Reduce the counts or choose simpler solids.`);
    }
    for (let copy = 0; copy < item.count; copy++) {
      const bodyIndex = expandedSources.length;
      const factor = Number.isFinite(bodyScales[bodyIndex]) ? Math.max(0.01, Math.min(16, bodyScales[bodyIndex])) : 1;
      const cacheKey = `${item.recipe}|${factor.toFixed(4)}`;
      let prototype = uniquePrototypes.get(cacheKey);
      if (!prototype) {
        try {
          prototype = preparePrototype(stretchRenderData(baseSource, {
            x: stretch.x * factor, y: stretch.y * factor, z: stretch.z * factor,
          }));
          prototype.sizeFactor = factor;
          uniquePrototypes.set(cacheKey, prototype);
        } catch (error) {
          throw new Error(`${item.label} (${item.recipe}) cannot be packed safely: ${error instanceof Error ? error.message : String(error)}`);
        }
      }
      expandedSources.push(baseSource);
      expandedPrototypes.push(prototype);
      expandedScales.push(factor);
    }
  }

  return {
    selection: normalized,
    sources: expandedSources,
    prototypes: expandedPrototypes,
    bodyScales: expandedScales,
    total,
  };
}

export function mixedScaffoldPoses(
  prototypes: PackingPrototype[],
  pattern: 'cubic' | 'fcc',
  signedPenetrationPercent: number,
) {
  const largestRadius = Math.max(...prototypes.map(prototype => prototype.radius));
  const largestClearance = prototypes.length > 1
    ? Math.max(...prototypes.map(a => Math.max(...prototypes.map(b =>
      signedPenetrationPercent < 0
        ? Math.abs(signedPenetrationPercent) * Math.min(a.radius, b.radius) * 2 / 100
        : 0,
    ))))
    : 0;
  return scaffoldPoses(prototypes.length, largestRadius + largestClearance / 2.8, pattern);
}
