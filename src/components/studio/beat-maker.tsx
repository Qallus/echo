"use client";

import { useEffect, useRef, useState } from "react";
import { Drum, Eraser, Loader2, Lock, LockOpen, Play, Plus, Square, Trash2, Volume2, VolumeX } from "lucide-react";
import { DrumGrid } from "@/components/studio/drum-grid";
import { PianoRoll } from "@/components/studio/piano-roll";
import { Button } from "@/components/ui/button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuGroup, DropdownMenuItem, DropdownMenuLabel, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Input } from "@/components/ui/input";
import { Pick } from "@/components/ui/pick";
import { ResizableHandle, ResizablePanel, ResizablePanelGroup } from "@/components/ui/resizable";
import { KITS, MELODIC, noteFreq, scheduleDrum, scheduleMelodic, type DrumTrackId, type KitId, type MelodicTrackId } from "@/lib/studio/drum-engine";
import {
  audibleLayers, BAR_CHOICES, emptied, layerCount, layerLabel, newDrumLayer, newMelodicLayer, newRecordedLayer, recordedIn, scheduleStep, setBars, totalSteps,
  type Beat, type Layer, type NoteLayer,
} from "@/lib/studio/beat";
import { CREDIT, isLoaded, loadInstrument, RECORDED, scheduleRecorded, type RecordedId } from "@/lib/studio/samples";
import { cn } from "@/lib/utils";

// The beat maker: a stack of layers (a drum kit, built-in synth sounds, or
// recorded instruments that download the first time they're used), each with
// its own editor. The layer list and the editors sit in resizable
// panels: drag the dividers to give a layer more room as beats get longer.
// Lock a layer you like, then add the next one on top of it.
const ZOOM = [{ value: "18", label: "Small" }, { value: "26", label: "Medium" }, { value: "38", label: "Large" }];
const LENGTHS = [{ value: "1", label: "1 step" }, { value: "2", label: "1/8 note" }, { value: "4", label: "1 beat" }, { value: "8", label: "2 beats" }, { value: "16", label: "1 bar" }];

export function BeatMaker({ beat, onChange }: { beat: Beat; onChange: (b: Beat) => void }) {
  const ctxRef = useRef<AudioContext | null>(null);
  const timer = useRef<number | null>(null);
  const stepRef = useRef(0);
  const nextTime = useRef(0);
  const beatRef = useRef(beat);
  const [master, setMaster] = useState(0.9);
  const masterRef = useRef(master);
  useEffect(() => {
    beatRef.current = beat;
    masterRef.current = master;
  }, [beat, master]);
  const [playing, setPlaying] = useState(false);
  const [playStep, setPlayStep] = useState(-1);
  const [cell, setCell] = useState(26);
  const [noteLen, setNoteLen] = useState(4);
  const [selected, setSelected] = useState<string | null>(beat.layers[0]?.id ?? null);
  const steps = totalSteps(beat);

  // Recorded instruments download on first use; re-render when one is ready.
  const [, setReady] = useState(0);
  const [failed, setFailed] = useState<RecordedId[]>([]);
  const recorded = recordedIn(beat);
  const waiting = recorded.filter((id) => !isLoaded(id) && !failed.includes(id));
  useEffect(() => {
    for (const id of recordedIn(beat)) {
      if (isLoaded(id)) continue;
      loadInstrument(id).then(() => setReady((n) => n + 1), () => setFailed((f) => [...f, id]));
    }
  }, [beat]);

  const ctx = () => {
    const c = (ctxRef.current ??= new AudioContext({ sampleRate: 44100 }));
    if (c.state === "suspended") void c.resume();
    return c;
  };
  useEffect(() => () => {
    if (timer.current) window.clearTimeout(timer.current);
    void ctxRef.current?.close().catch(() => {});
  }, []);

  function tick() {
    const c = ctx();
    const b = beatRef.current;
    const stepDur = 60 / b.bpm / 4;
    const layers = audibleLayers(b);
    while (nextTime.current < c.currentTime + 0.12) {
      const step = stepRef.current % totalSteps(b);
      const t = nextTime.current;
      scheduleStep(c, c.destination, b, layers, step, t, masterRef.current);
      window.setTimeout(() => setPlayStep(step), Math.max(0, (t - c.currentTime) * 1000));
      stepRef.current = step + 1;
      nextTime.current += stepDur;
    }
    timer.current = window.setTimeout(tick, 30);
  }
  function play() {
    stepRef.current = 0;
    nextTime.current = ctx().currentTime + 0.1;
    setPlaying(true);
    tick();
  }
  function stop() {
    if (timer.current) window.clearTimeout(timer.current);
    timer.current = null;
    setPlaying(false);
    setPlayStep(-1);
  }

  const previewDrum = (l: Layer, id: DrumTrackId) => {
    if (l.kind !== "drums") return;
    const c = ctx();
    scheduleDrum(c, c.destination, id, c.currentTime + 0.02, l.gains[id] * l.level * master, l.kit);
  };
  const previewNote = (l: Layer, note: string) => {
    const c = ctx();
    if (l.kind === "melodic") scheduleMelodic(c, c.destination, l.instrument, noteFreq(note), c.currentTime + 0.02, l.level * master);
    else if (l.kind === "recorded") scheduleRecorded(c, c.destination, l.instrument, note, c.currentTime + 0.02, l.level * master, 0.8);
  };
  const home = (l: NoteLayer) => (l.kind === "recorded" ? RECORDED.find((r) => r.id === l.instrument)?.home ?? "C4" : l.instrument === "bass" || l.instrument === "sub" ? "C2" : l.instrument === "bells" ? "C5" : "C4");

  const update = (l: Layer) => onChange({ ...beat, layers: beat.layers.map((x) => (x.id === l.id ? l : x)) });
  const patch = (l: Layer, p: Partial<Layer>) => update({ ...l, ...p } as Layer);
  const add = (l: Layer) => {
    onChange({ ...beat, layers: [...beat.layers, l] });
    setSelected(l.id);
  };
  const remove = (id: string) => onChange({ ...beat, layers: beat.layers.filter((l) => l.id !== id) });
  const clearLayer = (l: Layer) => update(emptied(l));
  const clearAll = () => onChange({ ...beat, layers: beat.layers.map((l) => (l.locked ? l : emptied(l))) });

  const addMenu = (
    <DropdownMenu>
      <DropdownMenuTrigger render={<Button size="sm" variant="outline" disabled={beat.layers.length >= 24} />}><Plus /> Add layer</DropdownMenuTrigger>
      <DropdownMenuContent align="start" className="max-h-96 w-56 overflow-y-auto">
        <DropdownMenuGroup>
          <DropdownMenuLabel>Drum kits</DropdownMenuLabel>
          {KITS.map((k) => (
            <DropdownMenuItem key={k.id} title={k.hint} onClick={() => add(newDrumLayer(beat.layers.some((l) => l.kind === "drums") ? `${k.label} drums` : "Drums", k.id))}>
              <Drum /> {k.label}
            </DropdownMenuItem>
          ))}
        </DropdownMenuGroup>
        <DropdownMenuSeparator />
        <DropdownMenuGroup>
          <DropdownMenuLabel>Built-in sounds</DropdownMenuLabel>
          {MELODIC.map((m) => <DropdownMenuItem key={m.id} onClick={() => add(newMelodicLayer(m.id as MelodicTrackId))}>{m.label}</DropdownMenuItem>)}
        </DropdownMenuGroup>
        <DropdownMenuSeparator />
        <DropdownMenuGroup>
          <DropdownMenuLabel>Recorded instruments</DropdownMenuLabel>
          {RECORDED.map((r) => <DropdownMenuItem key={r.id} onClick={() => add(newRecordedLayer(r.id))}>{r.label}</DropdownMenuItem>)}
        </DropdownMenuGroup>
      </DropdownMenuContent>
    </DropdownMenu>
  );

  return (
    <div className="space-y-3">
      {/* Transport */}
      <div className="flex flex-wrap items-center gap-x-4 gap-y-2 rounded-lg border bg-muted/30 p-3">
        {playing
          ? <Button variant="destructive" size="sm" onClick={stop}><Square /> Stop</Button>
          : <Button size="sm" onClick={play} disabled={!beat.layers.length}><Play /> Play</Button>}
        <label className="flex items-center gap-2 text-xs text-muted-foreground">
          Tempo <span className="w-8 text-right font-medium text-foreground">{beat.bpm}</span>
          <input type="range" min={60} max={180} value={beat.bpm} onChange={(e) => onChange({ ...beat, bpm: Number(e.target.value) })} className="w-24 accent-primary" />
        </label>
        <label className="flex items-center gap-2 text-xs text-muted-foreground">
          <Volume2 className="size-4" aria-label="Volume" />
          <input type="range" min={0} max={1} step={0.05} value={master} onChange={(e) => setMaster(Number(e.target.value))} className="w-20 accent-primary" />
        </label>
        <label className="flex items-center gap-2 text-xs text-muted-foreground">
          Length
          <Pick label="Length" className="w-24" value={String(beat.bars)} onChange={(v) => onChange(setBars(beat, Number(v)))}
            options={BAR_CHOICES.map((n) => ({ value: String(n), label: `${n} bar${n === 1 ? "" : "s"}` }))} />
        </label>
        <label className="flex items-center gap-2 text-xs text-muted-foreground">
          New notes
          <Pick label="New note length" className="w-28" value={String(noteLen)} onChange={(v) => setNoteLen(Number(v))} options={LENGTHS} />
        </label>
        <label className="flex items-center gap-2 text-xs text-muted-foreground">
          Zoom
          <Pick label="Zoom" className="w-24" value={String(cell)} onChange={(v) => setCell(Number(v))} options={ZOOM} />
        </label>
        <Button variant="ghost" size="sm" className="ml-auto" onClick={clearAll} title="Clear every unlocked layer"><Eraser /> Clear all</Button>
      </div>

      <div className="h-[36rem] min-h-80 resize-y overflow-hidden rounded-lg border" title="Drag the bottom-right corner to make the editor taller">
      <ResizablePanelGroup>
        {/* Layer list */}
        <ResizablePanel defaultSize={250} minSize={200} maxSize={420} className="flex flex-col">
          <div className="flex items-center justify-between gap-2 border-b p-2">
            <span className="text-sm font-medium">Layers</span>
            {addMenu}
          </div>
          <div className="min-h-0 flex-1 space-y-1.5 overflow-y-auto p-2">
            {beat.layers.length === 0 && <p className="p-2 text-xs text-muted-foreground">No layers yet. Add a drum kit or an instrument to start.</p>}
            {beat.layers.map((l) => {
              const n = layerCount(l);
              return (
                <div key={l.id} onClick={() => setSelected(l.id)}
                  className={cn("cursor-pointer rounded-md border p-2 transition-colors", selected === l.id ? "border-primary/50 bg-muted/60" : "hover:bg-muted/40", (l.muted || (beat.layers.some((x) => x.solo) && !l.solo)) && "opacity-60")}>
                  <div className="flex items-center gap-1.5">
                    <Input value={l.name} maxLength={40} aria-label="Layer name" onChange={(e) => patch(l, { name: e.target.value })} className="h-7 min-w-0 flex-1 px-2 text-xs" />
                    <span className={cn("shrink-0 rounded-full px-1.5 text-[10px] leading-4", n ? "bg-primary text-primary-foreground" : "bg-muted text-muted-foreground")} title={`${n} ${l.kind === "drums" ? "hits" : "notes"}`}>{n}</span>
                  </div>
                  <div className="mt-1.5 flex items-center gap-1">
                    <span className="mr-auto flex min-w-0 items-center gap-1 truncate text-[11px] text-muted-foreground">
                      {l.kind === "recorded" && waiting.includes(l.instrument) && <Loader2 className="size-3 shrink-0 animate-spin" aria-label="Loading" />}
                      {l.kind === "recorded" && failed.includes(l.instrument) ? <span className="text-destructive">Couldn&apos;t load</span> : layerLabel(l)}
                    </span>
                    <button type="button" onClick={(e) => { e.stopPropagation(); patch(l, { muted: !l.muted }); }} title={l.muted ? "Unmute" : "Mute"} aria-pressed={l.muted}
                      className={cn("rounded px-1.5 py-0.5 text-[10px] font-semibold", l.muted ? "bg-destructive/15 text-destructive" : "bg-muted text-muted-foreground")}>M</button>
                    <button type="button" onClick={(e) => { e.stopPropagation(); patch(l, { solo: !l.solo }); }} title="Solo: hear only soloed layers" aria-pressed={l.solo}
                      className={cn("rounded px-1.5 py-0.5 text-[10px] font-semibold", l.solo ? "bg-amber-500/20 text-amber-700 dark:text-amber-400" : "bg-muted text-muted-foreground")}>S</button>
                    <button type="button" onClick={(e) => { e.stopPropagation(); patch(l, { locked: !l.locked }); }} title={l.locked ? "Unlock to edit" : "Lock: keep it as it is"} aria-pressed={l.locked}
                      className="rounded p-0.5 text-muted-foreground hover:text-foreground">{l.locked ? <Lock className="size-3.5" /> : <LockOpen className="size-3.5" />}</button>
                    <button type="button" disabled={l.locked} onClick={(e) => { e.stopPropagation(); remove(l.id); }} title="Remove layer" aria-label="Remove layer"
                      className="rounded p-0.5 text-muted-foreground hover:text-destructive disabled:opacity-40"><Trash2 className="size-3.5" /></button>
                  </div>
                  <label className="mt-1 flex items-center gap-1.5 text-[11px] text-muted-foreground" onClick={(e) => e.stopPropagation()}>
                    {l.muted ? <VolumeX className="size-3" /> : <Volume2 className="size-3" />}
                    <input type="range" min={0} max={1.5} step={0.05} value={l.level} aria-label={`${l.name} level`} onChange={(e) => patch(l, { level: Number(e.target.value) })} className="w-full accent-primary" />
                  </label>
                </div>
              );
            })}
          </div>
        </ResizablePanel>
        <ResizableHandle withHandle />

        {/* Layer editors, stacked */}
        <ResizablePanel minSize={320}>
          {beat.layers.length === 0 ? (
            <div className="grid h-full place-items-center p-6 text-center text-sm text-muted-foreground">Add a layer to start your beat.</div>
          ) : (
            <ResizablePanelGroup orientation="vertical" key={beat.layers.map((l) => l.id).join()}>
              {beat.layers.map((l, i) => (
                <LayerPane key={l.id} first={i === 0} layer={l} selected={selected === l.id} onSelect={() => setSelected(l.id)} onClear={() => clearLayer(l)}
                  count={beat.layers.length}
                  extra={l.kind === "drums" && (
                    <Pick label="Drum kit" size="sm" className="h-6 w-32 text-xs" value={l.kit} onChange={(v) => update({ ...l, kit: v as KitId })}
                      options={KITS.map((k) => ({ value: k.id, label: `${k.label} kit` }))} />
                  )}>
                  {l.kind === "drums"
                    ? <DrumGrid layer={l} steps={steps} cell={cell} playStep={playStep} onChange={update} onPreview={(id) => previewDrum(l, id)} />
                    : <PianoRoll layer={l} home={home(l)} steps={steps} cell={cell} noteLen={noteLen} playStep={playStep} onChange={update} onPreview={(n) => previewNote(l, n)} />}
                </LayerPane>
              ))}
            </ResizablePanelGroup>
          )}
        </ResizablePanel>
      </ResizablePanelGroup>
      </div>
      <p className="text-xs text-muted-foreground">
        Drag the dividers to resize, and the bottom-right corner to make the editor taller. In an instrument, click to add a note, click a note to remove it, drag its right edge to hold it longer. Notes on the same step play together as a chord.
      </p>
      {recorded.length > 0 && (
        <p className="text-[11px] text-muted-foreground">
          {waiting.length > 0 && <>Loading {waiting.length === 1 ? "an instrument" : `${waiting.length} instruments`} (first time only)… </>}
          {CREDIT.text} <a href={CREDIT.url} target="_blank" rel="noreferrer" className="underline underline-offset-2">Source</a>
        </p>
      )}
    </div>
  );
}

function LayerPane({ layer, first, selected, count, onSelect, onClear, extra, children }: {
  layer: Layer; first: boolean; selected: boolean; count: number; onSelect: () => void; onClear: () => void; extra?: React.ReactNode; children: React.ReactNode;
}) {
  return (
    <>
      {!first && <ResizableHandle withHandle />}
      <ResizablePanel id={layer.id} defaultSize={`${100 / count}`} minSize={90} className="flex flex-col" onPointerDown={onSelect}>
        <div className={cn("flex items-center gap-2 border-b px-3 py-1.5", selected && "bg-muted/50")}>
          <span className="truncate text-xs font-medium">{layer.name || layerLabel(layer)}</span>
          {extra || <span className="text-[11px] text-muted-foreground">{layerLabel(layer)}</span>}
          {layer.locked && <span className="flex items-center gap-1 text-[11px] text-muted-foreground"><Lock className="size-3" /> Locked</span>}
          {!layer.locked && layerCount(layer) > 0 && (
            <button type="button" onClick={onClear} className="ml-auto flex items-center gap-1 text-[11px] text-muted-foreground hover:text-foreground"><Eraser className="size-3" /> Clear</button>
          )}
        </div>
        <div data-roll-scroll className="min-h-0 flex-1 overflow-auto">{children}</div>
      </ResizablePanel>
    </>
  );
}
