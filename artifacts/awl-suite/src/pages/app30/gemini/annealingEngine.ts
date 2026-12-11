import { Vertex } from './types'; // Assumed relative path for types alignment

/**
 * Proposes a deterministic/stochastic edge-flip mutation along a polygon's perimeter.
 * Flips an intermediate vertex across a shared discrete lattice trajectory.
 */
export function proposeEdgeFlip(verts: Vertex[]): Vertex[] {
  if (verts.length < 3) return verts.map(v => ({ coords: [...v.coords] }));

  // Deep copy vertices to maintain pure function state
  const mutated = verts.map(v => ({ coords: [...v.coords] }));
  
  // Select a random vertex index (excluding boundaries if anchoring is required)
  const targetIdx = Math.floor(Math.random() * mutated.length);
  const prevIdx = (targetIdx - 1 + mutated.length) % mutated.length;
  const nextIdx = (targetIdx + 1) % mutated.length;

  const prev = mutated[prevIdx];
  const curr = mutated[targetIdx];
  const next = mutated[nextIdx];

  // Calculate midpoints and perform a discrete coordinate inversion (edge-flip reflection)
  // Accommodates dynamic array sizes (2D Orthogonal, 3-Axis Axial, or Quadratic pairs)
  for (let i = 0; i < curr.coords.length; i++) {
    mutated[targetIdx].coords[i] = prev.coords[i] + next.coords[i] - curr.coords[i];
  }

  return mutated;
}

/**
 * Standard Boltzmann acceptance probability calculation for Simulated Annealing.
 */
export function acceptanceProbability(currentScore: number, newScore: number, temperature: number): number {
  // If the new shape configuration tiles better (lower frustration score), always accept
  if (newScore < currentScore) {
    return 1.0;
  }
  // If temperature has cooled to absolute zero, do not accept worse configurations
  if (temperature <= 0) {
    return 0.0;
  }
  // Standard thermodynamic Boltzmann distribution equation
  return Math.exp((currentScore - newScore) / temperature);
}

/**
 * Linear/Exponential cooling schedule adjustments.
 */
export function coolTemperature(temp: number, coolingRate: number): number {
  const nextTemp = temp * coolingRate;
  return nextTemp < 0.00001 ? 0 : nextTemp;
}
