import assert from "node:assert/strict";
import test from "node:test";
import * as THREE from "three";
import { createConstellationOverlay } from "./flightHud.ts";

test("constellation lines respect foreground scene depth", () => {
  const overlay = createConstellationOverlay({
    linePositions: new Float32Array([1, 0, 0, 0, 1, 0]),
    labels: [],
  });
  const lines = overlay.getObjectByName("flying-world-constellation-lines") as THREE.LineSegments;
  const material = lines.material as THREE.LineBasicMaterial;

  assert.equal(material.depthTest, true);
  assert.equal(material.depthWrite, false);

  lines.geometry.dispose();
  material.dispose();
});
