import { useCallback, useEffect, useRef, useState } from "react";
import Keyboard from "react-simple-keyboard";
import type { KeyboardOptions } from "react-simple-keyboard";
import {
  ArrowLeft,
  Bird,
  Bug,
  Camera,
  Cloud,
  ChevronDown,
  ChevronUp,
  Compass,
  Crosshair,
  FireExtinguisher,
  Magnet,
  Radiation,
  Plane,
  Rocket,
  ScanLine,
  SlidersHorizontal,
  Pause,
  Play,
  RotateCcw,
  Wind,
  type LucideIcon,
} from "lucide-react";
import "react-simple-keyboard/build/css/index.css";
import "./flying-world-controls.css";
import type { FlyingWorldFlightMode, FlyingWorldTelemetry } from "./FlyingWorldEngine";
import {
  resolveScreenVerticalManeuver,
  shapePilotStickInput,
  type VerticalManeuverDirection,
} from "./flightModels";
import type { MurmurationPulseMode } from "./riverMurmuration";
import {
  getScreenThrottlePercentAtY,
  isAirspeedControlTap,
  nextScreenThrottleStep,
} from "./screenThrottle";
import type { GiraffeTier } from "../../shared/giraffeMode";

export type FlyingWorldCameraMode = "chase" | "ride";

export interface FlyingWorldControlsProps {
  flightMode?: FlyingWorldFlightMode;
  thrust?: number;
  rocketMode?: boolean;
  nuclearMode?: boolean;
  tailSmokeEnabled?: boolean;
  motionGlareEnabled?: boolean;
  magnetEnabled?: boolean;
  magnetStrength?: number;
  laserEnabled?: boolean;
  windStrength?: number;
  thermalStrength?: number;
  cameraMode?: FlyingWorldCameraMode;
  isPaused?: boolean;
  hudEnabled?: boolean;
  fogEnabled?: boolean;
  screenshotBusy?: boolean;
  verticalBoostActive?: boolean;
  ultraNuclearLevel?: number;
  giraffeBadge?: React.ReactNode;
  telemetry?: FlyingWorldTelemetry;
  giraffeTier?: GiraffeTier;
  riverMurmurationEnabled?: boolean;
  riverMurmurationPulseMode?: MurmurationPulseMode;
  onThrustChange?: (value: number) => void;
  onRocketModeChange?: (enabled: boolean) => void;
  onNuclearModeChange?: (enabled: boolean) => void;
  onTailSmokeEnabledChange?: (enabled: boolean) => void;
  onMotionGlareEnabledChange?: (enabled: boolean) => void;
  onMagnetEnabledChange?: (enabled: boolean) => void;
  onMagnetStrengthChange?: (value: number) => void;
  onLaserEnabledChange?: (enabled: boolean) => void;
  onFlightModeChange?: (mode: FlyingWorldFlightMode) => void;
  onWindChange?: (value: number) => void;
  onThermalChange?: (value: number) => void;
  onCameraModeChange?: (mode: FlyingWorldCameraMode) => void;
  onPause?: () => void;
  onFogToggle?: () => void;
  onHudToggle?: () => void;
  onOpenRiverMurmurSettings?: () => void;
  onRiverMurmurationPulse?: (mode: MurmurationPulseMode) => void;
  onScreenThrottleChange?: (value: number) => void;
  onScreenThrottleStep?: () => void;
  onSaveScreenshot?: () => void;
  onReset?: () => void;
  onKeyboardKeyPress?: (key: string) => void;
  onNumpadKeyPress?: (key: string) => void;
  onNumpadKeyRelease?: (key: string) => void;
  onStickChange?: (rudder: number, elevator: number) => void;
  onPausedLookChange?: (x: number, y: number) => void;
  onVerticalManeuverChange?: (direction: VerticalManeuverDirection | null) => void;
  onBack?: () => void;
  defaultOpen?: boolean;
}

const clamp = (value: number, min: number, max: number) =>
  Math.min(max, Math.max(min, Number.isFinite(value) ? value : min));

const keypadRows = [
  ["7", "8", "9"],
  ["4", "5", "6"],
  ["1", "2", "3"],
];

const axisHints = [
  { key: "PITCH", text: "Pull back / 8 climb · Push / 2 descend" },
  { key: "TURN", text: "4 / 6 turn · diagonals combine axes" },
  { key: "THRUST", text: "Vertical slider · forward / neutral / reverse" },
];

const flightModes: Array<{
  id: FlyingWorldFlightMode | "balloon" | "glider" | "plane";
  label: string;
  title: string;
  Icon: LucideIcon;
  available: boolean;
}> = [
  { id: "easy", label: "EZ", title: "Easy flight: stable heading, calm air", Icon: Bird, available: true },
  { id: "buggy", label: "BUGGY", title: "Experimental flight: current force model", Icon: Bug, available: true },
  { id: "balloon", label: "BALLOON", title: "Balloon buoyancy mode planned", Icon: Cloud, available: false },
  { id: "glider", label: "GLIDER", title: "Glider mode planned", Icon: Plane, available: false },
  { id: "plane", label: "PLANE", title: "Fixed-wing mode planned", Icon: Plane, available: false },
];

export function FlyingWorldControls({
  flightMode,
  thrust,
  rocketMode,
  nuclearMode,
  tailSmokeEnabled = false,
  motionGlareEnabled,
  magnetEnabled,
  magnetStrength,
  laserEnabled,
  windStrength,
  thermalStrength,
  cameraMode,
  isPaused,
  hudEnabled = false,
  fogEnabled = false,
  screenshotBusy = false,
  verticalBoostActive = false,
  ultraNuclearLevel = 0,
  giraffeBadge,
  telemetry,
  giraffeTier = "balanced",
  riverMurmurationEnabled = false,
  riverMurmurationPulseMode = null,
  onThrustChange,
  onRocketModeChange,
  onNuclearModeChange,
  onTailSmokeEnabledChange,
  onMotionGlareEnabledChange,
  onMagnetEnabledChange,
  onMagnetStrengthChange,
  onLaserEnabledChange,
  onFlightModeChange,
  onWindChange,
  onThermalChange,
  onCameraModeChange,
  onPause,
  onFogToggle,
  onHudToggle,
  onOpenRiverMurmurSettings,
  onRiverMurmurationPulse,
  onScreenThrottleChange,
  onScreenThrottleStep,
  onSaveScreenshot,
  onReset,
  onKeyboardKeyPress,
  onNumpadKeyPress,
  onNumpadKeyRelease,
  onStickChange,
  onPausedLookChange,
  onVerticalManeuverChange,
  onBack,
  defaultOpen = false,
}: FlyingWorldControlsProps) {
  const [controllerMode, setControllerMode] = useState<"closed" | "compact" | "full">(
    defaultOpen ? "full" : "closed",
  );
  const [tuningOpen, setTuningOpen] = useState(false);
  const [keyboardLayoutName, setKeyboardLayoutName] = useState<"default" | "shift" | "numbers">("default");
  const [localThrust, setLocalThrust] = useState(0);
  const [localRocketMode, setLocalRocketMode] = useState(false);
  const [localNuclearMode, setLocalNuclearMode] = useState(false);
  const [localMotionGlareEnabled, setLocalMotionGlareEnabled] = useState(true);
  const [localMagnetEnabled, setLocalMagnetEnabled] = useState(false);
  const [localMagnetStrength, setLocalMagnetStrength] = useState(35);
  const [localLaserEnabled, setLocalLaserEnabled] = useState(false);
  const [localFlightMode, setLocalFlightMode] = useState<FlyingWorldFlightMode>("easy");
  const [localWind, setLocalWind] = useState(28);
  const [localThermal, setLocalThermal] = useState(18);
  const [localCamera, setLocalCamera] = useState<FlyingWorldCameraMode>("chase");
  const [localPaused, setLocalPaused] = useState(false);
  const [heldKeys, setHeldKeys] = useState<Set<string>>(() => new Set());
  const [screenThrottleFeedback, setScreenThrottleFeedback] = useState<{
    y: number;
    label: string;
  } | null>(null);
  const controllerRoot = useRef<HTMLElement>(null);
  const keyboardFrame = useRef<HTMLDivElement>(null);
  const stickPad = useRef<HTMLDivElement>(null);
  const stickPointerId = useRef<number | null>(null);
  const [stickPosition, setStickPosition] = useState({ x: 0, y: 0 });
  const screenStickZone = useRef<HTMLDivElement>(null);
  const screenStickPointerId = useRef<number | null>(null);
  const screenStickOrigin = useRef<{ x: number; y: number } | null>(null);
  const screenVerticalManeuver = useRef<VerticalManeuverDirection | null>(null);
  const screenThrottleZone = useRef<HTMLDivElement>(null);
  const screenBrakeZone = useRef<HTMLDivElement>(null);
  const screenThrottlePointerId = useRef<number | null>(null);
  const screenThrottleGesture = useRef<{
    startX: number;
    startY: number;
    dragged: boolean;
    airspeedTapTarget: boolean;
  } | null>(null);
  const screenThrottleFeedbackTimeout = useRef<number | null>(null);
  const screenBrakeActive = useRef(false);
  const heldNumpad = useRef<Set<string>>(new Set());
  useEffect(() => {
    const root = controllerRoot.current;
    if (!root) return;
    // Safari can start selecting labels during a held control gesture.
    // Cancel selection only, not pointer/touch defaults needed by range inputs.
    const preventSelection = (event: Event) => event.preventDefault();
    root.addEventListener("selectstart", preventSelection);
    return () => root.removeEventListener("selectstart", preventSelection);
  }, []);
  const open = controllerMode !== "closed";
  const values = {
    thrust: clamp(thrust ?? localThrust, -100, 100),
    wind: clamp(windStrength ?? localWind, 0, 100),
    thermal: clamp(thermalStrength ?? localThermal, 0, 100),
  };
  const activeCamera = cameraMode ?? localCamera;
  const activeFlightMode = flightMode ?? localFlightMode;
  const rocketEnabled = rocketMode ?? localRocketMode;
  const nuclearEnabled = nuclearMode ?? localNuclearMode;
  const ultraOverdriveActive = ultraNuclearLevel > 0;
  const motionGlareOn = motionGlareEnabled ?? localMotionGlareEnabled;
  const activeMagnetEnabled = magnetEnabled ?? localMagnetEnabled;
  const activeMagnetStrength = clamp(magnetStrength ?? localMagnetStrength, 0, 100);
  const activeLaserEnabled = laserEnabled ?? localLaserEnabled;
  const paused = isPaused ?? localPaused;

  const changeThrust = useCallback((value: number) => {
    const bounded = clamp(value, -100, 100);
    // Give the center detent a tiny deadband so touch can reliably select neutral.
    const next = Math.abs(bounded) <= 3 ? 0 : bounded;
    if (thrust === undefined) setLocalThrust(next);
    onThrustChange?.(next);
  }, [onThrustChange, thrust]);

  const applyScreenThrottle = useCallback((value: number) => {
    if (onScreenThrottleChange) onScreenThrottleChange(value);
    else changeThrust(value);
  }, [changeThrust, onScreenThrottleChange]);

  const flashScreenThrottleFeedback = useCallback((clientY: number, label: string) => {
    setScreenThrottleFeedback({
      y: Math.max(0, Math.min(window.innerHeight, clientY)),
      label,
    });
    if (screenThrottleFeedbackTimeout.current !== null) {
      window.clearTimeout(screenThrottleFeedbackTimeout.current);
    }
    screenThrottleFeedbackTimeout.current = window.setTimeout(() => {
      setScreenThrottleFeedback(null);
      screenThrottleFeedbackTimeout.current = null;
    }, 720);
  }, []);

  useEffect(() => () => {
    if (screenThrottleFeedbackTimeout.current !== null) {
      window.clearTimeout(screenThrottleFeedbackTimeout.current);
    }
  }, []);

  const selectFlightMode = useCallback((mode: FlyingWorldFlightMode) => {
    if (flightMode === undefined) setLocalFlightMode(mode);
    onFlightModeChange?.(mode);
  }, [flightMode, onFlightModeChange]);

  const toggleRocketMode = useCallback(() => {
    const next = !rocketEnabled;
    if (rocketMode === undefined) setLocalRocketMode(next);
    onRocketModeChange?.(next);
  }, [onRocketModeChange, rocketEnabled, rocketMode]);

  const toggleNuclearMode = useCallback(() => {
    const next = !nuclearEnabled;
    if (nuclearMode === undefined) setLocalNuclearMode(next);
    onNuclearModeChange?.(next);
  }, [nuclearEnabled, nuclearMode, onNuclearModeChange]);

  const toggleMotionGlare = useCallback(() => {
    const next = !motionGlareOn;
    if (motionGlareEnabled === undefined) setLocalMotionGlareEnabled(next);
    onMotionGlareEnabledChange?.(next);
  }, [motionGlareEnabled, motionGlareOn, onMotionGlareEnabledChange]);

  const toggleMagnet = useCallback(() => {
    const next = !activeMagnetEnabled;
    if (magnetEnabled === undefined) setLocalMagnetEnabled(next);
    onMagnetEnabledChange?.(next);
  }, [activeMagnetEnabled, magnetEnabled, onMagnetEnabledChange]);

  const changeMagnetStrength = useCallback((value: number) => {
    const next = clamp(value, 0, 100);
    if (magnetStrength === undefined) setLocalMagnetStrength(next);
    onMagnetStrengthChange?.(next);
  }, [magnetStrength, onMagnetStrengthChange]);

  const toggleLaser = useCallback(() => {
    const next = !activeLaserEnabled;
    if (laserEnabled === undefined) setLocalLaserEnabled(next);
    onLaserEnabledChange?.(next);
  }, [activeLaserEnabled, laserEnabled, onLaserEnabledChange]);

  const changeWind = useCallback((value: number) => {
    const next = clamp(value, 0, 100);
    if (windStrength === undefined) setLocalWind(next);
    onWindChange?.(next);
  }, [onWindChange, windStrength]);

  const changeThermal = useCallback((value: number) => {
    const next = clamp(value, 0, 100);
    if (thermalStrength === undefined) setLocalThermal(next);
    onThermalChange?.(next);
  }, [onThermalChange, thermalStrength]);

  const selectCamera = useCallback((mode: FlyingWorldCameraMode) => {
    if (cameraMode === undefined) setLocalCamera(mode);
    onCameraModeChange?.(mode);
  }, [cameraMode, onCameraModeChange]);

  const togglePause = useCallback(() => {
    if (isPaused === undefined) setLocalPaused(value => !value);
    onPause?.();
  }, [isPaused, onPause]);

  const releaseNumpad = useCallback((key: string) => {
    if (!heldNumpad.current.has(key)) return;
    heldNumpad.current.delete(key);
    setHeldKeys(previous => {
      const next = new Set(previous);
      next.delete(key);
      return next;
    });
    onNumpadKeyRelease?.(key);
  }, [onNumpadKeyRelease]);

  const pressNumpad = useCallback((key: string) => {
    if (heldNumpad.current.has(key)) return;
    heldNumpad.current.add(key);
    setHeldKeys(previous => new Set(previous).add(key));
    onNumpadKeyPress?.(key);
  }, [onNumpadKeyPress]);

  const updateStick = useCallback((clientX: number, clientY: number) => {
    const bounds = stickPad.current?.getBoundingClientRect();
    if (!bounds) return;
    const travel = Math.max(1, Math.min(bounds.width, bounds.height) * 0.34);
    const rawX = (clientX - (bounds.left + bounds.width / 2)) / travel;
    const rawY = (clientY - (bounds.top + bounds.height / 2)) / travel;
    const axes = shapePilotStickInput(rawX, rawY);
    setStickPosition({ x: axes.visualX, y: axes.visualY });
    if (paused) {
      onStickChange?.(0, 0);
      onPausedLookChange?.(rawX, rawY);
      return;
    }
    onPausedLookChange?.(0, 0);
    // In aircraft convention, pulling the stick toward the pilot (down-screen)
    // commands nose-up/climb, while pushing it away commands nose-down/descent.
    onStickChange?.(axes.turn, axes.climb);
  }, [onPausedLookChange, onStickChange, paused]);

  const beginStick = (event: React.PointerEvent<HTMLDivElement>) => {
    event.preventDefault();
    stickPointerId.current = event.pointerId;
    event.currentTarget.setPointerCapture(event.pointerId);
    updateStick(event.clientX, event.clientY);
  };

  const moveStick = (event: React.PointerEvent<HTMLDivElement>) => {
    if (stickPointerId.current !== event.pointerId) return;
    updateStick(event.clientX, event.clientY);
  };

  const releaseStick = useCallback((event?: React.PointerEvent<HTMLDivElement>) => {
    if (event && stickPointerId.current !== event.pointerId) return;
    stickPointerId.current = null;
    setStickPosition({ x: 0, y: 0 });
    onStickChange?.(0, 0);
    onPausedLookChange?.(0, 0);
  }, [onPausedLookChange, onStickChange]);

  const updateScreenStick = useCallback((clientX: number, clientY: number) => {
    const zone = screenStickZone.current;
    const origin = screenStickOrigin.current;
    const bounds = zone?.getBoundingClientRect();
    if (!bounds || !origin) return;
    const travel = Math.max(32, Math.min(bounds.width, bounds.height) * 0.2);
    const rawX = (clientX - (bounds.left + origin.x)) / travel;
    const rawY = (clientY - (bounds.top + origin.y)) / travel;
    if (paused) {
      if (screenVerticalManeuver.current !== null) onVerticalManeuverChange?.(null);
      screenVerticalManeuver.current = null;
      onStickChange?.(0, 0);
      onPausedLookChange?.(rawX, rawY);
      return;
    }
    onPausedLookChange?.(0, 0);
    const localY = clientY - bounds.top;
    const nextManeuver = resolveScreenVerticalManeuver(
      origin.y,
      localY,
      bounds.height,
      screenVerticalManeuver.current,
    );
    if (nextManeuver !== screenVerticalManeuver.current) {
      screenVerticalManeuver.current = nextManeuver;
      onVerticalManeuverChange?.(nextManeuver);
    }
    if (nextManeuver) {
      onStickChange?.(0, 0);
      return;
    }
    const axes = shapePilotStickInput(rawX, rawY);
    onStickChange?.(axes.turn, axes.climb);
  }, [onPausedLookChange, onStickChange, onVerticalManeuverChange, paused]);

  const beginScreenStick = (event: React.PointerEvent<HTMLDivElement>) => {
    if (screenStickPointerId.current !== null) return;
    event.preventDefault();
    const bounds = event.currentTarget.getBoundingClientRect();
    screenStickPointerId.current = event.pointerId;
    screenStickOrigin.current = {
      x: event.clientX - bounds.left,
      y: event.clientY - bounds.top,
    };
    event.currentTarget.setPointerCapture(event.pointerId);
    updateScreenStick(event.clientX, event.clientY);
  };

  const moveScreenStick = (event: React.PointerEvent<HTMLDivElement>) => {
    if (screenStickPointerId.current !== event.pointerId) return;
    updateScreenStick(event.clientX, event.clientY);
  };

  const releaseScreenStick = useCallback((event?: React.PointerEvent<HTMLDivElement>) => {
    if (event && screenStickPointerId.current !== event.pointerId) return;
    screenStickPointerId.current = null;
    screenStickOrigin.current = null;
    if (screenVerticalManeuver.current !== null) onVerticalManeuverChange?.(null);
    screenVerticalManeuver.current = null;
    onStickChange?.(0, 0);
    onPausedLookChange?.(0, 0);
  }, [onPausedLookChange, onStickChange, onVerticalManeuverChange]);

  useEffect(() => {
    if (!paused) {
      onPausedLookChange?.(0, 0);
      return;
    }
    releaseStick();
    releaseScreenStick();
  }, [onPausedLookChange, paused, releaseScreenStick, releaseStick]);

  const updateScreenThrottle = useCallback((clientX: number, clientY: number) => {
    const brakeBounds = screenBrakeZone.current?.getBoundingClientRect();
    const insideBrake = Boolean(brakeBounds
      && clientX >= brakeBounds.left
      && clientX <= brakeBounds.right
      && clientY >= brakeBounds.top
      && clientY <= brakeBounds.bottom);

    if (insideBrake && !screenBrakeActive.current) {
      screenBrakeActive.current = true;
      pressNumpad("0");
    } else if (!insideBrake && screenBrakeActive.current) {
      screenBrakeActive.current = false;
      releaseNumpad("0");
    }

    const inAirspeedReadout = isAirspeedControlTap(
      clientX,
      clientY,
      window.innerWidth,
    );
    const next = insideBrake
      ? 0
      : inAirspeedReadout
        ? 100
        : getScreenThrottlePercentAtY(clientY, window.innerHeight);
    applyScreenThrottle(next);
    if (!insideBrake) {
      flashScreenThrottleFeedback(
        clientY,
        inAirspeedReadout ? "THROTTLE 100%" : `THROTTLE ${Math.round(next)}%`,
      );
    }
  }, [applyScreenThrottle, flashScreenThrottleFeedback, pressNumpad, releaseNumpad]);

  const beginScreenThrottle = (event: React.PointerEvent<HTMLDivElement>) => {
    if (screenThrottlePointerId.current !== null) return;
    event.preventDefault();
    screenThrottlePointerId.current = event.pointerId;
    const startX = event.clientX;
    const startY = event.clientY;
    const brakeBounds = screenBrakeZone.current?.getBoundingClientRect();
    const startsInBrake = Boolean(brakeBounds
      && event.clientX >= brakeBounds.left
      && event.clientX <= brakeBounds.right
      && event.clientY >= brakeBounds.top
      && event.clientY <= brakeBounds.bottom);
    screenThrottleGesture.current = {
      startX,
      startY,
      dragged: startsInBrake,
      airspeedTapTarget: isAirspeedControlTap(
        event.clientX,
        event.clientY,
        window.innerWidth,
      ),
    };
    event.currentTarget.setPointerCapture(event.pointerId);
    if (startsInBrake || !screenThrottleGesture.current.airspeedTapTarget) {
      updateScreenThrottle(event.clientX, event.clientY);
    }
  };

  const moveScreenThrottle = useCallback((event: Pick<PointerEvent, "clientX" | "clientY" | "pointerId">) => {
    if (screenThrottlePointerId.current !== event.pointerId) return;
    const gesture = screenThrottleGesture.current;
    if (!gesture) return;
    if (!gesture.dragged
      && Math.hypot(event.clientX - gesture.startX, event.clientY - gesture.startY) < 8) {
      return;
    }
    gesture.dragged = true;
    updateScreenThrottle(event.clientX, event.clientY);
  }, [updateScreenThrottle]);

  useEffect(() => {
    const handlePointerMove = (event: PointerEvent) => moveScreenThrottle(event);
    window.addEventListener("pointermove", handlePointerMove, true);
    return () => window.removeEventListener("pointermove", handlePointerMove, true);
  }, [moveScreenThrottle]);

  const finishScreenThrottle = useCallback((
    event?: React.PointerEvent<HTMLDivElement>,
    allowTap = false,
  ) => {
    if (event && screenThrottlePointerId.current !== event.pointerId) return;
    const gesture = screenThrottleGesture.current;
    if (allowTap && gesture && !gesture.dragged && gesture.airspeedTapTarget) {
      if (values.thrust >= 100) {
        onScreenThrottleStep?.();
        flashScreenThrottleFeedback(gesture.startY, "OVERDRIVE");
      } else {
        const next = nextScreenThrottleStep(values.thrust);
        applyScreenThrottle(next);
        flashScreenThrottleFeedback(gesture.startY, `THROTTLE ${next}%`);
      }
    }
    screenThrottlePointerId.current = null;
    screenThrottleGesture.current = null;
    if (screenBrakeActive.current) {
      screenBrakeActive.current = false;
      releaseNumpad("0");
    }
  }, [
    applyScreenThrottle,
    flashScreenThrottleFeedback,
    onScreenThrottleStep,
    releaseNumpad,
    values.thrust,
  ]);

  const endScreenThrottle = useCallback((event: React.PointerEvent<HTMLDivElement>) => {
    finishScreenThrottle(event, true);
  }, [finishScreenThrottle]);

  const releaseScreenThrottle = useCallback((event?: React.PointerEvent<HTMLDivElement>) => {
    finishScreenThrottle(event);
  }, [finishScreenThrottle]);

  const resetFlight = useCallback(() => {
    Array.from(heldNumpad.current).forEach(releaseNumpad);
    releaseStick();
    releaseScreenStick();
    releaseScreenThrottle();
    changeThrust(0);
    onScreenThrottleChange?.(0);
    if (rocketMode === undefined) setLocalRocketMode(false);
    if (nuclearMode === undefined) setLocalNuclearMode(false);
    onRocketModeChange?.(false);
    onNuclearModeChange?.(false);
    onReset?.();
  }, [
    changeThrust,
    nuclearMode,
    onNuclearModeChange,
    onReset,
    onRocketModeChange,
    onScreenThrottleChange,
    releaseNumpad,
    releaseScreenStick,
    releaseScreenThrottle,
    releaseStick,
    rocketMode,
  ]);

  const toggleController = () => {
    if (open) {
      Array.from(heldNumpad.current).forEach(releaseNumpad);
      releaseStick();
      setControllerMode("closed");
    } else {
      releaseScreenStick();
      releaseScreenThrottle();
      setControllerMode("compact");
    }
  };

  const pressKeyboardKey = useCallback((key: string) => {
    onKeyboardKeyPress?.(key);
    setHeldKeys(previous => new Set(previous).add(key));
    window.setTimeout(() => {
      setHeldKeys(previous => {
        const next = new Set(previous);
        next.delete(key);
        return next;
      });
    }, 120);
  }, [onKeyboardKeyPress]);

  useEffect(() => {
    const frame = keyboardFrame.current;
    if (!frame) return;
    const keys = frame.querySelectorAll<HTMLElement>(".hg-button");
    keys.forEach(keyButton => {
      const label = keyButton.textContent?.trim() || "";
      keyButton.setAttribute("role", "button");
      keyButton.setAttribute("tabindex", "0");
      keyButton.setAttribute("aria-label", label === " " ? "Space" : `Press ${label}`);
    });
  }, [open]);

  useEffect(() => {
    const keyboardMap: Record<string, string> = {
      " ": "{space}",
      Enter: "{enter}",
      Backspace: "{bksp}",
      Escape: "{esc}",
      Tab: "{tab}",
    };
    const numpadCodes: Record<string, string> = {};
    for (let digit = 0; digit <= 9; digit += 1) numpadCodes[`Numpad${digit}`] = String(digit);

    const onKeyDown = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null;
      if (target?.closest("input, textarea, select, [contenteditable=true]")) return;
      if (target?.closest(".simple-keyboard .hg-button")) {
        if ((event.key === "Enter" || event.key === " ") && target instanceof HTMLElement) {
          event.preventDefault();
          target.click();
        }
        return;
      }
      const numpadKey = numpadCodes[event.code];
      if (numpadKey) {
        event.preventDefault();
        pressNumpad(numpadKey);
        return;
      }
      if (event.repeat) return;
      const key = keyboardMap[event.key] ?? event.key.toLowerCase();
      if (key.length === 1 || key.startsWith("{")) pressKeyboardKey(key);
    };

    const onKeyUp = (event: KeyboardEvent) => {
      const numpadKey = numpadCodes[event.code];
      if (numpadKey) releaseNumpad(numpadKey);
    };

    const releaseAll = () => {
      Array.from(heldNumpad.current).forEach(releaseNumpad);
      releaseStick();
      releaseScreenStick();
      releaseScreenThrottle();
    };

    window.addEventListener("keydown", onKeyDown);
    window.addEventListener("keyup", onKeyUp);
    window.addEventListener("blur", releaseAll);
    return () => {
      window.removeEventListener("keydown", onKeyDown);
      window.removeEventListener("keyup", onKeyUp);
      window.removeEventListener("blur", releaseAll);
      releaseAll();
    };
  }, [pressKeyboardKey, pressNumpad, releaseNumpad, releaseStick, releaseScreenStick, releaseScreenThrottle]);

  const keyboardOptions: Partial<KeyboardOptions> = {
    layoutName: keyboardLayoutName,
    layout: {
      default: [
        "q w e r t y u i o p",
        "a s d f g h j k l",
        "{shift} z x c v b n m {bksp}",
        "{numbers} {space} {enter}",
      ],
      shift: [
        "Q W E R T Y U I O P",
        "A S D F G H J K L",
        "{shift} Z X C V B N M {bksp}",
        "{numbers} {space} {enter}",
      ],
      numbers: ["1 2 3 4 5 6 7 8 9 0", "{abc} - / : ; ( ) $ & @", "{space} {bksp} {enter}"],
    },
    display: {
      "{numbers}": "?123",
      "{abc}": "ABC",
      "{shift}": "Shift",
      "{bksp}": "⌫",
      "{enter}": "Enter",
      "{space}": "space",
    },
    theme: "hg-theme-default fw-keyboard-theme",
    physicalKeyboardHighlight: false,
    preventMouseDownDefault: true,
    buttonTheme: [
      { class: "fw-keyboard-accent", buttons: "{space} {enter}" },
      { class: "fw-keyboard-modifier", buttons: "{shift} {bksp} {numbers} {abc}" },
    ],
    onKeyPress: (button: string) => {
      if (button === "{numbers}") {
        setKeyboardLayoutName("numbers");
        return;
      }
      if (button === "{abc}") {
        setKeyboardLayoutName("default");
        return;
      }
      if (button === "{shift}") {
        setKeyboardLayoutName(current => current === "shift" ? "default" : "shift");
        return;
      }
      pressKeyboardKey(button);
    },
  };

  const sliderData = [
    { name: "Wind strength", value: values.wind, min: 0, max: 100, unit: "%", onChange: changeWind, disabled: false },
    { name: "Thermal strength", value: values.thermal, min: 0, max: 100, unit: "%", onChange: changeThermal, disabled: false },
  ];
  const thrustText = rocketEnabled
    ? values.thrust > 0
      ? `RKT FWD ${values.thrust}%`
      : values.thrust < 0
        ? `RKT REV ${Math.abs(values.thrust)}%`
        : "RKT NEUTRAL"
    : values.thrust > 0
    ? `FORWARD ${values.thrust}%`
    : values.thrust < 0
      ? `REVERSE ${Math.abs(values.thrust)}%`
      : "NEUTRAL";

  const renderSlider = (item: typeof sliderData[number], compact = false) => (
    <label className={`fw-slider-row${compact ? " fw-slider-row-compact" : ""}${item.disabled ? " fw-slider-disabled" : ""}`} key={item.name}>
      <span className="fw-slider-label">{item.name}</span>
      <input
        aria-label={item.name}
        className="fw-range"
        type="range"
        min={item.min}
        max={item.max}
        step="1"
        value={item.value}
        disabled={item.disabled}
        onChange={event => item.onChange(Number(event.currentTarget.value))}
      />
      <output className="fw-slider-value">{item.value > 0 ? "+" : ""}{item.value}{item.unit}</output>
    </label>
  );

  const beginPadPress = (event: React.PointerEvent<HTMLButtonElement>, key: string) => {
    event.preventDefault();
    event.currentTarget.setPointerCapture(event.pointerId);
    pressNumpad(key);
  };

  const endPadPress = (key: string) => releaseNumpad(key);

  const numpadButton = (key: string) => (
    <button
      className={`fw-pad-key${heldKeys.has(key) ? " is-held" : ""}${key === "5" ? " fw-pad-center" : ""}`}
      type="button"
      key={key}
      aria-label={`Hold numpad ${key}`}
      aria-pressed={heldKeys.has(key)}
      onPointerDown={event => beginPadPress(event, key)}
      onPointerUp={() => endPadPress(key)}
      onPointerCancel={() => endPadPress(key)}
      onLostPointerCapture={() => endPadPress(key)}
      onClick={event => {
        if (event.detail === 0) {
          pressNumpad(key);
          window.setTimeout(() => releaseNumpad(key), 100);
        }
      }}
      onKeyDown={event => {
        if (event.key === "Enter" || event.key === " ") {
          event.preventDefault();
          pressNumpad(key);
        }
      }}
      onKeyUp={event => {
        if (event.key === "Enter" || event.key === " ") endPadPress(key);
      }}
      onBlur={() => endPadPress(key)}
    >
      {key}
    </button>
  );

  const screenThrottleFeedbackElement = screenThrottleFeedback && (
    <div
      className="fw-screen-throttle-feedback"
      style={{ top: screenThrottleFeedback.y }}
      aria-hidden="true"
    >
      <span>{screenThrottleFeedback.label}</span>
    </div>
  );

  return (
    <aside
      ref={controllerRoot}
      className={`fw-controls is-${controllerMode}`}
      aria-label="Flying World controls"
      onContextMenuCapture={event => event.preventDefault()}
      onDragStartCapture={event => event.preventDefault()}
    >
      <div className={`fw-collapsed-dock${open ? " is-open" : ""}`}>
        {!open && (
          <div className="fw-dock-actions" role="group" aria-label="Quick flight actions">
            <button
              className="fw-screen-action fw-screen-capture"
              type="button"
              aria-label="Capture the Flying World view"
              title="Save a JPEG of the current view"
              disabled={screenshotBusy}
              onClick={onSaveScreenshot}
            >
              <Camera size={18} />
            </button>
            {giraffeBadge}
            {(verticalBoostActive || ultraOverdriveActive) && (
              <div
                className={`fw-screen-action fw-screen-nuclear${verticalBoostActive
                  ? " is-vertical-boost"
                  : " is-overdrive"}`}
                role="status"
                aria-live="polite"
                aria-label={verticalBoostActive
                  ? "Ultra-nuclear vertical boost active"
                  : `Ultra-nuclear overdrive level ${ultraNuclearLevel} active`}
                title={verticalBoostActive
                  ? "Ultra-nuclear vertical boost active"
                  : `Ultra-nuclear overdrive level ${ultraNuclearLevel} active`}
                data-overdrive-level={ultraNuclearLevel}
              >
                <span aria-hidden="true">N</span>
                <Radiation size={16} aria-hidden="true" />
              </div>
            )}
            <button
              className={`fw-screen-action fw-screen-blur${motionGlareOn ? " is-active" : ""}`}
              type="button"
              aria-label={`Motion blur ${motionGlareOn ? "on" : "off"}`}
              aria-pressed={motionGlareOn}
              title="Toggle motion blur"
              onClick={toggleMotionGlare}
            >
              <span aria-hidden="true">B</span>
            </button>
            <button
              className={`fw-screen-action fw-screen-pause${paused ? " is-active" : ""}`}
              type="button"
              aria-label={paused ? "Resume flight" : "Pause flight"}
              aria-pressed={paused}
              title={paused ? "Resume flight" : "Pause flight"}
              onClick={togglePause}
            >
              {paused ? <Play size={17} /> : <Pause size={17} />}
            </button>
          </div>
        )}
        <div className="fw-murmur-pulse-controls" role="group" aria-label="River Murmur ship and trail pulses">
          <button
            className={`fw-murmur-pulse-button is-attract${riverMurmurationPulseMode === "attract" ? " is-active" : ""}`}
            type="button"
            aria-label="Attract River Murmur to the airship and its trail"
            aria-pressed={riverMurmurationPulseMode === "attract"}
            title={riverMurmurationEnabled ? "Start an attraction pulse" : "Start River Murmur and attract it to the ship"}
            onClick={() => onRiverMurmurationPulse?.("attract")}
          >
            <span aria-hidden="true">🌒</span>
          </button>
          <button
            className="fw-murmur-pulse-button is-neutral"
            type="button"
            aria-label="Cancel the River Murmur pulse and return to its baseline setting"
            title="Cancel the pulse; keep the Settings baseline"
            onClick={() => onRiverMurmurationPulse?.(null)}
          >
            <span aria-hidden="true">⭐️</span>
          </button>
          <button
            className={`fw-murmur-pulse-button is-repel${riverMurmurationPulseMode === "repel" ? " is-active" : ""}`}
            type="button"
            aria-label="Repel River Murmur from the airship and its trail"
            aria-pressed={riverMurmurationPulseMode === "repel"}
            title={riverMurmurationEnabled ? "Start a repulsion pulse" : "Start River Murmur and repel it from the ship"}
            onClick={() => onRiverMurmurationPulse?.("repel")}
          >
            <span aria-hidden="true">☀️</span>
          </button>
        </div>
        <button
          className={`fw-collapsed-tab fw-controller-toggle${open ? " is-open" : ""}`}
          type="button"
          aria-label={open ? "Hide flight controller" : "Open flight controller"}
          aria-expanded={open}
          onClick={toggleController}
        >
          <div className="fw-mark" aria-hidden="true"><span /><span /><span /></div>
          <span>{open ? "HIDE CONTROLS" : "FLIGHT CONTROLS"}</span>
          {open ? <ChevronUp size={16} /> : <ChevronDown size={16} />}
        </button>
      </div>
      {!open && (
        <div className="fw-screen-control-overlay" role="group" aria-label="Invisible touch flight controls">
          <div
            className="fw-screen-left-controls"
            ref={screenThrottleZone}
            role="group"
            aria-label="Tap or drag in the left third to set throttle by screen height. Tap the upper-left airspeed area to increase throttle and overdrive. Hold the bottom-left brake area to brake."
            onPointerDown={beginScreenThrottle}
            onPointerUp={endScreenThrottle}
            onPointerCancel={releaseScreenThrottle}
            onLostPointerCapture={releaseScreenThrottle}
          >
            <div className="fw-screen-brake-zone" ref={screenBrakeZone} aria-hidden="true" />
            <div className="fw-screen-airspeed-tap-zone" aria-hidden="true" />
            {screenThrottleFeedbackElement}
          </div>
          <div
            className="fw-screen-stick-zone"
            ref={screenStickZone}
            role="group"
            aria-label={paused
              ? "Paused camera look: drag up to look up, straight down to look down, left or right to look sideways, or diagonally 45 degrees toward the lower-right to look behind. Release to return to the forward paused view."
              : "Touch anywhere in the right two-thirds to steer. A long downward drag from near the top triggers a nuclear climb; a long upward drag from near the bottom triggers a nuclear dive. Return near your touch point or release to end the boost."}
            onPointerDown={beginScreenStick}
            onPointerMove={moveScreenStick}
            onPointerUp={releaseScreenStick}
            onPointerCancel={releaseScreenStick}
            onLostPointerCapture={releaseScreenStick}
          />
        </div>
      )}
      {open && (
        <div
          className="fw-screen-airspeed-tap-zone fw-screen-airspeed-tap-zone-open"
          ref={screenThrottleZone}
          role="group"
          aria-label="Tap this upper-left airspeed area to increase throttle and overdrive."
          onPointerDown={beginScreenThrottle}
          onPointerUp={endScreenThrottle}
          onPointerCancel={releaseScreenThrottle}
          onLostPointerCapture={releaseScreenThrottle}
        >
          {screenThrottleFeedbackElement}
        </div>
      )}
      <section
        className={`fw-console${controllerMode === "closed" ? " is-hidden" : ""}${controllerMode === "compact" ? " is-compact" : ""}`}
        aria-hidden={!open}
      >
          <header className="fw-header">
            <div className="fw-brand-lockup">
              <div className="fw-mark" aria-hidden="true"><span /><span /><span /></div>
              <div>
                <div className="fw-eyebrow">GRAHAM BELL <span> / </span> FLIGHT INSTRUMENT 01</div>
                <div className="fw-title">Flying World <span className="fw-title-dot">·</span> <span className="fw-title-sub">Balloon controls</span></div>
              </div>
            </div>
            <div className="fw-header-actions">
              <button
                className={`fw-quick-toggle fw-quick-magnet${activeMagnetEnabled ? " is-active" : ""}`}
                type="button"
                aria-label={`MAGNET ${activeMagnetEnabled ? "ON" : "OFF"}`}
                aria-pressed={activeMagnetEnabled}
                title="Toggle magnetic attraction"
                onClick={toggleMagnet}
              >
                <Magnet size={16} />
                <span className="sr-only">Magnet</span>
              </button>
              <button
                className={`fw-quick-toggle fw-quick-laser${activeLaserEnabled ? " is-active" : ""}`}
                type="button"
                aria-label={`LASER ${activeLaserEnabled ? "ON" : "OFF"}`}
                aria-pressed={activeLaserEnabled}
                title="Toggle heading laser"
                onClick={toggleLaser}
              >
                <ScanLine size={16} />
                <span className="sr-only">Laser</span>
              </button>
              <button
                className={`fw-quick-toggle fw-quick-hud${hudEnabled ? " is-active" : ""}`}
                type="button"
                aria-label={`FLIGHT HUD ${hudEnabled ? "ON" : "OFF"}`}
                aria-pressed={hudEnabled}
                title="Toggle constellations, target markers, and flight readouts"
                onClick={onHudToggle}
              >
                <Crosshair size={16} />
                <span className="sr-only">Flight HUD</span>
              </button>
              <button
                className={`fw-quick-toggle fw-quick-fog${fogEnabled ? " is-active" : ""}`}
                type="button"
                aria-label={`FOG ${fogEnabled ? "ON" : "OFF"}`}
                aria-pressed={fogEnabled}
                title={`Toggle fog${fogEnabled ? " off" : " on"}`}
                onClick={onFogToggle}
              >
                <span aria-hidden="true">F</span>
              </button>
              <button
                className="fw-keyboard-mode-button"
                type="button"
                aria-label={controllerMode === "full" ? "Show keypad only" : "Show full keyboard"}
                onClick={() => setControllerMode(controllerMode === "full" ? "compact" : "full")}
              >
                {controllerMode === "full" ? "KEYPAD ONLY" : "FULL KEYBOARD"}
              </button>
              <button
                className="fw-back-button"
                type="button"
                onClick={onBack}
                aria-label="Return to Graham Bell"
              >
                <ArrowLeft size={14} /> Graham Bell
              </button>
              <span className="fw-live-indicator"><i /> {paused ? "PAUSED" : "LIVE"}</span>
            </div>
          </header>

          <div className="fw-control-deck">
            <div className="fw-side-console">
              <button
                className="fw-river-murmur-settings-button"
                type="button"
                onClick={onOpenRiverMurmurSettings}
                aria-label="Open River Murmur settings"
                title="Open the River Murmur controls in Settings"
              >
                <Wind size={15} aria-hidden="true" />
                <span>River Murmur</span>
                <SlidersHorizontal size={14} aria-hidden="true" />
              </button>
              <div className="fw-primary">
                  <section className="fw-motion-card" aria-label="Digital pilot stick keypad">
              <div className="fw-section-heading">
                <span className="fw-section-index">01</span>
                  <span>STICK KEYPAD</span>
                <span className="fw-section-note">PRESS + HOLD</span>
              </div>
              <div className="fw-pad-layout">
                <div className="fw-keypad-column">
                  <div className="fw-keypad">
                    {keypadRows.flat().map(numpadButton)}
                    <div className="fw-pad-spacer" aria-hidden="true" />
                    {numpadButton("0")}
                    <div className="fw-pad-spacer" aria-hidden="true" />
                  </div>
                  <div className="fw-compact-key-guide">8 CLIMB · 2 DESCEND<br />4 / 6 TURN · 5 CENTER<br />0 BRAKE</div>
                </div>
                <div className="fw-stick-column">
                  <div className="fw-stick-title">{paused ? "PAUSED CAMERA LOOK" : "PILOT STICK"}</div>
                  <div
                    className={`fw-stick-pad${paused ? " is-paused-look" : ""}`}
                    ref={stickPad}
                    role="group"
                    aria-label={paused
                      ? "Paused camera look: up looks up, straight down looks down, left and right look sideways, and lower-right at 45 degrees looks behind. Release to return to forward."
                      : "Pull down to climb, push up to descend, and drag left or right to turn. Drag beyond the pad for stronger movement."}
                    title={paused
                      ? "Paused only: ↑ up · ↓ straight down · ← / → look sideways · ↘ 45° look behind · release returns forward"
                      : "Pull back/down to climb; push forward/up to descend. Drag beyond the circle for stronger movement."}
                    onPointerDown={beginStick}
                    onPointerMove={moveStick}
                    onPointerUp={releaseStick}
                    onPointerCancel={releaseStick}
                    onLostPointerCapture={releaseStick}
                  >
                    <span className="fw-stick-cross fw-stick-cross-x" />
                    <span className="fw-stick-cross fw-stick-cross-y" />
                    <span className="fw-stick-ring" />
                    <span
                      className="fw-stick-knob"
                      style={{
                        transform: `translate(${stickPosition.x * 35}px, ${stickPosition.y * 35}px)`,
                      }}
                    />
                  </div>
                  <div className={`fw-stick-caption${paused ? " is-paused-look" : ""}`}>
                    {paused ? (
                      <>
                        <span>↑ UP · ↓ STRAIGHT DOWN</span>
                        <span>← / → SIDES · ↘ 45° BACK · RELEASE = FORWARD</span>
                      </>
                    ) : (
                      <>
                        <span>← → TURN</span>
                        <span>PULL ↓ CLIMB · PUSH ↑ DESCEND</span>
                      </>
                    )}
                  </div>
                </div>
                <div className="fw-throttle-column">
                  <div className="fw-nuclear-action-row">
                  <button
                    className={`fw-smoke-toggle${tailSmokeEnabled ? " is-active" : ""}${nuclearEnabled || verticalBoostActive ? " is-nuclear" : ""}${verticalBoostActive ? " is-vertical-boost" : ""}`}
                    type="button"
                    aria-label={tailSmokeEnabled ? "Extinguish tail smoke" : "Turn tail smoke on"}
                    aria-pressed={tailSmokeEnabled}
                    data-overdrive-level={ultraNuclearLevel}
                    title={tailSmokeEnabled ? "Hide tail smoke without changing the flight mode" : "Turn tail smoke on"}
                    onClick={() => onTailSmokeEnabledChange?.(!tailSmokeEnabled)}
                  >
                    <FireExtinguisher size={13} strokeWidth={2.1} aria-hidden="true" />
                  </button>
                  <button
                    className={`fw-nuclear-toggle${nuclearEnabled ? " is-active" : ""}${ultraOverdriveActive ? " is-overdrive" : ""}${verticalBoostActive ? " is-vertical-boost" : ""}`}
                    type="button"
                    aria-label={verticalBoostActive
                      ? "Ultra-nuclear vertical boost active"
                      : ultraOverdriveActive
                        ? `Ultra-nuclear overdrive level ${ultraNuclearLevel} active`
                        : nuclearEnabled ? "Turn nuclear thrust off" : "Turn nuclear thrust on"}
                    aria-pressed={nuclearEnabled}
                    data-overdrive-level={ultraNuclearLevel}
                    title="Toggle the fastest throttle mode; the blue-ring button controls its motion blur."
                    onClick={toggleNuclearMode}
                  >
                    <Radiation size={12} strokeWidth={2.2} />
                    <span>NUCLEAR</span>
                  </button>
                  </div>
                  <div className="fw-throttle-mode-row">
                    <button
                      className={`fw-motion-glare-toggle${motionGlareOn ? " is-active" : ""}`}
                      type="button"
                      aria-label={motionGlareOn ? "Turn motion glare off" : "Turn motion glare on"}
                      aria-pressed={motionGlareOn}
                      title="Toggle fast-flight motion glare"
                      onClick={toggleMotionGlare}
                    >
                      <span aria-hidden="true" />
                    </button>
                    <button
                      className={`fw-rocket-toggle${rocketEnabled ? " is-active" : ""}`}
                      type="button"
                      aria-label={rocketEnabled ? "Turn rocket mode off" : "Turn rocket mode on"}
                      aria-pressed={rocketEnabled}
                      title="Switch the same slider to super-rocket thrust; your regular throttle is restored when off."
                      onClick={toggleRocketMode}
                    >
                      <Rocket size={12} strokeWidth={2.2} />
                      <span>ROCKET</span>
                    </button>
                  </div>
                  <label className="fw-throttle-title" htmlFor="fw-reversible-throttle">THROTTLE</label>
                  <output className="fw-throttle-value">{thrustText}</output>
                  <div className="fw-throttle-control">
                    <div className="fw-throttle-markers" aria-hidden="true">
                      <span>FWD</span><span>N</span><span>REV</span>
                    </div>
                    <input
                      id="fw-reversible-throttle"
                      aria-label="Forward-neutral-reverse throttle"
                      aria-valuetext={thrustText}
                      className="fw-throttle-range"
                      type="range"
                      min="-100"
                      max="100"
                      step="1"
                      value={values.thrust}
                      onChange={event => changeThrust(Number(event.currentTarget.value))}
                    />
                  </div>
                </div>
                <div className="fw-axis-legend">
                  {axisHints.map(axis => (
                    <div className="fw-axis-line" key={axis.key}>
                      <span>{axis.key}</span><b>{axis.text}</b>
                    </div>
                  ))}
                  <div className="fw-axis-caption">7 / 9 CLIMB-TURN · 1 / 3 DESCEND-TURN · 5 CENTER · 0 BRAKE</div>
                </div>
              </div>
                </section>

                <section className="fw-flight-card" aria-label="Flight settings">
              <div className="fw-section-heading">
                <span className="fw-section-index">02</span>
                <span>FLIGHT FEEL</span>
                <button
                  className="fw-tuning-trigger"
                  type="button"
                  aria-expanded={tuningOpen}
                  onClick={() => setTuningOpen(value => !value)}
                >
                  <SlidersHorizontal size={13} /> Tune <ChevronDown className={tuningOpen ? "is-rotated" : ""} size={13} />
                </button>
              </div>
              <div className="fw-flight-mode-strip" role="group" aria-label="Flight mode">
                {flightModes.map(mode => {
                  const selected = mode.id === activeFlightMode;
                  const ModeIcon = mode.Icon;
                  return (
                    <button
                      className={`fw-flight-mode-button${selected ? ` is-active is-${mode.id}` : ""}${mode.available ? "" : " is-future"}`}
                      type="button"
                      key={mode.id}
                      title={mode.title}
                      aria-label={mode.title}
                      aria-pressed={mode.available ? selected : undefined}
                      disabled={!mode.available}
                      onClick={() => {
                        if (mode.available && (mode.id === "easy" || mode.id === "buggy")) {
                          selectFlightMode(mode.id);
                        }
                      }}
                    >
                      <ModeIcon size={15} strokeWidth={2.1} />
                      <span>{mode.label}</span>
                    </button>
                  );
                })}
              </div>
              <div className="fw-flight-mode-status">
                {activeFlightMode === "easy"
                   ? "STABLE STEERING · OPTIONAL WIND DRIFT · LEVEL VIEW"
                  : "EXPERIMENTAL · ORIGINAL FLIGHT MODEL"}
              </div>
              <div className="fw-live-sliders">
                {sliderData.map(item => renderSlider(item, true))}
              </div>
              <div className="fw-flight-footer">
                <div className="fw-camera-control" role="group" aria-label="Camera mode">
                  <span className="fw-control-caption"><Compass size={12} /> VIEW</span>
                  {(["chase", "ride"] as const).map(mode => (
                    <button
                      className={`fw-mode-button${activeCamera === mode ? " is-active" : ""}`}
                      type="button"
                      key={mode}
                      aria-pressed={activeCamera === mode}
                      onClick={() => selectCamera(mode)}
                    >
                      {mode}
                    </button>
                  ))}
                </div>
                <div className="fw-transport">
                  <button
                    className={`fw-transport-button fw-pause-button${paused ? " is-paused" : ""}`}
                    type="button"
                    aria-label={paused ? "Resume flight" : "Pause flight"}
                    onClick={togglePause}
                  >
                    {paused ? <Play size={14} /> : <Pause size={14} />}
                    {paused ? "Resume" : "Pause"}
                  </button>
                  <button
                    className="fw-transport-button fw-reset-button"
                    type="button"
                    aria-label="Reset flight"
                    onClick={resetFlight}
                  >
                    <RotateCcw size={14} /> Reset
                  </button>
                </div>
              </div>
                </section>
                <section className="fw-inspection-card" aria-label="Magnetic field">
                  <div className="fw-section-heading">
                    <span className="fw-section-index">03</span>
                    <span>FIELD</span>
                  </div>
                  {activeMagnetEnabled && (
                    <label className="fw-inspection-slider">
                      <span>Magnetic pull</span>
                      <input
                        className="fw-range"
                        type="range"
                        min="0"
                        max="100"
                        step="1"
                        value={activeMagnetStrength}
                        onChange={event => changeMagnetStrength(Number(event.currentTarget.value))}
                        aria-label="Magnetic attraction strength"
                      />
                      <output>{activeMagnetStrength}%</output>
                    </label>
                  )}
                </section>
              </div>

              {tuningOpen && (
                <section className="fw-tuning-panel" aria-label="Flight tuning">
              <div className="fw-tuning-heading">
                <div>
                  <span className="fw-section-index">03</span>
                  <strong>Fine-tune the atmosphere</strong>
                </div>
                <span>3 ACTIVE <i /> 7 RESERVED</span>
              </div>
              <div className="fw-tuning-slots">
                {Array.from({ length: 7 }, (_, index) => (
                  <div className="fw-slider-row fw-slider-disabled" key={`reserved-${index}`}>
                    <span className="fw-slider-label">Reserved</span>
                    <input className="fw-range" type="range" min="0" max="100" value="0" disabled aria-label={`Reserved tuning slot ${index + 1}`} readOnly />
                    <span className="fw-reserved-tag">LOCKED</span>
                  </div>
                ))}
              </div>
                </section>
              )}
            </div>

            <section className="fw-keyboard-section" aria-label="QWERTY flight keyboard">
            <div className="fw-keyboard-heading">
              <div className="fw-section-heading">
                <span className="fw-section-index">04</span>
                <span>KEYBOARD</span>
              </div>
              <span className="fw-keyboard-hint">Click, tap, or focus a key and press Enter</span>
            </div>
            <div className="fw-keyboard-frame" ref={keyboardFrame}>
              <Keyboard {...keyboardOptions} />
            </div>
            <div className="fw-keymap-card">
              <div className="fw-keymap-heading">
                <span>QUICK KEY PULSES</span>
                <span>QWERTY</span>
              </div>
              <div className="fw-keymap-readouts" aria-label="Live flight readings">
                <div>
                  <span>{telemetry?.altitudeReference === "MSL" ? "ALTITUDE MSL" : "SIM ALTITUDE"}</span>
                  <strong>{telemetry ? telemetry.altitude.toFixed(1) : "—"}<small>m</small></strong>
                </div>
                <div><span>AIRSPEED</span><strong>{telemetry ? telemetry.airspeed.toFixed(1) : "—"}<small>m/s</small></strong></div>
                <div><span>WIND</span><strong>{telemetry ? telemetry.windSpeed.toFixed(1) : "—"}<small>m/s</small></strong></div>
              </div>
              <div className="fw-keymap-grid">
                <div><kbd>W / S</kbd><span>Forward / reverse</span></div>
                <div><kbd>A / D</kbd><span>Left / right</span></div>
                <div><kbd>E / Q</kbd><span>Rise / descend</span></div>
              </div>
              <div className="fw-keymap-footer"><kbd>SPACE</kbd> Pause <b>·</b> <kbd>C</kbd> Chase / ride <b>·</b> <kbd>R</kbd> Reset</div>
            </div>
            </section>
          </div>

          <footer className="fw-footer">
            <span><Wind size={13} /> STEER THE AIR, NOT THE ROUTE</span>
            <span className="fw-footer-key">GRAHAM BELL <b>·</b> FLYING WORLD</span>
          </footer>
      </section>
    </aside>
  );
}

export default FlyingWorldControls;
