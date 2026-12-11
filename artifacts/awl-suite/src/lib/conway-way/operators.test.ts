import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildGrid, type GridPacket } from './geometry';
import { applyOperations, makeWorkingMesh, operationGroups, parseOperations } from './operators';
import { TransformLimitError } from './work-limits';
const packet: GridPacket = { format: 'conway-way-grid', version: 1, source: 'test', width: 100, height: 100, segments: [
  { a: { x: 50, y: 0 }, b: { x: 50, y: 100 }, color: '#ff0000', family: 'vertical' },
  { a: { x: 0, y: 50 }, b: { x: 100, y: 50 }, color: '#00ff00', family: 'horizontal' },
] };
test('catalogue exposes all 27 entries, validates arguments and uses right-to-left recipes', () => {
  assert.equal(operationGroups.reduce((n, g) => n + g.options.length, 0), 27);
  assert.deepEqual(parseOperations('ak(0,0)'), ['k(0,0)', 'a']);
  for (const group of operationGroups) for (const [token] of group.options) assert.equal(parseOperations(token).length, 1);
  for (const bad of ['?', 'y', 'u(100)', 'C(99)', 'k(,)', 'aaaaaaaaa', 'k(NaN)']) assert.throws(() => parseOperations(bad), undefined, bad);
});
test('boundary adapter closes every edge with two oppositely oriented faces without changing the grid', () => {
  const graph = buildGrid(packet), before = JSON.stringify(graph), mesh = makeWorkingMesh(graph);
  const uses = new Map<string, number[]>();
  mesh.faces.forEach(f => f.forEach((a, i) => {
    const b = f[(i + 1) % f.length], k = [a, b].sort((x, y) => x - y).join(':');
    uses.set(k, [...(uses.get(k) ?? []), a < b ? 1 : -1]);
  }));
  for (const directions of uses.values()) assert.deepEqual(directions.sort(), [-1, 1]);
  assert.equal(JSON.stringify(graph), before);
});
test('every menu entry is attempted as a real operation; failures are explicit and leave input intact', () => {
  const graph = buildGrid(packet), before = JSON.stringify(graph), successes: string[] = [], failures: string[] = [];
  for (const group of operationGroups) for (const [token] of group.options) {
    try {
      const result = applyOperations(graph, null, token).at(-1)!;
      assert.ok(result.graph.faces.length > 0);
      assert.ok(result.mesh.vertices.flat().every(Number.isFinite));
      assert.ok(result.graph.vertices.every(v => v.x >= -1e-6 && v.x <= 100.000001 && v.y >= -1e-6 && v.y <= 100.000001));
      successes.push(token);
    } catch (error) {
      assert.ok(error instanceof Error && error.message.length > 8);
      failures.push(`${token}: ${(error as Error).message}`);
    }
    assert.equal(JSON.stringify(graph), before);
  }
  console.log('Operator successes:', successes.join(', '));
  console.log('Explicit operator failures:', failures.join('; '));
  for (const code of ['a', 'd', 'k(0,0.12)', 't', 'b', 's', 'r']) assert.ok(successes.includes(code), `${code} must work in the basic grid test`);
  assert.ok(successes.length >= 20, `Only ${successes.length}/27 operators produced visible geometry.`);
});
test('successive operations use the current result, preserve ancestry, and recipes are transactional', () => {
  const graph = buildGrid(packet), first = applyOperations(graph, null, 'k(0,0)').at(-1)!;
  const before = JSON.stringify(first);
  const second = applyOperations(graph, first.mesh, 'a').at(-1)!;
  assert.notDeepEqual(second.graph.faces, first.graph.faces);
  assert.equal(JSON.stringify(first), before);
  assert.ok(first.graph.edges.filter(e => e.kind === 'conway').every(e => e.sourceFamilies && /^#[a-f0-9]{6}$/i.test(e.color)));
  const batch = applyOperations(graph, null, 'ak(0,0)');
  assert.deepEqual(batch.map(s => s.operation), ['k(0,0)', 'a']);
  assert.deepEqual(batch.at(-1)!.graph, second.graph);
  assert.throws(() => applyOperations(graph, first.mesh, 'u(2,0)a'));
  assert.equal(JSON.stringify(first), before);
  const crossing = graph.vertices.findIndex(v => v.x === 50 && v.y === 50);
  const spokes = first.graph.edges.filter(e => e.kind === 'conway' && (e.a === crossing || e.b === crossing));
  assert.ok(spokes.length > 0);
  for (const edge of spokes) assert.equal(edge.color, '#bcbc00', 'Kis spokes mix the source lines meeting at the vertex');
});
test('triangulation can be followed by triangular subdivision in one recipe', () => {
  const graph = buildGrid(packet);
  const steps = applyOperations(graph, null, 'u(2,0)Z');
  assert.equal(steps.length, 2);
  assert.ok(steps[1].mesh.faces.length > steps[0].mesh.faces.length);
});

test('extended retry really passes a refused workload and leaves the previous mesh unchanged', () => {
  const graph = buildGrid(packet);
  // Repeated front panels exercise the edge-work guard cheaply; reflection deduplicates the view.
  const mesh = {
    vertices: [[-1, -1, .04], [1, -1, .04], [0, 1, .04]],
    faces: Array.from({ length: 5000 }, () => [0, 1, 2]),
    vertexSources: [[], [], []], edgeSources: {},
  };
  const before = JSON.stringify(mesh);
  assert.throws(() => applyOperations(graph, mesh, 'r'), e => e instanceof TransformLimitError && e.retryable);
  const result = applyOperations(graph, mesh, 'r', true);
  assert.equal(result.length, 1); assert.ok(result[0].graph.faces.length > 0);
  assert.equal(JSON.stringify(mesh), before);
});
