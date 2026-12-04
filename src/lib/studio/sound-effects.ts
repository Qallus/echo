/**
 * Built-in sound effects, synthesized with Web Audio like the Drum Machine's
 * instruments, so there are no files to license and nothing to pay for.
 */

import { SR } from "./mix";

export const SOUND_EFFECTS = [
  { id: "chime", label: "Chime" },
  { id: "doorbell", label: "Doorbell" },
  { id: "ding", label: "Ding" },
  { id: "notification", label: "Notification" },
  { id: "success", label: "Success" },
  { id: "pop", label: "Pop" },
  { id: "whoosh", label: "Whoosh" },
  { id: "riser", label: "Riser" },
  { id: "ring", label: "Phone ring" },
] as const;
export type SoundEffectId = (typeof SOUND_EFFECTS)[number]["id"];

const LENGTH: Record<SoundEffectId, number> = {
  chime: 2.2, doorbell: 1.8, ding: 1.4, notification: 0.8, success: 1.2, pop: 0.25, whoosh: 0.9, riser: 2.2, ring: 2.1,
};

// A bell-like tone: a sine with a quieter overtone, fading out.
function bell(ctx: BaseAudioContext, freq: number, t: number, dur: number, gain = 0.5) {
  for (const [mult, g] of [[1, 1], [2.76, 0.25], [5.4, 0.08]] as const) {
    const o = ctx.createOscillator();
    o.type = "sine";
    o.frequency.value = freq * mult;
    const env = ctx.createGain();
    env.gain.setValueAtTime(0, t);
    env.gain.linearRampToValueAtTime(gain * g, t + 0.005);
    env.gain.exponentialRampToValueAtTime(0.0001, t + dur / mult ** 0.3);
    o.connect(env).connect(ctx.destination);
    o.start(t);
    o.stop(t + dur);
  }
}

function tone(ctx: BaseAudioContext, type: OscillatorType, freq: number, t: number, dur: number, gain = 0.3) {
  const o = ctx.createOscillator();
  o.type = type;
  o.frequency.value = freq;
  const env = ctx.createGain();
  env.gain.setValueAtTime(0, t);
  env.gain.linearRampToValueAtTime(gain, t + 0.01);
  env.gain.exponentialRampToValueAtTime(0.0001, t + dur);
  o.connect(env).connect(ctx.destination);
  o.start(t);
  o.stop(t + dur);
  return o;
}

function noise(ctx: BaseAudioContext, dur: number) {
  const b = ctx.createBuffer(1, Math.ceil(ctx.sampleRate * dur), ctx.sampleRate);
  const d = b.getChannelData(0);
  for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
  const s = ctx.createBufferSource();
  s.buffer = b;
  return s;
}

// A filtered noise sweep (whoosh or riser).
function sweep(ctx: BaseAudioContext, dur: number, from: number, to: number, peakAt: number) {
  const n = noise(ctx, dur);
  const bp = ctx.createBiquadFilter();
  bp.type = "bandpass";
  bp.Q.value = 1.2;
  bp.frequency.setValueAtTime(from, 0);
  bp.frequency.exponentialRampToValueAtTime(to, dur);
  const env = ctx.createGain();
  env.gain.setValueAtTime(0.0001, 0);
  env.gain.exponentialRampToValueAtTime(0.7, peakAt);
  env.gain.exponentialRampToValueAtTime(0.0001, dur);
  n.connect(bp).connect(env).connect(ctx.destination);
  n.start(0);
}

const DRAW: Record<SoundEffectId, (ctx: BaseAudioContext) => void> = {
  chime: (c) => [784, 988, 1175, 1568].forEach((f, i) => bell(c, f, i * 0.18, 1.6, 0.35)),
  doorbell: (c) => { bell(c, 659, 0, 1.2, 0.5); bell(c, 523, 0.55, 1.2, 0.5); },
  ding: (c) => bell(c, 1319, 0, 1.4, 0.55),
  notification: (c) => { tone(c, "sine", 880, 0, 0.25, 0.35); tone(c, "sine", 1320, 0.12, 0.6, 0.35); },
  success: (c) => [523, 659, 784, 1047].forEach((f, i) => tone(c, "triangle", f, i * 0.09, 0.6, 0.3)),
  pop: (c) => {
    const o = tone(c, "sine", 600, 0, 0.18, 0.6);
    o.frequency.setValueAtTime(900, 0);
    o.frequency.exponentialRampToValueAtTime(180, 0.12);
  },
  whoosh: (c) => sweep(c, 0.9, 300, 4000, 0.35),
  riser: (c) => {
    sweep(c, 2.2, 200, 6000, 2.0);
    const o = tone(c, "sawtooth", 110, 0, 2.2, 0.08);
    o.frequency.setValueAtTime(110, 0);
    o.frequency.exponentialRampToValueAtTime(880, 2.1);
  },
  // A two-tone phone ring (440 + 480 Hz with a fast warble), twice.
  ring: (c) => {
    for (const start of [0, 1.1]) {
      for (const f of [440, 480]) {
        const o = c.createOscillator();
        o.frequency.value = f;
        const env = c.createGain();
        env.gain.setValueAtTime(0.12, start);
        env.gain.setValueAtTime(0, start + 0.8);
        const warble = c.createOscillator();
        warble.frequency.value = 20;
        const depth = c.createGain();
        depth.gain.value = 0.08;
        warble.connect(depth).connect(env.gain);
        o.connect(env).connect(c.destination);
        o.start(start);
        o.stop(start + 0.8);
        warble.start(start);
        warble.stop(start + 0.8);
      }
    }
  },
};

const cache = new Map<SoundEffectId, Promise<AudioBuffer>>();

// The effect as audio, made once and reused.
export function renderSoundEffect(id: SoundEffectId): Promise<AudioBuffer> {
  let p = cache.get(id);
  if (!p) {
    const ctx = new OfflineAudioContext(2, Math.ceil(LENGTH[id] * SR), SR);
    DRAW[id](ctx);
    p = ctx.startRendering();
    cache.set(id, p);
  }
  return p;
}

export const soundEffectLabel = (id: string) => SOUND_EFFECTS.find((s) => s.id === id)?.label ?? "Sound effect";
