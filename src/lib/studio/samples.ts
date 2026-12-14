/**
 * Recorded instruments for the beat maker: real note recordings kept in the
 * public "studio-instruments" storage bucket (tonejs-instruments by Nicholaus
 * Brosowsky, drawn from VSCO 2 CE, Karoryfer and the University of Iowa;
 * CC-BY 3.0, so the studio shows a credit). Each instrument has a recording
 * every few notes; notes in between play the nearest one, retuned.
 * An instrument downloads only when someone first uses it.
 */

export type RecordedId =
  | "piano" | "guitar-acoustic" | "guitar-electric" | "bass-electric" | "violin" | "trumpet"
  | "french-horn" | "flute" | "organ" | "saxophone" | "harp" | "xylophone";

// File names in storage ("Ds4" = D#4), one folder per instrument.
const FILES: Record<RecordedId, string> = {
  piano: "A1 A2 A3 A4 A5 A6 A7 C1 C2 C3 C4 C5 C6 C7 Ds1 Ds2 Ds3 Ds4 Ds5 Ds6 Ds7 Fs1 Fs2 Fs3 Fs4 Fs5 Fs6 Fs7",
  "guitar-acoustic": "A2 A3 A4 C3 C4 C5 Ds2 Ds3 Ds4 Fs2 Fs3 Fs4",
  "guitar-electric": "A2 A3 A4 A5 C3 C4 C5 C6 Cs2 Ds3 Ds4 Ds5 E2 Fs2 Fs3 Fs4 Fs5",
  "bass-electric": "As1 As2 As3 As4 Cs1 Cs2 Cs3 Cs4 Cs5 E1 E2 E3 E4 G1 G2 G3 G4",
  violin: "A3 A4 A5 A6 C4 C5 C6 C7 E4 E5 E6 G3 G4 G5 G6",
  trumpet: "A3 A5 As4 C4 C6 D5 Ds4 F3 F4 F5 G4",
  "french-horn": "A1 A3 C2 C4 D3 D5 Ds2 F3 F5 G2",
  flute: "A4 A5 A6 C4 C5 C6 C7 E4 E5 E6",
  organ: "A2 A3 A4 A5 C2 C3 C4 C5 C6 Ds2 Ds3 Ds4 Ds5 Fs2 Fs3 Fs4 Fs5",
  saxophone: "A4 A5 C4 C5 Ds3 Ds4 Ds5 Fs3 Fs4 Fs5",
  harp: "A2 A4 A6 B1 B3 B5 B6 C3 C5 D2 D4 D6 D7 E1 E3 E5 F2 F4 F6 F7 G1 G3 G5",
  xylophone: "C5 C6 C7 C8 G4 G5 G6 G7",
};

export const RECORDED: { id: RecordedId; label: string; home: string }[] = [
  { id: "piano", label: "Grand piano", home: "C4" },
  { id: "guitar-acoustic", label: "Acoustic guitar", home: "C3" },
  { id: "guitar-electric", label: "Electric guitar", home: "C3" },
  { id: "bass-electric", label: "Electric bass", home: "C2" },
  { id: "violin", label: "Violin", home: "C5" },
  { id: "trumpet", label: "Trumpet", home: "C4" },
  { id: "french-horn", label: "French horn", home: "C3" },
  { id: "flute", label: "Flute", home: "C5" },
  { id: "organ", label: "Organ", home: "C4" },
  { id: "saxophone", label: "Saxophone", home: "C4" },
  { id: "harp", label: "Harp", home: "C4" },
  { id: "xylophone", label: "Xylophone", home: "C5" },
];
export const isRecorded = (v: unknown): v is RecordedId => RECORDED.some((r) => r.id === v);
export const recordedLabel = (id: RecordedId) => RECORDED.find((r) => r.id === id)?.label ?? id;

export const CREDIT = {
  text: "Recorded instruments: tonejs-instruments by Nicholaus Brosowsky (from VSCO 2 CE, Karoryfer and the University of Iowa), CC-BY 3.0.",
  url: "https://github.com/nbrosowsky/tonejs-instruments",
};

const SEMI: Record<string, number> = { C: 0, "C#": 1, D: 2, "D#": 3, E: 4, F: 5, "F#": 6, G: 7, "G#": 8, A: 9, "A#": 10, B: 11 };
/** MIDI number of a note name like "C4", "D#3" or the file form "Ds3". */
export function midi(note: string): number {
  const m = /^([A-G])(#|s|b)?(-?\d)$/.exec(note);
  if (!m) return 60;
  const base = SEMI[m[1]] + (m[2] === "#" || m[2] === "s" ? 1 : m[2] === "b" ? -1 : 0);
  return base + (Number(m[3]) + 1) * 12;
}

/** The recording to use for a note and how far to retune it (in semitones). */
export function nearest(id: RecordedId, note: string): { file: string; shift: number } {
  const want = midi(note);
  let best = "", diff = Infinity;
  for (const f of FILES[id].split(" ")) {
    const d = want - midi(f);
    if (Math.abs(d) < Math.abs(diff)) { best = f; diff = d; }
  }
  return { file: best, shift: diff };
}

const base = () => `${process.env.NEXT_PUBLIC_SUPABASE_URL}/storage/v1/object/public/studio-instruments`;
const buffers = new Map<string, AudioBuffer>(); // "piano/C4"
const loading = new Map<RecordedId, Promise<void>>();
let decoder: BaseAudioContext | null = null;

/** Download and decode an instrument's recordings (once). */
export function loadInstrument(id: RecordedId): Promise<void> {
  let p = loading.get(id);
  if (!p) {
    decoder ??= new OfflineAudioContext(2, 1, 44100);
    const ctx = decoder;
    p = Promise.all(FILES[id].split(" ").map(async (f) => {
      const res = await fetch(`${base()}/${id}/${f}.mp3`);
      if (!res.ok) throw new Error(`Couldn't load ${recordedLabel(id)}.`);
      buffers.set(`${id}/${f}`, await ctx.decodeAudioData(await res.arrayBuffer()));
    })).then(() => undefined);
    p.catch(() => loading.delete(id)); // let a later try start over
    loading.set(id, p);
  }
  return p;
}
export const isLoaded = (id: RecordedId) => FILES[id].split(" ").every((f) => buffers.has(`${id}/${f}`));

const RELEASE = 0.25;

/** Play one recorded note, held for `dur` seconds (then a short fade). Does
 *  nothing if the instrument hasn't loaded yet. */
export function scheduleRecorded(ctx: BaseAudioContext, dest: AudioNode, id: RecordedId, note: string, t: number, gain: number, dur: number) {
  const { file, shift } = nearest(id, note);
  const buffer = buffers.get(`${id}/${file}`);
  if (!buffer) return;
  const src = ctx.createBufferSource();
  src.buffer = buffer;
  src.playbackRate.value = Math.pow(2, shift / 12);
  const g = ctx.createGain();
  const end = t + Math.max(0.05, dur);
  g.gain.setValueAtTime(gain, t);
  g.gain.setValueAtTime(gain, end);
  g.gain.linearRampToValueAtTime(0.0001, end + RELEASE);
  src.connect(g).connect(dest);
  src.start(t);
  src.stop(end + RELEASE + 0.02);
}
