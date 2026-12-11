/**
 * Presentation-only shadow lift, shared by direct and offscreen renderers.
 * This never reads pixels or runs another orbit. Exact black stays black.
 */
export const DETAIL_REVEAL_GLSL = `
uniform float u_detail_reveal;
vec3 _revealDetail(vec3 color) {
  if (u_detail_reveal < 0.5) return color;
  return pow(clamp(color, 0.0, 1.0), vec3(0.45));
}
`;
