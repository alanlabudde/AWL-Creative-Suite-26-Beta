import assert from "node:assert/strict";
import test from "node:test";
import { MonophonicWordOwnership } from "./MonophonicWordOwnership";

test("a new word synchronously releases the previous instrument voice", () => {
  const owner = new MonophonicWordOwnership();
  const releases: string[] = [];
  const firstToken = owner.beginWord();
  owner.setInstrumentRelease(firstToken, () => releases.push("first"));

  const secondToken = owner.beginWord();

  assert.equal(secondToken, firstToken + 1);
  assert.deepEqual(releases, ["first"]);
  assert.equal(owner.isCurrent(firstToken), false);
  assert.equal(owner.isCurrent(secondToken), true);
});

test("stale word callbacks cannot release the current instrument voice", () => {
  const owner = new MonophonicWordOwnership();
  const releases: string[] = [];
  const firstToken = owner.beginWord();
  owner.setInstrumentRelease(firstToken, () => releases.push("first"));
  const secondToken = owner.beginWord();
  owner.setInstrumentRelease(secondToken, () => releases.push("second"));

  owner.releaseInstrument(firstToken);

  assert.deepEqual(releases, ["first"]);
  owner.releaseInstrument(secondToken);
  assert.deepEqual(releases, ["first", "second"]);
});

test("late instrument creation for a stale token is released immediately", () => {
  const owner = new MonophonicWordOwnership();
  const releases: string[] = [];
  const staleToken = owner.beginWord();
  owner.beginWord();

  assert.equal(owner.setInstrumentRelease(staleToken, () => releases.push("stale")), false);
  assert.deepEqual(releases, ["stale"]);
});

test("cancel releases the active voice once and invalidates its callbacks", () => {
  const owner = new MonophonicWordOwnership();
  const releases: string[] = [];
  const token = owner.beginWord();
  owner.setInstrumentRelease(token, () => releases.push("active"));

  owner.cancel();
  owner.releaseInstrument(token);

  assert.deepEqual(releases, ["active"]);
  assert.equal(owner.isCurrent(token), false);
});
