import type { OpNode } from './parser';

export interface Vec3 {
  x: number;
  y: number;
  z: number;
}

export interface EdgeCurve {
  p0: Vec3;
  p1: Vec3;
  t0: Vec3;
  t1: Vec3;
  tension: number;
  inflect: boolean;
  /** Signed sagitta as a fraction of chord length; positive is left of p0→p1. */
  bulge?: number;
}

export type CurveEngineKind = 'straight' | 'arc' | 'bezier' | 'biarc';
export type CurveIntentMode = 'curved' | 'straight';
export type CurveIntentRole = 'inherited' | 'connector' | 'truchet' | 'boundary' | 'other';

export interface CurveIntent {
  mode: CurveIntentMode;
  role: CurveIntentRole;
  /** Signed against this half-edge's left normal. Twin values are negated. */
  bulgeSign: -1 | 1;
  tangentHint?: { t0: Vec3; t1: Vec3 };
}

export interface CurveEngine {
  readonly kind: CurveEngineKind;
  eval(curve: EdgeCurve, t: number): Vec3;
  tangent(curve: EdgeCurve, t: number): Vec3;
  normal(curve: EdgeCurve, t: number, faceNormal?: Vec3): Vec3;
  split(curve: EdgeCurve, t: number): [EdgeCurve, EdgeCurve];
  sample(curve: EdgeCurve, segments: number): Vec3[];
  toSvgSegment?(curve: EdgeCurve): string;
}

export type VertexId = number;
export type HalfEdgeId = number;
export type FaceId = number;

export interface Vertex {
  id: VertexId;
  pos: Vec3;
  halfEdgeId: HalfEdgeId | null;
  isBoundary: boolean;
}

export interface FaceFill {
  color: string;
  opacity: number;
}

export interface HalfEdge {
  id: HalfEdgeId;
  originId: VertexId;
  twinId: HalfEdgeId | null;
  nextId: HalfEdgeId;
  prevId: HalfEdgeId;
  faceId: FaceId;
  isBoundary: boolean;
  curve: EdgeCurve;
  curveIntent?: CurveIntent;
  color?: string;
  sourceColors?: string[];
  family?: string;
  /** False when an edge is retained for topology/fills but should not be stroked. */
  stroke?: boolean;
}

export interface Face {
  id: FaceId;
  halfEdgeId: HalfEdgeId;
  normal: Vec3;
  centroid: Vec3;
  fill?: FaceFill | null;
  layerId?: number;
  /** Original graph-face index at import; retained across the bridge. */
  sourceFaceIndex?: number;
  /** Shared palette/fill identity for face fragments joined across a torus seam. */
  seamGroupId?: number;
}

export interface HalfEdgeMesh {
  readonly dimension: '2d' | '3d';
  vertices: Map<VertexId, Vertex>;
  halfEdges: Map<HalfEdgeId, HalfEdge>;
  faces: Map<FaceId, Face>;
  /** Crop rectangle retained for imported flat drawings and boundary-safe operators. */
  importFrame?: { minX: number; minY: number; maxX: number; maxY: number };
  /** Periodic domain for imported hand-drawn meshes that have paired opposite boundaries. */
  toroidalDomain?: TorusDomain;
  toroidalDiagnostics?: {
    pairedSeamEdges: number;
    unpairedSeamEdges: number;
    centroidFallbackFaces?: number;
    warning?: string;
  };
  diagnostics?: { prunedSlivers: number; repairedCount?: number };
}

export type BoundaryMode = 'frame-lock' | 'loop-back' | 'toroidal';

export interface TorusDomain {
  width: number;
  height: number;
}

export interface OperatorContext {
  engine: CurveEngine;
  boundaryMode: BoundaryMode;
  baseTension: number;
  torusDomain?: TorusDomain;
}

export interface FaceMetadata {
  fill?: FaceFill | null;
  layerId?: number;
  sourceFaceIndex?: number;
  seamGroupId?: number;
}

export interface EdgeMetadata {
  color?: string;
  sourceColors?: string[];
  family?: string;
  stroke?: boolean;
}

export interface MeshBuildOptions {
  faceMetadata?: readonly FaceMetadata[];
  edgeMetadata?: ReadonlyMap<string, EdgeMetadata>;
  importFrame?: { minX: number; minY: number; maxX: number; maxY: number };
  toroidalDomain?: TorusDomain;
}

export type ConwayOperator = (
  mesh: HalfEdgeMesh,
  node: OpNode,
  ctx: OperatorContext,
) => HalfEdgeMesh;
