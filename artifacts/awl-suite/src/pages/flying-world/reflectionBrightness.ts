export const DEFAULT_REFLECTION_BRIGHTNESS = 8;
export const REFLECTION_BRIGHTNESS_KEY = "awl.flying-world.celestial-reflection-brightness";
export function normalizeReflectionBrightness(value: number): number {
  return Number.isFinite(value) ? Math.max(1, Math.min(20, value)) : DEFAULT_REFLECTION_BRIGHTNESS;
}
export function readReflectionBrightness(): number {
  try {
    const stored = localStorage.getItem(REFLECTION_BRIGHTNESS_KEY);
    return stored === null ? DEFAULT_REFLECTION_BRIGHTNESS : normalizeReflectionBrightness(Number(stored));
  } catch { return DEFAULT_REFLECTION_BRIGHTNESS; }
}
export function saveReflectionBrightness(value: number): boolean {
  try { localStorage.setItem(REFLECTION_BRIGHTNESS_KEY, String(normalizeReflectionBrightness(value))); return true; }
  catch { return false; }
}
export function reflectionBrightnessFromSlider(percent: number): number {
  return normalizeReflectionBrightness(20 ** (Math.max(0, Math.min(100, percent)) / 100));
}
export function reflectionBrightnessToSlider(value: number): number {
  return Math.log(normalizeReflectionBrightness(value)) / Math.log(20) * 100;
}
