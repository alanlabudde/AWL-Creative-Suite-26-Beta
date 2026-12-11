/*!
 * Kolam mirror-curve generator adapted from Kolam Maker.
 * Original project: https://github.com/evoluteur/kolam-maker
 * Copyright (c) 2026 Olivier Giulieri
 * Licensed under the MIT License; see THIRD_PARTY_NOTICES.md.
 */

export type KolamShape = "square" | "diamond" | "rect";
export type KolamSymmetry = "rot4" | "d4" | "rot2" | "none";
export type KolamBoundary = "bounded" | "toroidal";
export type CrossingState = 0 | 1 | 2;

export const CROSS: CrossingState = 0;
export const HORIZONTAL: CrossingState = 1;
export const VERTICAL: CrossingState = 2;

export interface KolamConfig {
  shape: KolamShape;
  n: number;
  rows: number;
  symmetry: KolamSymmetry;
  turns: number;
  boundary: KolamBoundary;
  seed: number;
}

export interface KolamGrid {
  cw: number;
  ch: number;
  W: number;
  H: number;
  cells: Uint8Array;
  boundary: KolamBoundary;
}

export interface KolamVertex {
  x: number;
  y: number;
  state: CrossingState;
}

export interface KolamModel {
  config: KolamConfig;
  grid: KolamGrid;
  states: Uint8Array;
  loops: KolamVertex[][];
}

export const DEFAULT_KOLAM_CONFIG: KolamConfig = {
  shape: "square",
  n: 7,
  rows: 5,
  symmetry: "rot4",
  turns: 45,
  boundary: "bounded",
  seed: 2026,
};

const H = HORIZONTAL;
const V = VERTICAL;

function wrap(value: number, period: number): number {
  return ((value % period) + period) % period;
}

function indexOf(grid: KolamGrid, X: number, Y: number): number {
  if (grid.boundary === "toroidal") {
    X = wrap(X, grid.W);
    Y = wrap(Y, grid.H);
  }
  return Y * (grid.W + 1) + X;
}

export function createKolamGrid(config: KolamConfig): KolamGrid {
  const n = Math.max(2, Math.min(config.shape === "diamond" ? 7 : 15, Math.round(config.n)));
  const rows = Math.max(2, Math.min(15, Math.round(config.rows)));
  const cw = config.shape === "rect" ? n : config.shape === "diamond" ? 2 * n - 1 : n;
  const ch = config.shape === "rect" ? rows : config.shape === "diamond" ? 2 * n - 1 : n;
  const cells = new Uint8Array(cw * ch);
  for (let j = 0; j < ch; j++) {
    for (let i = 0; i < cw; i++) {
      const center = n - 1;
      cells[j * cw + i] =
        config.shape !== "diamond" ||
        Math.abs(i - center) + Math.abs(j - center) <= center
          ? 1
          : 0;
    }
  }
  return { cw, ch, W: 2 * cw, H: 2 * ch, cells, boundary: config.boundary };
}

function hasCell(grid: KolamGrid, i: number, j: number): boolean {
  if (grid.boundary === "toroidal") {
    i = wrap(i, grid.cw);
    j = wrap(j, grid.ch);
  } else if (i < 0 || j < 0 || i >= grid.cw || j >= grid.ch) {
    return false;
  }
  return grid.cells[j * grid.cw + i] === 1;
}

function sides(grid: KolamGrid, X: number, Y: number): [boolean, boolean] {
  if (grid.boundary === "toroidal") {
    X = wrap(X, grid.W);
    Y = wrap(Y, grid.H);
  }
  if (X % 2 === 0) {
    return [
      hasCell(grid, X / 2 - 1, (Y - 1) / 2),
      hasCell(grid, X / 2, (Y - 1) / 2),
    ];
  }
  return [
    hasCell(grid, (X - 1) / 2, Y / 2 - 1),
    hasCell(grid, (X - 1) / 2, Y / 2),
  ];
}

export function kolamCrossings(grid: KolamGrid): Array<[number, number]> {
  const out: Array<[number, number]> = [];
  const maxY = grid.boundary === "toroidal" ? grid.H - 1 : grid.H;
  const maxX = grid.boundary === "toroidal" ? grid.W - 1 : grid.W;
  for (let Y = 0; Y <= maxY; Y++) {
    for (let X = (Y + 1) % 2; X <= maxX; X += 2) {
      const [a, b] = sides(grid, X, Y);
      if (a && b) out.push([X, Y]);
    }
  }
  return out;
}

function stateAt(grid: KolamGrid, states: Uint8Array, X: number, Y: number): CrossingState {
  const [a, b] = sides(grid, X, Y);
  if (a && b) return states[indexOf(grid, X, Y)] as CrossingState;
  return X % 2 === 0 ? V : H;
}

function startsForCell(cx: number, cy: number): Array<[number, number, number, number]> {
  return [
    [cx, cy - 1, 1, 1],
    [cx + 1, cy, -1, 1],
    [cx, cy + 1, -1, -1],
    [cx - 1, cy, 1, -1],
  ];
}

function traceBounded(grid: KolamGrid, states: Uint8Array): KolamVertex[][] {
  const KW = 2 * grid.H + 1;
  const seen = new Uint8Array((2 * grid.W + 1) * KW);
  const loops: KolamVertex[][] = [];
  for (let j = 0; j < grid.ch; j++) {
    for (let i = 0; i < grid.cw; i++) {
      if (!hasCell(grid, i, j)) continue;
      const cx = 2 * i + 1;
      const cy = 2 * j + 1;
      for (const [x0, y0, dx0, dy0] of startsForCell(cx, cy)) {
        const edgeAtStart = (2 * x0 + dx0) * KW + (2 * y0 + dy0);
        if (seen[edgeAtStart]) continue;
        const points: KolamVertex[] = [{ x: x0, y: y0, state: stateAt(grid, states, x0, y0) }];
        let x = x0, y = y0, dx = dx0, dy = dy0;
        let guard = 0;
        do {
          const nx = x + dx, ny = y + dy;
          seen[(x + nx) * KW + (y + ny)] = loops.length + 1;
          const state = stateAt(grid, states, nx, ny);
          if (state === H) dy = -dy;
          else if (state === V) dx = -dx;
          points.push({ x: nx, y: ny, state });
          x = nx;
          y = ny;
          guard++;
        } while (!(x === x0 && y === y0 && dx === dx0 && dy === dy0) && guard < 20000);
        if (guard < 20000 && points.length > 0) loops.push(points);
      }
    }
  }
  return loops;
}

function traceToroidal(grid: KolamGrid, states: Uint8Array): KolamVertex[][] {
  const edgeSeen = new Set<number>();
  const edgeWidth = 2 * grid.W;
  const edgeHeight = 2 * grid.H;
  const loops: KolamVertex[][] = [];
  const edgeKey = (x: number, y: number) => wrap(x, edgeWidth) * edgeHeight + wrap(y, edgeHeight);

  for (let j = 0; j < grid.ch; j++) {
    for (let i = 0; i < grid.cw; i++) {
      if (!hasCell(grid, i, j)) continue;
      const cx = 2 * i + 1;
      const cy = 2 * j + 1;
      for (const [x0, y0, dx0, dy0] of startsForCell(cx, cy)) {
        const startEdge = edgeKey(2 * x0 + dx0, 2 * y0 + dy0);
        if (edgeSeen.has(startEdge)) continue;
        const points: KolamVertex[] = [{ x: x0, y: y0, state: stateAt(grid, states, x0, y0) }];
        let x = x0, y = y0, dx = dx0, dy = dy0;
        const startX = wrap(x0, grid.W), startY = wrap(y0, grid.H);
        let guard = 0;
        do {
          const nx = x + dx, ny = y + dy;
          const k = edgeKey(x + nx, y + ny);
          if (edgeSeen.has(k) && points.length > 0) break;
          edgeSeen.add(k);
          const state = stateAt(grid, states, nx, ny);
          if (state === H) dy = -dy;
          else if (state === V) dx = -dx;
          points.push({ x: nx, y: ny, state });
          x = nx;
          y = ny;
          guard++;
        } while (
          !(wrap(x, grid.W) === startX && wrap(y, grid.H) === startY && dx === dx0 && dy === dy0) &&
          guard < 40000
        );
        if (guard < 40000 && points.length > 0) loops.push(points);
      }
    }
  }
  return loops;
}

export function traceKolam(grid: KolamGrid, states: Uint8Array): KolamVertex[][] {
  return grid.boundary === "toroidal"
    ? traceToroidal(grid, states)
    : traceBounded(grid, states);
}

function symmetryTransforms(grid: KolamGrid, symmetry: KolamSymmetry) {
  const { W, H } = grid;
  const square = W === H;
  const id = (X: number, Y: number): [number, number, boolean] => [X, Y, false];
  const r180 = (X: number, Y: number): [number, number, boolean] => [W - X, H - Y, false];
  const r90 = (X: number, Y: number): [number, number, boolean] => [W - Y, X, true];
  const r270 = (X: number, Y: number): [number, number, boolean] => [Y, H - X, true];
  const fx = (X: number, Y: number): [number, number, boolean] => [W - X, Y, false];
  const fy = (X: number, Y: number): [number, number, boolean] => [X, H - Y, false];
  const d1 = (X: number, Y: number): [number, number, boolean] => [Y, X, true];
  const d2 = (X: number, Y: number): [number, number, boolean] => [H - Y, W - X, true];
  if (symmetry === "none") return [id];
  if (symmetry === "rot2") return [id, r180];
  if (symmetry === "rot4") return square ? [id, r90, r180, r270] : [id, r180];
  return square ? [id, r90, r180, r270, fx, fy, d1, d2] : [id, fx, fy, r180];
}

type OrbitEntry = [number, boolean];
type Orbit = OrbitEntry[];

function crossingOrbits(grid: KolamGrid, symmetry: KolamSymmetry): Orbit[] {
  const transforms = symmetryTransforms(grid, symmetry);
  const done = new Set<number>();
  const out: Orbit[] = [];
  for (const [X, Y] of kolamCrossings(grid)) {
    const k = indexOf(grid, X, Y);
    if (done.has(k)) continue;
    const orbit = new Map<number, boolean>();
    let valid = true;
    for (const transform of transforms) {
      const [x2, y2, swaps] = transform(X, Y);
      const k2 = indexOf(grid, x2, y2);
      if (orbit.has(k2) && orbit.get(k2) !== swaps) valid = false;
      orbit.set(k2, swaps);
      done.add(k2);
    }
    if (valid) out.push(Array.from(orbit.entries()));
  }
  return out;
}

function flip(state: CrossingState): CrossingState {
  return state === H ? V : state === V ? H : state;
}

function setOrbit(states: Uint8Array, orbit: Orbit, state: CrossingState): void {
  for (const [index, swaps] of orbit) states[index] = swaps ? flip(state) : state;
}

function countLoops(grid: KolamGrid, states: Uint8Array): number {
  return traceKolam(grid, states).length;
}

function rng(seed: number): () => number {
  let s = Math.trunc(seed) % 2147483647 || 1;
  return () => {
    s = (s * 16807) % 2147483647;
    return (s - 1) / 2147483646;
  };
}

function shuffle<T>(items: T[], random: () => number): T[] {
  for (let i = items.length - 1; i > 0; i--) {
    const j = Math.floor(random() * (i + 1));
    [items[i], items[j]] = [items[j], items[i]];
  }
  return items;
}

function joinLines(
  grid: KolamGrid,
  states: Uint8Array,
  orbits: Orbit[],
  random: () => number,
  current: number,
): number {
  for (let pass = 0; pass < 4 && current > 1; pass++) {
    for (const orbit of shuffle(orbits.slice(), random)) {
      const [firstIndex, swapped] = orbit[0];
      const was = states[firstIndex] === CROSS ? CROSS : swapped ? flip(states[firstIndex] as CrossingState) : states[firstIndex] as CrossingState;
      const choices = shuffle(
        [H, V, CROSS].filter((state) => state !== was) as CrossingState[],
        random,
      );
      for (const state of choices) {
        setOrbit(states, orbit, state);
        const next = countLoops(grid, states);
        if (next < current) {
          current = next;
          break;
        }
        setOrbit(states, orbit, was);
      }
      if (current === 1) break;
    }
  }
  return current;
}

function generateStates(
  grid: KolamGrid,
  symmetry: KolamSymmetry,
  density: number,
  random: () => number,
): Uint8Array {
  const states = new Uint8Array((grid.W + 1) * (grid.H + 1));
  const orbits = crossingOrbits(grid, symmetry);
  for (const orbit of shuffle(orbits.slice(), random)) {
    if (random() * 100 >= density) continue;
    const state = random() < 0.5 ? H : V;
    setOrbit(states, orbit, state);
  }
  return states;
}

export function generateKolam(config: KolamConfig): KolamModel {
  const safeConfig: KolamConfig = {
    ...config,
    n: Math.max(2, Math.min(config.shape === "diamond" ? 7 : 15, Math.round(config.n))),
    rows: Math.max(2, Math.min(15, Math.round(config.rows))),
    turns: Math.max(0, Math.min(100, Math.round(config.turns))),
    seed: Math.max(1, Math.round(config.seed)),
  };
  const grid = createKolamGrid(safeConfig);
  const random = rng(safeConfig.seed);
  const fallbacks: Record<KolamSymmetry, KolamSymmetry[]> = {
    d4: ["d4", "rot4", "rot2", "none"],
    rot4: ["rot4", "rot2", "none"],
    rot2: ["rot2", "none"],
    none: ["none"],
  };
  let states: Uint8Array | null = null;
  for (const symmetry of fallbacks[safeConfig.symmetry]) {
    const candidate = generateStates(grid, symmetry, safeConfig.turns, random);
    if (candidate.some((state) => state !== CROSS) || symmetry === "none") {
      states = candidate;
      break;
    }
  }
  states ??= new Uint8Array((grid.W + 1) * (grid.H + 1));
  return { config: safeConfig, grid, states, loops: traceKolam(grid, states) };
}

export function cycleKolamCrossing(
  model: KolamModel,
  X: number,
  Y: number,
  keepSymmetry: boolean,
): KolamModel {
  const states = model.states.slice();
  const k = indexOf(model.grid, X, Y);
  const next = ((states[k] + 1) % 3) as CrossingState;
  if (keepSymmetry) {
    const orbit = crossingOrbits(model.grid, model.config.symmetry).find((items) =>
      items.some(([index]) => index === k),
    );
    if (orbit) {
      const swaps = orbit.find(([index]) => index === k)?.[1] ?? false;
      setOrbit(states, orbit, swaps ? flip(next) : next);
    } else {
      states[k] = next;
    }
  } else {
    states[k] = next;
  }
  return { ...model, states, loops: traceKolam(model.grid, states) };
}

export function joinKolam(model: KolamModel): KolamModel {
  const states = model.states.slice();
  const random = rng(model.config.seed + 7919);
  let count = countLoops(model.grid, states);
  count = joinLines(
    model.grid,
    states,
    crossingOrbits(model.grid, model.config.symmetry),
    random,
    count,
  );
  if (count > 1) {
    joinLines(model.grid, states, crossingOrbits(model.grid, "none"), random, count);
  }
  return { ...model, states, loops: traceKolam(model.grid, states) };
}

export function kolamLoopSvgPath(
  loop: KolamVertex[],
  roundness: number,
  toroidal = false,
  periodX = 0,
  periodY = 0,
): string {
  if (loop.length < 2) return "";
  const last = loop[loop.length - 1];
  const windingX = last.x - loop[0].x;
  const windingY = last.y - loop[0].y;
  const isTorusWinding = toroidal && (windingX !== 0 || windingY !== 0);
  const uniqueLength = loop.length - 1;
  const previous = isTorusWinding
    ? { x: loop[loop.length - 2].x - windingX, y: loop[loop.length - 2].y - windingY }
    : loop[uniqueLength - 1];
  const startMidX = (previous.x + loop[0].x) / 2;
  const startMidY = (previous.y + loop[0].y) / 2;
  const amount = 0.15 + (Math.max(0, Math.min(100, roundness)) / 100) * 0.75;
  let mx = startMidX, my = startMidY;
  let d = `M${mx} ${my}`;
  for (let i = 0; i < uniqueLength; i++) {
    const q = loop[i];
    const next = i + 1 < uniqueLength
      ? loop[i + 1]
      : isTorusWinding
        ? { x: loop[1].x + (periodX ? Math.round(windingX / periodX) * periodX : windingX), y: loop[1].y + (periodY ? Math.round(windingY / periodY) * periodY : windingY) }
        : loop[0];
    const bx = (q.x + next.x) / 2;
    const by = (q.y + next.y) / 2;
    if (q.state === CROSS) {
      d += `L${bx} ${by}`;
    } else {
      d += `C${mx + amount * (q.x - mx)} ${my + amount * (q.y - my)} ${bx + amount * (q.x - bx)} ${by + amount * (q.y - by)} ${bx} ${by}`;
    }
    mx = bx;
    my = by;
  }
  return isTorusWinding ? d : `${d}Z`;
}

export interface KolamPathSection {
  d: string;
  length: number;
  straight: boolean;
  startX: number;
  startY: number;
  endX: number;
  endY: number;
  midX: number;
  midY: number;
  angle: number;
  controls?: [number, number, number, number];
}

export function kolamStableRandom(seed: number, x: number, y: number, salt = 0): number {
  let hash = Math.imul((Math.round(x * 1000) ^ seed ^ salt) | 0, 0x45d9f3b);
  hash = Math.imul(hash ^ (hash >>> 16), 0x45d9f3b);
  hash ^= hash >>> 16;
  return (hash >>> 0) / 0x1_0000_0000;
}

export function jitterKolamLoop(
  loop: KolamVertex[],
  minPx: number,
  maxPx: number,
  seed: number,
  toroidal: boolean,
  periodX: number,
  periodY: number,
  scaleX: number,
  scaleY: number,
): KolamVertex[] {
  const low = Math.max(0, Math.min(minPx, maxPx));
  const high = Math.max(0, Math.max(minPx, maxPx));
  if (high <= 0) return loop;
  return loop.map((point) => {
    const x = toroidal ? wrap(point.x, periodX) : point.x;
    const y = toroidal ? wrap(point.y, periodY) : point.y;
    const angle = kolamStableRandom(seed, x, y, 0x27d4eb2d) * Math.PI * 2;
    const radius = low + kolamStableRandom(seed, x, y, 0x165667b1) * (high - low);
    return {
      ...point,
      x: point.x + (Math.cos(angle) * radius) / Math.max(0.001, scaleX),
      y: point.y + (Math.sin(angle) * radius) / Math.max(0.001, scaleY),
    };
  });
}

export function kolamStraightRunScores(sections: KolamPathSection[], maxRunPx = 96): number[] {
  const count = sections.length;
  const scores = Array(count).fill(0) as number[];
  const direction = sections.map((section) => {
    const dx = section.endX - section.startX;
    const dy = section.endY - section.startY;
    const length = Math.hypot(dx, dy) || 1;
    return { x: dx / length, y: dy / length };
  });
  const followsStraight = (a: number, b: number) =>
    sections[b].straight &&
    direction[a].x * direction[b].x + direction[a].y * direction[b].y > 0.94;

  for (let start = 0; start < count; start++) {
    if (!sections[start].straight) continue;
    let runLength = sections[start].length;
    for (const step of [1, -1]) {
      let current = start;
      for (let visited = 0; visited < count - 1; visited++) {
        const next = (current + step + count) % count;
        const follows = step === 1
          ? followsStraight(current, next)
          : followsStraight(next, current);
        if (next === start || !sections[next].straight || !follows) break;
        runLength += sections[next].length;
        current = next;
      }
    }
    scores[start] = Math.max(0, Math.min(1, (runLength - 14) / Math.max(1, maxRunPx - 14)));
  }
  return scores;
}

export function kolamLoopSections(
  loop: KolamVertex[],
  roundness: number,
  toroidal: boolean,
  periodX: number,
  periodY: number,
  scaleX = 1,
  scaleY = 1,
): KolamPathSection[] {
  if (loop.length < 2) return [];
  const last = loop[loop.length - 1];
  const windingX = last.x - loop[0].x;
  const windingY = last.y - loop[0].y;
  const isTorusWinding = toroidal && (windingX !== 0 || windingY !== 0);
  const uniqueLength = loop.length - 1;
  const previous = isTorusWinding
    ? { x: loop[loop.length - 2].x - windingX, y: loop[loop.length - 2].y - windingY }
    : loop[uniqueLength - 1];
  const amount = 0.15 + (Math.max(0, Math.min(100, roundness)) / 100) * 0.75;
  let mx = (previous.x + loop[0].x) / 2;
  let my = (previous.y + loop[0].y) / 2;
  const sections: KolamPathSection[] = [];

  for (let i = 0; i < uniqueLength; i++) {
    const q = loop[i];
    const next = i + 1 < uniqueLength
      ? loop[i + 1]
      : isTorusWinding
        ? {
            x: loop[1].x + (periodX ? Math.round(windingX / periodX) * periodX : windingX),
            y: loop[1].y + (periodY ? Math.round(windingY / periodY) * periodY : windingY),
          }
        : loop[0];
    const bx = (q.x + next.x) / 2;
    const by = (q.y + next.y) / 2;
    const straight = q.state === CROSS;
    const c1x = mx + amount * (q.x - mx);
    const c1y = my + amount * (q.y - my);
    const c2x = bx + amount * (q.x - bx);
    const c2y = by + amount * (q.y - by);
    const d = straight
      ? `M${mx} ${my}L${bx} ${by}`
      : `M${mx} ${my}C${c1x} ${c1y} ${c2x} ${c2y} ${bx} ${by}`;
    const midX = straight
      ? (mx + bx) / 2
      : 0.125 * mx + 0.375 * c1x + 0.375 * c2x + 0.125 * bx;
    const midY = straight
      ? (my + by) / 2
      : 0.125 * my + 0.375 * c1y + 0.375 * c2y + 0.125 * by;
    const tangentX = straight
      ? bx - mx
      : 0.75 * (0.25 * (c1x - mx) + 0.5 * (c2x - c1x) + 0.25 * (bx - c2x));
    const tangentY = straight
      ? by - my
      : 0.75 * (0.25 * (c1y - my) + 0.5 * (c2y - c1y) + 0.25 * (by - c2y));
    const length =
      Math.hypot((q.x - mx) * scaleX, (q.y - my) * scaleY) +
      Math.hypot((bx - q.x) * scaleX, (by - q.y) * scaleY);
    sections.push({
      d,
      length,
      straight,
      startX: mx,
      startY: my,
      endX: bx,
      endY: by,
      midX,
      midY,
      angle: Math.atan2(tangentY, tangentX),
      controls: straight ? undefined : [c1x, c1y, c2x, c2y],
    });
    mx = bx;
    my = by;
  }
  return sections;
}

