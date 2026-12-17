"use client";

import { useCallback, useEffect, useState, useTransition } from "react";
import { BarChart3, Loader2, RefreshCw } from "lucide-react";
import { BarChart } from "@/components/admin/bar-chart";
import { Button } from "@/components/ui/button";
import { ResponsivePanel } from "@/components/ui/responsive-panel";
import { loadInsights } from "@/lib/automations/actions";
import type { AutomationInsights } from "@/lib/automations/data";
import { cn } from "@/lib/utils";

// How an automation is doing: who entered and how they left, people per day,
// and what each block did (sent, skipped, failed) plus who is waiting there now.

const SPANS = [7, 30, 90] as const;

/** One point per day for the last `days`, zeros included, so the bars line up with real dates. */
function perDay(daily: AutomationInsights["daily"], days: number) {
  const by = new Map(daily.map((d) => [d.day, d.n]));
  const out: { bucket: string; value: number }[] = [];
  const today = new Date();
  for (let i = days - 1; i >= 0; i--) {
    const d = new Date(Date.UTC(today.getUTCFullYear(), today.getUTCMonth(), today.getUTCDate() - i));
    const key = d.toISOString().slice(0, 10);
    out.push({ bucket: key, value: by.get(key) ?? 0 });
  }
  return out;
}

export function InsightsSheet({ open, onOpenChange, automationId, nodes, onSelect }: {
  open: boolean; onOpenChange: (o: boolean) => void; automationId: string;
  /** Blocks in canvas order, with their labels. */
  nodes: { id: string; label: string }[]; onSelect: (node: string) => void;
}) {
  const [days, setDays] = useState<number>(30);
  const [data, setData] = useState<AutomationInsights | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();

  const refresh = useCallback((span: number) => start(async () => {
    const r = await loadInsights(automationId, span);
    setError(r.error ?? null);
    setData(r.insights ?? null);
  }), [automationId]);
  useEffect(() => { if (open) refresh(days); }, [open, days, refresh]);

  const stats = data ? (new Map(data.nodes.map((n) => [n.node, n]))) : new Map();
  const rows = nodes
    .map((n) => ({ ...n, s: stats.get(n.id), here: data?.here[n.id] ?? 0 }))
    .filter((r) => r.s || r.here);
  const tiles = data ? [
    { label: "Entered", value: data.entered },
    { label: "In progress", value: data.active },
    { label: "Finished", value: data.done },
    { label: "Removed", value: data.exited },
    { label: "Failed", value: data.failed },
  ] : [];

  return (
    <ResponsivePanel open={open} onOpenChange={onOpenChange} id="automation-insights" defaultWidth={600}
      title={<span className="flex items-center gap-2"><BarChart3 className="size-4" /> Insights</span>}
      description="How many people entered, how they left, and what each block did."
      actions={<Button variant="ghost" size="icon-sm" onClick={() => refresh(days)} disabled={pending} aria-label="Refresh"><RefreshCw className={cn(pending && "animate-spin")} /></Button>}>
      <div className="space-y-5">
        <div className="flex gap-1.5" role="tablist" aria-label="Time range">
          {SPANS.map((d) => (
            <button key={d} type="button" role="tab" aria-selected={days === d} onClick={() => setDays(d)}
              className={cn("rounded-full border px-2.5 py-1 text-xs", days === d ? "border-primary bg-primary text-primary-foreground" : "hover:bg-muted")}>
              Last {d} days
            </button>
          ))}
        </div>
        {error && <p className="rounded-md border border-destructive/40 bg-destructive/5 px-3 py-2 text-sm text-destructive">{error}</p>}
        {!data ? (
          !error && <p className="flex items-center gap-2 text-sm text-muted-foreground"><Loader2 className="size-4 animate-spin" /> Loading…</p>
        ) : (
          <>
            <div className="grid grid-cols-2 gap-2 sm:grid-cols-5">
              {tiles.map((t) => (
                <div key={t.label} className="rounded-xl border bg-card p-3">
                  <p className="text-xs text-muted-foreground">{t.label}</p>
                  <p className="text-xl font-semibold tabular-nums">{t.value.toLocaleString()}</p>
                </div>
              ))}
            </div>
            <p className="-mt-3 text-xs text-muted-foreground">People who entered in the last {data.days} days, by where they are now.</p>

            <BarChart title="People entered per day" points={perDay(data.daily, data.days)} unit="count" by="day" />

            <section className="space-y-2">
              <h3 className="text-sm font-medium">Blocks</h3>
              {rows.length === 0 ? <p className="text-sm text-muted-foreground">Nothing has run in this time.</p> : (
                <div className="overflow-x-auto rounded-xl border">
                  <table className="w-full text-sm">
                    <thead className="bg-muted/50 text-xs text-muted-foreground">
                      <tr><th className="px-3 py-2 text-left font-medium">Block</th><th className="px-2 py-2 text-right font-medium">Ran</th>
                        <th className="px-2 py-2 text-right font-medium">Skipped</th><th className="px-2 py-2 text-right font-medium">Failed</th>
                        <th className="px-3 py-2 text-right font-medium">Here now</th></tr>
                    </thead>
                    <tbody>
                      {rows.map((r) => (
                        <tr key={r.id} className="border-t hover:bg-muted/40">
                          <td className="px-3 py-1.5"><button type="button" onClick={() => onSelect(r.id)} className="text-left hover:underline">{r.label}</button></td>
                          <td className="px-2 py-1.5 text-right tabular-nums">{r.s?.done ?? 0}</td>
                          <td className="px-2 py-1.5 text-right tabular-nums text-muted-foreground">{r.s?.skipped ?? 0}</td>
                          <td className={cn("px-2 py-1.5 text-right tabular-nums", r.s?.failed ? "font-medium text-destructive" : "text-muted-foreground")}>{r.s?.failed ?? 0}</td>
                          <td className="px-3 py-1.5 text-right tabular-nums">{r.here || ""}</td>
                        </tr>
                      ))}
                    </tbody>
                  </table>
                </div>
              )}
              <p className="text-xs text-muted-foreground">Skipped means the block chose not to send, for example quiet hours, opt-outs or a missing phone number.</p>
            </section>

            {data.reasons.length > 0 && (
              <section className="space-y-2">
                <h3 className="text-sm font-medium">Why people left early</h3>
                <ul className="space-y-1 text-sm">
                  {data.reasons.map((r, i) => (
                    <li key={i} className="flex items-start justify-between gap-3 rounded-md border px-3 py-1.5">
                      <span className="min-w-0"><span className={cn("text-xs font-medium", r.status === "failed" ? "text-destructive" : "text-muted-foreground")}>{r.status === "failed" ? "Failed" : "Removed"}</span> · {r.reason}</span>
                      <span className="shrink-0 tabular-nums">{r.n}</span>
                    </li>
                  ))}
                </ul>
              </section>
            )}
          </>
        )}
      </div>
    </ResponsivePanel>
  );
}
