"use client";

import { useState } from "react";
import { Sparkles } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Textarea } from "@/components/ui/textarea";
import type { Pattern } from "@/lib/studio/drum-engine";

const IDEAS = ["Calm lo-fi for a hold message, 80 BPM, soft piano", "Upbeat pop groove with claps and bass, 110 BPM", "Gentle acoustic guitar, warm and slow"];

// AI Beats: describe a beat, and the AI writes it into the beat maker as layers.
export function AiBeats({ onPattern, bare }: { onPattern: (p: Partial<Pattern>) => void; bare?: boolean }) {
  const [description, setDescription] = useState("");
  const [busy, setBusy] = useState(false);
  const [msg, setMsg] = useState<string | null>(null);

  async function generate() {
    setBusy(true);
    setMsg(null);
    try {
      const res = await fetch("/api/studio/beats", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify({ description }) });
      const data = await res.json();
      if (data.drums && data.melodic) {
        onPattern({ bpm: data.bpm, drums: data.drums, melodic: data.melodic });
        setMsg("Done. It's in the beat maker as layers: press Play, then tweak it.");
      } else {
        setMsg(data.hint || data.error || "Couldn't make a beat.");
      }
    } catch (e) {
      setMsg(`Couldn't make a beat: ${(e as Error).message}`);
    } finally {
      setBusy(false);
    }
  }

  return (
    <div className={bare ? "space-y-3" : "space-y-2 rounded-lg border bg-muted/20 p-3"}>
      {!bare && <p className="flex items-center gap-1.5 text-sm font-medium"><Sparkles className="size-4" /> AI Beats</p>}
      <Textarea value={description} maxLength={500} onChange={(e) => setDescription(e.target.value)} className="min-h-16"
        placeholder="Describe the beat: style, mood, tempo, instruments…" />
      <div className="flex flex-wrap gap-1.5">
        {IDEAS.map((i) => (
          <button key={i} type="button" onClick={() => setDescription(i)} className="rounded-full border px-2.5 py-1 text-xs text-muted-foreground hover:bg-muted hover:text-foreground">{i}</button>
        ))}
      </div>
      <Button onClick={generate} disabled={!description.trim() || busy} className="w-full sm:w-auto">
        <Sparkles /> {busy ? "Composing…" : "Make the beat"}
      </Button>
      {msg && <p className="text-xs text-muted-foreground">{msg}</p>}
    </div>
  );
}
