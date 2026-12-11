import { getUltraNuclearAccelerationMultiplier } from "./screenThrottle";

export type FlyingWorldFlightMode = "easy" | "buggy";

export interface EasyFlightInput {
  heading: number;
  turn: number;
  climb: number;
  thrust: number;
  rocketMode: boolean;
  nuclearMode?: boolean;
  ultraNuclearLevel?: number;
  deltaSeconds: number;
}

export interface EasyFlightCommand {
  heading: number;
  accelerationX: number;
  accelerationY: number;
  accelerationZ: number;
}

export interface FlightPadAxes {
  turn: number;
  climb: number;
}

export interface PilotStickAxes extends FlightPadAxes {
  visualX: number;
  visualY: number;
}

export interface PausedJoystickLook {
  yawRadians: number;
  pitchRadians: number;
}

export const MAX_STICK_CLIMB = 2.45;

export type VerticalManeuverDirection = "climb" | "dive";
export type CompassCardinal = "N" | "E" | "S" | "W";
export type FlightAltitudeReference = "MSL" | "SIM";

export interface FlightVelocityVector {
  x: number;
  y: number;
  z: number;
}

const COMPASS_BEARINGS: Array<{ cardinal: CompassCardinal; bearingDegrees: number }> = [
  { cardinal: "N", bearingDegrees: 0 },
  { cardinal: "E", bearingDegrees: 90 },
  { cardinal: "S", bearingDegrees: 180 },
  { cardinal: "W", bearingDegrees: 270 },
];

const clamp = (value: number, min: number, max: number) =>
  Math.min(max, Math.max(min, Number.isFinite(value) ? value : 0));

export function getCompassCardinalPositions(headingDegrees: number): Array<{
  cardinal: CompassCardinal;
  relativeDegrees: number;
  positionPercent: number;
  visible: boolean;
}> {
  const heading = ((Number.isFinite(headingDegrees) ? headingDegrees : 0) % 360 + 360) % 360;
  return COMPASS_BEARINGS.map(({ cardinal, bearingDegrees }) => {
    const relativeDegrees = (bearingDegrees - heading + 540) % 360 - 180;
    return {
      cardinal,
      relativeDegrees,
      positionPercent: 50 + relativeDegrees / 180 * 92,
      visible: Math.abs(relativeDegrees) <= 90,
    };
  });
}

export function computeAirSpeed(velocity: FlightVelocityVector, wind: FlightVelocityVector): number {
  return Math.hypot(velocity.x - wind.x, velocity.y - wind.y, velocity.z - wind.z);
}

export function computeFlightAltitude(worldY: number, baseElevationMeters: number | null): {
  meters: number;
  reference: FlightAltitudeReference;
} {
  return baseElevationMeters === null
    ? { meters: worldY, reference: "SIM" }
    : { meters: baseElevationMeters + worldY, reference: "MSL" };
}

export function resolveScreenVerticalManeuver(
  originY: number,
  currentY: number,
  zoneHeight: number,
  active: VerticalManeuverDirection | null,
): VerticalManeuverDirection | null {
  const height = Math.max(1, zoneHeight);
  if (active) {
    const centerTolerance = Math.max(48, height * 0.065);
    return Math.abs(currentY - originY) <= centerTolerance ? null : active;
  }

  const triggerDistance = Math.max(150, height * 0.32);
  if (originY <= height * 0.18 && currentY - originY >= triggerDistance) return "climb";
  if (originY >= height * 0.82 && originY - currentY >= triggerDistance) return "dive";
  return null;
}

/**
 * Keep ordinary stick movement familiar, then ramp yaw and climb/descent only
 * when the pointer continues beyond the pad edge. Pointer capture lets that
 * overtravel remain continuous outside the visible control.
 */
export function shapePilotStickInput(rawX: number, rawY: number): PilotStickAxes {
  let visualX = clamp(rawX, -1, 1);
  let visualY = clamp(rawY, -1, 1);
  const magnitude = Math.hypot(visualX, visualY);
  if (magnitude > 1) {
    visualX /= magnitude;
    visualY /= magnitude;
  }

  const turnRadius = 1.45;
  const horizontalMagnitude = Math.abs(rawX);
  const normalTurn = 0.55 * Math.pow(clamp(horizontalMagnitude / turnRadius, 0, 1), 1.3);
  const overtravelTurn = clamp((horizontalMagnitude - turnRadius) / 1.25, 0, 1) * 1.45;
  const turn = Math.sign(rawX) * (normalTurn + overtravelTurn);

  return {
    visualX,
    visualY,
    turn,
    climb: clamp(rawY * 1.12, -1, 1)
      + Math.sign(rawY) * clamp((Math.abs(rawY) - 1.45) / 1.25, 0, 1) * 1.45,
  };
}

/**
 * Map a paused stick gesture to camera look angles without sending any flight
 * input. The lower-right diagonal is a deliberate 180-degree look-behind gesture.
 */
export function mapPausedJoystickLook(rawX: number, rawY: number): PausedJoystickLook {
  const x = clamp(rawX, -1, 1);
  const y = clamp(rawY, -1, 1);
  const magnitude = Math.hypot(x, y);
  const deadZone = 0.14;
  if (magnitude <= deadZone) return { yawRadians: 0, pitchRadians: 0 };

  const strength = clamp((magnitude - deadZone) / (1 - deadZone), 0, 1);
  const directionX = x / magnitude;
  const directionY = y / magnitude;
  const directionAngle = Math.atan2(directionY, directionX);
  const isLowerRightLookBehind = directionX > 0
    && directionY > 0
    && Math.abs(directionAngle - Math.PI / 4) <= Math.PI / 9;

  if (isLowerRightLookBehind) {
    return { yawRadians: Math.PI * strength, pitchRadians: 0 };
  }

  return {
    // A camera looks down its local -Z axis, so a negative local yaw turns its
    // view toward local +X (the pilot's right).
    yawRadians: -directionX * strength * THREE_DEGREES_TO_RADIANS * 95,
    pitchRadians: -directionY * strength * THREE_DEGREES_TO_RADIANS * 90,
  };
}

const THREE_DEGREES_TO_RADIANS = Math.PI / 180;

export const ROCKET_ACCELERATION_MULTIPLIER = 3.5;
export const NUCLEAR_ACCELERATION_MULTIPLIER = 8;

export function readFlightPadAxes(keys: ReadonlySet<string>): FlightPadAxes {
  if (keys.has("5")) return { turn: 0, climb: 0 };
  const turnLeft = keys.has("4") || keys.has("7") || keys.has("1");
  const turnRight = keys.has("6") || keys.has("9") || keys.has("3");
  const climb = keys.has("7") || keys.has("8") || keys.has("9");
  const descend = keys.has("1") || keys.has("2") || keys.has("3");
  return {
    turn: Number(turnRight) - Number(turnLeft),
    climb: Number(climb) - Number(descend),
  };
}

/**
 * A deliberately simple, horizon-friendly arcade control profile.
 * Wind, thermals, lift/drag simulation, and body pitch/roll are separate
 * systems; this profile only turns, climbs/descends, and applies pilot thrust.
 */
export function stepEasyFlight(input: EasyFlightInput): EasyFlightCommand {
  const dt = clamp(input.deltaSeconds, 0, 0.05);
  const heading = Math.atan2(
    Math.sin(input.heading - clamp(input.turn, -2, 2) * 0.95 * dt),
    Math.cos(input.heading - clamp(input.turn, -2, 2) * 0.95 * dt),
  );

  const thrustScale = clamp(input.thrust, -100, 100) / 100 * 6.5
    * (input.nuclearMode
      ? NUCLEAR_ACCELERATION_MULTIPLIER * getUltraNuclearAccelerationMultiplier(input.ultraNuclearLevel ?? 0)
      : input.rocketMode ? ROCKET_ACCELERATION_MULTIPLIER : 1);
  const forwardX = Math.sin(heading);
  const forwardZ = Math.cos(heading);

  return {
    heading,
    accelerationX: forwardX * thrustScale,
    accelerationY: clamp(input.climb, -MAX_STICK_CLIMB, MAX_STICK_CLIMB) * 4.8,
    accelerationZ: forwardZ * thrustScale,
  };
}

export function impactWiggleAmplitude(velocityChange: number, strengthPercent: number): number {
  const impact = clamp(velocityChange, 0, 10);
  const strength = clamp(strengthPercent, 0, 300) / 100;
  if (impact < 0.05 || strength === 0) return 0;
  const normalizedImpact = clamp((impact - 0.05) / 2.95, 0, 1);
  const easedImpact = normalizedImpact * normalizedImpact * (3 - 2 * normalizedImpact);
  // Even a light bump gets a small visible response; stronger impacts build fast.
  return (0.12 + easedImpact * 0.88) * strength;
}
