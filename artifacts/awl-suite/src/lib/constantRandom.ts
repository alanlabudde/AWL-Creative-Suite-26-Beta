// Seeded random number generator based on mathematical constants
// Creates pseudo-random sequences from PI, E, and golden ratio

export const CONSTANTS = {
  PI: Math.PI,
  E: Math.E,
  GOLDEN_RATIO: (1 + Math.sqrt(5)) / 2, // φ (phi)
  GLAISHER_KINKELIN: 1.2824271291006226, // G (Glaisher-Kinkelin constant)
  FEIGENBAUM: 4.66920160910299067, // δ (Feigenbaum constant)
  EULER_MASCHERONI: 0.5772156649015329, // γ (Euler-Mascheroni constant)
  CATALAN: 0.9159655941772190, // C (Catalan's constant)
  TAU: Math.PI * 2, // τ (tau, the complete cycle)
  SQRT_2: Math.sqrt(2), // √2 (Pythagorean constant)
  TRIBONACCI: 1.83928675521416113255, // Tribonacci constant
} as const;

export type ConstantType = keyof typeof CONSTANTS;

/**
 * Simple seeded PRNG using sine-based hashing
 * Produces deterministic but pseudo-random sequences from a seed
 */
class SeededRandom {
  private seed: number;

  constructor(seed: number) {
    this.seed = seed;
  }

  /**
   * Returns next random number between 0 and 1
   * Uses sine function for good distribution
   */
  next(): number {
    this.seed = (this.seed * 9301 + 49297) % 233280;
    return Math.sin(this.seed) * 10000 - Math.floor(Math.sin(this.seed) * 10000);
  }

  /**
   * Returns random number in range [min, max)
   */
  range(min: number, max: number): number {
    return min + this.next() * (max - min);
  }
}

/**
 * Create a seeded random generator from a mathematical constant
 * Position determines where in the constant's digits to start
 */
export function createConstantRandom(
  constant: ConstantType,
  position: number = 0
): SeededRandom {
  const value = CONSTANTS[constant];
  const fractionalPart = value - Math.floor(value);
  const seed = Math.floor((fractionalPart + position * 0.1) * 233280);
  return new SeededRandom(seed);
}

/**
 * Get a constant-based random value
 * Useful for one-off random generation
 */
export function getConstantRandom(
  constant: ConstantType,
  min: number = 0,
  max: number = 1,
  position: number = 0
): number {
  const rng = createConstantRandom(constant, position);
  return rng.range(min, max);
}

/**
 * Create a rotating constant random generator
 * Cycles through different positions in the constant for variety
 */
export function createRotatingConstantRandom(constant: ConstantType) {
  let position = 0;

  return {
    next(min: number = 0, max: number = 1): number {
      const rng = createConstantRandom(constant, position);
      position = (position + 1) % 1000;
      return rng.range(min, max);
    },
    reset(): void {
      position = 0;
    },
  };
}

// Export singleton generators for each constant
export const piRandom = createRotatingConstantRandom('PI');
export const eRandom = createRotatingConstantRandom('E');
export const goldenRatioRandom = createRotatingConstantRandom('GOLDEN_RATIO');
export const glaisherRandom = createRotatingConstantRandom('GLAISHER_KINKELIN');
export const feigenbaumRandom = createRotatingConstantRandom('FEIGENBAUM');
export const eulerMascheroniRandom = createRotatingConstantRandom('EULER_MASCHERONI');
export const catalanRandom = createRotatingConstantRandom('CATALAN');

// Select active constant random generator
let activeConstant: ConstantType | null = null;

export function setActiveConstant(constant: ConstantType | null) {
  activeConstant = constant;
  if (activeConstant) {
    piRandom.reset();
    eRandom.reset();
    goldenRatioRandom.reset();
    glaisherRandom.reset();
    feigenbaumRandom.reset();
    eulerMascheroniRandom.reset();
    catalanRandom.reset();
  }
}

export function getActiveConstant(): ConstantType | null {
  return activeConstant;
}

/**
 * Get random value from active constant, or fall back to Math.random()
 */
export function getRandomValue(min: number = 0, max: number = 1): number {
  if (!activeConstant) {
    return min + Math.random() * (max - min);
  }

  const generatorMap: { [key in ConstantType]: ReturnType<typeof createRotatingConstantRandom> } = {
    'PI': piRandom,
    'E': eRandom,
    'GOLDEN_RATIO': goldenRatioRandom,
    'GLAISHER_KINKELIN': glaisherRandom,
    'FEIGENBAUM': feigenbaumRandom,
    'EULER_MASCHERONI': eulerMascheroniRandom,
    'CATALAN': catalanRandom,
  };

  const generator = generatorMap[activeConstant];
  return generator.next(min, max);
}
