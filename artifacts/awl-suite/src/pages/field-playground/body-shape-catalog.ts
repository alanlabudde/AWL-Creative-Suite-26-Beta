import { createDanzerPatch } from "@/danzer-geometry";
import { SPECTRE_POLYGON } from "@/spectre-geometry";
import { SPHINX_POLYGON } from "@/sphinx-geometry";
import { SILVER_CHAIR_POLYGONS } from "@/silver-chair-geometry";
import { TWIN_PEAKS_PENTAGON } from "@/twin-peaks-geometry";
import { KRINKLE_PRESETS, buildKrinkleTiling } from "@/krinkle/krinkle-tiling-core";
import { buildAperiodicPairScene } from "@/aperiodic-pairs/aperiodic-pairs-geometry";

export type BodyKind =
  | "circle" | "ellipse" | "box" | "square" | "triangle" | "pentagon" | "hexagon" | "octagon"
  | "polygon" | "trapezoid" | "chamfer" | "capsule" | "star" | "star6" | "arrow" | "chevron"
  | "concave" | "ushape"
  | "domino" | "triomino-i" | "triomino-l"
  | "tetromino-i" | "tetromino-o" | "tetromino-t" | "tetromino-l" | "tetromino-j" | "tetromino-s" | "tetromino-z"
  | "pentomino-f" | "pentomino-i" | "pentomino-l" | "pentomino-p" | "pentomino-n" | "pentomino-t"
  | "pentomino-u" | "pentomino-v" | "pentomino-w" | "pentomino-x" | "pentomino-y" | "pentomino-z"
  | "bar-1x11" | "bar-1x22" | "bar-2x11" | "bar-3x11"
  | "penrose-thick" | "penrose-thin" | "penrose-kite" | "penrose-dart"
  | "silver-chair-a" | "silver-chair-b" | "sphinx"
  | "danzer-t0" | "danzer-t1" | "danzer-t2" | "twin-peaks"
  | "spectre" | "krinkle-classic" | "aperiodic-trilobite" | "aperiodic-crab";

export type BodyShapeCategory =
  | "Basic shapes" | "Square pieces" | "Thin bars" | "Penrose" | "Reptiles & substitutions" | "Aperiodic pairs";

export type BodyShapeOption = { value: BodyKind; label: string; category: BodyShapeCategory };

export const BODY_SHAPE_CATEGORIES: BodyShapeCategory[] = [
  "Basic shapes", "Square pieces", "Thin bars", "Penrose", "Reptiles & substitutions", "Aperiodic pairs",
];

export const BODY_SHAPE_OPTIONS: BodyShapeOption[] = [
  { value: "circle", label: "Circle", category: "Basic shapes" },
  { value: "ellipse", label: "Ellipse", category: "Basic shapes" },
  { value: "box", label: "Rectangle", category: "Basic shapes" },
  { value: "square", label: "Square", category: "Basic shapes" },
  { value: "triangle", label: "Triangle", category: "Basic shapes" },
  { value: "pentagon", label: "Pentagon", category: "Basic shapes" },
  { value: "hexagon", label: "Hexagon", category: "Basic shapes" },
  { value: "octagon", label: "Octagon", category: "Basic shapes" },
  { value: "polygon", label: "Regular polygon", category: "Basic shapes" },
  { value: "trapezoid", label: "Trapezoid", category: "Basic shapes" },
  { value: "chamfer", label: "Chamfered box", category: "Basic shapes" },
  { value: "capsule", label: "Capsule", category: "Basic shapes" },
  { value: "star", label: "Star · 5 points", category: "Basic shapes" },
  { value: "star6", label: "Star · 6 points", category: "Basic shapes" },
  { value: "arrow", label: "Arrow", category: "Basic shapes" },
  { value: "chevron", label: "Chevron", category: "Basic shapes" },
  { value: "concave", label: "Concave L", category: "Basic shapes" },
  { value: "ushape", label: "Concave U", category: "Basic shapes" },
  { value: "domino", label: "Domino · 2 squares", category: "Square pieces" },
  { value: "triomino-i", label: "Three-square bar", category: "Square pieces" },
  { value: "triomino-l", label: "Three-square L", category: "Square pieces" },
  { value: "tetromino-i", label: "I · 4 squares", category: "Square pieces" },
  { value: "tetromino-o", label: "O · 4 squares", category: "Square pieces" },
  { value: "tetromino-t", label: "T · 4 squares", category: "Square pieces" },
  { value: "tetromino-l", label: "L · 4 squares", category: "Square pieces" },
  { value: "tetromino-j", label: "J · 4 squares", category: "Square pieces" },
  { value: "tetromino-s", label: "S · 4 squares", category: "Square pieces" },
  { value: "tetromino-z", label: "Z · 4 squares", category: "Square pieces" },
  { value: "pentomino-f", label: "F pentomino", category: "Square pieces" },
  { value: "pentomino-i", label: "I pentomino", category: "Square pieces" },
  { value: "pentomino-l", label: "L pentomino", category: "Square pieces" },
  { value: "pentomino-p", label: "P pentomino", category: "Square pieces" },
  { value: "pentomino-n", label: "N pentomino", category: "Square pieces" },
  { value: "pentomino-t", label: "T pentomino", category: "Square pieces" },
  { value: "pentomino-u", label: "U pentomino", category: "Square pieces" },
  { value: "pentomino-v", label: "V pentomino", category: "Square pieces" },
  { value: "pentomino-w", label: "W pentomino", category: "Square pieces" },
  { value: "pentomino-x", label: "X pentomino · Swiss cross", category: "Square pieces" },
  { value: "pentomino-y", label: "Y pentomino", category: "Square pieces" },
  { value: "pentomino-z", label: "Z pentomino", category: "Square pieces" },
  { value: "bar-1x11", label: "1 wide × 11 tall", category: "Thin bars" },
  { value: "bar-1x22", label: "1 wide × 22 tall", category: "Thin bars" },
  { value: "bar-2x11", label: "2 wide × 11 tall", category: "Thin bars" },
  { value: "bar-3x11", label: "3 wide × 11 tall", category: "Thin bars" },
  { value: "penrose-thick", label: "Thick rhombus", category: "Penrose" },
  { value: "penrose-thin", label: "Thin rhombus", category: "Penrose" },
  { value: "penrose-kite", label: "Kite", category: "Penrose" },
  { value: "penrose-dart", label: "Dart", category: "Penrose" },
  { value: "silver-chair-a", label: "Silver Chair · A", category: "Reptiles & substitutions" },
  { value: "silver-chair-b", label: "Silver Chair · B", category: "Reptiles & substitutions" },
  { value: "sphinx", label: "Sphinx", category: "Reptiles & substitutions" },
  { value: "danzer-t0", label: "Danzer · T0", category: "Reptiles & substitutions" },
  { value: "danzer-t1", label: "Danzer · T1", category: "Reptiles & substitutions" },
  { value: "danzer-t2", label: "Danzer · T2", category: "Reptiles & substitutions" },
  { value: "twin-peaks", label: "Twin Peaks", category: "Reptiles & substitutions" },
  { value: "spectre", label: "Spectre", category: "Aperiodic pairs" },
  { value: "krinkle-classic", label: "Krinkle · classic", category: "Aperiodic pairs" },
  { value: "aperiodic-trilobite", label: "Trilobite", category: "Aperiodic pairs" },
  { value: "aperiodic-crab", label: "Crab", category: "Aperiodic pairs" },
];

type Point = { x: number; y: number };
type Cell = readonly [number, number];

const CELLS: Partial<Record<BodyKind, readonly Cell[]>> = {
  domino: [[0, 0], [1, 0]],
  "triomino-i": [[0, 0], [1, 0], [2, 0]],
  "triomino-l": [[0, 0], [0, 1], [1, 1]],
  "tetromino-i": [[0, 0], [1, 0], [2, 0], [3, 0]],
  "tetromino-o": [[0, 0], [1, 0], [0, 1], [1, 1]],
  "tetromino-t": [[0, 0], [1, 0], [2, 0], [1, 1]],
  "tetromino-l": [[0, 0], [0, 1], [0, 2], [1, 2]],
  "tetromino-j": [[1, 0], [1, 1], [1, 2], [0, 2]],
  "tetromino-s": [[1, 0], [2, 0], [0, 1], [1, 1]],
  "tetromino-z": [[0, 0], [1, 0], [1, 1], [2, 1]],
  "pentomino-f": [[1, 0], [2, 0], [0, 1], [1, 1], [1, 2]],
  "pentomino-i": [[0, 0], [0, 1], [0, 2], [0, 3], [0, 4]],
  "pentomino-l": [[0, 0], [0, 1], [0, 2], [0, 3], [1, 3]],
  "pentomino-p": [[0, 0], [1, 0], [0, 1], [1, 1], [0, 2]],
  "pentomino-n": [[0, 0], [0, 1], [1, 1], [1, 2], [1, 3]],
  "pentomino-t": [[0, 0], [1, 0], [2, 0], [1, 1], [1, 2]],
  "pentomino-u": [[0, 0], [2, 0], [0, 1], [1, 1], [2, 1]],
  "pentomino-v": [[0, 0], [0, 1], [0, 2], [1, 2], [2, 2]],
  "pentomino-w": [[0, 0], [0, 1], [1, 1], [1, 2], [2, 2]],
  "pentomino-x": [[1, 0], [0, 1], [1, 1], [2, 1], [1, 2]],
  "pentomino-y": [[0, 0], [0, 1], [0, 2], [0, 3], [1, 1]],
  "pentomino-z": [[0, 0], [1, 0], [1, 1], [1, 2], [2, 2]],
};

function polyominoOutline(cells: readonly Cell[]): Point[] {
  type Edge = { a: Point; b: Point };
  const edges: Edge[] = [];
  const key = (point: Point) => `${point.x},${point.y}`;
  const add = (a: Point, b: Point) => {
    const reverse = edges.findIndex(edge => key(edge.a) === key(b) && key(edge.b) === key(a));
    if (reverse >= 0) edges.splice(reverse, 1);
    else edges.push({ a, b });
  };
  for (const [x, y] of cells) {
    add({ x, y }, { x: x + 1, y });
    add({ x: x + 1, y }, { x: x + 1, y: y + 1 });
    add({ x: x + 1, y: y + 1 }, { x, y: y + 1 });
    add({ x, y: y + 1 }, { x, y });
  }
  if (!edges.length) return [];
  const start = edges[0].a;
  const polygon = [start];
  let current = edges[0].b;
  edges.splice(0, 1);
  let guard = cells.length * 8;
  while (key(current) !== key(start) && guard-- > 0) {
    polygon.push(current);
    const next = edges.findIndex(edge => key(edge.a) === key(current));
    if (next < 0) return [];
    current = edges[next].b;
    edges.splice(next, 1);
  }
  return key(current) === key(start) ? polygon : [];
}

function signedArea(points: readonly Point[]) {
  return points.reduce((area, point, index) => {
    const next = points[(index + 1) % points.length];
    return area + point.x * next.y - next.x * point.y;
  }, 0) / 2;
}

/** Center and normalize a polygon to unit area for consistent object sizing. */
function normalizePolygon(points: readonly Point[]): Point[] {
  const area = signedArea(points);
  if (!Number.isFinite(area) || Math.abs(area) < 1e-9) return [];
  let cx = 0;
  let cy = 0;
  points.forEach((point, index) => {
    const next = points[(index + 1) % points.length];
    const cross = point.x * next.y - next.x * point.y;
    cx += (point.x + next.x) * cross;
    cy += (point.y + next.y) * cross;
  });
  cx /= 6 * area;
  cy /= 6 * area;
  const scale = 1 / Math.sqrt(Math.abs(area));
  return points.map(point => ({ x: (point.x - cx) * scale, y: (point.y - cy) * scale }));
}

const PHI = (1 + Math.sqrt(5)) / 2;
const penroseKite: Point[] = (() => {
  const x = 1 / (2 * PHI);
  const y = Math.sqrt(1 - x * x);
  return [{ x: 0, y: 0 }, { x, y }, { x: PHI, y: 0 }, { x, y: -y }];
})();
const penroseDart: Point[] = (() => {
  const wingY = PHI * Math.tan(Math.PI / 5);
  const notchX = -wingY / Math.tan(2 * Math.PI / 5);
  return [
    { x: -PHI, y: 0 },
    { x: 0, y: wingY },
    { x: notchX, y: 0 },
    { x: 0, y: -wingY },
  ];
})();
const penroseThick: Point[] = (() => {
  const angle = (2 * Math.PI) / 5;
  return [{ x: 0, y: 0 }, { x: 1, y: 0 }, { x: 1 + Math.cos(angle), y: Math.sin(angle) }, { x: Math.cos(angle), y: Math.sin(angle) }];
})();
const penroseThin: Point[] = (() => {
  const angle = Math.PI / 5;
  return [{ x: 0, y: 0 }, { x: 1, y: 0 }, { x: 1 + Math.cos(angle), y: Math.sin(angle) }, { x: Math.cos(angle), y: Math.sin(angle) }];
})();

const danzerByKind = new Map<string, readonly Point[]>();
for (const tile of createDanzerPatch(1)) {
  if (!danzerByKind.has(tile.kind)) danzerByKind.set(tile.kind, tile.vertices);
}
const krinkleOutline = buildKrinkleTiling({
  ...KRINKLE_PRESETS[0], arrangement: "fan",
}).info.outline;
const pairScene = buildAperiodicPairScene("trilobite-crab");
const pairPolygon = (role: "a" | "b"): Point[] => {
  const path = pairScene.layers.find(layer => layer.kind === "fill" && layer.role === role)?.paths[0] ?? [];
  return path.map(([x, y]) => ({ x, y }));
};

const FAMILY_POLYGONS: Partial<Record<BodyKind, readonly Point[]>> = {
  "penrose-thick": penroseThick,
  "penrose-thin": penroseThin,
  "penrose-kite": penroseKite,
  "penrose-dart": penroseDart,
  "silver-chair-a": SILVER_CHAIR_POLYGONS["silver-chair-a"],
  "silver-chair-b": SILVER_CHAIR_POLYGONS["silver-chair-b"],
  sphinx: SPHINX_POLYGON,
  "danzer-t0": danzerByKind.get("T0"),
  "danzer-t1": danzerByKind.get("T1"),
  "danzer-t2": danzerByKind.get("T2"),
  "twin-peaks": TWIN_PEAKS_PENTAGON,
  spectre: SPECTRE_POLYGON,
  "krinkle-classic": krinkleOutline,
  "aperiodic-trilobite": pairPolygon("a"),
  "aperiodic-crab": pairPolygon("b"),
};

const normalizedCache = new Map<BodyKind, Point[]>();

const THIN_BAR_DIMENSIONS: Partial<Record<BodyKind, { width: number; height: number }>> = {
  "bar-1x11": { width: 1, height: 11 },
  "bar-1x22": { width: 1, height: 22 },
  "bar-2x11": { width: 2, height: 11 },
  "bar-3x11": { width: 3, height: 11 },
};

function thinBarOutline(kind: BodyKind): Point[] | null {
  const dimensions = THIN_BAR_DIMENSIONS[kind];
  if (!dimensions) return null;
  // Keep the square-cell scale shared across all bars: an 11-cell bar is one
  // size unit tall, while the 22-cell bar is twice as long and equally thick.
  const scale = 1 / 11;
  const halfWidth = dimensions.width * scale / 2;
  const halfHeight = dimensions.height * scale / 2;
  return [
    { x: -halfWidth, y: -halfHeight },
    { x: halfWidth, y: -halfHeight },
    { x: halfWidth, y: halfHeight },
    { x: -halfWidth, y: halfHeight },
  ];
}

export function getBodyShapePolygon(kind: BodyKind): Point[] | null {
  const bar = thinBarOutline(kind);
  const cells = CELLS[kind];
  const raw = bar ?? (cells ? polyominoOutline(cells) : FAMILY_POLYGONS[kind]);
  if (!raw) return null;
  const cached = normalizedCache.get(kind);
  if (cached) return cached.map(point => ({ ...point }));
  const normalized = bar ? raw : normalizePolygon(raw);
  if (normalized.length < 3) throw new Error(`Invalid outline for shape "${kind}".`);
  normalizedCache.set(kind, normalized);
  return normalized.map(point => ({ ...point }));
}

export function balancedShapeKinds<T extends string>(kinds: readonly T[], count: number, random = Math.random): T[] {
  const unique = Array.from(new Set(kinds));
  if (!unique.length) return [];
  const result = Array.from({ length: Math.max(0, count) }, (_, index) => unique[index % unique.length]);
  for (let index = result.length - 1; index > 0; index -= 1) {
    const swap = Math.floor(random() * (index + 1));
    [result[index], result[swap]] = [result[swap], result[index]];
  }
  return result;
}
