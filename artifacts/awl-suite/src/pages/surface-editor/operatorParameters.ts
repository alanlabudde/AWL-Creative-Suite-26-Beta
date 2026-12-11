export interface OperatorSlider {
  key: string;
  label: string;
  min: number;
  max: number;
  step: number;
  initial: number;
}

export interface AdjustableOperator {
  label: string;
  faceSelection: boolean;
  hint: string;
  sliders: readonly OperatorSlider[];
}

const height = (key: string, label: string, initial: number): OperatorSlider => ({
  key, label, min: -0.6, max: 0.6, step: 0.01, initial,
});
const inset: OperatorSlider = {
  key: 'inset', label: 'Inset amount', min: 0.05, max: 0.95, step: 0.01, initial: 0.5,
};

export const adjustableOperators: Record<string, AdjustableOperator> = {
  k: {
    label: 'Kis', faceSelection: true,
    hint: 'Zero subdivides without raising the face center. Negative height indents. Extreme heights may intersect.',
    sliders: [height('height', 'Kis height', 0.12)],
  },
  c: {
    label: 'Chamfer', faceSelection: false,
    hint: 'Controls the width of the new edge bands in modeling coordinates.',
    sliders: [{ key: 'amount', label: 'Chamfer amount', min: 0.02, max: 1, step: 0.01, initial: 0.45 }],
  },
  t: {
    label: 'Truncate', faceSelection: false,
    hint: 'This engine implements Truncate as Dual → Kis → Dual. Height is measured on the dual, not as a percentage cut.',
    sliders: [{ key: 'height', label: 'Dual Kis height', min: 0, max: 0.6, step: 0.01, initial: 0.1 }],
  },
  n: {
    label: 'Inset', faceSelection: true,
    hint: 'Inset moves face corners toward their centers; offset raises or recesses the smaller faces. Large offsets may intersect.',
    sliders: [inset, height('offset', 'Face offset', -0.18)],
  },
  x: {
    label: 'Extrude', faceSelection: true,
    hint: 'Positive distance pushes outward; negative distance pushes inward. Large distances may intersect.',
    sliders: [height('height', 'Extrusion distance', 0.28)],
  },
  l: {
    label: 'Loft', faceSelection: true,
    hint: 'Creates smaller coplanar faces and connecting borders; this operator does not raise the face.',
    sliders: [inset],
  },
};

export function initialOperatorValues(code: string): Record<string, number> {
  return Object.fromEntries((adjustableOperators[code]?.sliders ?? []).map(slider => [slider.key, slider.initial]));
}

export function adjustableOperatorRecipe(code: string, values: Record<string, number>, faceSides = 0): string {
  const definition = adjustableOperators[code];
  if (!definition) throw new Error(`No adjustable controls for ${code}.`);
  const numbers = Object.fromEntries(definition.sliders.map(slider => {
    const value = values[slider.key];
    if (!Number.isFinite(value)) throw new Error(`Invalid ${slider.label}.`);
    return [slider.key, Number(Math.max(slider.min, Math.min(slider.max, value)).toFixed(4))];
  }));
  if (!Number.isInteger(faceSides) || (faceSides !== 0 && faceSides < 3)) throw new Error('Invalid face selection.');
  switch (code) {
    case 'k': return `k(${faceSides},${numbers.height})`;
    case 'c': return `c(${numbers.amount})`;
    case 't': return `t(0,${numbers.height})`;
    case 'n': return `n(${faceSides},${numbers.inset},${numbers.offset})`;
    case 'x': return `x(${faceSides},${numbers.height})`;
    case 'l': return `l(${faceSides},${numbers.inset})`;
    default: throw new Error(`Unknown operator ${code}.`);
  }
}
