"use client";

import { useEffect, useRef, useState } from "react";
import { Loader2, Play, Save, SlidersHorizontal, Square, Upload } from "lucide-react";
import { TrackRow } from "@/components/studio/track-row";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Pick } from "@/components/ui/pick";
import { Slider } from "@/components/ui/slider";
import { Switch } from "@/components/ui/switch";
import { decodeFile, decodeUrl } from "@/lib/studio/decode";
import { buildMix, DEFAULT_MIX, mixLength, newTrack, renderMix, SR, type MixSettings, type Track, type TrackRole } from "@/lib/studio/mix";
import { renderSoundEffect, SOUND_EFFECTS, type SoundEffectId } from "@/lib/studio/sound-effects";
import { SOUND_KINDS, STUDIO_KINDS, type StudioAudio, type StudioKind } from "@/lib/studio/types";
import { encodeWav } from "@/lib/studio/wav";

// The Mixer: blend any library recording with music and sound effects,
// set levels, timing, fades and effects, preview, and save a new recording.
// The originals are never changed.
export function Mixer({ library, tracks, onTracks, onSaved, bare }: {
  library: StudioAudio[]; tracks: Track[]; onTracks: (t: Track[]) => void; onSaved: (a: StudioAudio) => void;
  /** Leave out the card frame (used inside the Mixer bottom sheet). */
  bare?: boolean;
}) {
  const [settings, setSettings] = useState<MixSettings>(DEFAULT_MIX);
  const [loading, setLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [playing, setPlaying] = useState(false);
  const [saving, setSaving] = useState(false);
  const [saved, setSaved] = useState<string | null>(null);
  const [name, setName] = useState("");
  const [kind, setKind] = useState<StudioKind | "">("");
  const ctxRef = useRef<AudioContext | null>(null);
  const live = useRef<{ sources: AudioBufferSourceNode[]; timer: number } | null>(null);

  const playable = library.filter((a) => a.url && !a.archived_at);
  const voices = playable.filter((a) => !SOUND_KINDS.includes(a.kind));
  const music = playable.filter((a) => a.kind === "music");
  const effects = playable.filter((a) => a.kind === "sound_effect");
  const length = mixLength(tracks);
  const hasVoice = tracks.some((t) => t.role === "voice");

  const stop = () => {
    if (!live.current) return;
    for (const s of live.current.sources) { try { s.stop(); } catch { /* already stopped */ } }
    window.clearTimeout(live.current.timer);
    live.current = null;
    setPlaying(false);
  };
  useEffect(() => () => { stop(); void ctxRef.current?.close(); }, []);

  async function add(role: TrackRole, name: string, load: () => Promise<AudioBuffer>) {
    setLoading(true);
    setError(null);
    try {
      const buffer = await load();
      const start = role === "voice" && tracks.some((t) => t.role === "music") ? 1 : 0;
      onTracks([...tracks, newTrack(role, name, buffer, start)]);
    } catch (e) {
      setError(e instanceof Error ? e.message : "Couldn't load that audio.");
    } finally {
      setLoading(false);
    }
  }
  const addLibrary = (role: TrackRole, id: string) => {
    const a = playable.find((x) => x.id === id);
    if (a?.url) void add(role, a.name, () => decodeUrl(a.url!));
  };
  const addFile = (role: TrackRole, file: File | undefined) => {
    if (file) void add(role, file.name.replace(/\.[^.]+$/, ""), () => decodeFile(file));
  };

  function preview() {
    stop();
    const ctx = (ctxRef.current ??= new AudioContext({ sampleRate: SR }));
    if (ctx.state === "suspended") void ctx.resume();
    const { sources, length: len } = buildMix(ctx, tracks, settings, ctx.currentTime + 0.05);
    live.current = { sources, timer: window.setTimeout(stop, (len + 1) * 1000) };
    setPlaying(true);
  }

  async function save() {
    setSaving(true);
    setError(null);
    setSaved(null);
    try {
      const out = await renderMix(tracks, settings);
      const title = name.trim() || `${tracks.find((t) => t.role === "voice")?.name ?? "Mix"} + music`;
      const fd = new FormData();
      fd.append("file", new File([encodeWav(out)], `${title}.wav`, { type: "audio/wav" }));
      fd.append("name", title);
      fd.append("source", "mix");
      fd.append("kind", kind || (hasVoice ? "greeting" : "music"));
      fd.append("duration", String(out.duration));
      const res = await fetch("/api/studio/audio", { method: "POST", body: fd });
      const data = (await res.json().catch(() => ({}))) as { audio?: StudioAudio; error?: string };
      if (!data.audio) throw new Error(data.error ?? "Couldn't save the mix.");
      onSaved(data.audio);
      setSaved(`Saved "${title}" to your library.`);
      setName("");
    } catch (e) {
      setError(e instanceof Error ? e.message : "Couldn't save the mix.");
    } finally {
      setSaving(false);
    }
  }

  const body = (
      <CardContent className={bare ? "space-y-4 px-0" : "space-y-4"}>
        {/* Add tracks */}
        <div className="grid gap-3 md:grid-cols-3">
          <AddBox title="Voice" hint="A greeting, menu or message from your library.">
            <Pick label="Add a voice track" value="" onChange={(id) => addLibrary("voice", id)}
              options={[{ value: "", label: voices.length ? "Pick from library…" : "Nothing in your library yet" }, ...voices.map((a) => ({ value: a.id, label: a.name }))]} />
            <UploadButton label="Upload a voice file" onFile={(f) => addFile("voice", f)} />
          </AddBox>
          <AddBox title="Music" hint="A saved beat, or your own music file.">
            <Pick label="Add a music track" value="" onChange={(id) => addLibrary("music", id)}
              options={[{ value: "", label: music.length ? "Pick a saved beat or track…" : "Save a beat first" }, ...music.map((a) => ({ value: a.id, label: a.name }))]} />
            <UploadButton label="Upload a music file" onFile={(f) => addFile("music", f)} />
          </AddBox>
          <AddBox title="Sound effect" hint="Built in, or from your library.">
            <Pick label="Add a sound effect" value="" onChange={(v) => {
              if (v.startsWith("fx:")) void add("sfx", SOUND_EFFECTS.find((s) => s.id === v.slice(3))!.label, () => renderSoundEffect(v.slice(3) as SoundEffectId));
              else addLibrary("sfx", v);
            }}
              options={[{ value: "", label: "Pick a sound…" },
                ...SOUND_EFFECTS.map((s) => ({ value: `fx:${s.id}`, label: s.label, group: "Built in" })),
                ...effects.map((a) => ({ value: a.id, label: a.name, group: "Your library" }))]} />
            <UploadButton label="Upload a sound file" onFile={(f) => addFile("sfx", f)} />
          </AddBox>
        </div>
        {loading && <p className="flex items-center gap-2 text-sm text-muted-foreground"><Loader2 className="size-4 animate-spin" /> Loading audio…</p>}

        {/* Tracks */}
        {tracks.length ? (
          <div className="space-y-3">
            {tracks.map((t) => (
              <TrackRow key={t.id} track={t} length={length}
                onChange={(next) => onTracks(tracks.map((x) => (x.id === t.id ? next : x)))}
                onRemove={() => onTracks(tracks.filter((x) => x.id !== t.id))} />
            ))}
          </div>
        ) : (
          <p className="rounded-lg border border-dashed p-6 text-center text-sm text-muted-foreground">
            Add a voice, music or a sound effect to start. A beat from the beat maker can go in with &ldquo;Add to mix&rdquo;.
          </p>
        )}

        {/* Mix settings */}
        <div className="grid gap-4 rounded-lg border bg-muted/20 p-3 sm:grid-cols-3">
          <label className="flex items-center justify-between gap-3 text-sm">
            <span>Lower the music while someone speaks</span>
            <Switch checked={settings.duck} onCheckedChange={(v) => setSettings({ ...settings, duck: v })} />
          </label>
          <div className="space-y-1.5">
            <span className="block text-xs text-muted-foreground">How much lower: {Math.round(settings.duckDepth * 100)}%</span>
            <Slider value={settings.duckDepth} min={0.2} max={0.9} step={0.05} onValueChange={(v) => setSettings({ ...settings, duckDepth: v })} aria-label="How much lower" />
          </div>
          <label className="flex items-center justify-between gap-3 text-sm">
            <span>Even out the volume when saving</span>
            <Switch checked={settings.normalize} onCheckedChange={(v) => setSettings({ ...settings, normalize: v })} />
          </label>
        </div>

        {/* Preview and save */}
        <div className="flex flex-wrap items-end gap-3">
          {playing
            ? <Button variant="destructive" onClick={stop}><Square /> Stop</Button>
            : <Button variant="outline" onClick={preview} disabled={!tracks.length}><Play /> Play mix{length ? ` (${length.toFixed(1)}s)` : ""}</Button>}
          <label className="min-w-48 flex-1 space-y-1.5">
            <span className="block text-xs text-muted-foreground">Name</span>
            <Input value={name} maxLength={120} onChange={(e) => setName(e.target.value)} placeholder="e.g. Main greeting with music" />
          </label>
          <label className="w-48 space-y-1.5">
            <span className="block text-xs text-muted-foreground">What it&apos;s for</span>
            <Pick label="What it's for" value={kind || (hasVoice ? "greeting" : "music")} onChange={(v) => setKind(v as StudioKind)}
              options={STUDIO_KINDS.map((k) => ({ value: k.id, label: k.label }))} />
          </label>
          <Button onClick={() => void save()} disabled={!tracks.length || saving}>
            {saving ? <><Loader2 className="animate-spin" /> Saving…</> : <><Save /> Save as new</>}
          </Button>
        </div>
        {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
        {saved && <p className="text-sm">{saved}</p>}
      </CardContent>
  );
  if (bare) return body;
  return (
    <Card>
      <CardHeader className="flex flex-row items-center gap-2">
        <SlidersHorizontal className="size-5" />
        <div>
          <CardTitle>Mixer</CardTitle>
          <CardDescription>Blend a greeting with music and sound effects. Saving makes a new recording; the originals stay as they are.</CardDescription>
        </div>
      </CardHeader>
      {body}
    </Card>
  );
}

function AddBox({ title, hint, children }: { title: string; hint: string; children: React.ReactNode }) {
  return (
    <div className="space-y-2 rounded-lg border p-3">
      <div>
        <p className="text-sm font-medium">{title}</p>
        <p className="text-xs text-muted-foreground">{hint}</p>
      </div>
      {children}
    </div>
  );
}

function UploadButton({ label, onFile }: { label: string; onFile: (f: File | undefined) => void }) {
  const ref = useRef<HTMLInputElement>(null);
  return (
    <>
      <input ref={ref} type="file" accept="audio/*" hidden onChange={(e) => { onFile(e.target.files?.[0]); e.target.value = ""; }} />
      <Button type="button" variant="ghost" size="sm" onClick={() => ref.current?.click()}><Upload /> {label}</Button>
    </>
  );
}
