import { Quaternion, Vector3 } from 'three';
import type { PackingCollisionWorld } from './collision';
import { clonePose, type PackingPrototype, type Pose } from './geometry';

export async function nearbyMixedPlacement(
  moving: PackingPrototype,
  world: PackingCollisionWorld,
  prototypes: PackingPrototype[],
  poses: Pose[],
  connected: Set<number>,
  body: number,
  signedPenetrationPercent: number,
  signal: AbortSignal,
): Promise<Pose | undefined> {
  const center = Array.from(connected).reduce((sum, index) =>
    sum.add(poses[index].position), new Vector3()).multiplyScalar(1 / connected.size);
  const clusterExtent = Math.max(...Array.from(connected, index =>
    poses[index].position.distanceTo(center) + prototypes[index].radius));
  const maxClearance = Math.max(...Array.from(connected, index =>
    signedPenetrationPercent < 0
      ? Math.abs(signedPenetrationPercent) * Math.min(moving.radius, prototypes[index].radius) * 2 / 100
      : 0));
  const extent = clusterExtent + moving.radius * 2 + maxClearance + moving.tolerance * 16;
  let best: Pose | undefined;
  let bestDistance = Infinity;
  let lastYield = performance.now();
  const directions = 64;
  const step = Math.max(moving.radius * 0.18, moving.tolerance * 16, 0.02);

  for (let index = 0; index < directions && !signal.aborted; index++) {
    const z = 1 - 2 * ((index + 0.5) / directions);
    const angle = index * Math.PI * (3 - Math.sqrt(5));
    const direction = new Vector3(
      Math.cos(angle) * Math.sqrt(1 - z * z),
      z,
      Math.sin(angle) * Math.sqrt(1 - z * z),
    );
    const pose: Pose = {
      position: center.clone().addScaledVector(direction, extent),
      rotation: new Quaternion().setFromAxisAngle(direction, angle),
    };
    world.setPose(body, pose);
    let outside = extent;
    let inside: number | undefined;
    for (let distance = extent - step; distance >= 0; distance -= step) {
      if (signal.aborted) return undefined;
      pose.position.copy(center).addScaledVector(direction, distance);
      world.setPose(body, pose);
      if (world.overlapsMixed(body, signedPenetrationPercent, connected)) {
        inside = distance;
        break;
      }
      outside = distance;
      if (performance.now() - lastYield > 8) {
        await new Promise<void>(resolve => setTimeout(resolve, 0));
        lastYield = performance.now();
      }
    }
    if (inside !== undefined) {
      let blocked = inside;
      for (let iteration = 0; iteration < 18; iteration++) {
        const middle = (outside + blocked) / 2;
        pose.position.copy(center).addScaledVector(direction, middle);
        world.setPose(body, pose);
        if (world.overlapsMixed(body, signedPenetrationPercent, connected)) blocked = middle;
        else outside = middle;
      }
    }
    pose.position.copy(center).addScaledVector(direction, outside);
    world.setPose(body, pose);
    if (!world.overlapsMixed(body, signedPenetrationPercent, connected) && outside < bestDistance) {
      best = clonePose(pose);
      bestDistance = outside;
    }
    if (performance.now() - lastYield > 8) {
      await new Promise<void>(resolve => setTimeout(resolve, 0));
      lastYield = performance.now();
    }
  }
  return signal.aborted ? undefined : best;
}
