export const ZZFX_BRIDGE_CHANNEL = "sammy.zzfxmod26.bridge.v1";

export type ZzfxBridgeEvent =
  | { type: "ready" }
  | { type: "panic" }
  | { type: "note-on"; pointerId: number; midiNote: number; velocity: number }
  | { type: "note-off"; pointerId: number }
  | { type: "note-glide"; pointerId: number; midiNote: number; velocity: number }
  | { type: "note-volume"; pointerId: number; velocity: number }
  | { type: "instrument-level"; level: number }
  | { type: "patch-change"; patchId: string };

export type ZzfxBridgeCommand =
  | { type: "set-connection"; enabled: boolean }
  | { type: "set-instrument-level"; level: number }
  | { type: "select-patch"; patchId: string }
  | { type: "panic" };

function isUnitInterval(value: unknown): value is number {
  return typeof value === "number" && Number.isFinite(value) && value >= 0 && value <= 1;
}

function isPointerId(value: unknown): value is number {
  return typeof value === "number" && Number.isInteger(value) && value >= 0;
}

function isMidiNote(value: unknown): value is number {
  return typeof value === "number" && Number.isFinite(value) && value >= 0 && value <= 127;
}

export function parseZzfxBridgeEvent(value: unknown): ZzfxBridgeEvent | null {
  if (!value || typeof value !== "object") return null;
  const message = value as Record<string, unknown>;
  if (message.channel !== ZZFX_BRIDGE_CHANNEL || typeof message.type !== "string") return null;

  switch (message.type) {
    case "ready":
      return { type: "ready" };
    case "panic":
      return { type: "panic" };
    case "note-on":
      return isPointerId(message.pointerId) && isMidiNote(message.midiNote) && isUnitInterval(message.velocity)
        ? { type: "note-on", pointerId: message.pointerId, midiNote: message.midiNote, velocity: message.velocity }
        : null;
    case "note-off":
      return isPointerId(message.pointerId)
        ? { type: "note-off", pointerId: message.pointerId }
        : null;
    case "note-glide":
      return isPointerId(message.pointerId) && isMidiNote(message.midiNote) && isUnitInterval(message.velocity)
        ? { type: "note-glide", pointerId: message.pointerId, midiNote: message.midiNote, velocity: message.velocity }
        : null;
    case "note-volume":
      return isPointerId(message.pointerId) && isUnitInterval(message.velocity)
        ? { type: "note-volume", pointerId: message.pointerId, velocity: message.velocity }
        : null;
    case "instrument-level":
      return isUnitInterval(message.level)
        ? { type: "instrument-level", level: message.level }
        : null;
    case "patch-change":
      return typeof message.patchId === "string" && message.patchId.length <= 80
        ? { type: "patch-change", patchId: message.patchId }
        : null;
    default:
      return null;
  }
}
