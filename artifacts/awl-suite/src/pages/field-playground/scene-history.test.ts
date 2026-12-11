import assert from "node:assert/strict";
import { SceneHistory, type PlaygroundScene } from "./scene-history";

const scene = (id: number): PlaygroundScene => ({
  sources: [{ id, x: id / 10, y: .5, strength: .6, radius: .24 }],
  bodies: { items: [], selectedIndex: null },
  aspect: "widescreen",
  boundary: "toroidal",
  selectedSourceId: id,
});
const history = new SceneHistory();
const a = scene(1), b = scene(2), c = scene(3), d = scene(4);
history.commit(a, b);
history.commit(b, c);
history.commit(c, d);
assert.equal(history.canUndo, true);
assert.deepEqual(history.undo(d), c);
assert.deepEqual(history.undo(c), b);
assert.deepEqual(history.undo(b), null, "only two actions are retained");
assert.deepEqual(history.redo(b), c);
assert.deepEqual(history.redo(c), d);
assert.equal(history.canRedo, false);
history.commit(d, a);
assert.equal(history.canRedo, false, "a new edit clears the redo branch");
console.log("Two-action scene undo/redo, redo invalidation and history cap passed.");
