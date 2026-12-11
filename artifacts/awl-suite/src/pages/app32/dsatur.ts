// ============================================================================
// DSATUR GRAPH COLOURING — separate pure-math module
// Uses DSatur (Dynamic Saturation) algorithm for 4-colour theorem compliance.
// After packing stops, executeColoring() runs once and returns assignments.
// ============================================================================

export class DSaturGraph {
  private adjList: Map<string, Set<string>> = new Map();
  private degrees: Map<string, number> = new Map();
  private saturationSets: Map<string, Set<number>> = new Map();
  private colors: Map<string, number> = new Map();

  addNode(id: string): void {
    if (!this.adjList.has(id)) {
      this.adjList.set(id, new Set());
      this.degrees.set(id, 0);
      this.saturationSets.set(id, new Set());
    }
  }

  recordEdge(idA: string, idB: string): void {
    if (idA === idB) return;
    if (!this.adjList.get(idA)!.has(idB)) {
      this.adjList.get(idA)!.add(idB);
      this.adjList.get(idB)!.add(idA);
      this.degrees.set(idA, (this.degrees.get(idA) ?? 0) + 1);
      this.degrees.set(idB, (this.degrees.get(idB) ?? 0) + 1);
    }
  }

  executeColoring(): Map<string, number> {
    this.colors.clear();

    const uncolored = new Set(this.adjList.keys());
    if (uncolored.size === 0) return this.colors;

    while (uncolored.size > 0) {
      let bestNode: string | null = null;
      let bestSat = -1;
      let bestDeg = -1;

      for (const id of uncolored) {
        const sat = this.saturationSets.get(id)!.size;
        const deg = this.degrees.get(id) ?? 0;
        if (
          bestNode === null ||
          sat > bestSat ||
          (sat === bestSat && deg > bestDeg)
        ) {
          bestNode = id;
          bestSat = sat;
          bestDeg = deg;
        }
      }

      if (bestNode === null) break;

      const usedColors = new Set<number>();
      for (const neighborId of this.adjList.get(bestNode)!) {
        const nc = this.colors.get(neighborId);
        if (nc !== undefined) usedColors.add(nc);
      }

      let color = 0;
      while (usedColors.has(color)) color++;

      this.colors.set(bestNode, color);
      uncolored.delete(bestNode);

      for (const neighborId of this.adjList.get(bestNode)!) {
        if (uncolored.has(neighborId)) {
          this.saturationSets.get(neighborId)!.add(color);
        }
      }
    }

    return this.colors;
  }

  getColors(): Map<string, number> {
    return this.colors;
  }

  reset(): void {
    this.adjList.clear();
    this.degrees.clear();
    this.saturationSets.clear();
    this.colors.clear();
  }

  cloneState(): {
    adjList: Map<string, Set<string>>;
    degrees: Map<string, number>;
    saturationSets: Map<string, Set<number>>;
    colors: Map<string, number>;
  } {
    const adjList = new Map<string, Set<string>>();
    for (const [k, v] of this.adjList) adjList.set(k, new Set(v));
    const degrees = new Map(this.degrees);
    const saturationSets = new Map<string, Set<number>>();
    for (const [k, v] of this.saturationSets) saturationSets.set(k, new Set(v));
    const colors = new Map(this.colors);
    return { adjList, degrees, saturationSets, colors };
  }

  restoreState(state: {
    adjList: Map<string, Set<string>>;
    degrees: Map<string, number>;
    saturationSets: Map<string, Set<number>>;
    colors: Map<string, number>;
  }): void {
    this.adjList.clear();
    for (const [k, v] of state.adjList) this.adjList.set(k, new Set(v));
    this.degrees = new Map(state.degrees);
    this.saturationSets = new Map<string, Set<number>>();
    for (const [k, v] of state.saturationSets) this.saturationSets.set(k, new Set(v));
    this.colors = new Map(state.colors);
  }
}
