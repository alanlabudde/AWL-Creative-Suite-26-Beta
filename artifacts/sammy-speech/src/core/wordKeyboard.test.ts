import assert from "node:assert/strict";
import test from "node:test";
import { renderWordPlaybackSegments } from "./wordKeyboard";
import type { PhonemeToken, RenderedAudio, VoiceParameters } from "./types";

const params: VoiceParameters = {
  pitch: 115,
  speed: 1,
  mouth: 1,
  throat: 1,
  rasp: 0,
  crush: 0,
  seed: 1984,
};

const token = (id: string, stress = 0, durationMs = 100): PhonemeToken => ({
  id,
  stress,
  durationMs,
  sustainable: ["AA", "AE", "EH", "IH", "IY", "AO", "OW"].includes(id),
});

function mockRenderer(tokens: PhonemeToken[]): RenderedAudio {
  return {
    samples: new Float32Array(tokens.length || 0),
    sampleRate: 44_100,
  };
}

test("splits a word around its primary stressed vowel for a held key", () => {
  const renderedParts: string[][] = [];
  const result = renderWordPlaybackSegments(
    [token("B"), token("AE", 1, 120), token("T")],
    params,
    (tokens) => {
      renderedParts.push(tokens.map(({ id }) => id));
      return mockRenderer(tokens);
    },
  );

  assert.deepEqual(renderedParts, [["B"], ["AE"], ["T"]]);
  assert.equal(result.heldPhone, "AE");
  assert.ok(result.sustainedVowel);
});

test("uses the strongest vowel when the word has no primary stress", () => {
  const result = renderWordPlaybackSegments(
    [token("DH"), token("AH", 0, 80)],
    params,
    mockRenderer,
  );

  assert.equal(result.heldPhone, "AH");
  assert.ok(result.sustainedVowel);
});

test("lets a diphthong finish its glide before sustaining its target vowel", () => {
  const renderedParts: string[][] = [];
  const result = renderWordPlaybackSegments(
    [token("L"), token("AY", 1, 160), token("T")],
    params,
    (tokens) => {
      renderedParts.push(tokens.map(({ id }) => id));
      return mockRenderer(tokens);
    },
  );

  assert.deepEqual(renderedParts, [["L", "AY"], ["IH"], ["T"]]);
  assert.equal(result.heldPhone, "IH");
});
