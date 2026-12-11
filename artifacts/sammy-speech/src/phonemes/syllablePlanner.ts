import type { PhonemeToken } from "../core/types";
import { getPhoneme } from "./registry";
import { applyConversationalExpression } from "../expression/expressionEngine";

const PRIMARY_NUCLEUS_BY_WORD: Readonly<Record<string, number>> = {
  AUTOMATIC: 2,
  HELLO: 1,
  PEOPLE: 0,
  SAMMY: 0,
  WELCOME: 0,
};

/**
 * Groups a lexicon word's phonemes around their vowel nuclei, tags the word
 * boundary, and applies a restrained but audible default stress. This avoids
 * pretending that the lightweight spelling fallback is a full syllabifier.
 */
export function planWordSyllables(
  word: string,
  phonemeIds: string[],
  wordIndex: number,
  cmuStressByPhone?: Array<number | null>,
): PhonemeToken[] {
  const normalizedWord = word.toLowerCase();
  const tokens = phonemeIds.map((id, index) => {
    const definition = getPhoneme(id);
    if (!definition) throw new Error(`Unknown phoneme in syllable plan: ${id}`);
    return {
      id: definition.id,
      durationMs: definition.defaultDurationMs,
      sustainable: definition.sustainable,
      word: normalizedWord,
      wordIndex,
      wordStart: index === 0,
    };
  });
  const primaryNucleusIndex = PRIMARY_NUCLEUS_BY_WORD[word.toUpperCase()] ?? 0;
  const expressed = applyConversationalExpression(tokens, new Map([[wordIndex, primaryNucleusIndex]]));
  if (!cmuStressByPhone) return expressed;

  return expressed.map((token, index) => {
    const stress = cmuStressByPhone[index];
    if (stress === null || stress === undefined) return token;
    const baseDuration = tokens[index].durationMs;
    const durationFactor = stress === 1 ? 1.16 : stress === 2 ? 1.04 : 0.82;
    return {
      ...token,
      durationMs: baseDuration * durationFactor,
      stress: stress === 1 ? 1.45 : stress === 2 ? 0.4 : 0,
    };
  });
}
