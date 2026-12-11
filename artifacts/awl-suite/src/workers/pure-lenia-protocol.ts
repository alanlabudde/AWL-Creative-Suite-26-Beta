import type { PureLeniaParams, PureLeniaSeedProfile } from "@/lib/pure-lenia";

export type PureLeniaWorkerConfig = {
  width: number;
  height: number;
  params: PureLeniaParams;
  seedProfile: PureLeniaSeedProfile;
};

export type PureLeniaWorkerMessage =
  | {
      type: "init" | "reset";
      seed: number;
      config: PureLeniaWorkerConfig;
      playing: boolean;
      speed: number;
      initialField?: Float32Array;
    }
  | {
      type: "configure";
      config: PureLeniaWorkerConfig;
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
      type: "recycle";
      field: Float32Array;
      potential: Float32Array;
      growth: Float32Array;
    };

export type PureLeniaWorkerState = {
  type: "state";
  generation: number;
  steps: number;
  mean: number;
  peak: number;
  field: Float32Array;
  potential: Float32Array;
  growth: Float32Array;
};