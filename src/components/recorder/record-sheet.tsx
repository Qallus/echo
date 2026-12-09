"use client";

import { useState } from "react";
import { ChevronRight, Lightbulb, Loader2, Mic, MonitorSpeaker, Phone, Upload } from "lucide-react";
import { ResponsivePanel } from "@/components/ui/responsive-panel";
import type { CaptureMode } from "@/lib/recorder/media";
import type { RecordingSource } from "@/lib/types";
import { canShareTab, useRecorder } from "./recorder-provider";

// The "+" button's choices: four big rows that are easy to tap on a phone.
// A bottom sheet on phones, a side sheet on computers. Recording starts right
// away; where it's saved is chosen after it stops (the Save sheet).
// On a computer, "Record a meeting" first asks whether to add a shared tab.

export type SheetState = { view: "menu" | "audio"; error?: string };

type Row = { icon: typeof Mic; title: string; hint: string; go: () => void; off?: boolean };

export function RecordSheet({ state, onChange }: { state: SheetState | null; onChange: (s: SheetState | null) => void }) {
  const r = useRecorder();
  const [starting, setStarting] = useState(false);
  const busy = r.status !== "idle";
  const close = () => onChange(null);

  const go = async (source: RecordingSource, mode: CaptureMode = "mic", idea = false) => {
    setStarting(true);
    const err = await r.begin(source, mode, { idea });
    setStarting(false);
    if (err) onChange({ view: state?.view ?? "menu", error: err }); else close();
  };

  const menu: Row[] = [
    { icon: Mic, title: "Record a meeting", hint: "In the room, or a video call.", off: busy,
      go: () => (canShareTab() ? onChange({ view: "audio" }) : void go("meeting")) },
    { icon: Phone, title: "Record a call", hint: "Put the call on speaker.", off: busy, go: () => void go("phone_call") },
    { icon: Lightbulb, title: "Record an idea", hint: "Say it out loud. Saved as a feature request.", off: busy, go: () => void go("meeting", "mic", true) },
    { icon: Upload, title: "Upload audio", hint: "A file from your phone or computer.", go: () => { close(); r.openUpload(); } },
  ];
  const audio: Row[] = [
    { icon: Mic, title: "Microphone", hint: "In the room, or a call on speaker.", go: () => void go("meeting", "mic") },
    { icon: MonitorSpeaker, title: "Microphone + meeting audio", hint: "Also records a Meet, Zoom or Teams tab you share.", go: () => void go("meeting", "mic+tab") },
  ];
  const view = state?.view ?? "menu";
  const rows = view === "audio" ? audio : menu;

  return (
    <ResponsivePanel open={state !== null} onOpenChange={(o) => { if (!o) close(); }} id="record-sheet" defaultWidth={420}
      title={view === "audio" ? "Record a meeting" : "New recording"}
      description={busy && view === "menu" ? "A recording is already running. Stop it to start another."
        : view === "audio" ? "What should Echo listen to?" : "What do you want to record?"}>
      <div className="space-y-3 pb-2">
        {rows.map(({ icon: Icon, title, hint, go: pick, off }) => (
          <button key={title} type="button" disabled={off || starting} onClick={pick}
            className="flex min-h-20 w-full items-center gap-4 rounded-2xl border bg-card p-4 text-left transition-colors hover:bg-muted/60 active:scale-[0.99] disabled:opacity-50">
            <span className="flex size-12 shrink-0 items-center justify-center rounded-full bg-foreground text-background"><Icon className="size-5" /></span>
            <span className="min-w-0 flex-1">
              <span className="block text-base font-semibold">{title}</span>
              <span className="block text-sm text-muted-foreground">{hint}</span>
            </span>
            <ChevronRight className="size-5 shrink-0 text-muted-foreground" />
          </button>
        ))}
        {starting && <p className="flex items-center gap-2 text-sm text-muted-foreground"><Loader2 className="size-4 animate-spin" /> Starting… allow the microphone if your browser asks.</p>}
        {state?.error && <p role="alert" className="rounded-xl border border-destructive/40 p-3 text-sm text-destructive">{state.error}</p>}
        {view === "audio" && (
          <button type="button" onClick={() => onChange({ view: "menu" })} className="w-full py-2 text-sm text-muted-foreground hover:text-foreground">Back</button>
        )}
      </div>
    </ResponsivePanel>
  );
}
