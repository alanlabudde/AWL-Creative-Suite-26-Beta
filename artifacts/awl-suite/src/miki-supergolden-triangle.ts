import type { Point2 } from '@/spectre-geometry';
import type { PolygonTilingFamily } from '@/tiling-family';

/**
 * Miki Imura's supergolden-ratio triangle, from the user's supplied
 * DefinitelyTiled post (Nov. 5, 2026):
 * https://www.facebook.com/groups/tiled/permalink/1115280877783297/
 *
 * The first split is reconstructed from the pictured three-triangle chain.
 * This deliberately exposes only that verified first split: the post image
 * does not specify enough plane-wide matching information to claim a complete
 * recursive tiling.
 */
export const MIKI_SUPERGOLDEN_PSI = 1.465571231876768;

type Complex = readonly [number, number];

const complexAdd = (a: Complex, b: Complex): Complex => [a[0] + b[0], a[1] + b[1]];
const complexSub = (a: Complex, b: Complex): Complex => [a[0] - b[0], a[1] - b[1]];
const complexMul = (a: Complex, b: Complex): Complex => [
  a[0] * b[0] - a[1] * b[1],
  a[0] * b[1] + a[1] * b[0],
];
const complexDiv = (a: Complex, b: Complex): Complex => {
  const denominator = b[0] * b[0] + b[1] * b[1];
  return [
    (a[0] * b[0] + a[1] * b[1]) / denominator,
    (a[1] * b[0] - a[0] * b[1]) / denominator,
  ];
};
const asPoint = ([x, y]: Complex): Point2 => ({ x, y });
const asComplex = ({ x, y }: Point2): Complex => [x, y];

// The two non-real roots are conjugates; this is the root with Im(alpha) < 0.
const alpha: Complex = [
  (1 - MIKI_SUPERGOLDEN_PSI) / 2,
  -Math.sqrt(1 / MIKI_SUPERGOLDEN_PSI - ((1 - MIKI_SUPERGOLDEN_PSI) / 2) ** 2),
];
const alphaSquared = complexMul(alpha, alpha);
const alphaFourth = complexMul(alphaSquared, alphaSquared);
// Keep the post's visual vertex order: alpha² at left, 1 at the upper/right
// corner, and alpha⁴ at the lower corner.
const rootTriangle: readonly Complex[] = [alphaSquared, [1, 0], alphaFourth];
const childScales = [
  MIKI_SUPERGOLDEN_PSI ** -1,
  MIKI_SUPERGOLDEN_PSI ** -1.5,
  MIKI_SUPERGOLDEN_PSI ** -2,
] as const;

function applySimilarityFromTwoPoints(
  sourceA: Complex,
  targetA: Complex,
  sourceB: Complex,
  targetB: Complex,
  reflected = false,
) {
  const sourceVector = complexSub(sourceB, sourceA);
  const multiplier = complexDiv(
    complexSub(targetB, targetA),
    reflected ? [sourceVector[0], -sourceVector[1]] : sourceVector,
  );
  return (point: Complex): Complex =>
    complexAdd(
      targetA,
      complexMul(multiplier, reflected
        ? [point[0] - sourceA[0], -(point[1] - sourceA[1])]
        : complexSub(point, sourceA)),
    );
}

/**
 * Place the large, middle, and small copies in the source diagram's chain.
 * The two shared sides have equal lengths by the stated psi powers.
 */
function createFirstSplit() {
  const [a, b, c] = rootTriangle;
  const largeScale = childScales[0];
  const large = (point: Complex): Complex =>
    complexMul([largeScale, 0], complexSub(point, a));
  const largeVertices = rootTriangle.map(large);

  // Match the seam endpoints as drawn: large C ↔ middle A and large B ↔ middle C.
  // The mirrored similarity puts the middle triangle on the adjacent side.
  const middle = applySimilarityFromTwoPoints(
    c, largeVertices[1],
    a, largeVertices[2],
    true,
  );
  const middleVertices = rootTriangle.map(middle);

  // Continue the chain: middle B ↔ small A and middle C ↔ small C.
  const small = applySimilarityFromTwoPoints(
    a, middleVertices[1],
    c, middleVertices[2],
    true,
  );
  const smallVertices = rootTriangle.map(small);

  return [largeVertices, middleVertices, smallVertices] as const;
}

const firstSplit = createFirstSplit();

function signedArea(vertices: readonly Complex[]) {
  return vertices.reduce((sum, point, index) => {
    const next = vertices[(index + 1) % vertices.length];
    return sum + point[0] * next[1] - next[0] * point[1];
  }, 0) / 2;
}

function area(vertices: readonly Complex[]) {
  return Math.abs(signedArea(vertices));
}

function center(vertices: readonly Complex[]): Point2 {
  return vertices.reduce(
    (sum, point) => ({ x: sum.x + point[0] / vertices.length, y: sum.y + point[1] / vertices.length }),
    { x: 0, y: 0 },
  );
}

function orientation(vertices: readonly Complex[]) {
  return Math.atan2(vertices[1][1] - vertices[0][1], vertices[1][0] - vertices[0][0]);
}

function intersectionArea(subject: readonly Complex[], clip: readonly Complex[]) {
  let output = [...subject];
  const clipOrientation = Math.sign(signedArea(clip));
  for (let index = 0; index < clip.length && output.length; index += 1) {
    const edgeA = clip[index];
    const edgeB = clip[(index + 1) % clip.length];
    const isInside = (point: Complex) => clipOrientation * (
      (edgeB[0] - edgeA[0]) * (point[1] - edgeA[1])
      - (edgeB[1] - edgeA[1]) * (point[0] - edgeA[0])
    ) >= -1e-10;
    const intersection = (from: Complex, to: Complex): Complex => {
      const ray = complexSub(to, from);
      const edge = complexSub(edgeB, edgeA);
      const denominator = ray[0] * edge[1] - ray[1] * edge[0];
      if (Math.abs(denominator) < 1e-12) return to;
      const offset = complexSub(edgeA, from);
      const t = (offset[0] * edge[1] - offset[1] * edge[0]) / denominator;
      return [from[0] + t * ray[0], from[1] + t * ray[1]];
    };

    const input = output;
    output = [];
    let previous = input[input.length - 1];
    for (const current of input) {
      const currentInside = isInside(current);
      const previousInside = isInside(previous);
      if (currentInside) {
        if (!previousInside) output.push(intersection(previous, current));
        output.push(current);
      } else if (previousInside) {
        output.push(intersection(previous, current));
      }
      previous = current;
    }
  }
  return output.length >= 3 ? area(output) : 0;
}

function hasMatchingEdge(first: readonly Complex[], second: readonly Complex[], tolerance = 1e-9) {
  return first.some((a, index) => {
    const b = first[(index + 1) % first.length];
    return second.some((c, otherIndex) => {
      const d = second[(otherIndex + 1) % second.length];
      const distance = (p: Complex, q: Complex) => Math.hypot(p[0] - q[0], p[1] - q[1]);
      return (
        (distance(a, d) < tolerance && distance(b, c) < tolerance)
        || (distance(a, c) < tolerance && distance(b, d) < tolerance)
      );
    });
  });
}

export type MikiSupergoldenTriangleTile = {
  id: string;
  kind: 'supergolden-large' | 'supergolden-middle' | 'supergolden-small';
  vertices: readonly Point2[];
  center: Point2;
  orientation: number;
  generation: 1;
};

export const MIKI_SUPERGOLDEN_TRIANGLE_VIEW_BOUNDS = (() => {
  const points = firstSplit.flat().map(asPoint);
  const minX = Math.min(...points.map(point => point.x));
  const maxX = Math.max(...points.map(point => point.x));
  const minY = Math.min(...points.map(point => point.y));
  const maxY = Math.max(...points.map(point => point.y));
  const xPadding = (maxX - minX) * 0.06;
  const yPadding = (maxY - minY) * 0.06;
  return {
    minX: minX - xPadding,
    maxX: maxX + xPadding,
    minY: minY - yPadding,
    maxY: maxY + yPadding,
  };
})();

export function createMikiSupergoldenTrianglePatch(_level = 1): MikiSupergoldenTriangleTile[] {
  const kinds = ['supergolden-large', 'supergolden-middle', 'supergolden-small'] as const;
  return firstSplit.map((vertices, index) => {
    const points = vertices.map(asPoint);
    return {
      id: `miki-supergolden.${index}`,
      kind: kinds[index],
      vertices: points,
      center: center(vertices),
      orientation: orientation(vertices),
      generation: 1,
    };
  });
}

export const mikiSupergoldenTriangle: PolygonTilingFamily<MikiSupergoldenTriangleTile> = {
  id: 'miki-supergolden-triangle-first-split',
  name: 'Miki Imura supergolden triangle · first split',
  symmetryOrder: 1,
  kindLabels: {
    'supergolden-large': 'Supergolden triangle · large',
    'supergolden-middle': 'Supergolden triangle · middle',
    'supergolden-small': 'Supergolden triangle · small',
  },
  createPatch: createMikiSupergoldenTrianglePatch,
};

export function validateMikiSupergoldenTriangleSplit() {
  const parentArea = area(rootTriangle);
  const childArea = firstSplit.reduce((sum, child) => sum + area(child), 0);
  const measuredScales = firstSplit.map(child => {
    const childSides = child.map((point, index) =>
      Math.hypot(
        child[(index + 1) % child.length][0] - point[0],
        child[(index + 1) % child.length][1] - point[1],
      ),
    );
    const rootSides = rootTriangle.map((point, index) =>
      Math.hypot(
        rootTriangle[(index + 1) % rootTriangle.length][0] - point[0],
        rootTriangle[(index + 1) % rootTriangle.length][1] - point[1],
      ),
    );
    return Math.min(...childSides) / Math.min(...rootSides);
  });
  const scaleFactorsMatch = measuredScales.every(
    (scale, index) => Math.abs(scale - childScales[index]) < 1e-8,
  );
  const overlaps = firstSplit.some((child, index) =>
    firstSplit.slice(index + 1).some(other => intersectionArea(child, other) > 1e-9),
  );
  const seamsMatch = hasMatchingEdge(firstSplit[0], firstSplit[1])
    && hasMatchingEdge(firstSplit[1], firstSplit[2]);
  const areaConserved = Math.abs(parentArea - childArea) < 1e-9;
  return {
    ok: scaleFactorsMatch && seamsMatch && !overlaps && areaConserved,
    parentArea,
    childArea,
    scaleFactorsMatch,
    seamsMatch,
    overlaps,
    areaConserved,
    psi: MIKI_SUPERGOLDEN_PSI,
  };
}
