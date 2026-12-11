/** Preserve the original footprint control and old scene appearance. Extra
 * allowance only shrinks the invisible collider in explicitly enabled Fuzzy
 * Packing; it never changes the artwork size or weakens strict-mode collisions.
 */
export function fuzzyCollisionScale(settings: {
  allowVisualOverlap: boolean;
  collisionFootprint: number;
  fuzzyOverlapAllowance?: number;
}) {
  if (!settings.allowVisualOverlap) return 1;
  const footprint = Math.max(5, Math.min(100, settings.collisionFootprint)) / 100;
  const allowance = Math.max(0, Math.min(400, settings.fuzzyOverlapAllowance ?? 0));
  return footprint / (1 + allowance / 100);
}
