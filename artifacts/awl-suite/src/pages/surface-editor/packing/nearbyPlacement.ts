import { Quaternion, Vector3 } from 'three';
import type { PackingCollisionWorld } from './collision';
import { clonePose, type PackingPrototype, type Pose } from './geometry';

/** Bring a loose body inward from outside the cluster when exact magnetic attachments are blocked. */
export async function nearbyPlacement(
  prototype: PackingPrototype,
  world: PackingCollisionWorld,
  poses: Pose[],
  connected: Set<number>,
  body: number,
  allowance: number,
  signal: AbortSignal,
): Promise<Pose | undefined> {
  const center = Array.from(connected).reduce((sum, i) => sum.add(poses[i].position), new Vector3())
    .multiplyScalar(1 / connected.size);
  const extent = Math.max(...Array.from(connected, i => poses[i].position.distanceTo(center)))
    + prototype.radius * 2 + Math.max(0, -allowance) + prototype.tolerance * 16;
  let best: Pose | undefined;
  let bestDistance = Infinity;
  let lastYield = performance.now();
  for (let directionIndex = 0; directionIndex < 48 && !signal.aborted; directionIndex++) {
    const z = 1 - 2 * (directionIndex + 0.5) / 48;
    const angle = directionIndex * Math.PI * (3 - Math.sqrt(5));
    const direction = new Vector3(Math.cos(angle) * Math.sqrt(1 - z * z), z, Math.sin(angle) * Math.sqrt(1 - z * z));
    const pose: Pose = {
      position: center.clone().addScaledVector(direction, extent),
      rotation: new Quaternion().setFromAxisAngle(direction, angle),
    };
    world.setPose(body, pose);
    let outside = extent;
    let inside: number | undefined;
    // Find the first blocking surface from outside, rather than assuming a cluster has no cavities.
    const step = prototype.radius * 0.2;
    for (let distance = extent - step; distance >= 0; distance -= step) {
      if (signal.aborted) return undefined;
      pose.position.copy(center).addScaledVector(direction, distance);
      world.setPose(body, pose);
      if (world.overlaps(body, allowance, connected)) { inside = distance; break; }
      outside = distance;
      if (performance.now() - lastYield > 8) {
        await new Promise<void>(resolve => setTimeout(resolve, 0));
        lastYield = performance.now();
      }
    }
    if (inside !== undefined) {
      let blockedDistance: number = inside;
      for (let iteration = 0; iteration < 22; iteration++) {
        const middle: number = (outside + blockedDistance) / 2;
        pose.position.copy(center).addScaledVector(direction, middle);
        world.setPose(body, pose);
        if (world.overlaps(body, allowance, connected)) blockedDistance = middle;
        else outside = middle;
      }
    }
    pose.position.copy(center).addScaledVector(direction, outside);
    world.setPose(body, pose);
    if (!world.overlaps(body, allowance, connected) && outside < bestDistance) {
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
