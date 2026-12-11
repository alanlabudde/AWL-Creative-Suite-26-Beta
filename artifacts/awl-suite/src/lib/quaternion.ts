export type Quat = { x: number; y: number; z: number; w: number };

export const IDENTITY_QUAT: Quat = { x: 0, y: 0, z: 0, w: 1 };

export const quatMul = (a: Quat, b: Quat): Quat => ({
  x: a.w * b.x + a.x * b.w + a.y * b.z - a.z * b.y,
  y: a.w * b.y - a.x * b.z + a.y * b.w + a.z * b.x,
  z: a.w * b.z + a.x * b.y - a.y * b.x + a.z * b.w,
  w: a.w * b.w - a.x * b.x - a.y * b.y - a.z * b.z,
});

export const quatNormalize = (q: Quat): Quat => {
  const len = Math.hypot(q.x, q.y, q.z, q.w);
  return len === 0
    ? { ...IDENTITY_QUAT }
    : { x: q.x / len, y: q.y / len, z: q.z / len, w: q.w / len };
};

export const quatFromAxisAngle = (axis: [number, number, number], angle: number): Quat => {
  const half = angle * 0.5;
  const s = Math.sin(half);
  return quatNormalize({ x: axis[0] * s, y: axis[1] * s, z: axis[2] * s, w: Math.cos(half) });
};

export function quatFromEulerDegrees(yaw: number, pitch: number, roll: number): Quat {
  const qYaw = quatFromAxisAngle([0, 1, 0], yaw * Math.PI / 180);
  const qPitch = quatFromAxisAngle([1, 0, 0], pitch * Math.PI / 180);
  const qRoll = quatFromAxisAngle([0, 0, 1], roll * Math.PI / 180);
  return quatNormalize(quatMul(qYaw, quatMul(qPitch, qRoll)));
}

export function quatToMat3ColumnMajor(q: Quat | null | undefined): Float32Array {
  // Camera state is UI-owned and can briefly be absent during a hot reload or
  // interrupted gesture. Treat that transient state as reset instead of
  // crashing while destructuring the quaternion.
  const safe = q ?? IDENTITY_QUAT;
  const { x, y, z, w } = safe;
  const x2 = x + x, y2 = y + y, z2 = z + z;
  const xx = x * x2, xy = x * y2, xz = x * z2;
  const yy = y * y2, yz = y * z2, zz = z * z2;
  const wx = w * x2, wy = w * y2, wz = w * z2;
  return new Float32Array([
    1.0 - (yy + zz), xy + wz,          xz - wy,
    xy - wz,          1.0 - (xx + zz), yz + wx,
    xz + wy,          yz - wx,         1.0 - (xx + yy),
  ]);
}

export function quatRotateVector(q: Quat, vector: [number, number, number]): [number, number, number] {
  const matrix = quatToMat3ColumnMajor(q);
  return [
    matrix[0] * vector[0] + matrix[3] * vector[1] + matrix[6] * vector[2],
    matrix[1] * vector[0] + matrix[4] * vector[1] + matrix[7] * vector[2],
    matrix[2] * vector[0] + matrix[5] * vector[1] + matrix[8] * vector[2],
  ];
}

export function getCameraRight(q: Quat): [number, number, number] {
  return quatRotateVector(q, [1, 0, 0]);
}

export function getCameraForward(q: Quat): [number, number, number] {
  return quatRotateVector(q, [0, 0, 1]);
}

export function getDragQuaternion(
  dx: number,
  dy: number,
  sensitivity: number,
  camRight: [number, number, number],
  worldUp: [number, number, number] = [0, 1, 0],
): Quat {
  const qYaw = quatFromAxisAngle(worldUp, -dx * sensitivity);
  const qPitch = quatFromAxisAngle(camRight, -dy * sensitivity);
  return quatNormalize(quatMul(qYaw, qPitch));
}

export function quatToEulerDegrees(q: Quat): { yaw: number; pitch: number; roll: number } {
  const matrix = quatToMat3ColumnMajor(q);
  const pitch = -Math.asin(Math.max(-1, Math.min(1, matrix[7])));
  const cosPitch = Math.cos(pitch);
  if (Math.abs(cosPitch) < 0.0001) {
    return {
      yaw: -Math.atan2(-matrix[6], matrix[0]) * 180 / Math.PI,
      pitch: pitch * 180 / Math.PI,
      roll: 0,
    };
  }
  return {
    yaw: -Math.atan2(-matrix[6], matrix[8]) * 180 / Math.PI,
    pitch: pitch * 180 / Math.PI,
    roll: -Math.atan2(-matrix[1], matrix[4]) * 180 / Math.PI,
  };
}