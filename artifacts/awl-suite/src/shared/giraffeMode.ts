/**
 * Shared, opt-in interaction budget for draft rendering.
 *
 * Three-line adoption sketch:
 *   const giraffe = useGiraffeMode("my-app");
 *   onPointerMove={() => giraffe.ping()}
 *   renderWithBudget(giraffe.budget)
 *
 * This module does not start renderers or require WebGL. Apps decide which
 * budget fields they can use and keep their existing renderer as a fallback.
 */
import { useSyncExternalStore } from "react";

export type GiraffeTier = "full" | "balanced" | "turbo";
export type GiraffeState = "INTERACTING" | "SETTLING" | "SETTLED";

export interface GiraffeBudget {
  renderScale: number;
  useCssSnapshot: boolean;
  raymarchSteps: number;
  useSingleSourcePreview: boolean;
  allowSliceBake: boolean;
  maxSegments: number;
  simplifyBrush: boolean;
  iterationScale: number;
  instanceCap: number;
  physicsSubsteps: number;
  recursionCap: number;
}

export interface GiraffeSnapshot {
  tier: GiraffeTier;
  state: GiraffeState;
  budget: GiraffeBudget;
}

const STORAGE_KEY = "awl_giraffe_tier";
const SETTLE_DELAY_MS = 150;
const SETTLING_PHASE_MS = 45;
const FPS_WINDOW_MS = 1_000;
const FPS_SAMPLE_LIMIT = 36;
const MIN_FPS_SAMPLES = 8;
const FPS_THRESHOLD = 45;
const RENDER_SCALE_STEPS = [1, 0.85, 0.7, 0.55] as const;

const TIER_BUDGETS: Record<GiraffeTier, Omit<GiraffeBudget, "renderScale"> & { renderScale: number }> = {
  full: {
    renderScale: 1,
    useCssSnapshot: false,
    raymarchSteps: 160,
    useSingleSourcePreview: false,
    allowSliceBake: true,
    maxSegments: 120_000,
    simplifyBrush: false,
    iterationScale: 1,
    instanceCap: 50_000,
    physicsSubsteps: 4,
    recursionCap: 16,
  },
  balanced: {
    renderScale: 0.8,
    useCssSnapshot: true,
    raymarchSteps: 96,
    useSingleSourcePreview: true,
    allowSliceBake: false,
    maxSegments: 40_000,
    simplifyBrush: true,
    iterationScale: 0.7,
    instanceCap: 16_000,
    physicsSubsteps: 2,
    recursionCap: 12,
  },
  turbo: {
    renderScale: 0.55,
    useCssSnapshot: true,
    raymarchSteps: 48,
    useSingleSourcePreview: true,
    allowSliceBake: false,
    maxSegments: 12_000,
    simplifyBrush: true,
    iterationScale: 0.4,
    instanceCap: 5_000,
    physicsSubsteps: 1,
    recursionCap: 8,
  },
};

const TIER_ORDER: readonly GiraffeTier[] = ["full", "balanced", "turbo"];
const SERVER_SNAPSHOT: GiraffeSnapshot = {
  tier: "balanced",
  state: "SETTLED",
  budget: { ...TIER_BUDGETS.balanced },
};

function isGiraffeTier(value: unknown): value is GiraffeTier {
  return value === "full" || value === "balanced" || value === "turbo";
}

function readStoredTier(): GiraffeTier {
  if (typeof window === "undefined") return "balanced";
  try {
    const stored = window.localStorage.getItem(STORAGE_KEY);
    return isGiraffeTier(stored) ? stored : "balanced";
  } catch {
    return "balanced";
  }
}

type FrameSample = { dtMs: number; at: number };
type SettleCallback = () => void;

class GiraffeModeController {
  private tier: GiraffeTier = readStoredTier();
  private state: GiraffeState = "SETTLED";
  private settleTimer: ReturnType<typeof setTimeout> | null = null;
  private phaseTimer: ReturnType<typeof setTimeout> | null = null;
  private samples: FrameSample[] = [];
  private renderScaleStep = 0;
  private listeners = new Set<() => void>();
  private settleCallbacks = new Set<SettleCallback>();
  private appTierOverrides = new Map<string, GiraffeTier>();
  private snapshotCache = new Map<string, GiraffeSnapshot>();
  private storageListenerAttached = false;

  constructor() {
    if (typeof window !== "undefined") this.attachStorageListener();
  }

  getSnapshot = (appId?: string): GiraffeSnapshot => {
    const key = appId ?? "";
    const cached = this.snapshotCache.get(key);
    if (cached) return cached;
    return this.createSnapshot(appId);
  };

  getServerSnapshot = (): GiraffeSnapshot => SERVER_SNAPSHOT;

  subscribe = (listener: () => void): (() => void) => {
    this.listeners.add(listener);
    return () => this.listeners.delete(listener);
  };

  getTier = (appId?: string): GiraffeTier =>
    (appId ? this.appTierOverrides.get(appId) : undefined) ?? this.tier;

  getBudget = (appId?: string): GiraffeBudget => this.getSnapshot(appId).budget;

  setTier = (tier: GiraffeTier, appId?: string): void => {
    if (appId) {
      if (this.appTierOverrides.get(appId) === tier) return;
      this.appTierOverrides.set(appId, tier);
    } else {
      if (this.tier === tier) return;
      this.tier = tier;
      this.persistTier();
    }
    this.samples = [];
    this.renderScaleStep = 0;
    this.publish();
  };

  clearAppTierOverride = (appId: string): void => {
    if (!this.appTierOverrides.delete(appId)) return;
    this.publish();
  };

  cycleTier = (appId?: string): GiraffeTier => {
    const current = this.getTier(appId);
    const next = TIER_ORDER[(TIER_ORDER.indexOf(current) + 1) % TIER_ORDER.length];
    this.setTier(next, appId);
    return next;
  };

  ping = (): void => {
    if (this.state !== "INTERACTING") {
      this.state = "INTERACTING";
      this.samples = [];
      this.renderScaleStep = 0;
      this.clearTimers();
      this.publish();
    } else {
      this.clearTimers();
    }
    this.settleTimer = setTimeout(() => {
      this.state = "SETTLING";
      this.publish();
      this.phaseTimer = setTimeout(() => this.finishSettling(), SETTLING_PHASE_MS);
    }, Math.max(0, SETTLE_DELAY_MS - SETTLING_PHASE_MS));
  };

  recordFrame = (dtMs: number, appId?: string): void => {
    if (this.state !== "INTERACTING" || !Number.isFinite(dtMs) || dtMs <= 0) return;
    if (this.getTier(appId) === "full") return;

    const now = typeof performance !== "undefined" ? performance.now() : Date.now();
    this.samples.push({ dtMs, at: now });
    while (this.samples.length > FPS_SAMPLE_LIMIT || now - this.samples[0].at > FPS_WINDOW_MS) {
      this.samples.shift();
    }
    if (this.samples.length < MIN_FPS_SAMPLES) return;

    const elapsed = this.samples.reduce((total, sample) => total + sample.dtMs, 0);
    const fps = elapsed > 0 ? (this.samples.length * 1000) / elapsed : Infinity;
    if (fps < FPS_THRESHOLD && this.renderScaleStep < RENDER_SCALE_STEPS.length - 1) {
      this.renderScaleStep += 1;
      this.publish();
    }
  };

  onSettle = (callback: SettleCallback): (() => void) => {
    this.settleCallbacks.add(callback);
    return () => this.settleCallbacks.delete(callback);
  };

  private finishSettling(): void {
    this.phaseTimer = null;
    if (this.state !== "SETTLING") return;
    this.state = "SETTLED";
    this.samples = [];
    this.renderScaleStep = 0;
    this.publish();
    for (const callback of [...this.settleCallbacks]) {
      try {
        callback();
      } catch (error) {
        console.error("Giraffe Mode settle callback failed:", error);
      }
    }
  }

  private createSnapshot(appId?: string): GiraffeSnapshot {
    const tier = this.getTier(appId);
    const base = TIER_BUDGETS[tier];
    const scale = RENDER_SCALE_STEPS[this.renderScaleStep] ?? 1;
    const snapshot: GiraffeSnapshot = {
      tier,
      state: this.state,
      budget: {
        ...base,
        renderScale: base.renderScale * (this.state === "INTERACTING" ? scale : 1),
      },
    };
    this.snapshotCache.set(appId ?? "", snapshot);
    return snapshot;
  }

  private publish(): void {
    this.snapshotCache.clear();
    for (const listener of this.listeners) listener();
  }

  private clearTimers(): void {
    if (this.settleTimer) clearTimeout(this.settleTimer);
    if (this.phaseTimer) clearTimeout(this.phaseTimer);
    this.settleTimer = null;
    this.phaseTimer = null;
  }

  private persistTier(): void {
    if (typeof window === "undefined") return;
    try {
      window.localStorage.setItem(STORAGE_KEY, this.tier);
    } catch {
      // Giraffe Mode remains usable for this tab when storage is unavailable.
    }
  }

  private attachStorageListener(): void {
    if (this.storageListenerAttached || typeof window === "undefined") return;
    this.storageListenerAttached = true;
    window.addEventListener("storage", (event) => {
      if (event.key !== STORAGE_KEY) return;
      this.tier = isGiraffeTier(event.newValue) ? event.newValue : "balanced";
      this.publish();
    });
  }
}

export const giraffeMode = new GiraffeModeController();

/**
 * Subscribe React to the shared controller. Optional `appId` enables a local
 * tier override without changing the suite-wide persisted tier.
 */
export function useGiraffeMode(appId?: string): GiraffeSnapshot & {
  ping: () => void;
  recordFrame: (dtMs: number) => void;
  setTier: (tier: GiraffeTier) => void;
  cycleTier: () => GiraffeTier;
  onSettle: (callback: SettleCallback) => () => void;
} {
  const snapshot = useSyncExternalStore(
    giraffeMode.subscribe,
    () => giraffeMode.getSnapshot(appId),
    giraffeMode.getServerSnapshot,
  );

  return {
    ...snapshot,
    ping: giraffeMode.ping,
    recordFrame: (dtMs) => giraffeMode.recordFrame(dtMs, appId),
    setTier: (tier) => giraffeMode.setTier(tier, appId),
    cycleTier: () => giraffeMode.cycleTier(appId),
    onSettle: giraffeMode.onSettle,
  };
}
