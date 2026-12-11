// Engine registry: maps latticeId → LatticeSystem implementation.
// Import the systems you want registered before calling getSystem().

import type { LatticeSystem } from './types';
import triangularSystem from './triangularSystem';
import squareSystem from './squareSystem';

const _registry = new Map<string, LatticeSystem>([
  [triangularSystem.id, triangularSystem],
  [squareSystem.id, squareSystem],
]);

export function getSystem(latticeId: string): LatticeSystem | undefined {
  return _registry.get(latticeId);
}

export { findPacking } from './packer';
export type { PackerOptions } from './packer';
export type { PackingResult, LatticeSystem, CanvasBounds, Vertex, Placement } from './types';
