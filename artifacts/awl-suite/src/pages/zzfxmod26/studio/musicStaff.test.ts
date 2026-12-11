import assert from "node:assert/strict";
import test from "node:test";
import { keyboardRangeLabel, microtonalKeyPosition, releaseSecondsToSlider, releaseSliderToSeconds, staffNote } from "./musicStaff";

test("staff notes place treble and bass pitches in their correct clefs", () => {
  assert.deepEqual(staffNote("E4"), { name: "E4", midi: 64, clef: "treble", y: 48 });
  assert.deepEqual(staffNote("C4"), { name: "C4", midi: 60, clef: "treble", y: 56 });
  assert.deepEqual(staffNote("G2"), { name: "G2", midi: 43, clef: "bass", y: 92 });
  assert.equal(staffNote("C#3")?.clef, "bass");
  assert.equal(staffNote("D4+0.5")?.midi, 62.5);
  assert.equal(staffNote("not-a-note"), null);
});

test("release slider has a precise low range and reaches the three-second maximum", () => {
  assert.equal(releaseSliderToSeconds(0), 0);
  assert.equal(releaseSliderToSeconds(1), 3);
  assert.ok(Math.abs(releaseSliderToSeconds(releaseSecondsToSlider(0.1)) - 0.1) < 0.002);
  assert.ok(releaseSliderToSeconds(0.5) < 1);
});

test("octave range label uses the currently transposed white-key endpoints", () => {
  assert.equal(keyboardRangeLabel(["C3", "D3", "B4"]), "C3–B4");
  assert.equal(keyboardRangeLabel([]), "");
});

test("aligned microtones use the same centers as their corresponding piano keys", () => {
  const white = ["C4", "D4", "E4", "F4", "G4", "A4", "B4", "C5"];
  const black = [{ note: "C#4", after: 0 }, { note: "D#4", after: 1 }, { note: "F#4", after: 3 }];
  assert.deepEqual(microtonalKeyPosition("C4", white, black), {
    leftPercent: 6.25, widthPercent: 12.5, row: "white",
  });
  assert.deepEqual(microtonalKeyPosition("C#4", white, black), {
    leftPercent: 12.5, widthPercent: 10.25, row: "black",
  });
  assert.equal(microtonalKeyPosition("G#4", white, black), null);
});
