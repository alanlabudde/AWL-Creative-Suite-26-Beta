import type { Graph } from './geometry';

export const palettes = [
  { id: 'painterly', name: 'Painterly', colors: ['#e86a68', '#edba55', '#64b1cd', '#79b58b', '#b88ecc', '#ee9270'] },
  { id: 'vivid', name: 'Vivid', colors: ['#ff496f', '#ffcc33', '#20c1f5', '#4ce297', '#c38aff', '#ff8733'] },
  { id: 'pastel', name: 'Pastel', colors: ['#f5abb7', '#f7dc91', '#94cfe2', '#a9d6b4', '#c5b0e7', '#eebf9e'] },
];
const key = (a: number, b: number) => a < b ? `${a}:${b}` : `${b}:${a}`;
const randomValue = (id: number, seed: number) => {
  let x = Math.imul(id + 1, 0x45d9f3b) ^ Math.imul(seed + 1, 0x27d4eb2d);
  x = Math.imul(x ^ (x >>> 16), 0x45d9f3b);
  return (x ^ (x >>> 16)) >>> 0;
};

/** Adjacency means sharing an edge, not merely meeting at a vertex. */
export function faceAdjacency(graph: Graph): Set<number>[] {
  const neighbors = graph.faces.map(() => new Set<number>());
  const owners = new Map<string, number>();
  graph.faces.forEach((face, id) => face.forEach((a, i) => {
    const edge = key(a, face[(i + 1) % face.length]), previous = owners.get(edge);
    if (previous === undefined) owners.set(edge, id);
    else if (previous !== id) { neighbors[id].add(previous); neighbors[previous].add(id); }
  }));
  return neighbors;
}

export function colorFaces(graph: Graph, mode: 'adjacent' | 'random', palette: string[], seed: number): string[] {
  if (palette.length < 1 || new Set(palette).size !== palette.length)
    throw new Error('Use a palette with distinct colors.');
  if (mode === 'random')
    return graph.faces.map((_, id) => palette[randomValue(id, seed) % palette.length]);
  const neighbors = faceAdjacency(graph), degree = neighbors.map(n => n.size);
  if (palette.length === 2) {
    const assigned = graph.faces.map(() => -1);
    for (let start = 0; start < assigned.length; start++) {
      if (assigned[start] >= 0) continue;
      assigned[start] = randomValue(start, seed) % 2;
      const queue = [start];
      for (let head = 0; head < queue.length; head++) for (const next of neighbors[queue[head]]) {
        if (assigned[next] < 0) { assigned[next] = 1 - assigned[queue[head]]; queue.push(next); }
      }
    }
    return assigned.map(id => palette[id]);
  }
  const active = neighbors.map(() => true), order: number[] = [];
  // A planar face-adjacency graph is 5-degenerate. Smallest-last ordering
  // guarantees at most six colors without a slow four-color search.
  const buckets = Array.from({ length: Math.max(0, ...degree) + 1 }, () => new Set<number>());
  degree.forEach((d, id) => buckets[d].add(id));
  let minimum = 0;
  while (order.length < neighbors.length) {
    while (!buckets[minimum]?.size) minimum++;
    const id = buckets[minimum].values().next().value!;
    buckets[minimum].delete(id); active[id] = false; order.push(id);
    for (const n of neighbors[id]) if (active[n]) {
      buckets[degree[n]].delete(n); degree[n]--; buckets[degree[n]].add(n);
      minimum = Math.min(minimum, degree[n]);
    }
  }
  const assigned = graph.faces.map(() => -1);
  for (let i = order.length - 1; i >= 0; i--) {
    const id = order[i], used = new Set([...neighbors[id]].map(n => assigned[n]));
    const offset = randomValue(id, seed) % palette.length;
    for (let j = 0; j < palette.length; j++) {
      const color = (j + offset) % palette.length;
      if (!used.has(color)) { assigned[id] = color; break; }
    }
    if (assigned[id] < 0) {
      // Strict small palettes cannot color every adjacency graph. Keep the selected
      // colors, minimize conflicts, and let the fill controls report the count.
      const counts = palette.map((_, color) => [...neighbors[id]].filter(n => assigned[n] === color).length);
      const minimum = Math.min(...counts);
      assigned[id] = counts.findIndex(n => n === minimum);
    }
  }
  return assigned.map(id => palette[id]);
}
