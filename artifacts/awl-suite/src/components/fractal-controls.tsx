import { useEffect, useRef, useState, type ButtonHTMLAttributes } from 'react';

// A removed touch target can expose a different button under the same finger.
// Keep the release guard outside component instances for that one gesture.
let lastTouchRelease: { until: number; x: number; y: number } | null = null;

/**
 * Activate on touch release, rather than waiting for Safari's compatibility
 * mouse click. Keep keyboard/mouse clicks, scrolling, and cancelled taps native.
 */
export function FractalButton({
  onClick, onPointerDown, onPointerUp, onPointerMove, onPointerCancel, style, ...props
}: ButtonHTMLAttributes<HTMLButtonElement>) {
  const touch = useRef<{ id: number; x: number; y: number; moved: boolean } | null>(null);
  const suppressUntil = useRef(0);
  return <button {...props} style={{ touchAction: 'manipulation', ...style }}
    onPointerDown={event => {
      onPointerDown?.(event);
      // Existing press-and-hold controls own their pointer lifecycle.
      if (onPointerDown || event.pointerType !== 'touch' || !event.isPrimary || props.disabled) return;
      touch.current = { id: event.pointerId, x: event.clientX, y: event.clientY, moved: false };
    }}
    onPointerMove={event => {
      onPointerMove?.(event);
      const start = touch.current;
      if (start?.id === event.pointerId &&
          Math.hypot(event.clientX - start.x, event.clientY - start.y) > 8) start.moved = true;
    }}
    onPointerUp={event => {
      onPointerUp?.(event);
      const start = touch.current;
      touch.current = null;
      if (!start || start.id !== event.pointerId || props.disabled) return;
      suppressUntil.current = performance.now() + 750;
      lastTouchRelease = {
        until: suppressUntil.current, x: event.clientX, y: event.clientY,
      };
      if (start.moved) return;
      event.preventDefault();
      event.currentTarget.click();
    }}
    onPointerCancel={event => { touch.current = null; onPointerCancel?.(event); }}
    onClick={event => {
      // .click() and keyboard activation have detail=0. Suppress only the
      // delayed pointer click corresponding to an already-handled touch.
      const native = event.nativeEvent as MouseEvent & {
        pointerType?: string; sourceCapabilities?: { firesTouchEvents?: boolean };
      };
      const couldBeTouchClick = native.pointerType === 'touch'
        || native.sourceCapabilities?.firesTouchEvents === true
        || (!native.pointerType && native.sourceCapabilities == null);
      const retargetedTouch = couldBeTouchClick && lastTouchRelease
        && performance.now() < lastTouchRelease.until
        && Math.hypot(event.clientX - lastTouchRelease.x, event.clientY - lastTouchRelease.y) < 12;
      if (event.detail > 0 && (performance.now() < suppressUntil.current || retargetedTouch)) {
        event.preventDefault();
        event.stopPropagation();
        return;
      }
      onClick?.(event);
    }}
  />;
}

// Must remain module-level: defining this inside the page remounts the button
// whenever animation/status state changes, potentially losing a finger tap.
export function BehToggle({ label, on, onChange }: {
  label: string; on: boolean; onChange: () => void;
}) {
  return <FractalButton
    data-testid={`toggle-beh-${label.toLowerCase().replace(/\s+/g, '-')}`}
    aria-pressed={on}
    onClick={onChange}
    style={{
      padding: '4px 8px', fontSize: 11, fontFamily: 'Roboto Mono, monospace',
      background: on ? '#5a3a1a' : '#1c1410',
      color: on ? '#ffffff' : '#909090',
      border: `1px solid ${on ? '#a06020' : '#3a2a10'}`,
      borderRadius: 4, cursor: 'pointer', textAlign: 'left', width: '100%',
    }}
  >{on ? '◉' : '○'} {label}</FractalButton>;
}

function formatTime(seconds: number) {
  const h = Math.floor(seconds / 3600);
  const m = Math.floor(seconds / 60) % 60;
  const s = seconds % 60;
  return h > 0 ? `${h}:${String(m).padStart(2, '0')}:${String(s).padStart(2, '0')}`
    : `${m}:${String(s).padStart(2, '0')}`;
}

/** A clock tick must not re-render the entire formula editor. */
export function FractalSessionClock({ startedAt, bonus, insider }: {
  startedAt: number; bonus: number; insider: boolean;
}) {
  const [elapsed, setElapsed] = useState(() => Math.floor((Date.now() - startedAt) / 1000));
  useEffect(() => {
    if (insider) return;
    const timer = setInterval(() => setElapsed(Math.floor((Date.now() - startedAt) / 1000)), 1000);
    return () => clearInterval(timer);
  }, [startedAt, insider]);
  return <>{insider ? '∞' : `${formatTime(elapsed)}${bonus > 0 ? ` · +${formatTime(bonus)} bonus` : ''}`}</>;
}
