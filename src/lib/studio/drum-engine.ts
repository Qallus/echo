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

export type MelodicTrackId = "piano" | "guitar" | "bass" | "synth" | "epiano" | "strings" | "pad" | "pluck" | "bells" | "sub";

/** Drum kits: the same ten drums, made with different sounds. */
export type KitId = "classic" | "808" | "electronic" | "lofi" | "percussion";
export const KITS: { id: KitId; label: string; hint: string }[] = [
  { id: "classic", label: "Classic", hint: "Clean, all-round drums" },
  { id: "808", label: "808", hint: "Long booming kick and metallic hats, for trap and hip-hop" },
  { id: "electronic", label: "Electronic", hint: "Punchy kick with a click and bright snare, for dance" },
  { id: "lofi", label: "Lo-fi", hint: "Soft, dusty and muffled, for chill beats" },
  { id: "percussion", label: "Percussion", hint: "Hand drums, shaker, tambourine and more, for Latin and acoustic grooves" },
];

/** Row names a kit uses instead of the usual drum names. */
const KIT_ROWS: Partial<Record<KitId, Partial<Record<DrumTrackId, string>>>> = {
  percussion: {
    kick: "Low conga", snare: "High conga", hihat: "Shaker", openhat: "Tambourine", clap: "Hand clap",
    tom: "Bongo", rimshot: "Clave", cowbell: "Cowbell", ride: "Triangle", crash: "Chimes",
  },
};
export const drumLabel = (kit: KitId, id: DrumTrackId) => KIT_ROWS[kit]?.[id] ?? DRUMS.find((d) => d.id === id)?.label ?? id;
export const isKit = (v: unknown): v is KitId => KITS.some((k) => k.id === v);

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
  { id: "epiano", label: "Electric piano" },
  { id: "strings", label: "Strings" },
  { id: "pad", label: "Pad" },
  { id: "pluck", label: "Pluck" },
  { id: "bells", label: "Bells" },
  { id: "sub", label: "808 sub bass" },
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

/** Play one drum hit from a kit. */
export function scheduleDrum(ctx: BaseAudioContext, dest: AudioNode, id: DrumTrackId, t: number, gain: number, kit: KitId = "classic") {
  if (kit === "808" && drum808(ctx, dest, id, t, gain)) return;
  if (kit === "electronic" && drumElectronic(ctx, dest, id, t, gain)) return;
  if (kit === "percussion" && drumPercussion(ctx, dest, id, t, gain)) return;
  if (kit === "lofi") {
    // The classic kit, softened and muffled.
    const cymbal = id === "hihat" || id === "openhat" || id === "ride" || id === "crash";
    const lp = ctx.createBiquadFilter();
    lp.type = "lowpass";
    lp.frequency.value = id === "kick" || id === "tom" ? 900 : cymbal ? 9000 : 3200;
    lp.Q.value = 0.4;
    lp.connect(dest);
    return classicDrum(ctx, lp, id, t, gain * (cymbal ? 0.55 : 0.85), id === "snare" ? 1.6 : 1);
  }
  classicDrum(ctx, dest, id, t, gain);
}

/** A short envelope on a gain node, connected to dest. */
function env(ctx: BaseAudioContext, dest: AudioNode, t: number, gain: number, decay: number) {
  const g = ctx.createGain();
  g.gain.setValueAtTime(gain, t);
  g.gain.exponentialRampToValueAtTime(0.001, t + decay);
  g.connect(dest);
  return g;
}

function sweep(ctx: BaseAudioContext, to: AudioNode, t: number, from: number, end: number, over: number, dur: number, type: OscillatorType = "sine") {
  const o = ctx.createOscillator();
  o.type = type;
  o.frequency.setValueAtTime(from, t);
  o.frequency.exponentialRampToValueAtTime(end, t + over);
  o.connect(to);
  o.start(t);
  o.stop(t + dur + 0.01);
}

function noiseHit(ctx: BaseAudioContext, to: AudioNode, t: number, dur: number, type: BiquadFilterType, freq: number, q = 0.7) {
  const n = noise(ctx, dur);
  const f = ctx.createBiquadFilter();
  f.type = type;
  f.frequency.value = freq;
  f.Q.value = q;
  n.connect(f).connect(to);
  n.start(t);
  n.stop(t + dur);
}

/** Six detuned square waves: the metallic sound of drum-machine cymbals. */
function metal(ctx: BaseAudioContext, to: AudioNode, t: number, dur: number) {
  const bp = ctx.createBiquadFilter();
  bp.type = "bandpass";
  bp.frequency.value = 10000;
  const hp = ctx.createBiquadFilter();
  hp.type = "highpass";
  hp.frequency.value = 7000;
  bp.connect(hp).connect(to);
  for (const r of [2, 3, 4.16, 5.43, 6.79, 8.21]) {
    const o = ctx.createOscillator();
    o.type = "square";
    o.frequency.value = 40 * r;
    const og = ctx.createGain();
    og.gain.value = 0.5;
    o.connect(og).connect(bp);
    o.start(t);
    o.stop(t + dur + 0.01);
  }
}

/** The 808 kit. Returns false for drums it leaves to the classic kit. */
function drum808(ctx: BaseAudioContext, dest: AudioNode, id: DrumTrackId, t: number, gain: number): boolean {
  if (id === "kick") sweep(ctx, env(ctx, dest, t, gain * 1.1, 0.9), t, 110, 42, 0.08, 0.9);
  else if (id === "snare") {
    noiseHit(ctx, env(ctx, dest, t, gain * 0.8, 0.22), t, 0.22, "highpass", 1800);
    sweep(ctx, env(ctx, dest, t, gain * 0.6, 0.15), t, 240, 180, 0.05, 0.15, "triangle");
  } else if (id === "hihat") metal(ctx, env(ctx, dest, t, gain * 0.9, 0.05), t, 0.05);
  else if (id === "openhat") metal(ctx, env(ctx, dest, t, gain * 0.8, 0.35), t, 0.35);
  else if (id === "crash") metal(ctx, env(ctx, dest, t, gain * 0.8, 1.2), t, 1.2);
  else if (id === "clap") {
    [0, 0.012, 0.024, 0.036].forEach((d) => noiseHit(ctx, env(ctx, dest, t + d, gain * 0.55, 0.05), t + d, 0.05, "bandpass", 1100, 1.2));
    noiseHit(ctx, env(ctx, dest, t + 0.04, gain * 0.35, 0.25), t + 0.04, 0.25, "bandpass", 1100, 1.2);
  } else if (id === "tom") sweep(ctx, env(ctx, dest, t, gain, 0.45), t, 160, 110, 0.3, 0.45);
  else if (id === "rimshot") {
    sweep(ctx, env(ctx, dest, t, gain * 0.8, 0.04), t, 1700, 1700, 0.01, 0.04, "triangle");
    sweep(ctx, env(ctx, dest, t, gain * 0.5, 0.03), t, 480, 480, 0.01, 0.03, "square");
  } else return false;
  return true;
}

/** The electronic kit. Returns false for drums it leaves to the classic kit. */
function drumElectronic(ctx: BaseAudioContext, dest: AudioNode, id: DrumTrackId, t: number, gain: number): boolean {
  if (id === "kick") {
    sweep(ctx, env(ctx, dest, t, gain * 1.1, 0.4), t, 220, 50, 0.06, 0.4);
    noiseHit(ctx, env(ctx, dest, t, gain * 0.5, 0.01), t, 0.012, "highpass", 3000);
  } else if (id === "snare") {
    noiseHit(ctx, env(ctx, dest, t, gain * 0.9, 0.25), t, 0.25, "highpass", 2500);
    sweep(ctx, env(ctx, dest, t, gain * 0.7, 0.1), t, 330, 190, 0.05, 0.1, "triangle");
  } else if (id === "hihat") noiseHit(ctx, env(ctx, dest, t, gain * 0.7, 0.07), t, 0.07, "highpass", 9000);
  else if (id === "openhat") metal(ctx, env(ctx, dest, t, gain * 0.7, 0.45), t, 0.45);
  else if (id === "clap") {
    [0, 0.008, 0.018].forEach((d) => noiseHit(ctx, env(ctx, dest, t + d, gain * 0.7, 0.04), t + d, 0.04, "bandpass", 1800, 1.5));
    noiseHit(ctx, env(ctx, dest, t + 0.02, gain * 0.4, 0.3), t + 0.02, 0.3, "bandpass", 1800, 1.5);
  } else return false;
  return true;
}

/** Plain sine partials ringing out together (triangle, chimes, wood). */
function ring(ctx: BaseAudioContext, dest: AudioNode, t: number, gain: number, decay: number, partials: [number, number][]) {
  const g = env(ctx, dest, t, gain, decay);
  for (const [f, level] of partials) {
    const o = ctx.createOscillator();
    o.frequency.value = f;
    const og = ctx.createGain();
    og.gain.value = level;
    o.connect(og).connect(g);
    o.start(t);
    o.stop(t + decay + 0.01);
  }
}

/** The hand percussion kit. Returns false for drums it leaves to the classic kit (clap, cowbell). */
function drumPercussion(ctx: BaseAudioContext, dest: AudioNode, id: DrumTrackId, t: number, gain: number): boolean {
  if (id === "kick" || id === "snare" || id === "tom") {
    // hand drums: a tuned thump that settles into pitch, plus the slap of the hand
    const f = id === "kick" ? 190 : id === "snare" ? 300 : 440;
    const decay = id === "tom" ? 0.16 : 0.3;
    sweep(ctx, env(ctx, dest, t, gain, decay), t, f * 1.4, f, 0.02, decay);
    noiseHit(ctx, env(ctx, dest, t, gain * 0.3, 0.02), t, 0.02, "bandpass", 2500, 1);
  } else if (id === "hihat") {
    // shaker: soft start, short swish
    const g = ctx.createGain();
    g.gain.setValueAtTime(0.001, t);
    g.gain.linearRampToValueAtTime(gain * 0.7, t + 0.02);
    g.gain.exponentialRampToValueAtTime(0.001, t + 0.1);
    g.connect(dest);
    noiseHit(ctx, g, t, 0.1, "bandpass", 6000, 1.2);
  } else if (id === "openhat") {
    // tambourine: a jingle burst and its ring
    noiseHit(ctx, env(ctx, dest, t, gain * 0.8, 0.04), t, 0.04, "bandpass", 7500, 2);
    noiseHit(ctx, env(ctx, dest, t + 0.02, gain * 0.5, 0.3), t + 0.02, 0.3, "bandpass", 9000, 3);
  } else if (id === "rimshot") ring(ctx, dest, t, gain * 0.9, 0.07, [[2500, 1], [5100, 0.2]]);
  else if (id === "ride") ring(ctx, dest, t, gain * 0.5, 1.4, [[1300, 1], [3550, 0.4], [5950, 0.2]]);
  else if (id === "crash") {
    // chimes: a quick run of high bells
    [2093, 2349, 2637, 2960, 3136, 3520].forEach((f, i) => ring(ctx, dest, t + i * 0.045, gain * 0.25, 1.1, [[f, 1], [f * 2.76, 0.15]]));
  } else return false;
  return true;
}

function classicDrum(ctx: BaseAudioContext, dest: AudioNode, id: DrumTrackId, t: number, gain: number, stretch = 1) {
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
    const sd = 0.2 * stretch;
    const n = noise(ctx, sd);
    const hp = ctx.createBiquadFilter();
    hp.type = "highpass";
    hp.frequency.value = 1200;
    g.gain.setValueAtTime(gain, t);
    g.gain.exponentialRampToValueAtTime(0.001, t + sd);
    n.connect(hp).connect(g);
    n.start(t);
    n.stop(t + sd);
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
const VOICE: Record<MelodicTrackId, { attack: number; sustain: number; natural: number; release?: number }> = {
  piano: { attack: 0.01, sustain: 0.3, natural: 0.45 },
  guitar: { attack: 0.005, sustain: 0.25, natural: 0.5 },
  bass: { attack: 0.005, sustain: 0.7, natural: 0.35 },
  synth: { attack: 0.02, sustain: 0.85, natural: 0.45 },
  epiano: { attack: 0.005, sustain: 0.35, natural: 0.9, release: 0.25 },
  strings: { attack: 0.25, sustain: 0.9, natural: 1, release: 0.4 },
  pad: { attack: 0.5, sustain: 1, natural: 1.5, release: 0.8 },
  pluck: { attack: 0.002, sustain: 0.05, natural: 0.3, release: 0.08 },
  bells: { attack: 0.002, sustain: 0.12, natural: 1.2, release: 0.6 },
  sub: { attack: 0.005, sustain: 0.85, natural: 0.6, release: 0.15 },
};
const RELEASE = 0.12;

/** Play one note. `dur` is how long it's held in seconds (defaults to the
 *  instrument's natural length). */
export function scheduleMelodic(ctx: BaseAudioContext, dest: AudioNode, id: MelodicTrackId, freq: number, t: number, gain: number, dur?: number) {
  const v = VOICE[id];
  const end = t + Math.max(0.05, dur ?? v.natural);
  const rel = v.release ?? RELEASE;
  const stopAt = end + rel + 0.02;
  const g = ctx.createGain();
  g.connect(dest);
  g.gain.setValueAtTime(0.001, t);
  g.gain.linearRampToValueAtTime(gain, t + v.attack);
  g.gain.exponentialRampToValueAtTime(Math.max(0.001, gain * v.sustain), end);
  g.gain.exponentialRampToValueAtTime(0.001, end + rel);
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
  } else if (id === "epiano") {
    // soft body plus a short bell-like "tine" at the start
    osc("sine", freq, g);
    osc("triangle", freq * 2, g, 0.12);
    const tine = ctx.createGain();
    tine.gain.setValueAtTime(0.35, t);
    tine.gain.exponentialRampToValueAtTime(0.001, t + 0.15);
    tine.connect(g);
    osc("sine", freq * 7, tine);
  } else if (id === "strings" || id === "pad") {
    // detuned saws through a lowpass; the pad is darker with a sub layer
    const lp = ctx.createBiquadFilter();
    lp.type = "lowpass";
    lp.frequency.value = id === "pad" ? 900 : 2400;
    lp.connect(g);
    for (const c of [-7, 0, 7]) osc("sawtooth", freq * Math.pow(2, c / 1200), lp, 0.4);
    if (id === "pad") osc("square", freq / 2, lp, 0.25);
  } else if (id === "pluck") {
    const lp = ctx.createBiquadFilter();
    lp.type = "lowpass";
    lp.frequency.setValueAtTime(5000, t);
    lp.frequency.exponentialRampToValueAtTime(300, t + 0.25);
    lp.connect(g);
    osc("sawtooth", freq, lp);
    osc("square", freq * 1.003, lp, 0.4);
  } else if (id === "bells") {
    // inharmonic partials ring like a bell or glockenspiel
    osc("sine", freq, g);
    osc("sine", freq * 2.76, g, 0.45);
    osc("sine", freq * 5.4, g, 0.2);
  } else if (id === "sub") {
    // 808 bass: a low sine that drops into pitch, lightly overdriven so it's heard on small speakers
    const drive = ctx.createWaveShaper();
    const curve = new Float32Array(256);
    for (let i = 0; i < 256; i++) curve[i] = Math.tanh(((i / 255) * 2 - 1) * 2.5);
    drive.curve = curve;
    drive.connect(g);
    const o = ctx.createOscillator();
    o.type = "sine";
    o.frequency.setValueAtTime(freq * 1.8, t);
    o.frequency.exponentialRampToValueAtTime(freq, t + 0.05);
    o.connect(drive);
    o.start(t);
    o.stop(stopAt);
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
