import { Vertex, Placement } from './types';
import * as gridFactory from './gridFactory';

export interface Prototile {
  id: number;
  vertices: Vertex[];
  label: string;
}

// Internal state holding the active N-tile catalog array
let activeCatalog: Prototile[] = [];

/**
 * Pre-defined baseline asset presets for physical calibration checks
 */
const PRESETS: Record<string, Vertex[][]> = {
  sphinx: [
    [
      { coords: [0, 0, 0] }, { coords: [2, 0, -2] }, { coords: [3, -1, -2] },
      { coords: [2, -2, 0] }, { coords: [1, -1, 0] }, { coords: [0, -1, 1] }
    ]
  ],
  tromino: [
    [
      { coords: [0, 0] }, { coords: [2, 0] }, { coords: [2, 1] },
      { coords: [1, 1] }, { coords: [1, 2] }, { coords: [0, 2] }
    ]
  ],
  penrose: [
    // Thin Rhombus (ID 0)
    [
      { coords: [0, 0] }, { coords: [1, 0] }, { coords: [1, 1] }, { coords: [0, 1] }
    ],
    // Thick Rhombus (ID 1)
    [
      { coords: [0, 0] }, { coords: [1, 0] }, { coords: [2, -1] }, { coords: [1, -1] }
    ]
  ],
  beenker: [
    // Square (ID 0)
    [
      { coords: [0, 0] }, { coords: [1, 0] }, { coords: [1, 1] }, { coords: [0, 1] }
    ],
    // 45-degree Rhombus (ID 1)
    [
      { coords: [0, 0] }, { coords: [1, 0] }, { coords: [2, 1] }, { coords: [1, 1] }
    ]
  ]
};

/**
 * Initializes and updates the active prototile list using structural presets
 */
export function loadCatalogPreset(presetKey: string): void {
  const shapes = PRESETS[presetKey];
  if (!shapes) {
    throw new Error(`Requested geometric preset key "${presetKey}" does not exist.`);
  }

  activeCatalog = shapes.map((shape, index) => ({
    id: index,
    vertices: shape.map(v => ({ coords: [...v.coords] })),
    label: `${presetKey}_tile_${index}`
  }));
}

/**
 * Returns the currently active prototile list array
 */
export function getActivePrototiles(): Prototile[] {
  return activeCatalog;
}

/**
 * Dynamic factory router. Takes an abstract lattice identifier string and returns 
 * the corresponding concentric ring generation routine signature from gridFactory.
 */
export function getRingGenerator(latticeId: string): (center: Vertex, scale: number) => Placement[] {
  switch (latticeId.toLowerCase()) {
    case 'triangular':
    case 'hexagonal':
      return gridFactory.getTriangularRing;
    case 'square':
    case 'orthogonal':
      return gridFactory.getSquareRing;
    case 'golden':
    case 'phi':
      return gridFactory.getGoldenRing;
    case 'silver':
    case 'delta_s':
      return gridFactory.getSilverRing;
    case 'bronze':
    case 'delta_b':
      return gridFactory.getBronzeRing;
    default:
      throw new Error(`Unmapped or unsupported lattice identifier path verified: ${latticeId}`);
  }
}
