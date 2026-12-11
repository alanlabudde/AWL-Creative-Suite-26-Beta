import { operationGroups } from '../../pages/surface-editor/polyhedronLibrary';
export { operationGroups };
export const MAX_HISTORY = 24;
const allowed = new Set(operationGroups.flatMap(g => g.options.map(([token]) => token[0])));
const tokenPattern = /([a-zA-Z])(?:\(([-+\d.,eE\s]+)\)|(\d+))?/g;
export function operationTokens(text: string) {
  const compact = text.replace(/\s+/g, '');
  const found = [...compact.matchAll(tokenPattern)];
  if (!compact || found.map(m => m[0]).join('') !== compact) throw new Error('Use Conway letters and optional numeric arguments, for example ak or n(0,0.4,0). No seed is needed.');
  return found.map(m => {
    const args = m[2] !== undefined ? m[2].split(',').map(Number) : m[3] ? [Number(m[3])] : [];
    if (args.length > 4 || args.some(n => !Number.isFinite(n) || Math.abs(n) > 100))
      throw new Error('Use at most four finite arguments between −100 and 100.');
    if (m[2] !== undefined && m[2].split(',').some(n => !n.trim())) throw new Error('An operator argument is empty.');
    return { op: m[1], args, text: m[0] };
  });
}
/** Conventional Conway notation: rightmost operation runs first. */
export function parseOperations(recipe: string): string[] {
  if (recipe.length > 120) throw new Error('Keep a recipe within 120 characters.');
  const parsed = operationTokens(recipe);
  if (parsed.length > 8) throw new Error('Apply at most eight operators per recipe.');
  for (const t of parsed) {
    if (!allowed.has(t.op)) throw new Error(`Unknown operator “${t.op}”. Choose an entry from the dropdown.`);
    if (t.op === 'u' && t.args[0] !== undefined && (!Number.isInteger(t.args[0]) || t.args[0] < 1 || t.args[0] > 8))
      throw new Error('Triangular subdivision frequency must be an integer from 1 to 8.');
    if (['C', 'S', 'A'].includes(t.op) && t.args[0] !== undefined && (!Number.isInteger(t.args[0]) || t.args[0] < 0 || t.args[0] > 48))
      throw new Error('Use at most 48 geometry-adjustment iterations.');
  }
  return parsed.reverse().map(t => t.text);
}
