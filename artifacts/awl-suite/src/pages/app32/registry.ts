// ============================================================
// ENGINE REGISTRY — drop new engines here, UI auto-discovers them
// Phase 2 slots: fuzzyEngine, periodicEngine, dissolutionEngine
// ============================================================

import { SearchEngine } from './types';
import { repTileEngine } from './engine';

// Phase 2 / 3 engines will be imported and added here:
// import { fuzzyEngine }    from './fuzzyEngine';
// import { periodicEngine } from './periodicEngine';

export const ENGINE_REGISTRY: SearchEngine[] = [
  repTileEngine,
  // fuzzyEngine,    ← Phase 2 slot
  // periodicEngine, ← Phase 3 slot
];

export function getEngine(id: string): SearchEngine {
  return ENGINE_REGISTRY.find(e => e.id === id) ?? ENGINE_REGISTRY[0];
}

export function listEngines(): SearchEngine[] {
  return ENGINE_REGISTRY;
}
