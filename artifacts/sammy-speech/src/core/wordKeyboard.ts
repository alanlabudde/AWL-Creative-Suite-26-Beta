import { getPhoneme } from "../phonemes/registry";
import type { PhonemeToken, RenderedAudio, VoiceParameters } from "./types";

const DIPHTHONG_TAILS: Readonly<Record<string, string>> = {
  AY: "IH",
  AW: "UW",
  EY: "IY",
  OW: "UW",
  OY: "IH",
};

export interface WordPlaybackSegments {
  lead: RenderedAudio;
  sustainedVowel: RenderedAudio | null;
  tail: RenderedAudio;
  heldPhone: string | null;
}

export type WordSegmentRenderer = (
  tokens: PhonemeToken[],
  parameters: VoiceParameters,
) => RenderedAudio;

function isVowelToken(token: PhonemeToken): boolean {
  const category = getPhoneme(token.id)?.category;
  return category === "vowel" || category === "diphthong";
}

function chooseVowelIndex(tokens: PhonemeToken[]): number {
  const candidates = tokens
    .map((token, index) => ({ token, index }))
    .filter(({ token }) => isVowelToken(token));
  if (!candidates.length) return -1;

  const primary = candidates.filter(({ token }) => (token.stress ?? 0) >= 1);
  const pool = primary.length
    ? primary
    : candidates.filter(({ token }) => (token.stress ?? 0) > 0);
  const ranked = pool.length ? pool : candidates;
  return ranked.reduce((best, current) => {
    const bestScore = (best.token.stress ?? 0) * 1000 + best.token.durationMs;
    const currentScore = (current.token.stress ?? 0) * 1000 + current.token.durationMs;
    return currentScore > bestScore ? current : best;
  }).index;
}

export function renderWordPlaybackSegments(
  inputTokens: PhonemeToken[],
  parameters: VoiceParameters,
  render: WordSegmentRenderer,
  sustainedVowelMs = 1_800,
): WordPlaybackSegments {
  const tokens = inputTokens.map((token) => ({ ...token }));
  const vowelIndex = chooseVowelIndex(tokens);
  if (vowelIndex < 0) {
    return {
      lead: render(tokens, parameters),
      sustainedVowel: null,
      tail: render([], parameters),
      heldPhone: null,
    };
  }

  const nucleus = tokens[vowelIndex];
  const tailId = DIPHTHONG_TAILS[nucleus.id];
  if (tailId) {
    const leadTokens = tokens.slice(0, vowelIndex + 1);
    const lead = render(leadTokens, parameters);
    const vowel = render([{
      ...nucleus,
      id: tailId,
      wordStart: false,
      durationMs: sustainedVowelMs,
      sustainable: true,
    }], parameters);
    const tail = render(tokens.slice(vowelIndex + 1), parameters);
    return {
      lead,
      sustainedVowel: vowel,
      tail,
      heldPhone: tailId,
    };
  }

  const lead = render(tokens.slice(0, vowelIndex), parameters);
  const sustainedVowel = render([{
    ...nucleus,
    wordStart: false,
    durationMs: sustainedVowelMs,
    sustainable: true,
  }], parameters);
  const tail = render(tokens.slice(vowelIndex + 1), parameters);
  return { lead, sustainedVowel, tail, heldPhone: nucleus.id };
}
