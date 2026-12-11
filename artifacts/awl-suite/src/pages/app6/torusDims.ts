/**
 * Toroidal period. A number keeps the original square behaviour; an object
 * gives independent horizontal and vertical periods (e.g. HDTV 16:9).
 */
export type TorusDims = number | { width: number; height: number };
export const periodX = (t: TorusDims): number => typeof t === 'number' ? t : t.width;
export const periodY = (t: TorusDims): number => typeof t === 'number' ? t : t.height;
export const hasPeriod = (t: TorusDims | undefined): t is TorusDims =>
  t !== undefined && periodX(t) > 0 && periodY(t) > 0;
export const wrapMod = (v: number, period: number): number => ((v % period) + period) % period;
