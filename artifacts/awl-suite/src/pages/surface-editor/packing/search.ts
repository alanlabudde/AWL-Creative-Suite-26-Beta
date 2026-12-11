import { PackingCollisionWorld } from './collision';
import { clonePose, cornerMatches, countDistinctSharedVertices, faceMatches, scaffoldPoses, type PackingBond, type PackingPrototype, type Pose } from './geometry';
import { Vector3 } from 'three';
import { nearbyPlacement } from './nearbyPlacement';
import { MAX_PACKING_BODIES } from './limits';

export interface PackingStats {
  placed: number;
  total: number;
  bonds: number;
  tried: number;
  rejected: number;
  status: string;
}
export interface PackingSnapshot {
  poses: Pose[];
  bonds: PackingBond[];
  stats: PackingStats;
  viewRadius: number;
}
export interface PackingOptions {
  count: number;
  scaffold: 'cubic' | 'fcc';
  magnetism: boolean;
  signedPenetrationPercent?: number;
  requireFullFaces?: boolean;
  signal: AbortSignal;
  onUpdate: (snapshot: PackingSnapshot) => void;
  delayMs?: number;
}
const yieldToBrowser = (ms = 0) => new Promise<void>(resolve => setTimeout(resolve, ms));

/** Magnetic growth: only joined members block a candidate; loose bodies are movable ghosts. */
export async function runPacking(prototype: PackingPrototype, options: PackingOptions): Promise<PackingSnapshot> {
  const count = Math.min(MAX_PACKING_BODIES, Math.floor(12000 / prototype.source.vertexCount), Math.floor(12000 / prototype.source.faceCount), Math.max(2, Math.round(options.count)));
  if (!Number.isFinite(count) || count < 2) throw new Error('This shape is too detailed to repeat safely.');
  const signedOffset = (options.signedPenetrationPercent ?? 0) * (prototype.radius * 2) / 100;
  const poses = scaffoldPoses(count, prototype.radius + Math.max(0, -signedOffset), options.scaffold);
  const bonds: PackingBond[] = [];
  const stats: PackingStats = { placed: 1, total: count, bonds: 0, tried: 0, rejected: 0, status: 'Preparing Rapier collision shapes…' };
  const snapshot = (): PackingSnapshot => ({
    poses: poses.map(clonePose), bonds: bonds.map(b => ({ ...b })), stats: { ...stats },
    viewRadius: Math.max(...poses.map(p => p.position.length() + prototype.radius)),
  });
  const publish = () => options.onUpdate(snapshot());
  if (options.signal.aborted) { stats.status = 'Stopped'; return snapshot(); }
  const world = await PackingCollisionWorld.create(prototype, poses);
  try {
    if (options.signal.aborted) { stats.status = 'Stopped'; return snapshot(); }
    stats.status = options.magnetism ? 'Scaffold ready · matching faces…' : 'Scaffold only · magnetism off';
    publish();
    if (!options.magnetism) return snapshot();
    await yieldToBrowser(options.delayMs ?? 250);
    const connected = new Set([0]);
    const usedFaces = new Set<string>();
    const parkGhosts = (nowConnected: Set<number>) => {
      const center = Array.from(nowConnected).reduce(
        (sum, i) => sum.add(poses[i].position), new Vector3(),
      ).multiplyScalar(1 / nowConnected.size);
      const blockers = new Set(nowConnected);
      const clearanceStep = Math.max(
        prototype.radius * 0.35,
        Math.max(0, -signedOffset) * 0.3,
        prototype.tolerance * 8,
      );
      for (let ghost = 0; ghost < count; ghost++) {
        if (nowConnected.has(ghost)) continue;
        const original = clonePose(poses[ghost]);
        if (world.overlaps(ghost, signedOffset, blockers)) {
          const direction = original.position.clone().sub(center);
          if (direction.lengthSq() < prototype.tolerance * prototype.tolerance) {
            const z = 1 - 2 * ((ghost + 0.5) / count);
            const angle = ghost * Math.PI * (3 - Math.sqrt(5));
            direction.set(Math.cos(angle) * Math.sqrt(1 - z * z), z, Math.sin(angle) * Math.sqrt(1 - z * z));
          } else direction.normalize();
          let found = false;
          for (let step = 1; step <= 64 && !found; step++) {
            const moved = clonePose(original);
            moved.position.addScaledVector(direction, clearanceStep * step);
            world.setPose(ghost, moved);
            found = !world.overlaps(ghost, signedOffset, blockers);
          }
          if (!found) {
            // Guaranteed clear parking beyond every blocker, including previously parked ghosts.
            const outerRadius = Math.max(...Array.from(blockers, i => poses[i].position.distanceTo(center)));
            const moved = clonePose(original);
            moved.position.copy(center).addScaledVector(direction,
              outerRadius + prototype.radius * 2 + Math.max(0, -signedOffset) + clearanceStep);
            world.setPose(ghost, moved);
          }
        }
        blockers.add(ghost);
      }
    };
    // A second bounded pass retries previously blocked pieces after other scaffold sites vacate.
    for (let pass = 0; pass < 2 && !options.signal.aborted; pass++) {
      let progress = false;
      for (let body = 1; body < count && !options.signal.aborted; body++) {
        if (connected.has(body)) continue;
        const original = clonePose(poses[body]);
        let accepted: { pose: Pose; bond: PackingBond; score: number; compactness: number } | undefined;
        let examined = 0;
        let lastYield = performance.now();
        let lastPreview = lastYield;
        const targets = Array.from(connected).flatMap(a => prototype.faces
          .filter(face => !usedFaces.has(`${a}:${face.index}`))
          .map(face => ({ a, face, score: face.center.clone().applyQuaternion(poses[a].rotation).add(poses[a].position).lengthSq() })))
          .sort((a, b) => a.score - b.score);
        search: for (const fullFace of options.requireFullFaces === false ? [true, false] : [true]) {
         let attempts = 0;
         // Cover every face of small solids; keep expensive Conway shapes bounded and cancellable.
         const attemptLimit = Math.min(4096, Math.max(384,
           targets.length * prototype.faces.reduce((sum, face) => sum + face.points.length, 0)));
         for (const target of targets) {
          for (const movingFace of prototype.faces) {
            // Bound both incompatible comparisons and actual Rapier candidate tests.
            if (++examined > 12000) break search;
            if (performance.now() - lastYield > 8) {
              stats.status = `Turning body ${body + 1} toward open cluster faces · ${connected.size} joined`;
              await yieldToBrowser();
              lastYield = performance.now();
              if (options.signal.aborted) break search;
            }
            const candidates = fullFace
              ? faceMatches(movingFace, target.face, poses[target.a], prototype.tolerance)
              : cornerMatches(movingFace, target.face, poses[target.a]);
            for (const aligned of Array.from(candidates)) {
             // Positive penetration is permission, not an obligation to bury every contact by that amount.
             // If the requested offset blocks other cluster members, retry shallower contacts down to touch.
             for (const contactOffset of signedOffset > 0
               ? [signedOffset, signedOffset * 0.75, signedOffset * 0.5, signedOffset * 0.25, 0]
               : [signedOffset]) {
              if (++attempts > attemptLimit) break;
              const candidate = clonePose(aligned);
              const targetNormal = target.face.normal.clone().applyQuaternion(poses[target.a].rotation);
              candidate.position.addScaledVector(targetNormal, -contactOffset);
              stats.tried++;
              world.setPose(body, candidate);
              // Unattached bodies are ghosts: they may be displaced later and must not veto a valid cluster contact.
              const blocked = world.overlaps(body, signedOffset, connected);
              if (blocked) { stats.rejected++; }
              else {
                const score = countDistinctSharedVertices(prototype, candidate, poses, Array.from(connected), prototype.tolerance);
                const compactness = candidate.position.lengthSq();
                if (!accepted || score > accepted.score || (score === accepted.score && compactness < accepted.compactness)) {
                  accepted = { pose: clonePose(candidate), score, compactness, bond: { a: target.a, faceA: target.face.index, b: body, faceB: movingFace.index, fullFace } };
                }
              }
              if (performance.now() - lastYield > 8) {
                await yieldToBrowser();
                lastYield = performance.now();
                if (options.signal.aborted) break search;
              }
              if (!blocked && performance.now() - lastPreview > 80 && !options.signal.aborted) {
                parkGhosts(new Set(Array.from(connected).concat(body)));
                stats.status = `Candidate ${body + 1} rotating through exposed faces · ${connected.size} joined`;
                publish();
                lastPreview = performance.now();
              }
              if (!blocked) break;
             }
             if (attempts >= attemptLimit) break;
            }
            if (attempts >= attemptLimit) break;
          }
          if (attempts >= attemptLimit) break;
         }
         // Non-strict relaxes requirements only when full-face matching found no safe placement.
         if (accepted) break;
        }
        if (!accepted && !options.requireFullFaces && !options.signal.aborted) {
          stats.status = `Finding a nearby fuzzy contact for body ${body + 1} · ${connected.size} joined`;
          // Do not strand loose pieces just because the finite set of exact face poses is blocked.
          const nearby = await nearbyPlacement(prototype, world, poses, connected, body, signedOffset, options.signal);
          if (nearby) {
            const nearest = Array.from(connected).sort((a, b) =>
              poses[a].position.distanceToSquared(nearby.position) - poses[b].position.distanceToSquared(nearby.position))[0];
            accepted = {
              pose: nearby, score: 0, compactness: nearby.position.lengthSq(),
              bond: { a: nearest, b: body, faceA: 0, faceB: 0, fullFace: false, nearbyContact: true },
            };
          }
        }
        if (accepted && !options.signal.aborted) {
          world.setPose(body, accepted.pose);
          connected.add(body);
          bonds.push(accepted.bond);
          parkGhosts(connected);
          if (accepted.bond.fullFace) {
            usedFaces.add(`${accepted.bond.a}:${accepted.bond.faceA}`);
            usedFaces.add(`${body}:${accepted.bond.faceB}`);
          }
          progress = true;
        } else {
          world.setPose(body, original);
          parkGhosts(connected);
        }
        stats.placed = connected.size;
        stats.bonds = bonds.length;
        stats.status = `Joined ${connected.size} of ${count} · ${count - connected.size} movable ghosts`;
        if (!options.signal.aborted) {
          publish();
          await yieldToBrowser(options.delayMs ?? 120);
        }
      }
      if (!progress) break;
    }
    stats.status = options.signal.aborted
      ? `Stopped · ${stats.placed} joined; remaining bodies stay movable`
      : stats.placed === count
        ? `Finished · ${count} bodies assembled with collision-checked magnetic alignment`
        : `Search paused · ${stats.placed} joined; ${count - stats.placed} movable ghosts remain`;
    if (!options.signal.aborted) publish();
    return snapshot();
  } finally {
    world.free();
  }
}
