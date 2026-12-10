import { test } from "node:test";
import assert from "node:assert/strict";
import { matchSpeakers } from "./speaker-match.ts";

// Diarized labels get the person who was talking during their lines.

test("each label goes to the person talking over its lines", () => {
  const segs = [{ speaker: "A", start: 0 }, { speaker: "B", start: 5 }, { speaker: "A", start: 9 }, { speaker: "B", start: 14 }];
  const turns = [{ who: "host", a: 0.3, b: 4.8 }, { who: "guest", a: 5.2, b: 8.7 }, { who: "host", a: 9.1, b: 13.5 }, { who: "guest", a: 14, b: 20 }];
  assert.deepEqual([...matchSpeakers(segs, turns)].sort(), [["A", "host"], ["B", "guest"]]);
});

test("a clock a second or two off still matches", () => {
  const segs = [{ speaker: "A", start: 0 }, { speaker: "B", start: 10 }];
  const turns = [{ who: "host", a: 1.5, b: 11 }, { who: "guest", a: 11.5, b: 21 }];
  assert.deepEqual([...matchSpeakers(segs, turns)].sort(), [["A", "host"], ["B", "guest"]]);
});

test("no talking logged, or under a second, leaves the label unnamed", () => {
  assert.equal(matchSpeakers([{ speaker: "A", start: 0 }], []).size, 0);
  assert.equal(matchSpeakers([{ speaker: "A", start: 0 }, { speaker: "B", start: 30 }], [{ who: "x", a: 29.5, b: 30.2 }]).size, 0);
});
