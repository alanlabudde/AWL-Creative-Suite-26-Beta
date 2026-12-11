import Matter from "matter-js";
import type { BodyPhysics } from "./body-physics";
import { periodicDelta, type FieldSource } from "./field-model";

export type TeleportOptions = {
  enabled: boolean;
  repellers: boolean;
  settleSeconds: number;
  cooldownSeconds: number;
  repellerPasses: number;
};
export const TELEPORT_DEFAULTS: TeleportOptions = {
  enabled: false, repellers: false, settleSeconds: 3, cooldownSeconds: 8, repellerPasses: 8,
};
type Observation = {
  x: number; y: number; strength: number; settledMs: number; cooldownMs: number; passes: number;
  visitors: Map<number, { incoming: boolean; counted: boolean }>;
};
export type SourceJump = { id: number; x: number; y: number; reason: "settled" | "passes" };

/** Watches dynamics; moving a field source never teleports a physical body. */
export class SourceTeleporter {
  private observations = new Map<number, Observation>();
  private elapsed = 0;

  clear() { this.observations.clear(); this.elapsed = 0; }

  advance(physics: BodyPhysics, options: TeleportOptions, stepMs: number, random = Math.random): SourceJump[] {
    if (!options.enabled || !physics.settings.running || physics.settings.fieldStrength <= 0 || !physics.shapes.length) {
      this.clear();
      return [];
    }
    this.elapsed += stepMs;
    if (this.elapsed < 200) return [];
    const elapsed = this.elapsed;
    this.elapsed = 0;
    const jumps: SourceJump[] = [];
    const live = new Set(physics.sources.map(source => source.id));
    for (const id of Array.from(this.observations.keys())) if (!live.has(id)) this.observations.delete(id);
    for (const source of physics.sources) {
      let state = this.observations.get(source.id);
      // A manually moved source or sign change starts a fresh observation.
      if (!state || state.x !== source.x || state.y !== source.y || state.strength !== source.strength) {
        state = { x: source.x, y: source.y, strength: source.strength, settledMs: 0, cooldownMs: 0, passes: 0, visitors: new Map() };
        this.observations.set(source.id, state);
      }
      state.cooldownMs = Math.max(0, state.cooldownMs - elapsed);
      if (physics.interacting || state.cooldownMs > 0) {
        state.settledMs = 0;
        state.visitors.clear();
        continue;
      }
      let near = 0, slow = 0;
      const activeIds = new Set<number>();
      for (const shape of physics.shapes) {
        const body = shape.master;
        const dx = periodicDelta(body.position.x / physics.width, source.x, physics.boundary) * physics.width;
        const dy = periodicDelta(body.position.y / physics.height, source.y, physics.boundary) * physics.height;
        const distance = Math.hypot(dx, dy);
        const radius = Math.min(220, Math.max(60, source.radius * physics.height * .65)) + shape.size / 2;
        const velocity = Matter.Body.getVelocity(body);
        if (distance < radius) {
          near++;
          if (Math.hypot(velocity.x, velocity.y) < .8 && Math.abs(Matter.Body.getAngularVelocity(body)) < .035) slow++;
        }
        if (source.strength < -.005 && options.repellers) {
          activeIds.add(shape.id);
          if (distance > radius * 1.35) { state.visitors.delete(shape.id); continue; }
          const radialSpeed = distance > 1 ? (velocity.x * dx + velocity.y * dy) / distance : 0;
          let visit = state.visitors.get(shape.id);
          if (!visit && distance < radius) {
            visit = { incoming: radialSpeed < -.3, counted: false };
            state.visitors.set(shape.id, visit);
          }
          if (visit) {
            if (radialSpeed < -.3) visit.incoming = true;
            if (visit.incoming && !visit.counted && radialSpeed > .3) {
              state.passes++;
              visit.counted = true;
            }
          }
        }
      }
      for (const id of Array.from(state.visitors.keys())) if (!activeIds.has(id)) state.visitors.delete(id);
      const settled = source.strength > .005 && near > 0 && slow / near >= .75;
      state.settledMs = settled ? state.settledMs + elapsed : 0;
      const reason = state.settledMs >= options.settleSeconds * 1000 ? "settled"
        : source.strength < -.005 && options.repellers && state.passes >= options.repellerPasses ? "passes" : null;
      if (reason) {
        const destination = this.destination(physics, source, jumps, random);
        jumps.push({ id: source.id, ...destination, reason });
        state.x = destination.x; state.y = destination.y;
        state.cooldownMs = options.cooldownSeconds * 1000;
        state.settledMs = 0; state.passes = 0; state.visitors.clear();
      }
    }
    return jumps;
  }

  private destination(physics: BodyPhysics, source: FieldSource, pending: SourceJump[], random: () => number) {
    // Pick the best of a small bounded set, favouring open space away from the
    // old location. This stays responsive even for a crowded field.
    let best = { x: source.x, y: source.y }, bestScore = -Infinity;
    for (let i = 0; i < 24; i++) {
      const candidate = { x: random(), y: random() };
      const distance = (x: number, y: number) => Math.hypot(
        periodicDelta(candidate.x, x, physics.boundary) * physics.width / physics.height,
        periodicDelta(candidate.y, y, physics.boundary),
      );
      const move = distance(source.x, source.y);
      let clearance = .5;
      for (const shape of physics.shapes) clearance = Math.min(clearance,
        distance(shape.master.position.x / physics.width, shape.master.position.y / physics.height));
      for (const jump of pending) clearance = Math.min(clearance, distance(jump.x, jump.y));
      const score = Math.min(move, .3) + Math.min(clearance, .2);
      if (score > bestScore) { best = candidate; bestScore = score; }
    }
    return best;
  }
}
