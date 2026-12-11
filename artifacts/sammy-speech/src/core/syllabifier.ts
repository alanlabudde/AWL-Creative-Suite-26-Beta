import { getPhoneme } from "../phonemes/registry";
import type { PhonemeToken } from "./types";

// Pronunciation-based English onsets, not spelling hyphenation. /s/+stop
// clusters deliberately remain legal even though simple sonority rejects them.
const ONSETS = new Set([
  "P L", "P R", "B L", "B R", "T R", "D R", "K L", "K R", "K W",
  "G L", "G R", "G W", "F L", "F R", "TH R", "SH R", "S L", "S M",
  "S N", "S P", "S T", "S K", "S W", "S F", "T W", "D W", "TH W",
  "S P L", "S P R", "S T R", "S K L", "S K R", "S K W",
  "P Y", "B Y", "K Y", "G Y", "F Y", "V Y", "M Y", "H Y", "HH Y",
]);

export interface SyllablePhones {
  startPhone: number;
  endPhone: number;
  nucleusPhone: number | null;
  wordIndex: number;
  source: "rules";
}

export function isVowelPhone(id: string): boolean {
  const category = getPhoneme(id)?.category;
  return category === "vowel" || category === "diphthong";
}

export function legalOnset(ids: string[]): boolean {
  if (!ids.length) return true;
  if (ids.length === 1) return ids[0] !== "NG" && ids[0] !== "PAU" && !isVowelPhone(ids[0]);
  return ONSETS.has(ids.join(" "));
}

/** Never changes pronunciations; groups only within a word and between pauses. */
export function syllabifyPhones(tokens: PhonemeToken[]): SyllablePhones[] {
  const result: SyllablePhones[] = [];
  let start = 0;
  while (start < tokens.length) {
    if (tokens[start].id === "PAU") { start++; continue; }
    const wordIndex = tokens[start].wordIndex ?? start;
    let end = start + 1;
    while (end < tokens.length && tokens[end].id !== "PAU"
      && tokens[end].wordIndex === tokens[start].wordIndex && !tokens[end].wordStart) end++;
    const nuclei: number[] = [];
    for (let i = start; i < end; i++) if (isVowelPhone(tokens[i].id)) nuclei.push(i);
    if (!nuclei.length) {
      result.push({ startPhone: start, endPhone: end, nucleusPhone: null, wordIndex, source: "rules" });
    } else {
      let syllableStart = start;
      for (let i = 0; i < nuclei.length; i++) {
        let syllableEnd = end;
        if (i + 1 < nuclei.length) {
          const next = nuclei[i + 1];
          syllableEnd = next;
          for (let onset = nuclei[i] + 1; onset <= next; onset++) {
            if (legalOnset(tokens.slice(onset, next).map(t => t.id))) { syllableEnd = onset; break; }
          }
        }
        result.push({ startPhone: syllableStart, endPhone: syllableEnd, nucleusPhone: nuclei[i], wordIndex, source: "rules" });
        syllableStart = syllableEnd;
      }
    }
    start = end;
  }
  return result;
}
