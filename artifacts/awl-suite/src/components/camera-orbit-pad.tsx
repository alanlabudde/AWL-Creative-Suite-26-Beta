import React, { useRef } from 'react';
import { Keyboard as KeyboardIcon, X } from 'lucide-react';
import { quatToEulerDegrees, type Quat } from '@/lib/quaternion';

export type CameraKeyboardAction =
  | 'orbit-left'
  | 'orbit-right'
  | 'orbit-up'
  | 'orbit-down'
  | 'pan-up'
  | 'pan-left'
  | 'pan-down'
  | 'pan-right'
  | 'roll-left'
  | 'roll-right'
  | 'zoom-in'
  | 'zoom-out'
  | 'isometric'
  | 'fit'
  | 'reset';

type CameraOrbitPadProps = {
  orientation: Quat;
  onOrbitDelta: (dx: number, dy: number) => void;
  targetMode: 'cluster' | 'camera';
};

function wrapDegrees(angle: number) {
  return ((angle + 180) % 360 + 360) % 360 - 180;
}

export function CameraOrbitPad({ orientation, onOrbitDelta, targetMode }: CameraOrbitPadProps) {
  const padRef = useRef<HTMLDivElement | null>(null);
  const lastPointRef = useRef<{ x: number; y: number } | null>(null);
  const activePointerIdRef = useRef<number | null>(null);
  const angles = quatToEulerDegrees(orientation);
  const displayYaw = wrapDegrees(angles.yaw);
  const displayPitch = Math.max(-90, Math.min(90, angles.pitch));

  const updateFromPointer = (event: React.PointerEvent<HTMLDivElement>) => {
    if (activePointerIdRef.current !== event.pointerId) return;
    event.preventDefault();
    event.stopPropagation();
    const lastPoint = lastPointRef.current;
    if (lastPoint) {
      onOrbitDelta(event.clientX - lastPoint.x, event.clientY - lastPoint.y);
    }
    lastPointRef.current = { x: event.clientX, y: event.clientY };
  };

  const endPointer = (event: React.PointerEvent<HTMLDivElement>) => {
    if (activePointerIdRef.current !== event.pointerId) return;
    event.preventDefault();
    activePointerIdRef.current = null;
    lastPointRef.current = null;
    if (event.currentTarget.hasPointerCapture?.(event.pointerId)) {
      event.currentTarget.releasePointerCapture?.(event.pointerId);
    }
  };

  return (
    <div style={{ display: 'flex', alignItems: 'center', gap: 8 }}>
      <div
        ref={padRef}
        onPointerDown={event => {
          event.preventDefault();
          event.stopPropagation();
          event.currentTarget.setPointerCapture?.(event.pointerId);
          activePointerIdRef.current = event.pointerId;
          lastPointRef.current = { x: event.clientX, y: event.clientY };
        }}
        onPointerMove={event => {
          updateFromPointer(event);
        }}
        onPointerUp={endPointer}
        onPointerCancel={endPointer}
        onLostPointerCapture={event => {
          if (activePointerIdRef.current === event.pointerId) {
            activePointerIdRef.current = null;
            lastPointRef.current = null;
          }
        }}
        style={{
          position: 'relative',
          width: 82,
          height: 82,
          flex: '0 0 82px',
          borderRadius: '50%',
          border: targetMode === 'camera'
            ? '1px solid rgba(103,232,249,0.8)'
            : '1px solid rgba(100,116,139,0.8)',
          background: targetMode === 'camera'
            ? 'radial-gradient(circle, rgba(34,211,238,0.22), rgba(30,41,59,0.88) 68%)'
            : 'radial-gradient(circle, rgba(100,116,139,0.2), rgba(30,41,59,0.88) 68%)',
          touchAction: 'none',
          cursor: 'crosshair',
          overflow: 'hidden',
          userSelect: 'none',
          WebkitUserSelect: 'none',
        }}
        aria-label={targetMode === 'cluster' ? 'Cluster rotation pad' : 'Camera orbit pad'}
        role="slider"
        aria-valuetext={`free orbit yaw ${displayYaw.toFixed(0)} degrees, pitch ${displayPitch.toFixed(0)} degrees`}
      >
        <div style={{ position: 'absolute', left: '50%', top: 7, bottom: 7, width: 1, background: 'rgba(244,114,182,0.28)' }} />
        <div style={{ position: 'absolute', top: '50%', left: 7, right: 7, height: 1, background: 'rgba(244,114,182,0.28)' }} />
        <div
          style={{
            position: 'absolute',
            width: 13,
            height: 13,
            borderRadius: '50%',
            background: targetMode === 'camera' ? '#67e8f9' : '#94a3b8',
            border: '2px solid #fff',
            boxShadow: targetMode === 'camera'
              ? '0 0 10px rgba(34,211,238,0.8)'
              : '0 0 10px rgba(148,163,184,0.65)',
            left: `calc(50% + ${displayYaw / 180 * 34}px - 6.5px)`,
            top: `calc(50% - ${displayPitch / 90 * 34}px - 6.5px)`,
            pointerEvents: 'none',
          }}
        />
      </div>
      <div style={{ color: '#94a3b8', fontSize: 9, lineHeight: 1.45 }}>
        <div style={{ color: targetMode === 'camera' ? '#67e8f9' : '#cbd5e1', fontWeight: 800 }}>
          {targetMode === 'cluster' ? 'CLUSTER' : 'CAMERA'}
        </div>
        <div>{targetMode === 'cluster' ? 'drag to rotate around center' : 'drag for free orbit'}</div>
        <div>Y {displayYaw.toFixed(0)}° · P {displayPitch.toFixed(0)}°</div>
      </div>
    </div>
  );
}

type CameraKeyboardHudProps = {
  onAction: (action: CameraKeyboardAction) => void;
  targetMode: 'cluster' | 'camera';
};

const hudButtonStyle: React.CSSProperties = {
  minWidth: 46,
  minHeight: 46,
  padding: '7px 10px',
  borderRadius: 8,
  border: '1px solid rgba(244,114,182,0.38)',
  background: 'rgba(30,41,59,0.96)',
  color: '#fce7f3',
  fontSize: 16,
  fontWeight: 800,
  lineHeight: 1,
  cursor: 'pointer',
  touchAction: 'manipulation',
  userSelect: 'none',
};

function HudButton({
  label,
  action,
  onAction,
  ariaLabel,
  targetMode,
}: {
  label: string;
  action: CameraKeyboardAction;
  onAction: (action: CameraKeyboardAction) => void;
  ariaLabel: string;
  targetMode?: 'cluster' | 'camera';
}) {
  const targetStyle = targetMode === 'camera'
    ? {
        background: '#0891b2',
        borderColor: '#67e8f9',
        color: '#ecfeff',
        boxShadow: '0 0 12px rgba(34,211,238,0.32)',
      }
    : targetMode === 'cluster'
      ? {
          background: '#334155',
          borderColor: '#64748b',
          color: '#f8fafc',
          boxShadow: 'none',
        }
      : {};
  return (
    <button
      type="button"
      onClick={() => onAction(action)}
      aria-label={ariaLabel}
      style={{ ...hudButtonStyle, ...targetStyle }}
    >
      {label}
    </button>
  );
}

export function CameraKeyboardHud({ onAction, targetMode }: CameraKeyboardHudProps) {
  const [open, setOpen] = React.useState(false);

  return (
    <div style={{ position: 'absolute', right: 28, bottom: 28, zIndex: 5, fontFamily: 'Inter, sans-serif' }}>
      {!open ? (
        <button
          type="button"
          onClick={() => setOpen(true)}
          aria-label="Open camera keyboard"
          title="Open camera keyboard"
          style={{
            ...hudButtonStyle,
            width: 50,
            height: 50,
            padding: 0,
            display: 'grid',
            placeItems: 'center',
            background: 'rgba(131,24,67,0.96)',
            borderColor: 'rgba(249,168,212,0.72)',
            boxShadow: '0 6px 18px rgba(0,0,0,0.38)',
          }}
        >
          <KeyboardIcon size={23} strokeWidth={2.2} aria-hidden="true" />
        </button>
      ) : (
        <div
          role="group"
          aria-label="Camera keyboard"
          style={{
            width: 'min(314px, calc(100vw - 48px))',
            padding: 12,
            display: 'flex',
            flexDirection: 'column',
            gap: 9,
            borderRadius: 12,
            border: '1px solid rgba(244,114,182,0.52)',
            background: 'rgba(5,7,10,0.94)',
            boxShadow: '0 12px 30px rgba(0,0,0,0.58)',
            backdropFilter: 'blur(12px)',
          }}
        >
          <div style={{ display: 'flex', alignItems: 'center', justifyContent: 'space-between' }}>
            <span style={{ color: '#f9a8d4', fontSize: 10, fontWeight: 800, letterSpacing: '0.09em' }}>
              CAMERA KEYBOARD
            </span>
            <button
              type="button"
              onClick={() => setOpen(false)}
              aria-label="Close camera keyboard"
              title="Close camera keyboard"
              style={{
                ...hudButtonStyle,
                minWidth: 38,
                minHeight: 38,
                padding: 0,
                display: 'grid',
                placeItems: 'center',
                color: '#cbd5e1',
                fontSize: 14,
              }}
            >
              <X size={18} aria-hidden="true" />
            </button>
          </div>

          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 6, justifyItems: 'center' }}>
            <div />
            <HudButton label="↑" action="orbit-up" onAction={onAction} ariaLabel="Orbit up" targetMode={targetMode} />
            <div />
            <HudButton label="←" action="orbit-left" onAction={onAction} ariaLabel="Orbit left" targetMode={targetMode} />
            <span style={{ alignSelf: 'center', color: '#64748b', fontSize: 9, fontWeight: 700 }}>ORBIT {targetMode.toUpperCase()}</span>
            <HudButton label="→" action="orbit-right" onAction={onAction} ariaLabel="Orbit right" targetMode={targetMode} />
            <div />
            <HudButton label="↓" action="orbit-down" onAction={onAction} ariaLabel="Orbit down" targetMode={targetMode} />
            <div />
          </div>

          <div style={{ display: 'flex', gap: 7, alignItems: 'center', justifyContent: 'center' }}>
            <span style={{ color: '#64748b', fontSize: 9, fontWeight: 700, width: 34 }}>{targetMode === 'cluster' ? 'MOVE' : 'PAN'}</span>
            <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 46px)', gap: 5, justifyItems: 'center' }}>
              <div />
              <HudButton label="W" action="pan-up" onAction={onAction} ariaLabel={targetMode === 'cluster' ? 'Move cluster up' : 'Pan camera up'} targetMode={targetMode} />
              <div />
              <HudButton label="A" action="pan-left" onAction={onAction} ariaLabel={targetMode === 'cluster' ? 'Move cluster left' : 'Pan camera left'} targetMode={targetMode} />
              <HudButton label="S" action="pan-down" onAction={onAction} ariaLabel={targetMode === 'cluster' ? 'Move cluster down' : 'Pan camera down'} targetMode={targetMode} />
              <HudButton label="D" action="pan-right" onAction={onAction} ariaLabel={targetMode === 'cluster' ? 'Move cluster right' : 'Pan camera right'} targetMode={targetMode} />
            </div>
          </div>

          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(4, 1fr)', gap: 6 }}>
            <HudButton label="Q" action="roll-left" onAction={onAction} ariaLabel="Roll left" />
            <HudButton label="E" action="roll-right" onAction={onAction} ariaLabel="Roll right" />
            <HudButton label="−" action="zoom-out" onAction={onAction} ariaLabel="Zoom out" />
            <HudButton label="+" action="zoom-in" onAction={onAction} ariaLabel="Zoom in" />
          </div>

          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(3, 1fr)', gap: 6 }}>
            <HudButton label="I" action="isometric" onAction={onAction} ariaLabel="Select isometric view" />
            <HudButton label="F" action="fit" onAction={onAction} ariaLabel="Fit whole patch" />
            <HudButton label="R" action="reset" onAction={onAction} ariaLabel="Reset camera view" />
          </div>
        </div>
      )}
    </div>
  );
}