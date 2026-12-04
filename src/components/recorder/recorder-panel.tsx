"use client";

import { useEffect, useRef, useState } from "react";
import {
  AudioLines, Briefcase, ChevronLeft, ChevronRight, Download, Flag, Loader2, Lock, Maximize2, Mic, MicOff, Minus, Pause,
  PictureInPicture2, Play, RotateCcw, Square, SquarePen, Trash2, X,
} from "lucide-react";
import { Button } from "@/components/ui/button";
import { formatClock, spaceLabel } from "@/lib/format";
import { readLevel } from "@/lib/recorder/media";
import { cn } from "@/lib/utils";
import { useRecorder } from "./recorder-provider";

const TIPS_KEY = "echo.recorderTips.v1";
const TIPS = [
  { title: "Capture ideas as they come", body: "Type a quick note and press Enter. It's saved as a highlight at this moment in the recording." },
  { title: "Flag a moment", body: "No time to type? Tap the flag to mark this point. Add words later from the recording page." },
  { title: "Pause or stop anytime", body: "Pause for side conversations. Stop saves the recording and opens it." },
  { title: "Saved where you chose", body: "The header shows where this recording goes: your team's Business workspace or your private Personal one." },
];

// The in-call panel. Docked bottom-right in Echo, or inside the always-on-top
// pop-out window (Document Picture-in-Picture) where the browser supports it.
export function RecorderPanel({ inPip = false }: { inPip?: boolean }) {
  const r = useRecorder();
  const [minimized, setMinimized] = useState(false);
  const [draft, setDraft] = useState("");
  // First-run tips (the panel only ever renders in the browser, so localStorage is safe here).
  const [tip, setTip] = useState<number | null>(() => { try { return localStorage.getItem(TIPS_KEY) ? null : 0; } catch { return null; } });
  const list = useRef<HTMLOListElement>(null);

  const closeTips = () => { setTip(null); try { localStorage.setItem(TIPS_KEY, "1"); } catch {} };

  useEffect(() => { list.current?.lastElementChild?.scrollIntoView({ block: "nearest" }); }, [r.notes.length]);

  if (!r.session) return null;
  const ws = r.session.workspace;
  const recording = r.status === "recording" || r.status === "paused";

  if (!inPip && r.inPip) {
    return (
      <div className="fixed right-4 bottom-[calc(var(--bottom-nav)+1rem)] z-40 flex items-center gap-2 rounded-full border bg-background px-3 py-1.5 text-sm shadow-lg">
        <span className="size-2 animate-pulse rounded-full bg-red-500" /> Recording in the pop-out window · {formatClock(r.elapsed)}
      </div>
    );
  }

  if (!inPip && minimized) {
    return (
      <button onClick={() => setMinimized(false)}
        className="fixed right-4 bottom-[calc(var(--bottom-nav)+1rem)] z-40 flex items-center gap-2 rounded-full border bg-background px-3 py-1.5 text-sm shadow-lg hover:bg-muted">
        <span className={cn("size-2 rounded-full bg-red-500", r.status === "recording" && "animate-pulse")} />
        {r.status === "paused" ? "Paused" : "Recording"} · {formatClock(r.elapsed)}
        {r.silent && <span className="flex items-center gap-1 text-amber-600 dark:text-amber-400"><MicOff className="size-3.5" /> No sound</span>}
        <Maximize2 className="size-3.5 text-muted-foreground" />
      </button>
    );
  }

  return (
    <div className={cn("flex flex-col bg-background text-foreground",
      inPip ? "h-svh" : cn("fixed inset-x-2 bottom-[calc(var(--bottom-nav)+0.5rem)] z-40 h-[min(36rem,calc(100svh-var(--bottom-nav)-1rem))] rounded-2xl border shadow-2xl",
        "md:inset-x-auto md:right-4 md:bottom-[calc(var(--bottom-nav)+1rem)] md:h-[34rem] md:max-h-[calc(100svh-var(--bottom-nav)-5rem)] md:w-[24rem]"),
      // A red edge while live, amber while paused, so it reads as recording at a glance.
      !inPip && r.status === "recording" && "border-red-500/70 ring-2 ring-red-500/25",
      !inPip && r.status === "paused" && "border-amber-500/70 ring-2 ring-amber-500/25")}>
      {/* Header: where this recording will be saved */}
      <div className="flex items-center gap-2 border-b px-3 py-2">
        <AudioLines className="size-4" />
        <span className={cn("flex min-w-0 items-center gap-1 rounded-md bg-muted px-2 py-0.5 text-xs font-medium", tip === 3 && "ring-2 ring-primary")}>
          {ws.isPersonal ? <Lock className="size-3 shrink-0" /> : <Briefcase className="size-3 shrink-0" />}
          <span className="truncate">{ws.isPersonal ? "Personal" : `Business · ${spaceLabel(ws)}`}</span>
        </span>
        <span className="ml-auto" />
        {!inPip && r.pipSupported && recording && (
          <Button variant="ghost" size="icon-sm" aria-label="Pop out (stays on top of other windows)" title="Pop out" onClick={() => void r.popOut()}>
            <PictureInPicture2 />
          </Button>
        )}
        {!inPip && <Button variant="ghost" size="icon-sm" aria-label="Minimize" onClick={() => setMinimized(true)}><Minus /></Button>}
      </div>

      {/* Live bar: says plainly that this is recording (or paused), with the time. */}
      {recording && (
        <div className={cn("flex items-center gap-2 px-3 py-1.5 text-xs font-semibold tracking-wide uppercase",
          r.status === "paused" ? "bg-amber-500/15 text-amber-800 dark:text-amber-300" : "bg-red-500/10 text-red-600 dark:text-red-400")}>
          <span className="relative flex size-2.5">
            {r.status === "recording" && <span className="absolute inline-flex size-full animate-ping rounded-full bg-red-500 opacity-75" />}
            <span className={cn("relative inline-flex size-2.5 rounded-full", r.status === "paused" ? "bg-amber-500" : "bg-red-500")} />
          </span>
          {r.status === "paused" ? "Paused" : "Live recording"}
        </div>
      )}

      {/* The big clock: easy to read from across the table. */}
      {recording && (
        <div className="flex shrink-0 flex-col items-center gap-2 border-b px-3 py-4">
          <span className={cn("relative flex size-16 items-center justify-center rounded-full",
            r.status === "paused" ? "bg-amber-500/15 text-amber-700 dark:text-amber-300" : "bg-red-500/10 text-red-600 dark:text-red-400")}>
            {r.status === "recording" && <span className="absolute inset-0 animate-ping rounded-full bg-red-500/15" />}
            <Mic className="relative size-7" />
          </span>
          <p className="text-5xl font-semibold tabular-nums" aria-live="off">{formatClock(r.elapsed)}</p>
          <LevelMeter big analyser={r.status === "recording" ? r.analyser : null} />
        </div>
      )}

      <div className="relative flex min-h-0 flex-1 flex-col gap-3 p-3">
        <div>
          <h2 className="text-sm font-medium">Notes and highlights</h2>
          <p className="truncate text-xs text-muted-foreground">{r.session.title}</p>
        </div>

        {r.silent && (
          <div role="alert" className="flex gap-2 rounded-lg border border-amber-500/40 bg-amber-500/10 p-2.5 text-sm">
            <MicOff className="mt-0.5 size-4 shrink-0 text-amber-600 dark:text-amber-400" />
            <div className="space-y-1">
              <p className="font-medium">Echo hasn&apos;t heard anything for 15 seconds</p>
              <p className="text-xs text-muted-foreground">If people are talking, check that your microphone is on and not muted. On a phone call, your phone gives the microphone to the call: put it on speaker next to another device running Echo.</p>
            </div>
          </div>
        )}

        {recording && (
          <form className={cn("flex items-center gap-2 rounded-lg border bg-muted/40 px-2.5", tip === 0 && "ring-2 ring-primary")}
            onSubmit={(e) => { e.preventDefault(); r.addNote(draft); setDraft(""); }}>
            <SquarePen className="size-4 shrink-0 text-muted-foreground" />
            <input value={draft} onChange={(e) => setDraft(e.target.value)} maxLength={2000}
              placeholder="Jot down key points or ideas instantly" aria-label="Add a note"
              className="h-9 flex-1 bg-transparent text-sm outline-none placeholder:text-muted-foreground" />
          </form>
        )}

        <ol ref={list} className="min-h-0 flex-1 space-y-1.5 overflow-y-auto text-sm">
          {r.notes.map((n, i) => (
            <li key={i} className="flex gap-2">
              <span className="w-11 shrink-0 tabular-nums text-xs leading-5 text-muted-foreground">{formatClock(n.startSec)}</span>
              {n.flag ? <span className="flex items-center gap-1 text-muted-foreground"><Flag className="size-3.5" /> Flagged moment</span> : <span>{n.text}</span>}
            </li>
          ))}
          {!r.notes.length && recording && <li className="text-xs text-muted-foreground">Notes and flags you add appear here.</li>}
        </ol>

        {r.status === "saving" && (
          <p className="flex items-center gap-2 text-sm text-muted-foreground"><Loader2 className="size-4 animate-spin" /> Saving to {spaceLabel(ws)}…</p>
        )}
        {r.status === "failed" && (
          <div className="space-y-2 rounded-lg border border-destructive/40 p-2.5 text-sm">
            <p className="text-destructive">{r.error}</p>
            <p className="text-xs text-muted-foreground">Your audio is still here. Try again, or download it so nothing is lost.</p>
            <div className="flex flex-wrap gap-2">
              <Button size="sm" onClick={r.retrySave}><RotateCcw /> Try again</Button>
              <Button size="sm" variant="outline" onClick={r.downloadAudio}><Download /> Download</Button>
              <Button size="sm" variant="ghost" onClick={r.discard}><Trash2 /> Discard</Button>
            </div>
          </div>
        )}

        {tip !== null && recording && (
          <div role="dialog" aria-label="Recorder tips" className="absolute inset-x-3 top-24 z-10 space-y-2 rounded-xl border bg-background p-4 shadow-lg">
            <div className="flex items-center justify-between text-xs font-medium text-muted-foreground">
              {tip + 1} OF {TIPS.length}
              <button aria-label="Close tips" onClick={closeTips} className="hover:text-foreground"><X className="size-4" /></button>
            </div>
            <p className="font-medium">{TIPS[tip].title}</p>
            <p className="text-sm text-muted-foreground">{TIPS[tip].body}</p>
            <div className="flex justify-end gap-1">
              <Button variant="ghost" size="icon-sm" aria-label="Previous tip" disabled={tip === 0} onClick={() => setTip(tip - 1)}><ChevronLeft /></Button>
              {tip < TIPS.length - 1
                ? <Button variant="ghost" size="icon-sm" aria-label="Next tip" onClick={() => setTip(tip + 1)}><ChevronRight /></Button>
                : <Button size="sm" onClick={closeTips}>Got it</Button>}
            </div>
          </div>
        )}
      </div>

      {recording && (
        <div className={cn("grid shrink-0 grid-cols-3 gap-2 border-t p-3 pb-[calc(0.75rem+env(safe-area-inset-bottom,0px))]", tip === 2 && "ring-2 ring-inset ring-primary")}>
          {r.status === "paused"
            ? <BigButton icon={<Play />} label="Resume" onClick={r.resume} />
            : <BigButton icon={<Pause />} label="Pause" onClick={r.pause} />}
          <BigButton icon={<Square className="fill-current" />} label="Stop" aria="Stop and save" onClick={r.stop} stop />
          <BigButton icon={<Flag />} label="Flag" aria="Flag this moment" onClick={r.flag} className={cn(tip === 1 && "ring-2 ring-primary")} />
        </div>
      )}
    </div>
  );
}

function BigButton({ icon, label, aria, onClick, stop, className }: { icon: React.ReactNode; label: string; aria?: string; onClick: () => void; stop?: boolean; className?: string }) {
  return (
    <button type="button" onClick={onClick} aria-label={aria ?? label}
      className={cn("flex min-h-16 flex-col items-center justify-center gap-1 rounded-xl border text-sm font-medium transition-colors active:scale-95 [&_svg]:size-5",
        stop ? "border-red-600 bg-red-600 text-white hover:bg-red-700" : "hover:bg-muted", className)}>
      {icon}{label}
    </button>
  );
}

// Bars that follow the input level.
function LevelMeter({ analyser, big }: { analyser: AnalyserNode | null; big?: boolean }) {
  const [level, setLevel] = useState(0);
  useEffect(() => {
    if (!analyser) return;
    const buf = new Uint8Array(analyser.fftSize);
    let raf = 0;
    const tick = () => { setLevel(readLevel(analyser, buf)); raf = requestAnimationFrame(tick); };
    raf = requestAnimationFrame(tick);
    return () => cancelAnimationFrame(raf);
  }, [analyser]);
  return (
    <span className={cn("flex items-end", big ? "h-8 gap-1" : "h-4 gap-0.5")} aria-hidden>
      {(big ? [0.1, 0.2, 0.3, 0.4, 0.5, 0.6, 0.7, 0.8, 0.9, 1] : [0.2, 0.4, 0.6, 0.8, 1]).map((t) => (
        <span key={t} className={cn("rounded-full bg-muted-foreground/30", big ? "w-1.5" : "w-0.5", analyser && level >= t * 0.8 && "bg-foreground")}
          style={{ height: `${30 + t * 70}%` }} />
      ))}
    </span>
  );
}
