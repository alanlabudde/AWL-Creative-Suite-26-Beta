import Matter from "matter-js";
import { wrap01 } from "./field-model";

const LABEL = "Alexander held pointer";

/** Temporary static Matter colliders, translated like the dynamic toroidal bodies. */
export class PointerBumper {
  private bodies: Matter.Body[] = [];
  point: { x: number; y: number; radius: number } | null = null;
  bounce = .85;

  constructor(private engine: Matter.Engine) {
    // Matter normally takes the larger restitution of the two bodies. Override
    // the new contact's material so this control can genuinely reach zero bounce.
    Matter.Events.on(engine, "collisionStart", event => {
      for (const pair of event.pairs) {
        if (pair.bodyA.label === LABEL || pair.bodyB.label === LABEL) pair.restitution = this.bounce;
      }
    });
  }

  start(x: number, y: number, radius: number, width: number, height: number, toroidal: boolean) {
    this.clear();
    this.point = { x, y, radius };
    const tiles = toroidal ? [-1, 0, 1] : [0];
    for (const dx of tiles) for (const dy of tiles) {
      this.bodies.push(Matter.Bodies.circle(x * width + dx * width, y * height + dy * height, radius, {
        isStatic: true, restitution: this.bounce, friction: 0, frictionStatic: 0, label: LABEL,
        plugin: { tileX: dx, tileY: dy },
      }, 32));
    }
    Matter.Composite.add(this.engine.world, this.bodies);
  }

  move(x: number, y: number, width: number, height: number, toroidal: boolean) {
    if (!this.point) return;
    this.point.x = toroidal ? wrap01(x) : x;
    this.point.y = toroidal ? wrap01(y) : y;
    for (const body of this.bodies) {
      Matter.Body.setPosition(body, {
        x: (this.point.x + body.plugin.tileX) * width,
        y: (this.point.y + body.plugin.tileY) * height,
      });
    }
  }

  clear() {
    for (const body of this.bodies) Matter.Composite.remove(this.engine.world, body);
    this.bodies = [];
    this.point = null;
  }
}
