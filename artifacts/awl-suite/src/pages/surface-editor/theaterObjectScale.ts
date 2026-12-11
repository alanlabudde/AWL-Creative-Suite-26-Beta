export const THEATER_OBJECT_SCALE_MIN_PERCENT = 10;
export const THEATER_OBJECT_SCALE_MAX_PERCENT = 5000;
export const THEATER_OBJECT_SCALE_SLIDER_STEPS = 1000;

export function clampTheaterObjectScale(percent: number): number {
  if (!Number.isFinite(percent)) return THEATER_OBJECT_SCALE_MIN_PERCENT;
  return Math.max(
    THEATER_OBJECT_SCALE_MIN_PERCENT,
    Math.min(THEATER_OBJECT_SCALE_MAX_PERCENT, percent),
  );
}

export function theaterScaleToSliderValue(percent: number): number {
  const safePercent = clampTheaterObjectScale(percent);
  const logRange = Math.log(THEATER_OBJECT_SCALE_MAX_PERCENT / THEATER_OBJECT_SCALE_MIN_PERCENT);
  return Math.round(
    Math.log(safePercent / THEATER_OBJECT_SCALE_MIN_PERCENT) / logRange
    * THEATER_OBJECT_SCALE_SLIDER_STEPS,
  );
}

export function theaterScaleFromSliderValue(sliderValue: number): number {
  const normalized = Math.max(
    0,
    Math.min(THEATER_OBJECT_SCALE_SLIDER_STEPS, sliderValue),
  ) / THEATER_OBJECT_SCALE_SLIDER_STEPS;
  const scale = THEATER_OBJECT_SCALE_MIN_PERCENT
    * Math.pow(THEATER_OBJECT_SCALE_MAX_PERCENT / THEATER_OBJECT_SCALE_MIN_PERCENT, normalized);
  return Math.round(scale);
}
