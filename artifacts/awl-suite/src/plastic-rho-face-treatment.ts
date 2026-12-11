export type PlasticRhoFaceStyle = {
  enabled: boolean;
  variation: number;
  lineWidth: number;
  lineColor: string;
};

export const DEFAULT_PLASTIC_RHO_FACE_STYLE: PlasticRhoFaceStyle = {
  enabled: true,
  variation: 0.78,
  lineWidth: 0.85,
  lineColor: '#263238',
};

function stableHash(value: string) {
  let hash = 2166136261;
  for (let index = 0; index < value.length; index += 1) {
    hash ^= value.charCodeAt(index);
    hash = Math.imul(hash, 16777619);
  }
  return hash >>> 0;
}

/** A stable, tile-lineage-driven diagonal; it never changes the tile geometry. */
export function plasticRhoDiagonal(id: string): 0 | 1 {
  return (stableHash(`plastic-rho-diagonal:${id}`) & 1) as 0 | 1;
}

function mixHex(first: string, second: string, amount: number) {
  const parse = (color: string) => {
    const clean = color.replace('#', '');
    if (!/^[0-9a-f]{6}$/i.test(clean)) return [128, 128, 128];
    return [0, 2, 4].map(index => Number.parseInt(clean.slice(index, index + 2), 16));
  };
  const start = parse(first);
  const end = parse(second);
  const t = Math.max(0, Math.min(1, amount));
  return `#${start.map((channel, index) => (
    Math.round(channel + (end[index] - channel) * t)
      .toString(16)
      .padStart(2, '0')
  )).join('')}`;
}

/**
 * The first triangular face keeps the tile's family color. The other face
 * blends toward another selected palette color using a stable branch identity.
 */
export function plasticRhoFaceColor(
  id: string,
  faceIndex: number,
  baseColor: string,
  palette: readonly string[],
  variation: number,
) {
  const strength = Math.max(0, Math.min(1, variation));
  if (faceIndex === 0 || strength === 0 || palette.length < 2) return baseColor;

  const anchorSlot = stableHash(`plastic-rho-anchor:${id}`) % palette.length;
  const offset = 1 + (stableHash(`plastic-rho-face:${id}`) % (palette.length - 1));
  const alternate = palette[(anchorSlot + offset) % palette.length];
  return mixHex(baseColor, alternate, strength);
}
