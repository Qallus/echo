"use client";

import { useEffect, useRef, useState } from "react";
import { Check, Loader2, Play, Square } from "lucide-react";
import { VOICES } from "@/lib/redial/types";
import { cn } from "@/lib/utils";

// Pick the assistant's voice, hearing each one first. One sample plays at a
// time; choosing a voice also plays it, so people hear what they picked.
export function VoicePicker({ value, onChange, className }: { value: string; onChange: (voice: string) => void; className?: string }) {
  const audio = useRef<HTMLAudioElement | null>(null);
  const [playing, setPlaying] = useState<string | null>(null);
  const [loading, setLoading] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);

  useEffect(() => () => audio.current?.pause(), []);

  function stop() {
    audio.current?.pause();
    setPlaying(null);
    setLoading(null);
  }

  function play(id: string) {
    stop();
    setError(null);
    const a = new Audio(`/api/redial/voice-sample/${id}`);
    audio.current = a;
    setLoading(id);
    a.onplaying = () => { setLoading(null); setPlaying(id); };
    a.onended = () => setPlaying((p) => (p === id ? null : p));
    a.onerror = () => { setLoading(null); setPlaying(null); setError("That sample didn't play. Try again in a moment."); };
    a.play().catch(() => { setLoading(null); setPlaying(null); });
  }

  return (
    <div className={className}>
      <div role="radiogroup" aria-label="Voice" className="grid grid-cols-2 gap-2 sm:grid-cols-3 xl:grid-cols-5">
        {VOICES.map((v) => {
          const on = value === v.id, busy = loading === v.id, live = playing === v.id;
          return (
            <div key={v.id} className={cn("relative flex items-center gap-2 rounded-xl border bg-card py-2 pr-2 pl-3 transition-colors", on ? "border-primary ring-1 ring-primary" : "hover:bg-muted/40")}>
              <button type="button" role="radio" aria-checked={on} onClick={() => { onChange(v.id); play(v.id); }}
                className="min-w-0 flex-1 text-left after:absolute after:inset-0 after:rounded-xl">
                <span className="flex items-center gap-1.5 text-sm font-semibold">{v.label}{on && <Check className="size-3.5 text-primary" aria-hidden />}</span>
                <span className="block text-xs leading-snug text-muted-foreground">{v.detail}</span>
              </button>
              <button type="button" onClick={() => (live || busy ? stop() : play(v.id))} aria-label={live ? `Stop ${v.label}` : `Play ${v.label}`} title={live ? "Stop" : "Listen"}
                className={cn("relative z-10 flex size-8 shrink-0 items-center justify-center rounded-full border transition-colors hover:bg-muted", live && "border-primary text-primary")}>
                {busy ? <Loader2 className="size-3.5 animate-spin" /> : live ? <Square className="size-3 fill-current" /> : <Play className="size-3.5 translate-x-px" />}
              </button>
            </div>
          );
        })}
      </div>
      {error && <p className="mt-2 text-sm text-destructive">{error}</p>}
    </div>
  );
}
