import type { Vertex } from '../app26/engine/types';

export function perimeterVariance(verts: Vertex[]): number {
  const n = verts.length;
  if (n < 2) return 0;
  let total = 0;
  const lengths: number[] = [];
  for (let i = 0; i < n; i++) {
    const a = verts[i], b = verts[(i + 1) % n];
    const len = Math.hypot(b.x - a.x, b.y - a.y);
    lengths.push(len);
    total += len;
  }
  const mean = total / n;
  return lengths.reduce((sum, l) => sum + (l - mean) ** 2, 0) / n;
}

/**
 * Propose a bounded random-walk perturbation on one vertex.
 * maxStep controls how far a vertex can move in one step.
 * Keeping this bounded is essential — the old mirror-flip (`prev + next - verts[i]`)
 * is unbounded and causes shapes to fly off-screen at high temperatures.
 */
export function proposeEdgeFlip(verts: Vertex[], maxStep = 12): Vertex[] {
  const n = verts.length;
  if (n < 3) return verts.map(v => ({ ...v }));
  const result = verts.map(v => ({ ...v }));
  const i = Math.floor(Math.random() * n);
  const angle = Math.random() * Math.PI * 2;
  const dist = Math.random() * maxStep;
  result[i] = {
    x: verts[i].x + Math.cos(angle) * dist,
    y: verts[i].y + Math.sin(angle) * dist,
  };
  return result;
}

export function acceptanceProbability(
  currentScore: number,
  newScore: number,
  temperature: number,
): number {
  if (newScore < currentScore) return 1.0;
  if (temperature <= 0) return 0.0;
  return Math.exp((currentScore - newScore) / temperature);
}

export function coolTemperature(temp: number, coolingRate: number): number {
  const next = temp * coolingRate;
  return next < 0.00001 ? 0 : next;
}
