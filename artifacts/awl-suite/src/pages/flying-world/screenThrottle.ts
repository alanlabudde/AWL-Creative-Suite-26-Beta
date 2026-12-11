export const SCREEN_THROTTLE_STEP = 10;
export const ULTRA_NUCLEAR_SPEED_CAPS = [180, 220, 260, 300, 343, 400] as const;
export const MAX_ULTRA_NUCLEAR_LEVEL = ULTRA_NUCLEAR_SPEED_CAPS.length;

const AIRSPEED_PANEL_LEFT = 14;
const AIRSPEED_PANEL_TOP = 48;
const AIRSPEED_PANEL_MAX_WIDTH = 320;
const AIRSPEED_PANEL_MIN_WIDTH = 230;
const AIRSPEED_PANEL_WIDTH_RATIO = 0.38;
const AIRSPEED_PANEL_HEIGHT_RATIO = 112 / 512;

export function isAirspeedControlTap(
  clientX: number,
  clientY: number,
  viewportWidth: number,
): boolean {
  if (![clientX, clientY, viewportWidth].every(Number.isFinite)) return false;
  const panelWidth = Math.min(
    AIRSPEED_PANEL_MAX_WIDTH,
    Math.max(AIRSPEED_PANEL_MIN_WIDTH, viewportWidth * AIRSPEED_PANEL_WIDTH_RATIO),
  );
  const airspeedRowHeight = panelWidth * AIRSPEED_PANEL_HEIGHT_RATIO / 2;
  return clientX >= AIRSPEED_PANEL_LEFT
    && clientX <= AIRSPEED_PANEL_LEFT + panelWidth
    && clientY >= AIRSPEED_PANEL_TOP
    && clientY <= AIRSPEED_PANEL_TOP + airspeedRowHeight;
}

export function getScreenThrottlePercentAtY(clientY: number, viewportHeight: number): number {
  if (!Number.isFinite(clientY)) return 0;
  const height = Number.isFinite(viewportHeight) ? Math.max(1, viewportHeight) : 1;
  const normalizedY = Math.min(1, Math.max(0, clientY / height));
  return 100 * (1 - normalizedY);
}

export function nextScreenThrottleStep(current: number): number {
  const boundedCurrent = Math.min(100, Math.max(0, Number.isFinite(current) ? current : 0));
  return Math.min(
    100,
    (Math.floor(boundedCurrent / SCREEN_THROTTLE_STEP) + 1) * SCREEN_THROTTLE_STEP,
  );
}

export function nextUltraNuclearLevel(current: number): number {
  const boundedCurrent = Math.min(
    MAX_ULTRA_NUCLEAR_LEVEL,
    Math.max(0, Number.isFinite(current) ? Math.floor(current) : 0),
  );
  return Math.min(MAX_ULTRA_NUCLEAR_LEVEL, boundedCurrent + 1);
}

export function getUltraNuclearSpeedCap(level: number): number | null {
  if (!Number.isFinite(level)) return null;
  const index = Math.floor(level) - 1;
  return index < 0
    ? null
    : ULTRA_NUCLEAR_SPEED_CAPS[Math.min(index, ULTRA_NUCLEAR_SPEED_CAPS.length - 1)];
}

export function getUltraNuclearAccelerationMultiplier(level: number): number {
  if (!Number.isFinite(level)) return 1;
  return 1 + Math.min(MAX_ULTRA_NUCLEAR_LEVEL, Math.max(0, Math.floor(level))) * 0.2;
}
