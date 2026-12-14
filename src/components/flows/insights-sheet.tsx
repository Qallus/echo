"use client";

import { useEffect, useState } from "react";
import { BarChart3, RefreshCw, Sparkles } from "lucide-react";
import { outLabel } from "@/components/flows/flow-node";
import { Button } from "@/components/ui/button";
import { Pick } from "@/components/ui/pick";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { loadFlowInsights } from "@/lib/flows/actions";
import type { FlowInsights } from "@/lib/flows/data";
import { BLOCKS, type Flow } from "@/lib/flows/schema";
import { cn } from "@/lib/utils";

// Path insights: for each block real calls reached, which way they went
// (AI steps: the path the AI chose). Studio test calls aren't counted.

const PERIODS = [{ value: "7", label: "Last 7 days" }, { value: "30", label: "Last 30 days" }, { value: "90", label: "Last 90 days" }];
const pct = (n: number, of: number) => (of ? Math.round((n / of) * 100) : 0);

export function InsightsSheet({ open, onOpenChange, flowId, flow }: { open: boolean; onOpenChange: (o: boolean) => void; flowId: string; flow: Flow }) {
  const [days, setDays] = useState(30);
  const [data, setData] = useState<FlowInsights | null>(null);
  const [loading, setLoading] = useState(false);

  async function load(d = days) {
    setLoading(true);
    setData(await loadFlowInsights(flowId, d).catch(() => null));
    setLoading(false);
  }
  useEffect(() => {
    // eslint-disable-next-line react-hooks/set-state-in-effect -- load when the panel opens
    if (open && !data) void load();
    // eslint-disable-next-line react-hooks/exhaustive-deps -- once per open
  }, [open]);

  const blocks = flow.nodes.filter((n) => data?.nodes[n.id]?.reached && n.type !== "trigger.call");
  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent className="w-full overflow-y-auto sm:max-w-md">
        <SheetHeader>
          <SheetTitle className="flex items-center gap-2"><BarChart3 className="size-4" /> Path insights</SheetTitle>
          <SheetDescription>Which way callers go from each block, on real calls. Test calls aren&apos;t counted.</SheetDescription>
        </SheetHeader>
        <div className="space-y-3 px-4 pb-6">
          <div className="flex items-center gap-2">
            <div className="flex-1">
              <Pick label="Period" value={String(days)} options={PERIODS} onChange={(v) => { setDays(Number(v)); void load(Number(v)); }} />
            </div>
            <Button size="sm" variant="outline" disabled={loading} onClick={() => void load()} aria-label="Refresh"><RefreshCw className={cn(loading && "animate-spin")} /></Button>
          </div>
          {data && (
            <p className="text-sm">
              <span className="text-2xl font-semibold tabular-nums">{data.calls.toLocaleString()}</span>{" "}
              <span className="text-muted-foreground">call{data.calls === 1 ? "" : "s"} through this tree{data.truncated ? " (the latest 2,000)" : ""}</span>
            </p>
          )}
          {data && !blocks.length && <p className="text-sm text-muted-foreground">No calls in this period yet. Once the call tree is published on a line, each call adds to these numbers.</p>}
          {blocks.map((n) => {
            const s = data!.nodes[n.id];
            const outs = Object.entries(s.outs).sort((a, b) => b[1] - a[1]);
            const left = outs.reduce((t, [, c]) => t + c, 0);
            const ai = n.type.startsWith("ai");
            return (
              <div key={n.id} className="space-y-2 rounded-xl border p-3">
                <div className="flex items-baseline gap-2">
                  <p className="min-w-0 flex-1 truncate font-medium">{n.label || BLOCKS[n.type].label}</p>
                  <p className="shrink-0 text-xs text-muted-foreground tabular-nums">{s.reached} reached · {pct(s.reached, data!.calls)}% of calls</p>
                </div>
                {ai && <p className="flex items-center gap-1 text-xs text-muted-foreground"><Sparkles className="size-3" /> AI chose a path on {s.ai} of {s.reached} calls</p>}
                {outs.length ? (
                  <ul className="space-y-1.5">
                    {outs.map(([out, count]) => (
                      <li key={out} className="space-y-1">
                        <div className="flex items-baseline gap-2 text-sm">
                          <span className="min-w-0 flex-1 truncate">{out === "transfer" ? "Put through" : out === "ended" ? "Ended without a path" : outLabel(n, out)}</span>
                          <span className="shrink-0 text-xs text-muted-foreground tabular-nums">{count} · {pct(count, left)}%</span>
                        </div>
                        <div className="h-1.5 rounded-full bg-muted" aria-hidden>
                          <div className="h-full rounded-full bg-primary" style={{ width: `${Math.max(2, pct(count, left))}%` }} />
                        </div>
                      </li>
                    ))}
                  </ul>
                ) : (
                  <p className="text-xs text-muted-foreground">{ai ? "The AI took these calls to the end (a message or hang-up)." : "Callers ended here."}</p>
                )}
              </div>
            );
          })}
        </div>
      </SheetContent>
    </Sheet>
  );
}
