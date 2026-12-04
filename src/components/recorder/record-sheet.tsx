"use client";

import { ChevronRight, Mic, Phone, Upload } from "lucide-react";
import { ResponsivePanel } from "@/components/ui/responsive-panel";
import { useRecorder } from "./recorder-provider";

// The "+" button's choices: three big rows that are easy to tap on a phone.
// A bottom sheet on phones, a side sheet on computers.
export function RecordSheet({ open, onOpenChange }: { open: boolean; onOpenChange: (o: boolean) => void }) {
  const r = useRecorder();
  const busy = r.status !== "idle";
  const pick = (go: () => void) => { onOpenChange(false); go(); };

  const rows = [
    { icon: Mic, title: "Record a meeting", hint: "In the room, or a video call.", go: () => r.openStart("meeting"), off: busy },
    { icon: Phone, title: "Record a call", hint: "Put the call on speaker.", go: () => r.openStart("phone_call"), off: busy },
    { icon: Upload, title: "Upload audio", hint: "A file from your phone or computer.", go: () => r.openUpload(), off: false },
  ];

  return (
    <ResponsivePanel open={open} onOpenChange={onOpenChange} id="record-sheet" defaultWidth={420} title="New recording"
      description={busy ? "A recording is already running. Stop it to start another." : "What do you want to record?"}>
      <div className="space-y-3 pb-2">
        {rows.map(({ icon: Icon, title, hint, go, off }) => (
          <button key={title} type="button" disabled={off} onClick={() => pick(go)}
            className="flex min-h-20 w-full items-center gap-4 rounded-2xl border bg-card p-4 text-left transition-colors hover:bg-muted/60 active:scale-[0.99] disabled:opacity-50">
            <span className="flex size-12 shrink-0 items-center justify-center rounded-full bg-foreground text-background"><Icon className="size-5" /></span>
            <span className="min-w-0 flex-1">
              <span className="block text-base font-semibold">{title}</span>
              <span className="block text-sm text-muted-foreground">{hint}</span>
            </span>
            <ChevronRight className="size-5 shrink-0 text-muted-foreground" />
          </button>
        ))}
      </div>
    </ResponsivePanel>
  );
}
