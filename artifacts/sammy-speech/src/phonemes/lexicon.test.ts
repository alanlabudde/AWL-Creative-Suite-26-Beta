import assert from "node:assert/strict";
import test from "node:test";
import { mapEnglishText } from "./lexicon";

test("uses the compact CMU dictionary for common irregular spellings", () => {
  const result = mapEnglishText("through", {
    useSammyWordList: false,
    useCompactCmu: true,
    useFullCmu: false,
  });

  assert.equal(result.phoneticText, "TH R UW");
  assert.equal(result.sourceCounts?.["Compact CMU"], 1);
  assert.ok(result.tokens.some((token) => token.id === "UW" && (token.stress ?? 0) > 1));
});

test("uses SAMMY corrections before both CMU dictionaries", () => {
  const result = mapEnglishText("light", {
    useSammyWordList: true,
    useCompactCmu: true,
    useFullCmu: true,
    fullCmuDictionary: { light: "L IH1 T" },
  });

  assert.equal(result.phoneticText, "L AY T");
  assert.equal(result.sourceCounts?.["SAMMY word list"], 1);
});

test("compact CMU takes priority and full CMU fills words outside the subset", () => {
  const compactWins = mapEnglishText("light", {
    useSammyWordList: false,
    useCompactCmu: true,
    useFullCmu: true,
    fullCmuDictionary: { light: "L IH1 T" },
  });
  assert.equal(compactWins.phoneticText, "L AY T");
  assert.equal(compactWins.sourceCounts?.["Compact CMU"], 1);

  const fullFillsGap = mapEnglishText("quizzical", {
    useSammyWordList: false,
    useCompactCmu: true,
    useFullCmu: true,
    fullCmuDictionary: { quizzical: "K W IH1 Z IH0 K AH0 L" },
  });
  assert.equal(fullFillsGap.phoneticText, "K W IH Z IH K AH L");
  assert.equal(fullFillsGap.sourceCounts?.["Full CMU"], 1);
});

test("reports spelling fallback as a source when no selected dictionary has the word", () => {
  const result = mapEnglishText("qzj", {
    useSammyWordList: false,
    useCompactCmu: false,
    useFullCmu: false,
  });

  assert.equal(result.sourceCounts?.["Spelling rules"], 1);
});
