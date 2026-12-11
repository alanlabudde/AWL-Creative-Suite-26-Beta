export type ResizeSettleResult = {
  outcome: "fit" | "stalled" | "cancelled";
  size: number;
  overlapPairs: number;
  checks: number;
};

export type ResizeSettleOptions = {
  startingSize: number;
  requestedSize: number;
  minimumSize?: number;
  maximumChecks?: number;
  countOverlaps: () => number;
  setSize: (size: number) => void | Promise<void>;
  settle: () => Promise<void>;
  cancelled?: () => boolean;
  onProgress?: (phase: "shrinking" | "growing", size: number, overlapPairs: number) => void;
};

/**
 * Local shrink/settle/regrow search. It does not relocate or remove bodies and
 * makes no claim to find a globally optimal packing. Each trial uses native
 * physics for settling; the last verified non-penetrating size is retained.
 */
export async function settleSizeToFit(options: ResizeSettleOptions): Promise<ResizeSettleResult> {
  const min = Math.max(0.1, options.minimumSize ?? 0.1);
  const maxChecks = Math.max(1, options.maximumChecks ?? 180);
  const target = Math.max(min, options.requestedSize);
  let size = Math.max(min, Math.min(target, options.startingSize));
  let checks = 0;
  let overlapPairs = options.countOverlaps();
  if (!overlapPairs) return { outcome: "fit", size, overlapPairs, checks };

  while (overlapPairs > 0 && size > min + 1e-8 && checks < maxChecks) {
    if (options.cancelled?.()) return { outcome: "cancelled", size, overlapPairs, checks };
    size = Math.max(min, size * 0.88);
    await options.setSize(size);
    await options.settle();
    overlapPairs = options.countOverlaps();
    checks++;
    options.onProgress?.("shrinking", size, overlapPairs);
  }
  if (overlapPairs > 0) return { outcome: "stalled", size, overlapPairs, checks };

  // Grow in proportional increments; when a step reintroduces penetration,
  // return to the last clear size and halve the step to refine the boundary.
  let safeSize = size;
  let increment = Math.min(Math.max(0.005, safeSize * 0.08), Math.max(0.005, (target - safeSize) / 8));
  while (safeSize < target - 1e-8 && checks < maxChecks) {
    if (options.cancelled?.()) return { outcome: "cancelled", size: safeSize, overlapPairs: 0, checks };
    const candidate = Math.min(target, safeSize + increment);
    await options.setSize(candidate);
    await options.settle();
    overlapPairs = options.countOverlaps();
    checks++;
    options.onProgress?.("growing", candidate, overlapPairs);
    if (!overlapPairs) {
      safeSize = candidate;
      increment = Math.min(Math.max(0.005, safeSize * 0.08), Math.max(increment, 0.005) * 1.5);
    } else {
      await options.setSize(safeSize);
      await options.settle();
      overlapPairs = options.countOverlaps();
      checks++;
      increment *= 0.5;
      if (increment < 0.005) break;
    }
  }
  if (options.cancelled?.()) return { outcome: "cancelled", size: safeSize, overlapPairs: 0, checks };
  await options.setSize(safeSize);
  await options.settle();
  overlapPairs = options.countOverlaps();
  while (overlapPairs > 0 && safeSize > min + 1e-8 && checks < maxChecks) {
    if (options.cancelled?.()) return { outcome: "cancelled", size: safeSize, overlapPairs, checks };
    safeSize = Math.max(min, safeSize * 0.95);
    await options.setSize(safeSize);
    await options.settle();
    overlapPairs = options.countOverlaps();
    checks++;
    options.onProgress?.("shrinking", safeSize, overlapPairs);
  }
  return {
    outcome: overlapPairs > 0 ? "stalled" : safeSize >= target - 1e-8 ? "fit" : "stalled",
    size: safeSize,
    overlapPairs,
    checks,
  };
}
