import Matter from "matter-js";
import type { BodyConnector } from "./body-connectors";
import { excludeConnectorEndpoints } from "./connector-collisions";

const { Bodies, Body, Composite, Constraint } = Matter;

export function removeSolidConnector(world: Matter.Composite, connector: BodyConnector) {
  Composite.remove(world, connector.solidConstraints);
  Composite.remove(world, connector.solidParts.map(part => part.body));
  connector.solidParts = [];
  connector.solidConstraints = [];
}

/** Dynamic bars and joints, not fixed obstacles: Matter transfers an impact
 * into the endpoint objects. A solid spring is an articulated soft-jointed
 * envelope rather than a simulation of each turn of a metal coil. */
export function buildSolidConnector(
  world: Matter.Composite,
  connector: BodyConnector,
  options: {
    enabled: boolean; scale: number; width: number; height: number; toroidal: boolean;
    a: Matter.Vector; b: Matter.Vector; bounce: number; friction: number;
    endpointA: (tileX: number, tileY: number) => Matter.Body;
    endpointB: (tileX: number, tileY: number) => Matter.Body;
  },
) {
  removeSolidConnector(world, connector);
  if (!options.enabled || options.scale <= 0) return;
  const { a, b, width, height, toroidal } = options;
  const dx = b.x - a.x, dy = b.y - a.y;
  const distance = Math.max(1, Math.hypot(dx, dy));
  const count = connector.mode === "strut" ? 1 : 12;
  const segmentLength = connector.restLength / count;
  const thickness = (connector.mode === "strut" ? 14 : 8) * options.scale;
  const angle = Math.atan2(dy, dx);
  const shifts = toroidal ? [-1, 0, 1] : [0];
  const endpointBodies: Matter.Body[] = [];
  for (const tileX of shifts) for (const tileY of shifts) {
    const endA = options.endpointA(tileX, tileY);
    const endB = options.endpointB(tileX + (toroidal ? connector.wrapX : 0), tileY + (toroidal ? connector.wrapY : 0));
    endpointBodies.push(endA, endB);
    const segments = [];
    for (let segment = 0; segment < count; segment++) {
      const t = (segment + .5) / count;
      const body = Bodies.rectangle(a.x + dx * t + tileX * width, a.y + dy * t + tileY * height,
        segmentLength, Math.max(1, thickness), {
          angle, density: 0.0002, frictionAir: 0.005,
          restitution: options.bounce, friction: options.friction,
          collisionFilter: { group: 0 },
        });
      Body.setVelocity(body, {
        x: endA.velocity.x * (1 - t) + endB.velocity.x * t,
        y: endA.velocity.y * (1 - t) + endB.velocity.y * t,
      });
      connector.solidParts.push({ body, tileX, tileY, segment, length: segmentLength, thickness });
      segments.push(body);
    }
    const jointStiffness = connector.mode === "strut" ? 1 : Math.min(.6, Math.max(.003, connector.stiffness * count));
    const joint = (bodyA: Matter.Body, pointA: Matter.Vector, bodyB: Matter.Body, pointB: Matter.Vector) => {
      // Constraint point offsets are world-rotated when constructed; Matter
      // subsequently rotates them incrementally with their attached bodies.
      connector.solidConstraints.push(Constraint.create({
        bodyA, pointA, bodyB, pointB, length: 0,
        stiffness: jointStiffness, damping: connector.mode === "strut" ? .1 : connector.damping,
      }));
    };
    const offset = (x: number) => ({ x: Math.cos(angle) * x, y: Math.sin(angle) * x });
    const anchor = (body: Matter.Body, local: Matter.Vector) => Matter.Vector.rotate(local, body.angle);
    joint(endA, anchor(endA, connector.anchorA), segments[0], offset(-segmentLength / 2));
    for (let i = 1; i < segments.length; i++) {
      joint(segments[i - 1], offset(segmentLength / 2), segments[i], offset(-segmentLength / 2));
    }
    joint(segments[segments.length - 1], offset(segmentLength / 2), endB, anchor(endB, connector.anchorB));
  }
  // Include all translated endpoint filters, including those shared by other
  // connectors. Endpoint-to-endpoint collision rules remain untouched.
  const ignoredBodies = [...endpointBodies, ...connector.solidParts.map(part => part.body)];
  for (const part of connector.solidParts) excludeConnectorEndpoints(part.body, ignoredBodies);
  Composite.add(world, [...connector.solidParts.map(part => part.body), ...connector.solidConstraints]);
}

export function syncSolidCopies(connector: BodyConnector, width: number, height: number) {
  const masters = connector.solidParts.filter(part => part.tileX === 0 && part.tileY === 0);
  for (const part of connector.solidParts) {
    if (!part.tileX && !part.tileY) continue;
    const master = masters[part.segment]?.body;
    if (!master) continue;
    Body.setPosition(part.body, { x: master.position.x + part.tileX * width, y: master.position.y + part.tileY * height });
    Body.setAngle(part.body, master.angle);
    Body.setVelocity(part.body, Body.getVelocity(master));
    Body.setAngularVelocity(part.body, Body.getAngularVelocity(master));
  }
}
