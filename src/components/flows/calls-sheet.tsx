"use client";

import { useEffect, useState } from "react";
import { PhoneIncoming, RefreshCw } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { loadFlowRuns } from "@/lib/flows/actions";
import type { FlowRun } from "@/lib/flows/data";
import type { Flow } from "@/lib/flows/schema";
import { cn } from "@/lib/utils";

// Recent calls through this call tree. Picking one highlights the path it
// took on the canvas.

const when = (iso: string) => new Date(iso).toLocaleString("en-US", { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" });
const pretty = (n: string | null) => (n ? n.replace(/^\+1(\d{3})(\d{3})(\d{4})$/, "($1) $2-$3") : "Unknown caller");
const OUT: Record<string, string> = {
  next: "next", open: "open", closed: "closed", holiday: "holiday", noMatch: "no match", noInput: "no input", connected: "connected", noAnswer: "no answer",
  busy: "busy", failed: "failed", recorded: "left a message", none: "no message", handoff: "to the AI assistant", extension: "dialed an extension",
  extension_voicemail: "extension voicemail", next_target: "tried the next number", saved: "saved",
  done: "got the details", refused: "refused", booked: "booked", noTime: "no time worked", transfer: "putting through",
};
const FIELD: Record<string, string> = { caller_name: "Name", summary: "Summary", reason: "Reason", when: "Booked for", texted: "Text confirmation" };

// What an AI step chose and collected (logged when the call came back to the tree).
function AiDetails({ data }: { data: Record<string, unknown> }) {
  const collected = Object.entries((data.collected ?? {}) as Record<string, unknown>).filter(([, v]) => typeof v === "string" && v);
  if (data.by !== "ai" || (!collected.length && !data.label)) return null;
  return (
    <div className="space-y-1 rounded-lg border bg-muted/30 p-2 text-xs">
      {typeof data.label === "string" && data.label && <p><span className="text-muted-foreground">AI chose:</span> {data.label}</p>}
      {collected.map(([k, v]) => (
        <p key={k}><span className="text-muted-foreground">{FIELD[k] ?? k.replace(/_/g, " ")}:</span> {String(v)}</p>
      ))}
    </div>
  );
}

export function CallsSheet({ open, onOpenChange, flowId, flow, picked, onPick }: {
  open: boolean; onOpenChange: (o: boolean) => void; flowId: string; flow: Flow; picked: string | null; onPick: (run: FlowRun | null) => void;
}) {
  const [runs, setRuns] = useState<FlowRun[] | null>(null);
  const [loading, setLoading] = useState(false);
  const label = (id: string) => flow.nodes.find((n) => n.id === id)?.label || id;

  async function load() {
    setLoading(true);
    setRuns(await loadFlowRuns(flowId).catch(() => []));
    setLoading(false);
  }
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- load when the panel opens
    if (open && runs === null) void load();
    // eslint-disable-next-line react-hooks/exhaustive-deps -- once per open
  }, [open]);

  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent className="w-full overflow-y-auto sm:max-w-md">
        <SheetHeader>
          <SheetTitle className="flex items-center gap-2"><PhoneIncoming className="size-4" /> Calls</SheetTitle>
          <SheetDescription>The last 50 calls through this call tree. Pick one to see its path on the canvas.</SheetDescription>
        </SheetHeader>
        <div className="space-y-2 px-4 pb-6">
          <div className="flex items-center gap-2">
            <Button size="sm" variant="outline" disabled={loading} onClick={() => void load()}><RefreshCw className={cn(loading && "animate-spin")} /> Refresh</Button>
            {picked && <Button size="sm" variant="ghost" onClick={() => onPick(null)}>Clear highlight</Button>}
          </div>
          {runs?.length === 0 && <p className="text-sm text-muted-foreground">No calls yet. Once the call tree is published on a line, each call shows up here.</p>}
          {runs?.map((r) => (
            <button key={r.id} type="button" onClick={() => onPick(r)}
              className={cn("w-full space-y-2 rounded-xl border p-3 text-left transition-colors hover:bg-muted/50", picked === r.id && "border-foreground bg-muted/50")}>
              <div className="flex items-center gap-2">
                <span className="font-medium">{pretty(r.from)}</span>
                <Badge variant={r.status === "failed" ? "destructive" : r.status === "running" ? "default" : "secondary"}>{r.status === "running" ? "On the call" : r.status === "failed" ? "Failed" : "Ended"}</Badge>
                <span className="ml-auto text-xs text-muted-foreground">{when(r.startedAt)}</span>
              </div>
              <ol className="flex flex-wrap items-center gap-1 text-xs">
                {r.steps.map((s) => (
                  <li key={s.seq} className="rounded-md bg-muted px-1.5 py-0.5">
                    {s.data.by === "ai" && <span className="font-medium">AI · </span>}
                    {label(s.node)}{s.transition ? <span className="text-muted-foreground"> · {OUT[s.transition] ?? ((typeof s.data.label === "string" && s.data.label) || s.transition)}</span> : null}
                    {typeof s.data.digits === "string" && s.data.digits ? <span className="text-muted-foreground"> ({s.data.digits})</span> : null}
                  </li>
                ))}
              </ol>
              {r.steps.map((s) => <AiDetails key={`ai-${s.seq}`} data={s.data} />)}
              {r.version !== null && <p className="text-[11px] text-muted-foreground">Version {r.version}</p>}
            </button>
          ))}
        </div>
      </SheetContent>
    </Sheet>
  );
}
