export interface ColorPanelGeometry {
  faces: number[][];
  vertices: Float32Array;
  faceColorGroups?: Uint32Array;
  conwayStageLabels?: string[];
}

const cache = new WeakMap<ColorPanelGeometry, Uint32Array>();

/** Preserve source polygons; recover nearly coplanar panels in older triangle-only Stage meshes. */
export function getFaceColorGroups(data: ColorPanelGeometry): Uint32Array {
  const cached = cache.get(data);
  if (cached) return cached;
  const count = data.faces.length;
  let labels: ArrayLike<number> = data.faceColorGroups ?? Uint32Array.from({ length: count }, (_, i) => i);
  if (data.faceColorGroups && data.faceColorGroups.length !== count) {
    throw new Error('Face-color groups do not match the mesh faces.');
  }
  if (!data.faceColorGroups && data.conwayStageLabels?.[0] === 'SDF blend'
    && data.faces.every(face => face.length === 3)) {
    const neighbors: number[][] = data.faces.map(() => []);
    const edges = new Map<string, number[]>();
    const normals = data.faces.map((face, index) => {
      face.forEach((a, edge) => {
        const b = face[(edge + 1) % 3], key = a < b ? `${a}:${b}` : `${b}:${a}`;
        const attached = edges.get(key) ?? [];
        for (const other of attached) { neighbors[index].push(other); neighbors[other].push(index); }
        attached.push(index); edges.set(key, attached);
      });
      const [a, b, c] = face.map(vertex => vertex * 3), p = data.vertices;
      const ux = p[b] - p[a], uy = p[b + 1] - p[a + 1], uz = p[b + 2] - p[a + 2];
      const vx = p[c] - p[a], vy = p[c + 1] - p[a + 1], vz = p[c + 2] - p[a + 2];
      const x = uy * vz - uz * vy, y = uz * vx - ux * vz, z = ux * vy - uy * vx;
      const length = Math.hypot(x, y, z) || 1;
      return [x / length, y / length, z / length];
    });
    let span = 0;
    for (let axis = 0; axis < 3; axis++) {
      let min = Infinity, max = -Infinity;
      for (let i = axis; i < data.vertices.length; i += 3) {
        min = Math.min(min, data.vertices[i]); max = Math.max(max, data.vertices[i]);
      }
      span = Math.max(span, max - min);
    }
    const epsilon = Math.max(1e-7, span * 1e-4), cosine = Math.cos(.05 * Math.PI / 180);
    const groups = new Int32Array(count).fill(-1);
    let group = 0;
    for (let seed = 0; seed < count; seed++) {
      if (groups[seed] !== -1) continue;
      const normal = normals[seed], point = data.faces[seed][0] * 3, p = data.vertices;
      const plane = normal[0] * p[point] + normal[1] * p[point + 1] + normal[2] * p[point + 2];
      groups[seed] = group;
      const pending = [seed];
      while (pending.length) {
        for (const other of neighbors[pending.pop()!]) {
          if (groups[other] !== -1) continue;
          const n = normals[other];
          if (normal[0] * n[0] + normal[1] * n[1] + normal[2] * n[2] < cosine) continue;
          if (!data.faces[other].every(vertex => {
            const i = vertex * 3;
            return Math.abs(normal[0] * p[i] + normal[1] * p[i + 1] + normal[2] * p[i + 2] - plane) <= epsilon;
          })) continue;
          groups[other] = group; pending.push(other);
        }
      }
      group++;
    }
    labels = groups;
  }
  const compact = new Map<number, number>();
  const result = Uint32Array.from(labels, label => {
    if (!compact.has(label)) compact.set(label, compact.size);
    return compact.get(label)!;
  });
  cache.set(data, result);
  return result;
}
