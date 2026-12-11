import assert from "node:assert/strict";
import test from "node:test";
import { parseZzfxBridgeEvent, ZZFX_BRIDGE_CHANNEL } from "./zzfxBridge";

test("accepts valid note events from the ZZFXMOD bridge", () => {
  assert.deepEqual(parseZzfxBridgeEvent({
    channel: ZZFX_BRIDGE_CHANNEL,
    type: "note-on",
    pointerId: 3,
    midiNote: 60,
    velocity: 0.72,
  }), {
    type: "note-on",
    pointerId: 3,
    midiNote: 60,
    velocity: 0.72,
  });
});

test("rejects malformed or unrelated bridge messages", () => {
  assert.equal(parseZzfxBridgeEvent({ channel: "other", type: "ready" }), null);
  assert.equal(parseZzfxBridgeEvent({
    channel: ZZFX_BRIDGE_CHANNEL,
    type: "note-on",
    pointerId: 3,
    midiNote: 200,
    velocity: 0.72,
  }), null);
  assert.equal(parseZzfxBridgeEvent({
    channel: ZZFX_BRIDGE_CHANNEL,
    type: "instrument-level",
    level: Number.NaN,
  }), null);
});
