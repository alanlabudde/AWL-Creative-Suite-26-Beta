export interface StagedPolyhedron {
  recipe: string;
  label: string;
  count: number;
}

export type ObjectSetStageMode = 'replace' | 'add';

export function scaleStagedPolyhedraCounts(
  selection: StagedPolyhedron[],
  multiplierPercent: number,
  maximumTotal: number,
): StagedPolyhedron[] {
  const normalized = selection.filter(item => Number.isFinite(item.count) && item.count > 0);
  const baseTotal = normalized.reduce((sum, item) => sum + item.count, 0);
  if (!normalized.length || baseTotal <= 0 || !Number.isFinite(multiplierPercent) || maximumTotal < 1) return [];

  const requestedTotal = Math.round(baseTotal * Math.max(0, multiplierPercent) / 100);
  const targetTotal = Math.min(maximumTotal, requestedTotal);
  if (targetTotal < 1) return [];

  const allocations = normalized.map((item, index) => {
    const exact = item.count / baseTotal * targetTotal;
    const count = Math.floor(exact);
    return { item, index, count, remainder: exact - count };
  });
  let remaining = targetTotal - allocations.reduce((sum, entry) => sum + entry.count, 0);
  const priority = [...allocations].sort((a, b) => b.remainder - a.remainder || a.index - b.index);
  for (let index = 0; remaining > 0; index = (index + 1) % priority.length) {
    priority[index].count++;
    remaining--;
  }

  return allocations
    .filter(entry => entry.count > 0)
    .map(({ item, count }) => ({ ...item, count }));
}

export const OBJECT_SELECTION_STORAGE_KEY = 'surface-studio-object-selection-v1';
export const OBJECT_SELECTION_CHANGED_EVENT = 'surface-studio-object-selection-changed';
export const MAX_OBJECTS_PER_SHAPE = 200;

export function readStagedPolyhedra(): StagedPolyhedron[] {
  if (typeof window === 'undefined') return [];
  try {
    const raw = window.sessionStorage.getItem(OBJECT_SELECTION_STORAGE_KEY);
    const parsed: unknown = raw ? JSON.parse(raw) : [];
    if (!Array.isArray(parsed)) return [];
    const seen = new Set<string>();
    return parsed.flatMap(item => {
      if (!item || typeof item !== 'object') return [];
      const value = item as Partial<StagedPolyhedron>;
      if (
        typeof value.recipe !== 'string' || !value.recipe.trim()
        || typeof value.label !== 'string'
        || seen.has(value.recipe)
      ) return [];
      const count = Number(value.count);
      if (!Number.isFinite(count)) return [];
      seen.add(value.recipe);
      return [{
        recipe: value.recipe.replace(/\s+/g, ''),
        label: value.label.slice(0, 120),
        count: Math.max(1, Math.min(MAX_OBJECTS_PER_SHAPE, Math.round(count))),
      }];
    });
  } catch {
    return [];
  }
}

export function commitStagedPolyhedra(selection: StagedPolyhedron[]): void {
  if (typeof window === 'undefined') return;
  const unique = new Map<string, StagedPolyhedron>();
  for (const item of selection) {
    const recipe = item.recipe.replace(/\s+/g, '');
    if (!recipe) continue;
    unique.set(recipe, {
      recipe,
      label: item.label.slice(0, 120),
      count: Math.max(1, Math.min(MAX_OBJECTS_PER_SHAPE, Math.round(item.count))),
    });
  }
  const next = Array.from(unique.values());
  try {
    if (next.length) window.sessionStorage.setItem(OBJECT_SELECTION_STORAGE_KEY, JSON.stringify(next));
    else window.sessionStorage.removeItem(OBJECT_SELECTION_STORAGE_KEY);
  } catch {
    // Keep the current page usable when tab storage is unavailable.
  }
  window.dispatchEvent(new CustomEvent(OBJECT_SELECTION_CHANGED_EVENT, { detail: next }));
}
