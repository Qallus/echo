/** Synthesized drum and melodic sounds (Web Audio). Beats and layers live in beat.ts. */

export type DrumTrackId =
  | "kick"
  | "snare"
  | "hihat"
  | "openhat"
  | "clap"
  | "tom"
  | "rimshot"
  | "cowbell"
  | "ride"
  | "crash";

export type MelodicTrackId = "piano" | "guitar" | "bass" | "synth";

export type Pattern = {
  bpm: number;
  steps: number;
  drums: Record<DrumTrackId, boolean[]>;
  drumGains: Record<DrumTrackId, number>;
  drumMutes: Record<DrumTrackId, boolean>;
  /** One note name (e.g. "C3") or null per step — monophonic per instrument. */
  melodic: Record<MelodicTrackId, (string | null)[]>;
  melodicGains: Record<MelodicTrackId, number>;
  melodicMutes: Record<MelodicTrackId, boolean>;
};

export const DRUMS: { id: DrumTrackId; label: string }[] = [
  { id: "kick", label: "Kick" },
  { id: "snare", label: "Snare" },
  { id: "hihat", label: "Hi-Hat" },
  { id: "openhat", label: "Open Hat" },
  { id: "clap", label: "Clap" },
  { id: "tom", label: "Tom" },
  { id: "rimshot", label: "Rimshot" },
  { id: "cowbell", label: "Cowbell" },
  { id: "ride", label: "Ride" },
  { id: "crash", label: "Crash" },
];

export const MELODIC: { id: MelodicTrackId; label: string }[] = [
  { id: "piano", label: "Piano" },
  { id: "guitar", label: "Guitar" },
  { id: "bass", label: "Bass" },
  { id: "synth", label: "Synth" },
];

const SEMI: Record<string, number> = {
  C: 0, "C#": 1, Db: 1, D: 2, "D#": 3, Eb: 3, E: 4, F: 5, "F#": 6, Gb: 6, G: 7, "G#": 8, Ab: 8, A: 9, "A#": 10, Bb: 10, B: 11,
};

export function noteFreq(note: string): number {
  const m = /^([A-G][#b]?)(-?\d)$/.exec(note.trim());
  if (!m) return 130.81;
  const midi = (SEMI[m[1]] ?? 0) + (parseInt(m[2], 10) + 1) * 12;
  return 440 * Math.pow(2, (midi - 69) / 12);
}

export const isSharp = (note: string) => note.includes("#");

function noise(ctx: BaseAudioContext, dur: number): AudioBufferSourceNode {
  const len = Math.max(1, Math.ceil(ctx.sampleRate * dur));
  const b = ctx.createBuffer(1, len, ctx.sampleRate);
  const d = b.getChannelData(0);
  for (let i = 0; i < len; i++) d[i] = Math.random() * 2 - 1;
  const s = ctx.createBufferSource();
  s.buffer = b;
  return s;
}

export function scheduleDrum(ctx: BaseAudioContext, dest: AudioNode, id: DrumTrackId, t: number, gain: number) {
  const g = ctx.createGain();
  g.connect(dest);
  if (id === "kick") {
    const o = ctx.createOscillator();
    o.type = "sine";
    o.frequency.setValueAtTime(150, t);
    o.frequency.exponentialRampToValueAtTime(45, t + 0.12);
    g.gain.setValueAtTime(gain, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.35);
    o.connect(g);
    o.start(t);
    o.stop(t + 0.36);
  } else if (id === "snare") {
    const n = noise(ctx, 0.2);
    const hp = ctx.createBiquadFilter();
    hp.type = "highpass";
    hp.frequency.value = 1200;
    g.gain.setValueAtTime(gain, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.2);
    n.connect(hp).connect(g);
    n.start(t);
    n.stop(t + 0.2);
    const o = ctx.createOscillator();
    o.type = "triangle";
    o.frequency.value = 180;
    const og = ctx.createGain();
    og.gain.setValueAtTime(gain * 0.5, t);
    og.gain.exponentialRampToValueAtTime(0.001, t + 0.12);
    o.connect(og).connect(dest);
    o.start(t);
    o.stop(t + 0.12);
  } else if (id === "hihat" || id === "openhat" || id === "ride" || id === "crash") {
    const dur = id === "hihat" ? 0.05 : id === "openhat" ? 0.3 : id === "ride" ? 0.5 : 1.0;
    const hpFreq = id === "crash" ? 4000 : id === "ride" ? 5000 : 7000;
    const n = noise(ctx, dur);
    const hp = ctx.createBiquadFilter();
    hp.type = "highpass";
    hp.frequency.value = hpFreq;
    g.gain.setValueAtTime(gain * 0.7, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + dur);
    n.connect(hp).connect(g);
    n.start(t);
    n.stop(t + dur);
  } else if (id === "clap") {
    [0, 0.01, 0.02].forEach((d) => {
      const n = noise(ctx, 0.06);
      const bp = ctx.createBiquadFilter();
      bp.type = "bandpass";
      bp.frequency.value = 1500;
      const cg = ctx.createGain();
      cg.gain.setValueAtTime(gain * 0.6, t + d);
      cg.gain.exponentialRampToValueAtTime(0.001, t + d + 0.06);
      n.connect(bp).connect(cg).connect(dest);
      n.start(t + d);
      n.stop(t + d + 0.06);
    });
  } else if (id === "tom") {
    const o = ctx.createOscillator();
    o.type = "sine";
    o.frequency.setValueAtTime(200, t);
    o.frequency.exponentialRampToValueAtTime(90, t + 0.2);
    g.gain.setValueAtTime(gain, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.3);
    o.connect(g);
    o.start(t);
    o.stop(t + 0.31);
  } else if (id === "rimshot") {
    const o = ctx.createOscillator();
    o.type = "triangle";
    o.frequency.value = 330;
    g.gain.setValueAtTime(gain, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.05);
    o.connect(g);
    o.start(t);
    o.stop(t + 0.06);
  } else {
    // cowbell — two square tones
    [540, 800].forEach((f) => {
      const o = ctx.createOscillator();
      o.type = "square";
      o.frequency.value = f;
      const og = ctx.createGain();
      og.gain.setValueAtTime(gain * 0.4, t);
      og.gain.exponentialRampToValueAtTime(0.001, t + 0.25);
      o.connect(og).connect(dest);
      o.start(t);
      o.stop(t + 0.26);
    });
  }
}

// How each melodic instrument sounds when a note is held: how fast it starts,
// how far it fades while held (piano and guitar die away, bass and synth hold),
// and its natural length when no length is given.
const VOICE: Record<MelodicTrackId, { attack: number; sustain: number; natural: number }> = {
  piano: { attack: 0.01, sustain: 0.3, natural: 0.45 },
  guitar: { attack: 0.005, sustain: 0.25, natural: 0.5 },
  bass: { attack: 0.005, sustain: 0.7, natural: 0.35 },
  synth: { attack: 0.02, sustain: 0.85, natural: 0.45 },
};
const RELEASE = 0.12;

/** Play one note. `dur` is how long it's held in seconds (defaults to the
 *  instrument's natural length). */
export function scheduleMelodic(ctx: BaseAudioContext, dest: AudioNode, id: MelodicTrackId, freq: number, t: number, gain: number, dur?: number) {
  const v = VOICE[id];
  const end = t + Math.max(0.05, dur ?? v.natural);
  const stopAt = end + RELEASE + 0.02;
  const g = ctx.createGain();
  g.connect(dest);
  g.gain.setValueAtTime(0.001, t);
  g.gain.linearRampToValueAtTime(gain, t + v.attack);
  g.gain.exponentialRampToValueAtTime(Math.max(0.001, gain * v.sustain), end);
  g.gain.exponentialRampToValueAtTime(0.001, end + RELEASE);
  const osc = (type: OscillatorType, f: number, to: AudioNode, level = 1) => {
    const o = ctx.createOscillator();
    o.type = type;
    o.frequency.value = f;
    if (level === 1) o.connect(to);
    else {
      const og = ctx.createGain();
      og.gain.value = level;
      o.connect(og).connect(to);
    }
    o.start(t);
    o.stop(stopAt);
  };
  if (id === "piano") {
    osc("triangle", freq, g);
    osc("sine", freq * 2, g, 0.3);
  } else if (id === "guitar") {
    const lp = ctx.createBiquadFilter();
    lp.type = "lowpass";
    lp.frequency.setValueAtTime(3200, t);
    lp.frequency.exponentialRampToValueAtTime(700, Math.min(end, t + 0.4));
    lp.connect(g);
    osc("sawtooth", freq, lp);
    osc("sawtooth", freq * 1.005, lp);
  } else if (id === "bass") {
    osc("triangle", freq / 2, g);
  } else {
    // synth lead: saw + sub through a lowpass
    const lp = ctx.createBiquadFilter();
    lp.type = "lowpass";
    lp.frequency.value = 1600;
    lp.connect(g);
    osc("sawtooth", freq, lp);
    osc("sawtooth", freq / 2, lp, 0.4);
  }
}
