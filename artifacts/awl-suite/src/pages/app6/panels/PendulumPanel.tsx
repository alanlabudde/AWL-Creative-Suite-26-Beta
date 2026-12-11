import { Slider } from "@/components/ui/slider";
import type { PendulumState } from "../types";

export interface PendulumPanelProps {
  pendulums: PendulumState[];
  updatePendulum: (i: number, updates: Partial<PendulumState>) => void;
}

export function PendulumPanel({ pendulums, updatePendulum }: PendulumPanelProps) {
  return (
    <div className="border-t border-gray-600 pt-3 mt-3 space-y-3">
      <div className="text-xs text-gray-400">{pendulums.length} Pendulum{pendulums.length > 1 ? "s" : ""}</div>
      {pendulums.map((p: PendulumState, i: number) => (
        <div key={i} className="border-t border-gray-700 pt-2 space-y-2">
          <div className="flex items-center gap-2">
            <span className="text-xs text-gray-400">#{i + 1}</span>
            <input
              type="color"
              value={p.color}
              onChange={(e) => updatePendulum(i, { color: e.target.value })}
              className="w-6 h-6 cursor-pointer"
              data-testid={`color-pendulum-${i}`}
            />
            <label className="flex items-center gap-1 ml-2 cursor-pointer">
              <input
                type="checkbox"
                checked={p.showTrail}
                onChange={(e) => updatePendulum(i, { showTrail: e.target.checked })}
                data-testid={`checkbox-trail-${i}`}
              />
              <span className="text-xs">Trail</span>
            </label>
          </div>
          <label className="flex items-center gap-2">
            <span className="text-xs w-12">Length:</span>
            <Slider
              value={[p.length]}
              onValueChange={(v: number[]) => updatePendulum(i, { length: v[0] })}
              min={20} max={200} step={1}
              className="flex-1"
              data-testid={`slider-length-${i}`}
            />
            <span className="w-8 text-right font-mono text-xs">{p.length}</span>
          </label>
          <label className="flex items-center gap-2">
            <span className="text-xs w-12">Mass:</span>
            <Slider
              value={[p.mass]}
              onValueChange={(v: number[]) => updatePendulum(i, { mass: v[0] })}
              min={0.1} max={5} step={0.1}
              className="flex-1"
              data-testid={`slider-mass-${i}`}
            />
            <span className="w-8 text-right font-mono text-xs">{p.mass.toFixed(1)}</span>
          </label>
        </div>
      ))}
    </div>
  );
}
