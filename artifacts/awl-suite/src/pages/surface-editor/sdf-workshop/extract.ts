import { MeshBasicMaterial } from 'three';
import { MarchingCubes } from 'three/addons/objects/MarchingCubes.js';
import type { SdfVolume, WorkshopMesh } from './types';

export function extractSurface(volume: SdfVolume, sourceNames: string[]): WorkshopMesh {
  const material = new MeshBasicMaterial();
  const cubes = new MarchingCubes(volume.resolution, material, false, false, 100_000);
  try {
    cubes.isolation = 0;
    for (let i = 0; i < volume.values.length; i++) cubes.field[i] = -volume.values[i];
    cubes.update();
    const count = cubes.geometry.drawRange.count;
    if (!count || !Number.isFinite(count)) throw new Error('The blend has no visible surface. Enable another shape or reduce Blur.');
    if (count >= 300_000) throw new Error('Surface exceeds the workshop triangle budget. Lower grid resolution.');
    const attribute = cubes.geometry.getAttribute('position');
    const positions = new Float32Array(count * 3);
    for (let i = 0; i < positions.length; i++) positions[i] = (attribute.array[i] as number) * volume.extent;
    return { positions, resolution: volume.resolution, triangleCount: count / 3, sourceNames };
  } finally {
    cubes.geometry.dispose();
    material.dispose();
  }
}
