import React from "react";
import { useGiraffeMode } from "./giraffeMode";
import type { GiraffeTier } from "./giraffeMode";

export interface GiraffeBadgeProps {
  /** Optional app key for a tier override scoped to this app. */
  appId?: string;
  className?: string;
  statusNote?: string | null;
  onTierChange?: (tier: GiraffeTier) => void;
}

const TIER_LABELS = {
  full: "🦒 Full",
  balanced: "🦒 Balanced",
  turbo: "🦒 Turbo",
} as const;

/**
 * Small, touch-friendly tier switcher. Mounting it opts the host page into
 * the shared Giraffe Mode controller; it does not enable a renderer by itself.
 */
export function GiraffeBadge({ appId, className, statusNote, onTierChange }: GiraffeBadgeProps) {
  const { tier, state, budget, cycleTier } = useGiraffeMode(appId);
  const label = TIER_LABELS[tier];
  const highlighted = state !== "SETTLED" || tier !== "full" || budget.renderScale < 1;

  const handleCycle = () => {
    const nextTier = cycleTier();
    onTierChange?.(nextTier);
  };

  return (
    <>
      <style>{`
        @keyframes giraffe-badge-pulse {
          from { box-shadow: 0 0 4px #f5b94255; }
          to { box-shadow: 0 0 12px #f5b942bb; }
        }
        @media (prefers-reduced-motion: reduce) {
          .giraffe-mode-badge { animation: none !important; }
        }
      `}</style>
      <span
        className={`giraffe-badge-wrap${className ? ` ${className}` : ""}`}
        style={{ display: "inline-flex", alignItems: "center", gap: 6 }}
      >
        <button
          type="button"
          className="giraffe-mode-badge"
          onClick={handleCycle}
          title={`🦒 Performance: ${tier}. Tap to cycle full, balanced, turbo.`}
          aria-label={`🦒 ${tier} performance. Tap to cycle tiers.`}
          style={{
            minWidth: 72,
            minHeight: 36,
            padding: "6px 9px",
            borderRadius: 999,
            border: `1px solid ${highlighted ? "#f5b942" : "#68717d"}`,
            background: highlighted ? "#3d3018" : "#20252b",
            color: "#f4f6f8",
            font: "600 12px/1.2 system-ui, sans-serif",
            cursor: "pointer",
            touchAction: "manipulation",
            boxShadow: highlighted ? "0 0 10px #f5b94288" : "inset 0 0 0 1px #ffffff0a",
            animation: highlighted ? "giraffe-badge-pulse 1.1s ease-in-out infinite alternate" : "none",
            whiteSpace: "nowrap",
          }}
        >
          {label}
          <span
            aria-hidden="true"
            style={{
              display: "inline-block",
              width: 7,
              height: 7,
              borderRadius: "50%",
              marginLeft: 6,
              verticalAlign: "middle",
              background: state === "SETTLED" ? "#63d58d" : state === "SETTLING" ? "#f5b942" : "#ff8d3a",
            }}
          />
        </button>
        {statusNote ? (
          <span
            role="status"
            aria-live="polite"
            style={{
              maxWidth: 150,
              padding: "5px 8px",
              border: "1px solid #f5b94266",
              borderRadius: 999,
              color: "#fff1c5",
              background: "#20252b",
              font: "600 10px/1.2 system-ui, sans-serif",
              whiteSpace: "nowrap",
            }}
          >
            {statusNote}
          </span>
        ) : null}
      </span>
    </>
  );
}
