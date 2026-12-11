/// <reference lib="webworker" />
import { buildPolyhedronRenderData } from '../polyhedronAdapter';
import { defaultBlender, smoothVolume } from './blender';
import { extractSurface } from './extract';
import { runConwayCruncher } from './conwayCruncher';
import { runSafeOrderFinder } from './orderMeshSafety';
import { applyBiomorphicVolume } from './biomorphicVolume';
import { prepareSource, sampleSignedVolume, abortError } from './volume';
import type { SdfVolume, WorkshopInput } from './types';

const scope = self as unknown as DedicatedWorkerGlobalScope;
const cache = new Map<string, { volume: SdfVolume; name: string }>();
let cacheBytes = 0;
let currentId = 0;

scope.onmessage = async (event: MessageEvent<{ id: number; type: 'generate' | 'cancel'; input?: WorkshopInput }>) => {
  const { id, type, input } = event.data;
  if (type === 'cancel') {
    if (currentId === id) currentId = -1;
    return;
  }
  currentId = id;
  if (!input) return;
  const cancelled = () => currentId !== id;
  const progress = (message: string) => scope.postMessage({ id, type: 'progress', message });
  try {
    const resolution = Math.round(input.resolution);
    if (resolution < 24 || resolution > 64) throw new Error('Grid resolution must be 24–64.');
    const sources = input.sources.filter(source => source.weight > 0);
    if (!sources.length || sources.length > 14) throw new Error('Enable 1–14 shape nodes.');
    const grids: Float32Array[] = [], names: string[] = [], weights: number[] = [];
    for (let i = 0; i < sources.length; i++) {
      if (cancelled()) throw abortError();
      const source = sources[i];
      const key = JSON.stringify([source.recipe, input.stretch, resolution]);
      let entry = cache.get(key);
      if (!entry) {
        progress(`Preparing ${source.recipe} (${i + 1}/${sources.length})`);
        const data = buildPolyhedronRenderData(source.recipe);
        const geometry = prepareSource(data.fillPositions, input.stretch, data.stretchBaked);
        try {
          const volume = await sampleSignedVolume(geometry, resolution, cancelled, fraction => {
            progress(`${data.name}: ${Math.round(fraction * 100)}% · shape ${i + 1}/${sources.length}`);
          });
          entry = { volume, name: data.name };
          while (cacheBytes + volume.values.byteLength > 24 * 1024 * 1024 && cache.size) {
            const firstKey = cache.keys().next().value!;
            cacheBytes -= cache.get(firstKey)!.volume.values.byteLength;
            cache.delete(firstKey);
          }
          cache.set(key, entry);
          cacheBytes += volume.values.byteLength;
        } finally {
          geometry.dispose();
        }
      }
      grids.push(entry.volume.values);
      names.push(entry.name);
      weights.push(source.weight);
    }
    if (cancelled()) throw abortError();
    progress('Blending fields and extracting the surface…');
    const baseVolume = smoothVolume({
      values: defaultBlender.blend(grids, weights),
      resolution,
      extent: 1.4,
    }, input.smooth);
    const volume = await applyBiomorphicVolume(baseVolume, input.biomorphicConfig, cancelled, progress);
    if (cancelled()) throw abortError();
    if (input.cruncherMode === 'planeHunter') {
      // Keep a one-voxel outside shell for this helper so a surface that
      // reaches the sampled grid edge does not exit Marching Cubes open.
      const n = volume.resolution;
      const values = volume.values;
      for (let z = 0; z < n; z++) {
        for (let y = 0; y < n; y++) {
          for (let x = 0; x < n; x++) {
            if (x === 0 || x === n - 1 || y === 0 || y === n - 1 || z === 0 || z === n - 1) {
              const index = x + y * n + z * n * n;
              if (values[index] <= 0.05) values[index] = 0.05;
            }
          }
        }
      }
    }
    const mesh = extractSurface(volume, names);
    if (input.cruncherMode && input.cruncherMode !== 'off') {
      progress('Crunching the surface…');
      const n = volume.resolution;
      // The existing grid samples (i - n/2) * 2*extent/n.
      const sample = (x: number, y: number, z: number): number => {
        const coords = [x, y, z].map(value => Math.max(0, Math.min(n - 1, value * n / (2 * volume.extent) + n / 2)));
        const [ix, iy, iz] = coords.map(Math.floor);
        const [fx, fy, fz] = coords.map((value, i) => value - [ix, iy, iz][i]);
        let value = 0;
        for (let dz = 0; dz <= 1; dz++) for (let dy = 0; dy <= 1; dy++) for (let dx = 0; dx <= 1; dx++) {
          value += volume.values[Math.min(ix + dx, n - 1) + Math.min(iy + dy, n - 1) * n + Math.min(iz + dz, n - 1) * n * n]
            * (dx ? fx : 1 - fx) * (dy ? fy : 1 - fy) * (dz ? fz : 1 - fz);
        }
        return value;
      };
      const inputMesh = {
        positions: mesh.positions,
        indices: Uint32Array.from({ length: mesh.positions.length / 3 }, (_, i) => i),
      };
      const crunched = input.cruncherMode === 'planeHunter' || input.cruncherMode === 'vertexClustering'
        ? runSafeOrderFinder(inputMesh, {
          mode: input.cruncherMode,
          targetFaces: input.targetFaces ?? 96,
        })
        : runConwayCruncher(inputMesh, {
        mode: input.cruncherMode,
        targetFaces: input.targetFaces ?? 96,
        boundRadius: volume.extent,
        evaluateSdf: sample,
      });
      // Preview and stage already consume non-indexed triangles.
      mesh.positions = new Float32Array(crunched.indices.length * 3);
      crunched.indices.forEach((index, i) => {
        mesh.positions.set(crunched.positions.subarray(index * 3, index * 3 + 3), i * 3);
      });
      mesh.triangleCount = crunched.indices.length / 3;
    }
    if (!cancelled()) scope.postMessage({ id, type: 'result', mesh }, [mesh.positions.buffer]);
  } catch (error) {
    if (!cancelled()) scope.postMessage({ id, type: 'error', message: error instanceof Error ? error.message : String(error) });
  }
};
