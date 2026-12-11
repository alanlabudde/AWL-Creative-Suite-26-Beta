import { Box3, BufferGeometry, DoubleSide, Float32BufferAttribute, Ray, Vector3 } from 'three';
import { MeshBVH } from 'three-mesh-bvh';
import type { SdfVolume } from './types';

export const GRID_EXTENT = 1.4;
export const abortError = () => Object.assign(new Error('Calculation superseded.'), { name: 'AbortError' });

/** Normalize a source without changing its XYZ stretch proportions. All fields share one world domain. */
export function prepareSource(
  triangles: Float32Array,
  stretch: [number, number, number],
  stretchBaked = false,
): BufferGeometry {
  if (!triangles.length || triangles.length % 9) throw new Error('The source must contain complete triangles.');
  const box = new Box3();
  const point = new Vector3();
  for (let i = 0; i < triangles.length; i += 3) box.expandByPoint(point.fromArray(triangles, i));
  const center = box.getCenter(new Vector3());
  const size = box.getSize(new Vector3());
  const scale = 1.35 / Math.max(size.x, size.y, size.z, 1e-8);
  const factors = stretchBaked ? [1, 1, 1] : stretch;
  if (factors.some(v => !Number.isFinite(v) || v <= 0)) throw new Error('Stretch must be positive.');
  const fit = Math.max(1, ...factors);
  const positions = new Float32Array(triangles.length);
  for (let i = 0; i < triangles.length; i += 3) {
    positions[i] = (triangles[i] - center.x) * scale * factors[0] / fit;
    positions[i + 1] = (triangles[i + 1] - center.y) * scale * factors[1] / fit;
    positions[i + 2] = (triangles[i + 2] - center.z) * scale * factors[2] / fit;
  }
  // Even/odd signing needs a closed surface. Check welded edge incidences, not duplicated render vertices.
  const edges = new Map<string, number>();
  const key = (offset: number) => [0, 1, 2].map(axis => Math.round(positions[offset + axis] * 1e5)).join(',');
  for (let i = 0; i < positions.length; i += 9) {
    const vertices = [key(i), key(i + 3), key(i + 6)];
    if (new Set(vertices).size !== 3) throw new Error('Source contains degenerate triangles; choose a different solid.');
    for (let e = 0; e < 3; e++) {
      const a = vertices[e], b = vertices[(e + 1) % 3];
      const edge = a < b ? `${a}|${b}` : `${b}|${a}`;
      edges.set(edge, (edges.get(edge) ?? 0) + 1);
    }
  }
  if ([...edges.values()].some(count => count !== 2)) {
    throw new Error('This source is open or non-manifold. Choose a closed individual solid for phase one.');
  }
  return new BufferGeometry().setAttribute('position', new Float32BufferAttribute(positions, 3));
}

/** Closest-surface distances plus parity scanlines: works independently of triangle winding. */
export async function sampleSignedVolume(
  geometry: BufferGeometry,
  resolution: number,
  checkCancelled: () => boolean = () => false,
  onProgress: (fraction: number) => void = () => {},
): Promise<SdfVolume> {
  const n = resolution;
  const extent = GRID_EXTENT;
  const step = extent * 2 / n;
  // The monorepo also hosts an older Three.js app. BVH's declarations resolve
  // that app's hoisted @types/three, although this package runs Three 0.187.
  // Bridge only the compatible query inputs at this library boundary.
  const bvh = new MeshBVH(geometry as unknown as ConstructorParameters<typeof MeshBVH>[0], { targetLeafSize: 8 });
  const values = new Float32Array(n * n * n);
  const query = new Vector3();
  const ray = new Ray(new Vector3(), new Vector3(1, 0, 0));
  const target = { point: new Vector3(), distance: 0, faceIndex: 0 };
  for (let z = 0; z < n; z++) {
    if (checkCancelled()) throw abortError();
    for (let y = 0; y < n; y++) {
      // Tiny shared jitter avoids double counting coplanar triangle seams on the scanline.
      const py = (y - n / 2) * step + step * 0.000173;
      const pz = (z - n / 2) * step + step * 0.000317;
      ray.origin.set(-extent * 2, py, pz);
      const hits = bvh.raycast(ray as unknown as Parameters<MeshBVH['raycast']>[0], DoubleSide)
        .sort((a, b) => a.distance - b.distance);
      const crossings: number[] = [];
      for (const hit of hits) {
        if (!crossings.length || hit.distance - crossings[crossings.length - 1] > 1e-6) crossings.push(hit.distance);
      }
      let crossing = 0;
      for (let x = 0; x < n; x++) {
        const px = (x - n / 2) * step;
        while (crossing < crossings.length && crossings[crossing] < px + extent * 2) crossing++;
        query.set(px, py, pz);
        const closest = bvh.closestPointToPoint(
          query as unknown as Parameters<MeshBVH['closestPointToPoint']>[0],
          target as unknown as NonNullable<Parameters<MeshBVH['closestPointToPoint']>[1]>,
        );
        if (!closest || !Number.isFinite(closest.distance)) throw new Error('Could not evaluate the source distance.');
        values[x + y * n + z * n * n] = closest.distance * (crossing % 2 ? -1 : 1);
      }
    }
    onProgress((z + 1) / n);
    // Let worker cancellation/new-request messages be processed between slices.
    await new Promise(resolve => setTimeout(resolve, 0));
  }
  return { values, extent, resolution: n };
}
