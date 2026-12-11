import { parseOperations } from './catalogue';

/** Shared UI/worker explanations; no solid operator is used as a flat fallback. */
export const PLANAR_UNAVAILABLE: Record<string, string> = {
  c: 'Chamfer needs a dedicated boundary-safe planar construction. The solid version expands the drawing, so it is not used in flat mode.',
  w: 'Whirl needs a dedicated planar construction. Its spherical solid placement is not used in flat mode.',
  C: 'Canonicalize adjusts a 3D solid toward a sphere. It is not a flat-drawing operation.',
  S: 'This Symmetrize is the solid-engine adjustment, not a planar symmetry tool. It is not run on a flat drawing.',
  A: 'This Adjust is the solid-engine adjustment. A boundary-preserving planar relaxation has not been implemented.',
};

export type PlanarCapability = 'ready' | 'unchanged' | 'unavailable';
export function planarCapability(code: string): PlanarCapability {
  if (PLANAR_UNAVAILABLE[code]) return 'unavailable';
  if (code === 'x') return 'unchanged';
  return 'ready';
}

export function assessPlanarRecipe(recipe: string): { kind: PlanarCapability | 'invalid'; message: string } | null {
  if (!recipe.trim()) return null;
  try {
    const operations = parseOperations(recipe);
    const unavailable = [...new Set(operations.filter(token => PLANAR_UNAVAILABLE[token[0]]).map(token => token[0]))];
    if (unavailable.length)
      return { kind: 'unavailable', message: `Not available in 2D: ${unavailable.join(', ')}. This recipe will stop without replacing the current result.` };
    const unchanged = [...new Set(operations.filter(token => token[0] === 'x').map(token => token[0]))];
    if (unchanged.length)
      return { kind: 'unchanged', message: 'This recipe includes Extrude (x), which only changes depth and has no visible effect in flat 2D.' };
    return { kind: 'ready', message: `All ${operations.length} steps have 2D constructions and can be combined. Rightmost letter runs first; shape-specific limits may still stop a run.` };
  } catch (error) {
    return { kind: 'invalid', message: error instanceof Error ? error.message : 'This recipe is not valid.' };
  }
}

export function planarOperationNote(code: string): string {
  if (PLANAR_UNAVAILABLE[code]) return `${PLANAR_UNAVAILABLE[code]} Previous drawing is kept.`;
  if (code === 'x') return 'Extrude only changes depth. In flat 2D it leaves the drawing unchanged; no invisible side walls are added.';
  if (code === 'a') return 'Ambo splits edges at their midpoints and builds cells around vertices. Dense crossings can still create many local edges; concave cells are partitioned only if needed for a valid result.';
  if (code === 'k') return 'Kis connects an interior point to every corner. First argument 0 means all face sizes; 3 or more limits it to that exact size. The 3D height argument has no effect in flat 2D.';
  if (code === 'n') return 'Inset stays inside each cell. Face filter and inset amount apply; the depth argument is ignored in flat 2D.';
  if (code === 'H') return 'Flat Hollow removes the inset centers, leaving polygon bands and real holes. Thickness in depth has no effect.';
  if (code === 'd' || code === 's' || code === 't' || code === 'o' || code === 'm' || code === 'b')
    return 'Boundary-safe planar construction. Dual connections route through shared edge midpoints; boundary cells close along the existing outline. No spherical positioning.';
  return 'Local flat placement only. No perspective, spherical projection, automatic zoom or fit-to-frame.';
}
