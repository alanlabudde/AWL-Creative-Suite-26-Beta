import { TETRA_OCTA_HONEYCOMB_RECIPE } from './space-filling';

export const seedGroups = [
  {
    label: 'Platonic solids',
    options: [
      ['T', 'Tetrahedron'],
      ['C', 'Cube'],
      ['O', 'Octahedron'],
      ['I', 'Icosahedron'],
      ['D', 'Dodecahedron'],
    ],
  },
  {
    label: 'Space-filling cells and arrangements',
    options: [
      ['C', 'Cube cell (single solid)'],
      ['P3', 'Triangular prism cell'],
      ['P4', 'Square prism cell'],
      ['P6', 'Hexagonal prism cell'],
      ['daC', 'Rhombic dodecahedron cell'],
      ['tO', 'Truncated octahedron cell'],
      ['J26', 'Gyrobifastigium cell'],
      [TETRA_OCTA_HONEYCOMB_RECIPE, 'Tetrahedron–octahedron honeycomb sample'],
    ],
  },
  {
    label: 'Prisms',
    options: Array.from({ length: 10 }, (_, index) => {
      const sides = index + 3;
      return [`P${sides}`, `${sides}-sided prism`] as const;
    }),
  },
  {
    label: 'Antiprisms',
    options: Array.from({ length: 10 }, (_, index) => {
      const sides = index + 3;
      return [`A${sides}`, `${sides}-sided antiprism`] as const;
    }),
  },
  {
    label: 'Pyramids',
    options: Array.from({ length: 10 }, (_, index) => {
      const sides = index + 3;
      return [`Y${sides}`, `${sides}-sided pyramid`] as const;
    }),
  },
  {
    label: 'Cupolas',
    options: Array.from({ length: 10 }, (_, index) => {
      const sides = index + 3;
      return [`U${sides}`, `${sides}-sided cupola`] as const;
    }),
  },
  {
    label: 'Anticupolas',
    options: Array.from({ length: 10 }, (_, index) => {
      const sides = index + 3;
      return [`V${sides}`, `${sides}-sided anticupola`] as const;
    }),
  },
  {
    label: 'Johnson solids',
    options: Array.from({ length: 92 }, (_, index) => {
      const number = index + 1;
      return [`J${number}`, `Johnson solid J${number}`] as const;
    }),
  },
] as const;

export const singleCellSpaceFillers = new Set(['C', 'P3', 'P4', 'P6', 'daC', 'tO', 'J26']);

export const recipeExamples = [
  {
    label: 'Archimedean & Catalan',
    options: [
      ['CsD', 'Canonical snub dodecahedron'],
      ['CgD', 'Pentagonal hexecontahedron'],
      ['CbD', 'Great rhombicosidodecahedron'],
    ],
  },
  {
    label: 'Geodesic & Goldberg',
    options: [
      ['Cdu3I', 'Goldberg GP(3,0) fullerene'],
      ['Cdu(3,1)I', 'Chiral Goldberg GP(3,1) fullerene'],
      ['Cdu(2,2)I', 'Class II Goldberg sphere'],
    ],
  },
  {
    label: 'Sculptural & hollow',
    options: [
      ['H(0.55,0.12)CbD', 'Hollow bevel-dodecahedron frame'],
      ['n(6,0.35,0.45)cD', 'Hexagonal turret dodecahedron'],
      ['k(5,-0.4)D', 'Star-dimpled dodecahedron'],
      ['n(5,0.35,0.45)n(5,0.4,-0.3)D', 'Stepped pentagonal form'],
    ],
  },
  {
    label: 'Johnson examples',
    options: [
      ['Ck3J91', 'Canonical kis bilunabirotunda'],
      ['CwJ84', 'Canonical whirled snub disphenoid'],
      ['n5qJ72', 'Inset-quinto gyrate rhombicosidodecahedron'],
    ],
  },
] as const;

export const operationGroups = [
  {
    label: 'Core Conway operations',
    options: [
      ['a', 'Ambo'],
      ['d', 'Dual'],
      ['k(0,0.12)', 'ADJ Kis'],
      ['g', 'Gyro'],
      ['p', 'Propellor'],
      ['c(0.45)', 'ADJ Chamfer'],
      ['t', 'ADJ Truncate'],
      ['o', 'Ortho'],
      ['m', 'Meta'],
      ['b', 'Bevel'],
      ['s', 'Snub'],
      ['r', 'Reflect'],
      ['w', 'Whirl'],
    ],
  },
  {
    label: 'Extended operators',
    options: [
      ['n(0,0.48,-0.18)', 'ADJ Inset'],
      ['x(0,0.28)', 'ADJ Extrude'],
      ['l(0,0.5)', 'ADJ Loft'],
      ['P', 'Perspectiva'],
      ['q', 'Quinto'],
      ['u(2,0)', 'Triangular subdivision'],
      ['L', 'Lace'],
      ['I', 'Join lace'],
      ['K', 'Stake'],
      ['H(0.52,0.15)', 'Hollow'],
      ['Z', 'Triangulate'],
      ['C(12,0)', 'Canonicalize · 12 iterations'],
      ['S(24)', 'Symmetrize · 24 iterations'],
      ['A(8)', 'Adjust · 8 iterations'],
    ],
  },
] as const;

export interface PolyhedronLibraryItem {
  recipe: string;
  label: string;
}

export interface PolyhedronLibraryGroup {
  label: string;
  items: PolyhedronLibraryItem[];
}

function dedupeGroup(
  label: string,
  options: readonly (readonly [string, string])[],
  seen: Set<string>,
): PolyhedronLibraryGroup {
  return {
    label,
    items: options.flatMap(([recipe, itemLabel]) => {
      if (seen.has(recipe)) return [];
      seen.add(recipe);
      return [{ recipe, label: itemLabel }];
    }),
  };
}

export function buildPolyhedronLibraryGroups(
  activeRecipe: string,
  activeName: string,
): PolyhedronLibraryGroup[] {
  const seen = new Set<string>();
  const orderedSeedGroups = [
    seedGroups[0],
    ...seedGroups.slice(2),
    seedGroups[7],
    seedGroups[1],
  ];
  const groups = orderedSeedGroups.map(group => dedupeGroup(group.label, group.options, seen));
  groups.push(...recipeExamples.map(group => dedupeGroup(group.label, group.options, seen)));
  groups.push(...operationGroups.map(group => dedupeGroup(
    `${group.label} · applied to cube`,
    group.options.map(([operation, label]) => [`${operation}C`, `${label} · cube`] as const),
    seen,
  )));

  const compactRecipe = activeRecipe.replace(/\s+/g, '');
  if (compactRecipe && !seen.has(compactRecipe)) {
    groups.unshift({
      label: 'Current solid',
      items: [{ recipe: compactRecipe, label: activeName || compactRecipe }],
    });
  }

  return groups.filter(group => group.items.length > 0);
}
