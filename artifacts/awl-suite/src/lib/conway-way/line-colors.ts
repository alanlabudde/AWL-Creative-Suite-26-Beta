/** Equal contributions from distinct line colors, averaged in linear-light RGB. */
export function mixLineColors(colors: Iterable<string>): string {
  const unique = [...new Set([...colors].map(c => c.toLowerCase()))];
  if (!unique.length) return '#94a3b8'; // Frame-only corner, no source line.
  if (unique.length === 1) return unique[0];
  const linear = (c: number) => c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
  const srgb = (c: number) => c <= 0.0031308 ? c * 12.92 : 1.055 * c ** (1 / 2.4) - 0.055;
  const channels = [0, 2, 4].map(offset => {
    const average = unique.reduce((sum, color) =>
      sum + linear(parseInt(color.slice(offset + 1, offset + 3), 16) / 255), 0) / unique.length;
    return Math.round(srgb(average) * 255).toString(16).padStart(2, '0');
  });
  return `#${channels.join('')}`;
}
