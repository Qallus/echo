"use client";

import { DRUMS, drumLabel, type DrumTrackId } from "@/lib/studio/drum-engine";
import type { DrumLayer } from "@/lib/studio/beat";
import { cn } from "@/lib/utils";

// One drum layer's grid: a row per drum, a cell per step. The drum name
// previews the sound; "on"/"M" mutes the drum; the slider sets its level.
export function DrumGrid({ layer, steps, cell, playStep, onChange, onPreview }: {
  layer: DrumLayer;
  steps: number;
  cell: number;
  playStep: number;
  onChange: (l: DrumLayer) => void;
  onPreview: (id: DrumTrackId) => void;
}) {
  const ro = layer.locked;
  const toggle = (id: DrumTrackId, step: number) => {
    const has = layer.hits[id].includes(step);
    if (!has) onPreview(id);
    onChange({ ...layer, hits: { ...layer.hits, [id]: has ? layer.hits[id].filter((s) => s !== step) : [...layer.hits[id], step].sort((a, b) => a - b) } });
  };
  return (
    <div className="w-max min-w-full">
      {DRUMS.map(({ id }) => ({ id, label: drumLabel(layer.kit, id) })).map(({ id, label }) => (
        <div key={id} className="flex items-center border-b border-border/60 last:border-0">
          <div className="sticky left-0 z-10 flex w-44 shrink-0 items-center gap-1.5 bg-background px-2 py-1">
            <button type="button" onClick={() => onPreview(id)} className="w-[4.5rem] truncate text-left text-xs font-medium hover:text-primary" title={`${label}: hear it`}>{label}</button>
            <button type="button" disabled={ro} onClick={() => onChange({ ...layer, mutes: { ...layer.mutes, [id]: !layer.mutes[id] } })}
              className={cn("w-7 shrink-0 rounded px-1 py-0.5 text-[10px] font-semibold", layer.mutes[id] ? "bg-destructive/15 text-destructive" : "bg-muted text-muted-foreground")}>
              {layer.mutes[id] ? "M" : "on"}
            </button>
            <input type="range" min={0} max={1} step={0.05} value={layer.gains[id]} disabled={ro} aria-label={`${label} level`}
              onChange={(e) => onChange({ ...layer, gains: { ...layer.gains, [id]: Number(e.target.value) } })} className="w-12 shrink-0 accent-primary" />
          </div>
          <div className="flex gap-0.5 py-1 pr-2">
            {Array.from({ length: steps }, (_, step) => {
              const on = layer.hits[id].includes(step);
              return (
                <button key={step} type="button" disabled={ro} onClick={() => toggle(id, step)} aria-label={`${label}, step ${step + 1}`} aria-pressed={on}
                  style={{ width: cell - 2 }}
                  className={cn("h-6 shrink-0 rounded-sm border transition-colors disabled:cursor-not-allowed",
                    step % 16 === 0 ? "border-foreground/40" : step % 4 === 0 ? "border-border/80" : "border-border/40",
                    on ? (layer.mutes[id] ? "bg-primary/35" : "bg-primary") : "bg-muted/40 hover:bg-muted",
                    playStep === step && "ring-2 ring-primary/60")} />
              );
            })}
          </div>
        </div>
      ))}
    </div>
  );
}
