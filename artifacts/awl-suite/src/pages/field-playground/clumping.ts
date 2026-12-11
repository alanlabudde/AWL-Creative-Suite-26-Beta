import type { PhysicalShape } from "./body-physics";

export type ClumpingMode = "on" | "continue" | "off";
export type ClumpingFormationMode = "touching" | "pull";
export type ClumpingRule = "outline" | "color" | "rotation" | "size" | "gravity";
export type ClumpingMatchMode = "all" | "any";
export type ClumpColorMode = "hue" | "complement" | "size-shade";

export type ClumpingSettings = {
  mode: ClumpingMode;
  formationMode: ClumpingFormationMode;
  minimumSize: number;
  maximumSize: number;
  maximumUsesBudget: boolean;
  useEqualGroupPercentage: boolean;
  groupSizePercent: number;
  matchBy: ClumpingRule[];
  matchMode: ClumpingMatchMode;
  colorMode: ClumpColorMode;
  rotationTolerance: number;
  sizeTolerance: number;
  cohesion: number;
  captureRange: number;
};

export const DEFAULT_CLUMPING_SETTINGS: ClumpingSettings = {
  mode: "off",
  formationMode: "touching",
  minimumSize: 2,
  maximumSize: 22,
  maximumUsesBudget: false,
  useEqualGroupPercentage: false,
  groupSizePercent: 10,
  matchBy: [],
  matchMode: "all",
  colorMode: "hue",
  rotationTolerance: 22.5,
  sizeTolerance: 20,
  cohesion: 75,
  captureRange: 2.2,
};

/**
 * Equal-percentage mode uses the current on-screen count. Otherwise min/max
 * define varied group sizes, with the total count balanced across those sizes.
 */
export function planClumpSizes(
  onScreenCount: number,
  percent: number,
  minimumSize: number,
  maximumSize: number,
  equalGroups = true,
) {
  const count = Math.max(0, Math.floor(onScreenCount));
  const p = Math.max(0, Math.min(100, percent));
  const minSize = Math.max(2, Math.min(count, Math.floor(minimumSize) || 2));
  const maxSize = Math.max(0, Math.min(count, Math.floor(maximumSize)));
  if (count < 2 || maxSize < 2 || minSize > maxSize || (equalGroups && p <= 0)) {
    return { groups: [] as number[], desiredGroups: 0, adjusted: false };
  }

  const feasibleMinGroups = Math.ceil(count / maxSize);
  const feasibleMaxGroups = Math.floor(count / minSize);
  if (feasibleMinGroups > feasibleMaxGroups) {
    return { groups: [] as number[], desiredGroups: 0, adjusted: true };
  }

  const desiredGroups = equalGroups
    ? Math.max(1, Math.round(100 / p))
    : feasibleMinGroups;
  const groupCount = Math.max(feasibleMinGroups, Math.min(feasibleMaxGroups, desiredGroups));
  let groups: number[];
  if (equalGroups) {
    const baseSize = Math.floor(count / groupCount);
    const largerGroupCount = count % groupCount;
    groups = Array.from({ length: groupCount }, (_, index) => baseSize + (index < largerGroupCount ? 1 : 0));
  } else {
    let seed = (count * 31 + minSize * 17 + maxSize * 13) >>> 0;
    const nextUnit = () => {
      seed = (Math.imul(seed, 1664525) + 1013904223) >>> 0;
      return seed / 0x100000000;
    };
    let remaining = count;
    groups = [];
    for (let index = 0; index < groupCount; index++) {
      const groupsLeft = groupCount - index - 1;
      const low = Math.max(minSize, remaining - groupsLeft * maxSize);
      const high = Math.min(maxSize, remaining - groupsLeft * minSize);
      const size = index === groupCount - 1
        ? remaining
        : Math.round(low + Math.sqrt(nextUnit()) * Math.max(0, high - low));
      groups.push(size);
      remaining -= size;
    }
    // Fill the largest target groups first; any smaller sizes naturally
    // become the final groups for the leftover members.
    groups.sort((a, b) => b - a);
  }
  return { groups, desiredGroups, adjusted: groupCount !== desiredGroups };
}

const wrappedAngleDifference = (a: number, b: number) =>
  Math.abs(Math.atan2(Math.sin(a - b), Math.cos(a - b))) * 180 / Math.PI;

function effectiveGravity(shape: PhysicalShape, universalGravity: number, respectIndividual: boolean) {
  return respectIndividual && shape.objectGravityOverride !== null
    ? shape.objectGravityOverride
    : universalGravity;
}

/** Empty matchBy means every active shape can join any other active shape. */
export function clumpShapesMatch(
  a: PhysicalShape,
  b: PhysicalShape,
  settings: ClumpingSettings,
  universalGravity: number,
  respectIndividualGravity: boolean,
) {
  if (a.id === b.id) return false;
  if (!settings.matchBy.length) return true;
  const checks = settings.matchBy.map(rule => {
    switch (rule) {
      case "outline":
        return a.selectionKind === b.selectionKind;
      case "color":
        return a.color.toLowerCase() === b.color.toLowerCase();
      case "rotation":
        return wrappedAngleDifference(a.master.angle, b.master.angle) <= settings.rotationTolerance;
      case "size": {
        const larger = Math.max(a.size, b.size);
        return larger <= 0 || Math.abs(a.size - b.size) / larger * 100 <= settings.sizeTolerance;
      }
      case "gravity": {
        const ga = effectiveGravity(a, universalGravity, respectIndividualGravity);
        const gb = effectiveGravity(b, universalGravity, respectIndividualGravity);
        return Math.sign(ga) === Math.sign(gb);
      }
    }
  });
  return settings.matchMode === "any" ? checks.some(Boolean) : checks.every(Boolean);
}
