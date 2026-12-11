export type SpliceSymbol = 'F' | 'G';
/** F/G references remain live; numeric steps select an independent operation. */
export type SpliceStep = SpliceSymbol | number;
export interface SpliceSettings {
  enabled: boolean;
  formulaF: number;
  formulaG: number;
  steps: SpliceStep[];
}

export const MAX_SPLICE_STEPS = 8;
export const MIN_SPLICE_STEPS = 2;

export function createDefaultSplice(): SpliceSettings {
  return { enabled: false, formulaF: 0, formulaG: 4, steps: ['F', 'G'] };
}

/** Old presets deliberately disable SPLICE rather than inherit a newer recipe. */
export function normalizeSplice(value: unknown, allowedFormulas: readonly number[]): SpliceSettings {
  const fallback = createDefaultSplice();
  if (!value || typeof value !== 'object') return fallback;
  const input = value as Partial<SpliceSettings>;
  const formulaF = typeof input.formulaF === 'number' && allowedFormulas.includes(input.formulaF)
    ? input.formulaF : fallback.formulaF;
  const formulaG = typeof input.formulaG === 'number' && allowedFormulas.includes(input.formulaG)
    ? input.formulaG : fallback.formulaG;
  const steps = Array.isArray(input.steps)
    ? input.steps.filter((step): step is SpliceStep =>
      step === 'F' || step === 'G' || (typeof step === 'number' && allowedFormulas.includes(step)),
    ).slice(0, MAX_SPLICE_STEPS)
    : [];
  return {
    enabled: input.enabled === true,
    formulaF, formulaG,
    steps: steps.length >= MIN_SPLICE_STEPS ? steps : fallback.steps,
  };
}

export function moveSpliceStep(steps: SpliceStep[], index: number, direction: -1 | 1): SpliceStep[] {
  const target = index + direction;
  if (index < 0 || index >= steps.length || target < 0 || target >= steps.length) return steps;
  const reordered = [...steps];
  [reordered[index], reordered[target]] = [reordered[target], reordered[index]];
  return reordered;
}

export function resolveSpliceStep(settings: SpliceSettings, step: SpliceStep): number {
  return typeof step === 'number' ? step : step === 'F' ? settings.formulaF : settings.formulaG;
}

/** Compile once per edit, never allocate arrays inside the animation loop. */
export function compileSpliceSteps(settings: SpliceSettings): Int32Array {
  const result = new Int32Array(MAX_SPLICE_STEPS);
  settings.steps.forEach((step, index) => {
    if (index < MAX_SPLICE_STEPS) result[index] = resolveSpliceStep(settings, step);
  });
  return result;
}

// WebGL 1 / iPad: constant uniform-array accesses, not dynamic indexing.
export const SPLICE_GLSL = `
uniform float u_splice_active;
uniform int u_splice_length;
uniform int u_splice_steps[8];
int spliceFormula(int iteration) {
  int size = u_splice_length < 2 ? 2 : u_splice_length;
  int step = iteration - (iteration / size) * size;
  if (step == 1) return u_splice_steps[1];
  if (step == 2) return u_splice_steps[2];
  if (step == 3) return u_splice_steps[3];
  if (step == 4) return u_splice_steps[4];
  if (step == 5) return u_splice_steps[5];
  if (step == 6) return u_splice_steps[6];
  if (step == 7) return u_splice_steps[7];
  return u_splice_steps[0];
}
`;
