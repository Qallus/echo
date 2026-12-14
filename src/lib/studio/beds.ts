/**
 * Background beds: continuous textures (rain, ocean, café and so on) that
 * play under a whole beat. Made with Web Audio from noise and tones, no
 * recordings. A bed plays for a set length with a short fade at each end, so
 * back-to-back loops crossfade instead of clicking.
 */

export type BedId = "rain" | "ocean" | "cafe" | "vinyl" | "room" | "drone";

export const BEDS: { id: BedId; label: string; hint: string }[] = [
  { id: "rain", label: "Rain", hint: "Steady rain with drops" },
  { id: "ocean", label: "Ocean waves", hint: "Slow waves rolling in and out" },
  { id: "cafe", label: "Café", hint: "Low chatter and the odd cup clink" },
  { id: "vinyl", label: "Vinyl crackle", hint: "Record hiss and pops, for a lo-fi feel" },
  { id: "room", label: "Room tone", hint: "A quiet, warm room. Fills silence without being noticed" },
  { id: "drone", label: "Warm drone", hint: "A soft, slowly moving low chord. Pick its key to match your beat" },
];

/** Keys for beds that have a pitch (the drone): semitones above C. */
export const BED_KEYS = ["C", "C#", "D", "D#", "E", "F", "F#", "G", "G#", "A", "A#", "B"];
export const hasKey = (id: BedId) => id === "drone";
export const isBed = (v: unknown): v is BedId => BEDS.some((b) => b.id === v);
export const bedLabel = (id: BedId) => BEDS.find((b) => b.id === id)?.label ?? id;

/** Crossfade at each end, in seconds. */
export const BED_FADE = 0.15;

// Noise is made once per audio context and looped.
const noiseCache = new WeakMap<BaseAudioContext, { white: AudioBuffer; brown: AudioBuffer }>();
function noiseBuffers(ctx: BaseAudioContext) {
  let n = noiseCache.get(ctx);
  if (!n) {
    const len = ctx.sampleRate * 3;
    const white = ctx.createBuffer(1, len, ctx.sampleRate);
    const brown = ctx.createBuffer(1, len, ctx.sampleRate);
    const w = white.getChannelData(0);
    const b = brown.getChannelData(0);
    let last = 0;
    for (let i = 0; i < len; i++) {
      w[i] = Math.random() * 2 - 1;
      last = (last + 0.02 * w[i]) / 1.02;
      b[i] = last * 3.5;
    }
    n = { white, brown };
    noiseCache.set(ctx, n);
  }
  return n;
}

/** Repeatable random numbers, so a bed sounds the same each time. */
function rng(seed: number) {
  return () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** Play a bed from t for dur seconds at the given level. `key` (0 = C … 11 = B) tunes the drone. */
export function scheduleBed(ctx: BaseAudioContext, dest: AudioNode, id: BedId, t: number, dur: number, gain: number, key = 0) {
  const end = t + dur;
  const out = ctx.createGain();
  out.gain.setValueAtTime(0, t);
  out.gain.linearRampToValueAtTime(gain, t + BED_FADE);
  out.gain.setValueAtTime(gain, Math.max(t + BED_FADE, end - BED_FADE));
  out.gain.linearRampToValueAtTime(0, end);
  out.connect(dest);
  const { white, brown } = noiseBuffers(ctx);
  const rand = rng(id.length * 7919 + Math.round(dur * 1000));

  /** Looped noise through a filter, at a level. Returns the level node. */
  const bed = (buf: AudioBuffer, type: BiquadFilterType, freq: number, level: number, q = 0.7) => {
    const s = ctx.createBufferSource();
    s.buffer = buf;
    s.loop = true;
    const f = ctx.createBiquadFilter();
    f.type = type;
    f.frequency.value = freq;
    f.Q.value = q;
    const g = ctx.createGain();
    g.gain.value = level;
    s.connect(f).connect(g).connect(out);
    s.start(t, rand() * 2);
    s.stop(end);
    return g;
  };
  /** A slow wobble added to a parameter. */
  const lfo = (param: AudioParam, rate: number, depth: number) => {
    const o = ctx.createOscillator();
    o.frequency.value = rate;
    const d = ctx.createGain();
    d.gain.value = depth;
    o.connect(d).connect(param);
    o.start(t);
    o.stop(end);
  };
  /** Short noise bursts at random times (drops, crackle). */
  const bursts = (perSecond: number, len: number, type: BiquadFilterType, lo: number, hi: number, gLo: number, gHi: number) => {
    const n = Math.round(dur * perSecond);
    for (let i = 0; i < n; i++) {
      const at = t + BED_FADE + rand() * Math.max(0, dur - 2 * BED_FADE - len);
      const s = ctx.createBufferSource();
      s.buffer = white;
      const f = ctx.createBiquadFilter();
      f.type = type;
      f.frequency.value = lo + rand() * (hi - lo);
      const g = ctx.createGain();
      g.gain.setValueAtTime(gLo + rand() * (gHi - gLo), at);
      g.gain.exponentialRampToValueAtTime(0.001, at + len);
      s.connect(f).connect(g).connect(out);
      s.start(at, rand() * 2, len);
    }
  };
  const tone = (type: OscillatorType, freq: number, level: number, to: AudioNode) => {
    const o = ctx.createOscillator();
    o.type = type;
    o.frequency.value = freq;
    const g = ctx.createGain();
    g.gain.value = level;
    o.connect(g).connect(to);
    o.start(t);
    o.stop(end);
    return o;
  };

  if (id === "rain") {
    bed(white, "bandpass", 3500, 0.35, 0.5);
    bed(brown, "lowpass", 400, 0.35);
    bursts(14, 0.02, "bandpass", 2000, 6000, 0.08, 0.35);
  } else if (id === "ocean") {
    const swell = bed(brown, "lowpass", 700, 0.55);
    lfo(swell.gain, 0.11, 0.4);
    const foam = bed(white, "highpass", 1500, 0.07);
    lfo(foam.gain, 0.11, 0.06);
  } else if (id === "cafe") {
    const talk = bed(brown, "bandpass", 500, 0.9, 0.8);
    lfo(talk.gain, 0.7, 0.2);
    lfo(talk.gain, 1.3, 0.15);
    bed(white, "bandpass", 1200, 0.03, 0.6);
    const clinks = Math.round(dur * 0.35);
    for (let i = 0; i < clinks; i++) {
      const at = t + BED_FADE + rand() * Math.max(0, dur - 2 * BED_FADE - 0.4);
      const f = 2500 + rand() * 1700;
      for (const [mult, level] of [[1, 0.06], [2.7, 0.02]] as const) {
        const o = ctx.createOscillator();
        o.frequency.value = f * mult;
        const g = ctx.createGain();
        g.gain.setValueAtTime(level, at);
        g.gain.exponentialRampToValueAtTime(0.0005, at + 0.35);
        o.connect(g).connect(out);
        o.start(at);
        o.stop(at + 0.36);
      }
    }
  } else if (id === "vinyl") {
    bed(white, "highpass", 3000, 0.04);
    bursts(10, 0.003, "highpass", 1500, 4000, 0.15, 0.6);
    bursts(1.2, 0.012, "lowpass", 500, 1000, 0.3, 0.6);
  } else if (id === "room") {
    bed(brown, "lowpass", 250, 0.25);
    bed(white, "bandpass", 900, 0.008, 0.3);
  } else {
    // root, fifth and octave (C2, G2, C3 in C), each doubled and slightly detuned, through a slowly moving filter
    const lp = ctx.createBiquadFilter();
    lp.type = "lowpass";
    lp.frequency.value = 650;
    lp.connect(out);
    lfo(lp.frequency, 0.05, 220);
    const k = Math.pow(2, (Math.round(key) % 12) / 12);
    for (const f of [65.41 * k, 98 * k, 130.81 * k]) {
      tone("sawtooth", f * 0.998, 0.09, lp);
      tone("sawtooth", f * 1.002, 0.09, lp);
    }
  }
}
