import type { VoiceParameters } from "./types";
import { DEFAULT_VOICE_PARAMETERS } from "./types";

export interface VoicePreset {
  id: string;
  name: string;
  parameters: VoiceParameters;
}

function makePreset(
  id: string,
  name: string,
  changes: Partial<VoiceParameters>,
): VoicePreset {
  return {
    id,
    name,
    parameters: { ...DEFAULT_VOICE_PARAMETERS, ...changes },
  };
}

export const VOICE_PRESETS: VoicePreset[] = [
  makePreset("sammy", "SAMᵉ", { pitch: 72, speed: 0.55, mouth: 1.05, rasp: 0.08 }),
  makePreset("colonel", "Colonel", { pitch: 92, throat: 1.12, rasp: 0.12 }),
  makePreset("elf", "Elf", { pitch: 220, mouth: 1.18, throat: 1.04 }),
  makePreset("giant", "Giant", { pitch: 74, mouth: 0.82, throat: 0.82, rasp: 0.16 }),
  makePreset("alien", "Alien", { pitch: 148, mouth: 1.28, throat: 1.25, rasp: 0.22, crush: 0.12 }),
  makePreset("whisper", "Whisper", { pitch: 115, rasp: 0.72, mouth: 0.96 }),
];
