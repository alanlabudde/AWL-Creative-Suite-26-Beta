import { useCallback, useRef, useState } from "react";
import type { KeyboardEvent, PointerEvent } from "react";

export interface TouchPerformanceSliderProps {
  label: string;
  value: number;
  bipolar?: boolean;
  snapBack?: boolean;
  readout?: string;
  onChange: (value: number) => void;
}

export function TouchPerformanceSlider({
  label,
  value,
  bipolar = false,
  snapBack = false,
  readout,
  onChange,
}: TouchPerformanceSliderProps) {
  const trackRef = useRef<HTMLDivElement | null>(null);
  const activePointerId = useRef<number | null>(null);
  const [dragging, setDragging] = useState(false);

  const valueFromClientY = useCallback((clientY: number) => {
    const rect = trackRef.current?.getBoundingClientRect();
    if (!rect || rect.height <= 0) return 0;
    const normalized = Math.max(0, Math.min(1, 1 - (clientY - rect.top) / rect.height));
    return bipolar ? normalized * 2 - 1 : normalized;
  }, [bipolar]);

  const handlePointerDown = (event: PointerEvent<HTMLDivElement>) => {
    if (activePointerId.current !== null) return;
    event.preventDefault();
    event.stopPropagation();
    activePointerId.current = event.pointerId;
    event.currentTarget.setPointerCapture(event.pointerId);
    setDragging(true);
    onChange(valueFromClientY(event.clientY));
  };

  const handlePointerMove = (event: PointerEvent<HTMLDivElement>) => {
    if (activePointerId.current !== event.pointerId) return;
    event.preventDefault();
    onChange(valueFromClientY(event.clientY));
  };

  const releasePointer = (event: PointerEvent<HTMLDivElement>) => {
    if (activePointerId.current !== event.pointerId) return;
    activePointerId.current = null;
    setDragging(false);
    if (event.currentTarget.hasPointerCapture(event.pointerId)) {
      event.currentTarget.releasePointerCapture(event.pointerId);
    }
    if (snapBack) onChange(0);
  };

  const handleKeyDown = (event: KeyboardEvent<HTMLDivElement>) => {
    const step = event.shiftKey ? 0.1 : 0.02;
    let nextValue: number | undefined;
    if (event.key === "ArrowUp" || event.key === "ArrowRight") nextValue = value + step;
    if (event.key === "ArrowDown" || event.key === "ArrowLeft") nextValue = value - step;
    if (event.key === "Home") nextValue = bipolar ? -1 : 0;
    if (event.key === "End") nextValue = bipolar ? 1 : 1;
    if (nextValue === undefined) return;
    event.preventDefault();
    onChange(Math.max(bipolar ? -1 : 0, Math.min(1, nextValue)));
  };

  const thumbPercent = bipolar ? ((value + 1) / 2) * 100 : value * 100;

  return (
    <div className={`perf-slider ${dragging ? "is-dragging" : ""}`}>
      <div
        ref={trackRef}
        className="perf-slider-track"
        role="slider"
        tabIndex={0}
        aria-label={label}
        aria-valuemin={bipolar ? -1 : 0}
        aria-valuemax={1}
        aria-valuenow={Number(value.toFixed(2))}
        style={{ touchAction: "none" }}
        onPointerDown={handlePointerDown}
        onPointerMove={handlePointerMove}
        onPointerUp={releasePointer}
        onPointerCancel={releasePointer}
        onLostPointerCapture={releasePointer}
        onKeyDown={handleKeyDown}
      >
        {bipolar && <span className="perf-slider-center-mark" aria-hidden="true" />}
        <span
          className="perf-slider-fill"
          style={bipolar
            ? { bottom: value >= 0 ? "50%" : `${thumbPercent}%`, height: `${Math.abs(value) * 50}%` }
            : { bottom: "0%", height: `${thumbPercent}%` }}
        />
        <span className="perf-slider-thumb" style={{ bottom: `${thumbPercent}%` }} />
      </div>
      <span className="perf-slider-label">{label}</span>
      {readout && <output className="perf-slider-readout">{readout}</output>}
    </div>
  );
}
