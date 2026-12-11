import assert from "node:assert/strict";
import { PerspectiveCamera, Vector3 } from "three";
import {
  getCompassCardinalPositions,
  computeAirSpeed,
  computeFlightAltitude,
  mapPausedJoystickLook,
  readFlightPadAxes,
  resolveScreenVerticalManeuver,
  shapePilotStickInput,
  stepEasyFlight,
} from "./flightModels";

const neutral = stepEasyFlight({
  heading: 0,
  turn: 0,
  climb: 0,
  thrust: 0,
  rocketMode: false,
  deltaSeconds: 1 / 60,
});
assert.equal(neutral.heading, 0);
assert.equal(neutral.accelerationX, 0);
assert.equal(neutral.accelerationY, 0);
assert.equal(neutral.accelerationZ, 0);

const forward = stepEasyFlight({
  heading: Math.PI / 2,
  turn: 0,
  climb: 0,
  thrust: 100,
  rocketMode: false,
  deltaSeconds: 1 / 60,
});
assert.ok(forward.accelerationX > 6.49);
assert.ok(Math.abs(forward.accelerationZ) < 1e-9);

const reverse = stepEasyFlight({
  heading: Math.PI / 2,
  turn: 0,
  climb: 0,
  thrust: -100,
  rocketMode: false,
  deltaSeconds: 1 / 60,
});
assert.ok(reverse.accelerationX < -6.49);
assert.ok(Math.abs(reverse.accelerationZ) < 1e-9);

const turning = stepEasyFlight({
  heading: 0,
  turn: 1,
  climb: 0,
  thrust: 0,
  rocketMode: false,
  deltaSeconds: 1 / 60,
});
assert.ok(turning.heading < 0, "positive/right input should turn toward the craft's camera-right side");
assert.ok(Math.abs(turning.accelerationX) < 1e-9);
const normalStickTurn = shapePilotStickInput(1, 0);
assert.ok(normalStickTurn.turn > 0 && normalStickTurn.turn < 0.4,
  "ordinary stick travel should turn more gently than the old full-deflection response");
const fastStickTurn = shapePilotStickInput(2.7, 0);
assert.equal(fastStickTurn.turn, 2, "dragging beyond the pad should reach the faster turn range");
assert.equal(shapePilotStickInput(-2.7, 0).turn, -2, "left overtravel should match right overtravel");
assert.ok(shapePilotStickInput(0, 0.6).climb > 0.6,
  "pull-back climb should be slightly stronger than before");
assert.equal(shapePilotStickInput(0, 1).climb, 1,
  "ordinary vertical stick travel should preserve its existing response");
assert.equal(shapePilotStickInput(0, 1.45).climb, 1,
  "extra vertical authority should begin only after the pad edge");
assert.ok(shapePilotStickInput(0, 1.8).climb > 1,
  "dragging below the pad should add extra climb");
assert.equal(shapePilotStickInput(0, 2.7).climb, 2.45,
  "vertical drag beyond the pad should reach the stronger climb range");
assert.equal(shapePilotStickInput(0, -2.7).climb, -2.45,
  "vertical overtravel should provide matching descent");
assert.deepEqual(mapPausedJoystickLook(0, 0), { yawRadians: 0, pitchRadians: 0 },
  "a released or centered joystick returns to the normal forward view");
assert.equal(mapPausedJoystickLook(0, -1).pitchRadians > 0, true,
  "pulling straight up looks toward the sky");
assert.ok(mapPausedJoystickLook(0, 1).pitchRadians < -Math.PI / 2 + 0.02,
  "pushing straight down can look almost vertically down");
assert.ok(mapPausedJoystickLook(-1, 0).yawRadians > 0,
  "left input looks left");
assert.ok(mapPausedJoystickLook(1, 0).yawRadians < 0,
  "right input looks right");
assert.ok(Math.abs(mapPausedJoystickLook(1, 1).yawRadians - Math.PI) < 1e-12,
  "the lower-right diagonal looks directly behind without tilting down");
assert.ok(mapPausedJoystickLook(-1, 1).yawRadians > 0
  && mapPausedJoystickLook(-1, 1).pitchRadians < 0,
"other diagonals combine horizontal and vertical looking");
assert.ok(mapPausedJoystickLook(0.5, 0.5).yawRadians < Math.PI,
  "a partial backward pull moves smoothly toward the full look-behind angle");
assert.equal(resolveScreenVerticalManeuver(40, 240, 800, null), null,
  "a short drag from the top edge should not trigger the boost");
assert.equal(resolveScreenVerticalManeuver(40, 310, 800, null), "climb",
  "a long downward drag from the top edge should trigger the climb");
assert.equal(resolveScreenVerticalManeuver(400, 740, 800, null), null,
  "a long drag from the center should remain ordinary joystick input");
assert.equal(resolveScreenVerticalManeuver(760, 500, 800, null), "dive",
  "a long upward drag from the bottom edge should trigger the dive");
assert.equal(resolveScreenVerticalManeuver(40, 80, 800, "climb"), null,
  "returning near the original touch point should end the maneuver");
const northHeading = getCompassCardinalPositions(0);
assert.equal(northHeading.find(marker => marker.cardinal === "N")?.positionPercent, 50,
  "North should center when heading north");
assert.equal(northHeading.find(marker => marker.cardinal === "E")?.positionPercent, 96,
  "East should move near the right edge when heading north");
assert.equal(northHeading.find(marker => marker.cardinal === "W")?.positionPercent, 4,
  "West should move near the left edge when heading north");
assert.equal(northHeading.find(marker => marker.cardinal === "S")?.visible, false,
  "South should disappear when behind the craft");
assert.equal(getCompassCardinalPositions(90).find(marker => marker.cardinal === "E")?.positionPercent, 50,
  "East should center when heading east");
assert.ok(Math.abs(computeAirSpeed(
  { x: 100, y: 0, z: 20 },
  { x: 10, y: 0, z: -2 },
) - Math.hypot(90, 22)) < 1e-12, "airspeed should subtract local wind from world velocity");
assert.deepEqual(computeFlightAltitude(10, 252.9767), {
  meters: 262.9767,
  reference: "MSL",
});
assert.deepEqual(computeFlightAltitude(10, null), { meters: 10, reference: "SIM" });
const pilotCamera = new PerspectiveCamera();
pilotCamera.lookAt(0, 0, 1);
const pilotRight = new Vector3(1, 0, 0).applyQuaternion(pilotCamera.quaternion);
const steered = stepEasyFlight({
  heading: 0, turn: 1, climb: 0, thrust: 100, rocketMode: false, deltaSeconds: 0.05,
});
assert.ok(new Vector3(steered.accelerationX, 0, steered.accelerationZ).dot(pilotRight) > 0,
  "right-stick thrust must point to the right in the actual +Z pilot view");

const vertical = stepEasyFlight({
  heading: 0,
  turn: 0,
  climb: -2,
  thrust: 0,
  rocketMode: false,
  deltaSeconds: 1 / 60,
});
assert.equal(vertical.accelerationY, -9.6);

const rocket = stepEasyFlight({
  heading: 0,
  turn: 0,
  climb: 0,
  thrust: 100,
  rocketMode: true,
  deltaSeconds: 1 / 60,
});
assert.ok(rocket.accelerationZ > 22.74, "rocket mode adds substantially more forward acceleration");
const nuclear = stepEasyFlight({
  heading: 0,
  turn: 0,
  climb: 0,
  thrust: 100,
  rocketMode: false,
  nuclearMode: true,
  deltaSeconds: 1 / 60,
});
assert.ok(nuclear.accelerationZ > rocket.accelerationZ * 2,
  "nuclear thrust must accelerate more than twice as strongly as rocket mode");
const ultraNuclear = stepEasyFlight({
  heading: 0,
  turn: 0,
  climb: 0,
  thrust: 100,
  rocketMode: false,
  nuclearMode: true,
  ultraNuclearLevel: 6,
  deltaSeconds: 1 / 60,
});
assert.ok(ultraNuclear.accelerationZ > nuclear.accelerationZ * 2,
  "maximum ultra-nuclear mode must add enough thrust to reach its higher speed cap");

assert.deepEqual(readFlightPadAxes(new Set(["9"])), { turn: 1, climb: 1 });
assert.deepEqual(readFlightPadAxes(new Set(["3"])), { turn: 1, climb: -1 });
assert.deepEqual(readFlightPadAxes(new Set(["7"])), { turn: -1, climb: 1 });
assert.deepEqual(readFlightPadAxes(new Set(["1"])), { turn: -1, climb: -1 });
assert.deepEqual(readFlightPadAxes(new Set(["5", "8", "6"])), { turn: 0, climb: 0 });
assert.deepEqual(readFlightPadAxes(new Set(["4", "6"])), { turn: 0, climb: 0 });

console.log("Easy flight control checks passed.");
