import compactDictionary from "./data/cmu-compact.json";
import { getPhoneme } from "./registry";

export interface CmuPronunciation {
  phonemeIds: string[];
  stressByPhone: Array<number | null>;
}

export interface SelectedCmuPronunciation extends CmuPronunciation {
  source: "Compact CMU" | "Full CMU";
}

const PHONE_ALIASES: Readonly<Record<string, readonly string[]>> = {
  AX: ["AH"],
  AXR: ["ER"],
  DX: ["D"],
  EL: ["AH", "L"],
  EM: ["AH", "M"],
  EN: ["AH", "N"],
  NX: ["NG"],
  UX: ["UW"],
};

function parseCmuPronunciation(value: string): CmuPronunciation | undefined {
  const body = value.split(/\s+#/, 1)[0];
  const phonemeIds: string[] = [];
  const stressByPhone: Array<number | null> = [];

  for (const raw of body.trim().split(/\s+/)) {
    if (!raw) continue;
    const match = /^([A-Z]+)([012])?$/.exec(raw);
    if (!match) return undefined;

    const code = match[1];
    const stress = match[2] === undefined ? null : Number(match[2]);
    const aliases = PHONE_ALIASES[code] ?? [code];
    for (let index = 0; index < aliases.length; index++) {
      const id = aliases[index];
      if (!getPhoneme(id)) return undefined;
      phonemeIds.push(id);
      stressByPhone.push(index === aliases.length - 1 ? stress : null);
    }
  }

  return phonemeIds.length ? { phonemeIds, stressByPhone } : undefined;
}

export function lookupCmuPronunciation(
  word: string,
  options: {
    useCompactCmu: boolean;
    useFullCmu: boolean;
    fullCmuDictionary?: Record<string, string>;
  },
): SelectedCmuPronunciation | undefined {
  const normalized = word.toLowerCase();

  if (options.useCompactCmu) {
    const compact = compactDictionary[normalized as keyof typeof compactDictionary];
    if (compact) {
      const parsed = parseCmuPronunciation(compact);
      if (parsed) return { ...parsed, source: "Compact CMU" };
    }
  }

  if (options.useFullCmu && options.fullCmuDictionary) {
    const full = options.fullCmuDictionary[normalized];
    if (full) {
      const parsed = parseCmuPronunciation(full);
      if (parsed) return { ...parsed, source: "Full CMU" };
    }
  }

  return undefined;
}
