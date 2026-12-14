import test from "node:test";
import assert from "node:assert/strict";
import { nameOf, STARTERS } from "./starters.ts";
import { fromSaved, layerCount, toSaved, totalSteps } from "./beat.ts";

test("MIDI numbers become note names", () => {
  assert.equal(nameOf(60), "C4");
  assert.equal(nameOf(61), "C#4");
  assert.equal(nameOf(34), "A#1");
});

test("every starter is a valid beat that saves and reopens unchanged", () => {
  for (const s of STARTERS) {
    const b = s.build();
    const steps = totalSteps(b);
    assert.ok(b.layers.length > 0, s.id);
    for (const l of b.layers) {
      assert.ok(layerCount(l) > 0, `${s.id} ${l.name} is empty`);
      if (l.kind === "melodic" || l.kind === "recorded") {
        for (const n of l.notes) {
          assert.ok(n.step >= 0 && n.step + n.len <= steps, `${s.id} ${l.name} note past the end`);
          const oct = Number(n.note.slice(-1));
          assert.ok(oct >= 1 && oct <= 5 || n.note === "C6", `${s.id} ${l.name} ${n.note} off the piano roll`);
        }
      } else if (l.kind === "drums") {
        for (const hits of Object.values(l.hits)) for (const h of hits) assert.ok(h >= 0 && h < steps, `${s.id} hit past the end`);
      }
    }
    const back = fromSaved(JSON.parse(JSON.stringify(toSaved(b))));
    assert.deepEqual(toSaved(back), toSaved(b), s.id);
  }
});

test("each build is a fresh copy", () => {
  const a = STARTERS[0].build();
  const b = STARTERS[0].build();
  assert.notEqual(a.layers[0].id, b.layers[0].id);
});
