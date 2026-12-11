export const CLUMP_FLASH_MS = 250;

function parseHex(color: string) {
  let hex = color.replace(/^#/, "");
  if (/^[\da-f]{3}$/i.test(hex)) hex = hex.split("").map(value => value + value).join("");
  return /^[\da-f]{6}([\da-f]{2})?$/i.test(hex)
    ? { channels: [0, 2, 4].map(index => parseInt(hex.slice(index, index + 2), 16)), alpha: hex.slice(6) }
    : null;
}

function toHex(channels: number[], alpha: string) {
  return `#${channels.map(value => Math.round(value).toString(16).padStart(2, "0")).join("")}${alpha}`;
}

function rotateHue(channels: number[], turn: number) {
  const [r, g, b] = channels.map(value => value / 255);
  const maximum = Math.max(r, g, b), minimum = Math.min(r, g, b), delta = maximum - minimum;
  let hue = 0;
  if (delta) {
    if (maximum === r) hue = ((g - b) / delta) % 6;
    else if (maximum === g) hue = (b - r) / delta + 2;
    else hue = (r - g) / delta + 4;
    hue *= 60;
  }
  const lightness = (maximum + minimum) / 2;
  const saturation = delta ? delta / (1 - Math.abs(2 * lightness - 1)) : 0;
  const shiftedHue = ((hue + turn) % 360 + 360) % 360;
  const chroma = (1 - Math.abs(2 * lightness - 1)) * saturation;
  const section = shiftedHue / 60;
  const x = chroma * (1 - Math.abs(section % 2 - 1));
  const base = lightness - chroma / 2;
  const rgb = section < 1 ? [chroma, x, 0] : section < 2 ? [x, chroma, 0]
    : section < 3 ? [0, chroma, x] : section < 4 ? [0, x, chroma]
      : section < 5 ? [x, 0, chroma] : [chroma, 0, x];
  return rgb.map(value => (value + base) * 255);
}

/** Render-only clump distinction; never rewrites the member's palette color. */
export function clumpColor(
  color: string,
  amount: number,
  inverted = false,
  mode: "hue" | "complement" | "size-shade" = "hue",
  sizeShade = 0.5,
) {
  const parsed = parseHex(color);
  if (!parsed) return color;
  if (inverted) return toHex(parsed.channels.map(value => 255 - value), parsed.alpha);
  const fraction = Math.max(0, Math.min(1, amount));
  if (mode === "hue") return toHex(rotateHue(parsed.channels, fraction * 360), parsed.alpha);
  if (mode === "size-shade") {
    const gray = 220 - Math.max(0, Math.min(1, sizeShade)) * 170;
    return toHex([gray, gray, gray], parsed.alpha);
  }
  return toHex(parsed.channels.map(value => value + (255 - 2 * value) * fraction), parsed.alpha);
}
