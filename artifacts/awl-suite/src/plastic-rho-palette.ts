export const PLASTIC_HIERARCHY_PRESETS = {
  Mineral: ['#167d8d', '#c58b32', '#66529a', '#bc5e72', '#788747', '#b96940'],
  Jewel: ['#126b85', '#dd982c', '#783b93', '#bd365e', '#23886c', '#325baa'],
  Earth: ['#506e68', '#bda166', '#885f72', '#a96648', '#7b824e', '#607a93'],
} as const;

export type PlasticHierarchyConfig = {
  enabled: boolean;
  step: number;
  variation: number;
  colors: readonly string[];
};

export const DEFAULT_PLASTIC_HIERARCHY: PlasticHierarchyConfig = {
  enabled: true,
  step: 18,
  variation: 0.22,
  colors: [...PLASTIC_HIERARCHY_PRESETS.Mineral],
};

/** Resolve actual substitution steps, including B→A / C→B delay steps.
 * A path segment is a split, NOT one elapsed substitution step.
 */
export function plasticAncestorAtStep(id: string, step: number): string {
  const path = id.split('.');
  let type = 0;
  let consumed = 1;
  for (let s = 0; s < Math.max(0, Math.round(step)); s += 1) {
    if (type === 0) {
      if (consumed >= path.length) break;
      type = Number(path[consumed]) + 1;
      consumed += 1;
    } else {
      type -= 1;
    }
  }
  return path.slice(0, consumed).join('.');
}

function hash(value: string) {
  let result = 2166136261;
  for (let i = 0; i < value.length; i += 1) {
    result = Math.imul(result ^ value.charCodeAt(i), 16777619);
  }
  return result >>> 0;
}

function mix(first: string, second: string, amount: number) {
  const a = Number.parseInt(first.slice(1), 16);
  const b = Number.parseInt(second.slice(1), 16);
  return '#' + [16, 8, 0].map(shift => {
    const channel = Math.round(
      ((a >> shift) & 255) * (1 - amount) + ((b >> shift) & 255) * amount,
    );
    return channel.toString(16).padStart(2, '0');
  }).join('');
}

/** One anchor per true ancestor region; descendants inherit it with bounded
 * branch-dependent variations. Neither geometry nor viewport enters coloring.
 */
export function plasticHierarchyColor(id: string, config: PlasticHierarchyConfig): string {
  if (!config.colors.length) throw new Error('Hierarchical palette requires at least one color');
  const ancestor = plasticAncestorAtStep(id, config.step);
  const anchor = config.colors[hash(ancestor) % config.colors.length];
  const variation = Math.max(0, Math.min(1, config.variation));
  if (!variation || id === ancestor) return anchor;
  const branches = id.slice(ancestor.length).split('.').filter(Boolean);
  let inherited = anchor;
  let branch = ancestor;
  branches.forEach(bit => {
    branch += `.${bit}`;
    const local = config.colors[hash(branch) % config.colors.length];
    inherited = mix(inherited, local, 0.3);
  });
  return mix(anchor, inherited, variation);
}
