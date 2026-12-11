import { useRef, type KeyboardEvent, type PointerEvent } from "react";
import { clampPitchBendSemitones, PITCH_BEND_RANGE_SEMITONES } from "../core/keyboardPitch";

type PitchBendPhase = "move" | "release";

const WHITE_KEYS = [
  { semitone: 0, label: "C3" },
  { semitone: 2, label: "D3" },
  { semitone: 4, label: "E3" },
  { semitone: 5, label: "F3" },
  { semitone: 7, label: "G3" },
  { semitone: 9, label: "A3" },
  { semitone: 11, label: "B3" },
  { semitone: 12, label: "C4" },
];

const BLACK_KEYS = [
  { semitone: 1, label: "C♯3", afterWhite: 1 },
  { semitone: 3, label: "D♯3", afterWhite: 2 },
  { semitone: 6, label: "F♯3", afterWhite: 4 },
  { semitone: 8, label: "G♯3", afterWhite: 5 },
  { semitone: 10, label: "A♯3", afterWhite: 6 },
];

function pointerLevel(event: PointerEvent<HTMLElement>, element: HTMLElement = event.currentTarget): number {
  const bounds = element.getBoundingClientRect();
  const vertical = bounds.height > 0
    ? Math.max(0, Math.min(1, (event.clientY - bounds.top) / bounds.height))
    : 0.65;
  return Math.max(0.025, vertical * vertical);
}

function getKeyAtPointer(event: PointerEvent<HTMLElement>): HTMLButtonElement | null {
  const target = document.elementFromPoint(event.clientX, event.clientY);
  return target instanceof Element
    ? target.closest<HTMLButtonElement>("button[data-key-semitone]")
    : null;
}

export function WordPerformanceKeyboard({
  disabled,
  onPress,
  onRelease,
  onLevelChange,
  onSlideToKey,
  pitchBend,
  onPitchBend,
}: {
  disabled?: boolean;
  onPress: (midi: number, level: number, pointerId: number) => void;
  onRelease: (pointerId: number) => void;
  onLevelChange: (level: number, pointerId: number) => void;
  onSlideToKey: (midi: number, level: number, pointerId: number) => void;
  pitchBend: number;
  onPitchBend: (semitones: number, phase?: PitchBendPhase) => void;
}) {
  const wheelPointerRef = useRef<number | null>(null);
  const keyByPointerRef = useRef(new Map<number, number>());
  const beginKey = (event: PointerEvent<HTMLButtonElement>, semitone: number) => {
    event.preventDefault();
    event.currentTarget.setPointerCapture(event.pointerId);
    keyByPointerRef.current.set(event.pointerId, semitone);
    onPress(48 + semitone, pointerLevel(event), event.pointerId);
  };
  const moveKey = (event: PointerEvent<HTMLButtonElement>) => {
    if (!event.buttons) return;
    const hitKey = getKeyAtPointer(event);
    const hitSemitone = hitKey ? Number(hitKey.dataset.keySemitone) : null;
    const level = pointerLevel(event, hitKey ?? event.currentTarget);
    onLevelChange(level, event.pointerId);
    if (hitSemitone !== null && Number.isFinite(hitSemitone) && keyByPointerRef.current.get(event.pointerId) !== hitSemitone) {
      keyByPointerRef.current.set(event.pointerId, hitSemitone);
      onSlideToKey(48 + hitSemitone, level, event.pointerId);
    }
  };
  const finishKey = (event: PointerEvent<HTMLButtonElement>) => {
    keyByPointerRef.current.delete(event.pointerId);
    onRelease(event.pointerId);
  };
  const updateWheel = (event: PointerEvent<HTMLDivElement>) => {
    const bounds = event.currentTarget.getBoundingClientRect();
    const progress = bounds.height > 0
      ? Math.max(0, Math.min(1, (event.clientY - bounds.top) / bounds.height))
      : 0.5;
    onPitchBend(clampPitchBendSemitones((0.5 - progress) * 2 * PITCH_BEND_RANGE_SEMITONES));
  };
  const releaseWheel = (event: PointerEvent<HTMLDivElement>) => {
    if (wheelPointerRef.current !== event.pointerId) return;
    wheelPointerRef.current = null;
    onPitchBend(0, "release");
  };

  return (
    <div
      className="mx-auto flex h-[130px] w-full max-w-[668px] select-none items-stretch gap-2 touch-none"
      role="group"
      aria-label="Experimental word performance keyboard, C3 to C4"
      data-testid="word-performance-keyboard"
    >
      <div
        className={`relative flex w-6 shrink-0 flex-col items-center justify-between border border-black bg-[#dfdbd0] py-1 shadow-[inset_1px_1px_2px_rgba(0,0,0,.22)]${disabled ? " cursor-not-allowed opacity-60" : " cursor-ns-resize"}`}
        role="slider"
        aria-label="Spring-return pitch bend wheel"
        aria-orientation="vertical"
        aria-valuemin={-PITCH_BEND_RANGE_SEMITONES}
        aria-valuemax={PITCH_BEND_RANGE_SEMITONES}
        aria-valuenow={Math.round(pitchBend * 10) / 10}
        aria-valuetext={`${Math.round(pitchBend * 10) / 10} semitones`}
        aria-disabled={disabled}
        tabIndex={disabled ? -1 : 0}
        data-testid="keyboard-pitch-wheel"
        onKeyDown={(event: KeyboardEvent<HTMLDivElement>) => {
          if (disabled) return;
          let next: number | null = null;
          if (event.key === "ArrowUp" || event.key === "ArrowRight") next = pitchBend + 0.5;
          else if (event.key === "ArrowDown" || event.key === "ArrowLeft") next = pitchBend - 0.5;
          else if (event.key === "PageUp") next = pitchBend + 3;
          else if (event.key === "PageDown") next = pitchBend - 3;
          else if (event.key === "Home") next = 0;
          if (next !== null) {
            event.preventDefault();
            onPitchBend(clampPitchBendSemitones(next));
          }
        }}
        onKeyUp={(event) => {
          if (["ArrowUp", "ArrowRight", "ArrowDown", "ArrowLeft", "PageUp", "PageDown"].includes(event.key)) {
            event.preventDefault();
            onPitchBend(0, "release");
          }
        }}
        onPointerDown={(event) => {
          if (disabled) return;
          event.preventDefault();
          wheelPointerRef.current = event.pointerId;
          event.currentTarget.setPointerCapture(event.pointerId);
          updateWheel(event);
        }}
        onPointerMove={(event) => {
          if (wheelPointerRef.current === event.pointerId) updateWheel(event);
        }}
        onPointerUp={releaseWheel}
        onPointerCancel={releaseWheel}
        onLostPointerCapture={releaseWheel}
      >
        <span className="pointer-events-none mono text-[7px] font-bold leading-none text-black/65">+12</span>
        <div className="pointer-events-none absolute inset-x-0.5 top-1/2 h-[1px] bg-black/45" />
        <span className="pointer-events-none mono text-[7px] font-bold leading-none text-black/65">-12</span>
        <div
          className="pointer-events-none absolute left-[2px] right-[2px] h-5 -translate-y-1/2 border border-[#f3f0e7] bg-[#242424] shadow-[1px_1px_0_rgba(0,0,0,.35)]"
          style={{
            top: `${50 - (pitchBend / PITCH_BEND_RANGE_SEMITONES) * 38}%`,
            transition: wheelPointerRef.current === null ? "top 55ms cubic-bezier(.18,.75,.28,1)" : "none",
          }}
        >
          <span className="block h-full w-full bg-[repeating-linear-gradient(180deg,#242424_0_3px,#666_3px_4px)]" />
        </div>
      </div>
      <div className="relative min-w-0 flex-1">
        <div className="absolute inset-0 grid grid-cols-8 gap-[2px]">
          {WHITE_KEYS.map((key) => (
            <button
              key={key.semitone}
              type="button"
              className="flex h-full items-end justify-center rounded-b border border-black bg-white pb-2 text-[11px] font-bold text-black shadow-[inset_0_-3px_0_#d8d8d8] active:bg-[#dcecff] disabled:cursor-not-allowed disabled:opacity-60"
              aria-label={`Play ${key.label}`}
              data-key-semitone={key.semitone}
              disabled={disabled}
              onPointerDown={(event) => beginKey(event, key.semitone)}
              onPointerMove={moveKey}
              onPointerUp={finishKey}
              onPointerCancel={finishKey}
              onLostPointerCapture={finishKey}
            >
              <span>{key.label}</span>
            </button>
          ))}
        </div>
        {BLACK_KEYS.map((key) => {
          const left = `${(key.afterWhite / 8) * 100}%`;
          return (
            <button
              key={key.semitone}
              type="button"
              className="absolute top-0 z-10 h-[76px] w-[8.5%] -translate-x-1/2 rounded-b border border-black bg-[#171717] text-[9px] font-bold text-white shadow-[0_3px_0_#000] active:bg-[#155dc5] disabled:cursor-not-allowed disabled:opacity-60"
              style={{ left }}
              aria-label={`Play ${key.label}, MIDI ${48 + key.semitone}`}
              data-key-semitone={key.semitone}
              disabled={disabled}
              onPointerDown={(event) => beginKey(event, key.semitone)}
              onPointerMove={moveKey}
              onPointerUp={finishKey}
              onPointerCancel={finishKey}
              onLostPointerCapture={finishKey}
            >
              {key.label}
            </button>
          );
        })}
      </div>
    </div>
  );
}
