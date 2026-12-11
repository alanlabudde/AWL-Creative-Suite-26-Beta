// ============================================================================
// POLYFORM PACKER ENGINE — pure TypeScript, no React, no canvas
// Implements OptimizedPackingEngine with:
//   SeededRandom (LCG), SpatialHashGrid, FastFrontierScanner,
//   TokenDeckManager, and the main packing loop.
// All Cell coords use {u, v} not {x, y}.
// ============================================================================

import { Cell, LatticeType } from "./types";
import { transformCellGaussian, transformCell, transformCellTriangle } from "./canonicals";
import { DSaturGraph } from "./dsatur";

// ── Re-export for external use ────────────────────────────────────────────────
export { DSaturGraph };

// ── Engine config ─────────────────────────────────────────────────────────────
export interface EngineConfig {
  allowChiralityFlip: boolean;
  balanceWeight: number;
  seed: number;
  allowHoles: boolean;
  allowKeys: boolean;
  allowFuzzy: boolean;
  allowScaling: boolean;
  /** When true and toroidalSize > 0, the engine packs on an N×N toroidal (donut) domain. */
  allowToroidal: boolean;
  /** Side length of the toroidal square tile (cells). 0 = disabled. */
  toroidalSize: number;
  fuzzyThreshold: number;
  gridWidth: number;
  gridHeight: number;
  /** Absolute fuzzy: allow up to this many cells of overlap per placement during main pack. 0 = strict. */
  absoluteFuzzy: boolean;
  maxOverlapCells: number;
}

// ── Core domain types ─────────────────────────────────────────────────────────
export interface Polyform {
  id: string;
  lattice: LatticeType;
  cells: Cell[];
}

export interface PlacedInstance {
  id: string;
  polyformId: string;
  orientationIndex: number;
  origin: Cell;
  scaleFactor: number;
  worldCells: Cell[];
}

export interface OrientationData {
  orientationIndex: number;
  relativeCells: Cell[];
  fingerprint: string;
}

// ── Engine snapshot ───────────────────────────────────────────────────────────
export interface EngineSnapshot {
  grid: Record<string, string>;
  nodes: Cell[];
  instances: PlacedInstance[];
  lcgState: number;
  deck: string[];
  history: string[];
  dsaturState: {
    adjList: Map<string, Set<string>>;
    degrees: Map<string, number>;
    saturationSets: Map<string, Set<number>>;
    colors: Map<string, number>;
  };
}

// ── LCG Seeded Random ─────────────────────────────────────────────────────────
export class SeededRandom {
  state: number;
  private readonly m = 0x80000000; // 2^31
  private readonly a = 1103515245;
  private readonly c = 12345;

  constructor(seed: number) {
    this.state = (seed ^ 0xdeadbeef) >>> 0;
  }

  next(): number {
    this.state = (Math.imul(this.a, this.state) + this.c) & 0x7fffffff;
    return this.state / 0x80000000;
  }

  shuffle<T>(array: T[]): T[] {
    const out = [...array];
    for (let i = out.length - 1; i > 0; i--) {
      const j = Math.floor(this.next() * (i + 1));
      const tmp = out[i]; out[i] = out[j]; out[j] = tmp;
    }
    return out;
  }
}

// ── SpatialHashGrid ───────────────────────────────────────────────────────────
// Bit-packed 32-bit integer key: (u << 16) | (v & 0xFFFF)
// Range: u and v each ±32,768 — sufficient for any viewport
class SpatialHashGrid {
  private occupied: Set<number> = new Set();
  private instanceMap: Map<number, string> = new Map();
  totalCellsOccupied = 0;

  private key(u: number, v: number): number {
    return ((u << 16) | (v & 0xffff)) >>> 0;
  }

  has(u: number, v: number): boolean {
    return this.occupied.has(this.key(u, v));
  }

  hasHash(hash: number): boolean {
    return this.occupied.has(hash);
  }

  insert(u: number, v: number, instanceId: string): void {
    const k = this.key(u, v);
    if (!this.occupied.has(k)) {
      this.occupied.add(k);
      this.instanceMap.set(k, instanceId);
      this.totalCellsOccupied++;
    }
  }

  getInstanceId(u: number, v: number): string | undefined {
    return this.instanceMap.get(this.key(u, v));
  }

  clear(): void {
    this.occupied.clear();
    this.instanceMap.clear();
    this.totalCellsOccupied = 0;
  }

  getEntries(): Array<{ u: number; v: number; instanceId: string }> {
    const result: Array<{ u: number; v: number; instanceId: string }> = [];
    for (const [k, id] of this.instanceMap) {
      // Sign recovery: nU = k >> 16; nV = (k << 16) >> 16
      const u = k >> 16;
      const v = (k << 16) >> 16;
      result.push({ u, v, instanceId: id });
    }
    return result;
  }
}

// ── FastFrontierScanner ───────────────────────────────────────────────────────
// O(1) push/remove via swap-with-pop + hashToIndex Map
class FastFrontierScanner {
  nodes: { u: number; v: number }[] = [];
  private hashToIndex: Map<number, number> = new Map();

  private key(u: number, v: number): number {
    return ((u << 16) | (v & 0xffff)) >>> 0;
  }

  push(u: number, v: number): void {
    const h = this.key(u, v);
    if (this.hashToIndex.has(h)) return;
    this.hashToIndex.set(h, this.nodes.length);
    this.nodes.push({ u, v });
  }

  remove(u: number, v: number): void {
    const h = this.key(u, v);
    const idx = this.hashToIndex.get(h);
    if (idx === undefined) return;
    const last = this.nodes[this.nodes.length - 1];
    this.nodes[idx] = last;
    this.hashToIndex.set(this.key(last.u, last.v), idx);
    this.nodes.pop();
    this.hashToIndex.delete(h);
  }

  contains(u: number, v: number): boolean {
    return this.hashToIndex.has(this.key(u, v));
  }

  getAt(index: number): { u: number; v: number } {
    return this.nodes[index];
  }

  get size(): number {
    return this.nodes.length;
  }

  clear(): void {
    this.nodes = [];
    this.hashToIndex.clear();
  }

  clone(): FastFrontierScanner {
    const copy = new FastFrontierScanner();
    copy.nodes = this.nodes.map(c => ({ u: c.u, v: c.v }));
    copy.nodes.forEach((c, i) => copy.hashToIndex.set(
      ((c.u << 16) | (c.v & 0xffff)) >>> 0,
      i
    ));
    return copy;
  }
}

// ── TokenDeckManager ──────────────────────────────────────────────────────────
class TokenDeckManager {
  private deck: string[] = [];
  private history: string[] = [];
  private orientationGlobalUsage: Map<string, number> = new Map();
  private rng: SeededRandom;
  private polyformIds: string[];
  private balanceWeight: number;

  constructor(polyformIds: string[], rng: SeededRandom, balanceWeight: number) {
    this.polyformIds = polyformIds;
    this.rng = rng;
    this.balanceWeight = balanceWeight;
    this.refillDeck();
  }

  private refillDeck(): void {
    this.deck = this.rng.shuffle([...this.polyformIds]);
  }

  draw(): string | null {
    if (this.deck.length === 0) this.refillDeck();
    if (this.deck.length === 0) return null;
    const id = this.deck.pop()!;
    this.history.push(id);
    return id;
  }

  returnToDeck(id: string): void {
    this.deck.unshift(id);
  }

  recordPlacement(polyformId: string, orientationIndex: number): void {
    const key = `${polyformId}_${orientationIndex}`;
    this.orientationGlobalUsage.set(key, (this.orientationGlobalUsage.get(key) ?? 0) + 1);
  }

  getOrientationPenalty(polyformId: string, orientationIndex: number): number {
    const key = `${polyformId}_${orientationIndex}`;
    return (this.orientationGlobalUsage.get(key) ?? 0) * this.balanceWeight;
  }

  getRngState(): number { return this.rng.state; }
  getDeck(): string[] { return this.deck; }
  getHistory(): string[] { return this.history; }

  restoreState(lcgState: number, deck: string[], history: string[]): void {
    this.rng.state = lcgState;
    this.deck = [...deck];
    this.history = [...history];
  }
}

// ── populateNeighborsBuffer ───────────────────────────────────────────────────
// Pre-allocated number[] mutated in place to avoid allocation per lookup.
// Sign recovery: nU = hash >> 16; nV = (hash << 16) >> 16
function populateNeighborsBuffer(u: number, v: number, lattice: LatticeType, buf: number[]): number {
  let count = 0;
  if (lattice === "gaussian") {
    buf[count++] = (((u + 1) << 16) | (v & 0xffff)) >>> 0;
    buf[count++] = (((u - 1) << 16) | (v & 0xffff)) >>> 0;
    buf[count++] = ((u << 16) | ((v + 1) & 0xffff)) >>> 0;
    buf[count++] = ((u << 16) | ((v - 1) & 0xffff)) >>> 0;
  } else if (lattice === "eisenstein") {
    buf[count++] = (((u + 1) << 16) | (v & 0xffff)) >>> 0;
    buf[count++] = (((u - 1) << 16) | (v & 0xffff)) >>> 0;
    buf[count++] = ((u << 16) | ((v + 1) & 0xffff)) >>> 0;
    buf[count++] = ((u << 16) | ((v - 1) & 0xffff)) >>> 0;
    buf[count++] = (((u + 1) << 16) | ((v - 1) & 0xffff)) >>> 0;
    buf[count++] = (((u - 1) << 16) | ((v + 1) & 0xffff)) >>> 0;
  } else {
    const p = ((u % 2) + 2) % 2;
    if (p === 0) {
      buf[count++] = (((u + 1) << 16) | (v & 0xffff)) >>> 0;
      buf[count++] = (((u - 1) << 16) | (v & 0xffff)) >>> 0;
      buf[count++] = (((u + 1) << 16) | ((v - 1) & 0xffff)) >>> 0;
    } else {
      buf[count++] = (((u - 1) << 16) | (v & 0xffff)) >>> 0;
      buf[count++] = (((u + 1) << 16) | (v & 0xffff)) >>> 0;
      buf[count++] = (((u - 1) << 16) | ((v + 1) & 0xffff)) >>> 0;
    }
  }
  return count;
}

// ── Precompute orientations ───────────────────────────────────────────────────
function precomputeOrientations(polyform: Polyform, allowChiralityFlip: boolean): OrientationData[] {
  let maxOr: number;
  if (polyform.lattice === "gaussian") {
    maxOr = allowChiralityFlip ? 8 : 4;
  } else {
    maxOr = allowChiralityFlip ? 12 : 6;
  }

  const seen = new Set<string>();
  const result: OrientationData[] = [];

  for (let o = 0; o < maxOr; o++) {
    let oriented: Cell[];
    if (polyform.lattice === "gaussian") {
      oriented = polyform.cells.map(c => transformCellGaussian(c, o));
    } else if (polyform.lattice === "eisenstein") {
      oriented = polyform.cells.map(c => transformCell(c, o));
    } else {
      oriented = polyform.cells.map(c => transformCellTriangle(c, o));
    }

    const minU = Math.min(...oriented.map(c => c.u));
    const minV = Math.min(...oriented.map(c => c.v));
    // Normalise the same way windowPack.getOrientedShapes does — no special
    // triangle u-shift — so both systems produce identical canonical shapes.
    const normed = oriented.map(c => ({ u: c.u - minU, v: c.v - minV }));
    const fp = normed.map(c => `${c.u},${c.v}`).sort().join("|");
    if (!seen.has(fp)) {
      seen.add(fp);
      result.push({ orientationIndex: o, relativeCells: normed, fingerprint: fp });
    }
  }
  return result;
}

// ── OptimizedPackingEngine ────────────────────────────────────────────────────
export class OptimizedPackingEngine {
  private config: EngineConfig;
  private polyforms: Polyform[];
  private lattice: LatticeType;
  private precomputedShapes: Map<string, OrientationData[]> = new Map();

  private spatialGrid: SpatialHashGrid;
  private frontier: FastFrontierScanner;
  private instanceRegistry: Map<string, PlacedInstance>;
  private tokenDeck: TokenDeckManager;
  private dsaturGraph: DSaturGraph;
  private rng: SeededRandom;

  private viewportCells: { uMin: number; uMax: number; vMin: number; vMax: number };
  private softMarginBuffer: number;
  private viewportArea: number;

  private neighborsBuf: number[] = new Array(8).fill(0);
  private initialSeedCells: Cell[];

  constructor(
    polyforms: Polyform[],
    config: EngineConfig,
    canvasCenterCell: Cell,
    initialSeedCells?: Cell[],
  ) {
    this.config = config;
    this.polyforms = polyforms;
    this.lattice = polyforms[0]?.lattice ?? "gaussian";
    this.initialSeedCells = initialSeedCells ?? [canvasCenterCell];

    for (const pf of polyforms) {
      this.precomputedShapes.set(pf.id, precomputeOrientations(pf, config.allowChiralityFlip));
    }

    if (config.allowToroidal && config.toroidalSize > 0) {
      const N = config.toroidalSize;
      const halfN = Math.floor(N / 2);
      this.viewportCells = {
        uMin: -halfN,
        uMax: N - 1 - halfN,
        vMin: -halfN,
        vMax: N - 1 - halfN,
      };
      this.viewportArea = N * N;
    } else {
      const hw = config.gridWidth / 2;
      const hh = config.gridHeight / 2;
      this.viewportCells = {
        uMin: -Math.ceil(hw) - 2,
        uMax: Math.ceil(hw) + 2,
        vMin: -Math.ceil(hh) - 2,
        vMax: Math.ceil(hh) + 2,
      };
      this.viewportArea = config.gridWidth * config.gridHeight;
    }

    const maxDim = Math.max(
      ...polyforms.flatMap(pf => {
        const cells = pf.cells;
        const uSpan = Math.max(...cells.map(c => c.u)) - Math.min(...cells.map(c => c.u)) + 1;
        const vSpan = Math.max(...cells.map(c => c.v)) - Math.min(...cells.map(c => c.v)) + 1;
        return [uSpan, vSpan];
      }),
      4
    );
    this.softMarginBuffer = maxDim;

    this.rng = new SeededRandom(config.seed);
    this.spatialGrid = new SpatialHashGrid();
    this.frontier = new FastFrontierScanner();
    this.instanceRegistry = new Map();
    this.dsaturGraph = new DSaturGraph();
    this.tokenDeck = new TokenDeckManager(
      polyforms.map(pf => pf.id),
      this.rng,
      config.balanceWeight,
    );

    this.seedFrontier();
  }

  private seedFrontier(seedCells?: Cell[]): void {
    const cells = seedCells ?? this.initialSeedCells;
    for (const c of cells) {
      if (!this.spatialGrid.has(c.u, c.v)) {
        this.frontier.push(c.u, c.v);
      }
    }
  }

  private toroidalWrap(u: number, v: number): { u: number; v: number } {
    const N = this.config.toroidalSize;
    const halfN = Math.floor(N / 2);
    return {
      u: ((u + halfN) % N + N) % N - halfN,
      v: ((v + halfN) % N + N) % N - halfN,
    };
  }

  private isOutsideSoftMargin(u: number, v: number): boolean {
    if (this.config.allowToroidal && this.config.toroidalSize > 0) return false;
    const m = this.softMarginBuffer;
    return (
      u < this.viewportCells.uMin - m ||
      u > this.viewportCells.uMax + m ||
      v < this.viewportCells.vMin - m ||
      v > this.viewportCells.vMax + m
    );
  }

  private evaluatePlacement(
    relativeCells: Cell[],
    anchor: { u: number; v: number },
    allowFuzzy: boolean,
    fuzzyThreshold: number,
    absoluteFuzzy: boolean,
    maxOverlapCells: number,
  ): { isValid: boolean; normalizedScore: number; overlapFraction: number } {
    const toroidal = this.config.allowToroidal && this.config.toroidalSize > 0;
    let touchedSharedEdges = 0;
    let absolutePerimeterEdges = 0;
    let overlappingCells = 0;
    const totalCells = relativeCells.length;

    const shapeHashes = new Set<number>();
    for (const rc of relativeCells) {
      let wu = rc.u + anchor.u;
      let wv = rc.v + anchor.v;
      if (toroidal) { const w = this.toroidalWrap(wu, wv); wu = w.u; wv = w.v; }
      shapeHashes.add(((wu << 16) | (wv & 0xffff)) >>> 0);
    }

    for (const rc of relativeCells) {
      let wu = rc.u + anchor.u;
      let wv = rc.v + anchor.v;
      if (toroidal) { const w = this.toroidalWrap(wu, wv); wu = w.u; wv = w.v; }

      if (this.spatialGrid.has(wu, wv)) {
        if (absoluteFuzzy) {
          // Absolute fuzzy: count raw overlapping cells, reject if over budget
          overlappingCells++;
          if (overlappingCells > maxOverlapCells) {
            return { isValid: false, normalizedScore: 0, overlapFraction: overlappingCells / totalCells };
          }
        } else if (!allowFuzzy) {
          return { isValid: false, normalizedScore: 0, overlapFraction: 1 };
        } else {
          overlappingCells++;
          if (overlappingCells / totalCells >= fuzzyThreshold) {
            return { isValid: false, normalizedScore: 0, overlapFraction: overlappingCells / totalCells };
          }
        }
      }

      const neighborCount = populateNeighborsBuffer(wu, wv, this.lattice, this.neighborsBuf);
      for (let i = 0; i < neighborCount; i++) {
        const nh = this.neighborsBuf[i];
        let nhU = nh >> 16;
        let nhV = (nh << 16) >> 16;
        if (toroidal) { const w = this.toroidalWrap(nhU, nhV); nhU = w.u; nhV = w.v; }
        const nhHash = ((nhU << 16) | (nhV & 0xffff)) >>> 0;
        absolutePerimeterEdges++;
        if (!shapeHashes.has(nhHash)) {
          if (this.spatialGrid.hasHash(nhHash)) {
            touchedSharedEdges++;
          }
        }
      }
    }

    const overlapFraction = totalCells > 0 ? overlappingCells / totalCells : 0;
    if (!absoluteFuzzy && allowFuzzy && overlapFraction >= fuzzyThreshold) {
      return { isValid: false, normalizedScore: 0, overlapFraction };
    }

    const normalizedScore = absolutePerimeterEdges > 0
      ? touchedSharedEdges / absolutePerimeterEdges
      : 0;

    return { isValid: true, normalizedScore, overlapFraction };
  }

  private commitPlacement(
    polyformId: string,
    orientationData: OrientationData,
    anchor: { u: number; v: number },
    overlapFraction: number,
  ): PlacedInstance {
    const toroidal = this.config.allowToroidal && this.config.toroidalSize > 0;
    const instanceId = `${polyformId}_${Date.now()}_${Math.random().toString(36).slice(2)}`;
    const worldCells: Cell[] = [];

    this.dsaturGraph.addNode(instanceId);

    for (const rc of orientationData.relativeCells) {
      let wu = rc.u + anchor.u;
      let wv = rc.v + anchor.v;
      if (toroidal) { const w = this.toroidalWrap(wu, wv); wu = w.u; wv = w.v; }
      worldCells.push({ u: wu, v: wv });
      this.spatialGrid.insert(wu, wv, instanceId);
      this.frontier.remove(wu, wv);
    }

    for (const wc of worldCells) {
      const neighborCount = populateNeighborsBuffer(wc.u, wc.v, this.lattice, this.neighborsBuf);
      for (let i = 0; i < neighborCount; i++) {
        const nh = this.neighborsBuf[i];
        // Sign recovery: nU = hash >> 16; nV = (hash << 16) >> 16
        let nU = nh >> 16;
        let nV = (nh << 16) >> 16;
        if (toroidal) { const w = this.toroidalWrap(nU, nV); nU = w.u; nV = w.v; }
        const nHash = ((nU << 16) | (nV & 0xffff)) >>> 0;

        const existingId = this.spatialGrid.getInstanceId(nU, nV);
        if (existingId && existingId !== instanceId) {
          this.dsaturGraph.recordEdge(instanceId, existingId);
        }

        if (!this.spatialGrid.hasHash(nHash) && !this.isOutsideSoftMargin(nU, nV)) {
          this.frontier.push(nU, nV);
        }
      }
    }

    const instance: PlacedInstance = {
      id: instanceId,
      polyformId,
      orientationIndex: orientationData.orientationIndex,
      origin: { u: anchor.u, v: anchor.v },
      scaleFactor: 1,
      worldCells,
    };
    this.instanceRegistry.set(instanceId, instance);

    this.tokenDeck.recordPlacement(polyformId, orientationData.orientationIndex);

    return instance;
  }

  executePackingStep(): boolean {
    if (this.frontier.size === 0) return false;

    const polyformId = this.tokenDeck.draw();
    if (!polyformId) return false;

    const orientations = this.precomputedShapes.get(polyformId);
    if (!orientations || orientations.length === 0) {
      this.tokenDeck.returnToDeck(polyformId);
      return false;
    }

    const allowFuzzy = this.config.allowFuzzy;
    const fuzzyThreshold = this.config.fuzzyThreshold;
    const absoluteFuzzy = this.config.absoluteFuzzy;
    const maxOverlapCells = this.config.maxOverlapCells;

    let bestScore = -Infinity;
    let bestAnchor: { u: number; v: number } | null = null;
    let bestOrientation: OrientationData | null = null;
    let bestOverlapFraction = 0;

    for (let fi = 0; fi < this.frontier.size; fi++) {
      const fc = this.frontier.getAt(fi);
      for (const od of orientations) {
        // KEY FIX: try placing the shape so that EACH of its cells aligns with
        // the frontier cell (not just the (0,0) corner of the normalized shape).
        // Without this, all shapes extend only into +u/+v (top-right quadrant)
        // because normalization sets minU=0, minV=0. Trying all cell offsets
        // enables symmetric full-plane expansion in every direction.
        for (const rc of od.relativeCells) {
          const anchor = { u: fc.u - rc.u, v: fc.v - rc.v };
          if (this.isOutsideSoftMargin(anchor.u, anchor.v)) continue;
          const { isValid, normalizedScore, overlapFraction } = this.evaluatePlacement(
            od.relativeCells,
            anchor,
            allowFuzzy,
            fuzzyThreshold,
            absoluteFuzzy,
            maxOverlapCells,
          );
          if (!isValid) continue;
          const penalty = this.tokenDeck.getOrientationPenalty(polyformId, od.orientationIndex);
          // Penalise overlapping placements so the engine prefers clean fits first
          const overlapPenalty = absoluteFuzzy && overlapFraction > 0
            ? overlapFraction * 0.5
            : (allowFuzzy ? overlapFraction : 0);
          const adjustedScore = normalizedScore - penalty - overlapPenalty;
          if (adjustedScore > bestScore) {
            bestScore = adjustedScore;
            bestAnchor = anchor;
            bestOrientation = od;
            bestOverlapFraction = overlapFraction;
          }
        }
      }
    }

    if (bestOrientation === null || bestAnchor === null) {
      this.tokenDeck.returnToDeck(polyformId);
      return false;
    }

    this.commitPlacement(polyformId, bestOrientation, bestAnchor, bestOverlapFraction);
    return true;
  }

  /** Reseed the RNG and token deck without clearing any placed pieces.
   *  Call this before runGapFillPass to get a different candidate ordering. */
  reshuffleRng(newSeed: number): void {
    this.config = { ...this.config, seed: newSeed };
    this.rng = new SeededRandom(newSeed);
    this.tokenDeck = new TokenDeckManager(
      this.polyforms.map(pf => pf.id),
      this.rng,
      this.config.balanceWeight,
    );
  }

  reset(newSeed?: number, seedCells?: Cell[]): void {
    const seed = newSeed ?? this.config.seed;
    this.config = { ...this.config, seed };
    this.spatialGrid.clear();
    this.frontier.clear();
    this.instanceRegistry.clear();
    this.dsaturGraph.reset();
    this.rng = new SeededRandom(seed);
    this.tokenDeck = new TokenDeckManager(
      this.polyforms.map(pf => pf.id),
      this.rng,
      this.config.balanceWeight,
    );
    this.seedFrontier(seedCells);
  }

  runToCompletion(circuitBreaker = 100000): number {
    let steps = 0;
    while (steps < circuitBreaker && this.executePackingStep()) {
      steps++;
    }
    return this.calculatePackingDensity();
  }

  calculatePackingDensity(): number {
    if (this.viewportArea <= 0) return 0;
    return this.spatialGrid.totalCellsOccupied / this.viewportArea;
  }

  getPlacedInstances(): Map<string, PlacedInstance> {
    return this.instanceRegistry;
  }

  getGrid(): SpatialHashGrid {
    return this.spatialGrid;
  }

  getFrontierNodes(): Cell[] {
    return this.frontier.nodes;
  }

  getDSaturGraph(): DSaturGraph {
    return this.dsaturGraph;
  }

  /**
   * Gap fill — scan-and-place approach.
   * Ignores the frontier entirely. Scans ALL empty viewport cells, tries every
   * orientation of every polyform anchored at each empty cell, and commits the
   * first strictly-clean (zero-overlap) placement it finds. Repeats passes
   * until a full pass produces no new placements or circuitBreaker is hit.
   *
   * This fills interior pockets that the frontier-based engine never reaches
   * because it only expands outward from already-placed piece boundaries.
   *
   * The gapCells parameter is kept for API compatibility but is no longer used
   * for placement — we always scan the full viewport.
   */
  runGapFillPass(_gapCells: Cell[], _fuzzyThreshold: number, circuitBreaker = 5000): void {
    const toroidal = this.config.allowToroidal && this.config.toroidalSize > 0;
    const polyformIds = [...this.precomputedShapes.keys()];
    let totalPlaced = 0;
    let madeProgress = true;

    while (madeProgress && totalPlaced < circuitBreaker) {
      madeProgress = false;

      // Collect all empty cells in the viewport fresh each pass.
      const emptyCells = this.getViewportGapCells();
      if (emptyCells.length === 0) break;

      // Build fast-lookup set of empty cell hashes.
      const emptySet = new Set<number>();
      for (const c of emptyCells) {
        emptySet.add(((c.u << 16) | (c.v & 0xffff)) >>> 0);
      }

      // Shuffle empty cells so fills don't always grow top-left → bottom-right.
      for (let i = emptyCells.length - 1; i > 0; i--) {
        const j = Math.floor(this.rng.next() * (i + 1));
        const tmp = emptyCells[i]; emptyCells[i] = emptyCells[j]; emptyCells[j] = tmp;
      }

      for (const ec of emptyCells) {
        const ecHash = ((ec.u << 16) | (ec.v & 0xffff)) >>> 0;
        // Cell may have been filled earlier in this same pass.
        if (!emptySet.has(ecHash)) continue;

        let placed = false;

        outer:
        for (const polyformId of polyformIds) {
          const orientations = this.precomputedShapes.get(polyformId);
          if (!orientations) continue;

          for (const od of orientations) {
            // Try anchoring the shape so that each of its cells aligns with ec.
            // This ensures we try placements in all directions, not just +u/+v.
            for (const rc of od.relativeCells) {
              const anchorU = ec.u - rc.u;
              const anchorV = ec.v - rc.v;

              // Build world-cell hashes and check every cell is empty.
              let allEmpty = true;
              const worldHashes: number[] = [];

              for (const r of od.relativeCells) {
                let wu = r.u + anchorU;
                let wv = r.v + anchorV;
                if (toroidal) { const w = this.toroidalWrap(wu, wv); wu = w.u; wv = w.v; }
                const wh = ((wu << 16) | (wv & 0xffff)) >>> 0;
                if (!emptySet.has(wh)) { allEmpty = false; break; }
                worldHashes.push(wh);
              }

              if (!allEmpty) continue;

              // All cells are free — commit this placement.
              this.commitPlacement(polyformId, od, { u: anchorU, v: anchorV }, 0);
              for (const wh of worldHashes) emptySet.delete(wh);
              totalPlaced++;
              madeProgress = true;
              placed = true;
              if (totalPlaced >= circuitBreaker) break outer;
              break outer; // move on to next empty cell
            }
          }
        }

        if (placed) continue;
      }
    }
  }

  createSnapshot(): EngineSnapshot {
    const grid: Record<string, string> = {};
    for (const { u, v, instanceId } of this.spatialGrid.getEntries()) {
      grid[`${u},${v}`] = instanceId;
    }

    const nodes = this.frontier.nodes.map(c => ({ u: c.u, v: c.v }));
    const instances = [...this.instanceRegistry.values()].map(inst => ({ ...inst, worldCells: [...inst.worldCells] }));

    return {
      grid,
      nodes,
      instances,
      lcgState: this.tokenDeck.getRngState(),
      deck: [...this.tokenDeck.getDeck()],
      history: [...this.tokenDeck.getHistory()],
      dsaturState: this.dsaturGraph.cloneState(),
    };
  }

  restoreSnapshot(snapshot: EngineSnapshot): void {
    this.spatialGrid.clear();
    for (const [key, instanceId] of Object.entries(snapshot.grid)) {
      const [u, v] = key.split(",").map(Number);
      this.spatialGrid.insert(u, v, instanceId);
    }

    this.frontier.clear();
    for (const c of snapshot.nodes) {
      this.frontier.push(c.u, c.v);
    }

    this.instanceRegistry.clear();
    for (const inst of snapshot.instances) {
      this.instanceRegistry.set(inst.id, inst);
    }

    this.tokenDeck.restoreState(snapshot.lcgState, snapshot.deck, snapshot.history);
    this.dsaturGraph.restoreState(snapshot.dsaturState);
  }

  getViewportGapCells(): Cell[] {
    const gaps: Cell[] = [];
    const { uMin, uMax, vMin, vMax } = this.viewportCells;
    for (let u = uMin; u <= uMax; u++) {
      for (let v = vMin; v <= vMax; v++) {
        if (!this.spatialGrid.has(u, v)) {
          gaps.push({ u, v });
        }
      }
    }
    return gaps;
  }

  /**
   * BFS from placed-shape boundaries: returns empty cells that directly
   * border at least one placed shape cell, clipped to the viewport.
   */
  getBfsGapCells(): Cell[] {
    const { uMin, uMax, vMin, vMax } = this.viewportCells;
    const inViewport = (u: number, v: number) =>
      u >= uMin && u <= uMax && v >= vMin && v <= vMax;

    const visited = new Set<string>();
    const result: Cell[] = [];
    const buf = new Array(8).fill(0);

    for (const entry of this.spatialGrid.getEntries()) {
      const count = populateNeighborsBuffer(entry.u, entry.v, this.lattice, buf);
      for (let i = 0; i < count; i++) {
        const hash = buf[i];
        const nu = hash >> 16;
        const nv = (hash << 16) >> 16;
        if (!this.spatialGrid.has(nu, nv) && inViewport(nu, nv)) {
          const key = `${nu},${nv}`;
          if (!visited.has(key)) {
            visited.add(key);
            result.push({ u: nu, v: nv });
          }
        }
      }
    }
    return result;
  }

  /** Temporarily replace the active polyforms (for gap-shape pass). Returns saved state. */
  swapPolyforms(polyforms: Polyform[], allowChiralityFlip: boolean): Map<string, OrientationData[]> {
    const saved = new Map(this.precomputedShapes);
    this.precomputedShapes.clear();
    for (const pf of polyforms) {
      this.precomputedShapes.set(pf.id, precomputeOrientations(pf, allowChiralityFlip));
    }
    this.tokenDeck = new TokenDeckManager(
      polyforms.map(pf => pf.id),
      this.rng,
      this.config.balanceWeight,
    );
    return saved;
  }

  /** Restore precomputedShapes previously saved by swapPolyforms. */
  restorePolyforms(saved: Map<string, OrientationData[]>): void {
    this.precomputedShapes.clear();
    for (const [k, v] of saved) this.precomputedShapes.set(k, v);
    this.tokenDeck = new TokenDeckManager(
      [...saved.keys()],
      this.rng,
      this.config.balanceWeight,
    );
  }
}
