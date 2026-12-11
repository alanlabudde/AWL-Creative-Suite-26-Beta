import type { EdgeCurve, HalfEdgeMesh } from '../ltcc/types';
import type { Graph } from './geometry';

type WorkingMeshView = {
  vertices: number[][];
  faces: number[][];
  edgeSources?: Record<string, { color: string; family: string }[]>;
  faceParents?: number[];
  faceLayerIds?: number[];
};

const edgeKey = (a: number, b: number) => a < b ? `${a}:${b}` : `${b}:${a}`;
const numberKey = (value: number) => Number.isFinite(value) ? Number(value.toPrecision(12)).toString() : 'invalid';
const pointKey = (point: number[]) => point.map(numberKey).join(',');

function canonicalCycle(points: string[], edgeStyles: string[]) {
  if (!points.length) return '';
  const candidates: string[] = [];
  for (const direction of [1, -1]) {
    for (let start = 0; start < points.length; start++) {
      const tokens: string[] = [];
      for (let offset = 0; offset < points.length; offset++) {
        const index = (start + direction * offset + points.length * 2) % points.length;
        const next = (index + direction + points.length) % points.length;
        const styleIndex = direction === 1 ? index : next;
        tokens.push(`${points[index]}>${points[next]}:${edgeStyles[styleIndex] ?? ''}`);
      }
      candidates.push(tokens.join('|'));
    }
  }
  return candidates.sort()[0];
}

/** Compares the geometry and line ancestry that Conway Way can actually draw, not array IDs/order. */
export function workingMeshDrawingKey(mesh: WorkingMeshView): string {
  const vertices = mesh.vertices.map(pointKey).sort();
  const faces = mesh.faces.map((face, faceIndex) => {
    const points = face.map(id => mesh.vertices[id] ? pointKey(mesh.vertices[id]) : 'missing');
    const edgeStyles = face.map((id, i) => (mesh.edgeSources?.[edgeKey(id, face[(i + 1) % face.length])] ?? [])
      .map(source => `${source.color}:${source.family}`).sort().join(','));
    return `${mesh.faceLayerIds?.[faceIndex] ?? 0}:${mesh.faceParents?.[faceIndex] ?? 0}:` +
      canonicalCycle(points, edgeStyles);
  }).sort();
  return JSON.stringify({ vertices, faces });
}

export function sameWorkingMeshDrawing(a: WorkingMeshView, b: WorkingMeshView) {
  return workingMeshDrawingKey(a) === workingMeshDrawingKey(b);
}

/** Compare what the Conway Way renderer can display, excluding hidden 3D depth changes. */
export function graphDrawingKey(graph: Graph): string {
  const vertices = graph.vertices.map(point => `${numberKey(point.x)},${numberKey(point.y)}`);
  const edges = graph.edges.map(edge => {
    const a = vertices[edge.a] ?? 'missing', b = vertices[edge.b] ?? 'missing';
    const ends = [a, b].sort();
    const sources = (edge.sourceFamilies ?? []).map(source => `${source.color}:${source.family}`).sort();
    return `${ends[0]}>${ends[1]}:${edge.kind}:${edge.color}:${edge.family}:` +
      `${edge.opacity ?? 1}:${[...(edge.sourceColors ?? [])].sort().join(',')}:${sources.join(',')}`;
  }).sort();
  const faces = graph.faces.map((face, faceIndex) => {
    const points = face.map(id => vertices[id] ?? 'missing');
    const fill = graph.sourceFills?.[faceIndex];
    return `${graph.faceLayerIds?.[faceIndex] ?? 0}:${graph.faceParents?.[faceIndex] ?? 0}:` +
      `${fill ? `${fill.color}:${numberKey(fill.opacity)}` : 'none'}:` +
      canonicalCycle(points, points.map(() => ''));
  }).sort();
  return JSON.stringify({ edges, faces });
}

export function sameGraphDrawing(a: Graph, b: Graph) {
  return graphDrawingKey(a) === graphDrawingKey(b);
}

function vecKey(v: { x: number; y: number; z: number }) {
  return `${numberKey(v.x)},${numberKey(v.y)},${numberKey(v.z)}`;
}

function canonicalCurveKey(curve: EdgeCurve) {
  const vec = (v: { x: number; y: number; z: number }) => [numberKey(v.x), numberKey(v.y), numberKey(v.z)];
  const encode = (value: typeof curve) => JSON.stringify({
    p0: vec(value.p0), p1: vec(value.p1), t0: vec(value.t0), t1: vec(value.t1),
    tension: numberKey(value.tension), inflect: value.inflect,
    bulge: value.bulge === undefined ? null : numberKey(value.bulge),
  });
  const negate = (v: { x: number; y: number; z: number }) => ({ x: -v.x, y: -v.y, z: -v.z });
  const reverse = encode({
    ...curve, p0: curve.p1, p1: curve.p0, t0: negate(curve.t1), t1: negate(curve.t0),
    bulge: curve.bulge === undefined ? undefined : -curve.bulge,
  });
  return [encode(curve), reverse].sort()[0];
}

/** LTCC is live-preview based, so compare curve controls as well as its polygon topology. */
export function ltccMeshDrawingKey(mesh: HalfEdgeMesh): string {
  const vertices = [...mesh.vertices.values()].map(vertex =>
    `${vecKey(vertex.pos)}:${vertex.isBoundary ? 1 : 0}`).sort();
  const faces = [...mesh.faces.values()].map(face => {
    const points: string[] = [], styles: string[] = [];
    const seen = new Set<number>();
    let edge = mesh.halfEdges.get(face.halfEdgeId);
    while (edge && !seen.has(edge.id) && points.length <= mesh.halfEdges.size) {
      seen.add(edge.id);
      const origin = mesh.vertices.get(edge.originId);
      const destination = mesh.halfEdges.get(edge.nextId);
      const end = destination && mesh.vertices.get(destination.originId);
      if (!origin || !end || !destination) break;
      points.push(vecKey(origin.pos));
      styles.push([
        canonicalCurveKey(edge.curve),
        edge.color ?? '', [...(edge.sourceColors ?? [])].sort().join(','),
        edge.family ?? '', edge.stroke === false ? 'hidden' : 'stroke',
      ].join(':'));
      edge = mesh.halfEdges.get(edge.nextId);
    }
    const fill = face.fill ? `${face.fill.color}:${numberKey(face.fill.opacity)}` : 'none';
    return `${face.layerId ?? 0}:${face.sourceFaceIndex ?? -1}:${fill}:` +
      canonicalCycle(points, styles);
  }).sort();
  return JSON.stringify({ dimension: mesh.dimension, vertices, faces });
}

export function sameLtccMeshDrawing(a: HalfEdgeMesh, b: HalfEdgeMesh) {
  return ltccMeshDrawingKey(a) === ltccMeshDrawingKey(b);
}
