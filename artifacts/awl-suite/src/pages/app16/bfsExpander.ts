export const SEGMENT_STRIDE = 6;

type Point = { x: number; y: number };
export type StrokePaths = Point[][];
export type RuleSequence = StrokePaths[];

export interface ExpandSegmentsOptions {
  basePath: StrokePaths;
  ruleSequence: RuleSequence;
  basePatternId: number;
  rulePatternIds: number[];
  maxDepth: number;
  zoom: number;
  segmentCap: number;
  isOutsideViewport?: (
    ax: number,
    ay: number,
    bx: number,
    by: number,
    depth: number,
  ) => boolean;
  isCancelled: () => boolean;
  onProgress?: (current: number, total: number) => void;
  yieldToMainThread?: () => Promise<void>;
  batchMilliseconds?: number;
}

export interface ExpandedSegments {
  /** Flat tuples: ax, ay, bx, by, depth, patternId. */
  segments: Float32Array;
  count: number;
  maxDepthReached: number;
  capReason: "none" | "seg_cap" | "depth_cap";
  activeMs: number;
  cancelled: boolean;
}

function countRuleSegments(rule: StrokePaths): number {
  let count = 0;
  for (const stroke of rule) count += Math.max(0, stroke.length - 1);
  return count;
}

function defaultYield(): Promise<void> {
  return new Promise(resolve => {
    if (typeof requestAnimationFrame === "function") requestAnimationFrame(() => resolve());
    else setTimeout(resolve, 0);
  });
}

/** Breadth-first substitution. The typed buffers contain no per-segment objects. */
export async function expandSegmentsBreadthFirst(
  options: ExpandSegmentsOptions,
): Promise<ExpandedSegments> {
  const {
    basePath,
    ruleSequence,
    basePatternId,
    rulePatternIds,
    zoom,
    isOutsideViewport,
    isCancelled,
    onProgress,
  } = options;
  const segmentCap = Math.max(1, Math.floor(options.segmentCap));
  const maxDepth = Math.max(0, Math.floor(options.maxDepth));
  const batchMilliseconds = Math.max(1, options.batchMilliseconds ?? 10);
  const yieldToMainThread = options.yieldToMainThread ?? defaultYield;
  const expansionStartedAt = performance.now();
  const emptyResult = (activeMs: number, cancelled: boolean): ExpandedSegments => ({
    segments: new Float32Array(0),
    count: 0,
    maxDepthReached: 0,
    capReason: "none",
    activeMs,
    cancelled,
  });

  let baseSegmentCount = 0;
  for (const stroke of basePath) baseSegmentCount += Math.max(0, stroke.length - 1);
  let currentLevel = new Float32Array(baseSegmentCount * SEGMENT_STRIDE);
  let currentCount = 0;
  for (const stroke of basePath) {
    for (let pointIndex = 0; pointIndex < stroke.length - 1; pointIndex++) {
      const a = stroke[pointIndex];
      const b = stroke[pointIndex + 1];
      if (
        !Number.isFinite(a.x) || !Number.isFinite(a.y) ||
        !Number.isFinite(b.x) || !Number.isFinite(b.y)
      ) continue;
      const offset = currentCount * SEGMENT_STRIDE;
      currentLevel[offset] = a.x;
      currentLevel[offset + 1] = a.y;
      currentLevel[offset + 2] = b.x;
      currentLevel[offset + 3] = b.y;
      currentLevel[offset + 4] = 0;
      currentLevel[offset + 5] = basePatternId;
      currentCount++;
    }
  }
  if (currentCount === 0 || ruleSequence.length === 0) {
    return emptyResult(performance.now() - expansionStartedAt, false);
  }

  const ruleSegmentCounts = ruleSequence.map(countRuleSegments);
  let finalData = new Float32Array(
    Math.max(1, Math.min(segmentCap, Math.max(baseSegmentCount, 32))) * SEGMENT_STRIDE,
  );
  let reusableLevel = new Float32Array(0);
  let finalCount = 0;
  let maxDepthReached = 0;
  let capReason: ExpandedSegments["capReason"] = "none";
  let sliceStartedAt = performance.now();
  let activeMs = sliceStartedAt - expansionStartedAt;
  let batchWork = 0;

  const finish = (cancelled: boolean): ExpandedSegments => {
    activeMs += performance.now() - sliceStartedAt;
    if (cancelled) return emptyResult(activeMs, true);
    return {
      segments: finalData.subarray(0, finalCount * SEGMENT_STRIDE),
      count: finalCount,
      maxDepthReached,
      capReason,
      activeMs,
      cancelled: false,
    };
  };

  const checkYield = async (): Promise<boolean> => {
    if (isCancelled()) return false;
    if (performance.now() - sliceStartedAt >= batchMilliseconds) {
      activeMs += performance.now() - sliceStartedAt;
      await yieldToMainThread();
      if (isCancelled()) return false;
      sliceStartedAt = performance.now();
    }
    return true;
  };

  const appendFinal = (ax: number, ay: number, bx: number, by: number, depth: number, patternId: number) => {
    if (finalCount >= segmentCap) return;
    if (finalCount >= finalData.length / SEGMENT_STRIDE) {
      const nextCapacity = Math.min(
        segmentCap,
        Math.max(finalCount + 1, Math.floor(finalData.length / SEGMENT_STRIDE) * 2),
      );
      const grown = new Float32Array(nextCapacity * SEGMENT_STRIDE);
      grown.set(finalData.subarray(0, finalCount * SEGMENT_STRIDE));
      finalData = grown;
    }
    const offset = finalCount * SEGMENT_STRIDE;
    finalData[offset] = ax;
    finalData[offset + 1] = ay;
    finalData[offset + 2] = bx;
    finalData[offset + 3] = by;
    finalData[offset + 4] = depth;
    finalData[offset + 5] = patternId;
    finalCount++;
    if (depth > maxDepthReached) maxDepthReached = depth;
  };

  // Existing rendering expands at the selected depth and emits any still-large
  // children one level later. Keeping that final leaf level preserves step mode.
  const lastLevel = maxDepth + 1;
  for (let depth = 0; depth <= lastLevel && currentCount > 0; depth++) {
    if (isCancelled()) return finish(true);
    const ruleIndex = depth % ruleSequence.length;
    const rule = ruleSequence[ruleIndex];
    const ruleSegmentCount = ruleSegmentCounts[ruleIndex];
    let toExpandCount = 0;
    let leafCount = 0;

    // First pass counts only the visible segments that would expand. This lets
    // us decide the whole level before writing any of its children.
    for (let segmentIndex = 0; segmentIndex < currentCount; segmentIndex++) {
      const offset = segmentIndex * SEGMENT_STRIDE;
      const ax = currentLevel[offset], ay = currentLevel[offset + 1];
      const bx = currentLevel[offset + 2], by = currentLevel[offset + 3];
      if (isOutsideViewport?.(ax, ay, bx, by, depth)) continue;
      const screenLength = Math.hypot(bx - ax, by - ay) * zoom;
      if (depth <= maxDepth && screenLength > 3 && ruleSegmentCount > 0) toExpandCount++;
      else leafCount++;
      if ((++batchWork & 255) === 0 && !(await checkYield())) return finish(true);
    }
    onProgress?.(depth, lastLevel + 1);

    const wouldExceedCap = finalCount + leafCount + toExpandCount * ruleSegmentCount > segmentCap;
    if (wouldExceedCap) {
      capReason = "seg_cap";
      // Finish this complete visible level instead of leaving a partial branch
      // or drawing a faint fallback/ghost path.
      for (let segmentIndex = 0; segmentIndex < currentCount; segmentIndex++) {
        const offset = segmentIndex * SEGMENT_STRIDE;
        const ax = currentLevel[offset], ay = currentLevel[offset + 1];
        const bx = currentLevel[offset + 2], by = currentLevel[offset + 3];
        if (!isOutsideViewport?.(ax, ay, bx, by, depth)) {
          appendFinal(ax, ay, bx, by, depth, currentLevel[offset + 5]);
        }
        if ((++batchWork & 255) === 0 && !(await checkYield())) return finish(true);
      }
      break;
    }

    const childCount = toExpandCount * ruleSegmentCount;
    const requiredFloats = childCount * SEGMENT_STRIDE;
    if (reusableLevel.length < requiredFloats) reusableLevel = new Float32Array(requiredFloats);
    const nextLevel = reusableLevel;
    let nextCount = 0;

    for (let segmentIndex = 0; segmentIndex < currentCount; segmentIndex++) {
      const offset = segmentIndex * SEGMENT_STRIDE;
      const ax = currentLevel[offset], ay = currentLevel[offset + 1];
      const bx = currentLevel[offset + 2], by = currentLevel[offset + 3];
      const parentPatternId = currentLevel[offset + 5];
      if (isOutsideViewport?.(ax, ay, bx, by, depth)) {
        if ((++batchWork & 255) === 0 && !(await checkYield())) return finish(true);
        continue;
      }

      const screenLength = Math.hypot(bx - ax, by - ay) * zoom;
      if (depth > maxDepth || screenLength <= 3 || ruleSegmentCount === 0) {
        if (depth > maxDepth && screenLength > 3) capReason = capReason === "none" ? "depth_cap" : capReason;
        appendFinal(ax, ay, bx, by, depth, parentPatternId);
        if ((++batchWork & 255) === 0 && !(await checkYield())) return finish(true);
        continue;
      }

      const dax = bx - ax, day = by - ay;
      const childPatternId = rulePatternIds[ruleIndex] ?? basePatternId;
      for (const stroke of rule) {
        for (let pointIndex = 0; pointIndex < stroke.length - 1; pointIndex++) {
          const a = stroke[pointIndex], b = stroke[pointIndex + 1];
          const childOffset = nextCount * SEGMENT_STRIDE;
          nextLevel[childOffset] = a.x * dax - a.y * day + ax;
          nextLevel[childOffset + 1] = a.x * day + a.y * dax + ay;
          nextLevel[childOffset + 2] = b.x * dax - b.y * day + ax;
          nextLevel[childOffset + 3] = b.x * day + b.y * dax + ay;
          nextLevel[childOffset + 4] = depth + 1;
          nextLevel[childOffset + 5] = childPatternId;
          nextCount++;
          if ((++batchWork & 255) === 0 && !(await checkYield())) return finish(true);
        }
      }
    }

    reusableLevel = currentLevel;
    currentLevel = nextLevel;
    currentCount = nextCount;
  }

  return finish(false);
}
