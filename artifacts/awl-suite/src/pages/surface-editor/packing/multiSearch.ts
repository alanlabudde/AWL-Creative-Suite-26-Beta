import { Vector3 } from 'three';
import { PackingCollisionWorld } from './collision';
import { cornerMatches, faceMatches, clonePose, type PackingBond, type PackingPrototype, type Pose } from './geometry';
import { nearbyMixedPlacement } from './multiNearbyPlacement';
import { MAX_PACKING_BODIES } from './limits';
import { mixedScaffoldPoses } from './multiGeometry';
import type { PackingStats } from './search';

export interface MixedPackingSnapshot {
  poses: Pose[];
  bodyRecipes: string[];
  bodyScales: number[];
  stretch: { x: number; y: number; z: number };
  bonds: PackingBond[];
  stats: PackingStats;
  viewRadius: number;
}

export interface MixedPackingOptions {
  scaffold: 'cubic' | 'fcc';
  magnetism: boolean;
  signedPenetrationPercent: number;
  requireFullFaces: boolean;
  stretch?: { x: number; y: number; z: number };
  signal: AbortSignal;
  onUpdate: (snapshot: MixedPackingSnapshot) => void;
  delayMs?: number;
}

const yieldToBrowser = () => new Promise<void>(resolve => setTimeout(resolve, 0));

function countSharedVertices(
  prototypes: PackingPrototype[],
  candidatePrototype: PackingPrototype,
  candidate: Pose,
  poses: Pose[],
  connected: Set<number>,
): number {
  const tolerance = Math.max(
    candidatePrototype.tolerance * 4,
    ...Array.from(connected, body => prototypes[body].tolerance * 4),
    1e-7,
  );
  const cell = tolerance;
  const key = (x: number, y: number, z: number) =>
    `${Math.round(x / cell)},${Math.round(y / cell)},${Math.round(z / cell)}`;
  const occupied = new Map<string, Vector3[]>();
  for (const body of Array.from(connected)) {
    const prototype = prototypes[body];
    for (let index = 0; index < prototype.vertices.length; index += 3) {
      const point = new Vector3().fromArray(prototype.vertices, index)
        .applyQuaternion(poses[body].rotation).add(poses[body].position);
      const bucket = occupied.get(key(point.x, point.y, point.z)) ?? [];
      bucket.push(point);
      occupied.set(key(point.x, point.y, point.z), bucket);
    }
  }
  let shared = 0;
  for (let index = 0; index < candidatePrototype.vertices.length; index += 3) {
    const point = new Vector3().fromArray(candidatePrototype.vertices, index)
      .applyQuaternion(candidate.rotation).add(candidate.position);
    let found = false;
    for (let x = -1; x <= 1 && !found; x++) for (let y = -1; y <= 1 && !found; y++) for (let z = -1; z <= 1 && !found; z++) {
      const bucket = occupied.get(key(point.x + x * cell, point.y + y * cell, point.z + z * cell));
      if (bucket?.some(other => other.distanceToSquared(point) <= cell * cell)) found = true;
    }
    if (found) shared++;
  }
  return shared;
}

function snapshot(
  poses: Pose[],
  prototypes: PackingPrototype[],
  bonds: PackingBond[],
  stats: PackingStats,
  stretch: { x: number; y: number; z: number },
): MixedPackingSnapshot {
  return {
    poses: poses.map(clonePose),
    bodyRecipes: prototypes.map(prototype => prototype.source.recipe),
    bodyScales: prototypes.map(prototype => prototype.sizeFactor ?? 1),
    stretch: { ...stretch },
    bonds: bonds.map(bond => ({ ...bond })),
    stats: { ...stats },
    viewRadius: Math.max(...poses.map((pose, index) =>
      pose.position.length() + prototypes[index].radius)),
  };
}

/** Collision-aware face growth where every body may have a different convex solid. */
export async function runMixedPacking(
  prototypes: PackingPrototype[],
  options: MixedPackingOptions,
): Promise<MixedPackingSnapshot> {
  const count = prototypes.length;
  if (count < 2 || count > MAX_PACKING_BODIES) {
    throw new Error(`Choose between 2 and ${MAX_PACKING_BODIES} total bodies for this packing run.`);
  }
  const poses = mixedScaffoldPoses(prototypes, options.scaffold, options.signedPenetrationPercent);
  const bonds: PackingBond[] = [];
  const stats: PackingStats = {
    placed: 1, total: count, bonds: 0, tried: 0, rejected: 0,
    status: 'Preparing mixed-shape Rapier collision bodies…',
  };
  const createSnapshot = () => snapshot(poses, prototypes, bonds, stats, options.stretch ?? { x: 1, y: 1, z: 1 });
  const publish = () => options.onUpdate(createSnapshot());
  if (options.signal.aborted) {
    stats.status = 'Stopped before packing started';
    return createSnapshot();
  }

  const world = await PackingCollisionWorld.create(prototypes, poses);
  try {
    if (options.signal.aborted) {
      stats.status = 'Stopped';
      return createSnapshot();
    }
    const connected = new Set([0]);
    const usedFaces = new Set<string>();
    const parkGhosts = (members: Set<number>) => {
      const center = Array.from(members).reduce(
        (sum, body) => sum.add(poses[body].position), new Vector3(),
      ).multiplyScalar(1 / members.size);
      const blockers = new Set(members);
      for (let ghost = 0; ghost < count; ghost++) {
        if (members.has(ghost)) continue;
        const original = clonePose(poses[ghost]);
        if (world.overlapsMixed(ghost, options.signedPenetrationPercent, blockers)) {
          const direction = original.position.clone().sub(center);
          if (direction.lengthSq() < 1e-10) {
            const z = 1 - 2 * ((ghost + 0.5) / count);
            const angle = ghost * Math.PI * (3 - Math.sqrt(5));
            direction.set(Math.cos(angle) * Math.sqrt(1 - z * z), z, Math.sin(angle) * Math.sqrt(1 - z * z));
          } else direction.normalize();
          const step = Math.max(prototypes[ghost].radius * 0.45, 0.04);
          let found = false;
          for (let attempt = 1; attempt <= 64 && !found; attempt++) {
            const moved = clonePose(original);
            moved.position.addScaledVector(direction, step * attempt);
            world.setPose(ghost, moved);
            found = !world.overlapsMixed(ghost, options.signedPenetrationPercent, blockers);
          }
          if (!found) {
            const outerRadius = Math.max(...Array.from(blockers, body =>
              poses[body].position.distanceTo(center) + prototypes[body].radius));
            const moved = clonePose(original);
            moved.position.copy(center).addScaledVector(direction, outerRadius + prototypes[ghost].radius * 2 + step);
            world.setPose(ghost, moved);
          }
        }
        // Ghosts are parked visibly but do not block candidate matching.
      }
    };

    stats.status = options.magnetism
      ? 'Scaffold ready · matching compatible faces…'
      : `Scaffold only · all ${count} bodies positioned; magnetic matching off`;
    if (!options.magnetism) stats.placed = count;
    publish();
    if (!options.magnetism) return createSnapshot();
    await yieldToBrowser();

    for (let pass = 0; pass < 2 && !options.signal.aborted; pass++) {
      let passProgress = false;
      for (let body = 1; body < count && !options.signal.aborted; body++) {
        if (connected.has(body)) continue;
        const movingPrototype = prototypes[body];
        const original = clonePose(poses[body]);
        const targets = Array.from(connected).flatMap(fixedBody => {
          const fixedPrototype = prototypes[fixedBody];
          return fixedPrototype.faces
            .filter(face => !usedFaces.has(`${fixedBody}:${face.index}`))
            .map(face => ({
              body: fixedBody,
              face,
              score: face.center.clone().applyQuaternion(poses[fixedBody].rotation)
                .add(poses[fixedBody].position).lengthSq(),
            }));
        }).sort((a, b) => a.score - b.score);
        let accepted: {
          pose: Pose; bond: PackingBond; sharedVertices: number; compactness: number;
        } | undefined;
        let attempts = 0;
        const targetFaceCount = targets.reduce((sum, target) => sum + target.face.points.length, 0);
        const attemptLimit = Math.min(1800, Math.max(160, targetFaceCount * movingPrototype.faces.length));
        const phases = options.requireFullFaces ? [true] : [true, false];
        const phaseAttemptLimits = options.requireFullFaces
          ? [attemptLimit]
          : [Math.max(1, Math.floor(attemptLimit * 0.42)), attemptLimit];
        let lastYield = performance.now();

        search: for (let phaseIndex = 0; phaseIndex < phases.length; phaseIndex += 1) {
          const fullFace = phases[phaseIndex];
          const phaseStartAttempt = attempts;
          const phaseLimit = phaseAttemptLimits[phaseIndex];
          phaseSearch: for (const target of targets) {
            const targetPrototype = prototypes[target.body];
            for (const movingFace of movingPrototype.faces) {
              if (attempts - phaseStartAttempt >= phaseLimit) break phaseSearch;
              const candidates = fullFace
                ? faceMatches(movingFace, target.face, poses[target.body],
                  Math.max(movingPrototype.tolerance, targetPrototype.tolerance))
                : cornerMatches(movingFace, target.face, poses[target.body]);
              for (const aligned of Array.from(candidates)) {
                if (attempts - phaseStartAttempt >= phaseLimit) break phaseSearch;
                const pairOffset = options.signedPenetrationPercent
                  * Math.min(movingPrototype.radius, targetPrototype.radius) * 2 / 100;
                const offsets = pairOffset > 0
                  ? [pairOffset, pairOffset * 0.75, pairOffset * 0.5, pairOffset * 0.25, 0]
                  : [pairOffset];
                for (const offset of offsets) {
                  attempts++;
                  stats.tried++;
                  const candidate = clonePose(aligned);
                  const normal = target.face.normal.clone().applyQuaternion(poses[target.body].rotation);
                  candidate.position.addScaledVector(normal, -offset);
                  world.setPose(body, candidate);
                  if (world.overlapsMixed(body, options.signedPenetrationPercent, connected)) {
                    stats.rejected++;
                  } else {
                    const sharedVertices = countSharedVertices(
                      prototypes, movingPrototype, candidate, poses, connected,
                    );
                    const compactness = candidate.position.lengthSq();
                    const fullFaceTieBreak = sharedVertices === accepted?.sharedVertices
                      && fullFace && !accepted.bond.fullFace;
                    if (!accepted || sharedVertices > accepted.sharedVertices
                      || fullFaceTieBreak
                      || (sharedVertices === accepted.sharedVertices
                        && fullFace === accepted.bond.fullFace
                        && compactness < accepted.compactness)) {
                      accepted = {
                        pose: clonePose(candidate),
                        sharedVertices,
                        compactness,
                        bond: {
                          a: target.body, b: body,
                          faceA: target.face.index, faceB: movingFace.index,
                          fullFace,
                        },
                      };
                    }
                  }
                  if (performance.now() - lastYield > 8) {
                    stats.status = `Testing ${fullFace ? 'full-face' : 'relaxed'} matches · ${connected.size} joined`;
                    await yieldToBrowser();
                    lastYield = performance.now();
                    if (options.signal.aborted) break search;
                  }
                }
              }
            }
          }
          if (attempts >= attemptLimit) break;
        }

        if (!accepted && !options.requireFullFaces && !options.signal.aborted) {
          stats.status = `Finding a fuzzy contact for ${movingPrototype.source.name} · ${connected.size} joined`;
          const nearby = await nearbyMixedPlacement(
            movingPrototype, world, prototypes, poses, connected, body,
            options.signedPenetrationPercent, options.signal,
          );
          if (nearby) {
            const nearest = Array.from(connected).sort((a, b) =>
              poses[a].position.distanceToSquared(nearby.position)
              - poses[b].position.distanceToSquared(nearby.position))[0];
            accepted = {
              pose: nearby, sharedVertices: 0, compactness: nearby.position.lengthSq(),
              bond: { a: nearest, b: body, faceA: 0, faceB: 0, fullFace: false, nearbyContact: true },
            };
          }
        }

        if (accepted && !options.signal.aborted) {
          world.setPose(body, accepted.pose);
          connected.add(body);
          bonds.push(accepted.bond);
          if (accepted.bond.fullFace) {
            usedFaces.add(`${accepted.bond.a}:${accepted.bond.faceA}`);
            usedFaces.add(`${body}:${accepted.bond.faceB}`);
          }
          passProgress = true;
        } else {
          world.setPose(body, original);
        }
        parkGhosts(connected);
        stats.placed = connected.size;
        stats.bonds = bonds.length;
        stats.status = `Joined ${connected.size} of ${count} · ${count - connected.size} movable ghosts`;
        if (!options.signal.aborted) {
          publish();
          await new Promise<void>(resolve => setTimeout(resolve, options.delayMs ?? 80));
        }
      }
      if (!passProgress) break;
    }

    stats.status = options.signal.aborted
      ? `Stopped · ${stats.placed} joined; remaining bodies stay movable`
      : stats.placed === count
        ? `Finished · all ${count} mixed-shape bodies joined`
        : `Search paused · ${stats.placed} joined; ${count - stats.placed} movable ghosts remain`;
    if (!options.signal.aborted) publish();
    return createSnapshot();
  } finally {
    world.free();
  }
}
