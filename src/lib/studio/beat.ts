/**
 * Beats made of layers. Each layer is one instrument: a drum kit (a grid of
 * hits) or a melodic instrument (notes with a start step and a length, any
 * number at once, so chords and held notes work). Layers can be muted,
 * soloed and locked. A beat is 1 to 16 bars of 16 steps each.
 *
 * Saved beats keep this as compact JSON (hit steps and note tuples, not long
 * on/off lists) so long beats stay under the 20 KB the library allows.
 * Beats saved by the old Drum Machine open as layers.
 */
import {
  DRUMS,
  isKit,
  KITS,
  MELODIC,
  noteFreq,
  scheduleDrum,
  scheduleMelodic,
  type DrumTrackId,
  type KitId,
  type MelodicTrackId,
  type Pattern,
} from "./drum-engine.ts";
import { BED_FADE, bedLabel, isBed, scheduleBed, type BedId } from "./beds.ts";
import { isRecorded, loadInstrument, recordedLabel, scheduleRecorded, type RecordedId } from "./samples.ts";

export const STEPS_PER_BAR = 16;
export const BAR_CHOICES = [1, 2, 4, 8, 16] as const;

export type Note = { step: number; note: string; len: number };

type LayerBase = { id: string; name: string; level: number; muted: boolean; solo: boolean; locked: boolean };
export type DrumLayer = LayerBase & {
  kind: "drums";
  kit: KitId;
  /** Steps with a hit, per drum. */
  hits: Record<DrumTrackId, number[]>;
  gains: Record<DrumTrackId, number>;
  mutes: Record<DrumTrackId, boolean>;
};
export type MelodicLayer = LayerBase & { kind: "melodic"; instrument: MelodicTrackId; notes: Note[] };
/** A real recorded instrument (see samples.ts), played from the same kind of notes. */
export type RecordedLayer = LayerBase & { kind: "recorded"; instrument: RecordedId; notes: Note[] };
export type NoteLayer = MelodicLayer | RecordedLayer;
/** A background bed (rain, ocean…): no notes, plays under the whole beat. */
export type BedLayer = LayerBase & { kind: "bed"; bed: BedId; /** Key for the drone: semitones above C. */ key: number };
export type Layer = DrumLayer | NoteLayer | BedLayer;

export type Beat = { version: 2; bpm: number; bars: number; layers: Layer[] };

export const DRUM_GAINS: Record<DrumTrackId, number> = { kick: 0.9, snare: 0.7, hihat: 0.5, openhat: 0.4, clap: 0.6, tom: 0.6, rimshot: 0.5, cowbell: 0.4, ride: 0.4, crash: 0.5 };
const MEL_GAIN: Record<MelodicTrackId, number> = { piano: 0.5, guitar: 0.5, bass: 0.6, synth: 0.45, epiano: 0.5, strings: 0.35, pad: 0.3, pluck: 0.4, bells: 0.35, sub: 0.7 };
export const kitLabel = (k: KitId) => KITS.find((x) => x.id === k)?.label ?? "Classic";
export const INSTRUMENT_LABEL: Record<MelodicTrackId, string> = Object.fromEntries(MELODIC.map((m) => [m.id, m.label])) as Record<MelodicTrackId, string>;

const uid = () => crypto.randomUUID().slice(0, 8);
const perDrum = <T,>(f: (id: DrumTrackId) => T) => Object.fromEntries(DRUMS.map(({ id }) => [id, f(id)])) as Record<DrumTrackId, T>;

export function newDrumLayer(name = "Drums", kit: KitId = "classic"): DrumLayer {
  return { id: uid(), kind: "drums", kit, name, level: 1, muted: false, solo: false, locked: false, hits: perDrum(() => []), gains: { ...DRUM_GAINS }, mutes: perDrum(() => false) };
}
export function newMelodicLayer(instrument: MelodicTrackId, notes: Note[] = []): MelodicLayer {
  return { id: uid(), kind: "melodic", instrument, name: INSTRUMENT_LABEL[instrument], level: MEL_GAIN[instrument], muted: false, solo: false, locked: false, notes };
}

export function newRecordedLayer(instrument: RecordedId, notes: Note[] = []): RecordedLayer {
  return { id: uid(), kind: "recorded", instrument, name: recordedLabel(instrument), level: 0.8, muted: false, solo: false, locked: false, notes };
}

export function newBedLayer(bed: BedId): BedLayer {
  return { id: uid(), kind: "bed", bed, key: 0, name: bedLabel(bed), level: 0.6, muted: false, solo: false, locked: false };
}

/** The starting beat: a simple drum groove and a few piano notes. */
export function starterBeat(): Beat {
  const drums = newDrumLayer();
  drums.hits.kick = [0, 4, 8, 12];
  drums.hits.snare = [4, 12];
  drums.hits.hihat = [0, 2, 4, 6, 8, 10, 12, 14];
  const piano = newMelodicLayer("piano", [
    { step: 0, note: "C3", len: 4 },
    { step: 4, note: "E3", len: 4 },
    { step: 8, note: "G3", len: 4 },
    { step: 12, note: "E3", len: 4 },
  ]);
  return { version: 2, bpm: 90, bars: 1, layers: [drums, piano] };
}

export const totalSteps = (b: Beat) => b.bars * STEPS_PER_BAR;
export const layerLabel = (l: Layer) => (l.kind === "bed" ? `${bedLabel(l.bed)} · background` : l.kind === "drums" ? `${kitLabel(l.kit)} drum kit` : l.kind === "recorded" ? `${recordedLabel(l.instrument)} · recorded` : INSTRUMENT_LABEL[l.instrument]);
/** The recorded instruments a beat uses (to load before playing). */
export const recordedIn = (b: Beat): RecordedId[] => [...new Set(b.layers.flatMap((l) => (l.kind === "recorded" ? [l.instrument] : [])))];
export const layerCount = (l: Layer) => (l.kind === "bed" ? 1 : l.kind === "drums" ? Object.values(l.hits).reduce((n, h) => n + h.length, 0) : l.notes.length);

/** The same layer with every hit or note removed. */
export const emptied = (l: Layer): Layer => (l.kind === "bed" ? l : l.kind === "drums" ? { ...l, hits: perDrum(() => []) } : { ...l, notes: [] });

/** Change the length. Growing repeats what's there; shrinking drops what no longer fits. */
export function setBars(b: Beat, bars: number): Beat {
  const oldSteps = totalSteps(b);
  const steps = bars * STEPS_PER_BAR;
  const fit = (s: number[]) => {
    const out: number[] = [];
    for (let off = 0; off < steps; off += oldSteps) for (const x of s) if (x + off < steps) out.push(x + off);
    return out;
  };
  const layers = b.layers.map((l): Layer => {
    if (l.kind === "bed") return l;
    if (l.kind === "drums") return { ...l, hits: perDrum((id) => fit(l.hits[id])) };
    const notes: Note[] = [];
    for (let off = 0; off < steps; off += oldSteps) {
      for (const n of l.notes) if (n.step + off < steps) notes.push({ ...n, step: n.step + off, len: Math.min(n.len, steps - n.step - off) });
    }
    return { ...l, notes };
  });
  return { ...b, bars, layers };
}

/** Which layers are heard: soloed ones if any are soloed, otherwise all unmuted. */
export function audibleLayers(b: Beat): Layer[] {
  const solo = b.layers.some((l) => l.solo);
  return b.layers.filter((l) => (solo ? l.solo : !l.muted));
}

/** Schedule everything that starts on one step. */
export function scheduleStep(ctx: BaseAudioContext, dest: AudioNode, b: Beat, layers: Layer[], step: number, t: number, master = 1) {
  const stepDur = 60 / b.bpm / 4;
  for (const l of layers) {
    if (l.kind === "bed") {
      // Starts with each pass through the beat and crossfades into the next one.
      if (step === 0) scheduleBed(ctx, dest, l.bed, t, totalSteps(b) * stepDur + BED_FADE, l.level * master, l.key);
    } else if (l.kind === "drums") {
      for (const { id } of DRUMS) if (!l.mutes[id] && l.hits[id].includes(step)) scheduleDrum(ctx, dest, id, t, l.gains[id] * l.level * master, l.kit);
    } else if (l.kind === "recorded") {
      for (const n of l.notes) if (n.step === step) scheduleRecorded(ctx, dest, l.instrument, n.note, t, l.level * master, n.len * stepDur);
    } else {
      for (const n of l.notes) if (n.step === step) scheduleMelodic(ctx, dest, l.instrument, noteFreq(n.note), t, l.level * master, n.len * stepDur);
    }
  }
}

/** Render the beat once through (plus a short tail) for saving or the Mixer. */
export async function renderBeat(b: Beat): Promise<AudioBuffer> {
  const stepDur = 60 / b.bpm / 4;
  const steps = totalSteps(b);
  const layers = audibleLayers(b);
  await Promise.all(recordedIn({ ...b, layers }).map(loadInstrument));
  const ctx = new OfflineAudioContext(2, Math.ceil((steps * stepDur + 1.5) * 44100), 44100);
  for (let s = 0; s < steps; s++) scheduleStep(ctx, ctx.destination, b, layers, s, s * stepDur);
  return ctx.startRendering();
}

// ---- Saved form -------------------------------------------------------------

type SavedLayer =
  | { k: "d"; c?: KitId; n: string; v: number; m?: 1; s?: 1; l?: 1; h: Partial<Record<DrumTrackId, number[]>>; g: Record<DrumTrackId, number>; x?: DrumTrackId[] }
  | { k: "m"; i: MelodicTrackId; n: string; v: number; m?: 1; s?: 1; l?: 1; t: [number, string, number][] }
  | { k: "b"; b: BedId; y?: number; n: string; v: number; m?: 1; s?: 1; l?: 1 }
  | { k: "r"; i: RecordedId; n: string; v: number; m?: 1; s?: 1; l?: 1; t: [number, string, number][] };
type SavedBeat = { version: 2; bpm: number; bars: number; layers: SavedLayer[] };

export function toSaved(b: Beat): SavedBeat {
  const flags = (l: Layer) => ({ ...(l.muted ? { m: 1 as const } : {}), ...(l.solo ? { s: 1 as const } : {}), ...(l.locked ? { l: 1 as const } : {}) });
  return {
    version: 2, bpm: b.bpm, bars: b.bars,
    layers: b.layers.map((l): SavedLayer => l.kind === "bed"
      ? { k: "b", b: l.bed, ...(l.key ? { y: l.key } : {}), n: l.name, v: l.level, ...flags(l) }
      : l.kind === "drums"
      ? { k: "d", ...(l.kit !== "classic" ? { c: l.kit } : {}), n: l.name, v: l.level, ...flags(l), h: Object.fromEntries(DRUMS.filter(({ id }) => l.hits[id].length).map(({ id }) => [id, l.hits[id]])), g: l.gains, x: DRUMS.filter(({ id }) => l.mutes[id]).map(({ id }) => id) }
      : l.kind === "recorded"
        ? { k: "r", i: l.instrument, n: l.name, v: l.level, ...flags(l), t: l.notes.map((n) => [n.step, n.note, n.len]) }
        : { k: "m", i: l.instrument, n: l.name, v: l.level, ...flags(l), t: l.notes.map((n) => [n.step, n.note, n.len]) }),
  };
}

const num = (v: unknown, lo: number, hi: number, d: number) => (typeof v === "number" && Number.isFinite(v) ? Math.min(hi, Math.max(lo, v)) : d);
const NOTE_RE = /^[A-G][#b]?-?\d$/;
const isMel = (v: unknown): v is MelodicTrackId => MELODIC.some((m) => m.id === v);

/** Open a saved beat: the layered form, or an old Drum Machine pattern. */
export function fromSaved(raw: unknown): Beat {
  const r = (raw ?? {}) as Record<string, unknown>;
  if (r.version === 2 && Array.isArray(r.layers)) {
    const bars = BAR_CHOICES.includes(r.bars as 1) ? (r.bars as number) : 1;
    const steps = bars * STEPS_PER_BAR;
    const okStep = (s: unknown): s is number => Number.isInteger(s) && (s as number) >= 0 && (s as number) < steps;
    const layers = (r.layers as SavedLayer[]).slice(0, 24).flatMap((s): Layer[] => {
      const base = { id: uid(), name: String(s?.n ?? "").slice(0, 40), level: num(s?.v, 0, 1.5, 0.6), muted: s?.m === 1, solo: s?.s === 1, locked: s?.l === 1 };
      if (s?.k === "d") {
        const l = newDrumLayer("Drums", isKit(s.c) ? s.c : "classic");
        return [{ ...l, ...base, name: base.name || "Drums", hits: perDrum((id) => (s.h?.[id] ?? []).filter(okStep)), gains: perDrum((id) => num(s.g?.[id], 0, 1, DRUM_GAINS[id])), mutes: perDrum((id) => !!s.x?.includes(id)) }];
      }
      const notesOf = (t: unknown) => (Array.isArray(t) ? (t as [number, string, number][]) : []).filter((x) => okStep(x?.[0]) && NOTE_RE.test(String(x?.[1])))
        .map(([step, note, len]) => ({ step, note, len: Math.max(1, Math.min(steps - step, Math.round(Number(len) || 1))) }));
      if (s?.k === "m" && isMel(s.i)) return [{ ...newMelodicLayer(s.i), ...base, name: base.name || INSTRUMENT_LABEL[s.i], notes: notesOf(s.t) }];
      if (s?.k === "b" && isBed(s.b)) return [{ ...newBedLayer(s.b), ...base, key: Math.round(num(s.y, 0, 11, 0)), name: base.name || bedLabel(s.b) }];
      if (s?.k === "r" && isRecorded(s.i)) return [{ ...newRecordedLayer(s.i), ...base, name: base.name || recordedLabel(s.i), notes: notesOf(s.t) }];
      return [];
    });
    return { version: 2, bpm: Math.round(num(r.bpm, 60, 180, 90)), bars, layers };
  }
  return fromPattern(r as Partial<Pattern>);
}

/** An old 16-step pattern (also what AI Beats sends) as layers. */
export function fromPattern(p: Partial<Pattern>): Beat {
  const drums = newDrumLayer();
  for (const { id } of DRUMS) {
    drums.hits[id] = (p.drums?.[id] ?? []).flatMap((on, i) => (on && i < STEPS_PER_BAR ? [i] : []));
    if (p.drumGains?.[id] !== undefined) drums.gains[id] = num(p.drumGains[id], 0, 1, DRUM_GAINS[id]);
    drums.mutes[id] = !!p.drumMutes?.[id];
  }
  const layers: Layer[] = [drums];
  for (const { id } of MELODIC) {
    const row = p.melodic?.[id] ?? [];
    const notes = row.flatMap((n, i) => (n && NOTE_RE.test(n) && i < STEPS_PER_BAR ? [{ step: i, note: n, len: 2 }] : []));
    if (!notes.length) continue;
    const l = newMelodicLayer(id, notes);
    if (p.melodicGains?.[id] !== undefined) l.level = num(p.melodicGains[id], 0, 1.5, l.level);
    l.muted = !!p.melodicMutes?.[id];
    layers.push(l);
  }
  return { version: 2, bpm: Math.round(num(p.bpm, 60, 180, 90)), bars: 1, layers };
}
