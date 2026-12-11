import type { PhonemeToken } from "../core/types";
import { getPhoneme } from "../phonemes/registry";

const FUNCTION_WORDS = new Set([
  "a", "an", "the", "to", "of", "in", "on", "and", "or", "is", "was",
]);

/**
 * Apply restrained default English prosody to word-planned tokens.
 * Manual ARPABET input without word metadata is left unchanged.
 */
export function applyConversationalExpression(
  tokens: PhonemeToken[],
  primaryNucleusByWordIndex: ReadonlyMap<number, number> = new Map(),
): PhonemeToken[] {
  const groups = new Map<number, number[]>();
  for (let index = 0; index < tokens.length; index++) {
    const wordIndex = tokens[index].wordIndex;
    if (wordIndex === undefined) continue;
    const group = groups.get(wordIndex) ?? [];
    group.push(index);
    groups.set(wordIndex, group);
  }

  const result = tokens.map((token) => ({ ...token }));
  for (const indices of groups.values()) {
    const word = (result[indices[0]]?.word ?? "").toLowerCase();
    const isFunctionWord = FUNCTION_WORDS.has(word);
    const nuclei = indices.filter((index) => {
      const category = getPhoneme(result[index].id)?.category;
      return category === "vowel" || category === "diphthong";
    });
    const wordIndex = result[indices[0]]?.wordIndex;
    const primaryNucleus = wordIndex === undefined
      ? 0
      : primaryNucleusByWordIndex.get(wordIndex) ?? 0;

    for (const index of indices) {
      const token = result[index];
      const definition = getPhoneme(token.id);
      if (!definition || definition.category === "pause") continue;

      if (isFunctionWord) {
        token.durationMs *= definition.category === "vowel" || definition.category === "diphthong"
          ? 0.82
          : 0.92;
        if (definition.category === "vowel" || definition.category === "diphthong") {
          token.stress = 0;
        }
      } else if (definition.category === "vowel" || definition.category === "diphthong") {
        const nucleusPosition = nuclei.indexOf(index);
        token.durationMs *= nucleusPosition === primaryNucleus ? 1.16 : 1.04;
        token.stress = nucleusPosition === primaryNucleus ? 1.45 : 0.4;
      }
    }
  }
  return result;
}
