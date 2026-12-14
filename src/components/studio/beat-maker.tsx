"use client";

import { useEffect, useRef, useState } from "react";
import { AudioLines, ChevronRight, ChevronsDownUp, ChevronsUpDown, Drum, Eraser, Loader2, Lock, LockOpen, Play, Plus, Square, Trash2, Volume2, VolumeX } from "lucide-react";
import { DrumGrid } from "@/components/studio/drum-grid";
import { PianoRoll, ROW } from "@/components/studio/piano-roll";
import { Button } from "@/components/ui/button";
import { DropdownMenu, DropdownMenuContent, DropdownMenuGroup, DropdownMenuItem, DropdownMenuLabel, DropdownMenuSeparator, DropdownMenuTrigger } from "@/components/ui/dropdown-menu";
import { Input } from "@/components/ui/input";
import { Pick } from "@/components/ui/pick";
import { KITS, MELODIC, noteFreq, scheduleDrum, scheduleMelodic, type DrumTrackId, type KitId, type MelodicTrackId } from "@/lib/studio/drum-engine";
import {
  audibleLayers, BAR_CHOICES, emptied, INSTRUMENT_LABEL, layerCount, layerLabel, newBedLayer, newDrumLayer, newMelodicLayer, newRecordedLayer, recordedIn, scheduleStep, setBars, totalSteps,
  type Beat, type Layer, type NoteLayer,
} from "@/lib/studio/beat";
import { BED_KEYS, BEDS, hasKey, scheduleBed, type BedId } from "@/lib/studio/beds";
import { CREDIT, isLoaded, loadInstrument, RECORDED, recordedLabel, scheduleRecorded, type RecordedId } from "@/lib/studio/samples";
import { cn } from "@/lib/utils";

// The beat maker: a stack of layers (a drum kit, built-in synth sounds, or
// recorded instruments that download the first time they're used), each with
// its own editor. Each layer is one row: controls on the left, notes on the
// right. Rows collapse to a single line and drag taller as beats get longer.
// Lock a layer you like, then add the next one on top of it.
const ZOOM = [{ value: "18", label: "Small" }, { value: "26", label: "Medium" }, { value: "38", label: "Large" }];
const LENGTHS = [{ value: "1", label: "1 step" }, { value: "2", label: "1/8 note" }, { value: "4", label: "1 beat" }, { value: "8", label: "2 beats" }, { value: "16", label: "1 bar" }];

export function BeatMaker({ beat, onChange }: { beat: Beat; onChange: (b: Beat) => void }) {
  const ctxRef = useRef<AudioContext | null>(null);
  const timer = useRef<number | null>(null);
  // Playback goes through its own gain so Stop silences long sounds (beds, held notes) at once.
  const bus = useRef<GainNode | null>(null);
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
  // How each layer is shown (not saved with the beat): collapsed, height, note row size.
  const [collapsed, setCollapsed] = useState<Record<string, boolean>>({});
  const [heights, setHeights] = useState<Record<string, number>>({});
  const [rows, setRows] = useState<Record<string, number>>({});
  const allCollapsed = beat.layers.length > 0 && beat.layers.every((l) => collapsed[l.id]);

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
      scheduleStep(c, bus.current ?? c.destination, b, layers, step, t, masterRef.current);
      window.setTimeout(() => setPlayStep(step), Math.max(0, (t - c.currentTime) * 1000));
      stepRef.current = step + 1;
      nextTime.current += stepDur;
    }
    timer.current = window.setTimeout(tick, 30);
  }
  function play() {
    const c = ctx();
    bus.current?.disconnect();
    bus.current = c.createGain();
    bus.current.connect(c.destination);
    stepRef.current = 0;
    nextTime.current = ctx().currentTime + 0.1;
    setPlaying(true);
    tick();
  }
  function stop() {
    if (timer.current) window.clearTimeout(timer.current);
    timer.current = null;
    bus.current?.disconnect();
    bus.current = null;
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
  const previewBed = (bed: BedId, level: number, key: number) => {
    const c = ctx();
    scheduleBed(c, c.destination, bed, c.currentTime + 0.02, 4, level * master, key);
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
  /** Change a layer's instrument, keeping its notes and settings. */
  const switchSound = (l: NoteLayer, v: string) => {
    const [k, id] = v.split(":");
    const next = k === "r" ? newRecordedLayer(id as RecordedId, l.notes) : newMelodicLayer(id as MelodicTrackId, l.notes);
    const oldDefault = l.kind === "recorded" ? recordedLabel(l.instrument) : INSTRUMENT_LABEL[l.instrument];
    update({ ...next, id: l.id, name: !l.name || l.name === oldDefault ? next.name : l.name, level: l.level, muted: l.muted, solo: l.solo, locked: l.locked });
  };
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
        <DropdownMenuSeparator />
        <DropdownMenuGroup>
          <DropdownMenuLabel>Background beds</DropdownMenuLabel>
          {BEDS.map((b) => <DropdownMenuItem key={b.id} title={b.hint} onClick={() => add(newBedLayer(b.id))}><AudioLines /> {b.label}</DropdownMenuItem>)}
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

      <div className="overflow-hidden rounded-lg border">
        <div className="flex items-center justify-between gap-2 border-b bg-muted/30 px-2 py-1.5">
          <span className="text-sm font-medium">Layers <span className="text-xs font-normal text-muted-foreground">{beat.layers.length || ""}</span></span>
          <div className="flex items-center gap-1">
            {beat.layers.length > 1 && (
              <Button size="sm" variant="ghost" onClick={() => setCollapsed(allCollapsed ? {} : Object.fromEntries(beat.layers.map((l) => [l.id, true])))}>
                {allCollapsed ? <><ChevronsUpDown /> Open all</> : <><ChevronsDownUp /> Collapse all</>}
              </Button>
            )}
            {addMenu}
          </div>
        </div>
        {beat.layers.length === 0 && <div className="p-6 text-center text-sm text-muted-foreground">Add a drum kit or an instrument to start your beat.</div>}
        {beat.layers.map((l) => {
          const n = layerCount(l);
          const dim = l.muted || (beat.layers.some((x) => x.solo) && !l.solo);
          const status = l.kind === "recorded" && (failed.includes(l.instrument)
            ? <span className="text-[11px] text-destructive">Couldn&apos;t load this instrument</span>
            : waiting.includes(l.instrument) && <span className="flex items-center gap-1 text-[11px] text-muted-foreground"><Loader2 className="size-3 animate-spin" /> Loading…</span>);
          const badge = l.kind === "bed" ? null : <span className={cn("shrink-0 rounded-full px-1.5 text-[10px] leading-4", n ? "bg-primary text-primary-foreground" : "bg-muted text-muted-foreground")} title={`${n} ${l.kind === "drums" ? "hits" : "notes"}`}>{n}</span>;
          const buttons = (
            <>
              <button type="button" onClick={() => patch(l, { muted: !l.muted })} title={l.muted ? "Unmute" : "Mute"} aria-pressed={l.muted}
                className={cn("rounded px-1.5 py-0.5 text-[10px] font-semibold", l.muted ? "bg-destructive/15 text-destructive" : "bg-muted text-muted-foreground")}>M</button>
              <button type="button" onClick={() => patch(l, { solo: !l.solo })} title="Solo: hear only soloed layers" aria-pressed={l.solo}
                className={cn("rounded px-1.5 py-0.5 text-[10px] font-semibold", l.solo ? "bg-amber-500/20 text-amber-700 dark:text-amber-400" : "bg-muted text-muted-foreground")}>S</button>
            </>
          );
          const level = (
            <label className="flex min-w-0 items-center gap-1.5 text-[11px] text-muted-foreground">
              {l.muted ? <VolumeX className="size-3 shrink-0" /> : <Volume2 className="size-3 shrink-0" />}
              <input type="range" min={0} max={1.5} step={0.05} value={l.level} aria-label={`${l.name} level`} onChange={(e) => patch(l, { level: Number(e.target.value) })} className="w-full min-w-0 accent-primary" />
            </label>
          );
          return (
            <Track key={l.id} name={l.name || layerLabel(l)} selected={selected === l.id} dim={dim} collapsed={!!collapsed[l.id]}
              height={heights[l.id] ?? (l.kind === "drums" ? 210 : l.kind === "bed" ? 150 : 280)} onSelect={() => setSelected(l.id)}
              onToggle={() => setCollapsed((c) => ({ ...c, [l.id]: !c[l.id] }))} onHeight={(h) => setHeights((x) => ({ ...x, [l.id]: h }))}
              summary={
                <>
                  <span className="min-w-0 truncate text-sm font-medium">{l.name || layerLabel(l)}</span>
                  <span className="hidden truncate text-xs text-muted-foreground sm:inline">{layerLabel(l)}</span>
                  {badge}
                  {status}
                  <div className="ml-auto flex shrink-0 items-center gap-1">{buttons}</div>
                  <div className="w-28 shrink-0">{level}</div>
                </>
              }
              header={
                <>
                  <div className="flex items-center gap-1.5">
                    <Input value={l.name} maxLength={40} aria-label="Layer name" onChange={(e) => patch(l, { name: e.target.value })} className="h-7 min-w-0 flex-1 px-2 text-xs" />
                    {badge}
                  </div>
                  {l.kind === "drums"
                    ? <Pick label="Drum kit" size="sm" className="h-7 text-xs" disabled={l.locked} value={l.kit} onChange={(v) => update({ ...l, kit: v as KitId })}
                        options={KITS.map((k) => ({ value: k.id, label: `${k.label} kit` }))} />
                    : l.kind === "bed"
                    ? <Pick label="Background" size="sm" className="h-7 text-xs" disabled={l.locked} value={l.bed}
                        onChange={(v) => { const next = newBedLayer(v as BedId); update({ ...l, bed: next.bed, name: !l.name || l.name === BEDS.find((b) => b.id === l.bed)?.label ? next.name : l.name }); }}
                        options={BEDS.map((b) => ({ value: b.id, label: b.label }))} />
                    : null}
                  {l.kind === "bed" && hasKey(l.bed) && (
                    <Pick label="Key" size="sm" className="h-7 text-xs" disabled={l.locked} value={String(l.key)} onChange={(v) => update({ ...l, key: Number(v) })}
                      options={BED_KEYS.map((k, i) => ({ value: String(i), label: `Key of ${k}` }))} />
                  )}
                  {l.kind === "drums" || l.kind === "bed" ? null
                    : <Pick label="Instrument" size="sm" className="h-7 text-xs" disabled={l.locked} value={`${l.kind === "recorded" ? "r" : "m"}:${l.instrument}`} onChange={(v) => switchSound(l, v)}
                        options={SOUND_OPTIONS} />}
                  {status}
                  <div className="flex items-center gap-1">
                    {buttons}
                    <button type="button" onClick={() => patch(l, { locked: !l.locked })} title={l.locked ? "Unlock to edit" : "Lock: keep it as it is"} aria-pressed={l.locked}
                      className="rounded p-0.5 text-muted-foreground hover:text-foreground">{l.locked ? <Lock className="size-3.5" /> : <LockOpen className="size-3.5" />}</button>
                    <button type="button" disabled={l.locked || !n || l.kind === "bed"} onClick={() => clearLayer(l)} title="Clear this layer's notes" aria-label="Clear layer"
                      className="rounded p-0.5 text-muted-foreground hover:text-foreground disabled:opacity-40"><Eraser className="size-3.5" /></button>
                    <button type="button" disabled={l.locked} onClick={() => remove(l.id)} title="Remove layer" aria-label="Remove layer"
                      className="ml-auto rounded p-0.5 text-muted-foreground hover:text-destructive disabled:opacity-40"><Trash2 className="size-3.5" /></button>
                  </div>
                  {level}
                  {(l.kind === "melodic" || l.kind === "recorded") && (
                    <label className="flex items-center gap-1.5 text-[11px] text-muted-foreground" title="Make the note rows bigger or smaller">
                      <span className="shrink-0">Note size</span>
                      <input type="range" min={12} max={32} step={2} value={rows[l.id] ?? ROW} aria-label={`${l.name} note size`} onChange={(e) => setRows((x) => ({ ...x, [l.id]: Number(e.target.value) }))} className="w-full min-w-0 accent-primary" />
                    </label>
                  )}
                </>
              }>
              {l.kind === "bed"
                ? (
                  <div className="flex h-full flex-col items-start justify-center gap-2 p-4">
                    <p className="text-sm">{BEDS.find((b) => b.id === l.bed)?.hint}.</p>
                    <p className="text-xs text-muted-foreground">Plays under the whole beat, from start to end. Turn its level down so it sits behind the voice.</p>
                    <Button size="sm" variant="outline" onClick={() => previewBed(l.bed, l.level, l.key)}><Play /> Hear 4 seconds</Button>
                  </div>
                )
                : l.kind === "drums"
                ? <DrumGrid layer={l} steps={steps} cell={cell} playStep={playStep} onChange={update} onPreview={(id) => previewDrum(l, id)} />
                : <PianoRoll layer={l} home={home(l)} row={rows[l.id] ?? ROW} steps={steps} cell={cell} noteLen={noteLen} playStep={playStep} onChange={update} onPreview={(note) => previewNote(l, note)} />}
            </Track>
          );
        })}
      </div>
      <p className="text-xs text-muted-foreground">
        Each layer has its controls on the left and its notes on the right. Collapse a layer with the arrow, or drag the bar under it to make it taller. In an instrument, click to add a note, click a note to remove it, drag its right edge to hold it longer. Notes on the same step play together as a chord.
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

const SOUND_OPTIONS = [
  ...MELODIC.map((m) => ({ value: `m:${m.id}`, label: m.label, group: "Built-in sounds" })),
  ...RECORDED.map((r) => ({ value: `r:${r.id}`, label: r.label, group: "Recorded instruments" })),
];

// One layer: its controls on the left, its editor on the right. Collapses to a
// single line, and the bar underneath drags to change its height.
function Track({ name, selected, dim, collapsed, height, onSelect, onToggle, onHeight, summary, header, children }: {
  name: string; selected: boolean; dim: boolean; collapsed: boolean; height: number;
  onSelect: () => void; onToggle: () => void; onHeight: (h: number) => void;
  summary: React.ReactNode; header: React.ReactNode; children: React.ReactNode;
}) {
  const clamp = (h: number) => Math.max(110, Math.min(900, Math.round(h)));
  function drag(e: React.PointerEvent<HTMLDivElement>) {
    e.preventDefault();
    const y0 = e.clientY;
    const target = e.currentTarget;
    target.setPointerCapture(e.pointerId);
    const move = (ev: PointerEvent) => onHeight(clamp(height + ev.clientY - y0));
    const up = () => {
      target.removeEventListener("pointermove", move);
      target.removeEventListener("pointerup", up);
    };
    target.addEventListener("pointermove", move);
    target.addEventListener("pointerup", up);
  }
  const toggle = (
    <button type="button" onClick={onToggle} aria-expanded={!collapsed} aria-label={`${collapsed ? "Open" : "Collapse"} ${name}`} title={collapsed ? "Open" : "Collapse"}
      className="shrink-0 rounded p-0.5 text-muted-foreground hover:bg-muted hover:text-foreground">
      <ChevronRight className={cn("size-4 transition-transform", !collapsed && "rotate-90")} />
    </button>
  );
  return (
    <section onPointerDown={onSelect} aria-label={name} className={cn("border-b last:border-b-0", selected && "bg-muted/25")}>
      {collapsed ? (
        <div className={cn("flex items-center gap-2 px-2 py-1.5", dim && "opacity-60")}>{toggle}{summary}</div>
      ) : (
        <>
          <div className="flex" style={{ height }}>
            <div className={cn("flex w-56 shrink-0 items-start gap-1 overflow-y-auto border-r p-2", selected && "bg-muted/40", dim && "opacity-60")}>
              {toggle}
              <div className="min-w-0 flex-1 space-y-1.5">{header}</div>
            </div>
            <div data-roll-scroll className="min-w-0 flex-1 overflow-auto bg-background">{children}</div>
          </div>
          <div role="separator" aria-orientation="horizontal" aria-label={`Resize ${name}`} tabIndex={0} title="Drag to make this layer taller or shorter"
            onPointerDown={drag} onKeyDown={(e) => { if (e.key === "ArrowDown" || e.key === "ArrowUp") { e.preventDefault(); onHeight(clamp(height + (e.key === "ArrowDown" ? 24 : -24))); } }}
            className="flex h-2.5 cursor-row-resize touch-none items-center justify-center border-t bg-muted/40 hover:bg-muted focus-visible:bg-muted focus-visible:outline-none">
            <span className="h-1 w-10 rounded-full bg-muted-foreground/40" />
          </div>
        </>
      )}
    </section>
  );
}
