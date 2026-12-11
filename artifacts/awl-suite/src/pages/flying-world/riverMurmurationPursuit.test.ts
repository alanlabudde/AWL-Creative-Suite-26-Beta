import assert from "node:assert/strict";
import test from "node:test";
import {
  MURMURATION_CENTER as C, MURMURATION_MAX_PARENT_SPEED, MURMURATION_RADII,
  RiverMurmurationSimulation,
} from "./riverMurmuration.ts";
import { getMurmurationParentScale, getMurmurationShipContact } from "./riverMurmurationPursuit.ts";
import { getMurmurationStrobePeriod } from "./riverMurmurationStrobe.ts";

function focusedSimulation(strength = -500) {
  const sim = new RiverMurmurationSimulation(675);
  sim.setTier("turbo");
  sim.setDistribution({ attractRepel: strength, collisionStrength: 0 });
  sim.parentVelocities.fill(0);
  return sim;
}
function place(sim: RiverMurmurationSimulation, x: number, y: number, z: number) {
  sim.parentPositions.set([x, y, z], 0);
  sim.parentHomes.set([x, y, z], 0);
}

test("strong attraction catches a moderate ship and follows beyond the old swarm boundary", () => {
  const sim = focusedSimulation();
  place(sim, C.x - 40, C.y + 12, C.z + 10);
  let largestSpeed = 0, gap = Infinity;
  for (let frame = 0; frame < 600; frame++) {
    const time = frame * .05;
    const ship = { x: C.x + 12 * time, y: C.y, z: C.z };
    sim.step(.05, time, 0, 0, ship, { x: 12, y: 0, z: 0 });
    largestSpeed = Math.max(largestSpeed, Math.hypot(...sim.parentVelocities.slice(0, 3)));
    gap = Math.hypot(sim.parentPositions[0] - ship.x, sim.parentPositions[1] - ship.y, sim.parentPositions[2] - ship.z);
  }
  assert.ok(gap < 6, `parents should gather close and keep following, not return home: final gap ${gap}`);
  assert.ok(sim.parentPositions[0] > C.x + MURMURATION_RADII.x * 1.18,
    "a following parent must be allowed beyond the old ellipsoid wall");
  assert.ok(largestSpeed <= MURMURATION_MAX_PARENT_SPEED + .001);
  assert.ok(sim.getFollowingVisibility({ x: C.x + 12 * 29.95, y: C.y, z: C.z }) > .99,
    "nearby followers must not disappear merely because the ship left the original cloud");
});

test("Nuclear-speed movement outruns finite parent pursuit without teleporting followers", () => {
  const sim = focusedSimulation();
  place(sim, C.x - 8, C.y, C.z);
  let maxSpeed = 0;
  for (let frame = 0; frame < 200; frame++) {
    const time = frame * .05;
    sim.step(.05, time, 0, 0, { x: C.x + 180 * time, y: C.y, z: C.z }, { x: 180, y: 0, z: 0 });
    maxSpeed = Math.max(maxSpeed, Math.hypot(...sim.parentVelocities.slice(0, 3)));
  }
  assert.ok(180 * 9.95 - sim.parentPositions[0] > 1000);
  assert.ok(maxSpeed <= MURMURATION_MAX_PARENT_SPEED + .001);
  assert.equal(sim.getFollowingVisibility({ x: C.x + 180 * 9.95, y: C.y, z: C.z }), 0);
});

test("invisible trail guidance pulls inward and advances along a rising 3-D route", () => {
  const sim = focusedSimulation();
  const route = [
    { x: -60, y: C.y, z: C.z }, { x: -40, y: C.y, z: C.z },
    { x: -20, y: C.y, z: C.z }, { x: 0, y: C.y, z: C.z },
    { x: 20, y: C.y + 20, z: C.z + 20 }, { x: 20, y: C.y + 40, z: C.z + 40 },
  ];
  route.forEach((point, index) => sim.step(.05, index * .5, 0, 0, point, { x: 0, y: 0, z: 0 }, 0, index * .5));
  place(sim, -40, C.y + 5, C.z + 10);
  for (let frame = 0; frame < 160; frame++) {
    const time = 2.5 + frame * .05;
    sim.step(.05, time, 0, 0, { x: 2000, y: 2000, z: 2000 },
      { x: 0, y: 0, z: 0 }, 1, time, route[route.length - 1]);
  }
  assert.ok(sim.parentPositions[0] > 0, "the parent should advance toward the trail's newer end");
  assert.ok(sim.parentPositions[1] > C.y + 15, "following must turn upward in 3-D");
  assert.ok(sim.parentPositions[2] > C.z + 15, "following must turn along the depth axis too");
});

test("contact uses the oriented hull and visible parent size, not the attraction radius", () => {
  assert.equal(getMurmurationShipContact(2, 0, 0, 0).touching, false);
  assert.equal(getMurmurationShipContact(0, 0, 3, 0).touching, true);
  const yaw = { x: 0, y: Math.SQRT1_2, z: 0, w: Math.SQRT1_2 };
  assert.equal(getMurmurationShipContact(3, 0, 0, 0, yaw).touching, true);
  assert.equal(getMurmurationShipContact(0, 0, 3, 0, yaw).touching, false);
  assert.equal(getMurmurationShipContact(2, 0, 0, 1).touching, true);
  assert.equal(getMurmurationShipContact(60, 0, 0, 1).touching, false);
  assert.equal(getMurmurationParentScale(0, 4, 100, 0), 4);
});

test("red contact holds briefly after separation; approach proximity is independent of attraction", () => {
  const sim = focusedSimulation(0);
  sim.setTrailLengthSeconds(0);
  place(sim, C.x, C.y, C.z);
  sim.step(.05, 0, 0, 0, C, { x: 0, y: 0, z: 0 });
  assert.ok(sim.parentContactSeconds[0] > .5);
  assert.ok(sim.parentShipProximity[0] > .99);
  place(sim, C.x + 120, C.y, C.z);
  sim.step(.05, .05, 0, 0, C, { x: 0, y: 0, z: 0 });
  assert.ok(sim.parentContactSeconds[0] > 0);
  for (let frame = 0; frame < 15; frame++) sim.step(.05, .1 + frame * .05, 0, 0, C, { x: 0, y: 0, z: 0 });
  assert.equal(sim.parentContactSeconds[0], 0);
  assert.equal(sim.parentShipProximity[0], 0);
});

test("approach blinking speeds up smoothly and stays below two white flashes per second", () => {
  assert.equal(getMurmurationStrobePeriod(0), 2.4);
  assert.ok(Math.abs(getMurmurationStrobePeriod(1) - .8) < 1e-8);
  assert.ok(getMurmurationStrobePeriod(.8) < getMurmurationStrobePeriod(.2));
  assert.ok(getMurmurationStrobePeriod(100) >= .8 - 1e-8);
  assert.equal(getMurmurationStrobePeriod(NaN), 2.4);
});
