import type { Collider, RigidBody } from '@dimforge/rapier3d-compat';
import { minimumImageDelta, type SceneVolume } from './sceneVolume';

export interface PeriodicBody {
  body: RigidBody;
  collider: Collider;
  collisionRadius?: number;
}

export interface PhysicsPosition {
  x: number;
  y: number;
  z: number;
}

export type PeriodicImageOffsets = (
  firstPosition: PhysicsPosition,
  secondPosition: PhysicsPosition,
) => PhysicsPosition[];

/**
 * Rapier handles contacts in the central cell. Resolve only contacts across an
 * opposite cell boundary here, using the actual convex hulls rather than spheres.
 * Copies remain drawings; they never become extra simulated bodies.
 */
export function resolvePeriodicContacts(entries: PeriodicBody[], volume: SceneVolume): number {
  let contacts = 0;
  for (let a = 0; a < entries.length; a++) for (let b = a + 1; b < entries.length; b++) {
    const first = entries[a], second = entries[b];
    const pA = first.body.translation(), pB = second.body.translation();
    const delta = { x: pB.x - pA.x, y: pB.y - pA.y, z: pB.z - pA.z };
    const nearest = {
      x: minimumImageDelta(delta.x, volume.width),
      y: minimumImageDelta(delta.y, volume.height),
      z: minimumImageDelta(delta.z, volume.depth),
    };
    if (Math.abs(nearest.x - delta.x) + Math.abs(nearest.y - delta.y)
      + Math.abs(nearest.z - delta.z) < 1e-6) continue;
    const reach = (first.collisionRadius ?? Infinity) + (second.collisionRadius ?? Infinity);
    if (nearest.x ** 2 + nearest.y ** 2 + nearest.z ** 2 > reach * reach) continue;
    const shifted = { x: pA.x + nearest.x, y: pA.y + nearest.y, z: pA.z + nearest.z };
    const contact = first.collider.contactShape(second.collider.shape, shifted, second.body.rotation(), 0);
    if (!contact || contact.distance >= -1e-5) continue;
    const inverseA = first.body.invMass(), inverseB = second.body.invMass();
    const inverseSum = inverseA + inverseB;
    if (inverseSum <= 0) continue;
    const normal = contact.normal1;
    const correction = Math.max(0, -contact.distance - 0.0001) * 0.85;
    const moveA = correction * inverseA / inverseSum;
    const moveB = correction * inverseB / inverseSum;
    first.body.setTranslation({
      x: pA.x - normal.x * moveA, y: pA.y - normal.y * moveA, z: pA.z - normal.z * moveA,
    }, true);
    second.body.setTranslation({
      x: pB.x + normal.x * moveB, y: pB.y + normal.y * moveB, z: pB.z + normal.z * moveB,
    }, true);
    const vA = first.body.linvel(), vB = second.body.linvel();
    const closing = (vB.x - vA.x) * normal.x
      + (vB.y - vA.y) * normal.y + (vB.z - vA.z) * normal.z;
    if (closing < 0) {
      const impulse = -(1 + 0.42) * closing / inverseSum;
      first.body.applyImpulse({
        x: -normal.x * impulse, y: -normal.y * impulse, z: -normal.z * impulse,
      }, true);
      second.body.applyImpulse({
        x: normal.x * impulse, y: normal.y * impulse, z: normal.z * impulse,
      }, true);
    }
    contacts++;
  }
  return contacts;
}

/**
 * Resolve contacts against the eight neighboring images of a 2D canvas torus.
 * The renderer supplies camera-plane offsets, so depth is never periodic. The
 * additional images are collision queries only; each object remains one body.
 */
export function resolveCanvasPeriodicContacts(
  entries: PeriodicBody[],
  getImageOffsets: PeriodicImageOffsets,
): number {
  let contacts = 0;
  for (let a = 0; a < entries.length; a++) for (let b = a + 1; b < entries.length; b++) {
    const first = entries[a], second = entries[b];
    const pA = first.body.translation();
    const pB = second.body.translation();
    const offsets = getImageOffsets(pA, pB);
    let best: {
      contact: NonNullable<ReturnType<Collider['contactShape']>>;
    } | null = null;
    const reach = (first.collisionRadius ?? Infinity) + (second.collisionRadius ?? Infinity);
    for (const offset of offsets) {
      const shifted = {
        x: pB.x + offset.x,
        y: pB.y + offset.y,
        z: pB.z + offset.z,
      };
      const dx = shifted.x - pA.x;
      const dy = shifted.y - pA.y;
      const dz = shifted.z - pA.z;
      if (dx * dx + dy * dy + dz * dz > reach * reach) continue;
      const contact = first.collider.contactShape(
        second.collider.shape,
        shifted,
        second.body.rotation(),
        0,
      );
      if (!contact || contact.distance >= -1e-5) continue;
      if (!best || contact.distance < best.contact.distance) best = { contact };
    }
    if (!best) continue;

    const inverseA = first.body.invMass(), inverseB = second.body.invMass();
    const inverseSum = inverseA + inverseB;
    if (inverseSum <= 0) continue;
    const { normal1: normal } = best.contact;
    const correction = Math.max(0, -best.contact.distance - 0.0001) * 0.85;
    const moveA = correction * inverseA / inverseSum;
    const moveB = correction * inverseB / inverseSum;
    first.body.setTranslation({
      x: pA.x - normal.x * moveA,
      y: pA.y - normal.y * moveA,
      z: pA.z - normal.z * moveA,
    }, true);
    second.body.setTranslation({
      x: pB.x + normal.x * moveB,
      y: pB.y + normal.y * moveB,
      z: pB.z + normal.z * moveB,
    }, true);

    const vA = first.body.linvel(), vB = second.body.linvel();
    const closing = (vB.x - vA.x) * normal.x
      + (vB.y - vA.y) * normal.y
      + (vB.z - vA.z) * normal.z;
    if (closing < 0) {
      const impulse = -(1 + 0.42) * closing / inverseSum;
      first.body.applyImpulse({
        x: -normal.x * impulse,
        y: -normal.y * impulse,
        z: -normal.z * impulse,
      }, true);
      second.body.applyImpulse({
        x: normal.x * impulse,
        y: normal.y * impulse,
        z: normal.z * impulse,
      }, true);
    }
    contacts++;
  }
  return contacts;
}
