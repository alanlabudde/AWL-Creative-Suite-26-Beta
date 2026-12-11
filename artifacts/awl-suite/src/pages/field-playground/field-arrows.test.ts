import assert from "node:assert/strict";
import { arrowGeometry, periodicOffsets } from "./field-arrows";

const center = { x: 40, y: 70 };
const direction = { x: 0.6, y: 0.8 };
for (const length of [1, 7, 100, 444]) {
  for (const width of [0.5, 1, 5]) {
    const arrow = arrowGeometry(center, direction, length, width, 12);
    const base = { x: (arrow.left.x + arrow.right.x) / 2, y: (arrow.left.y + arrow.right.y) / 2 };
    assert.ok(Math.abs(Math.hypot(arrow.tip.x - base.x, arrow.tip.y - base.y) - 12) < 1e-10);
    assert.ok(Math.abs(Math.hypot(arrow.left.x - arrow.right.x, arrow.left.y - arrow.right.y) - 10.08) < 1e-10);
  }
}

// Compare the optimized range with a brute-force periodic neighborhood, including
// corner crossings and arrowheads several times larger than the tile.
for (const size of [0, 5, 444, 1332]) {
  for (const position of [{ x: 2, y: 2 }, { x: 159, y: 89 }, { x: 80, y: 45 }]) {
    const { bounds } = arrowGeometry(position, direction, 444, 5, size);
    const actual = periodicOffsets(bounds, 160, 90, true);
    const expected: typeof actual = [];
    for (let y = -30; y <= 30; y++) {
      for (let x = -30; x <= 30; x++) {
        if (bounds.maxX + x * 160 >= 0 && bounds.minX + x * 160 <= 160 &&
            bounds.maxY + y * 90 >= 0 && bounds.minY + y * 90 <= 90) {
          expected.push({ x: x * 160, y: y * 90 });
        }
      }
    }
    // Normalize negative zero in both lists.
    assert.equal(JSON.stringify(actual), JSON.stringify(expected));
    assert.deepEqual(periodicOffsets(bounds, 160, 90, false), [{ x: 0, y: 0 }]);
  }
}
console.log("Arrowhead independence and arbitrary-size toroidal bounds passed.");
