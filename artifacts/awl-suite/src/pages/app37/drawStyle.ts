/**
 * drawStyle.ts
 * Draw styles, color transformations, and segment style application for the harmonograph.
 */

export type BlendMode =
  | 'source-over' | 'multiply' | 'screen' | 'overlay'
  | 'difference' | 'soft-light' | 'hard-light' | 'color-dodge'
  | 'color-burn' | 'lighter' | 'exclusion';

/** Speed-driven effect: modulates a visual property by pen speed (slow = max effect). */
export type SpeedColorMode = 'off' | 'brightness' | 'saturation' | 'lineWidth' | 'hue';

/** Curvature-driven effect: modulates a visual property by path curvature (high = max effect). */
export type CurvatureMode = 'off' | 'brightness' | 'saturation' | 'lineWidth' | 'hue';

export interface DrawStyle {
  foreground: string;
  background: string;
  blendMode: BlendMode;
  opacity: number;
  lineWidth: number;
  lineCap: CanvasLineCap;

  // Speed effects — driven by pen speed (pixels/t-unit)
  speedColorMode: SpeedColorMode;
  speedMin: number;   // speed at which effect is at minimum (fast end)
  speedMax: number;   // speed at which effect is at maximum (slow end) — values above = clamped

  // Curvature effects — driven by angle change between consecutive segments (radians)
  curvatureMode: CurvatureMode;
  curvatureMin: number;  // curvature (rad) = minimum effect
  curvatureMax: number;  // curvature (rad) = maximum effect

  // Alternating dual-color stroke
  altColorEnabled: boolean;
  altColor: string;          // second stroke color
  altSegmentLength: number;  // canvas pixels per color segment before switching

  // Optional harmonograph velocity-ink layer. Negative widths render as
  // separated dots rather than a continuous stroke.
  velocityInkEnabled?: boolean;
  velocityInkMinWidth?: number;
  velocityInkMaxWidth?: number;
  velocityInkInverse?: boolean;
  velocityInkSpeckles?: number;
}

export const DEFAULT_DRAW_STYLE: DrawStyle = {
  foreground: '#ffffff',
  background: '#000000',
  blendMode: 'source-over',
  opacity: 0.8,
  lineWidth: 1.5,
  lineCap: 'round',
  speedColorMode: 'off',
  speedMin: 0,
  speedMax: 5000,
  curvatureMode: 'off',
  curvatureMin: 0,
  curvatureMax: 1.5,
  altColorEnabled: false,
  altColor: '#ff6040',
  altSegmentLength: 80,
  velocityInkEnabled: false,
  velocityInkMinWidth: 1,
  velocityInkMaxWidth: 6,
  velocityInkInverse: false,
  velocityInkSpeckles: 0,
};

export const MULTIPLY_STYLE: DrawStyle = {
  foreground: '#111111',
  background: '#ffffff',
  blendMode: 'multiply',
  opacity: 0.6,
  lineWidth: 1.2,
  lineCap: 'round',
  speedColorMode: 'off',
  speedMin: 0,
  speedMax: 5000,
  curvatureMode: 'off',
  curvatureMin: 0,
  curvatureMax: 1.5,
  altColorEnabled: false,
  altColor: '#0040ff',
  altSegmentLength: 80,
};

export const SCREEN_STYLE: DrawStyle = {
  foreground: '#00ffff',
  background: '#000000',
  blendMode: 'screen',
  opacity: 0.9,
  lineWidth: 1.5,
  lineCap: 'round',
  speedColorMode: 'brightness',
  speedMin: 0,
  speedMax: 5000,
  curvatureMode: 'off',
  curvatureMin: 0,
  curvatureMax: 1.5,
  altColorEnabled: false,
  altColor: '#ff00ff',
  altSegmentLength: 80,
};

export const DIFFERENCE_STYLE: DrawStyle = {
  foreground: '#ffffff',
  background: '#808080',
  blendMode: 'difference',
  opacity: 1.0,
  lineWidth: 1.5,
  lineCap: 'round',
  speedColorMode: 'saturation',
  speedMin: 0,
  speedMax: 5000,
  curvatureMode: 'off',
  curvatureMin: 0,
  curvatureMax: 1.5,
  altColorEnabled: false,
  altColor: '#ffff00',
  altSegmentLength: 80,
};

/**
 * Parses hex (#rrggbb, #rgb), rgb(r,g,b), and hsl(h,s%,l%) into {h,s,l}.
 * Returns null if unparseable.
 */
export function cssToHsl(color: string): { h: number; s: number; l: number } | null {
  const trimmed = color.trim().toLowerCase();

  if (trimmed.startsWith('#')) {
    let hex = trimmed.slice(1);
    if (hex.length === 3) hex = hex.split('').map(c => c + c).join('');
    if (hex.length !== 6) return null;
    const num = parseInt(hex, 16);
    if (isNaN(num)) return null;
    return rgbToHsl((num >> 16) & 255, (num >> 8) & 255, num & 255);
  }

  const rgbMatch = trimmed.match(/^rgb\(\s*(\d+)\s*,\s*(\d+)\s*,\s*(\d+)\s*\)$/);
  if (rgbMatch) {
    return rgbToHsl(parseInt(rgbMatch[1]), parseInt(rgbMatch[2]), parseInt(rgbMatch[3]));
  }

  const hslMatch = trimmed.match(/^hsl\(\s*([\d.]+)\s*,\s*([\d.]+)%\s*,\s*([\d.]+)%\s*\)$/);
  if (hslMatch) {
    return { h: parseFloat(hslMatch[1]), s: parseFloat(hslMatch[2]), l: parseFloat(hslMatch[3]) };
  }

  return null;
}

function rgbToHsl(r: number, g: number, b: number): { h: number; s: number; l: number } {
  const rn = r / 255, gn = g / 255, bn = b / 255;
  const max = Math.max(rn, gn, bn), min = Math.min(rn, gn, bn);
  let h = 0, s = 0;
  const l = (max + min) / 2;
  if (max !== min) {
    const d = max - min;
    s = l > 0.5 ? d / (2 - max - min) : d / (max + min);
    switch (max) {
      case rn: h = (gn - bn) / d + (gn < bn ? 6 : 0); break;
      case gn: h = (bn - rn) / d + 2; break;
      case bn: h = (rn - gn) / d + 4; break;
    }
    h /= 6;
  }
  return { h: Math.round(h * 360), s: Math.round(s * 100), l: Math.round(l * 100) };
}

/**
 * Applies a single draw-effect pass (speed or curvature) to effectiveLineWidth and effectiveColor.
 * `t` is the normalised [0,1] factor (0 = min-effect end, 1 = max-effect end).
 */
function applyEffectPass(
  mode: SpeedColorMode | CurvatureMode,
  t: number,
  baseLineWidth: number,
  baseForeground: string,
  currentLineWidth: number,
  currentColor: string,
): { lineWidth: number; color: string } {
  if (mode === 'off') return { lineWidth: currentLineWidth, color: currentColor };

  if (mode === 'lineWidth') {
    // t=1 (max effect) → 4× base; t=0 (min effect) → 0.1× base
    return { lineWidth: baseLineWidth * (0.1 + t * 3.9), color: currentColor };
  }

  const hsl = cssToHsl(baseForeground) ?? { h: 0, s: 100, l: 50 };

  if (mode === 'brightness') {
    // t=1 → bright (l=90%), t=0 → dark (l=15%)
    return { lineWidth: currentLineWidth, color: `hsl(${hsl.h}, ${hsl.s}%, ${Math.round(15 + t * 75)}%)` };
  }
  if (mode === 'saturation') {
    // t=1 → vivid (s=100%), t=0 → grey (s=5%)
    return { lineWidth: currentLineWidth, color: `hsl(${hsl.h}, ${Math.round(5 + t * 95)}%, ${hsl.l}%)` };
  }
  if (mode === 'hue') {
    // t=1 (slow/curved) → warm red (hue 0); t=0 (fast/straight) → cool blue (hue 220)
    const hueShifted = Math.round(220 - t * 220);
    return { lineWidth: currentLineWidth, color: `hsl(${hueShifted}, ${hsl.s}%, ${hsl.l}%)` };
  }

  return { lineWidth: currentLineWidth, color: currentColor };
}

/**
 * Sets ctx properties for the current segment based on DrawStyle, speed, and curvature.
 *
 * Speed mapping  (inverted): slow  → high t → max effect (bright / vivid / thick / warm)
 * Curvature mapping (direct): high curvature → high t → max effect
 *
 * Both passes run independently; curvature is applied second so it wins on lineWidth conflicts.
 * Alt-color switching is handled in the calling tick loop — this function only sets strokeStyle
 * when altColorEnabled is false.
 */
export function applySegmentStyle(
  ctx: CanvasRenderingContext2D,
  style: DrawStyle,
  speed: number,
  curvature: number,
): void {
  ctx.globalCompositeOperation = style.blendMode;
  ctx.globalAlpha = style.opacity;
  ctx.lineCap = style.lineCap;

  // ── Speed effect ──
  const speedSpan = style.speedMax - style.speedMin;
  const rawSpeedT = speedSpan === 0 ? 0
    : Math.max(0, Math.min(1, (speed - style.speedMin) / speedSpan));
  const speedT = 1 - rawSpeedT; // invert: slow speed → t=1 → max effect

  // ── Curvature effect ──
  const curvSpan = style.curvatureMax - style.curvatureMin;
  const curvT = curvSpan === 0 ? 0
    : Math.max(0, Math.min(1, (curvature - style.curvatureMin) / curvSpan));
  // curvature is direct: high curvature → t=1 → max effect (no inversion needed)

  let lw = style.lineWidth;
  let col = style.altColorEnabled ? ctx.strokeStyle as string : style.foreground;

  // Apply speed pass first, then curvature on top (curvature wins on conflicts)
  ({ lineWidth: lw, color: col } = applyEffectPass(
    style.speedColorMode, speedT, style.lineWidth, style.foreground, lw, col
  ));

  if (style.curvatureMode === 'lineWidth') {
    // Inverted lineWidth: high curvature (sharp turn) → thin line (blob suppression).
    // lw × (1 - curvT×0.9): straight (curvT=0) → 100% width; max curvature (curvT=1) → 10% width.
    lw = lw * (1 - curvT * 0.9);
  } else {
    ({ lineWidth: lw, color: col } = applyEffectPass(
      style.curvatureMode, curvT, style.lineWidth, style.foreground, lw, col
    ));
  }

  ctx.lineWidth = lw;
  // Only set strokeStyle here when alt-color is off; alt-color tick sets it directly.
  if (!style.altColorEnabled) {
    ctx.strokeStyle = col;
  }
}
