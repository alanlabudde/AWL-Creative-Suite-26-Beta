import type { Collider, World } from '@dimforge/rapier3d-compat';
import type { PackingPrototype, Pose } from './geometry';
import { Vector3 } from 'three';

let initialization: Promise<typeof import('@dimforge/rapier3d-compat')> | undefined;
export function loadPackingRapier() {
  if (!initialization) {
    initialization = import('@dimforge/rapier3d-compat').then(async module => {
      await module.init();
      return module;
    }).catch(error => { initialization = undefined; throw error; });
  }
  return initialization;
}

/** Query-only world: no gravity or solver step can compress the accepted assembly. */
export class PackingCollisionWorld {
  private constructor(
    private world: World,
    private colliders: Collider[],
    private prototypes: PackingPrototype[],
    private poses: Pose[],
  ) {}

  static async create(prototype: PackingPrototype | PackingPrototype[], poses: Pose[]) {
    const rapier = await loadPackingRapier();
    const world = new rapier.World({ x: 0, y: 0, z: 0 });
    const prototypes = Array.isArray(prototype) ? prototype : poses.map(() => prototype);
    if (prototypes.length !== poses.length) {
      world.free();
      throw new Error('Every packing body needs its own matching shape geometry.');
    }
    try {
      const colliders = poses.map((pose, index) => {
        const desc = rapier.ColliderDesc.convexHull(prototypes[index].vertices);
        if (!desc) throw new Error(`Rapier could not create a collision shape for body ${index + 1}.`);
        return world.createCollider(desc.setTranslation(pose.position.x, pose.position.y, pose.position.z).setRotation(pose.rotation));
      });
      return new PackingCollisionWorld(world, colliders, prototypes, poses);
    } catch (error) { world.free(); throw error; }
  }

  setPose(index: number, pose: Pose) {
    this.colliders[index].setTranslation(pose.position);
    this.colliders[index].setRotation(pose.rotation);
    this.poses[index] = pose;
  }

  overlaps(index: number, penetrationAllowance = 0, againstIndices?: Iterable<number>): boolean {
    const pose = this.poses[index];
    const own = this.prototypes[index];
    const others = Array.from(againstIndices ?? this.colliders.keys());
    for (const other of others) {
      if (other < 0 || other >= this.colliders.length) continue;
      if (other === index) continue;
      const theirs = this.prototypes[other];
      const tolerance = Math.max(own.tolerance, theirs.tolerance) * 4;
      const requiredGap = -penetrationAllowance;
      const searchDistance = Math.max(0, requiredGap) + tolerance;
      const diameter = own.radius + theirs.radius + searchDistance;
      if (pose.position.distanceToSquared(this.poses[other].position) > diameter * diameter) continue;
      const contact = this.colliders[index].contactCollider(this.colliders[other], searchDistance);
      const useRapier = own.collisionMode === 'rapier' || theirs.collisionMode === 'rapier';
      const clearance = useRapier ? Infinity : this.signedClearance(index, other);
      const measured = useRapier
        ? (contact?.distance ?? Infinity)
        : clearance <= 0 ? clearance : (contact?.distance ?? clearance);
      if (measured < requiredGap - tolerance) return true;
    }
    return false;
  }

  overlapsMixed(index: number, signedPenetrationPercent: number, againstIndices: Iterable<number>): boolean {
    const own = this.prototypes[index];
    const pose = this.poses[index];
    for (const other of Array.from(againstIndices)) {
      if (other < 0 || other >= this.colliders.length || other === index) continue;
      const theirs = this.prototypes[other];
      const tolerance = Math.max(own.tolerance, theirs.tolerance) * 4;
      const pairAllowance = signedPenetrationPercent * Math.min(own.radius, theirs.radius) * 2 / 100;
      const requiredGap = -pairAllowance;
      const searchDistance = Math.max(0, requiredGap) + tolerance;
      const diameter = own.radius + theirs.radius + searchDistance;
      if (pose.position.distanceToSquared(this.poses[other].position) > diameter * diameter) continue;
      const contact = this.colliders[index].contactCollider(this.colliders[other], searchDistance);
      const useRapier = own.collisionMode === 'rapier' || theirs.collisionMode === 'rapier';
      const clearance = useRapier ? Infinity : this.signedClearance(index, other);
      const measured = useRapier
        ? (contact?.distance ?? Infinity)
        : clearance <= 0 ? clearance : (contact?.distance ?? clearance);
      if (measured < requiredGap - tolerance) return true;
    }
    return false;
  }

  private signedClearance(a: number, b: number): number {
    const first = this.prototypes[a];
    const second = this.prototypes[b];
    const poseA = this.poses[a];
    const poseB = this.poses[b];
    const vertices = (prototype: PackingPrototype, pose: Pose) =>
      Array.from({ length: prototype.vertices.length / 3 }, (_, index) =>
        new Vector3().fromArray(prototype.vertices, index * 3)
          .applyQuaternion(pose.rotation).add(pose.position));
    const pointsA = vertices(first, poseA);
    const pointsB = vertices(second, poseB);
    const separated = (axis: Vector3) => {
      if (axis.lengthSq() < 1e-12) return Infinity;
      axis.normalize();
      let minA = Infinity, maxA = -Infinity, minB = Infinity, maxB = -Infinity;
      for (const point of pointsA) {
        const value = point.dot(axis);
        minA = Math.min(minA, value);
        maxA = Math.max(maxA, value);
      }
      for (const point of pointsB) {
        const value = point.dot(axis);
        minB = Math.min(minB, value);
        maxB = Math.max(maxB, value);
      }
      return Math.min(maxA - minB, maxB - minA);
    };
    let minimumPenetration = Infinity;
    let maximumGap = 0;
    const testAxis = (axis: Vector3) => {
      const distance = separated(axis);
      if (distance < 0) maximumGap = Math.max(maximumGap, -distance);
      else minimumPenetration = Math.min(minimumPenetration, distance);
    };
    first.faces.forEach(face => testAxis(face.normal.clone().applyQuaternion(poseA.rotation)));
    second.faces.forEach(face => testAxis(face.normal.clone().applyQuaternion(poseB.rotation)));
    first.edgeDirections.forEach(edgeA => {
      second.edgeDirections.forEach(edgeB => {
        testAxis(edgeA.clone().applyQuaternion(poseA.rotation)
          .cross(edgeB.clone().applyQuaternion(poseB.rotation)));
      });
    });
    return maximumGap > 0 ? maximumGap : -minimumPenetration;
  }

  free() { this.world.free(); }
}
