"use client";

import { useEffect, useRef, type PointerEvent } from "react";
import { isSharp } from "@/lib/studio/drum-engine";
import type { Note, NoteLayer } from "@/lib/studio/beat";
import { cn } from "@/lib/utils";

// One melodic layer's piano roll: every note from C1 to C6 (no hidden
// octaves), steps across. Click an empty spot to add a note of the chosen
// length, click a note to remove it, drag its right edge to hold it longer.
// Several notes on one step make a chord.
const NAMES = ["C", "C#", "D", "D#", "E", "F", "F#", "G", "G#", "A", "A#", "B"];
export const ROLL_NOTES = Array.from({ length: 61 }, (_, i) => `${NAMES[i % 12]}${1 + Math.floor(i / 12)}`).reverse(); // C6 at the top
/** Default note row height in pixels (each layer has a Note size slider). */
export const ROW = 18;

export function PianoRoll({ layer, home, row = ROW, steps, cell, noteLen, playStep, onChange, onPreview }: {
  layer: NoteLayer;
  /** Note row height in pixels. */
  row?: number;
  /** The note to open at when the layer is empty. */
  home: string;
  steps: number;
  cell: number;
  noteLen: number;
  playStep: number;
  onChange: (l: NoteLayer) => void;
  onPreview: (note: string) => void;
}) {
  const ref = useRef<HTMLDivElement>(null);
  const ro = layer.locked;
  const rowOf = (note: string) => ROLL_NOTES.indexOf(note);

  // Open scrolled to where the notes are (or middle C).
  useEffect(() => {
    const box = ref.current?.closest("[data-roll-scroll]");
    if (!box) return;
    const rows = layer.notes.map((n) => rowOf(n.note)).filter((r) => r >= 0);
    const mid = rows.length ? (Math.min(...rows) + Math.max(...rows)) / 2 : rowOf(home);
    // After the panels have their sizes.
    const id = requestAnimationFrame(() => { box.scrollTop = Math.max(0, mid * row - box.clientHeight / 2); });
    return () => cancelAnimationFrame(id);
    // Only when the layer first appears.
  }, []); // eslint-disable-line react-hooks/exhaustive-deps

  const set = (notes: Note[]) => onChange({ ...layer, notes });

  function add(e: PointerEvent<HTMLDivElement>) {
    if (ro || e.target !== e.currentTarget) return;
    const r = e.currentTarget.getBoundingClientRect();
    const step = Math.floor((e.clientX - r.left) / cell);
    const note = ROLL_NOTES[Math.floor((e.clientY - r.top) / row)];
    if (!note || step < 0 || step >= steps) return;
    if (layer.notes.some((n) => n.note === note && n.step === step)) return;
    onPreview(note);
    set([...layer.notes, { step, note, len: Math.min(noteLen, steps - step) }]);
  }

  function stretch(e: PointerEvent<HTMLSpanElement>, i: number) {
    e.stopPropagation();
    e.preventDefault();
    if (ro) return;
    const x0 = e.clientX;
    const n = layer.notes[i];
    const target = e.currentTarget;
    target.setPointerCapture(e.pointerId);
    const move = (ev: globalThis.PointerEvent) => {
      const len = Math.max(1, Math.min(steps - n.step, n.len + Math.round((ev.clientX - x0) / cell)));
      set(layer.notes.map((m, j) => (j === i ? { ...m, len } : m)));
    };
    const up = () => {
      target.removeEventListener("pointermove", move);
      target.removeEventListener("pointerup", up);
    };
    target.addEventListener("pointermove", move);
    target.addEventListener("pointerup", up);
  }

  return (
    <div ref={ref} className="flex w-max min-w-full">
      {/* A keyboard down the side: black keys dark and shorter, click a key to hear it. */}
      <div className="sticky left-0 z-20 w-44 shrink-0 border-r bg-background">
        {ROLL_NOTES.map((note) => {
          const black = isSharp(note);
          const c = note.startsWith("C") && !black;
          return (
            <button key={note} type="button" onClick={() => onPreview(note)} style={{ height: row }} title={`${note}: hear it`}
              className="flex w-full items-stretch border-b border-border/50 text-left leading-none hover:bg-primary/10">
              <span className={cn("flex items-center px-2", row >= 16 ? "text-[11px]" : "text-[9px]",
                black ? "w-[62%] rounded-r-sm bg-foreground/80 text-background" : "w-full text-foreground/80", c && "font-semibold text-foreground")}>
                {row >= 12 || c ? note : ""}
              </span>
            </button>
          );
        })}
      </div>
      <div
        onPointerDown={add}
        className={cn("relative shrink-0", ro ? "cursor-not-allowed" : "cursor-cell")}
        style={{
          width: steps * cell,
          height: ROLL_NOTES.length * row,
          backgroundImage: [
            `repeating-linear-gradient(to right, var(--border) 0 1px, transparent 1px ${cell}px)`,
            `repeating-linear-gradient(to right, color-mix(in oklab, var(--foreground) 25%, transparent) 0 1px, transparent 1px ${cell * 4}px)`,
            `repeating-linear-gradient(to bottom, transparent 0 ${row - 1}px, color-mix(in oklab, var(--border) 60%, transparent) ${row - 1}px ${row}px)`,
          ].join(","),
        }}
      >
        {ROLL_NOTES.map((note, r) => isSharp(note) && <div key={note} className="pointer-events-none absolute inset-x-0 bg-muted/50" style={{ top: r * row, height: row }} />)}
        {playStep >= 0 && <div className="pointer-events-none absolute inset-y-0 bg-primary/10" style={{ left: playStep * cell, width: cell }} />}
        {layer.notes.map((n, i) => {
          const r = rowOf(n.note);
          if (r < 0) return null;
          return (
            <button key={`${n.step}-${n.note}`} type="button" disabled={ro} title={`${n.note} · ${n.len} step${n.len === 1 ? "" : "s"}. Click to remove, drag the right edge to hold longer.`}
              onPointerDown={(e) => e.stopPropagation()}
              onClick={() => set(layer.notes.filter((_, j) => j !== i))}
              className={cn("absolute rounded-[3px] border border-primary-foreground/30 bg-primary text-left disabled:cursor-not-allowed", layer.muted && "opacity-40")}
              style={{ top: r * row + 1, height: row - 2, left: n.step * cell + 1, width: n.len * cell - 2 }}>
              {row >= 14 && n.len * cell >= 34 && <span className="pointer-events-none absolute inset-y-0 left-1.5 flex items-center text-[10px] font-medium leading-none text-primary-foreground">{n.note}</span>}
              {!ro && <span onPointerDown={(e) => stretch(e, i)} onClick={(e) => e.stopPropagation()} className="absolute inset-y-0 right-0 w-2 cursor-ew-resize rounded-r-[3px] bg-primary-foreground/25" />}
            </button>
          );
        })}
      </div>
    </div>
  );
}
