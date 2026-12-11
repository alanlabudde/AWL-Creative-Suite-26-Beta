import { buildPolyhedronRenderData } from '../polyhedronAdapter';
import { DEFAULT_BIOMORPHIC_CONFIG } from './biomorphicWarp';
import { createWorkshopClient } from './client';
import type { SavedObjectRecord } from './objectSetStore';
import type { WorkshopInput, WorkshopMesh } from './types';

export function indexedWorkshopMesh(mesh: WorkshopMesh) {
  return { positions: mesh.positions.slice(), indices: Uint32Array.from({ length: mesh.positions.length / 3 }, (_, i) => i) };
}
export function recordToWorkshopMesh(record: SavedObjectRecord): WorkshopMesh {
  if (!record.positions || !record.indices) throw new Error('This recipe needs to be rebuilt first.');
  const positions = new Float32Array(record.indices.length * 3);
  record.indices.forEach((index, i) => positions.set(record.positions!.subarray(index * 3, index * 3 + 3), i * 3));
  return { positions, triangleCount: record.indices.length / 3, resolution: 0, sourceNames: [record.name] };
}
export async function rebuildSavedObject(record: SavedObjectRecord): Promise<SavedObjectRecord> {
  if (record.positions && record.indices) return record;
  if (record.recipe.kind === 'solid' && typeof record.recipe.sourceRecipe === 'string' && !record.recipe.sourceRecipe.includes(':')) {
    const data = buildPolyhedronRenderData(record.recipe.sourceRecipe);
    return { ...record, positions: data.fillPositions.slice(),
      indices: Uint32Array.from({ length: data.fillPositions.length / 3 }, (_, i) => i), triangleCount: data.fillPositions.length / 9 };
  }
  if (record.recipe.kind !== 'sdf' || !record.recipe.input || typeof record.recipe.input !== 'object') {
    throw new Error('This object needs its shape geometry. Import a backup with “Include shape geometry” checked.');
  }
  const input = structuredClone(record.recipe.input) as WorkshopInput;
  if (!Array.isArray(input.sources) || input.sources.length < 1 || input.sources.length > 14 ||
      !input.sources.every(s => typeof s.recipe === 'string' && s.recipe.length <= 160 && /^[A-Za-z]/.test(s.recipe) && !s.recipe.includes(':') && Number.isFinite(s.weight) && s.weight > 0) ||
      !Array.isArray(input.stretch) || input.stretch.length !== 3 || !input.stretch.every(v => Number.isFinite(v) && v > 0 && v <= 10) ||
      !Number.isInteger(input.resolution) || input.resolution < 24 || input.resolution > 64 ||
      !Number.isFinite(input.smooth) || input.smooth < 0 || input.smooth > 2 ||
      !['off', 'adaptive', 'icosa', 'tetra', 'j26', 'planeHunter', 'vertexClustering'].includes(input.cruncherMode ?? 'off') ||
      (input.targetFaces !== undefined && (!Number.isFinite(input.targetFaces) || input.targetFaces < 24 || input.targetFaces > 600))) {
    throw new Error('This recipe has unsupported or invalid generation settings.');
  }
  const defaults = structuredClone(DEFAULT_BIOMORPHIC_CONFIG);
  for (const key of Object.keys(defaults) as (keyof typeof defaults)[]) {
    const saved = input.biomorphicConfig?.[key];
    if (!saved) continue;
    const target = defaults[key] as unknown as Record<string, unknown>;
    for (const field of Object.keys(target)) {
      const value = (saved as unknown as Record<string, unknown>)[field];
      if (value === undefined) continue;
      if (typeof value !== typeof target[field] || (typeof value === 'number' && (!Number.isFinite(value) || Math.abs(value) > 10_000))) {
        throw new Error('This recipe has invalid pedal settings.');
      }
      target[field] = value;
    }
  }
  input.biomorphicConfig = defaults;
  const client = createWorkshopClient();
  try {
    const mesh = await client.generate(input);
    return { ...record, ...indexedWorkshopMesh(mesh), triangleCount: mesh.triangleCount };
  } finally { client.dispose(); }
}
