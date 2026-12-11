import assert from "node:assert/strict";
import { createDanzerPatch } from "../../danzer-geometry";
import { createDanzerContourSeed, createHeisenbergContourSeed } from "./danzer-source-adapter";

const seed = createDanzerContourSeed(createDanzerPatch(2), 2);
assert.equal(seed.tileCount, 61);
assert.equal(seed.sources.length, 46, "the shared corners of adjacent Danzer triangles become one source each");
assert.ok(seed.triangleGuides.length > seed.sources.length);
assert.ok(seed.sources.every(source =>
  source.x >= 0.08 && source.x <= 0.92 && source.y >= 0.08 && source.y <= 0.92));
assert.ok(seed.triangleGuides.every(guide =>
  Number.isFinite(guide.x) && Number.isFinite(guide.y) && guide.edgeLength > 0));

const longestSourceEdge = Math.max(...seed.triangleGuides.map(guide => guide.edgeLength));
const shortestSourceEdge = Math.min(...seed.triangleGuides.map(guide => guide.edgeLength));
assert.ok(longestSourceEdge / shortestSourceEdge > 1.5, "the adapter preserves Danzer's multiple triangle scales");

const highestLevel = createDanzerContourSeed(createDanzerPatch(5), 5);
assert.equal(highestLevel.tileCount, 29_196);
assert.equal(highestLevel.sources.length, 17_553, "the highest level transfers every unique vertex without point dropping");
assert.ok(highestLevel.triangleGuides.length > highestLevel.sources.length);

const genericSeed = createHeisenbergContourSeed([
  { id: "left", vertices: [{ x: 0, y: 0 }, { x: 2, y: 0 }, { x: 2, y: 1 }, { x: 0, y: 1 }] },
  { id: "right", vertices: [{ x: 2, y: 0 }, { x: 4, y: 0 }, { x: 4, y: 1 }, { x: 2, y: 1 }] },
], "Generic polygon view");
assert.equal(genericSeed.sourceLabel, "Generic polygon view");
assert.equal(genericSeed.tileCount, 2);
assert.equal(genericSeed.sources.length, 6, "shared vertices deduplicate across different polygon families");
assert.equal(genericSeed.triangleGuides.length, 7, "each actual polygon edge contributes one unique midpoint guide");
assert.equal(genericSeed.sourceFrame.aspect, "widescreen");
console.log("Danzer source adapter tests passed", {
  tiles: seed.tileCount,
  uniqueVertices: seed.sources.length,
  exactEdgeGuides: seed.triangleGuides.length,
  highestLevelVertices: highestLevel.sources.length,
  genericSharedEdgeVertices: genericSeed.sources.length,
});
