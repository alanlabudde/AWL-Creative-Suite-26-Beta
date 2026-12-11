export interface Vertex {
  coords: number[]; // [q, r, s] for Axial, [x, y] for Square, [a, b] for Quadratic Metallic Means
}

export interface Placement {
  id: number;
  vertices: Vertex[];
  scale: number;
  rotation: number;
}

/**
 * Helper to generate a unique incremental deterministic ID for placements
 */
let placementIdCounter = 0;
function nextId(): number {
  return placementIdCounter++;
}

/**
 * MODULE 1: TRIANGULAR/HEXAGONAL LATTICE
 * Uses 3-axis axial coordinates (q, r, s) where q + r + s = 0.
 * Generates the first concentric ring of 6 adjacent triangle placements around a center.
 */
export function getTriangularRing(center: Vertex, scale: number): Placement[] {
  const q = center.coords[0] || 0;
  const r = center.coords[1] || 0;
  const s = center.coords[2] || 0;

  // The 6 unit vector directions in a triangular lattice space
  const directions = [
    [1, 0, -1], [1, -1, 0], [0, -1, 1],
    [-1, 0, 1], [-1, 1, 0], [0, 1, -1]
  ];

  const placements: Placement[] = [];

  for (let i = 0; i < 6; i++) {
    const dir = directions[i];
    // Scale the displacement offset step
    const dq = dir[0] * scale;
    const dr = dir[1] * scale;
    const ds = dir[2] * scale;

    // Define a 3-vertex elemental sub-triangle placement cluster wrapped around the new center node
    const v1: Vertex = { coords: [q + dq, r + dr, s + ds] };
    const v2: Vertex = { coords: [q + dq + directions[(i + 1) % 6][0] * scale, r + dr + directions[(i + 1) % 6][1] * scale, s + ds + directions[(i + 1) % 6][2] * scale] };
    const v3: Vertex = { coords: [q, r, s] };

    placements.push({
      id: nextId(),
      vertices: [v1, v2, v3],
      scale: scale,
      rotation: i * 60
    });
  }

  return placements;
}

/**
 * MODULE 2: SQUARE/ORTHOGONAL LATTICE
 * Uses standard 2D Cartesian integer coordinates [x, y].
 * Generates a ring of 4 orthogonal adjacent square positions.
 */
export function getSquareRing(center: Vertex, scale: number): Placement[] {
  const x = center.coords[0] || 0;
  const y = center.coords[1] || 0;

  const offsets = [
    [1, 0], [0, 1], [-1, 0], [0, -1]
  ];

  const placements: Placement[] = [];

  for (let i = 0; i < 4; i++) {
    const dx = offsets[i][0] * scale;
    const dy = offsets[i][1] * scale;
    const cx = x + dx;
    const cy = y + dy;

    // Build the 4 component corner vertices of the localized sub-square boundary
    const vertices: Vertex[] = [
      { coords: [cx - scale / 2, cy - scale / 2] },
      { coords: [cx + scale / 2, cy - scale / 2] },
      { coords: [cx + scale / 2, cy + scale / 2] },
      { coords: [cx - scale / 2, cy + scale / 2] }
    ];

    placements.push({
      id: nextId(),
      vertices: vertices,
      scale: scale,
      rotation: i * 90
    });
  }

  return placements;
}

/**
 * MODULE 3: GOLDEN METALLIC LATTICE (φ)
 * Coordinates represent quadratic integers [a, b] => a + bφ.
 * Uses the algebraic relation: φ² = φ + 1.
 */
export function getGoldenRing(center: Vertex, scale: number): Placement[] {
  const a = center.coords[0] || 0;
  const b = center.coords[1] || 0;

  // 10-fold symmetry displacement vectors tracked as pure integer pairs [a, b]
  const vectors = [
    [1, 0], [0, 1], [-1, 1], [-1, 0], [0, -1],
    [1, -1], [2, 0], [0, 2], [-2, 2], [-2, 0]
  ];

  return generateMetallicRingPlacements(a, b, vectors, scale, 36);
}

/**
 * MODULE 4: SILVER METALLIC LATTICE (δs)
 * Coordinates represent quadratic integers [a, b] => a + bδs.
 * Uses the algebraic relation: δs² = 2δs + 1.
 */
export function getSilverRing(center: Vertex, scale: number): Placement[] {
  const a = center.coords[0] || 0;
  const b = center.coords[1] || 0;

  // 8-fold symmetry displacement vectors tracked as pure integer pairs [a, b]
  const vectors = [
    [1, 0], [1, 1], [0, 1], [-1, 1],
    [-1, 0], [-1, -1], [0, -1], [1, -1]
  ];

  return generateMetallicRingPlacements(a, b, vectors, scale, 45);
}

/**
 * MODULE 5: BRONZE METALLIC LATTICE (δb)
 * Coordinates represent quadratic integers [a, b] => a + bδb.
 * Uses the algebraic relation: δb² = 3δb + 1.
 */
export function getBronzeRing(center: Vertex, scale: number): Placement[] {
  const a = center.coords[0] || 0;
  const b = center.coords[1] || 0;

  // 12-fold symmetry displacement vectors tracked as pure integer pairs [a, b]
  const vectors = [
    [1, 0], [1, 1], [0, 1], [-1, 2], [-1, 1], [-2, 1],
    [-1, 0], [-1, -1], [0, -1], [1, -2], [1, -1], [2, -1]
  ];

  return generateMetallicRingPlacements(a, b, vectors, scale, 30);
}

/**
 * Internal core engine to process localized structural cluster placements across the quadratic lattices
 */
function generateMetallicRingPlacements(
  baseA: number,
  baseB: number,
  vectors: number[][],
  scale: number,
  angleStep: number
): Placement[] {
  const placements: Placement[] = [];

  for (let i = 0; i < vectors.length; i++) {
    const va = vectors[i][0] * scale;
    const vb = vectors[i][1] * scale;

    // Calculate ring center node using integer addition steps
    const ra = baseA + va;
    const rb = baseB + vb;

    // Project a local ring patch using the neighborhood vectors
    const nextIdx = (i + 1) % vectors.length;
    const nva = vectors[nextIdx][0] * scale;
    const nvb = vectors[nextIdx][1] * scale;

    const vertices: Vertex[] = [
      { coords: [baseA, baseB] },
      { coords: [ra, rb] },
      { coords: [baseA + nva, baseB + nvb] }
    ];

    placements.push({
      id: nextId(),
      vertices: vertices,
      scale: scale,
      rotation: i * angleStep
    });
  }

  return placements;
}
