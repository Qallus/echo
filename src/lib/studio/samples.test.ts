import test from "node:test";
import assert from "node:assert/strict";
import { midi, nearest } from "./samples.ts";
import { fromSaved, newRecordedLayer, starterBeat, toSaved, type RecordedLayer } from "./beat.ts";

test("note names and file names give the same pitch", () => {
  assert.equal(midi("C4"), 60);
  assert.equal(midi("A4"), 69);
  assert.equal(midi("D#3"), midi("Ds3"));
  assert.equal(midi("A#1"), midi("As1"));
});

test("a note plays the closest recording, retuned", () => {
  assert.deepEqual(nearest("piano", "C4"), { file: "C4", shift: 0 });
  assert.deepEqual(nearest("piano", "C#4"), { file: "C4", shift: 1 });
  assert.deepEqual(nearest("piano", "D4"), { file: "Ds4", shift: -1 });
  assert.deepEqual(nearest("piano", "E4"), { file: "Ds4", shift: 1 });
  // Far outside the recorded range still finds the edge recording.
  assert.equal(nearest("xylophone", "C2").file, "G4");
});

test("recorded layers save and reopen", () => {
  const b = starterBeat();
  b.layers.push(newRecordedLayer("violin", [{ step: 0, note: "G4", len: 16 }]));
  const back = fromSaved(JSON.parse(JSON.stringify(toSaved(b))));
  const v = back.layers[2] as RecordedLayer;
  assert.equal(v.kind, "recorded");
  assert.equal(v.instrument, "violin");
  assert.deepEqual(v.notes, [{ step: 0, note: "G4", len: 16 }]);
});
