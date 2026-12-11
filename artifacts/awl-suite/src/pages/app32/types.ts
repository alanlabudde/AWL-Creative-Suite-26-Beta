// ============================================================
// SHARED TYPES — used by all engines (exact, fuzzy, periodic)
// ============================================================

export interface Cell {
  u: number;
  v: number;
}

export type LatticeType = 'eisenstein' | 'gaussian' | 'triangle';

// Phase 1: x2 only. Phase 2 slots: sqrt3, sqrt7, sqrt2, sqrt5.
export type DivisionMode = 'x2' | 'sqrt3' | 'sqrt7' | 'sqrt2' | 'sqrt5';

export interface DivisionConfig {
  mode: DivisionMode;
  D: number;
  M: number;
  label: string;
  lattice: LatticeType;
  available: boolean;
}

export interface SearchOptions {
  shape: Cell[];
  divConfig: DivisionConfig;
  maxTimeMs: number;
}

export interface SearchResult {
  found: boolean;
  placements: Cell[][];
  timeMs: number;
  nodesVisited: number;
  message?: string;
}

export interface SearchEngine {
  id: string;
  name: string;
  description: string;
  phase: number;
  search(options: SearchOptions): SearchResult;
}

export interface Discovery {
  id: string;
  timestamp: number;
  label: string;
  shape: Cell[];
  divConfig: DivisionConfig;
  placements: Cell[][];
  fingerprint: string;
  partial?: boolean;   // true when placements cover only part of the inflated target
}

export interface PresetShape {
  id: string;
  name: string;
  lattice: LatticeType;
  cells: Cell[];
}

export interface PackerRenderInstance {
  worldCells: Cell[];
  colorHex: string;
  opacity: number;
  instanceId: string;
  /** id of the PackerShapeSlot this instance belongs to */
  polyformId: string;
}
