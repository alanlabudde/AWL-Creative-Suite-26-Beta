/**
 * Cosine interpolation of the accelerated Collatz map:
 * C(z) = (1 + 4z - (1 + 2z) cos(πz)) / 4.
 *
 * On integers, even n maps to n/2 and odd n maps to (3n+1)/2.
 * The shader uses its existing bounded complex-cosine helper to avoid
 * hyperbolic overflow far outside the normal view.
 */
export function collatzCosineExtension(re: number, im: number): { re: number; im: number } {
  const angleRe = Math.PI * re;
  const angleIm = Math.PI * im;
  const cosineRe = Math.cos(angleRe) * Math.cosh(angleIm);
  const cosineIm = -Math.sin(angleRe) * Math.sinh(angleIm);

  const factorRe = 1 + 2 * re;
  const factorIm = 2 * im;
  const productRe = factorRe * cosineRe - factorIm * cosineIm;
  const productIm = factorRe * cosineIm + factorIm * cosineRe;

  return {
    re: (1 + 4 * re - productRe) / 4,
    im: (4 * im - productIm) / 4,
  };
}
