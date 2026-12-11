/** Shared visual scale keeps the cheap parent/hull contact proxy in sync with drawing. */
export function getMurmurationParentScale(index: number, size: number, objectSize: number, variation: number): number {
  let value = (index + 1) ^ 0x3151;
  value = Math.imul(value ^ (value >>> 16), 0x7feb352d);
  value = Math.imul(value ^ (value >>> 15), 0x846ca68b);
  const unit = ((value ^ (value >>> 16)) >>> 0) / 0xffffffff;
  return size * objectSize / 100 * (1 + (unit * 2 - 1) * .65 * variation / 100);
}

export interface MurmurationShipRotation { x: number; y: number; z: number; w: number }
export const MURMURATION_IDENTITY_ROTATION: MurmurationShipRotation = { x: 0, y: 0, z: 0, w: 1 };

/**
 * Ship-oriented hull ellipsoid, inflated by a parent's approximate visible radius.
 * This is a contact proxy, not a triangle-level or per-child collision solver.
 */
export function getMurmurationShipContact(
  dx: number, dy: number, dz: number, parentRadius: number,
  q: MurmurationShipRotation = MURMURATION_IDENTITY_ROTATION,
): { radius: number; touching: boolean } {
  // Rotate the displacement by the inverse ship quaternion.
  const tx = 2 * (-q.y * dz + q.z * dy);
  const ty = 2 * (-q.z * dx + q.x * dz);
  const tz = 2 * (-q.x * dy + q.y * dx);
  const x = dx + q.w * tx - q.y * tz + q.z * ty;
  const y = dy + q.w * ty - q.z * tx + q.x * tz;
  const z = dz + q.w * tz - q.x * ty + q.y * tx;
  const r = Math.max(0, parentRadius);
  const metric = Math.hypot(x / (1.18 + r), y / (1.18 + r), z / (3.4 + r));
  return {
    radius: metric > 1e-8 ? Math.hypot(dx, dy, dz) / metric : 1.18 + r,
    touching: metric <= 1,
  };
}
