import { useEffect, useRef, type CSSProperties, type ReactNode } from "react";

export type LtccJourneyStageStatus = "ready" | "updating" | "pending" | "error";

export interface LtccSimplificationStage {
  id: string;
  label: string;
  status: LtccJourneyStageStatus;
  pointCount?: number;
  segmentCount?: number;
  note?: string;
}

export interface LtccSimplificationJourneyProps {
  stages: LtccSimplificationStage[];
  selectedStageIndex: number;
  onSelectedStageIndexChange: (index: number) => void;
  playing: boolean;
  onPlayPause: (playing: boolean) => void;
  rangeControlValue?: number;
  onRangeControlChange?: (value: number) => void;
  stagePreview: ReactNode;
}

const statusPresentation: Record<
  LtccJourneyStageStatus,
  { label: string; color: string; background: string }
> = {
  ready: { label: "Current preview", color: "#245a3b", background: "#e8f1e8" },
  updating: { label: "Updating preview", color: "#795516", background: "#fff2d3" },
  pending: { label: "Not prepared", color: "#59616a", background: "#edf0f1" },
  error: { label: "Preview error", color: "#8b3430", background: "#f9e9e5" },
};

const baseButtonStyle: CSSProperties = {
  minHeight: 44,
  padding: "0 13px",
  border: "1px solid #b7ad98",
  borderRadius: 6,
  background: "#fbf8ef",
  color: "#292c32",
  font: "600 12px/1.2 'Spline Sans Mono', ui-monospace, monospace",
  cursor: "pointer",
  touchAction: "manipulation",
};

export function LtccSimplificationJourney({
  stages,
  selectedStageIndex,
  onSelectedStageIndexChange,
  playing,
  onPlayPause,
  rangeControlValue,
  onRangeControlChange,
  stagePreview,
}: LtccSimplificationJourneyProps) {
  const selectedStage = stages[selectedStageIndex];
  const safeIndex = selectedStage ? selectedStageIndex : -1;
  const currentStatus = selectedStage
    ? statusPresentation[selectedStage.status]
    : statusPresentation.pending;
  const onStageChangeRef = useRef(onSelectedStageIndexChange);
  const onPlayPauseRef = useRef(onPlayPause);

  onStageChangeRef.current = onSelectedStageIndexChange;
  onPlayPauseRef.current = onPlayPause;

  const prefersReducedMotion = useRef(false);

  useEffect(() => {
    const media = window.matchMedia("(prefers-reduced-motion: reduce)");
    const updatePreference = () => {
      prefersReducedMotion.current = media.matches;
    };
    updatePreference();
    media.addEventListener?.("change", updatePreference);
    return () => media.removeEventListener?.("change", updatePreference);
  }, []);

  useEffect(() => {
    if (!playing) return;
    if (stages.length < 1 || selectedStageIndex < 0 || selectedStageIndex >= stages.length - 1) {
      onPlayPauseRef.current(false);
      return;
    }

    const delay = prefersReducedMotion.current ? 1800 : 1050;
    const timer = window.setTimeout(() => {
      const nextIndex = selectedStageIndex + 1;
      if (nextIndex >= stages.length) {
        onPlayPauseRef.current(false);
      } else {
        onStageChangeRef.current(nextIndex);
      }
    }, delay);

    return () => window.clearTimeout(timer);
  }, [playing, selectedStageIndex, stages.length]);

  const selectStage = (index: number) => {
    if (index >= 0 && index < stages.length) onSelectedStageIndexChange(index);
  };

  const togglePlayback = () => {
    if (playing) {
      onPlayPause(false);
      return;
    }
    if (!stages.length) return;
    if (safeIndex < 0 || safeIndex === stages.length - 1) {
      onSelectedStageIndexChange(0);
    }
    onPlayPause(true);
  };

  return (
    <section
      aria-label="LTCC simplification journey"
      style={{
        display: "grid",
        gap: 10,
        padding: 12,
        border: "1px solid #c8bea8",
        borderRadius: 8,
        background: "#f5f1e6",
        color: "#292c32",
        fontFamily: "'Spline Sans Mono', ui-monospace, monospace",
        fontSize: 12,
        minWidth: 0,
      }}
      data-testid="panel-ltcc-simplification-journey"
    >
      <style>{`
        .ltcc-journey-stage-list {
          display: flex;
          gap: 6px;
          overflow-x: auto;
          padding: 2px 2px 6px;
          overscroll-behavior-x: contain;
          scrollbar-width: thin;
          -webkit-overflow-scrolling: touch;
        }
        .ltcc-journey-stage-list button { flex: 0 0 auto; }
        .ltcc-journey-stage-list button:focus-visible,
        .ltcc-journey-controls button:focus-visible,
        .ltcc-journey-range input:focus-visible {
          outline: 3px solid #b68422;
          outline-offset: 2px;
        }
        .ltcc-journey-preview { min-width: 0; }
        @media (max-width: 600px) {
          .ltcc-journey-head { align-items: flex-start !important; flex-direction: column; }
          .ltcc-journey-controls { width: 100%; }
          .ltcc-journey-controls button { flex: 1; }
          .ltcc-journey-range { width: 100%; }
          .ltcc-journey-range input { min-height: 34px; }
        }
        @media (prefers-reduced-motion: reduce) {
          .ltcc-journey-stage-list, .ltcc-journey-stage-list * { scroll-behavior: auto !important; }
        }
      `}</style>

      <header
        className="ltcc-journey-head"
        style={{ display: "flex", alignItems: "center", justifyContent: "space-between", gap: 10 }}
      >
        <div style={{ minWidth: 0 }}>
          <div style={{ color: "#7b6b4c", fontSize: 10, fontWeight: 700, letterSpacing: ".08em", textTransform: "uppercase" }}>
            Toroidal path · preparation
          </div>
          <h2 style={{ margin: "3px 0 0", font: "700 17px/1.2 'Bricolage Grotesque', sans-serif" }}>
            Simplification journey
          </h2>
        </div>
        <div className="ltcc-journey-controls" style={{ display: "flex", gap: 6 }}>
          <button
            type="button"
            onClick={togglePlayback}
            disabled={!stages.length}
            aria-label={playing ? "Pause stage playback" : "Play stages"}
            aria-pressed={playing}
            data-testid="button-ltcc-journey-play-pause"
            style={{
              ...baseButtonStyle,
              background: playing ? "#29394a" : "#e5bd5b",
              borderColor: playing ? "#29394a" : "#c49d3e",
              color: playing ? "#f7f2e7" : "#292c32",
            }}
          >
            {playing ? "Pause" : "Play stages"}
          </button>
          <span
            role="status"
            aria-live="polite"
            data-testid="status-ltcc-journey-playback"
            style={{ alignSelf: "center", minWidth: 68, color: "#59616a", fontSize: 10 }}
          >
            {playing ? "Playing" : "Paused"}
          </span>
        </div>
      </header>

      {stages.length > 0 ? (
        <>
          <div
            className="ltcc-journey-stage-list"
            role="group"
            aria-label="Select preparation stage"
            data-testid="selector-ltcc-journey-stages"
          >
            {stages.map((stage, index) => {
              const selected = index === safeIndex;
              return (
                <button
                  key={stage.id}
                  type="button"
                  onClick={() => selectStage(index)}
                  aria-current={selected ? "step" : undefined}
                  aria-pressed={selected}
                  data-testid={`button-ltcc-journey-stage-${stage.id}`}
                  style={{
                    ...baseButtonStyle,
                    borderColor: selected ? "#8c681e" : "#c8bea8",
                    background: selected ? "#f0d98f" : "#fbf8ef",
                    boxShadow: selected ? "inset 0 -3px 0 #9b7526" : "none",
                    textAlign: "left",
                  }}
                >
                  <span style={{ display: "block", color: "#847654", fontSize: 9 }}>0{index + 1}</span>
                  <span>{stage.label}</span>
                </button>
              );
            })}
          </div>

          <label
            className="ltcc-journey-range"
            style={{ display: "grid", gridTemplateColumns: "auto minmax(80px, 1fr) auto", alignItems: "center", gap: 10 }}
          >
            <span style={{ fontWeight: 700 }}>Stage scrubber</span>
            <input
              type="range"
              min={0}
              max={stages.length - 1}
              step={1}
              value={Math.max(0, safeIndex)}
              onChange={event => selectStage(Number(event.currentTarget.value))}
              aria-label="Choose simplification stage"
              data-testid="slider-ltcc-journey-stage"
              style={{ width: "100%", minHeight: 32, accentColor: "#b68422", touchAction: "pan-x" }}
            />
            <output data-testid="text-ltcc-journey-position" style={{ color: "#675b43", whiteSpace: "nowrap" }}>
              {safeIndex >= 0 ? `${safeIndex + 1} / ${stages.length}` : `— / ${stages.length}`}
            </output>
          </label>
        </>
      ) : (
        <div
          role="status"
          data-testid="status-ltcc-journey-empty"
          style={{ padding: 12, border: "1px dashed #b7ad98", borderRadius: 6, color: "#59616a" }}
        >
          No preparation stages are available yet.
        </div>
      )}

      {onRangeControlChange && rangeControlValue !== undefined && (
        <label
          style={{
            display: "grid",
            gridTemplateColumns: "auto minmax(90px, 1fr) auto",
            alignItems: "center",
            gap: 10,
            padding: "8px 10px",
            border: "1px solid #d1bd86",
            borderRadius: 6,
            background: "#fbf4df",
          }}
          data-testid="control-ltcc-journey-detail"
        >
          <span style={{ fontWeight: 700 }}>Detail reduction</span>
          <input
            type="range"
            min={0}
            max={1000}
            step={10}
            value={Math.min(1000, Math.max(0, rangeControlValue))}
            onChange={event => onRangeControlChange(Number(event.currentTarget.value))}
            aria-label="Detail reduction control"
            data-testid="slider-ltcc-journey-detail"
            style={{ width: "100%", minHeight: 32, accentColor: "#b68422", touchAction: "pan-x" }}
          />
          <output data-testid="text-ltcc-journey-detail-value">{Math.round(rangeControlValue)}%</output>
        </label>
      )}

      <div
        style={{
          display: "flex",
          flexWrap: "wrap",
          alignItems: "center",
          justifyContent: "space-between",
          gap: 8,
          padding: "8px 10px",
          borderRadius: 6,
          background: currentStatus.background,
          color: currentStatus.color,
        }}
        role={selectedStage?.status === "error" ? "alert" : "status"}
        aria-live="polite"
        data-testid="status-ltcc-journey-preview"
      >
        <strong>{currentStatus.label}</strong>
        <span data-testid="text-ltcc-journey-counts">
          {selectedStage?.pointCount !== undefined ? `${selectedStage.pointCount} points` : "Points —"}
          {" · "}
          {selectedStage?.segmentCount !== undefined ? `${selectedStage.segmentCount} segments` : "Segments —"}
        </span>
        {selectedStage?.note && <span style={{ flexBasis: "100%" }}>{selectedStage.note}</span>}
      </div>

      <div
        className="ltcc-journey-preview"
        aria-label={selectedStage ? `${selectedStage.label} preview` : "Stage preview"}
        data-testid="preview-ltcc-journey-stage"
        style={{
          position: "relative",
          minHeight: 110,
          overflow: "hidden",
          border: "1px solid #384858",
          borderRadius: 6,
          background: "#142333",
          color: "#f4efdf",
        }}
      >
        {stagePreview ?? (
          <div style={{ padding: 14, color: "#d2d8dd" }}>
            Stage preview will appear here when supplied.
          </div>
        )}
        {selectedStage && selectedStage.status !== "ready" && (
          <div
            data-testid="status-ltcc-journey-preview-not-current"
            style={{
              position: "absolute",
              top: 8,
              right: 8,
              maxWidth: "calc(100% - 16px)",
              padding: "5px 8px",
              border: "1px solid #d8bd77",
              borderRadius: 4,
              background: "#fff2d3",
              color: "#634912",
              fontSize: 10,
              fontWeight: 700,
            }}
          >
            {selectedStage.status === "updating"
              ? "Preview updating · displayed content may be older"
              : selectedStage.status === "error"
                ? "Preview unavailable · displayed content is not current"
                : "Not prepared · displayed content is not current"}
          </div>
        )}
      </div>
    </section>
  );
}

export default LtccSimplificationJourney;
