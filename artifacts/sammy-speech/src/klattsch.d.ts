declare module "klattsch" {
  export interface KlattschTarget {
    F0?: number;
    voicing?: number;
    F1?: number;
    BW1?: number;
    A1?: number;
    F2?: number;
    BW2?: number;
    A2?: number;
    F3?: number;
    BW3?: number;
    A3?: number;
    gain?: number;
    vibratoDepth?: number;
    vibratoRate?: number;
    tremoloDepth?: number;
    tremoloRate?: number;
    aspiration?: number;
    tilt?: number;
    effort?: number;
  }

  export interface KlattschScheduleEvent {
    atMs: number;
    target: KlattschTarget;
    transitionMs: number;
  }

  export interface KlattschCompileResult {
    schedule: KlattschScheduleEvent[];
    totalMs: number;
    warnings: string[];
    phrases: {
      srcStart: number;
      srcEnd: number;
      tokenSrcStart: number;
      tStartMs: number;
      tEndMs: number;
      kind: string;
      phoneme: string | null;
    }[];
  }

  export function compileString(
    input: string,
    options?: {
      baseF0?: number;
      rate?: number;
      scale?: number;
      vibratoDepth?: number;
      vibratoRate?: number;
      tremoloDepth?: number;
      tremoloRate?: number;
      aspiration?: number;
      tilt?: number;
      effort?: number;
    },
  ): KlattschCompileResult;

  export class FormantSynth {
    constructor(options: {
      sampleRate: number;
      initialTarget?: KlattschTarget;
      schedule?: KlattschScheduleEvent[];
    });
    process(output: Float32Array): void;
  }

  export const PHONEME_KEYS: string[];
}
