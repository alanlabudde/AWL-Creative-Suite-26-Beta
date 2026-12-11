import { renderTokens } from "../dsp/formantSynth";
import { renderWithKlattsch } from "./klattschRenderer";
import type { PhonemeToken, VoiceParameters } from "./types";

const scope = self as unknown as {
  onmessage: ((event: MessageEvent<{ id: number; engine: "klattsch" | "sammy"; tokens: PhonemeToken[]; parameters: VoiceParameters; musicalPitch?: boolean }>) => void) | null;
  postMessage: (message: unknown, transfer?: Transferable[]) => void;
};
scope.onmessage = ({ data }) => {
  try {
    const audio = data.engine === "klattsch"
      ? renderWithKlattsch(data.tokens, data.parameters, { musicalPitch: data.musicalPitch })
      : renderTokens(data.tokens, data.parameters);
    scope.postMessage({ id: data.id, audio }, [audio.samples.buffer as ArrayBuffer]);
  } catch (error) {
    scope.postMessage({ id: data.id, error: error instanceof Error ? error.message : "Speech rendering failed." });
  }
};
