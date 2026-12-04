"use client";

import { useState } from "react";
import { Drum, Loader2, Plus, Save } from "lucide-react";
import { AiBeats } from "@/components/studio/ai-beats";
import { DrumMachine } from "@/components/studio/drum-machine";
import { Mixer } from "@/components/studio/mixer";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Pick } from "@/components/ui/pick";
import { defaultPattern, renderPatternToBuffer, type Pattern } from "@/lib/studio/drum-engine";
import { newTrack, type Track } from "@/lib/studio/mix";
import type { StudioAudio } from "@/lib/studio/types";
import { encodeWav } from "@/lib/studio/wav";

const BARS = [{ value: "1", label: "1 bar" }, { value: "2", label: "2 bars" }, { value: "4", label: "4 bars" }, { value: "8", label: "8 bars" }];

// Recording Studio → Sound System: make beats (Drum Machine and AI Beats),
// save them to the library, and blend them with greetings and sound effects
// in the Mixer. Everything is made in the browser with Web Audio.
export function SoundSystem({ library, onSaved }: { library: StudioAudio[]; onSaved: (a: StudioAudio) => void }) {
  const [pattern, setPattern] = useState<Pattern>(() => defaultPattern(16));
  const [bars, setBars] = useState(2);
  const [beatName, setBeatName] = useState("");
  const [busy, setBusy] = useState<"mix" | "save" | null>(null);
  const [msg, setMsg] = useState<{ text: string; error?: boolean } | null>(null);
  const [tracks, setTracks] = useState<Track[]>([]);

  const savedBeats = library.filter((a) => a.source === "beat" && a.pattern && !a.archived_at);
  const defaultName = `Beat · ${pattern.bpm} BPM`;

  function openBeat(id: string) {
    const a = savedBeats.find((x) => x.id === id);
    if (!a) return;
    setPattern({ ...defaultPattern(16), ...(a.pattern as Partial<Pattern>) });
    setBeatName(a.name);
    setMsg({ text: `Opened "${a.name}". Saving makes a new copy.` });
  }

  async function addToMix() {
    setBusy("mix");
    try {
      const buf = await renderPatternToBuffer(pattern, bars);
      setTracks((t) => [...t, newTrack("music", beatName.trim() || defaultName, buf)]);
      setMsg({ text: "Added to the Mixer below." });
    } finally {
      setBusy(null);
    }
  }

  async function saveBeat() {
    setBusy("save");
    setMsg(null);
    try {
      const buf = await renderPatternToBuffer(pattern, bars);
      const name = beatName.trim() || defaultName;
      const fd = new FormData();
      fd.append("file", new File([encodeWav(buf)], `${name}.wav`, { type: "audio/wav" }));
      fd.append("name", name);
      fd.append("source", "beat");
      fd.append("kind", "music");
      fd.append("duration", String(buf.duration));
      fd.append("pattern", JSON.stringify(pattern));
      const res = await fetch("/api/studio/audio", { method: "POST", body: fd });
      const data = (await res.json().catch(() => ({}))) as { audio?: StudioAudio; error?: string };
      if (!data.audio) throw new Error(data.error ?? "Couldn't save the beat.");
      onSaved(data.audio);
      setMsg({ text: `Saved "${name}" to your library under Music.` });
    } catch (e) {
      setMsg({ text: e instanceof Error ? e.message : "Couldn't save the beat.", error: true });
    } finally {
      setBusy(null);
    }
  }

  return (
    <div className="space-y-6">
      <Card>
        <CardHeader className="flex flex-row items-center gap-2">
          <Drum className="size-5" />
          <div className="min-w-0 flex-1">
            <CardTitle>Beat maker</CardTitle>
            <CardDescription>Drums, piano, guitar, bass and synth. Describe a beat for AI to write, or tap it in yourself.</CardDescription>
          </div>
          {savedBeats.length > 0 && (
            <Pick label="Open a saved beat" className="hidden w-48 sm:flex" value="" onChange={openBeat}
              options={[{ value: "", label: "Open a saved beat…" }, ...savedBeats.map((a) => ({ value: a.id, label: a.name }))]} />
          )}
        </CardHeader>
        <CardContent className="space-y-4">
          {savedBeats.length > 0 && (
            <Pick label="Open a saved beat" className="sm:hidden" value="" onChange={openBeat}
              options={[{ value: "", label: "Open a saved beat…" }, ...savedBeats.map((a) => ({ value: a.id, label: a.name }))]} />
          )}
          <AiBeats onPattern={(p) => { setPattern(p); setMsg(null); }} />
          <DrumMachine pattern={pattern} onChange={setPattern} />

          <div className="flex flex-wrap items-end gap-3 rounded-lg border bg-muted/20 p-3">
            <label className="w-32 space-y-1.5">
              <span className="block text-xs text-muted-foreground">Length</span>
              <Pick label="Length" value={String(bars)} onChange={(v) => setBars(Number(v))} options={BARS} />
            </label>
            <label className="min-w-48 flex-1 space-y-1.5">
              <span className="block text-xs text-muted-foreground">Name</span>
              <Input value={beatName} maxLength={120} onChange={(e) => setBeatName(e.target.value)} placeholder={defaultName} />
            </label>
            <Button variant="outline" onClick={() => void addToMix()} disabled={busy !== null}>
              {busy === "mix" ? <Loader2 className="animate-spin" /> : <Plus />} Add to mix
            </Button>
            <Button onClick={() => void saveBeat()} disabled={busy !== null}>
              {busy === "save" ? <Loader2 className="animate-spin" /> : <Save />} Save beat to library
            </Button>
          </div>
          {msg && <p role={msg.error ? "alert" : "status"} className={msg.error ? "text-sm text-destructive" : "text-sm text-muted-foreground"}>{msg.text}</p>}
        </CardContent>
      </Card>

      <Mixer library={library} tracks={tracks} onTracks={setTracks} onSaved={onSaved} />
    </div>
  );
}
