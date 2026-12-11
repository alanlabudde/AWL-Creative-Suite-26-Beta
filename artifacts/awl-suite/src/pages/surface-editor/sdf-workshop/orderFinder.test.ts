import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { DEFAULT_BIOMORPHIC_CONFIG, evaluateBiomorphicSDF, hasActiveBiomorphicEffects } from './biomorphicWarp';
import { applyOrderFinder, type OrderMesh } from './orderFinder';
import { cleanOrderMesh, runSafeOrderFinder, weldOrderMesh } from './orderMeshSafety';
import { extractSurface } from './extract';
import { workshopMeshToRenderData } from './stageAdapter';
import { buildGeneratedConwayRenderData } from '../polyhedronAdapter';
import type { WorkshopInput, WorkshopMesh } from './types';

function soup(positions: Float32Array): OrderMesh {
  return { positions, indices: Uint32Array.from({ length: positions.length / 3 }, (_, i) => i) };
}
function assertClean(mesh: OrderMesh) {
  assert(mesh.indices.length > 0);
  assert(mesh.positions.every(Number.isFinite));
  assert(mesh.indices.every(i => i < mesh.positions.length / 3));
  assert.deepEqual(cleanOrderMesh(mesh), mesh, 'Cleanup must be stable on its own output');
}
function assertClosedAndConsistentlyWound(mesh: OrderMesh) {
  const edges = new Map<string, { count: number; directionSum: number }>();
  for (let i = 0; i < mesh.indices.length; i += 3) {
    const tri = [mesh.indices[i], mesh.indices[i + 1], mesh.indices[i + 2]];
    for (let e = 0; e < 3; e++) {
      const a = tri[e], b = tri[(e + 1) % 3];
      const key = a < b ? `${a}_${b}` : `${b}_${a}`;
      const edge = edges.get(key) ?? { count: 0, directionSum: 0 };
      edge.count += 1;
      edge.directionSum += a < b ? 1 : -1;
      edges.set(key, edge);
    }
  }
  assert(edges.size > 0);
  for (const edge of edges.values()) {
    assert.equal(edge.count, 2, 'The simple test shell should have two faces at every edge.');
    assert.equal(edge.directionSum, 0, 'Neighboring faces should traverse each shared edge oppositely.');
  }
}
async function main() {
  const cfg = structuredClone(DEFAULT_BIOMORPHIC_CONFIG);
  const sphere = (x: number, y: number, z: number) => Math.hypot(x, y, z) - 0.95;
  assert.equal(hasActiveBiomorphicEffects(cfg), false);
  assert.equal(evaluateBiomorphicSDF(0.2, 0.3, 0.4, sphere, cfg), sphere(0.2, 0.3, 0.4));
  for (const axis of ['x', 'y', 'z', 'all'] as const) {
    cfg.portalPunch = { enabled: true, radius: 0.28, axis };
    assert(hasActiveBiomorphicEffects(cfg));
    const alongAxis: [number, number, number] = axis === 'x' ? [0.6, 0, 0] : axis === 'y' ? [0, 0.6, 0] : [0, 0, 0.6];
    assert(evaluateBiomorphicSDF(...alongAxis, sphere, cfg) > 0, `${axis}: tunnel must be empty`);
    assert(evaluateBiomorphicSDF(0.4, 0.4, 0.4, sphere, cfg) < 0, `${axis}: retain surrounding solid`);
  }
  cfg.portalPunch.enabled = false;
  cfg.crystalCleave.enabled = true;
  cfg.crystalCleave.strength = 1;
  assert(evaluateBiomorphicSDF(0, 0.85, 0, sphere, cfg) > 0, 'Cleave removes a spherical cap');
  assert(evaluateBiomorphicSDF(0, 0, 0, sphere, cfg) < 0, 'Cleave retains the center');
  cfg.crystalCleave.enabled = false;
  for (const fullness of [-0.85, 0.65]) {
    cfg.funkWarp.fullness = fullness;
    assert(Math.abs(evaluateBiomorphicSDF(0.2, 0.3, 0.4, sphere, cfg) - (sphere(0.2, 0.3, 0.4) - fullness)) < 1e-10);
  }
  cfg.funkWarp.fullness = 0;

  const plane = soup(new Float32Array([0, 0, 0, 1, 0, 0, 1, 1, 0, 0, 0, 0, 1, 1, 0, 0, 1, 0]));
  const welded = weldOrderMesh(plane);
  assert.equal(welded.positions.length / 3, 4);
  const hunted = applyOrderFinder(welded, { mode: 'planeHunter', targetFaces: 96, antiNoiseStrength: 0 });
  assert.equal(new Set(hunted.faceGroups).size, 1, 'Adjacent coplanar triangles must share a detected plane');
  const boundary = weldOrderMesh(soup(new Float32Array([0.99e-6, 0, 0, 1.01e-6, 0, 0, 1, 0, 0])));
  assert.equal(boundary.positions.length / 3, 2, 'Weld across hash-cell boundaries');
  const dirty: OrderMesh = {
    positions: new Float32Array([0, 0, 0, 1, 0, 0, 0, 1, 0, 2, 0, 0]),
    indices: new Uint32Array([0, 1, 2, 2, 1, 0, 0, 0, 1, 0, 1, 3]),
  };
  assert.equal(cleanOrderMesh(dirty).indices.length, 3, 'Remove duplicate, repeated-index, and collinear triangles');
  assert.throws(() => cleanOrderMesh(soup(new Float32Array([0, 0, 0, 1, 0, 0, 2, 0, 0]))), /collapsed every triangle/);
  assert.throws(() => cleanOrderMesh({ positions: new Float32Array([NaN, 0, 0]), indices: new Uint32Array([0, 0, 0]) }), /invalid mesh/);
  const cubeVertices = new Float32Array([
    -1, -1, -1, 1, -1, -1, 1, 1, -1, -1, 1, -1,
    -1, -1, 1, 1, -1, 1, 1, 1, 1, -1, 1, 1,
  ]);
  const openCubeFaces = [0, 2, 1, 0, 3, 2, 0, 4, 7, 0, 7, 3, 1, 2, 6, 1, 6, 5,
    0, 1, 5, 0, 5, 4, 3, 7, 6, 3, 6, 2];
  [openCubeFaces[1], openCubeFaces[2]] = [openCubeFaces[2], openCubeFaces[1]];
  const openCube = soup(Float32Array.from(openCubeFaces.flatMap(vertex =>
    Array.from(cubeVertices.subarray(vertex * 3, vertex * 3 + 3)))));
  const cappedCube = runSafeOrderFinder(openCube, { mode: 'planeHunter', targetFaces: 96 });
  assertClosedAndConsistentlyWound(cappedCube);

  // Actual Marching Cubes output, through both new modes and the unchanged Stage adapter.
  const resolution = 24, extent = 1.4;
  const values = new Float32Array(resolution ** 3);
  for (const portal of [false, true]) {
    cfg.portalPunch = { enabled: portal, radius: 0.28, axis: 'z' };
    for (let z = 0; z < resolution; z++) for (let y = 0; y < resolution; y++) for (let x = 0; x < resolution; x++) {
      values[x + y * resolution + z * resolution ** 2] = evaluateBiomorphicSDF(
        (x - resolution / 2) * 2 * extent / resolution,
        (y - resolution / 2) * 2 * extent / resolution,
        (z - resolution / 2) * 2 * extent / resolution, sphere, cfg);
    }
    const extracted = extractSurface({ values, resolution, extent }, ['Test sphere']);
    for (const mode of ['planeHunter', 'vertexClustering'] as const) {
      const mesh = runSafeOrderFinder(soup(extracted.positions), { mode, targetFaces: 96 });
      assertClean(mesh);
      const flat = new Float32Array(mesh.indices.length * 3);
      mesh.indices.forEach((index, i) => flat.set(mesh.positions.subarray(index * 3, index * 3 + 3), i * 3));
      const stage = workshopMeshToRenderData({ ...extracted, positions: flat, triangleCount: mesh.indices.length / 3 }, 'sdf:test');
      assert(stage.fillPositions.every(Number.isFinite));
      assert.equal(stage.faceCount, mesh.indices.length / 3);
      for (const op of ['a', 'k', 'd', 'g']) {
        const operated = buildGeneratedConwayRenderData(stage, op, `${op}sdf:test`);
        assert(operated.fillPositions.length > 0 && operated.fillPositions.every(Number.isFinite));
      }
      console.log(`PASS ${mode}, portal=${portal}: ${mesh.indices.length / 3} clean triangles, Stage buffers valid`);
    }
  }

  // Exercise the real worker branch for each new mode, including the new config fields.
  const messages: { id: number; type: string; mesh?: WorkshopMesh; message?: string }[] = [];
  const scope = { postMessage: (message: typeof messages[number]) => messages.push(message), onmessage: null as unknown };
  Object.assign(globalThis, { self: scope });
  await import('./workshop.worker');
  const onmessage = scope.onmessage as (event: { data: { id: number; type: string; input: WorkshopInput } }) => Promise<void>;
  for (const [i, mode] of (['planeHunter', 'vertexClustering'] as const).entries()) {
    await onmessage({ data: { id: i + 1, type: 'generate', input: {
      sources: [{ recipe: 'C', weight: 1 }], stretch: [1, 1, 1], resolution: 24, smooth: 0,
      cruncherMode: mode, targetFaces: 96, biomorphicConfig: structuredClone(DEFAULT_BIOMORPHIC_CONFIG),
    } } });
    const result = messages.find(m => m.id === i + 1 && m.type === 'result');
    assert(result?.mesh?.positions.every(Number.isFinite), JSON.stringify(messages.filter(m => m.type === 'error')));
    assert(result.mesh.triangleCount > 0);
  }
  await onmessage({ data: { id: 3, type: 'generate', input: {
    sources: [{ recipe: 'C', weight: 1 }], stretch: [2, 2, 2], resolution: 24, smooth: 0,
    cruncherMode: 'planeHunter', targetFaces: 96, biomorphicConfig: structuredClone(DEFAULT_BIOMORPHIC_CONFIG),
  } } });
  const borderResult = messages.find(message => message.id === 3 && message.type === 'result');
  assert(borderResult?.mesh?.positions.every(Number.isFinite), JSON.stringify(messages.filter(m => m.type === 'error')));
  assert(borderResult.mesh.triangleCount > 0, 'A shape reaching the SDF box edge must still produce a sealed preview mesh.');
  const borderStage = workshopMeshToRenderData(borderResult.mesh, 'sdf:border-test');
  for (const op of ['a', 'k', 'd', 'g']) {
    const operated = buildGeneratedConwayRenderData(borderStage, op, `${op}sdf:border-test`);
    assert(operated.fillPositions.length > 0 && operated.fillPositions.every(Number.isFinite));
  }
  const ui = readFileSync(new URL('./BiomorphicPedalboard.tsx', import.meta.url), 'utf8');
  assert(ui.includes("['fullness', 'Fullness', -0.85, 0.65"));
  assert(ui.includes("['facetCount', 'Facet Count', 6, 24, 2]"));
  assert(ui.includes("modeField: 'axis'"));
  console.log('PASS: pedal math, defaults, all portal axes, fullness endpoints, adjacency welding, degenerate cleanup, Conway operations on Portal Punch, boundary-sealed worker output, Stage and real worker integration.');
}
void main().catch(error => { console.error(error); process.exitCode = 1; });
