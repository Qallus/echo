"use client";

import Link from "next/link";
import { useState, useTransition } from "react";
import { PhoneIncoming, PhoneOutgoing } from "lucide-react";
import { Section, StatCard } from "@/components/admin/admin-ui";
import { CollectionView } from "@/components/collection/collection-view";
import { LocalDate } from "@/components/local-date";
import { clock } from "@/components/phone/dialer";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { ResponsivePanel } from "@/components/ui/responsive-panel";
import { saveCallRates } from "@/lib/admin/actions/call-costs";
import { money, planProfit, RATE_LABELS, screeningMinute, talkMinute, total, userCost, type CallRates, type CostItem } from "@/lib/redial/costs";
import { cn } from "@/lib/utils";

export type CostRow = {
  id: string; started_at: string; direction: string; status: string; duration_seconds: number | null; ai_seconds: number | null;
  line_label: string; owner_email: string | null; other_number: string | null; ended: boolean; items: CostItem[];
};
export type PlanRow = { id: string; name: string; pack: boolean; minutes: number; price: number };

const GROUPS: { id: CostItem["group"]; label: string }[] = [
  { id: "phone", label: "Phone (Twilio)" }, { id: "recording", label: "Recording (Twilio)" }, { id: "lookup", label: "Number checks (Twilio)" }, { id: "ai", label: "AI" },
];
const SOURCE = { billed: "Twilio's price", waiting: "Estimate until Twilio's price arrives", estimate: "Estimate", unpriced: "No price set" };
const name = (c: CostRow) => c.other_number?.replace(/^\+1(\d{3})(\d{3})(\d{4})$/, "($1) $2-$3") ?? `${c.direction === "outbound" ? "Outgoing" : "Incoming"} call`;
const icon = (c: CostRow) => <span className="grid size-9 shrink-0 place-items-center rounded-full bg-muted">{c.direction === "outbound" ? <PhoneOutgoing className="size-4" /> : <PhoneIncoming className="size-4" />}</span>;
const waiting = (c: CostRow) => c.items.some((i) => i.source === "waiting");
const amount = (c: CostRow) => (c.ended ? `${waiting(c) ? "About " : ""}${money(total(c.items))}` : "Not checked yet");

export function CostsView({ calls, days, open, plans, initialRates, card, readOnly }: {
  calls: CostRow[]; days: number; open: string | null; plans: PlanRow[]; initialRates: CallRates; card: { percent: number; fixed: number }; readOnly: boolean;
}) {
  const [openId, setOpenId] = useState(open);
  const current = calls.find((c) => c.id === openId);
  const priced = calls.filter((c) => c.ended);
  const sum = priced.reduce((n, c) => n + total(c.items), 0);
  const talk = priced.reduce((n, c) => n + (c.duration_seconds ?? 0), 0) / 60;

  return (
    <div className="space-y-8">
      <div className="flex flex-wrap gap-2">
        {[7, 30, 90, 365].map((d) => <Button key={d} size="sm" variant={d === days ? "default" : "outline"} nativeButton={false} render={<Link href={`/admin/redial/costs?days=${d}`} />}>{d === 365 ? "1 year" : `${d} days`}</Button>)}
      </div>
      <div className="stat-row grid grid-cols-2 gap-3 lg:grid-cols-4">
        <StatCard label="Total cost" value={money(sum)} hint={`${priced.length} of ${calls.length} calls${priced.some(waiting) ? `, ${priced.filter(waiting).length} waiting for Twilio's price` : " priced"}`} />
        <StatCard label="Average per call" value={priced.length ? money(sum / priced.length) : "—"} />
        <StatCard label="Average per minute" value={talk > 0 ? money(sum / talk) : "—"} hint={`${talk.toFixed(1)} minutes of calls`} />
        <StatCard label="One assistant minute" value={money(screeningMinute(initialRates))} hint="Call + audio + AI voice" />
      </div>

      <Section title="Where the money goes">
        <dl className="divide-y rounded-xl border bg-card text-sm">
          {GROUPS.map((g) => {
            const n = priced.flatMap((c) => c.items).filter((i) => i.group === g.id).reduce((t, i) => t + Number(i.cents), 0);
            return <div key={g.id} className="flex items-center gap-3 px-4 py-3"><dt className="flex-1">{g.label}</dt><dd className="tabular-nums">{money(n)}</dd><dd className="w-12 text-right text-xs text-muted-foreground">{sum ? Math.round((n / sum) * 100) : 0}%</dd></div>;
          })}
        </dl>
      </Section>

      <PlanProfit plans={plans} initialRates={initialRates} card={card} readOnly={readOnly} />

      <Section title="Calls" description="Open a call for its full breakdown. What people said stays private.">
        <CollectionView<CostRow> items={calls} getId={(c) => c.id} title={name} noun={["call", "calls"]} storageKey="call-costs" defaultView="list" empty="No calls in this period."
          subtitle={(c) => [c.duration_seconds ? clock(c.duration_seconds) : null, c.line_label, c.owner_email].filter(Boolean).join(" · ")}
          media={icon} meta={(c) => <span className="text-right"><span className="block tabular-nums">{amount(c)}</span><LocalDate iso={c.started_at} short /></span>}
          searchText={(c) => [name(c), c.line_label, c.owner_email].filter(Boolean).join(" ")} date={(c) => c.started_at}
          filters={[
            { id: "all", label: "All", test: () => true }, { id: "in", label: "Inbound", test: (c) => c.direction !== "outbound" }, { id: "out", label: "Outbound", test: (c) => c.direction === "outbound" },
            { id: "ai", label: "With the assistant", test: (c) => Boolean(c.ai_seconds) }, { id: "wait", label: "Waiting for Twilio", test: (c) => !c.ended || waiting(c) },
          ]}
          columns={[
            { id: "call", label: "Call", sort: name, cell: (c) => <span className="flex items-center gap-2.5">{icon(c)}<span className="font-medium">{name(c)}</span></span> },
            { id: "line", label: "Line", sort: (c) => c.line_label, cell: (c) => c.line_label },
            { id: "length", label: "Length", sort: (c) => c.duration_seconds ?? 0, cell: (c) => <span className="tabular-nums">{c.duration_seconds ? clock(c.duration_seconds) : "—"}</span> },
            ...GROUPS.map((g) => ({ id: g.id, label: g.label, sort: (c: CostRow) => total(c.items.filter((i) => i.group === g.id)), cell: (c: CostRow) => <span className="tabular-nums">{c.ended ? money(total(c.items.filter((i) => i.group === g.id))) : "—"}</span> })),
            { id: "total", label: "Total", sort: (c) => total(c.items), cell: (c) => <span className="font-medium tabular-nums">{amount(c)}</span> },
            { id: "when", label: "When", sort: (c) => c.started_at, cell: (c) => <LocalDate iso={c.started_at} short /> },
          ]}
          onOpen={(c) => setOpenId(c.id)} />
      </Section>

      <ResponsivePanel id="call-cost" open={Boolean(current)} onOpenChange={(o) => !o && setOpenId(null)} defaultWidth={520} title={current ? name(current) : "Call"}>
        {current && <Breakdown call={current} />}
      </ResponsivePanel>
    </div>
  );
}

function Breakdown({ call: c }: { call: CostRow }) {
  const t = total(c.items);
  return (
    <div className="space-y-5 pb-4">
      <p className="text-sm text-muted-foreground"><LocalDate iso={c.started_at} /> · {c.line_label}{c.duration_seconds ? ` · ${clock(c.duration_seconds)}` : ""}</p>
      <div className="grid grid-cols-2 gap-3">
        <StatCard label="Redial pays" value={c.ended ? money(t) : "—"} />
        <StatCard label="Customer pays" value={userCost(c.ai_seconds)} hint="From their monthly plan" />
      </div>
      {!c.ended && <p className="rounded-xl border p-4 text-sm">The first estimate appears a few minutes after the call ends.</p>}
      {waiting(c) && <p className="rounded-xl border p-4 text-sm">Twilio hasn&apos;t sent its final price yet, which can take hours. We check every half hour and update this for you.</p>}
      {GROUPS.map((g) => {
        const rows = c.items.filter((i) => i.group === g.id);
        return rows.length > 0 && (
          <section key={g.id} className="space-y-1.5">
            <h3 className="flex text-sm font-semibold"><span className="flex-1">{g.label}</span><span className="tabular-nums">{money(total(rows))}</span></h3>
            <ul className="divide-y rounded-xl border text-sm">
              {rows.map((i, n) => (
                <li key={n} className="flex items-start gap-3 px-3 py-2.5">
                  <span className="min-w-0 flex-1">{i.label}<span className="block text-xs text-muted-foreground">{[i.detail, SOURCE[i.source]].filter(Boolean).join(" · ")}</span></span>
                  <span className="tabular-nums">{money(Number(i.cents))}</span>
                </li>
              ))}
            </ul>
          </section>
        );
      })}
      <p className="text-xs text-muted-foreground">Not counted: alert texts and emails, Mirror&apos;s live transcript, hosting, taxes, and the phone number&apos;s monthly fee.</p>
    </div>
  );
}

function PlanProfit({ plans, initialRates, card, readOnly }: { plans: PlanRow[]; initialRates: CallRates; card: { percent: number; fixed: number }; readOnly: boolean }) {
  const [rates, setRates] = useState(initialRates);
  const [use, setUse] = useState({ percent: 100, talk: 100, calls: 40, numbers: 1 });
  const [showRates, setShowRates] = useState(false);
  const [msg, setMsg] = useState<{ ok?: string; error?: string }>({});
  const [pending, start] = useTransition();
  const num = (v: string) => Math.max(0, Number(v) || 0);
  const inputs: { key: keyof typeof use; label: string }[] = [
    { key: "percent", label: "Assistant minutes used (%)" }, { key: "talk", label: "Other call minutes a month" }, { key: "calls", label: "Recorded calls a month" }, { key: "numbers", label: "Phone numbers included" },
  ];

  return (
    <Section title="Plan profit" description="One customer, one month, at today's plan prices. Change the numbers to try it."
      actions={<Button size="sm" variant="outline" onClick={() => setShowRates(!showRates)}>{showRates ? "Hide rates" : "Rates"}</Button>}>
      <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
        {inputs.map((i) => <label key={i.key} className="space-y-1.5 text-sm"><span className="block font-medium">{i.label}</span><Input type="number" min={0} value={use[i.key]} onChange={(e) => setUse({ ...use, [i.key]: num(e.target.value) })} /></label>)}
      </div>
      {showRates && (
        <form className="space-y-4 rounded-xl border p-4" onSubmit={(e) => { e.preventDefault(); start(async () => setMsg(await saveCallRates(rates))); }}>
          <fieldset disabled={readOnly} className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
            {(Object.keys(RATE_LABELS) as (keyof CallRates)[]).map((k) => <label key={k} className="space-y-1.5 text-sm"><span className="block">{RATE_LABELS[k]} (¢)</span><Input type="number" step="any" min={0} value={rates[k]} onChange={(e) => setRates({ ...rates, [k]: num(e.target.value) })} /></label>)}
          </fieldset>
          <p className="text-xs text-muted-foreground">These start at list prices. Twilio&apos;s own price is used for phone time once it arrives. Transcript and summary rates here only affect this table; calls use Admin → AI prices.</p>
          <div className="flex items-center gap-3">{!readOnly && <Button size="sm" disabled={pending}>Save rates</Button>}{(msg.ok || msg.error) && <span role="status" className={cn("text-sm", msg.error && "text-destructive")}>{msg.error ?? msg.ok}</span>}</div>
        </form>
      )}
      <p className="text-sm text-muted-foreground">Assistant minute {money(screeningMinute(rates))} · Other call minute {money(talkMinute(rates))} · Card fee {card.percent}% + {money(card.fixed)}</p>
      <ul className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
        {plans.map((p) => {
          const r = planProfit(p.price, p.pack
            ? { screening: p.minutes * (use.percent / 100), talk: 0, calls: 0, numbers: 0 }
            : { screening: p.minutes * (use.percent / 100), talk: use.talk, calls: use.calls, numbers: use.numbers }, rates, card);
          return (
            <li key={p.id} className="space-y-3 rounded-xl border bg-card p-4 text-sm">
              <div><p className="font-semibold">{p.name}</p><p className="text-muted-foreground">{money(p.price)}{p.pack ? " once" : "/mo"} · {p.minutes} assistant minutes</p></div>
              <dl className="grid grid-cols-3 gap-2">
                {([["Cost", r.cost], ["Card fee", r.fees], [r.profit < 0 ? "Loss" : "Profit", r.profit]] as [string, number][]).map(([k, v]) => (
                  <div key={k}><dt className="text-xs text-muted-foreground">{k}</dt><dd className={cn("font-semibold tabular-nums", k === "Loss" && "text-destructive", k === "Profit" && "text-emerald-700 dark:text-emerald-400")}>{v < 0 ? "-" : ""}${(Math.abs(v) / 100).toFixed(2)}</dd></div>
                ))}
              </dl>
            </li>
          );
        })}
      </ul>
    </Section>
  );
}
