import test from "node:test";
import assert from "node:assert/strict";
import { audibleLayers, emptied, fromPattern, fromSaved, newMelodicLayer, setBars, starterBeat, toSaved, type DrumLayer, type MelodicLayer } from "./beat.ts";

test("a saved beat opens exactly as it was", () => {
  const b = starterBeat();
  const bass = newMelodicLayer("bass", [{ step: 0, note: "C2", len: 8 }, { step: 0, note: "G2", len: 8 }]);
  bass.locked = true;
  b.layers.push(bass);
  const back = fromSaved(JSON.parse(JSON.stringify(toSaved(b))));
  assert.equal(back.bpm, b.bpm);
  assert.equal(back.bars, b.bars);
  assert.equal(back.layers.length, 3);
  assert.deepEqual((back.layers[0] as DrumLayer).hits.kick, [0, 4, 8, 12]);
  const m = back.layers[2] as MelodicLayer;
  assert.equal(m.instrument, "bass");
  assert.equal(m.locked, true);
  assert.deepEqual(m.notes, bass.notes);
});

test("a 16-bar beat with every drum on every step stays under the 20 KB limit", () => {
  const b = setBars(starterBeat(), 16);
  const d = b.layers[0] as DrumLayer;
  for (const k of Object.keys(d.hits) as (keyof DrumLayer["hits"])[]) d.hits[k] = Array.from({ length: 256 }, (_, i) => i);
  assert.ok(JSON.stringify(toSaved(b)).length < 20000);
});

test("an old Drum Machine pattern opens as layers, skipping empty instruments", () => {
  const row = (on: number[]) => Array.from({ length: 16 }, (_, i) => on.includes(i));
  const empty = Array.from({ length: 16 }, () => null);
  const b = fromSaved({ bpm: 120, drums: { kick: row([0, 8]) }, melodic: { piano: ["C3", ...empty.slice(1)], guitar: empty, bass: empty, synth: empty } });
  assert.equal(b.bpm, 120);
  assert.deepEqual(b.layers.map((l) => (l.kind === "drums" ? "drums" : l.kind === "bed" ? l.bed : l.instrument)), ["drums", "piano"]);
  assert.deepEqual((b.layers[0] as DrumLayer).hits.kick, [0, 8]);
  assert.equal(fromPattern({}).layers.length, 1);
});

test("growing repeats the groove; shrinking drops what no longer fits", () => {
  const b = setBars(starterBeat(), 2);
  assert.deepEqual((b.layers[0] as DrumLayer).hits.snare, [4, 12, 20, 28]);
  assert.equal((b.layers[1] as MelodicLayer).notes.length, 8);
  const back = setBars(b, 1);
  assert.deepEqual((back.layers[0] as DrumLayer).hits.snare, [4, 12]);
});

test("solo wins over mute; clearing keeps the layer", () => {
  const b = starterBeat();
  b.layers[1].solo = true;
  assert.deepEqual(audibleLayers(b).map((l) => l.id), [b.layers[1].id]);
  assert.equal((emptied(b.layers[1]) as MelodicLayer).notes.length, 0);
});

test("bad saved data is cleaned up, not trusted", () => {
  const b = fromSaved({ version: 2, bpm: 999, bars: 3, layers: [{ k: "m", i: "kazoo", t: [] }, { k: "m", i: "piano", n: "P", v: 9, t: [[0, "C3", 99], [40, "C3", 1], [1, "H9", 1]] }] });
  assert.equal(b.bpm, 180);
  assert.equal(b.bars, 1);
  assert.equal(b.layers.length, 1);
  const p = b.layers[0] as MelodicLayer;
  assert.equal(p.level, 1.5);
  assert.deepEqual(p.notes, [{ step: 0, note: "C3", len: 16 }]);
});

test("drum kits and the new synth voices save and reopen", async () => {
  const { newDrumLayer, newMelodicLayer, fromSaved, toSaved } = await import("./beat.ts");
  const d = newDrumLayer("Trap", "808");
  d.hits.kick = [0];
  const b = { version: 2 as const, bpm: 140, bars: 1, layers: [d, newMelodicLayer("sub", [{ step: 0, note: "C2", len: 8 }]), newMelodicLayer("pad")] };
  const saved = JSON.parse(JSON.stringify(toSaved(b)));
  const back = fromSaved(saved);
  assert.equal(back.layers[0].kind === "drums" && back.layers[0].kit, "808");
  assert.equal(back.layers[1].kind === "melodic" && back.layers[1].instrument, "sub");
  assert.equal(back.layers[2].kind === "melodic" && back.layers[2].instrument, "pad");
  // An unknown kit falls back to classic; old beats without a kit are classic.
  saved.layers[0].c = "nope";
  assert.equal((fromSaved(saved).layers[0] as { kit: string }).kit, "classic");
  delete saved.layers[0].c;
  assert.equal((fromSaved(saved).layers[0] as { kit: string }).kit, "classic");
});

test("the percussion kit names its rows and saves", async () => {
  const { drumLabel } = await import("./drum-engine.ts");
  const { newDrumLayer, fromSaved, toSaved } = await import("./beat.ts");
  assert.equal(drumLabel("percussion", "hihat"), "Shaker");
  assert.equal(drumLabel("classic", "hihat"), "Hi-Hat");
  const d = newDrumLayer("Hands", "percussion");
  d.hits.snare = [3];
  const back = fromSaved(JSON.parse(JSON.stringify(toSaved({ version: 2, bpm: 100, bars: 1, layers: [d] }))));
  assert.equal(back.layers[0].kind === "drums" && back.layers[0].kit, "percussion");
});

test("background beds save, reopen and survive length changes", async () => {
  const { newBedLayer, fromSaved, toSaved, setBars, emptied, layerCount } = await import("./beat.ts");
  const bed = { ...newBedLayer("rain"), level: 0.3, muted: true };
  const b = { version: 2 as const, bpm: 80, bars: 2, layers: [bed] };
  const back = fromSaved(JSON.parse(JSON.stringify(toSaved(b))));
  const l = back.layers[0];
  assert.equal(l.kind === "bed" && l.bed, "rain");
  assert.equal(l.level, 0.3);
  assert.equal(l.muted, true);
  assert.deepEqual(setBars(b, 8).layers[0], bed);
  assert.equal(emptied(bed), bed);
  assert.equal(layerCount(bed), 1);
  assert.equal(fromSaved({ version: 2, bpm: 80, bars: 1, layers: [{ k: "b", b: "lava", n: "", v: 1 }] }).layers.length, 0);
});

test("the drone keeps its key", async () => {
  const { newBedLayer, fromSaved, toSaved } = await import("./beat.ts");
  const d = { ...newBedLayer("drone"), key: 7 };
  const back = fromSaved(JSON.parse(JSON.stringify(toSaved({ version: 2, bpm: 80, bars: 1, layers: [d] }))));
  assert.equal(back.layers[0].kind === "bed" && back.layers[0].key, 7);
  const plain = fromSaved(JSON.parse(JSON.stringify(toSaved({ version: 2, bpm: 80, bars: 1, layers: [newBedLayer("rain")] }))));
  assert.equal(plain.layers[0].kind === "bed" && plain.layers[0].key, 0);
});
