import type { CollatzFieldParams } from "@/lib/collatz-field";

export type HolographicWorkerConfig = {
  width: number;
  height: number;
  tileRules: Array<{
    growth: number;
    starvation: number;
    conflict: number;
    activity: number;
    cooldown: number;
  }>;
  ecologyParams: Record<string, number>;
  distribution: number[];
  boundaryMutationEnabled: boolean;
  sealedAnomalyEnabled: boolean;
  globalTakeoverEnabled: boolean;
  tileActivityEnabled: boolean;
  leniaishEnabled: boolean;
  leniaishParams: Record<string, number>;
  collatzEnabled: boolean;
  collatzParams: CollatzFieldParams;
};

export type HolographicWorkerBuffers = {
  grid: Uint8Array;
  activity: Uint8Array;
  phase: Float32Array;
  flowMask: Uint8Array;
  macroField: Float32Array;
  leniaField: Float32Array;
};

export type HolographicWorkerMessage =
  | {
      type: "init" | "reset";
      seed: number;
      config: HolographicWorkerConfig;
      buffers: HolographicWorkerBuffers;
      playing: boolean;
      speed: number;
    }
  | {
      type: "configure";
      config: HolographicWorkerConfig;
    }
  | {
      type: "set-running";
      playing: boolean;
      speed: number;
    }
  | {
      type: "step";
    }
  | {
      type: "set-activity";
      enabled: boolean;
      seed: number;
    }
  | {
      type: "reseed-lenia";
    }
  | {
      type: "recycle";
      buffers: HolographicWorkerBuffers;
    };

export type HolographicWorkerState = {
  type: "state";
  generation: number;
  activeCount: number;
  criticalTileCount: number;
  buffers: HolographicWorkerBuffers;
};