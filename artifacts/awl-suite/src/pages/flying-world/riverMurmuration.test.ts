import assert from "node:assert/strict";
import test from "node:test";
import {
  clampMurmurationGridResolution,
  clampMurmurationDistribution,
  evaluateMurmurationFlow,
  getMurmurationTierSettings,
  MURMURATION_CENTER,
  MURMURATION_CHILD_BRIGHTNESS,
  MURMURATION_DEFAULT_DISTRIBUTION,
  MURMURATION_DEFAULT_TRAIL_SECONDS,
  MURMURATION_MAX_TRAIL_SECONDS,
  MURMURATION_MAX_PARENTS,
  MURMURATION_PARENT_TINTS,
  MURMURATION_RADII,
  MURMURATION_SHIP_FIELD_REACH,
  MURMURATION_SHIP_SHELL_RADIUS,
  MURMURATION_TRAIL_FIELD_REACH,
  MURMURATION_TRAIL_SAMPLE_INTERVAL_SECONDS,
  MURMURATION_TRAIL_SAMPLE_CAPACITY,
  MURMURATION_WATER_SURFACE_Y,
  RiverMurmurationSimulation,
  sampleMurmurationGrid,
  smoothMurmurationFade,
} from "./riverMurmuration.ts";

test("Giraffe tiers cap the instance count and raymarch work", () => {
  assert.deepEqual(getMurmurationTierSettings("turbo"), {
    childCount: 384, parentCount: 16, instanceCount: 400, maxRaymarchSteps: 14,
  });
  assert.deepEqual(getMurmurationTierSettings("balanced"), {
    childCount: 1152, parentCount: 48, instanceCount: 1200, maxRaymarchSteps: 20,
  });
  assert.deepEqual(getMurmurationTierSettings("full"), {
    childCount: 2688, parentCount: 112, instanceCount: 2800, maxRaymarchSteps: 28,
  });
  for (const tier of ["turbo", "balanced", "full"] as const) {
    const settings = getMurmurationTierSettings(tier);
    assert.equal(settings.instanceCount, settings.childCount + settings.parentCount);
    assert.ok(settings.parentCount <= MURMURATION_MAX_PARENTS);
  }
});

test("the swarm ellipsoid stays above the configured river surface", () => {
  const clearance = MURMURATION_CENTER.y - MURMURATION_RADII.y - MURMURATION_WATER_SURFACE_Y;
  assert.ok(clearance >= Math.max(2, MURMURATION_RADII.y * 0.25));
});

test("children are grouped under sparse parents and retain both SDF shape types", () => {
  const sim = new RiverMurmurationSimulation(7);
  sim.setTier("balanced");
  assert.equal(sim.childCount, 1152);
  assert.equal(sim.parentCount, 48);
  assert.equal(sim.instanceCount, 1200);
  assert.equal(sim.childParent[0], 0);
  assert.equal(sim.childParent[23], 0);
  assert.equal(sim.childParent[24], 1);
  const octahedra = sim.childShapeKinds.slice(0, sim.childCount).filter(shape => shape === 1).length;
  const octahedronShare = octahedra / sim.childCount;
  assert.ok(octahedronShare >= 0.2 && octahedronShare <= 0.35);
});

test("distribution sliders clamp to their ranges and Original restores the starting settings", () => {
  const sim = new RiverMurmurationSimulation(12);
  assert.deepEqual(sim.distributionSettings, MURMURATION_DEFAULT_DISTRIBUTION);
  assert.deepEqual(clampMurmurationDistribution({
    swarmSpread: -10,
    groupDistribution: 500,
    childSpread: Number.NaN,
    collisionStrength: 55,
  }), {
    swarmSpread: 60,
    groupDistribution: 150,
    childSpread: 100,
    collisionStrength: 55,
    objectSize: 100,
    sizeVariation: 0,
    objectBlur: 0,
    attractRepel: 0,
  });
  sim.setDistribution({ swarmSpread: 140, childSpread: 165, collisionStrength: 20 });
  assert.deepEqual(sim.resetDistribution(), MURMURATION_DEFAULT_DISTRIBUTION);
});

test("object controls clamp to safe broad ranges and keep attraction neutral by default", () => {
  assert.deepEqual(MURMURATION_DEFAULT_DISTRIBUTION, {
    swarmSpread: 100,
    groupDistribution: 100,
    childSpread: 100,
    collisionStrength: 100,
    objectSize: 100,
    sizeVariation: 0,
    objectBlur: 0,
    attractRepel: 0,
  });
  assert.deepEqual(clampMurmurationDistribution({
    objectSize: 5_000,
    sizeVariation: -5,
    objectBlur: 125,
    attractRepel: -750,
  }), {
    ...MURMURATION_DEFAULT_DISTRIBUTION,
    objectSize: 1_000,
    objectBlur: 100,
    attractRepel: -500,
  });
});

test("the default trail window and maximum sample count stay bounded", () => {
  const sim = new RiverMurmurationSimulation(12);
  assert.equal(MURMURATION_DEFAULT_TRAIL_SECONDS, 30);
  assert.equal(sim.setTrailLengthSeconds(100), MURMURATION_MAX_TRAIL_SECONDS);
  assert.equal(sim.setTrailLengthSeconds(-1), 0);
  assert.equal(MURMURATION_SHIP_FIELD_REACH, 10);
  assert.equal(MURMURATION_TRAIL_FIELD_REACH, 250);
  assert.equal(MURMURATION_TRAIL_SAMPLE_CAPACITY, 128);
  assert.ok(
    MURMURATION_TRAIL_SAMPLE_CAPACITY
      > MURMURATION_MAX_TRAIL_SECONDS / MURMURATION_TRAIL_SAMPLE_INTERVAL_SECONDS,
    "the bounded sample array should cover the full trail window",
  );
  sim.setTrailLengthSeconds(10);
  sim.step(0.05, 0.05, 0, 0, MURMURATION_CENTER, { x: 0, y: 0, z: 0 });
  sim.step(0.05, 0.2, 0, 0, MURMURATION_CENTER, { x: 0, y: 0, z: 0 });
  sim.step(0.05, 0.35, 0, 0, MURMURATION_CENTER, { x: 0, y: 0, z: 0 });
  assert.equal(sim.trailSamples.length, 1, "stationary time should not stack duplicate trail dots");
});

test("the trail keeps recording while the swarm itself is outside its visible fade", () => {
  const sim = new RiverMurmurationSimulation(16);
  sim.step(0.05, 0.05, 0, 0, MURMURATION_CENTER, { x: 0, y: 0, z: 0 }, 0, 0.05, {
    x: 0,
    y: 8,
    z: -3.15,
  });
  sim.step(0.05, 0.35, 0, 0, MURMURATION_CENTER, { x: 0, y: 0, z: 0 }, 0, 0.35, {
    x: 3,
    y: 8,
    z: -3.15,
  });
  assert.equal(sim.trailSamples.length, 2);
  assert.equal(sim.trailSamples[0].z, -3.15, "the optional trail source should be retained in world coordinates");
});

test("the trail is a rolling 30 seconds of supplied active-flight time", () => {
  const sim = new RiverMurmurationSimulation(17);
  sim.step(0.05, 0.5, 0, 0, { x: 0, y: 8, z: 0 }, { x: 0, y: 0, z: 0 }, 0, 0.5);
  sim.step(0.05, 15, 0, 0, { x: 10, y: 8, z: 0 }, { x: 0, y: 0, z: 0 }, 0, 15);
  sim.step(0.05, 31, 0, 0, { x: 20, y: 8, z: 0 }, { x: 0, y: 0, z: 0 }, 0, 31);
  assert.equal(sim.trailDurationSeconds, 30);
  assert.equal(sim.trailSamples[0].time, 15, "samples older than the rolling 30-second window should expire");
});

test("attract/repel moves parent groups toward or away from a tight ship shell", () => {
  const makeSimulation = (attractRepel: number) => {
    const sim = new RiverMurmurationSimulation(91);
    sim.setTier("turbo");
    sim.setDistribution({ collisionStrength: 0, attractRepel });
    const offset = 0;
    sim.parentPositions[offset] = MURMURATION_CENTER.x + 40;
    sim.parentPositions[offset + 1] = MURMURATION_CENTER.y;
    sim.parentPositions[offset + 2] = MURMURATION_CENTER.z;
    sim.parentHomes[offset] = sim.parentPositions[offset];
    sim.parentHomes[offset + 1] = sim.parentPositions[offset + 1];
    sim.parentHomes[offset + 2] = sim.parentPositions[offset + 2];
    sim.step(0.05, 1, 0, 0, { x: MURMURATION_CENTER.x + 49, y: MURMURATION_CENTER.y, z: MURMURATION_CENTER.z }, { x: 0, y: 0, z: 0 });
    return sim.parentVelocities[offset];
  };
  assert.ok(makeSimulation(-500) > 0, "attraction should pull the parent toward the airship");
  assert.ok(Math.abs(makeSimulation(0)) < 0.1, "neutral should add no slider-driven force");
  assert.ok(makeSimulation(500) < 0, "repulsion should push the parent away from the airship");

  const insideShell = new RiverMurmurationSimulation(92);
  insideShell.setTier("turbo");
  insideShell.setDistribution({ collisionStrength: 0, attractRepel: -500 });
  const offset = 0;
  insideShell.parentPositions[offset] = MURMURATION_CENTER.x + 0.5;
  insideShell.parentPositions[offset + 1] = MURMURATION_CENTER.y;
  insideShell.parentPositions[offset + 2] = MURMURATION_CENTER.z;
  insideShell.parentHomes[offset] = insideShell.parentPositions[offset];
  insideShell.parentHomes[offset + 1] = insideShell.parentPositions[offset + 1];
  insideShell.parentHomes[offset + 2] = insideShell.parentPositions[offset + 2];
  insideShell.step(
    0.05,
    1,
    0,
    0,
    MURMURATION_CENTER,
    { x: 0, y: 0, z: 0 },
  );
  assert.equal(MURMURATION_SHIP_SHELL_RADIUS, 1.18);
  assert.ok(insideShell.parentVelocities[offset] > 0, "attraction should push outward when inside the ship clearance shell");
});

test("the ship repulsion field is tight while the remembered trail retains broad reach", () => {
  assert.equal(MURMURATION_SHIP_FIELD_REACH, 10);
  assert.equal(MURMURATION_TRAIL_FIELD_REACH, 250);
  const run = (attractRepel: number) => {
    const sim = new RiverMurmurationSimulation(96);
    sim.setTier("turbo");
    sim.setDistribution({ collisionStrength: 0, attractRepel });
    const offset = 0;
    sim.parentPositions[offset] = MURMURATION_CENTER.x + 100;
    sim.parentPositions[offset + 1] = MURMURATION_CENTER.y;
    sim.parentPositions[offset + 2] = MURMURATION_CENTER.z;
    sim.parentHomes[offset] = sim.parentPositions[offset];
    sim.parentHomes[offset + 1] = sim.parentPositions[offset + 1];
    sim.parentHomes[offset + 2] = sim.parentPositions[offset + 2];
    sim.setTrailLengthSeconds(0);
    sim.step(0.05, 1, 0, 0, MURMURATION_CENTER, { x: 0, y: 0, z: 0 });
    return Array.from(sim.parentVelocities.slice(0, 3));
  };
  assert.deepEqual(run(500), run(0), "the ship's continuous field should no longer affect parents at 100 units");
});

test("the shared slider still affects trail sections across the broad trail radius", () => {
  const sim = new RiverMurmurationSimulation(97);
  sim.setTier("turbo");
  sim.setDistribution({ collisionStrength: 0, attractRepel: 500 });
  sim.step(0.05, 0.05, 0, 0, MURMURATION_CENTER, { x: 0, y: 0, z: 0 }, 0, 0.05);
  const offset = 0;
  sim.parentPositions[offset] = MURMURATION_CENTER.x + 200;
  sim.parentPositions[offset + 1] = MURMURATION_CENTER.y;
  sim.parentPositions[offset + 2] = MURMURATION_CENTER.z;
  sim.parentHomes[offset] = sim.parentPositions[offset];
  sim.parentHomes[offset + 1] = sim.parentPositions[offset + 1];
  sim.parentHomes[offset + 2] = sim.parentPositions[offset + 2];
  sim.step(
    0.05,
    0.1,
    0,
    0,
    { x: MURMURATION_CENTER.x + 1_000, y: MURMURATION_CENTER.y, z: MURMURATION_CENTER.z },
    { x: 0, y: 0, z: 0 },
    1,
    0.05,
    MURMURATION_CENTER,
  );
  assert.ok(sim.parentVelocities[offset] > 0, "a parent near the old wide trail should still feel repulsion");
});

test("maximum attraction carries nearby parents with the moving ship", () => {
  const run = (shipSpeed: number) => {
    const sim = new RiverMurmurationSimulation(98);
    sim.setTier("turbo");
    sim.setDistribution({ collisionStrength: 0, attractRepel: -500 });
    const offset = 0;
    sim.parentPositions[offset] = MURMURATION_CENTER.x + MURMURATION_SHIP_SHELL_RADIUS;
    sim.parentPositions[offset + 1] = MURMURATION_CENTER.y;
    sim.parentPositions[offset + 2] = MURMURATION_CENTER.z;
    sim.parentHomes[offset] = sim.parentPositions[offset];
    sim.parentHomes[offset + 1] = sim.parentPositions[offset + 1];
    sim.parentHomes[offset + 2] = sim.parentPositions[offset + 2];
    sim.step(0.05, 1, 0, 0, MURMURATION_CENTER, { x: shipSpeed, y: 0, z: 0 });
    return sim.parentVelocities[offset];
  };
  assert.ok(run(8) > run(0), "ship velocity should be shared with parents inside the attraction field");
});

test("the Sun repel pulse overrides continuous attraction at the ship", () => {
  const run = (useRepelPulse: boolean) => {
    const sim = new RiverMurmurationSimulation(981);
    sim.setTier("turbo");
    sim.setDistribution({ collisionStrength: 0, attractRepel: -500 });
    sim.setTrailLengthSeconds(0);
    const offset = 0;
    sim.parentPositions[offset] = MURMURATION_CENTER.x + 9;
    sim.parentPositions[offset + 1] = MURMURATION_CENTER.y;
    sim.parentPositions[offset + 2] = MURMURATION_CENTER.z;
    sim.parentHomes[offset] = sim.parentPositions[offset];
    sim.parentHomes[offset + 1] = sim.parentPositions[offset + 1];
    sim.parentHomes[offset + 2] = sim.parentPositions[offset + 2];
    if (useRepelPulse) sim.setPulseMode("repel");
    sim.step(0.05, 0.1, 0, 0, MURMURATION_CENTER, { x: 0, y: 0, z: 0 });
    return sim.parentVelocities[offset];
  };
  assert.ok(run(false) < 0, "continuous attraction should pull the parent toward the ship");
  assert.ok(run(true) > 0, "the explicit repel pulse should override attraction and push it away");
});

test("the Sun repel pulse overrides continuous attraction along the trail", () => {
  const sim = new RiverMurmurationSimulation(983);
  sim.setTier("turbo");
  sim.setDistribution({ collisionStrength: 0, attractRepel: -500 });
  sim.step(0.05, 0.05, 0, 0, MURMURATION_CENTER, { x: 0, y: 0, z: 0 }, 0, 0.05);
  const offset = 0;
  sim.parentPositions[offset] = MURMURATION_CENTER.x + 16;
  sim.parentPositions[offset + 1] = MURMURATION_CENTER.y;
  sim.parentPositions[offset + 2] = MURMURATION_CENTER.z;
  sim.parentHomes[offset] = sim.parentPositions[offset];
  sim.parentHomes[offset + 1] = sim.parentPositions[offset + 1];
  sim.parentHomes[offset + 2] = sim.parentPositions[offset + 2];
  sim.setPulseMode("repel");
  sim.step(0.05, 0.1, 0, 0, MURMURATION_CENTER, { x: 0, y: 0, z: 0 }, 1, 0.05);
  assert.ok(sim.parentVelocities[offset] > 0, "the repel pulse should push away from the trail despite the attraction slider");
});

test("the Sun pulse can accelerate parents fast enough to leave the broad trail field", () => {
  const sim = new RiverMurmurationSimulation(982);
  sim.setTier("turbo");
  sim.setDistribution({ collisionStrength: 0, attractRepel: -500 });
  sim.step(0.05, 0.05, 0, 0, MURMURATION_CENTER, { x: 0, y: 0, z: 0 }, 0, 0.05);
  const offset = 0;
  sim.parentPositions[offset] = MURMURATION_CENTER.x + 16;
  sim.parentPositions[offset + 1] = MURMURATION_CENTER.y;
  sim.parentPositions[offset + 2] = MURMURATION_CENTER.z;
  sim.parentHomes[offset] = sim.parentPositions[offset];
  sim.parentHomes[offset + 1] = sim.parentPositions[offset + 1];
  sim.parentHomes[offset + 2] = sim.parentPositions[offset + 2];
  sim.setPulseMode("repel");
  for (let frame = 0; frame < 30; frame += 1) {
    sim.step(
      0.05,
      0.1 + frame * 0.05,
      0,
      0,
      MURMURATION_CENTER,
      { x: 0, y: 0, z: 0 },
      1,
      0.05,
      MURMURATION_CENTER,
    );
  }
  assert.ok(
    Math.hypot(sim.parentVelocities[offset], sim.parentVelocities[offset + 1], sim.parentVelocities[offset + 2]) > 13,
    "the repel pulse should temporarily exceed the ordinary drift cap to help parents escape",
  );
});

test("at a trail crossing, attraction and repulsion choose the freshest segment", () => {
  const c = MURMURATION_CENTER;
  const route = [
    { x: c.x - 20, y: c.y, z: c.z },
    { x: c.x, y: c.y, z: c.z },
    { x: c.x + 20, y: c.y, z: c.z },
    { x: c.x + 40, y: c.y, z: c.z },
    { x: c.x + 40, y: c.y + 20, z: c.z },
    { x: c.x + 20, y: c.y + 20, z: c.z },
    { x: c.x, y: c.y + 20, z: c.z },
    { x: c.x, y: c.y, z: c.z },
  ];
  const run = (attractRepel: number) => {
    const candidate = new RiverMurmurationSimulation(99);
    candidate.setTier("turbo");
    candidate.setDistribution({ collisionStrength: 0, attractRepel });
    route.forEach((position, index) => {
      const time = 0.05 + index * 0.25;
      candidate.step(0.05, time, 0, 0, position, { x: 0, y: 0, z: 0 }, 0, time, position);
    });
    const offset = 0;
    candidate.parentPositions[offset] = c.x + 2;
    candidate.parentPositions[offset + 1] = c.y + 2;
    candidate.parentPositions[offset + 2] = c.z;
    candidate.parentHomes[offset] = candidate.parentPositions[offset];
    candidate.parentHomes[offset + 1] = candidate.parentPositions[offset + 1];
    candidate.parentHomes[offset + 2] = candidate.parentPositions[offset + 2];
    candidate.step(
      0.05,
      2,
      0,
      0,
      { x: c.x + 1_000, y: c.y + 1_000, z: c.z + 1_000 },
      { x: 0, y: 0, z: 0 },
      1,
      1.8,
      route[route.length - 1],
    );
    return Array.from(candidate.parentVelocities.slice(0, 3));
  };
  const attractionVelocity = run(-500);
  const repulsionVelocity = run(500);
  assert.ok(
    attractionVelocity[1] < 0,
    "the parent should follow the newer downward trail segment, not the older crossing",
  );
  assert.ok(
    repulsionVelocity[0] > 0,
    "the parent should repel from the newer vertical segment instead of the older horizontal crossing",
  );
});

test("repel pulse pushes parent groups away from their recent ship path", () => {
  const sim = new RiverMurmurationSimulation(93);
  sim.setTier("turbo");
  sim.setDistribution({ collisionStrength: 0 });
  sim.step(0.05, 0.05, 0, 0, { x: 0, y: 50, z: 250 }, { x: 0, y: 0, z: 0 });
  sim.step(0.05, 0.2, 0, 0, { x: 20, y: 50, z: 250 }, { x: 0, y: 0, z: 0 });
  const offset = 0;
  sim.parentPositions[offset] = 10;
  sim.parentPositions[offset + 1] = 60;
  sim.parentPositions[offset + 2] = 250;
  sim.parentHomes[offset] = sim.parentPositions[offset];
  sim.parentHomes[offset + 1] = sim.parentPositions[offset + 1];
  sim.parentHomes[offset + 2] = sim.parentPositions[offset + 2];
  sim.setPulseMode("repel");
  sim.step(0.05, 0.25, 0, 0, { x: 100, y: 50, z: 250 }, { x: 0, y: 0, z: 0 });
  assert.ok(sim.parentVelocities[offset + 1] > 0, "the pulse should push away from the previous path");
});

test("the continuous slider attracts or repels parent groups along the remembered trail", () => {
  const run = (attractRepel: number) => {
    const sim = new RiverMurmurationSimulation(95);
    sim.setTier("turbo");
    sim.setDistribution({ collisionStrength: 0, attractRepel });
    sim.step(0.05, 0.05, 0, 0, { x: 0, y: 50, z: 250 }, { x: 0, y: 0, z: 0 });
    sim.step(0.05, 0.2, 0, 0, { x: 20, y: 50, z: 250 }, { x: 0, y: 0, z: 0 });

    const offset = 0;
    sim.parentPositions[offset] = 10;
    sim.parentPositions[offset + 1] = 60;
    sim.parentPositions[offset + 2] = 250;
    sim.parentHomes[offset] = sim.parentPositions[offset];
    sim.parentHomes[offset + 1] = sim.parentPositions[offset + 1];
    sim.parentHomes[offset + 2] = sim.parentPositions[offset + 2];
    sim.step(0.05, 0.25, 0, 0, { x: 20, y: 50, z: 520 }, { x: 0, y: 0, z: 0 });
    return {
      velocity: sim.parentVelocities[offset + 1],
      proximity: sim.parentFieldProximity[0],
    };
  };

  const attract = run(-500);
  const repel = run(500);
  assert.ok(attract.velocity < 0, "continuous attraction should pull toward the remembered path");
  assert.ok(repel.velocity > 0, "continuous repulsion should push away from the remembered path");
  assert.ok(attract.proximity > 0 && repel.proximity > 0, "parents within the field should receive a visible proximity signal");
});

test("parent proximity remains visible at neutral near both ship and trail", () => {
  const nearShip = new RiverMurmurationSimulation(18);
  nearShip.setTier("turbo");
  nearShip.setDistribution({ collisionStrength: 0, attractRepel: 0 });
  nearShip.parentPositions[0] = 10;
  nearShip.parentPositions[1] = 60;
  nearShip.parentPositions[2] = 250;
  nearShip.parentHomes[0] = 10;
  nearShip.parentHomes[1] = 60;
  nearShip.parentHomes[2] = 250;
  nearShip.step(0.05, 0.05, 0, 0, { x: 12, y: 60, z: 250 }, { x: 0, y: 0, z: 0 });
  assert.equal(nearShip.distributionSettings.attractRepel, 0);
  assert.ok(nearShip.parentFieldProximity[0] > 0, "neutral parents near the airship should still pulse");

  const nearTrail = new RiverMurmurationSimulation(19);
  nearTrail.setTier("turbo");
  nearTrail.setDistribution({ collisionStrength: 0, attractRepel: 0 });
  nearTrail.step(0.05, 0.05, 0, 0, { x: 0, y: 50, z: 250 }, { x: 0, y: 0, z: 0 });
  nearTrail.step(0.05, 0.3, 0, 0, { x: 20, y: 50, z: 250 }, { x: 0, y: 0, z: 0 });
  nearTrail.parentPositions[0] = 10;
  nearTrail.parentPositions[1] = 60;
  nearTrail.parentPositions[2] = 250;
  nearTrail.parentHomes[0] = 10;
  nearTrail.parentHomes[1] = 60;
  nearTrail.parentHomes[2] = 250;
  nearTrail.step(0.05, 0.35, 0, 0, { x: 20, y: 50, z: 520 }, { x: 0, y: 0, z: 0 });
  assert.equal(nearTrail.distributionSettings.attractRepel, 0);
  assert.ok(nearTrail.parentFieldProximity[0] > 0, "neutral parents near the remembered trail should still pulse");
});

test("the remembered trail retains its age while the paused simulation clock advances", () => {
  const sim = new RiverMurmurationSimulation(97);
  sim.setTier("turbo");
  sim.setDistribution({ collisionStrength: 0, attractRepel: -500 });
  sim.step(0.05, 0.05, 0, 0, { x: 0, y: 50, z: 250 }, { x: 0, y: 0, z: 0 });
  sim.step(0.05, 0.2, 0, 0, { x: 20, y: 50, z: 250 }, { x: 0, y: 0, z: 0 });
  const offset = 0;
  sim.parentPositions[offset] = 10;
  sim.parentPositions[offset + 1] = 60;
  sim.parentPositions[offset + 2] = 250;
  sim.parentHomes[offset] = sim.parentPositions[offset];
  sim.parentHomes[offset + 1] = sim.parentPositions[offset + 1];
  sim.parentHomes[offset + 2] = sim.parentPositions[offset + 2];
  sim.step(
    1 / 60,
    20,
    0,
    0,
    { x: 20, y: 50, z: 520 },
    { x: 0, y: 0, z: 0 },
    1,
    0.25,
  );
  assert.ok(sim.parentVelocities[offset + 1] < 0, "a frozen trail clock should keep the attraction active");
});

test("attraction pulse follows the path while neutral cancels the temporary path force", () => {
  const run = (mode: "attract" | null) => {
    const sim = new RiverMurmurationSimulation(94);
    sim.setTier("turbo");
    sim.setDistribution({ collisionStrength: 0 });
    sim.step(0.05, 0.05, 0, 0, { x: 0, y: 50, z: 250 }, { x: 0, y: 0, z: 0 });
    sim.step(0.05, 0.2, 0, 0, { x: 20, y: 50, z: 250 }, { x: 0, y: 0, z: 0 });
    const offset = 0;
    sim.parentPositions[offset] = 10;
    sim.parentPositions[offset + 1] = 60;
    sim.parentPositions[offset + 2] = 250;
    sim.parentHomes[offset] = sim.parentPositions[offset];
    sim.parentHomes[offset + 1] = sim.parentPositions[offset + 1];
    sim.parentHomes[offset + 2] = sim.parentPositions[offset + 2];
    sim.setPulseMode(mode);
    sim.step(0.05, 0.25, 0, 0, { x: 100, y: 50, z: 250 }, { x: 0, y: 0, z: 0 });
    return sim.parentVelocities[offset + 1];
  };
  assert.ok(run("attract") < 0, "attraction should pull toward the recent path shell");
  assert.ok(Math.abs(run(null)) < 0.1, "neutral should cancel the temporary path force");
});

test("nearby parents deflect and tumble through bounded local collisions", () => {
  const sim = new RiverMurmurationSimulation(19);
  sim.setTier("turbo");
  const first = 0;
  const second = 3;
  sim.parentPositions[first] = MURMURATION_CENTER.x;
  sim.parentPositions[first + 1] = MURMURATION_CENTER.y;
  sim.parentPositions[first + 2] = MURMURATION_CENTER.z;
  sim.parentPositions[second] = MURMURATION_CENTER.x + 10;
  sim.parentPositions[second + 1] = MURMURATION_CENTER.y;
  sim.parentPositions[second + 2] = MURMURATION_CENTER.z;
  sim.parentHomes[first] = sim.parentPositions[first];
  sim.parentHomes[first + 1] = sim.parentPositions[first + 1];
  sim.parentHomes[first + 2] = sim.parentPositions[first + 2];
  sim.parentHomes[second] = sim.parentPositions[second];
  sim.parentHomes[second + 1] = sim.parentPositions[second + 1];
  sim.parentHomes[second + 2] = sim.parentPositions[second + 2];
  sim.step(0.05, 1, 0, 0, { x: -1_000, y: -1_000, z: -1_000 }, { x: 0, y: 0, z: 0 });
  assert.ok(sim.parentVelocities[first] < 0);
  assert.ok(sim.parentVelocities[second] > 0);
  assert.ok(Math.hypot(
    sim.parentAngularVelocities[first],
    sim.parentAngularVelocities[first + 1],
    sim.parentAngularVelocities[first + 2],
  ) > 0);
});

test("cross and octahedron child colors use their shape reference at 40% darker", () => {
  const sim = new RiverMurmurationSimulation(31);
  for (let child = 0; child < sim.childCount; child += 1) {
    const offset = child * 3;
    const reference = sim.childShapeKinds[child] === 0
      ? MURMURATION_PARENT_TINTS.cross
      : MURMURATION_PARENT_TINTS.octahedron;
    for (let channel = 0; channel < 3; channel += 1) {
      const expected = reference[channel] * MURMURATION_CHILD_BRIGHTNESS;
      assert.ok(Math.abs(sim.childTints[offset + channel] - expected) < 1e-6);
    }
  }
});

test("parent colors stay bright and match their cross or octahedron form", () => {
  const sim = new RiverMurmurationSimulation(27);
  let crossCount = 0;
  let octahedronCount = 0;
  for (let parent = 0; parent < sim.parentCount; parent += 1) {
    const offset = parent * 3;
    const reference = sim.parentShapeKinds[parent] === 0
      ? MURMURATION_PARENT_TINTS.cross
      : MURMURATION_PARENT_TINTS.octahedron;
    if (sim.parentShapeKinds[parent] === 0) crossCount += 1;
    else octahedronCount += 1;
    for (let channel = 0; channel < 3; channel += 1) {
      assert.ok(Math.abs(sim.parentTints[offset + channel] - reference[channel]) < 1e-6);
    }
  }
  assert.ok(crossCount > 0);
  assert.ok(octahedronCount > 0);
});

test("grid resolution is integer-clamped to the supported 4 through 16 range", () => {
  assert.equal(clampMurmurationGridResolution(8.2), 8);
  assert.equal(clampMurmurationGridResolution(2), 4);
  assert.equal(clampMurmurationGridResolution(20), 16);
  assert.equal(clampMurmurationGridResolution(Number.NaN), 8);
});

test("fade is continuous across the distance band and fully disappears outside it", () => {
  assert.equal(smoothMurmurationFade(10, 10, 5), 0);
  assert.equal(smoothMurmurationFade(5, 10, 5), 1);
  assert.equal(smoothMurmurationFade(7.5, 10, 5), 0.5);
});

test("zero wind and thermal produce zero flow; thermal zero has no vertical lift", () => {
  const position = { x: 10, y: 80, z: 220 };
  assert.deepEqual(evaluateMurmurationFlow(position, 4, 0, 0), { x: 0, y: 0, z: 0 });
  assert.equal(evaluateMurmurationFlow(position, 4, 100, 0).y, 0);
  assert.ok(evaluateMurmurationFlow(position, 4, 0, 100).y > 0);
});

test("trilinear grid sampling stays bounded and interpolates node values", () => {
  const resolution = 4;
  const grid = new Float32Array(resolution ** 3 * 3);
  for (let z = 0; z < resolution; z += 1) {
    for (let y = 0; y < resolution; y += 1) {
      for (let x = 0; x < resolution; x += 1) {
        const index = (z * resolution * resolution + y * resolution + x) * 3;
        grid[index] = x;
        grid[index + 1] = y;
        grid[index + 2] = z;
      }
    }
  }
  const center = sampleMurmurationGrid(grid, resolution, MURMURATION_CENTER);
  assert.ok(Math.abs(center.x - 1.5) < 1e-6);
  assert.ok(Math.abs(center.y - 1.5) < 1e-6);
  assert.ok(Math.abs(center.z - 1.5) < 1e-6);
  const outside = sampleMurmurationGrid(grid, resolution, { x: -10_000, y: 10_000, z: -10_000 });
  assert.deepEqual(outside, { x: 0, y: 3, z: 0 });
});

test("cluster simulation remains finite and contained at maximum wind and thermal", () => {
  const sim = new RiverMurmurationSimulation(42);
  sim.setGridResolution(16);
  sim.setTier("full");
  for (let frame = 0; frame < 120; frame += 1) {
    sim.step(0.05, frame * 0.05, 100, 100, { x: 0, y: 50, z: 250 }, { x: 18, y: 0, z: 0 }, 1);
  }
  for (let parent = 0; parent < sim.parentCount; parent += 1) {
    const offset = parent * 3;
    const x = sim.parentPositions[offset];
    const y = sim.parentPositions[offset + 1];
    const z = sim.parentPositions[offset + 2];
    assert.ok(Number.isFinite(x) && Number.isFinite(y) && Number.isFinite(z));
    const radius = Math.hypot(
      (x - MURMURATION_CENTER.x) / MURMURATION_RADII.x,
      (y - MURMURATION_CENTER.y) / MURMURATION_RADII.y,
      (z - MURMURATION_CENTER.z) / MURMURATION_RADII.z,
    );
    assert.ok(radius <= 1.181);
  }
  assert.ok(sim.grid.length === 16 ** 3 * 3);
});

test("dense parent collisions stay finite and inside the swarm envelope", () => {
  const sim = new RiverMurmurationSimulation(52);
  sim.setTier("full");
  sim.setDistribution({ collisionStrength: 200 });
  for (let parent = 0; parent < sim.parentCount; parent += 1) {
    const offset = parent * 3;
    const x = MURMURATION_CENTER.x + (parent % 12) * 0.08;
    const y = MURMURATION_CENTER.y + (Math.floor(parent / 12) % 10) * 0.08;
    const z = MURMURATION_CENTER.z + Math.floor(parent / 120) * 0.08;
    sim.parentPositions[offset] = x;
    sim.parentPositions[offset + 1] = y;
    sim.parentPositions[offset + 2] = z;
    sim.parentHomes[offset] = x;
    sim.parentHomes[offset + 1] = y;
    sim.parentHomes[offset + 2] = z;
  }
  for (let frame = 0; frame < 120; frame += 1) {
    sim.step(0.05, frame * 0.05, 0, 0, { x: -1_000, y: -1_000, z: -1_000 }, { x: 0, y: 0, z: 0 });
  }
  for (let parent = 0; parent < sim.parentCount; parent += 1) {
    const offset = parent * 3;
    assert.ok(Number.isFinite(sim.parentPositions[offset]));
    assert.ok(Number.isFinite(sim.parentVelocities[offset]));
    assert.ok(Number.isFinite(sim.parentAngles[offset]));
    assert.ok(Number.isFinite(sim.parentAngularVelocities[offset]));
    assert.ok(Math.hypot(
      sim.parentVelocities[offset],
      sim.parentVelocities[offset + 1],
      sim.parentVelocities[offset + 2],
    ) <= 13.001);
  }
});
