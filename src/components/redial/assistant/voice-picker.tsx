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
      <div role="radiogroup" aria-label="Voice" className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
        {VOICES.map((v) => {
          const on = value === v.id, busy = loading === v.id, live = playing === v.id;
          return (
            <div key={v.id} className={cn("flex items-stretch overflow-hidden rounded-2xl border transition-colors", on ? "border-foreground bg-muted/50" : "hover:bg-muted/30")}>
              <button type="button" role="radio" aria-checked={on} onClick={() => { onChange(v.id); play(v.id); }}
                className="flex min-h-20 flex-1 items-center gap-3 p-4 text-left">
                <span className={cn("flex size-6 shrink-0 items-center justify-center rounded-full border", on && "border-foreground bg-foreground text-background")}>
                  {on && <Check className="size-4" aria-hidden />}
                </span>
                <span>
                  <span className="block text-base font-semibold">{v.label}</span>
                  <span className="block text-sm text-muted-foreground">{v.detail}</span>
                </span>
              </button>
              <button type="button" onClick={() => (live || busy ? stop() : play(v.id))} aria-label={live ? `Stop ${v.label}` : `Play ${v.label}`}
                className="flex w-20 shrink-0 flex-col items-center justify-center gap-1 border-l text-xs font-medium hover:bg-muted/60">
                {busy ? <Loader2 className="size-6 animate-spin" /> : live ? <Square className="size-5 fill-current" /> : <Play className="size-6 fill-current" />}
                {busy ? "Loading" : live ? "Stop" : "Listen"}
              </button>
            </div>
          );
        })}
      </div>
      {error && <p className="mt-2 text-sm text-destructive">{error}</p>}
    </div>
  );
}
