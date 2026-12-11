export const SAMMY_BRIDGE_CHANNEL = "sammy.zzfxmod26.bridge.v1";

export type SammyBridgeCommand =
  | { type: "set-connection"; enabled: boolean }
  | { type: "set-instrument-level"; level: number }
  | { type: "select-patch"; patchId: string }
  | { type: "panic" };

export function parseSammyBridgeCommand(value: unknown): SammyBridgeCommand | null {
  if (!value || typeof value !== "object") return null;
  const message = value as Record<string, unknown>;
  if (message.channel !== SAMMY_BRIDGE_CHANNEL || typeof message.type !== "string") return null;

  switch (message.type) {
    case "set-connection":
      return typeof message.enabled === "boolean"
        ? { type: "set-connection", enabled: message.enabled }
        : null;
    case "set-instrument-level":
      return typeof message.level === "number" && Number.isFinite(message.level)
        && message.level >= 0 && message.level <= 1
        ? { type: "set-instrument-level", level: message.level }
        : null;
    case "select-patch":
      return typeof message.patchId === "string" && message.patchId.length <= 80
        ? { type: "select-patch", patchId: message.patchId }
        : null;
    case "panic":
      return { type: "panic" };
    default:
      return null;
  }
}

export function postSammyBridgeEvent(type: string, payload: Record<string, unknown> = {}): void {
  if (typeof window === "undefined" || window.parent === window) return;
  window.parent.postMessage({ channel: SAMMY_BRIDGE_CHANNEL, type, ...payload }, window.location.origin);
}
