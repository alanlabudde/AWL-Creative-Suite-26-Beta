import Matter from "matter-js";

// Pair-specific exclusions are needed: a connector ignores only its own two
// endpoint objects, not every other body in that assembly. Ordinary Matter
// categories/groups alone cannot express this for arbitrary link graphs.
const ignored = new WeakMap<Matter.ICollisionFilter, Set<Matter.ICollisionFilter>>();
const nativeCanCollide = Matter.Detector.canCollide;
Matter.Detector.canCollide = (a, b) =>
  !ignored.get(a)?.has(b) && !ignored.get(b)?.has(a) && nativeCanCollide(a, b);

export function excludeConnectorEndpoints(body: Matter.Body, endpoints: Matter.Body[]) {
  ignored.set(body.collisionFilter, new Set(endpoints.map(endpoint => endpoint.collisionFilter)));
}
