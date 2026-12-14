/**
 * Starter beats to build on. Each one is an original groove in a familiar
 * style, made of normal layers, so people can mute, change or add to it.
 * Written here from scratch: no copied songs or themes.
 */
import { newDrumLayer, newMelodicLayer, newRecordedLayer, STEPS_PER_BAR, type Beat, type Layer, type Note } from "./beat.ts";
import type { DrumTrackId, KitId } from "./drum-engine.ts";

const NAMES = ["C", "C#", "D", "D#", "E", "F", "F#", "G", "G#", "A", "A#", "B"];
/** MIDI number to a note name (60 = C4). */
export const nameOf = (m: number) => `${NAMES[m % 12]}${Math.floor(m / 12) - 1}`;

/** The same drum steps in every bar. */
function drums(bars: number, perBar: Partial<Record<DrumTrackId, number[]>>, kit: KitId = "classic") {
  const l = newDrumLayer("Drums", kit);
  for (const [id, steps] of Object.entries(perBar) as [DrumTrackId, number[]][]) {
    l.hits[id] = Array.from({ length: bars }, (_, b) => steps.map((s) => b * STEPS_PER_BAR + s)).flat();
  }
  return l;
}

/** Notes for each bar, from one chord (MIDI numbers) per bar. */
function perBar(chords: number[][], f: (chord: number[]) => [number, number[], number][]): Note[] {
  return chords.flatMap((chord, b) =>
    f(chord).flatMap(([step, ms, len]) => ms.map((m) => ({ step: b * STEPS_PER_BAR + step, note: nameOf(m), len }))),
  );
}

const named = <L extends Layer>(l: L, name: string, level?: number): L => ({ ...l, name, ...(level !== undefined ? { level } : {}) });

export type Starter = { id: string; label: string; hint: string; build: () => Beat };

// D minor, B flat, G minor, A: a dark minor turn with a lift at the end.
const NIGHT = [[62, 65, 69, 74], [58, 62, 65, 70], [55, 58, 62, 67], [57, 61, 64, 69]];
// F major 7, E minor 7, D minor 7, C major 7: a slow walk down.
const LOFI = [[53, 57, 60, 64], [52, 55, 59, 62], [50, 53, 57, 60], [48, 52, 55, 59]];
// A minor, F, C, G.
const HOUSE = [[57, 60, 64], [53, 57, 60], [48, 52, 55], [55, 59, 62]];
// C minor, A flat.
const TRAP = [[48, 51, 55], [44, 48, 51]];
// G, D, E minor, C.
const POP = [[55, 59, 62, 67], [50, 54, 57, 62], [52, 55, 59, 64], [48, 52, 55, 60]];
// C major 7, A minor 7, F major 7, G.
const CALM = [[48, 52, 55, 59], [45, 48, 52, 55], [41, 45, 48, 52], [43, 47, 50, 55]];

const root = (c: number[]) => c[0];

export const STARTERS: Starter[] = [
  {
    id: "night-drive",
    label: "Night drive (80s synth)",
    hint: "Dark, pulsing synth arpeggio over a steady bass. Good under a spooky or dramatic voice.",
    build: () => {
      const arpOrder = [0, 1, 2, 3, 2, 1];
      const arp = perBar(NIGHT, (c) => Array.from({ length: 16 }, (_, s) => [s, [c[arpOrder[s % arpOrder.length]]], 1] as [number, number[], number]));
      const pad = perBar(NIGHT, (c) => [[0, c.slice(0, 3).map((m) => m - 12), 16]]);
      const bass = perBar(NIGHT, (c) => Array.from({ length: 8 }, (_, i) => [i * 2, [root(c) - 24], 2] as [number, number[], number]));
      const d = drums(4, { kick: [0, 8], snare: [4, 12], hihat: [0, 2, 4, 6, 8, 10, 12, 14] });
      d.hits.crash = [0];
      return { version: 2, bpm: 84, bars: 4, layers: [d, named(newMelodicLayer("synth", arp), "Arpeggio", 0.35), named(newMelodicLayer("pad", pad), "Pad", 0.25), named(newMelodicLayer("bass", bass), "Bass")] };
    },
  },
  {
    id: "lofi",
    label: "Lo-fi study (recorded piano)",
    hint: "Soft jazzy piano chords and a laid-back beat. Good hold music.",
    build: () => {
      const keys = perBar(LOFI, (c) => [[0, c, 6], [10, c.slice(1), 6]]);
      const bass = perBar(LOFI, (c) => [[0, [root(c) - 12], 4], [7, [root(c) - 12], 2], [10, [root(c) - 5], 4]]);
      const d = drums(4, { kick: [0, 7, 10], snare: [4, 12], hihat: [0, 2, 4, 6, 8, 10, 12, 14] }, "lofi");
      return { version: 2, bpm: 75, bars: 4, layers: [d, newRecordedLayer("piano", keys), named(newRecordedLayer("bass-electric", bass), "Electric bass", 0.7)] };
    },
  },
  {
    id: "house",
    label: "Four on the floor (house)",
    hint: "Upbeat dance groove with offbeat chords. Good for energetic promos.",
    build: () => {
      const stabs = perBar(HOUSE, (c) => [2, 6, 10, 14].map((s) => [s, c, 1] as [number, number[], number]));
      const bass = perBar(HOUSE, (c) => [2, 6, 10, 14].map((s) => [s, [root(c) - 24], 2] as [number, number[], number]));
      const d = drums(4, { kick: [0, 4, 8, 12], clap: [4, 12], openhat: [2, 6, 10, 14], hihat: [0, 4, 8, 12] }, "electronic");
      return { version: 2, bpm: 122, bars: 4, layers: [d, named(newMelodicLayer("synth", stabs), "Chords", 0.3), named(newMelodicLayer("bass", bass), "Bass")] };
    },
  },
  {
    id: "trap",
    label: "Trap (half-time)",
    hint: "Fast hi-hats, a heavy low bass and a dark bell line.",
    build: () => {
      const d = drums(2, { kick: [0, 10], clap: [8], hihat: Array.from({ length: 16 }, (_, i) => i) }, "808");
      d.hits.kick.push(STEPS_PER_BAR + 7);
      d.hits.openhat = [STEPS_PER_BAR + 14];
      d.gains.hihat = 0.3;
      const bass = perBar(TRAP, (c) => [[0, [root(c) - 12], 8], [10, [root(c) - 12], 6]]);
      const bells = perBar(TRAP, (c) => [[0, [c[2] + 12], 2], [3, [c[1] + 12], 2], [6, [c[0] + 12], 2], [12, [c[1] + 12], 4]]);
      return { version: 2, bpm: 140, bars: 2, layers: [d, named(newMelodicLayer("sub", bass), "808 sub bass", 0.7), named(newRecordedLayer("xylophone", bells), "Bells", 0.5)] };
    },
  },
  {
    id: "acoustic",
    label: "Acoustic pop (recorded guitar)",
    hint: "Bright strummed guitar with a simple beat. Friendly and warm.",
    build: () => {
      const strum = perBar(POP, (c) => [[0, c, 3], [3, c, 3], [6, c, 2], [10, c, 2], [12, c, 4]]);
      const bass = perBar(POP, (c) => [[0, [root(c) - 24], 6], [8, [root(c) - 24], 4], [12, [root(c) - 17], 4]]);
      const d = drums(4, { kick: [0, 8, 10], snare: [4, 12], hihat: [0, 2, 4, 6, 8, 10, 12, 14] });
      return { version: 2, bpm: 100, bars: 4, layers: [d, newRecordedLayer("guitar-acoustic", strum), named(newRecordedLayer("bass-electric", bass), "Electric bass", 0.7)] };
    },
  },
  {
    id: "calm",
    label: "Calm bed (no drums)",
    hint: "Soft organ and harp with no beat. Sits quietly under a greeting.",
    build: () => {
      const organ = perBar(CALM, (c) => [[0, c, 16]]);
      const harp = perBar(CALM, (c) => [0, 2, 4, 6, 8, 10, 12, 14].map((s, i) => [s, [[c[0], c[1], c[2], c[3], c[0] + 12, c[3], c[2], c[1]][i] + 12], 2] as [number, number[], number]));
      return { version: 2, bpm: 70, bars: 4, layers: [named(newRecordedLayer("organ", organ), "Organ", 0.35), named(newRecordedLayer("harp", harp), "Harp", 0.7)] };
    },
  },
];

export const starterById = (id: string) => STARTERS.find((s) => s.id === id);
