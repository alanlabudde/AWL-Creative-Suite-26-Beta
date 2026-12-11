import { proposeEdgeFlip, acceptanceProbability, coolTemperature } from './gemini/annealingEngine';
import { calcHeeschNumber } from './gemini/heeschCalculator';
import { findDefectCells, detectPhasonStrains } from './gemini/phasonMapper';
import { loadCatalogPreset, getActivePrototiles } from './gemini/catalogManager';
import { getSymmetryAwarePlacements } from './gemini/symmetryBridge';
import type { Vertex } from './gemini/types';

function perimeterVariance(verts: Vertex[]): number {
  const n = verts.length;
  if (n < 2) return 0;
  const lengths: number[] = [];
  let total = 0;
  for (let i = 0; i < n; i++) {
    const a = verts[i].coords;
    const b = verts[(i + 1) % n].coords;
    let d = 0;
    const len = Math.min(a.length, b.length);
    for (let j = 0; j < len; j++) d += (b[j] - a[j]) ** 2;
    const edgeLen = Math.sqrt(d);
    lengths.push(edgeLen);
    total += edgeLen;
  }
  const mean = total / n;
  return lengths.reduce((acc, l) => acc + (l - mean) ** 2, 0) / n;
}

function latticeArea(verts: Vertex[]): number {
  const n = verts.length;
  if (n < 3) return 0;
  let area = 0;
  for (let i = 0; i < n; i++) {
    const a = verts[i].coords;
    const b = verts[(i + 1) % n].coords;
    area += (a[0] ?? 0) * (b[1] ?? 0) - (b[0] ?? 0) * (a[1] ?? 0);
  }
  return Math.abs(area / 2);
}


interface WorkerState {
  shape: Vertex[];
  temperature: number;
  coolingRate: number;
  latticeId: string;
  presetKey: string;
  maxRings: number;
  iterations: number;
  lastReportTime: number;
  itersSinceReport: number;
  isRunning: boolean;
  initArea: number;
  heeschNumber: number;
  ringData: Vertex[][][];
  defects: Vertex[];
  strains: Vertex[][];
}

const state: WorkerState = {
  shape: [],
  temperature: 100,
  coolingRate: 0.995,
  latticeId: 'triangular',
  presetKey: 'sphinx',
  maxRings: 3,
  iterations: 0,
  lastReportTime: Date.now(),
  itersSinceReport: 0,
  isRunning: false,
  initArea: 0,
  heeschNumber: 0,
  ringData: [],
  defects: [],
  strains: [],
};

let timerId: ReturnType<typeof setTimeout> | null = null;

function runBatch(): void {
  if (!state.isRunning) return;

  const ITERS = 40;
  let score = perimeterVariance(state.shape);

  for (let i = 0; i < ITERS; i++) {
    const newShape = proposeEdgeFlip(state.shape);

    if (state.initArea > 0) {
      const newArea = latticeArea(newShape);
      if (newArea < state.initArea * 0.25 || newArea > state.initArea * 4) {
        state.temperature = coolTemperature(state.temperature, state.coolingRate);
        state.iterations++;
        state.itersSinceReport++;
        continue;
      }
    }

    const newScore = perimeterVariance(newShape);
    const p = acceptanceProbability(score, newScore, state.temperature);
    if (Math.random() < p) {
      state.shape = newShape;
      score = newScore;
    }

    state.temperature = coolTemperature(state.temperature, state.coolingRate);
    state.iterations++;
    state.itersSinceReport++;
  }

  if (state.iterations % 400 < ITERS) {
    try {
      const candidates = getSymmetryAwarePlacements(state.shape, state.latticeId);
      if (candidates.length > 0) {
        const result = calcHeeschNumber(state.shape, candidates, state.maxRings);
        state.heeschNumber = result.heeschNumber;
        state.ringData = result.ringData;
        const defects = findDefectCells(state.ringData, state.shape);
        state.defects = defects;
        state.strains = detectPhasonStrains(defects);
      }
    } catch {
      // non-fatal
    }
  }

  const now = Date.now();
  const elapsed = (now - state.lastReportTime) / 1000;
  const iterPerSec = elapsed > 0.01 ? Math.round(state.itersSinceReport / elapsed) : 0;
  state.lastReportTime = now;
  state.itersSinceReport = 0;

  self.postMessage({
    type: 'UPDATE',
    shape: state.shape,
    temperature: state.temperature,
    score,
    heeschNumber: state.heeschNumber,
    ringData: state.ringData,
    defects: state.defects,
    strains: state.strains,
    iterations: state.iterations,
    iterPerSec,
    latticeId: state.latticeId,
  });

  timerId = setTimeout(runBatch, 16);
}

self.onmessage = (e: MessageEvent) => {
  const { type, ...data } = e.data;

  switch (type) {
    case 'START': {
      try { loadCatalogPreset(data.presetKey ?? 'sphinx'); } catch { /* ignore unknown preset */ }
      const tiles = getActivePrototiles();
      state.shape = tiles.length > 0
        ? tiles[0].vertices.map(v => ({ coords: [...v.coords] }))
        : (data.shape ?? []);
      state.latticeId = data.latticeId ?? 'triangular';
      state.presetKey = data.presetKey ?? 'sphinx';
      state.temperature = data.temperature ?? 100;
      state.coolingRate = data.coolingRate ?? 0.995;
      state.maxRings = data.maxRings ?? 3;
      state.initArea = latticeArea(state.shape);
      state.iterations = 0;
      state.heeschNumber = 0;
      state.ringData = [];
      state.defects = [];
      state.strains = [];
      state.lastReportTime = Date.now();
      state.itersSinceReport = 0;
      state.isRunning = true;
      if (timerId !== null) clearTimeout(timerId);
      runBatch();
      break;
    }
    case 'STOP':
      state.isRunning = false;
      if (timerId !== null) { clearTimeout(timerId); timerId = null; }
      break;

    case 'RESET': {
      state.isRunning = false;
      if (timerId !== null) { clearTimeout(timerId); timerId = null; }
      try { loadCatalogPreset(data.presetKey ?? state.presetKey); } catch { /* ignore */ }
      const resetTiles = getActivePrototiles();
      state.shape = resetTiles.length > 0
        ? resetTiles[0].vertices.map(v => ({ coords: [...v.coords] }))
        : [];
      state.temperature = data.temperature ?? 100;
      state.initArea = latticeArea(state.shape);
      state.iterations = 0;
      state.heeschNumber = 0;
      state.ringData = [];
      break;
    }
    case 'SET_PARAMS':
      if (data.coolingRate !== undefined) state.coolingRate = data.coolingRate;
      if (data.maxRings !== undefined) state.maxRings = data.maxRings;
      if (data.latticeId !== undefined) state.latticeId = data.latticeId;
      break;
  }
};
