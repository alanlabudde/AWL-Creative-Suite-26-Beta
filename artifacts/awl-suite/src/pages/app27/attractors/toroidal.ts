/**
 * Flat-Torus Standard Map (Chirikov) — nodal-resonance variant
 *
 * State lives on the flat square torus T² = [0,1) × [0,1).
 *   θ (theta) maps to screen-x
 *   p (momentum) maps to screen-y
 *
 * Trajectories wrap at the edges: leaving the right reappears from the left,
 * leaving the bottom reappears from the top — exactly like Asteroids / Pac-Man.
 *
 * The forcing term  sin(2π · freq · θ)  creates `freq` resonant islands (nodal
 * basins) spaced evenly along θ.  At low K the islands dominate; as K rises a
 * chaotic sea grows around them; at high K the system is nearly fully chaotic.
 *
 * Standard map equations (Chirikov 1969, normalised to [0,1)):
 *   p' = (p + (K / 2π) · sin(2π · freq · θ)) mod 1
 *   θ' = (θ + p') mod 1
 */

export const N_SEEDS = 9;

/**
 * Initialise 9 seed positions spread near the `freq` resonant islands.
 * Using slightly off-centre starting positions so seeds diverge immediately.
 */
export function initFlatTorus(freq: number): Float32Array {
  const pts = new Float32Array(N_SEEDS * 2);
  const f   = Math.max(1, freq);
  for (let i = 0; i < N_SEEDS; i++) {
    pts[i * 2]     = ((i + 0.15) / f + 1) % 1;   // near island i in θ
    pts[i * 2 + 1] = 0.40 + (i % 3) * 0.07;       // slight p stagger
  }
  return pts;
}

/**
 * Advance all N_SEEDS by one step of the standard map, in place.
 */
export function stepFlatTorus(pts: Float32Array, K: number, freq: number): void {
  const kn = K / (2 * Math.PI);
  const tw = 2 * Math.PI * freq;
  for (let i = 0; i < N_SEEDS; i++) {
    const base  = i * 2;
    const theta = pts[base];
    let   p     = pts[base + 1];
    p           = ((p + kn * Math.sin(tw * theta)) % 1 + 1) % 1;
    pts[base]     = ((theta + p) % 1 + 1) % 1;
    pts[base + 1] = p;
  }
}
