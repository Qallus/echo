"use client";

import { useState } from "react";
import { Drum, Loader2, Plus, Save, SlidersHorizontal, Sparkles } from "lucide-react";
import { AiBeats } from "@/components/studio/ai-beats";
import { BeatMaker } from "@/components/studio/beat-maker";
import { Mixer } from "@/components/studio/mixer";
import { Button } from "@/components/ui/button";
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from "@/components/ui/card";
import { Input } from "@/components/ui/input";
import { Pick } from "@/components/ui/pick";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { fromPattern, fromSaved, renderBeat, starterBeat, toSaved, type Beat } from "@/lib/studio/beat";
import { newTrack, type Track } from "@/lib/studio/mix";
import { STARTERS, starterById } from "@/lib/studio/starters";
import type { StudioAudio } from "@/lib/studio/types";
import { encodeWav } from "@/lib/studio/wav";

export type SoundPanel = "ai" | "mixer" | null;

// Sound Studio → Drum Machine: make beats in layers, save them to the library,
// and blend them with greetings and sound effects. AI Beats opens in a side
// sheet and the Mixer in a bottom sheet (buttons beside the Sound Studio tabs).
// Everything is made in the browser with Web Audio.
export function SoundSystem({ library, onSaved, panel, onPanel }: {
  library: StudioAudio[]; onSaved: (a: StudioAudio) => void;
  panel: SoundPanel; onPanel: (p: SoundPanel) => void;
}) {
  const [beat, setBeat] = useState<Beat>(() => starterBeat());
  const [beatName, setBeatName] = useState("");
  const [busy, setBusy] = useState<"mix" | "save" | null>(null);
  const [msg, setMsg] = useState<{ text: string; error?: boolean } | null>(null);
  const [tracks, setTracks] = useState<Track[]>([]);

  const savedBeats = library.filter((a) => a.source === "beat" && a.pattern && !a.archived_at);
  const defaultName = `Beat · ${beat.bpm} BPM`;

  function openBeat(id: string) {
    const a = savedBeats.find((x) => x.id === id);
    if (!a) return;
    setBeat(fromSaved(a.pattern));
    setBeatName(a.name);
    setMsg({ text: `Opened "${a.name}". Saving makes a new copy.` });
  }

  function openStarter(id: string) {
    const s = starterById(id);
    if (!s) return;
    setBeat(s.build());
    setBeatName("");
    setMsg({ text: `Started from "${s.label}". ${s.hint} Add layers on top, or change anything.` });
  }

  const starterPick = (className: string) => (
    <Pick label="Start from a starter beat" className={className} value="" onChange={openStarter}
      options={[{ value: "", label: "Start from a starter beat…" }, ...STARTERS.map((s) => ({ value: s.id, label: s.label }))]} />
  );

  async function addToMix() {
    setBusy("mix");
    try {
      const buf = await renderBeat(beat);
      setTracks((t) => [...t, newTrack("music", beatName.trim() || defaultName, buf)]);
      setMsg({ text: "Added to the Mixer." });
      onPanel("mixer");
    } finally {
      setBusy(null);
    }
  }

  async function saveBeat() {
    setBusy("save");
    setMsg(null);
    try {
      const buf = await renderBeat(beat);
      const name = beatName.trim() || defaultName;
      const fd = new FormData();
      fd.append("file", new File([encodeWav(buf)], `${name}.wav`, { type: "audio/wav" }));
      fd.append("name", name);
      fd.append("source", "beat");
      fd.append("kind", "music");
      fd.append("duration", String(buf.duration));
      fd.append("pattern", JSON.stringify(toSaved(beat)));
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
            <CardDescription>Build a beat in layers: drum kits, synths and recorded instruments. Tap it in yourself, or open AI Beats to describe one.</CardDescription>
          </div>
          {starterPick("hidden w-60 sm:flex")}
          {savedBeats.length > 0 && (
            <Pick label="Open a saved beat" className="hidden w-48 sm:flex" value="" onChange={openBeat}
              options={[{ value: "", label: "Open a saved beat…" }, ...savedBeats.map((a) => ({ value: a.id, label: a.name }))]} />
          )}
        </CardHeader>
        <CardContent className="space-y-4">
          {starterPick("sm:hidden")}
          {savedBeats.length > 0 && (
            <Pick label="Open a saved beat" className="sm:hidden" value="" onChange={openBeat}
              options={[{ value: "", label: "Open a saved beat…" }, ...savedBeats.map((a) => ({ value: a.id, label: a.name }))]} />
          )}
          <BeatMaker beat={beat} onChange={setBeat} />

          <div className="flex flex-wrap items-end gap-3 rounded-lg border bg-muted/20 p-3">
            <label className="min-w-48 flex-1 space-y-1.5">
              <span className="block text-xs text-muted-foreground">Name</span>
              <Input value={beatName} maxLength={120} onChange={(e) => setBeatName(e.target.value)} placeholder={defaultName} />
            </label>
            <Button variant="outline" onClick={() => void addToMix()} disabled={busy !== null || !beat.layers.length}>
              {busy === "mix" ? <Loader2 className="animate-spin" /> : <Plus />} Add to mix
            </Button>
            <Button onClick={() => void saveBeat()} disabled={busy !== null || !beat.layers.length}>
              {busy === "save" ? <Loader2 className="animate-spin" /> : <Save />} Save beat to library
            </Button>
          </div>
          {msg && <p role={msg.error ? "alert" : "status"} className={msg.error ? "text-sm text-destructive" : "text-sm text-muted-foreground"}>{msg.text}</p>}
        </CardContent>
      </Card>

      <Sheet open={panel === "ai"} onOpenChange={(o) => onPanel(o ? "ai" : null)}>
        <SheetContent side="right" keepMounted className="w-full overflow-y-auto data-[side=right]:sm:max-w-md">
          <SheetHeader>
            <SheetTitle className="flex items-center gap-1.5"><Sparkles className="size-4" /> AI Beats</SheetTitle>
            <SheetDescription>Describe a beat and AI writes it into the beat maker as layers. It replaces the beat you have open.</SheetDescription>
          </SheetHeader>
          <div className="px-4 pb-4">
            <AiBeats bare onPattern={(p) => {
              setBeat(fromPattern(p));
              setBeatName("");
              setMsg({ text: "AI Beats wrote a new beat. Press Play, then tweak it." });
              onPanel(null);
            }} />
          </div>
        </SheetContent>
      </Sheet>

      {/* Kept mounted so the mix, its settings and playback survive closing the sheet. */}
      <Sheet open={panel === "mixer"} onOpenChange={(o) => onPanel(o ? "mixer" : null)}>
        <SheetContent side="bottom" keepMounted className="max-h-[90vh] overflow-y-auto">
          <SheetHeader className="mx-auto w-full max-w-6xl">
            <SheetTitle className="flex items-center gap-1.5"><SlidersHorizontal className="size-4" /> Mixer</SheetTitle>
            <SheetDescription>Blend a greeting with music and sound effects. Saving makes a new recording; the originals stay as they are.</SheetDescription>
          </SheetHeader>
          <div className="mx-auto w-full max-w-6xl px-4 pb-6">
            <Mixer bare library={library} tracks={tracks} onTracks={setTracks} onSaved={onSaved} />
          </div>
        </SheetContent>
      </Sheet>
    </div>
  );
}
