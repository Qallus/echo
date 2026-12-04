"use client";

import { useState } from "react";
import { ChevronDown, Mic, Music, Sparkle, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Slider } from "@/components/ui/slider";
import type { Effects, Track } from "@/lib/studio/mix";
import { cn } from "@/lib/utils";

const ROLE = {
  voice: { label: "Voice", icon: Mic, bar: "bg-sky-500/70" },
  music: { label: "Music", icon: Music, bar: "bg-violet-500/70" },
  sfx: { label: "Sound effect", icon: Sparkle, bar: "bg-amber-500/80" },
} as const;

// One track in the mixer: where it sits on the timeline, its level, start,
// loop and fades, and (opened) its effects.
export function TrackRow({ track, length, onChange, onRemove }: {
  track: Track; length: number; onChange: (t: Track) => void; onRemove: () => void;
}) {
  const [open, setOpen] = useState(false);
  const set = (patch: Partial<Track>) => onChange({ ...track, ...patch });
  const fx = (patch: Partial<Effects>) => set({ fx: { ...track.fx, ...patch } });
  const role = ROLE[track.role];
  const total = Math.max(length, 0.1);
  const end = track.loop ? length : Math.min(length, track.start + track.buffer.duration);
  const fxOn = Object.entries(track.fx).some(([k, v]) => k !== "echoTime" && v !== 0);

  return (
    <div className="rounded-lg border bg-card">
      <div className="flex items-center gap-2 p-3 pb-2">
        <role.icon className="size-4 shrink-0 text-muted-foreground" />
        <div className="min-w-0 flex-1">
          <p className="truncate text-sm font-medium">{track.name}</p>
          <p className="text-xs text-muted-foreground">{role.label} · {track.buffer.duration.toFixed(1)}s{track.loop ? " · loops" : ""}</p>
        </div>
        <Button variant="ghost" size="icon-sm" onClick={onRemove} aria-label={`Remove ${track.name}`}><Trash2 /></Button>
      </div>

      {/* Where it plays in the mix. */}
      <div className="mx-3 h-2 rounded-full bg-muted">
        <div className={cn("h-2 rounded-full", role.bar)} style={{ marginLeft: `${(Math.min(track.start, total) / total) * 100}%`, width: `${(Math.max(0, end - track.start) / total) * 100}%` }} />
      </div>

      <div className="grid gap-x-4 gap-y-3 p-3 sm:grid-cols-2 lg:grid-cols-4">
        <Field label={`Level ${Math.round(track.level * 100)}%`}>
          <Slider value={track.level} min={0} max={1.5} step={0.05} onValueChange={(v) => set({ level: v })} aria-label="Level" />
        </Field>
        <Field label="Starts at (seconds)">
          <Input type="number" min={0} max={600} step={0.5} value={track.start} className="h-8"
            onChange={(e) => set({ start: Math.max(0, Math.min(600, Number(e.target.value) || 0)) })} />
        </Field>
        <Field label="Fade in / out (seconds)">
          <div className="flex gap-2">
            <Input type="number" min={0} max={10} step={0.5} value={track.fadeIn} className="h-8" aria-label="Fade in"
              onChange={(e) => set({ fadeIn: Math.max(0, Math.min(10, Number(e.target.value) || 0)) })} />
            <Input type="number" min={0} max={10} step={0.5} value={track.fadeOut} className="h-8" aria-label="Fade out"
              onChange={(e) => set({ fadeOut: Math.max(0, Math.min(10, Number(e.target.value) || 0)) })} />
          </div>
        </Field>
        <label className="flex items-center gap-2 self-end pb-1.5 text-xs text-muted-foreground">
          <input type="checkbox" checked={track.loop} onChange={(e) => set({ loop: e.target.checked })} className="size-4 accent-primary" />
          Loop to fill the mix
        </label>
      </div>

      <button type="button" onClick={() => setOpen((o) => !o)} aria-expanded={open}
        className="flex w-full items-center gap-1.5 border-t px-3 py-2 text-xs font-medium text-muted-foreground hover:text-foreground">
        <ChevronDown className={cn("size-3.5 transition-transform", open && "rotate-180")} /> Effects{fxOn && <span className="rounded bg-primary/10 px-1.5 text-primary">on</span>}
      </button>
      {open && (
        <div className="grid gap-x-4 gap-y-3 border-t p-3 sm:grid-cols-2 lg:grid-cols-5">
          <Field label={`Bass ${signed(track.fx.bass)} dB`}><Slider value={track.fx.bass} min={-12} max={12} step={1} onValueChange={(v) => fx({ bass: v })} aria-label="Bass" /></Field>
          <Field label={`Treble ${signed(track.fx.treble)} dB`}><Slider value={track.fx.treble} min={-12} max={12} step={1} onValueChange={(v) => fx({ treble: v })} aria-label="Treble" /></Field>
          <Field label={`Echo ${Math.round(track.fx.echo * 100)}%`}><Slider value={track.fx.echo} min={0} max={1} step={0.05} onValueChange={(v) => fx({ echo: v })} aria-label="Echo" /></Field>
          <Field label={`Echo delay ${track.fx.echoTime.toFixed(2)}s`}><Slider value={track.fx.echoTime} min={0.1} max={1} step={0.05} onValueChange={(v) => fx({ echoTime: v })} aria-label="Echo delay" /></Field>
          <Field label={`Reverb ${Math.round(track.fx.reverb * 100)}%`}><Slider value={track.fx.reverb} min={0} max={1} step={0.05} onValueChange={(v) => fx({ reverb: v })} aria-label="Reverb" /></Field>
        </div>
      )}
    </div>
  );
}

const signed = (n: number) => (n > 0 ? `+${n}` : String(n));

function Field({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="space-y-1.5">
      <span className="block text-xs text-muted-foreground">{label}</span>
      {children}
    </div>
  );
}
