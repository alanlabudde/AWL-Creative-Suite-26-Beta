import type {
  MappingResult,
  PhonemeToken,
  PronunciationOptions,
  PronunciationSource,
  TextWordSpan,
} from "../core/types";
import { lookupCmuPronunciation } from "./cmuDictionary";
import { getPhoneme } from "./registry";
import { planWordSyllables } from "./syllablePlanner";

const WORDS: Record<string, string[]> = {
  A: ["AH"],
  AM: ["AE", "M"],
  AND: ["AE", "N", "D"],
  AUTOMATIC: ["AO", "T", "AH", "M", "AE", "T", "IH", "K"],
  BAT: ["B", "AE", "T"],
  EARS: ["IH", "R", "Z"],
  FAN: ["F", "AE", "N"],
  FOR: ["F", "AO", "R"],
  HELLO: ["HH", "AH", "L", "OW"],
  I: ["AY"],
  IS: ["IH", "Z"],
  LIGHT: ["L", "AY", "T"],
  MOUTH: ["M", "AW", "TH"],
  PAT: ["P", "AE", "T"],
  PEOPLE: ["P", "IY", "P", "AH", "L"],
  RIGHT: ["R", "AY", "T"],
  SAMMY: ["S", "AE", "M", "IY"],
  SHIP: ["SH", "IH", "P"],
  SING: ["S", "IH", "NG"],
  SIP: ["S", "IH", "P"],
  SOUND: ["S", "AW", "N", "D"],
  SPEECH: ["S", "P", "IY", "CH"],
  TEST: ["T", "EH", "S", "T"],
  THE: ["DH", "AH"],
  THIS: ["DH", "IH", "S"],
  TO: ["T", "UW"],
  VAN: ["V", "AE", "N"],
  WELCOME: ["W", "EH", "L", "K", "AH", "M"],
  YEARS: ["Y", "IH", "R", "Z"],
  YOU: ["Y", "UW"],
};

const MULTI_LETTER_RULES: Array<[RegExp, string[]]> = [
  [/^sh/i, ["SH"]],
  [/^ch/i, ["CH"]],
  [/^th/i, ["TH"]],
  [/^ng/i, ["NG"]],
  [/^ph/i, ["F"]],
  [/^wh/i, ["W"]],
  [/^ck/i, ["K"]],
  [/^qu/i, ["K", "W"]],
  [/^ee/i, ["IY"]],
  [/^ea/i, ["IY"]],
  [/^oo/i, ["UW"]],
  [/^ai/i, ["EY"]],
  [/^ay/i, ["EY"]],
  [/^oi/i, ["OY"]],
  [/^oy/i, ["OY"]],
  [/^ou/i, ["AW"]],
  [/^ow/i, ["AW"]],
];

const SINGLE_LETTER_RULES: Record<string, string[]> = {
  a: ["AE"],
  b: ["B"],
  c: ["K"],
  d: ["D"],
  e: ["EH"],
  f: ["F"],
  g: ["G"],
  h: ["HH"],
  i: ["IH"],
  j: ["JH"],
  k: ["K"],
  l: ["L"],
  m: ["M"],
  n: ["N"],
  o: ["AA"],
  p: ["P"],
  q: ["K", "W"],
  r: ["R"],
  s: ["S"],
  t: ["T"],
  u: ["AH"],
  v: ["V"],
  w: ["W"],
  x: ["K", "S"],
  y: ["Y"],
  z: ["Z"],
};

function fallbackWord(word: string): string[] {
  const phonemes: string[] = [];
  let rest = word.toLowerCase();

  while (rest.length > 0) {
    const matchedRule = MULTI_LETTER_RULES
      .map((rule) => ({ rule, match: rest.match(rule[0]) }))
      .find((entry) => entry.match !== null);
    if (matchedRule?.match) {
      const { rule, match } = matchedRule;
      phonemes.push(...rule[1]);
      rest = rest.slice(match[0].length);
      continue;
    }

    const letter = rest[0];
    const next = rest[1] ?? "";
    if (letter === "c" && /[eiy]/.test(next)) {
      phonemes.push("S");
    } else if (letter === "g" && /[eiy]/.test(next)) {
      phonemes.push("JH");
    } else if (letter === "y" && rest.length === 1) {
      phonemes.push("IY");
    } else if (SINGLE_LETTER_RULES[letter]) {
      phonemes.push(...SINGLE_LETTER_RULES[letter]);
    }
    rest = rest.slice(1);
  }

  return phonemes;
}

function tokenFor(id: string, durationMs?: number): PhonemeToken {
  const definition = getPhoneme(id);
  if (!definition) throw new Error(`Unknown phoneme: ${id}`);
  return {
    id: definition.id,
    durationMs: durationMs ?? definition.defaultDurationMs,
    sustainable: definition.sustainable,
  };
}

function makeResult(
  ids: string[],
  warnings: string[],
  plannedTokens?: PhonemeToken[],
  sourceCounts?: Partial<Record<PronunciationSource, number>>,
  wordSpans?: TextWordSpan[],
): MappingResult {
  const tokens = plannedTokens ?? ids.map((id) => tokenFor(id, id === "PAU" ? 110 : undefined));
  return { tokens, phoneticText: ids.join(" "), warnings, sourceCounts, wordSpans };
}

export const DEFAULT_PRONUNCIATION_OPTIONS: PronunciationOptions = {
  useSammyWordList: true,
  useCompactCmu: true,
  useFullCmu: false,
};

export function mapEnglishText(
  text: string,
  options: PronunciationOptions = DEFAULT_PRONUNCIATION_OPTIONS,
): MappingResult {
  const tokens: PhonemeToken[] = [];
  const warnings: string[] = [];
  const sourceCounts: Partial<Record<PronunciationSource, number>> = {};
  const wordSpans: TextWordSpan[] = [];
  const pieces = Array.from(text.matchAll(/[A-Za-z']+|[.,!?;:]/g));
  let wordIndex = 0;

  for (const match of pieces) {
    const piece = match[0];
    const start = match.index ?? 0;
    if (/^[.,!?;:]$/.test(piece)) {
      if (tokens.at(-1)?.id !== "PAU") tokens.push(tokenFor("PAU", 110));
      continue;
    }

    const word = piece.replace(/^'+|'+$/g, "").toUpperCase();
    if (!word) continue;
    const local = options.useSammyWordList ? WORDS[word] : undefined;
    const cmu = local
      ? undefined
      : lookupCmuPronunciation(word, options);
    const mapped = local ?? cmu?.phonemeIds ?? fallbackWord(word);
    if (mapped.length === 0) {
      warnings.push(`Could not map “${piece}” to speech sounds.`);
      continue;
    }
    const source: PronunciationSource = local
      ? "SAMMY word list"
      : cmu?.source ?? "Spelling rules";
    sourceCounts[source] = (sourceCounts[source] ?? 0) + 1;
    tokens.push(...planWordSyllables(word, mapped, wordIndex, cmu?.stressByPhone));
    wordSpans.push({ wordIndex, start, end: start + piece.length, word: piece });
    wordIndex++;
  }

  if (tokens.at(-1)?.id === "PAU") tokens.pop();
  const ids = tokens.map((token) => token.id);
  return makeResult(ids, warnings, tokens, sourceCounts, wordSpans);
}

export function parsePhonemeText(text: string): MappingResult {
  const warnings: string[] = [];
  const ids: string[] = [];

  for (const rawToken of text.toUpperCase().match(/[A-Z]+|[.,!?;:]/g) ?? []) {
    if (/^[.,!?;:]$/.test(rawToken)) {
      if (ids.at(-1) !== "PAU") ids.push("PAU");
      continue;
    }

    if (getPhoneme(rawToken)) {
      ids.push(rawToken);
    } else {
      warnings.push(`Unknown phoneme “${rawToken}”.`);
    }
  }

  if (ids.at(-1) === "PAU") ids.pop();
  return makeResult(ids, warnings);
}
