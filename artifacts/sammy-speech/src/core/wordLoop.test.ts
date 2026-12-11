import assert from "node:assert/strict";
import test from "node:test";
import { resolveKeyboardUnitIndex, shouldRepeatKeyboardUnit } from "./wordLoop";

test("loop repeats only its selected unit without advancing the next-word cursor", () => {
  assert.equal(resolveKeyboardUnitIndex(4, 3, true), 3);
  assert.equal(resolveKeyboardUnitIndex(4, 3, false), 4);
  assert.equal(shouldRepeatKeyboardUnit(true, 3, 3), true);
  assert.equal(shouldRepeatKeyboardUnit(true, 3, 4), false);
  assert.equal(shouldRepeatKeyboardUnit(false, 3, 3), false);
});
