import type { TeleportOptions } from "./field-teleport";

export default function TeleportControls({ options, onPatch, status }: {
  options: TeleportOptions;
  onPatch: (patch: Partial<TeleportOptions>) => void;
  status: string;
}) {
  return <section className="tf-source-scatter-control" aria-label="Source teleport">
    <button className="tf-tool" type="button" aria-label="Teleport" aria-pressed={options.enabled}
      onClick={() => onPatch({ enabled: !options.enabled })}>
      Teleport · {options.enabled ? "On" : "Off"}
    </button>
    <p className="tf-source-move-note">When nearby bodies settle, move that attractor to fresh random space. Bodies stay where they are and respond to the new field. Works while running, even when manual source movement is locked.</p>
    <label className="tf-check">
      <input type="checkbox" aria-label="Teleport repellers after deflections" checked={options.repellers}
        onChange={event => onPatch({ repellers: event.currentTarget.checked })} />
      <span>Also teleport repellers after deflections</span>
    </label>
    <label className="tf-slider-block">
      <span className="tf-slider-meta"><span>Settling delay</span><strong>{options.settleSeconds}s</strong></span>
      <input className="tf-range" type="range" aria-label="Teleport settling delay" min="1" max="15" step=".5"
        value={options.settleSeconds} onChange={event => onPatch({ settleSeconds: Number(event.currentTarget.value) })} />
    </label>
    <label className="tf-slider-block">
      <span className="tf-slider-meta"><span>Source cooldown</span><strong>{options.cooldownSeconds}s</strong></span>
      <input className="tf-range" type="range" aria-label="Teleport cooldown" min="2" max="30" step="1"
        value={options.cooldownSeconds} onChange={event => onPatch({ cooldownSeconds: Number(event.currentTarget.value) })} />
    </label>
    {options.repellers && <label className="tf-slider-block">
      <span className="tf-slider-meta"><span>Deflections before moving</span><strong>{options.repellerPasses}</strong></span>
      <input className="tf-range" type="range" aria-label="Repeller deflections before teleport" min="2" max="50" step="1"
        value={options.repellerPasses} onChange={event => onPatch({ repellerPasses: Number(event.currentTarget.value) })} />
    </label>}
    <p className="tf-source-move-note" role="status">{status || "Off by default. Repeller deflections count an inward approach followed by an outward turn—not collisions with the marker. Teleport waits while you interact."}</p>
  </section>;
}
