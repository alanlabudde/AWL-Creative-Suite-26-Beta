import { DEFAULT_VOICE_PARAMETERS, type PronunciationOptions, type SammyEngineBridge } from "./types";
import { mapEnglishText, parsePhonemeText } from "../phonemes/lexicon";
import { DEFAULT_SAMPLE_RATE, renderTokens } from "../dsp/formantSynth";

export const sammyEngine: SammyEngineBridge = {
  mapText: (text: string, options?: PronunciationOptions) => mapEnglishText(text, options),
  parsePhonemes: parsePhonemeText,
  render: (tokens, params = {}, pitchRamp) =>
    renderTokens(tokens, { ...DEFAULT_VOICE_PARAMETERS, ...params }, DEFAULT_SAMPLE_RATE, pitchRamp),
};
