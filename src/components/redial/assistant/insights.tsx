"use client";

import { useSyncExternalStore } from "react";
import Link from "next/link";
import { CATEGORY_LABEL } from "@/lib/redial/types";
import type { InsightCall } from "@/lib/redial/data";
import { cn } from "@/lib/utils";

// Insights for the AI Call Assistant: what it handled over a period, the
// change from the period before, calls per day (the viewer's own days), who
// called and why. Plain numbers first; one simple chart.

const HANDLED = ["screening", "connecting", "connected", "message", "completed"];
const handled = (c: InsightCall) => Boolean(c.ai_seconds) || HANDLED.includes(c.status);
const stopped = (c: InsightCall) => c.status === "blocked" || c.category === "spam" || c.verdict === "likely_scam";
const length = (s: number) => (s < 60 ? `${s}s` : `${Math.floor(s / 60)}m ${s % 60}s`);
const noop = () => () => {};

export function Insights({ calls, days, now, base }: { calls: InsightCall[]; days: number; now: number; base: string }) {
  // Day buckets use the viewer's time zone, so the chart draws after hydration.
  const mounted = useSyncExternalStore(noop, () => true, () => false);
  const start = now - days * 86400_000;
  const cur = calls.filter((c) => new Date(c.started_at).getTime() >= start);
  const prev = calls.filter((c) => new Date(c.started_at).getTime() < start);
  const answered = cur.filter(handled), answeredBefore = prev.filter(handled);
  const timed = answered.filter((c) => c.duration_seconds);
  const avg = timed.length ? Math.round(timed.reduce((a, c) => a + (c.duration_seconds ?? 0), 0) / timed.length) : 0;
  const aiMinutes = Math.round(cur.reduce((a, c) => a + (c.ai_seconds ?? 0), 0) / 60);

  const stats = [
    { label: "Calls answered", now: answered.length, before: answeredBefore.length },
    { label: "Messages taken", now: cur.filter((c) => c.status === "message").length, before: prev.filter((c) => c.status === "message").length },
    { label: "Put through to you", now: cur.filter((c) => c.status === "connected").length, before: prev.filter((c) => c.status === "connected").length },
    { label: "Spam and scams stopped", now: cur.filter(stopped).length, before: prev.filter(stopped).length },
    { label: "Urgent calls", now: cur.filter((c) => c.urgency === "high").length, before: prev.filter((c) => c.urgency === "high").length },
  ];
  const kinds = Object.entries(CATEGORY_LABEL)
    .map(([k, label]) => ({ label, n: answered.filter((c) => (c.category ?? "unknown") === k).length }))
    .filter((k) => k.n).sort((a, b) => b.n - a.n);
  const reasons = answered.map((c) => c.purpose?.trim()).filter((p): p is string => Boolean(p)).slice(0, 6);

  return (
    <div className="space-y-8">
      <nav aria-label="Period" className="flex w-fit gap-1 rounded-full border bg-muted/40 p-1">
        {[7, 30, 90].map((d) => (
          <Link key={d} href={`${base}&days=${d}`} aria-current={d === days ? "page" : undefined}
            className={cn("rounded-full px-4 py-1.5 text-sm font-medium", d === days ? "bg-card shadow-sm" : "text-muted-foreground hover:text-foreground")}>
            {d} days
          </Link>
        ))}
      </nav>

      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-3 2xl:grid-cols-6">
        {stats.map((s) => (
          <div key={s.label} className="rounded-2xl border bg-card p-4">
            <p className="text-sm text-muted-foreground">{s.label}</p>
            <p className="mt-1 text-3xl font-semibold tabular-nums">{s.now}</p>
            <p className="mt-1 text-xs text-muted-foreground">{change(s.now, s.before, days)}</p>
          </div>
        ))}
        <div className="rounded-2xl border bg-card p-4">
          <p className="text-sm text-muted-foreground">Average call</p>
          <p className="mt-1 text-3xl font-semibold tabular-nums">{avg ? length(avg) : "–"}</p>
          <p className="mt-1 text-xs text-muted-foreground">{aiMinutes} AI minute{aiMinutes === 1 ? "" : "s"} used</p>
        </div>
      </div>

      <section className="space-y-3 rounded-2xl border bg-card p-5">
        <h2 className="text-base font-semibold">Calls answered per {days > 30 ? "week" : "day"}</h2>
        {mounted ? <PerDay calls={answered} days={days} now={now} /> : <div className="h-40" />}
      </section>

      <div className="grid gap-6 lg:grid-cols-2">
        <section className="space-y-3 rounded-2xl border bg-card p-5">
          <h2 className="text-base font-semibold">Who called</h2>
          {kinds.length ? (
            <ul className="space-y-2.5">
              {kinds.map((k) => (
                <li key={k.label} className="grid grid-cols-[7rem_1fr_2.5rem] items-center gap-3 text-sm">
                  <span>{k.label}</span>
                  <span className="h-2.5 rounded-r bg-muted"><span className="block h-full rounded-r bg-foreground/70" style={{ width: `${(k.n / kinds[0].n) * 100}%` }} /></span>
                  <span className="text-right tabular-nums">{k.n}</span>
                </li>
              ))}
            </ul>
          ) : <p className="text-sm text-muted-foreground">No calls in this period yet.</p>}
        </section>
        <section className="space-y-3 rounded-2xl border bg-card p-5">
          <h2 className="text-base font-semibold">Why people called</h2>
          {reasons.length ? (
            <ul className="space-y-2 text-sm">{reasons.map((r, i) => <li key={i} className="rounded-xl bg-muted/50 px-3 py-2">{r}</li>)}</ul>
          ) : <p className="text-sm text-muted-foreground">Reasons show up here once your assistant answers calls.</p>}
        </section>
      </div>
    </div>
  );
}

function change(now: number, before: number, days: number) {
  if (now === before) return `Same as the ${days} days before`;
  const d = now - before;
  return `${d > 0 ? "Up" : "Down"} ${Math.abs(d)} from the ${days} days before`;
}

// One bar per day (per week past 30 days), in the viewer's time zone.
function PerDay({ calls, days, now }: { calls: InsightCall[]; days: number; now: number }) {
  const week = days > 30;
  const span = week ? 7 : 1;
  const count = Math.ceil(days / span);
  const today = new Date(now);
  today.setHours(0, 0, 0, 0);
  const buckets = Array.from({ length: count }, (_, i) => {
    const from = new Date(today);
    from.setDate(today.getDate() - (count - 1 - i) * span - (span - 1));
    const to = new Date(from);
    to.setDate(from.getDate() + span);
    return { from, n: calls.filter((c) => { const t = new Date(c.started_at); return t >= from && t < to; }).length };
  });
  const max = Math.max(1, ...buckets.map((b) => b.n));
  const fmt = (d: Date) => d.toLocaleDateString(undefined, { month: "short", day: "numeric" });
  const every = Math.ceil(count / 6);

  return (
    <div>
      <p className="mb-1 text-[11px] text-muted-foreground tabular-nums">{max} call{max === 1 ? "" : "s"}</p>
      <div className="relative flex h-40 items-end gap-0.5 border-b">
        <span className="pointer-events-none absolute inset-x-0 top-0 border-t border-dashed" aria-hidden />
        {buckets.map((b, i) => (
          <div key={i} className="group relative flex h-full flex-1 items-end">
            <div className="mx-auto w-full max-w-8 rounded-t bg-foreground/70 transition-colors group-hover:bg-foreground" style={{ height: b.n ? `${Math.max(4, (b.n / max) * 100)}%` : "0%" }} />
            <span className="pointer-events-none absolute bottom-full left-1/2 z-10 mb-1 hidden -translate-x-1/2 rounded-md border bg-popover px-2 py-1 text-xs whitespace-nowrap shadow-sm group-hover:block">
              {week ? `Week of ${fmt(b.from)}` : fmt(b.from)}: {b.n} call{b.n === 1 ? "" : "s"}
            </span>
          </div>
        ))}
      </div>
      <div className="mt-1 flex gap-0.5 text-[11px] text-muted-foreground">
        {buckets.map((b, i) => <span key={i} className="flex-1 truncate text-center">{i % every === 0 || i === count - 1 ? fmt(b.from) : ""}</span>)}
      </div>
      <p className="sr-only">{buckets.map((b) => `${fmt(b.from)}: ${b.n}`).join(", ")}</p>
    </div>
  );
}
