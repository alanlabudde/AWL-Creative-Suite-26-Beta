export type CageKind = 'line' | 'triangle' | 'ring' | 'tetrahedron' | 'cube' | 'rhombic';
export type WorkshopCruncherMode = import('./conwayCruncher').CruncherMode | import('./orderFinder').OrderFinderMode;

export interface WorkshopInput {
  sources: { recipe: string; weight: number }[];
  stretch: [number, number, number];
  resolution: number;
  smooth: number;
  cruncherMode?: WorkshopCruncherMode;
  targetFaces?: number;
  biomorphicConfig?: import('./biomorphicWarp').BiomorphicConfig;
}

export interface WorkshopMesh {
  positions: Float32Array;
  resolution: number;
  triangleCount: number;
  sourceNames: string[];
  /** One original polygon identifier per rendering triangle, when available. */
  faceColorGroups?: Uint32Array;
  /** Authoritative polygons, independent of duplicated rendering triangle corners. */
  topology?: WorkshopTopology;
}

export interface WorkshopTopology {
  vertices: Float32Array;
  faces: number[][];
  /** One logical face index per drawing triangle. */
  triangleFaces: Uint32Array;
  faceBirthStages: Uint8Array;
  conwayStageLabels: string[];
  faceColorGroups?: Uint32Array;
  source: 'logical-polygons' | 'surface-triangles' | 'legacy-triangles';
}

/** Phase-two plug: grid construction and surface extraction do not depend on this rule. */
export interface SdfBlender {
  readonly name: string;
  blend(grids: readonly Float32Array[], weights: readonly number[]): Float32Array;
}

export interface SdfVolume {
  values: Float32Array;
  resolution: number;
  extent: number;
}
