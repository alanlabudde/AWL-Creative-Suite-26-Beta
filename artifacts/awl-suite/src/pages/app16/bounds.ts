export const MAX_SAFE_MULT = 50;

export interface SubtreeBoundTable {
  table: Float64Array;
  isExpansive: boolean;
  boundCapped: boolean;
}

/**
 * Builds a conservative finite-depth overhang table. A bound that exceeds the
 * configured multiplier becomes Infinity so callers skip culling instead of
 * risking a clipped branch.
 */
export function buildSubtreeBoundTable(
  ruleMaxRadius: number,
  ruleMaxSegLen: number,
  maxDepth: number,
): SubtreeBoundTable {
  const depth = Number.isFinite(maxDepth) ? Math.max(0, Math.floor(maxDepth)) : 0;
  const table = new Float64Array(depth + 1);
  const radius = Number.isFinite(ruleMaxRadius) ? Math.max(0, ruleMaxRadius) : Infinity;
  const segmentScale = Number.isFinite(ruleMaxSegLen) ? Math.max(0, ruleMaxSegLen) : Infinity;
  let sum = 0;
  let power = 1;
  let boundCapped = false;

  table[0] = 0;
  for (let rem = 1; rem <= depth; rem++) {
    sum += power;
    power *= segmentScale;

    const bound = radius * sum;
    if (sum > MAX_SAFE_MULT || !Number.isFinite(bound)) {
      table[rem] = Infinity;
      boundCapped = true;
    } else {
      table[rem] = bound;
    }
  }

  return {
    table,
    isExpansive: segmentScale >= 1,
    boundCapped,
  };
}

export interface ViewportBounds {
  vMinX: number;
  vMaxX: number;
  vMinY: number;
  vMaxY: number;
}

/** Expands a world-space viewport by a non-negative half-stroke margin. */
export function padViewportBounds(
  vMinX: number,
  vMaxX: number,
  vMinY: number,
  vMaxY: number,
  halfStrokeWorld: number,
): ViewportBounds {
  const pad = Number.isNaN(halfStrokeWorld) ? Infinity : Math.max(0, halfStrokeWorld);
  return {
    vMinX: vMinX - pad,
    vMaxX: vMaxX + pad,
    vMinY: vMinY - pad,
    vMaxY: vMaxY + pad,
  };
}
