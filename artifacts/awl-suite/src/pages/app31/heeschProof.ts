/**
 * HEESCH NUMBER PROOF OF CONCEPT — v2 with backtracking
 *
 * Pure integer arithmetic. No floats. No canvas. No React.
 * A shape is a set of (a,b) integer cells on the square lattice.
 * Collision = integer equality. Ring cover = backtracking exact-cover.
 *
 * Run with: npx tsx client/src/pages/app31/heeschProof.ts
 */

// ─── Core types ───────────────────────────────────────────────────────────────

type Cell = { a: number; b: number };
type Shape = Cell[];

function key(c: Cell): string {
  return `${c.a},${c.b}`;
}
function fromKey(k: string): Cell {
  const [a, b] = k.split(",").map(Number);
  return { a, b };
}
function shapeToSet(s: Shape): Set<string> {
  return new Set(s.map(key));
}

// Placement identity: same cells, same position — sort keys WITHOUT normalising
function placementKey(s: Shape): string {
  return s.map(key).sort().join("|");
}

// ─── Square lattice: 4 exact integer rotations ────────────────────────────────
// 0°:   (a,b) → ( a,  b)
// 90°:  (a,b) → (-b,  a)
// 180°: (a,b) → (-a, -b)
// 270°: (a,b) → ( b, -a)

function rotateCell(c: Cell, r: 0 | 1 | 2 | 3): Cell {
  switch (r) {
    case 0: return {  a:  c.a, b:  c.b };
    case 1: return {  a: -c.b, b:  c.a };
    case 2: return {  a: -c.a, b: -c.b };
    case 3: return {  a:  c.b, b: -c.a };
  }
}
function rotateShape(s: Shape, r: 0 | 1 | 2 | 3): Shape {
  return s.map(c => rotateCell(c, r));
}
function translateShape(s: Shape, da: number, db: number): Shape {
  return s.map(c => ({ a: c.a + da, b: c.b + db }));
}

// ─── Square lattice: 4-connected neighbours ───────────────────────────────────

function neighbours(c: Cell): Cell[] {
  return [
    { a: c.a + 1, b: c.b },
    { a: c.a - 1, b: c.b },
    { a: c.a,     b: c.b + 1 },
    { a: c.a,     b: c.b - 1 },
  ];
}

// ─── Boundary of occupied set ─────────────────────────────────────────────────
// Empty cells that have at least one occupied neighbour

function getBoundary(occupied: Set<string>): Set<string> {
  const b = new Set<string>();
  for (const k of occupied) {
    for (const n of neighbours(fromKey(k))) {
      const nk = key(n);
      if (!occupied.has(nk)) b.add(nk);
    }
  }
  return b;
}

// ─── All distinct valid placements of `shape` adjacent to `occupied` ──────────
// Valid = does not overlap occupied, touches at least one boundary cell.

function getValidPlacements(shape: Shape, occupied: Set<string>): Shape[] {
  const boundary = getBoundary(occupied);
  const seen = new Set<string>();
  const result: Shape[] = [];

  for (let r = 0; r < 4; r++) {
    const rotated = rotateShape(shape, r as 0|1|2|3);
    for (const anchor of rotated) {
      for (const bk of boundary) {
        const bt = fromKey(bk);
        const placed = translateShape(rotated, bt.a - anchor.a, bt.b - anchor.b);

        const norm = placementKey(placed);
        if (seen.has(norm)) continue;
        seen.add(norm);

        if (placed.some(c => occupied.has(key(c)))) continue;       // overlaps
        if (!placed.some(c => boundary.has(key(c)))) continue;      // not adjacent

        result.push(placed);
      }
    }
  }
  return result;
}

// ─── Backtracking exact-cover ring finder ─────────────────────────────────────
//
// Goal: find a set of non-overlapping copies of `shape` such that every cell in
// `boundary` is contained in at least one copy.  (Copies may extend beyond the
// boundary — that is fine.)
//
// Strategy:
//   1. Pick the first uncovered boundary cell.
//   2. Find every valid placement that contains that cell.
//   3. Try each one recursively; backtrack on failure.
//
// Returns the list of placed shapes on success, or null on failure.

function findCompleteCover(
  shape: Shape,
  occupied: Set<string>,
  boundary: Set<string>,
  timeoutMs = 5000,
): Shape[] | null {
  const deadline = Date.now() + timeoutMs;

  // Pre-compute: for each boundary cell, which placements cover it?
  // We compute ALL valid placements once at the START of the ring (before
  // any copies are placed), then filter during backtracking based on what
  // is still free.
  const allCandidates = getValidPlacements(shape, occupied);

  // Build index: boundary cell key → list of candidate indices that cover it
  const coverIndex = new Map<string, number[]>();
  for (const bk of boundary) coverIndex.set(bk, []);
  for (let i = 0; i < allCandidates.length; i++) {
    for (const c of allCandidates[i]) {
      const ck = key(c);
      if (coverIndex.has(ck)) coverIndex.get(ck)!.push(i);
    }
  }

  // Sort boundary keys so we always pick the most-constrained cell first
  // (fewest candidates) — big speed-up.
  const boundaryKeys = [...boundary].sort(
    (x, y) => (coverIndex.get(x)?.length ?? 0) - (coverIndex.get(y)?.length ?? 0)
  );

  const localOccupied = new Set(occupied);
  const placed: Shape[] = [];
  const placedKeys: string[][] = [];   // parallel to placed — for fast undo
  const uncovered = new Set(boundary);

  function bt(): boolean {
    if (Date.now() > deadline) return false; // timeout — treat as failure
    if (uncovered.size === 0) return true;

    // Pick first (most-constrained) uncovered boundary cell
    let target = "";
    for (const bk of boundaryKeys) {
      if (uncovered.has(bk)) { target = bk; break; }
    }
    if (!target) return false;

    const candidateIndices = coverIndex.get(target) ?? [];
    for (const idx of candidateIndices) {
      const cand = allCandidates[idx];

      // Check cand doesn't overlap current localOccupied
      if (cand.some(c => localOccupied.has(key(c)))) continue;

      // Place
      const keys = cand.map(key);
      for (const k of keys) {
        localOccupied.add(k);
        uncovered.delete(k);
      }
      placed.push(cand);
      placedKeys.push(keys);

      if (bt()) return true;

      // Undo
      placed.pop();
      placedKeys.pop();
      for (const k of keys) {
        localOccupied.delete(k);
        if (boundary.has(k)) uncovered.add(k);
      }
    }
    return false;
  }

  return bt() ? [...placed] : null;
}

// ─── Heesch number computation ────────────────────────────────────────────────

type RingResult = {
  ring: number;
  tilesPlaced: number;
  complete: boolean;
  gapCount: number;
  timedOut: boolean;
};

type HeeschResult = {
  heesch: number | "∞";
  rings: RingResult[];
};

function computeHeesch(shape: Shape, maxRings = 5): HeeschResult {
  let occupied = shapeToSet(shape);
  const rings: RingResult[] = [];

  for (let r = 1; r <= maxRings; r++) {
    const boundary = getBoundary(occupied);

    const cover = findCompleteCover(shape, occupied, boundary);
    const timedOut = cover === null && Date.now() > 0; // crude check — refine below
    const complete = cover !== null;
    const gapCount = complete ? 0 : boundary.size; // rough — exact needs more work

    rings.push({
      ring: r,
      tilesPlaced: cover?.length ?? 0,
      complete,
      gapCount: complete ? 0 : boundary.size,
      timedOut: false,
    });

    if (!complete) {
      return { heesch: r - 1, rings };
    }

    // Add all placed cells to occupied for the next ring
    for (const p of cover!) {
      for (const c of p) occupied.add(key(c));
    }
  }

  return { heesch: "∞", rings };
}

// ─── Known shapes from Clarke / Mann catalogues ───────────────────────────────

const shapes: Record<string, {
  description: string;
  cells: Shape;
  expectedH: number | "∞";
}> = {
  domino: {
    description: "1×2 domino (perfect tiler, H=∞)",
    cells: [{ a: 0, b: 0 }, { a: 1, b: 0 }],
    expectedH: "∞",
  },
  square2x2: {
    description: "2×2 square (perfect tiler, H=∞)",
    cells: [
      { a: 0, b: 0 }, { a: 1, b: 0 },
      { a: 0, b: 1 }, { a: 1, b: 1 },
    ],
    expectedH: "∞",
  },
  lTromino: {
    description: "L-tromino (perfect tiler with rotation, H=∞)",
    cells: [{ a: 0, b: 0 }, { a: 1, b: 0 }, { a: 0, b: 1 }],
    expectedH: "∞",
  },
  cross: {
    description: "Cross pentomino (H=0 — concavities block ring 1)",
    cells: [
      { a: 0, b: 0 },
      { a: 1, b: 0 }, { a: -1, b: 0 },
      { a: 0, b: 1 }, { a: 0, b: -1 },
    ],
    expectedH: 0,
  },
};

// ─── Run the proof ─────────────────────────────────────────────────────────────

console.log("═══════════════════════════════════════════════════════════════");
console.log("  HEESCH PROOF v2 — integer lattice, backtracking exact cover");
console.log("═══════════════════════════════════════════════════════════════\n");

let passed = 0;
let failed = 0;
const MAX_RINGS = 4;

for (const [, { description, cells, expectedH }] of Object.entries(shapes)) {
  const t0 = Date.now();
  const result = computeHeesch(cells, MAX_RINGS);
  const elapsed = Date.now() - t0;

  const got = result.heesch;
  const match =
    (expectedH === "∞" && got === "∞") ||
    (typeof expectedH === "number" && got === expectedH);

  const status = match ? "✓ PASS" : "✗ FAIL";
  if (match) passed++; else failed++;

  console.log(`${status}  ${description}`);
  console.log(`         Expected H=${expectedH}  Got H=${got}  (${elapsed}ms)`);

  for (const r of result.rings) {
    const rs = r.complete
      ? `complete — ${r.tilesPlaced} tile(s)`
      : `INCOMPLETE — could not cover ${r.gapCount} boundary cell(s)`;
    console.log(`         Ring ${r.ring}: ${rs}`);
  }
  if (result.heesch === "∞") {
    console.log(`         (no failure in ${MAX_RINGS} rings)`);
  }
  console.log();
}

console.log("═══════════════════════════════════════════════════════════════");
console.log(`  Results: ${passed} passed, ${failed} failed`);
console.log("═══════════════════════════════════════════════════════════════");
