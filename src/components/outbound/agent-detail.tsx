"use client";

import Link from "next/link";
import { useMemo, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import {
  ArrowLeft, CalendarCheck, CircleSlash, Clock, Pause, Pencil, Phone, PhoneMissed, PhoneOutgoing, Play, Power, RotateCcw,
  Trash2, UserPlus, Voicemail, Workflow,
} from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Pick } from "@/components/ui/pick";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Textarea } from "@/components/ui/textarea";
import { CollectionView } from "@/components/collection/collection-view";
import { DetailList, IconTile, muted } from "@/components/collection/kit";
import { moveAgent, saveAgentSchedule, type AgentMove, type ScheduleInput } from "@/lib/outbound/agent-actions";
import { removeAgentPeople, requeueAgentPeople } from "@/lib/outbound/people-actions";
import {
  DAY_NAMES, OUTCOMES, REACHED, jobLabel, outcomeLabel, statusLabel, targetStatusLabel,
  type AgentCall, type AgentLine, type AgentPerson, type AgentSchedule, type AgentScript, type OutboundAgent,
} from "@/lib/outbound/types";
import { VOICES } from "@/lib/redial/types";
import { cn } from "@/lib/utils";
import { AddPeopleSheet } from "./add-people-sheet";
import { AgentSheet } from "./agent-sheet";

type Agent = OutboundAgent & AgentSchedule;

const fmtPhone = (p: string | null) => (p && /^\+1\d{10}$/.test(p) ? `(${p.slice(2, 5)}) ${p.slice(5, 8)}-${p.slice(8)}` : p ?? "");
const fmtWhen = (iso: string | null) => (iso ? new Date(iso).toLocaleString(undefined, { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" }) : "—");
const fmtLength = (s: number | null) => (s ? `${Math.floor(s / 60)}:${String(s % 60).padStart(2, "0")}` : "—");
const hourLabel = (h: number) => `${h % 12 || 12} ${h < 12 ? "AM" : "PM"}`;
const HOURS = Array.from({ length: 13 }, (_, i) => i + 8); // 8 AM to 8 PM

const TONE: Record<string, string> = {
  running: "border-emerald-500/40 text-emerald-700 dark:text-emerald-400", scheduled: "border-sky-500/40 text-sky-700 dark:text-sky-400",
  paused: "border-amber-500/40 text-amber-700 dark:text-amber-400", draft: "text-muted-foreground",
};
export const AgentStatus = ({ status }: { status: string }) => <Badge variant="outline" className={cn(TONE[status])}>{statusLabel(status)}</Badge>;

// Where each person stands, in a word: what the People list shows.
function standing(p: AgentPerson): { label: string; tone: "ok" | "wait" | "no" | "done" } {
  if (p.status === "calling") return { label: "Calling now", tone: "ok" };
  if (p.status === "done") return { label: outcomeLabel(p.outcome) || "Called", tone: "done" };
  if (p.status === "skipped" || p.status === "failed" || p.status === "canceled") return { label: p.skip_reason || targetStatusLabel(p.status), tone: "no" };
  if (p.outcome && p.next_attempt_at) return { label: `${outcomeLabel(p.outcome)}, trying again ${fmtWhen(p.next_attempt_at)}`, tone: "wait" };
  return p.check.ok ? { label: "Ready to call", tone: "ok" } : { label: p.check.label, tone: p.check.wait ? "wait" : "no" };
}
const STANDING_TONE = { ok: "text-emerald-700 dark:text-emerald-400", wait: "text-amber-700 dark:text-amber-400", no: "text-destructive", done: "text-foreground" };

// One AI voice agent: who it calls (People), what happened (Calls, Results),
// what it says (Script) and when it calls (Settings), with launch, pause,
// resume and end at the top.
export function AgentDetail({ agent, people, calls, lines, scripts, base, readOnly }: {
  agent: Agent; people: AgentPerson[]; calls: AgentCall[]; lines: AgentLine[]; scripts: AgentScript[]; base: string; readOnly: boolean;
}) {
  const router = useRouter();
  const [tab, setTab] = useState("people");
  const [adding, setAdding] = useState(false);
  const [editing, setEditing] = useState(false);
  const [msg, setMsg] = useState<{ ok?: string; error?: string }>({});
  const [pending, start] = useTransition();
  const name = agent.agent_name || agent.name;
  const voice = VOICES.find((v) => v.id === (agent.voice ?? agent.line?.voice))?.label ?? "Default";
  const ended = agent.status === "completed" || agent.status === "canceled";

  const ready = people.filter((p) => p.status === "queued" && p.check.ok).length;
  const waiting = people.filter((p) => p.status === "queued" && !p.check.ok && p.check.wait).length;
  const blocked = people.filter((p) => p.status === "queued" && !p.check.ok && !p.check.wait).length;

  const move = (m: AgentMove) => {
    if (m === "end" && !confirm(`End ${name}? Nobody else on its list is called. Calls in progress finish.`)) return;
    if (m === "launch" && !confirm(`Start ${name}? It calls up to ${ready + waiting} ${ready + waiting === 1 ? "person" : "people"} in their calling hours (${hourLabel(agent.window_start)} to ${hourLabel(agent.window_end)}, their time). ${blocked ? `${blocked} can't be called and are skipped.` : ""}`)) return;
    start(async () => { const r = await moveAgent(agent.id, m); setMsg(r); router.refresh(); });
  };
  const run = (fn: () => Promise<{ ok?: string; error?: string }>) => start(async () => { const r = await fn(); setMsg(r); router.refresh(); });

  return (
    <div className="space-y-5">
      <Link href={`${base}${base ? "/communications?tab=agents" : "/ai-agents"}`} className="inline-flex items-center gap-1.5 text-sm text-muted-foreground hover:text-foreground">
        <ArrowLeft className="size-4" /> AI Voice Agents
      </Link>

      <header className="flex flex-col gap-4 rounded-2xl border bg-card p-4 sm:flex-row sm:items-center sm:justify-between sm:p-5">
        <div className="flex min-w-0 gap-3">
          <IconTile icon={PhoneOutgoing} />
          <div className="min-w-0 space-y-1">
            <div className="flex flex-wrap items-center gap-2"><h2 className="truncate text-lg font-semibold">{name}</h2><AgentStatus status={agent.status} /></div>
            <p className="text-sm text-muted-foreground">
              {jobLabel(agent.job)} · {voice} voice{agent.line ? ` · calls from ${fmtPhone(agent.line.number)}` : ""}
            </p>
          </div>
        </div>
        {!readOnly && (
          <div className="slide-row flex flex-wrap gap-2">
            {agent.status === "draft" && <Button disabled={pending} onClick={() => move("launch")}><Play /> Launch</Button>}
            {agent.status === "paused" && <Button disabled={pending} onClick={() => move("resume")}><Play /> Resume</Button>}
            {(agent.status === "running" || agent.status === "scheduled") && <Button variant="outline" disabled={pending} onClick={() => move("pause")}><Pause /> Pause</Button>}
            {!ended && <Button variant="outline" onClick={() => setAdding(true)}><UserPlus /> Add people</Button>}
            {!ended && <Button variant="outline" onClick={() => setEditing(true)}><Pencil /> Edit</Button>}
            {!ended && agent.status !== "draft" && <Button variant="outline" className="text-destructive" disabled={pending} onClick={() => move("end")}><Power /> End</Button>}
          </div>
        )}
      </header>

      {msg.error && <p className="text-sm text-destructive" role="alert">{msg.error}</p>}
      {msg.ok && <p className="text-sm text-muted-foreground" role="status">{msg.ok}</p>}

      <Tabs value={tab} onValueChange={(v) => setTab(String(v))}>
        <TabsList className="slide-row">
          <TabsTrigger value="people">People ({people.length})</TabsTrigger>
          <TabsTrigger value="calls">Calls ({calls.length})</TabsTrigger>
          <TabsTrigger value="results">Results</TabsTrigger>
          <TabsTrigger value="script">Script</TabsTrigger>
          <TabsTrigger value="settings">Settings</TabsTrigger>
        </TabsList>

        <TabsContent value="people" className="space-y-4 pt-4">
          {people.length > 0 && (
            <div className="grid grid-cols-3 gap-2 sm:max-w-xl">
              <Count label="Ready to call" value={ready} />
              <Count label="Waiting for calling hours" value={waiting} />
              <Count label="Can't be called" value={blocked} />
            </div>
          )}
          <PeopleList agentId={agent.id} people={people} base={base} readOnly={readOnly || ended} onAdd={() => setAdding(true)} run={run} />
        </TabsContent>

        <TabsContent value="calls" className="pt-4">
          <CallsList calls={calls} base={base} />
        </TabsContent>

        <TabsContent value="results" className="pt-4">
          <Results people={people} calls={calls} />
        </TabsContent>

        <TabsContent value="script" className="space-y-4 pt-4">
          <section className="max-w-2xl space-y-3 rounded-2xl border bg-card p-5">
            <div className="flex items-center gap-3">
              <IconTile icon={Workflow} />
              <div>
                <h3 className="font-semibold">{agent.flow?.name ?? "No script yet"}</h3>
                <p className="text-sm text-muted-foreground">
                  {!agent.flow ? "Pick a script with Edit." : agent.flow.published ? "Published. Changes you publish apply to the next calls." : "Not published yet. Publish it before launching."}
                </p>
              </div>
            </div>
            <p className="text-sm text-muted-foreground">
              The script is a call tree: the opening, the AI disclosure, what {name} talks about and the outcomes it records. Every call says it&apos;s an AI and offers an opt-out.
            </p>
            <div className="flex flex-wrap gap-2">
              {agent.flow && <Button nativeButton={false} render={<Link href={`/call-tree/${agent.flow.id}`} />}><Workflow /> Open in the Call Tree builder</Button>}
              {!readOnly && <Button variant="outline" onClick={() => setEditing(true)}><Pencil /> Change script</Button>}
            </div>
          </section>
        </TabsContent>

        <TabsContent value="settings" className="pt-4">
          <ScheduleForm agent={agent} readOnly={readOnly || ended} />
        </TabsContent>
      </Tabs>

      <AddPeopleSheet open={adding} onOpenChange={(o) => { setAdding(o); if (!o) router.refresh(); }} agentId={agent.id} />
      <AgentSheet agent={editing ? agent : null} lines={lines} scripts={scripts} open={editing} onOpenChange={(o) => { setEditing(o); if (!o) router.refresh(); }} />
    </div>
  );
}

function Count({ label, value }: { label: string; value: number }) {
  return (
    <div className="rounded-xl border bg-card p-3">
      <p className="text-xl font-semibold tabular-nums">{value}</p>
      <p className="text-xs text-muted-foreground">{label}</p>
    </div>
  );
}

function PeopleList({ agentId, people, base, readOnly, onAdd, run }: {
  agentId: string; people: AgentPerson[]; base: string; readOnly: boolean; onAdd: () => void;
  run: (fn: () => Promise<{ ok?: string; error?: string }>) => void;
}) {
  const st = (p: AgentPerson) => standing(p);
  const cell = (p: AgentPerson) => { const s = st(p); return <span className={cn("text-sm", STANDING_TONE[s.tone])}>{s.label}</span>; };
  return (
    <CollectionView<AgentPerson>
      items={people} getId={(p) => p.id} title={(p) => p.name} noun={["person", "people"]} storageKey="ai-agent-people" defaultView="list"
      subtitle={(p) => [fmtPhone(p.phone), p.company, p.role].filter(Boolean).join(" · ")}
      meta={cell}
      searchText={(p) => `${p.name} ${p.phone ?? ""} ${p.company ?? ""} ${p.role} ${st(p).label}`}
      filters={[
        { id: "all", label: "All", test: () => true },
        { id: "ready", label: "Ready to call", group: "Where they stand", icon: Phone, test: (p) => p.status === "queued" && p.check.ok },
        { id: "waiting", label: "Waiting", group: "Where they stand", icon: Clock, test: (p) => p.status === "queued" && !p.check.ok && p.check.wait },
        { id: "blocked", label: "Can't be called", group: "Where they stand", icon: CircleSlash, test: (p) => (p.status === "queued" && !p.check.ok && !p.check.wait) || ["skipped", "failed", "canceled"].includes(p.status) },
        { id: "called", label: "Called", group: "Where they stand", icon: PhoneOutgoing, test: (p) => p.status === "done" },
        { id: "booked", label: "Booked", group: "Outcome", icon: CalendarCheck, test: (p) => p.outcome === "booked" },
        { id: "callback", label: "Wants a call back", group: "Outcome", test: (p) => p.outcome === "callback_requested" },
        { id: "voicemail", label: "Voicemail", group: "Outcome", icon: Voicemail, test: (p) => p.outcome === "voicemail" },
        { id: "noanswer", label: "No answer or busy", group: "Outcome", icon: PhoneMissed, test: (p) => p.outcome === "no_answer" || p.outcome === "busy" },
        { id: "optout", label: "Asked not to be called", group: "Outcome", test: (p) => p.outcome === "opted_out" },
      ]}
      date={(p) => p.created_at}
      columns={[
        { id: "name", label: "Name", sort: (p) => p.name, cell: (p) => <span className="font-medium">{p.name}</span> },
        { id: "phone", label: "Phone", sort: (p) => p.phone, cell: (p) => muted(fmtPhone(p.phone)) },
        { id: "role", label: "Type", sort: (p) => p.role, cell: (p) => muted(p.role) },
        { id: "standing", label: "Where they stand", sort: (p) => st(p).label, cell },
        { id: "attempts", label: "Calls", sort: (p) => p.attempts, cell: (p) => muted(p.attempts) },
        { id: "updated", label: "Last change", sort: (p) => p.updated_at, cell: (p) => muted(fmtWhen(p.updated_at)) },
      ]}
      actions={readOnly ? [] : [
        { label: "Try again", icon: RotateCcw, show: (rows) => rows.some((p) => ["skipped", "failed", "canceled"].includes(p.status)),
          run: (rows) => run(() => requeueAgentPeople(agentId, rows.map((p) => p.id))) },
        { label: "Remove", icon: Trash2, destructive: true,
          run: (rows) => confirm(`Take ${rows.length} ${rows.length === 1 ? "person" : "people"} off this agent's list? They stay in your CRM.`) && run(() => removeAgentPeople(agentId, rows.map((p) => p.id))) },
      ]}
      toolbar={!readOnly ? <Button onClick={onAdd}><UserPlus /> Add people</Button> : undefined}
      previewActions={(p) => <Button size="sm" variant="outline" nativeButton={false} render={<Link href={`${base}/contacts/${p.contact_id}`} />}>Open contact</Button>}
      preview={(p) => (
        <DetailList rows={[
          ["Phone", fmtPhone(p.phone) || "None"], ["Where they stand", cell(p)], ["Calls so far", String(p.attempts)],
          ["Last outcome", outcomeLabel(p.outcome) || "—"], ["Next try", p.next_attempt_at ? fmtWhen(p.next_attempt_at) : "—"],
          ["Added", `${fmtWhen(p.created_at)}${p.added_via ? ` (${{ crm: "from the CRM", import: "imported", paste: "pasted", single: "one call", automation: "by an automation" }[p.added_via] ?? p.added_via})` : ""}`],
        ]} />
      )}
      empty="Nobody on the list yet. Add people from your CRM, a file or a pasted list."
    />
  );
}

function CallsList({ calls, base }: { calls: AgentCall[]; base: string }) {
  return (
    <CollectionView<AgentCall>
      items={calls} getId={(c) => c.id} title={(c) => c.name} noun={["call", "calls"]} storageKey="ai-agent-calls" defaultView="list"
      subtitle={(c) => `${fmtWhen(c.created_at)} · ${fmtLength(c.duration)}`}
      meta={(c) => <span className="text-sm">{outcomeLabel(c.outcome) || c.status}</span>}
      searchText={(c) => `${c.name} ${c.phone ?? ""} ${outcomeLabel(c.outcome)} ${c.summary ?? ""}`}
      filters={[
        { id: "all", label: "All", test: () => true },
        ...OUTCOMES.map((o) => ({ id: o.id, label: o.label, group: "Outcome", test: (c: AgentCall) => c.outcome === o.id })),
      ]}
      date={(c) => c.created_at}
      columns={[
        { id: "when", label: "When", sort: (c) => c.created_at, cell: (c) => muted(fmtWhen(c.created_at)) },
        { id: "name", label: "Who", sort: (c) => c.name, cell: (c) => <span className="font-medium">{c.name}</span> },
        { id: "outcome", label: "Outcome", sort: (c) => c.outcome, cell: (c) => outcomeLabel(c.outcome) || muted(c.status) },
        { id: "length", label: "Length", sort: (c) => c.duration, cell: (c) => muted(fmtLength(c.duration)) },
        { id: "summary", label: "Summary", cell: (c) => <span className="line-clamp-1 text-sm text-muted-foreground">{c.summary ?? "—"}</span> },
      ]}
      previewActions={(c) => (
        <>
          {c.contact_id && <Button size="sm" variant="outline" nativeButton={false} render={<Link href={`${base}/contacts/${c.contact_id}`} />}>Open contact</Button>}
          {c.recording_id && <Button size="sm" variant="outline" nativeButton={false} render={<Link href={`/recordings/${c.recording_id}`} />}>Recording</Button>}
        </>
      )}
      preview={(c) => (
        <DetailList rows={[
          ["When", fmtWhen(c.created_at)], ["Phone", fmtPhone(c.phone)], ["Outcome", outcomeLabel(c.outcome) || c.status],
          ["Length", fmtLength(c.duration)], ["Summary", c.summary || "No summary yet."],
        ]} />
      )}
      empty="No calls yet. Once the agent is launched, its calls show here."
    />
  );
}

// Results: a few counts, then how the calls ended (one bar per outcome).
function Results({ people, calls }: { people: AgentPerson[]; calls: AgentCall[] }) {
  const called = people.filter((p) => p.attempts > 0).length;
  const reached = people.filter((p) => p.outcome && REACHED.includes(p.outcome)).length;
  const n = (o: string) => people.filter((p) => p.outcome === o).length;
  const outcomes = useMemo(() => OUTCOMES.map((o) => ({ ...o, count: n(o.id) })).filter((o) => o.count > 0).sort((a, b) => b.count - a.count),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [people]);
  const max = Math.max(1, ...outcomes.map((o) => o.count));
  const minutes = Math.round(calls.reduce((s, c) => s + (c.duration ?? 0), 0) / 60);
  return (
    <div className="space-y-5">
      <div className="grid grid-cols-2 gap-2 sm:grid-cols-3 lg:grid-cols-6">
        <Count label="People" value={people.length} />
        <Count label="Called" value={called} />
        <Count label="Picked up" value={reached} />
        <Count label="Booked" value={n("booked")} />
        <Count label="Want a call back" value={n("callback_requested")} />
        <Count label="Minutes on calls" value={minutes} />
      </div>
      <section className="max-w-2xl space-y-3 rounded-2xl border bg-card p-5">
        <h3 className="font-semibold">How the calls ended</h3>
        {outcomes.length ? (
          <ul className="space-y-2.5" aria-label="Outcomes">
            {outcomes.map((o) => (
              <li key={o.id} className="grid grid-cols-[9rem_1fr_2.5rem] items-center gap-3 text-sm">
                <span className="truncate">{o.label}</span>
                <span className="h-2.5 rounded-r bg-muted" aria-hidden><span className="block h-full rounded-r bg-primary" style={{ width: `${(o.count / max) * 100}%` }} /></span>
                <span className="text-right tabular-nums">{o.count}</span>
              </li>
            ))}
          </ul>
        ) : <p className="text-sm text-muted-foreground">Nothing yet. Results fill in as the agent calls.</p>}
      </section>
    </div>
  );
}

const toLocal = (iso: string | null) => {
  if (!iso) return "";
  const d = new Date(iso);
  return new Date(d.getTime() - d.getTimezoneOffset() * 60000).toISOString().slice(0, 16);
};

function ScheduleForm({ agent, readOnly }: { agent: Agent; readOnly: boolean }) {
  const router = useRouter();
  const [v, setV] = useState<ScheduleInput>(() => ({
    call_days: agent.call_days, window_start: agent.window_start, window_end: agent.window_end, start_at: agent.start_at, end_at: agent.end_at,
    max_concurrent: agent.max_concurrent, max_per_hour: agent.max_per_hour, max_attempts: agent.max_attempts, retry_hours: agent.retry_hours,
    voicemail: agent.voicemail, voicemail_message: agent.voicemail_message,
  }));
  const [msg, setMsg] = useState<{ ok?: string; error?: string }>({});
  const [pending, start] = useTransition();
  const set = <K extends keyof ScheduleInput>(k: K, val: ScheduleInput[K]) => setV((x) => ({ ...x, [k]: val }));
  const num = (k: "max_concurrent" | "max_per_hour" | "max_attempts" | "retry_hours", min: number, max: number) => (
    <Input type="number" min={min} max={max} value={v[k]} disabled={readOnly} onChange={(e) => set(k, Math.max(min, Math.min(max, Number(e.target.value) || min)))} />
  );

  return (
    <form className="max-w-2xl space-y-6" onSubmit={(e) => {
      e.preventDefault();
      start(async () => { const r = await saveAgentSchedule(agent.id, v); setMsg(r); if (r.ok) router.refresh(); });
    }}>
      <fieldset disabled={readOnly} className="space-y-6">
        <section className="space-y-3">
          <h3 className="text-sm font-semibold">Calling hours</h3>
          <p className="text-sm text-muted-foreground">In each person&apos;s own time zone (from their state). Calls are never placed before 8 AM or after 8 PM.</p>
          <div className="flex flex-wrap gap-1.5" role="group" aria-label="Days">
            {DAY_NAMES.map((d, i) => {
              const on = v.call_days.includes(i);
              return (
                <button key={d} type="button" aria-pressed={on} onClick={() => set("call_days", on ? v.call_days.filter((x) => x !== i) : [...v.call_days, i])}
                  className={cn("w-12 rounded-lg border py-1.5 text-sm", on ? "border-foreground bg-foreground text-background" : "hover:bg-muted")}>{d}</button>
              );
            })}
          </div>
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="space-y-1.5"><Label>From</Label>
              <Pick label="From" value={String(v.window_start)} onChange={(x) => set("window_start", Number(x))} options={HOURS.slice(0, -1).map((h) => ({ value: String(h), label: hourLabel(h) }))} /></div>
            <div className="space-y-1.5"><Label>Until</Label>
              <Pick label="Until" value={String(v.window_end)} onChange={(x) => set("window_end", Number(x))} options={HOURS.slice(1).map((h) => ({ value: String(h), label: hourLabel(h) }))} /></div>
          </div>
        </section>

        <section className="space-y-3">
          <h3 className="text-sm font-semibold">Start and end <span className="font-normal text-muted-foreground">(optional)</span></h3>
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="space-y-1.5"><Label htmlFor="agent-start">Start calling on</Label>
              <Input id="agent-start" type="datetime-local" value={toLocal(v.start_at)} onChange={(e) => set("start_at", e.target.value ? new Date(e.target.value).toISOString() : null)} /></div>
            <div className="space-y-1.5"><Label htmlFor="agent-end">Stop calling on</Label>
              <Input id="agent-end" type="datetime-local" value={toLocal(v.end_at)} onChange={(e) => set("end_at", e.target.value ? new Date(e.target.value).toISOString() : null)} /></div>
          </div>
          <p className="text-xs text-muted-foreground">Empty start: it calls as soon as you launch. Empty end: it stops when everyone has been called.</p>
        </section>

        <section className="space-y-3">
          <h3 className="text-sm font-semibold">Pace and retries</h3>
          <div className="grid gap-3 sm:grid-cols-2">
            <div className="space-y-1.5"><Label>Calls at once</Label>{num("max_concurrent", 1, 5)}</div>
            <div className="space-y-1.5"><Label>Calls per hour, at most</Label>{num("max_per_hour", 1, 120)}</div>
            <div className="space-y-1.5"><Label>Tries per person</Label>{num("max_attempts", 1, 5)}</div>
            <div className="space-y-1.5"><Label>Hours between tries</Label>{num("retry_hours", 1, 168)}</div>
          </div>
          <p className="text-xs text-muted-foreground">Only no answer and busy are tried again. Nobody gets AI calls from two of your agents within 20 hours.</p>
        </section>

        <section className="space-y-3">
          <h3 className="text-sm font-semibold">On a voicemail</h3>
          <label className="flex items-center gap-2 text-sm">
            <Checkbox checked={v.voicemail === "message"} onCheckedChange={(c) => set("voicemail", c ? "message" : "hang_up")} /> Leave a message after the beep
          </label>
          {v.voicemail === "message" && (
            <Textarea rows={3} maxLength={600} value={v.voicemail_message ?? ""} onChange={(e) => set("voicemail_message", e.target.value || null)}
              placeholder="Empty uses the script's voicemail message." aria-label="Voicemail message" />
          )}
        </section>
      </fieldset>

      {msg.error && <p className="text-sm text-destructive" role="alert">{msg.error}</p>}
      {msg.ok && <p className="text-sm text-muted-foreground" role="status">{msg.ok}</p>}
      {!readOnly && <div className="flex justify-end border-t pt-4"><Button type="submit" disabled={pending}>{pending ? "Saving…" : "Save settings"}</Button></div>}
    </form>
  );
}
