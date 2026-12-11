/** Artistic diameter multiplier only. Never feed it into astronomical eclipse calculations. */
export const DEFAULT_MOON_SIZE = 7;
export const MOON_SIZE_STORAGE_KEY = "awl.flying-world.moon-size";
export function normalizeMoonSize(value: number): number {
  return Number.isFinite(value) ? Math.max(1, Math.min(16, value)) : DEFAULT_MOON_SIZE;
}
export function sliderToMoonSize(percent: number): number {
  return normalizeMoonSize(16 ** (Math.max(0, Math.min(100, percent)) / 100));
}
export function moonSizeToSlider(size: number): number {
  return Math.log(normalizeMoonSize(size)) / Math.log(16) * 100;
}
export function moonRadiusDeg(astronomicalRadius: number, size: number): number {
  return astronomicalRadius * normalizeMoonSize(size);
}
export function readMoonSize(): number {
  try {
    const saved = localStorage.getItem(MOON_SIZE_STORAGE_KEY);
    return saved === null ? DEFAULT_MOON_SIZE : normalizeMoonSize(Number(saved));
  } catch { return DEFAULT_MOON_SIZE; }
}
export function saveMoonSize(size: number): boolean {
  try { localStorage.setItem(MOON_SIZE_STORAGE_KEY, String(normalizeMoonSize(size))); return true; }
  catch { return false; }
}
