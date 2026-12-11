import { useRef, useEffect } from 'react';

interface FineSliderProps {
  label: string;
  value: number;
  min: number;
  max: number;
  step: number;       // coarse step for drag
  fineStep: number;   // step for ◄ ► buttons
  onChange: (v: number) => void;
  onRelease?: () => void;  // called on pointer-up of the range track (not fine buttons)
  decimals?: number;
}

/**
 * Slider with ◄ ► fine-step buttons (hold to repeat every 80 ms).
 * Uses a valueRef to avoid stale-closure issues during hold-repeat.
 * onRelease fires when the user lifts their pointer off the range track —
 * useful for triggering auto-reseed after a temperature scrub.
 */
export function FineSlider({
  label, value, min, max, step, fineStep, onChange, onRelease, decimals = 2,
}: FineSliderProps) {
  const valueRef = useRef(value);
  useEffect(() => { valueRef.current = value; }, [value]);

  const timerRef = useRef<ReturnType<typeof setInterval> | null>(null);
  useEffect(() => () => {
    if (timerRef.current) clearInterval(timerRef.current);
  }, []);

  const nudge = (dir: 1 | -1) => {
    const next = Math.min(max, Math.max(min,
      parseFloat((valueRef.current + dir * fineStep).toFixed(4))
    ));
    onChange(next);
  };

  const startHold = (dir: 1 | -1) => {
    if (timerRef.current) clearInterval(timerRef.current);
    nudge(dir);
    timerRef.current = setInterval(() => nudge(dir), 80);
  };

  const stopHold = () => {
    if (timerRef.current) { clearInterval(timerRef.current); timerRef.current = null; }
  };

  const btn: React.CSSProperties = {
    background: '#1a1208', color: '#c89850',
    border: '1px solid #3a2a10', borderRadius: 3,
    width: 22, height: 22, padding: 0, flexShrink: 0,
    cursor: 'pointer', fontSize: 11, fontFamily: 'Roboto Mono, monospace',
    display: 'flex', alignItems: 'center', justifyContent: 'center',
    userSelect: 'none',
    touchAction: 'none',
  };

  return (
    <div style={{ display: 'flex', flexDirection: 'column', gap: 2 }}>
      <span style={{ fontSize: 10, color: '#7a6040', fontFamily: 'Roboto Mono, monospace' }}>
        {label}: {value.toFixed(decimals)}
      </span>
      <div style={{ display: 'flex', alignItems: 'center', gap: 4 }}>
        <button
          style={btn}
          onPointerDown={event => {
            event.preventDefault();
            event.currentTarget.setPointerCapture(event.pointerId);
            startHold(-1);
          }}
          onPointerUp={stopHold}
          onPointerLeave={stopHold}
          onPointerCancel={stopHold}
          onLostPointerCapture={stopHold}
        >◄</button>
        <input
          type="range" min={min} max={max} step={step} value={value}
          onChange={e => onChange(parseFloat(e.target.value))}
          onPointerUp={onRelease}
          style={{ flex: 1, accentColor: '#c89850' }}
        />
        <button
          style={btn}
          onPointerDown={event => {
            event.preventDefault();
            event.currentTarget.setPointerCapture(event.pointerId);
            startHold(1);
          }}
          onPointerUp={stopHold}
          onPointerLeave={stopHold}
          onPointerCancel={stopHold}
          onLostPointerCapture={stopHold}
        >►</button>
      </div>
    </div>
  );
}
