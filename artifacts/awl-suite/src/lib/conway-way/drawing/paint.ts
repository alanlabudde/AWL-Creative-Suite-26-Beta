import type { Graph } from '../geometry';
import { drawEnsoBrush, type EnsoStroke } from '../../../pages/app6/ensoBrush';

export type PaintSettings = {
  enabled: boolean; target: 'original' | 'result' | 'both'; brush: 'line' | 'enso';
  colorMode: 'source' | 'single' | 'alternating' | 'gradient';
  color: string; secondary: string; width: number; opacity: number;
  dash: number; gap: number; gradientDistance: number; syntheticSpeed: number;
  dryBrush: number; seed: number; blendMode: GlobalCompositeOperation | 'invert';
};
export const defaultPaintSettings: PaintSettings = {
  enabled: false, target: 'result', brush: 'line', colorMode: 'source', color: '#efb850',
  secondary: '#287eab', width: 3, opacity: 1, dash: 0, gap: 10,
  gradientDistance: 150, syntheticSpeed: .5, dryBrush: .5, seed: 12345, blendMode: 'source-over',
};

export type PaintPath = { vertices: number[]; color: string; opacity: number };
/** Every non-frame edge exactly once. Branches are deliberate stroke breaks. */
export function graphPaintPaths(graph: Graph, sourceColors = true): PaintPath[] {
  const edges = graph.edges.filter(e => e.kind !== 'frame'), adjacent = graph.vertices.map(() => [] as number[]);
  edges.forEach((edge, i) => { adjacent[edge.a].push(i); adjacent[edge.b].push(i); });
  const used = new Set<number>(), paths: PaintPath[] = [];
  const compatible = (a: number, b: number) => !sourceColors ||
    (edges[a].color === edges[b].color && (edges[a].opacity ?? 1) === (edges[b].opacity ?? 1));
  const walk = (first: number, start: number) => {
    const vertices = [start]; let edgeIndex = first, at = start;
    while (!used.has(edgeIndex)) {
      used.add(edgeIndex);
      const edge = edges[edgeIndex], next = edge.a === at ? edge.b : edge.a;
      vertices.push(next); at = next;
      if (at === start || adjacent[at].length !== 2) break;
      const other = adjacent[at].find(i => i !== edgeIndex)!;
      if (used.has(other) || !compatible(edgeIndex, other)) break;
      edgeIndex = other;
    }
    paths.push({ vertices, color: edges[first].color, opacity: edges[first].opacity ?? 1 });
  };
  edges.forEach((edge, i) => {
    if (used.has(i)) return;
    const breakAt = (v: number) => adjacent[v].length !== 2 || !compatible(adjacent[v][0], adjacent[v][1]);
    if (breakAt(edge.a)) walk(i, edge.a);
    else if (breakAt(edge.b)) walk(i, edge.b);
  });
  edges.forEach((edge, i) => { if (!used.has(i)) walk(i, edge.a); });
  return paths;
}

export function paintGraph(ctx: CanvasRenderingContext2D, graph: Graph, settings: PaintSettings, scale = 1): void {
  if (!settings.enabled) return;
  ctx.save(); ctx.beginPath(); ctx.rect(0, 0, graph.width * scale, graph.height * scale); ctx.clip();
  ctx.globalCompositeOperation = settings.blendMode === 'invert' ? 'difference' : settings.blendMode;
  const layerGraph = settings.target === 'result'
    ? { ...graph, edges: graph.edges.filter(e => e.kind === 'conway' || e.kind === 'kis') } : graph;
  const paths = graphPaintPaths(layerGraph, settings.colorMode === 'source');
  paths.forEach((path, index) => {
    let distance = 0;
    const points = path.vertices.map((v, i) => {
      const p = graph.vertices[v];
      if (i) { const previous = graph.vertices[path.vertices[i - 1]]; distance += Math.hypot(p.x - previous.x, p.y - previous.y); }
      return { ...p, speed: .5, pointerSpeed: settings.syntheticSpeed, t: 0, paintDistance: distance };
    });
    points.forEach(p => { p.t = distance ? p.paintDistance / distance : 0; });
    const stroke: EnsoStroke = {
      points, color: settings.colorMode === 'source' ? path.color : settings.color,
      width: settings.width, opacity: settings.opacity * (settings.colorMode === 'source' ? path.opacity : 1),
      dryBrush: settings.dryBrush, velocitySensitive: settings.brush === 'enso', velocityResponse: 100,
      seed: settings.seed + index * 7919, velocityWidth: false, velocityWidthMin: settings.width,
      velocityWidthMax: settings.width, velocityWidthReverse: false,
      renderMode: settings.brush === 'enso' ? 'enso' : 'line', bristleCount: 24,
      bristleDiameter: Math.max(.1, settings.width / 30), bristleSpread: 1,
      closedLoop: path.vertices[0] === path.vertices.at(-1), palette: 'solid', inkDepletion: false,
      paintStyle: {
        dashEnabled: settings.dash > 0, dashOnLength: Math.max(.25, settings.dash), dashOffLength: Math.max(.25, settings.gap),
        alternatingColors: settings.colorMode === 'alternating', alternatePixels: settings.gradientDistance,
        colorGradation: settings.colorMode === 'gradient', gradationColorA: settings.color,
        gradationColorB: settings.secondary, gradationDistance: settings.gradientDistance,
      },
    };
    // Flat graph is already cut at the frame. A larger period prevents unwanted
    // toroidal ghosting; the real rectangular clip above remains authoritative.
    drawEnsoBrush(ctx, stroke, Math.max(graph.width, graph.height) + settings.width * 4 + 1, scale, 0, 0, 'round');
  });
  ctx.restore();
}
