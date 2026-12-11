import * as THREE from "three";

export type FlightBlurPrecision = "half-float" | "srgb8";

/** Check renderability, not just texture support; older mobile GPUs vary here. */
export function getFlightBlurPrecision(renderer: THREE.WebGLRenderer): FlightBlurPrecision {
  if (!renderer.extensions.has("EXT_color_buffer_float")) return "srgb8";
  const previous = renderer.getRenderTarget();
  const probe = createFlightColorTarget(false, "half-float");
  probe.setSize(2, 2);
  try {
    renderer.setRenderTarget(probe);
    const gl = renderer.getContext();
    return gl.checkFramebufferStatus(gl.FRAMEBUFFER) === gl.FRAMEBUFFER_COMPLETE
      ? "half-float" : "srgb8";
  } finally {
    renderer.setRenderTarget(previous);
    probe.dispose();
  }
}

/** Keep scene AND history precise: upgrading only the last pass cannot recover lost shades. */
export function createFlightColorTarget(
  depthBuffer: boolean,
  precision: FlightBlurPrecision,
): THREE.WebGLRenderTarget {
  const target = new THREE.WebGLRenderTarget(1, 1, {
    minFilter: THREE.LinearFilter,
    magFilter: THREE.LinearFilter,
    format: THREE.RGBAFormat,
    type: precision === "half-float" ? THREE.HalfFloatType : THREE.UnsignedByteType,
    // sRGB storage preserves dark shades on the byte fallback. Sampling decodes
    // them to linear light again, so temporal blending still happens in linear light.
    colorSpace: precision === "half-float" ? THREE.LinearSRGBColorSpace : THREE.SRGBColorSpace,
    depthBuffer,
    stencilBuffer: false,
  });
  if (depthBuffer) {
    target.depthTexture = new THREE.DepthTexture(1, 1, THREE.UnsignedIntType);
    target.depthTexture.format = THREE.DepthFormat;
  }
  return target;
}

// Add sub-step, monochrome noise only at FINAL display encoding, never into the
// temporal history. Screen-anchored noise does not shimmer or build up over frames.
export const FLIGHT_SKY_DITHER_GLSL = `
  if (texture2D(tWorldDepth, vUv).x >= 0.999999) {
    float roundingNoise = fract(52.9829189 * fract(dot(gl_FragCoord.xy, vec2(0.06711056, 0.00583715)))) - 0.5;
    gl_FragColor.rgb = clamp(gl_FragColor.rgb + vec3(roundingNoise / 255.0), 0.0, 1.0);
  }
`;
