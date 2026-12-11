import type { Graph } from './geometry';
import type { Source, WorkingMesh } from './operators';
import { checkWorkLimit } from './work-limits';

/** Pixel-space, counterclockwise cells only. No back, skirt, camera or sphere. */
export type PlanarMesh = WorkingMesh & { planar: true; faceParents: number[]; faceLayerIds: number[] };
export const edgeKey = (a: number, b: number) => a < b ? `${a}:${b}` : `${b}:${a}`;
export const uniqueSources = (sources: Source[]) =>
  [...new Map(sources.map(s => [`${s.family}:${s.color}`, s])).values()];
export const signedArea = (face: number[], vertices: number[][]) => {
  const origin = vertices[face[0]];
  return face.reduce((sum, a, i) => {
    const b = face[(i + 1) % face.length];
    return sum + (vertices[a][0] - origin[0]) * (vertices[b][1] - origin[1]) -
      (vertices[b][0] - origin[0]) * (vertices[a][1] - origin[1]);
  }, 0) / 2;
};
export const cross = (a: number[], b: number[], c: number[]) =>
  (b[0] - a[0]) * (c[1] - a[1]) - (b[1] - a[1]) * (c[0] - a[0]);
export const blend = (a: number[], b: number[], t: number) =>
  [a[0] + (b[0] - a[0]) * t, a[1] + (b[1] - a[1]) * t, 0];
export const faceSources = (mesh: PlanarMesh, face: number[]) =>
  uniqueSources(face.flatMap((a, i) => mesh.edgeSources[edgeKey(a, face[(i + 1) % face.length])] ?? mesh.vertexSources[a]));
export const edgeSources = (mesh: PlanarMesh, a: number, b: number) =>
  mesh.edgeSources[edgeKey(a, b)] ?? uniqueSources([...mesh.vertexSources[a], ...mesh.vertexSources[b]]);

export function seedPlanarMesh(graph: Graph, heavy: boolean): PlanarMesh {
  if (!graph.faces.length) throw new Error('Planar operators need closed polygon cells. This drawing has open paths but no fillable boundary.');
  const vertices = graph.vertices.map(p => [p.x, p.y, 0]);
  const sources: Record<string, Source[]> = {};
  const vertexSources: Source[][] = vertices.map(() => []);
  for (const edge of graph.edges) {
    const ss = edge.sourceFamilies ?? (edge.kind === 'frame' ? [] :
      (edge.sourceColors ?? [edge.color]).map(color => ({ color, family: edge.family })));
    sources[edgeKey(edge.a, edge.b)] = ss;
    vertexSources[edge.a].push(...ss); vertexSources[edge.b].push(...ss);
  }
  const mesh: PlanarMesh = { planar: true, vertices, faces: graph.faces.map(f => [...f]),
    vertexSources: vertexSources.map(uniqueSources), edgeSources: sources,
    faceParents: graph.faces.map((_, i) => i), faceLayerIds: graph.faceLayerIds ?? graph.faces.map(() => 0) };
  return new PlanarBuilder(mesh, heavy).copyAll();
}

export class PlanarBuilder {
  vertices: number[][];
  vertexSources: Source[][];
  faces: number[][] = [];
  faceParents: number[] = [];
  faceLayerIds: number[] = [];
  edgeSources: Record<string, Source[]> = {};
  private points = new Map<string, number>();
  private layersByParent = new Map<number, number>();
  private halfEdges = 0;
  private sourceWork = 0;
  readonly epsilon: number;
  constructor(readonly previous: PlanarMesh, readonly heavy: boolean) {
    this.vertices = previous.vertices.map(p => [...p]);
    this.vertexSources = previous.vertexSources.map(s => [...s]);
    previous.faceParents.forEach((parent, index) => this.layersByParent.set(parent, previous.faceLayerIds?.[index] ?? 0));
    const span = previous.vertices.reduce((n, p) => Math.max(n, Math.abs(p[0]), Math.abs(p[1])), 1);
    this.epsilon = span * 1e-10;
    this.vertices.forEach((p, i) => this.points.set(this.pointKey(p), i));
  }
  private pointKey(p: number[]) {
    return `${Math.round(p[0] / this.epsilon)}:${Math.round(p[1] / this.epsilon)}`;
  }
  point(p: number[], sources: Source[]): number {
    if (!p.every(Number.isFinite)) throw new Error('Planar construction produced an invalid point. Previous drawing kept.');
    const key = this.pointKey(p);
    let id = this.points.get(key);
    if (id === undefined) {
      id = this.vertices.length; this.points.set(key, id);
      this.vertices.push([p[0], p[1], 0]); this.vertexSources.push(uniqueSources(sources));
      checkWorkLimit(this.vertices.length, 'elements', this.heavy);
    } else this.vertexSources[id] = uniqueSources([...this.vertexSources[id], ...sources]);
    this.sourceWork += sources.length;
    checkWorkLimit(this.sourceWork, 'ancestry', this.heavy);
    return id;
  }
  along(a: number, b: number, t = .5): number {
    return this.point(blend(this.previous.vertices[a], this.previous.vertices[b], t), edgeSources(this.previous, a, b));
  }
  center(face: number[]): number {
    const p = face.reduce((sum, v) => [sum[0] + this.previous.vertices[v][0] / face.length,
      sum[1] + this.previous.vertices[v][1] / face.length, 0], [0, 0, 0]);
    return this.point(p, faceSources(this.previous, face));
  }
  source(a: number, b: number, sources: Source[]) {
    this.edgeSources[edgeKey(a, b)] = uniqueSources(sources);
  }
  face(input: number[], parent: number) {
    let face = input.filter((v, i) => v !== input[(i + 1) % input.length]);
    if (new Set(face).size < 3) return; // degree-two medial vertices are edges, not cells
    const a = signedArea(face, this.vertices);
    const perimeter = face.reduce((sum, v, i) => {
      const u = face[(i + 1) % face.length];
      return sum + Math.hypot(this.vertices[v][0] - this.vertices[u][0], this.vertices[v][1] - this.vertices[u][1]);
    }, 0);
    if (Math.abs(a) <= this.epsilon * perimeter) return;
    if (a < 0) face = face.reverse();
    if (new Set(face).size !== face.length) throw new Error('A planar cell folds back onto itself. Previous drawing kept.');
    this.faces.push(face); this.faceParents.push(parent);
    this.faceLayerIds.push(this.layersByParent.get(parent) ?? 0);
    this.halfEdges += face.length;
    checkWorkLimit(Math.max(this.faces.length, this.vertices.length), 'elements', this.heavy);
    checkWorkLimit(this.halfEdges, 'halfEdges', this.heavy);
    face.forEach((v, i) => {
      const u = face[(i + 1) % face.length], k = edgeKey(v, u);
      this.edgeSources[k] ??= this.previous.edgeSources[k] ??
        uniqueSources([...this.vertexSources[v], ...this.vertexSources[u]]);
    });
  }
  finish(): PlanarMesh {
    if (!this.faces.length) throw new Error('This planar operation produced no polygon cells. Previous drawing kept.');
    const used = [...new Set(this.faces.flat())].sort((a, b) => a - b);
    const ids = new Map(used.map((v, i) => [v, i]));
    const edgeSources: Record<string, Source[]> = {};
    const incidence = new Map<string, number[]>();
    for (const f of this.faces) f.forEach((a, i) => {
      const b = f[(i + 1) % f.length], k = edgeKey(a, b);
      const signs = incidence.get(k) ?? [];
      signs.push(a < b ? 1 : -1); incidence.set(k, signs);
      if (signs.length > 2 || (signs.length === 2 && signs[0] === signs[1]))
        throw new Error('This planar construction overlaps or has a non-manifold edge. Previous drawing kept.');
      edgeSources[edgeKey(ids.get(a)!, ids.get(b)!)] = this.edgeSources[k] ?? [];
    });
    return { planar: true, vertices: used.map(v => this.vertices[v]),
      vertexSources: used.map(v => this.vertexSources[v]), faces: this.faces.map(f => f.map(v => ids.get(v)!)),
      faceParents: [...this.faceParents], faceLayerIds: [...this.faceLayerIds], edgeSources };
  }
  copyAll(): PlanarMesh {
    this.previous.faces.forEach((face, i) => this.face(face, this.previous.faceParents[i]));
    return this.finish();
  }
}

/** Ear clipping retains collinear boundary contacts instead of silently deleting them. */
export function triangles(face: number[], mesh: PlanarMesh): number[][] {
  const result: number[][] = [], ring = [...face], points = mesh.vertices;
  const epsilon = Math.max(1, Math.abs(signedArea(face, points))) * 1e-12;
  // Bound quadratic work on extremely large individual faces as well as aggregate output.
  while (ring.length > 3) {
    let ear = -1;
    for (let i = 0; i < ring.length; i++) {
      const a = points[ring[(i + ring.length - 1) % ring.length]], b = points[ring[i]], c = points[ring[(i + 1) % ring.length]];
      if (cross(a, b, c) <= epsilon) continue;
      if (ring.some((v, j) => j !== i && j !== (i + 1) % ring.length && j !== (i + ring.length - 1) % ring.length &&
        cross(a, b, points[v]) >= -epsilon && cross(b, c, points[v]) >= -epsilon && cross(c, a, points[v]) >= -epsilon)) continue;
      if (ring.length === 4 && signedArea(ring.filter((_, j) => j !== i), points) <= epsilon) continue;
      ear = i; result.push([ring[(i + ring.length - 1) % ring.length], ring[i], ring[(i + 1) % ring.length]]); break;
    }
    if (ear < 0) throw new Error('A polygon cannot be safely triangulated in flat mode. Previous drawing kept.');
    ring.splice(ear, 1);
  }
  // The remaining three vertices may be collinear boundary contacts after the
  // positive-area ears have already covered the cell. Preserve those contacts
  // by splitting their containing triangle, rather than rejecting the drawing.
  if (signedArea(ring, points) <= epsilon) {
    for (const v of ring) {
      for (let i = 0; i < result.length; i++) {
        const t = result[i];
        for (let j = 0; j < 3; j++) {
          const a = t[j], b = t[(j + 1) % 3], c = t[(j + 2) % 3];
          if (v === a || v === b || v === c) continue;
          const p = points[v], aa = points[a], bb = points[b];
          const between = (p[0] - aa[0]) * (p[0] - bb[0]) + (p[1] - aa[1]) * (p[1] - bb[1]) < 0;
          if (between && Math.abs(cross(aa, bb, p)) <= epsilon) {
            result.splice(i, 1, [a, v, c], [v, b, c]); i++; break;
          }
        }
      }
    }
    if (!result.length) throw new Error('This cell has no measurable area after removing duplicate boundary points. Source artwork is unchanged.');
  } else result.push(ring);
  return result;
}

export function convexCells(mesh: PlanarMesh, heavy: boolean): { mesh: PlanarMesh; split: number } {
  const builder = new PlanarBuilder(mesh, heavy);
  let split = 0;
  mesh.faces.forEach((f, i) => {
    const epsilon = Math.max(1, signedArea(f, mesh.vertices)) * 1e-12;
    if (f.some((v, j) => cross(mesh.vertices[f[(j + f.length - 1) % f.length]], mesh.vertices[v],
      mesh.vertices[f[(j + 1) % f.length]]) < -epsilon)) {
      checkWorkLimit(f.length ** 2, 'ancestry', heavy);
      // Merge neighboring ear triangles back wherever the union is convex.
      // This avoids turning every concave Spectre tile into a dense triangle grid.
      const cells = triangles(f, mesh);
      let merged = true;
      while (merged) {
        merged = false;
        outer: for (let a = 0; a < cells.length; a++) for (let b = a + 1; b < cells.length; b++) {
          const p = cells[a], q = cells[b];
          for (let j = 0; j < p.length; j++) {
            const k = q.findIndex((v, i) => v === p[(j + 1) % p.length] && q[(i + 1) % q.length] === p[j]);
            if (k < 0) continue;
            const joined = Array.from({ length: p.length }, (_, i) => p[(j + 1 + i) % p.length])
              .concat(Array.from({ length: q.length - 2 }, (_, i) => q[(k + 2 + i) % q.length]));
            if (joined.some((v, i) => cross(mesh.vertices[joined[(i + joined.length - 1) % joined.length]],
              mesh.vertices[v], mesh.vertices[joined[(i + 1) % joined.length]]) < -epsilon)) continue;
            cells[a] = joined; cells.splice(b, 1); merged = true; break outer;
          }
        }
      }
      cells.forEach(t => builder.face(t, mesh.faceParents[i])); split++;
    } else builder.face(f, mesh.faceParents[i]);
  });
  return { mesh: builder.finish(), split };
}
