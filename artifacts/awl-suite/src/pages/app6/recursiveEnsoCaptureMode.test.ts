import assert from "node:assert/strict";
import { getManualDrawRoute } from "./recursiveEnsoCaptureMode";

assert.equal(getManualDrawRoute("motif", true, true), "freehand",
  "motif capture must route pointer drags through freehand Enso drawing");
assert.equal(getManualDrawRoute("guide", false, true), "freehand",
  "guide capture must route pointer drags through freehand Enso drawing");
assert.equal(getManualDrawRoute(null, true, true), "bezier",
  "without capture, Bézier remains the higher-priority manual mode");
assert.equal(getManualDrawRoute(null, false, true), "line-segment",
  "without capture, line-segment drawing remains unchanged");
assert.equal(getManualDrawRoute(null, false, false), "freehand",
  "ordinary manual drawing remains freehand");
