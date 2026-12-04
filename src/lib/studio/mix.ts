/**
 * The studio's mixer (Web Audio, no outside services): voice, music and
 * sound-effect tracks with level, start time, loop, fades and effects
 * (bass, treble, echo, reverb). Music dips under the voice when ducking is
 * on. The same graph plays the preview live and renders the saved WAV.
 */

export type TrackRole = "voice" | "music" | "sfx";

export type Effects = {
  bass: number; // dB, -12 to 12
  treble: number; // dB, -12 to 12
  echo: number; // 0 to 1 (how loud the repeats are)
  echoTime: number; // seconds between repeats, 0.1 to 1
  reverb: number; // 0 to 1 (how much room)
};

export type Track = {
  id: string;
  role: TrackRole;
  name: string;
  buffer: AudioBuffer;
  level: number; // 0 to 1.5
  start: number; // seconds into the mix
  loop: boolean; // repeat to fill the mix (music)
  fadeIn: number; // seconds
  fadeOut: number; // seconds
  fx: Effects;
};

export type MixSettings = {
  duck: boolean; // music dips while someone speaks
  duckDepth: number; // 0 to 1: how far it dips (0.7 = to 30%)
  normalize: boolean; // even out the saved file's volume
};

export const SR = 44100;
export const TAIL = 0.5; // seconds after the last sound, for echoes to ring out
export const NO_FX: Effects = { bass: 0, treble: 0, echo: 0, echoTime: 0.35, reverb: 0 };
export const DEFAULT_MIX: MixSettings = { duck: true, duckDepth: 0.65, normalize: true };

export const newTrack = (role: TrackRole, name: string, buffer: AudioBuffer, start = 0): Track => ({
  id: crypto.randomUUID(), role, name, buffer, start,
  level: role === "music" ? 0.35 : role === "sfx" ? 0.8 : 1,
  loop: role === "music",
  fadeIn: role === "music" ? 1 : 0,
  fadeOut: role === "music" ? 1.5 : 0,
  fx: { ...NO_FX },
});

// How long the mix runs: to the end of the last voice, plus a short tail.
// Looping music fills that time. With no voice, to the end of the longest
// track (looping music counted once).
export function mixLength(tracks: Track[]): number {
  const end = (t: Track) => t.start + t.buffer.duration;
  const voices = tracks.filter((t) => t.role === "voice");
  const base = voices.length ? voices : tracks;
  return base.length ? Math.max(...base.map(end)) + TAIL : 0;
}

// When someone is speaking: [start, end] windows (seconds in the mix) from
// the voice tracks' loudness, with short pauses joined up.
export function speechWindows(tracks: Track[]): [number, number][] {
  const out: [number, number][] = [];
  for (const t of tracks.filter((x) => x.role === "voice" && x.level > 0)) {
    const data = t.buffer.getChannelData(0);
    const frame = Math.floor(t.buffer.sampleRate * 0.05);
    const rms: number[] = [];
    for (let i = 0; i + frame <= data.length; i += frame) {
      let sum = 0;
      for (let j = i; j < i + frame; j++) sum += data[j] * data[j];
      rms.push(Math.sqrt(sum / frame));
    }
    const peak = Math.max(0.0001, ...rms);
    let open: number | null = null;
    rms.forEach((v, i) => {
      const at = t.start + i * 0.05;
      if (v > peak * 0.12) open ??= at;
      else if (open !== null) { out.push([open, at]); open = null; }
    });
    if (open !== null) out.push([open, t.start + rms.length * 0.05]);
  }
  out.sort((a, b) => a[0] - b[0]);
  const merged: [number, number][] = [];
  for (const w of out) {
    const last = merged[merged.length - 1];
    if (last && w[0] - last[1] < 0.8) last[1] = Math.max(last[1], w[1]);
    else merged.push([...w]);
  }
  return merged;
}

// A room's echo, made from fading noise (no impulse files needed).
function impulse(ctx: BaseAudioContext, size: number): AudioBuffer {
  const len = Math.floor(ctx.sampleRate * (0.6 + size * 2.4));
  const b = ctx.createBuffer(2, len, ctx.sampleRate);
  for (let ch = 0; ch < 2; ch++) {
    const d = b.getChannelData(ch);
    for (let i = 0; i < len; i++) d[i] = (Math.random() * 2 - 1) * Math.pow(1 - i / len, 2.5);
  }
  return b;
}

// Builds every track into `ctx` starting at `at` (context time). Returns the
// sources (to stop a preview) and the mix length.
export function buildMix(ctx: BaseAudioContext, tracks: Track[], settings: MixSettings, at: number) {
  const length = mixLength(tracks);
  const master = ctx.createGain();
  master.connect(ctx.destination);
  const speech = settings.duck ? speechWindows(tracks) : [];
  const sources: AudioBufferSourceNode[] = [];

  for (const t of tracks) {
    if (t.start >= length) continue;
    const src = ctx.createBufferSource();
    src.buffer = t.buffer;
    src.loop = t.loop;
    const begin = at + t.start;
    const stop = at + (t.loop ? length : Math.min(length, t.start + t.buffer.duration));

    // Level with fades.
    const level = ctx.createGain();
    const fadeIn = Math.min(t.fadeIn, (stop - begin) / 2);
    const fadeOut = Math.min(t.fadeOut, (stop - begin) / 2);
    level.gain.setValueAtTime(fadeIn > 0 ? 0 : t.level, begin);
    if (fadeIn > 0) level.gain.linearRampToValueAtTime(t.level, begin + fadeIn);
    if (fadeOut > 0) {
      level.gain.setValueAtTime(t.level, stop - fadeOut);
      level.gain.linearRampToValueAtTime(0, stop);
    }

    // Music dips while someone speaks.
    const duck = ctx.createGain();
    if (t.role === "music" && speech.length) {
      const low = 1 - settings.duckDepth;
      duck.gain.setValueAtTime(1, at);
      for (const [s, e] of speech) {
        duck.gain.setValueAtTime(1, Math.max(at, at + s - 0.25));
        duck.gain.linearRampToValueAtTime(low, at + s);
        duck.gain.setValueAtTime(low, at + e);
        duck.gain.linearRampToValueAtTime(1, at + e + 0.4);
      }
    }

    // Tone: bass and treble shelves.
    const bass = ctx.createBiquadFilter();
    bass.type = "lowshelf";
    bass.frequency.value = 200;
    bass.gain.value = t.fx.bass;
    const treble = ctx.createBiquadFilter();
    treble.type = "highshelf";
    treble.frequency.value = 3500;
    treble.gain.value = t.fx.treble;

    src.connect(level).connect(duck).connect(bass).connect(treble);
    treble.connect(master);

    if (t.fx.echo > 0) {
      const delay = ctx.createDelay(1.5);
      delay.delayTime.value = t.fx.echoTime;
      const feedback = ctx.createGain();
      feedback.gain.value = 0.25 + t.fx.echo * 0.35;
      const wet = ctx.createGain();
      wet.gain.value = t.fx.echo * 0.6;
      treble.connect(delay);
      delay.connect(feedback).connect(delay);
      delay.connect(wet).connect(master);
    }
    if (t.fx.reverb > 0) {
      const conv = ctx.createConvolver();
      conv.buffer = impulse(ctx, t.fx.reverb);
      const wet = ctx.createGain();
      wet.gain.value = t.fx.reverb * 0.5;
      treble.connect(conv).connect(wet).connect(master);
    }

    src.start(begin);
    src.stop(stop);
    sources.push(src);
  }
  return { sources, length };
}

// Renders the mix to a buffer, evened out when settings.normalize is on.
export async function renderMix(tracks: Track[], settings: MixSettings): Promise<AudioBuffer> {
  const length = mixLength(tracks);
  const echoTail = tracks.some((t) => t.fx.echo > 0 || t.fx.reverb > 0) ? 2 : 0;
  const ctx = new OfflineAudioContext(2, Math.max(1, Math.ceil((length + echoTail) * SR)), SR);
  buildMix(ctx, tracks, settings, 0);
  const out = await ctx.startRendering();
  if (settings.normalize) normalize(out);
  return out;
}

// Brings the loudness to a steady level for phone playback (about -16 dB
// average), without letting peaks clip.
export function normalize(buf: AudioBuffer) {
  let peak = 0;
  let sum = 0;
  let n = 0;
  for (let ch = 0; ch < buf.numberOfChannels; ch++) {
    const d = buf.getChannelData(ch);
    for (let i = 0; i < d.length; i++) {
      const v = Math.abs(d[i]);
      if (v > peak) peak = v;
      sum += d[i] * d[i];
      n++;
    }
  }
  if (!peak || !n) return;
  const rms = Math.sqrt(sum / n);
  const gain = Math.min(0.16 / Math.max(rms, 1e-4), 0.95 / peak);
  for (let ch = 0; ch < buf.numberOfChannels; ch++) {
    const d = buf.getChannelData(ch);
    for (let i = 0; i < d.length; i++) d[i] *= gain;
  }
}
