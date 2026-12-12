"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import {
  Archive, ArchiveRestore, AudioLines, Ban, CalendarClock, CheckSquare, Info, Mail, MailOpen, MessageSquare, Phone,
  PhoneIncoming, PhoneOutgoing, Play, RefreshCw, ShieldAlert, Square, Star, UserCheck, UserPlus, Voicemail,
} from "lucide-react";
import { CollectionView } from "@/components/collection/collection-view";
import { LocalDate } from "@/components/local-date";
import { ResponsivePanel } from "@/components/ui/responsive-panel";
import { Button } from "@/components/ui/button";
import { Popover, PopoverContent, PopoverTrigger } from "@/components/ui/popover";
import { Pick } from "@/components/ui/pick";
import { Textarea } from "@/components/ui/textarea";
import { saveContact } from "@/lib/admin/actions/crm";
import { addListEntry, saveCallNotes, updateCall, voicemailUrl } from "@/lib/redial/actions";
import { CATEGORY_LABEL, STATUS_LABEL, normalizeNumber, type Call, type Category, type Line, type ListEntry } from "@/lib/redial/types";
import { money, total, userCost, type CallCosts, type CostItem } from "@/lib/redial/costs";
import { cn } from "@/lib/utils";
import { CallbackDialog } from "./callbacks";
import { CHECK_SIGNALS, RISK_SIGNALS, VERDICT_LABEL, type Verdict } from "@/lib/redial/protection-shared";
import { useBrowserPhone } from "./use-browser-phone";
import { DialPad, InCallControls, clock, formatDial } from "@/components/phone/dialer";
import { usePhoneMode } from "@/components/phone/phone-mode";

// The Phone: a dial pad on the left (calls from the browser on a Redial line,
// recorded unless switched off) and every call in and out on the right. Each
// call opens in place with its details, recording, summary, action items,
// notes and actions. Used on Calls (one line) and in Admin -> Communications
// (every line the person can see).

type Msg = { ok?: string; error?: string };
export const prettyNumber = (n: string | null | undefined) => (n ? n.replace(/^\+1(\d{3})(\d{3})(\d{4})$/, "($1) $2-$3") : "No caller ID");
const outgoing = (c: Call) => c.direction === "outbound";
const otherNumber = (c: Call) => (outgoing(c) ? c.to_number ?? null : c.from_number);
const who = (c: Call) => (outgoing(c) ? prettyNumber(c.to_number) : c.caller_name || c.caller_id_name || prettyNumber(c.from_number));
export const isUnreadCall = (c: Call) => !outgoing(c) && !c.read_at && !c.archived_at && ["message", "completed", "missed", "connected"].includes(c.status);
const unread = isUnreadCall;
// The price: staff see what the call cost Redial, customers what they paid
// beyond their plan.
const costCents = (c: Call, costs: CallCosts | null) => (costs ? (costs[c.id] ? total(costs[c.id]) : null) : c.ended_at ? 0 : null);
const costText = (c: Call, costs: CallCosts | null) => { const n = costCents(c, costs); return n == null ? (c.ended_at ? "Pending" : "—") : money(n); };
const statusText = (c: Call) => (outgoing(c) && c.status === "completed" ? "Answered" : STATUS_LABEL[c.status]);
const STATUS_TONE: Record<string, string> = {
  completed: "bg-emerald-500/15 text-emerald-700 dark:text-emerald-300", connected: "bg-emerald-500/15 text-emerald-700 dark:text-emerald-300",
  forwarded: "bg-emerald-500/15 text-emerald-700 dark:text-emerald-300", message: "bg-blue-500/15 text-blue-700 dark:text-blue-300",
  missed: "bg-amber-500/15 text-amber-800 dark:text-amber-300", failed: "bg-red-500/15 text-red-700 dark:text-red-300", blocked: "bg-red-500/15 text-red-700 dark:text-red-300",
};
// Fraud protection verdicts: label colors, and each signal in plain words.
const VERDICT_TONE: Record<Verdict, string> = {
  legit: "bg-emerald-500/15 text-emerald-700 dark:text-emerald-300", unverified: "bg-amber-500/15 text-amber-800 dark:text-amber-300",
  likely_scam: "bg-red-500/15 text-red-700 dark:text-red-300",
};
const signalText = (s: { code: string; detail: string }) => (RISK_SIGNALS as Record<string, string>)[s.code] ?? CHECK_SIGNALS[s.code] ?? s.detail;

const callIcon = (c: Call) => (
  <span className="grid size-9 shrink-0 place-items-center rounded-full bg-muted">
    {outgoing(c) ? <PhoneOutgoing className="size-4" aria-label="Outgoing" /> : <PhoneIncoming className="size-4" aria-label="Incoming" />}
  </span>
);
const callBadges = (c: Call) => (
  <span className="flex flex-wrap items-center gap-1">
    <span className={cn("rounded-full px-1.5 py-px text-[10px] font-medium", STATUS_TONE[c.status] ?? "bg-muted text-muted-foreground")}>{statusText(c)}</span>
    {c.recording_id && <span className="rounded-full bg-violet-500/15 px-1.5 py-px text-[10px] font-medium text-violet-700 dark:text-violet-300">Recorded</span>}
    {c.verdict && <span className={cn("rounded-full px-1.5 py-px text-[10px] font-medium", VERDICT_TONE[c.verdict])}>{VERDICT_LABEL[c.verdict]}</span>}
  </span>
);

export type DialPerson = { id: string; name: string; phone: string | null };

export function PhoneCenter({ lines, calls, entries, manageLines, canCrm = false, costs = null, initialCall = null, people = [], fit = "screen" }: {
  lines: Line[]; calls: Call[]; entries: ListEntry[]; manageLines: string[]; canCrm?: boolean; costs?: CallCosts | null; initialCall?: string | null;
  /** "screen": keypad and log side by side on desktop, by screen width (Admin).
   *  "space": side by side only when the surrounding @container has room for both (Calls). */
  fit?: "screen" | "space";
  /** Contacts suggested while typing a number or name. */
  people?: DialPerson[];
}) {
  const mode = usePhoneMode();
  const router = useRouter();
  const ownLines = lines.filter((l) => manageLines.includes(l.id));
  const [lineId, setLineId] = useState(ownLines[0]?.id ?? "");
  const line = lines.find((l) => l.id === lineId);
  const [dial, setDial] = useState("");
  const [record, setRecord] = useState(line?.record_calls !== false);
  const [open, setOpen] = useState<string | null>(initialCall);
  const current = open ? calls.find((c) => c.id === open) ?? null : null;
  const currentLine = current ? lines.find((l) => l.id === current.line_id) : undefined;
  const openCall = (c: Call) => { setOpen(c.id); if (unread(c)) void updateCall(c.id, { read: true }); };
  const bulk = async (rows: Call[], patch: { read?: boolean; archived?: boolean }) => {
    for (const c of rows) await updateCall(c.id, patch);
    router.refresh();
  };
  const [refreshing, startRefresh] = useTransition();
  const refresh = () => startRefresh(() => router.refresh());
  // After a call ends, the log fills in (now), then the recording and cost.
  const phone = useBrowserPhone(() => { refresh(); setTimeout(refresh, 45_000); });


  const call = (number: string) => {
    const to = normalizeNumber(number);
    if (!to || !line) return;
    setDial(to);
    void phone.place({ To: to, LineId: line.id, Record: record ? "1" : "0" });
  };

  // Contacts matching what's typed (name or digits), when there's a list.
  const q = dial.replace(/\D/g, "");
  const matches = dial.length >= 2 && people.length
    ? people.filter((p) => p.phone && (q.length >= 3 ? p.phone.replace(/\D/g, "").includes(q) : false)).slice(0, 3)
    : [];
  const chip = "inline-flex h-8 items-center gap-1.5 rounded-full border px-3 text-xs";
  // Tailwind needs whole class names, so both layouts are spelled out.
  const L = fit === "space"
    ? { grid: "@2xl:grid-cols-[17rem_minmax(0,1fr)] @4xl:grid-cols-[19rem_minmax(0,1fr)]", narrowHide: "@max-2xl:hidden", wide: "@2xl:sticky @2xl:top-4 @2xl:self-start @2xl:rounded-xl @2xl:border @2xl:bg-card @2xl:p-4", title: "hidden @2xl:flex" }
    : { grid: "lg:grid-cols-[19rem_minmax(0,1fr)]", narrowHide: "max-md:hidden", wide: "md:rounded-xl md:border md:bg-card md:p-4 lg:sticky lg:top-4 lg:self-start", title: "hidden md:flex" };

  return (
    <div className={cn("grid gap-4", L.grid)}>
      {/* Dial pad */}
      <div className={cn("space-y-3", L.wide, mode === "log" && L.narrowHide)}>
        <p className={cn("items-center gap-2 text-sm font-medium", L.title)}><Phone className="size-4" /> Dial pad</p>
        {ownLines.length === 0 ? (
          <p className="text-xs text-muted-foreground">Only a line&apos;s owner can call out from it in the browser.</p>
        ) : phone.busy ? (
          <div className="rounded-xl md:bg-muted/40 md:p-3">
            <InCallControls label={formatDial(dial)} status={phone.state === "live" ? "live" : "connecting"} seconds={phone.seconds} muted={phone.muted}
              onMute={phone.toggleMute} onDigit={phone.digit} onHangUp={phone.hangUp}
              note={line ? `From ${prettyNumber(line.number)}${record ? " · recording" : ""}` : undefined} />
          </div>
        ) : (
          <DialPad value={dial} onChange={setDial} onCall={() => call(dial)} canCall={Boolean(normalizeNumber(dial) && line)}
            above={<>
              {ownLines.length > 1 ? (
                <Pick label="Dial out from" value={lineId} className="h-8 w-auto max-w-[14rem] rounded-full text-xs" onChange={(v) => { setLineId(v); setRecord(lines.find((l) => l.id === v)?.record_calls !== false); }}
                  options={ownLines.map((l) => ({ value: l.id, label: `${l.label} · ${prettyNumber(l.number)}` }))} />
              ) : line && <span className={cn(chip, "text-muted-foreground")}><Phone className="size-3" /> {prettyNumber(line.number)}</span>}
              <button type="button" onClick={() => setRecord(!record)} aria-pressed={record} className={cn(chip, record ? "border-red-500/40 bg-red-500/10 text-red-700 dark:text-red-300" : "text-muted-foreground")}>
                <span className={cn("size-2 rounded-full", record ? "bg-red-500" : "bg-muted-foreground/40")} /> {record ? "Recording" : "Not recording"}
              </button>
            </>}
            below={matches.length > 0 ? (
              <div className="flex w-full flex-wrap justify-center gap-1.5">
                {matches.map((p) => (
                  <button key={p.id} type="button" onClick={() => setDial(normalizeNumber(p.phone!) ?? p.phone!)} className="rounded-full bg-muted px-3 py-1 text-xs hover:bg-muted-foreground/20">
                    {p.name} · {prettyNumber(normalizeNumber(p.phone!) ?? p.phone)}
                  </button>
                ))}
              </div>
            ) : null} />
        )}
        {!phone.busy && record && line?.record_notice !== false && ownLines.length > 0 && <p className="text-center text-[11px] text-muted-foreground">They&apos;ll hear &ldquo;This call may be recorded.&rdquo;</p>}
        {phone.error && (
          <p className="flex items-start gap-2 text-xs text-destructive"><span className="flex-1">{phone.error}</span><button type="button" className="underline" onClick={phone.clearError}>Dismiss</button></p>
        )}
      </div>

      {/* Call log: the shared list layout (list, table, cards, calendar), checkboxes
          with the bottom action bar, and a click opens the call in a side panel. */}
      <div className={cn("min-w-0", mode === "pad" && L.narrowHide)}>
        <CollectionView<Call>
          items={calls} getId={(c) => c.id} title={who} noun={["call", "calls"]} storageKey="calls-log" defaultView="list"
          empty="No calls yet. Calls in and out of your Redial lines, from any phone, show up here."
          subtitle={(c) => [c.duration_seconds ? clock(c.duration_seconds) : null, lines.length > 1 ? lines.find((l) => l.id === c.line_id)?.label : null, c.summary || c.message || c.reason].filter(Boolean).join(" · ")}
          media={callIcon} badge={callBadges}
          meta={(c) => <LocalDate iso={c.started_at} short />}
          searchText={(c) => [who(c), c.from_number, c.to_number, c.summary, c.message, c.reason, c.purpose, c.notes].filter(Boolean).join(" ")}
          filters={[
            { id: "all", label: "All", test: (c) => !c.archived_at },
            { id: "unread", label: "Unread", test: unread },
            { id: "in", label: "Inbound", test: (c) => !c.archived_at && !outgoing(c) },
            { id: "out", label: "Outbound", test: (c) => !c.archived_at && outgoing(c) },
            { id: "voicemail", label: "Voicemail", test: (c) => !c.archived_at && (c.status === "message" || Boolean(c.recording_path)) },
            { id: "archived", label: "Archived", test: (c) => Boolean(c.archived_at) },
          ]}
          date={(c) => c.started_at}
          columns={[
            { id: "who", label: "Caller", sort: (c) => who(c).toLowerCase(), cell: (c) => <span className="flex items-center gap-2.5">{callIcon(c)}<span className={cn("truncate", unread(c) ? "font-semibold" : "font-medium")}>{who(c)}</span></span> },
            { id: "status", label: "Status", sort: (c) => statusText(c), cell: callBadges },
            { id: "direction", label: "Direction", sort: (c) => (outgoing(c) ? 1 : 0), cell: (c) => <span className="text-muted-foreground">{outgoing(c) ? "Outbound" : "Inbound"}</span> },
            { id: "length", label: "Length", sort: (c) => c.duration_seconds ?? 0, cell: (c) => <span className="text-muted-foreground tabular-nums">{c.duration_seconds ? clock(c.duration_seconds) : "—"}</span> },
            ...(lines.length > 1 ? [{ id: "line", label: "Line", sort: (c: Call) => lines.find((l) => l.id === c.line_id)?.label ?? null, cell: (c: Call) => <span className="text-muted-foreground">{lines.find((l) => l.id === c.line_id)?.label ?? "—"}</span> }] : []),
            { id: "cost", label: "Cost", sort: (c) => costCents(c, costs), cell: (c) => <span className="text-muted-foreground tabular-nums">{costText(c, costs)}</span> },
            { id: "when", label: "When", sort: (c) => c.started_at, cell: (c) => <span className="text-muted-foreground"><LocalDate iso={c.started_at} short /></span> },
          ]}
          toolbar={<Button size="sm" variant="outline" disabled={refreshing} onClick={refresh}><RefreshCw className={cn(refreshing && "animate-spin")} /> Refresh</Button>}
          actions={[
            { label: "Mark read", icon: MailOpen, show: (rows) => rows.some(unread), run: (rows) => bulk(rows.filter(unread), { read: true }) },
            { label: "Mark unread", icon: Mail, show: (rows) => rows.some((c) => !outgoing(c) && !unread(c)), run: (rows) => bulk(rows.filter((c) => !outgoing(c)), { read: false }) },
            { label: "Archive", icon: Archive, show: (rows) => rows.some((c) => !c.archived_at), run: (rows) => bulk(rows.filter((c) => !c.archived_at), { archived: true }) },
            { label: "Unarchive", icon: ArchiveRestore, show: (rows) => rows.some((c) => c.archived_at), run: (rows) => bulk(rows.filter((c) => c.archived_at), { archived: false }) },
          ]}
          onOpen={openCall}
        />
        <ResponsivePanel id="call-detail" open={Boolean(current)} onOpenChange={(o) => !o && setOpen(null)} defaultWidth={620}
          title={current && (
            <div className="flex items-center gap-3">
              {callIcon(current)}
              <div className="min-w-0"><h2 className="truncate text-lg font-semibold">{who(current)}</h2><div className="mt-0.5">{callBadges(current)}</div></div>
            </div>
          )}>
          {current && currentLine && (
            <CallBody key={current.id} call={current} line={currentLine} entries={entries} manage={manageLines.includes(current.line_id)} canCrm={canCrm}
              canDial={!phone.busy && ownLines.length > 0} onCall={(n) => call(n)} showLine={lines.length > 1} costs={costs} />
          )}
        </ResponsivePanel>
      </div>
    </div>
  );
}

function CallBody({ call: c, line, entries, manage, canCrm, canDial, onCall, showLine, costs }: {
  call: Call; line: Line; entries: ListEntry[]; manage: boolean; canCrm: boolean; canDial: boolean; onCall: (n: string) => void; showLine: boolean; costs: CallCosts | null;
}) {
  const [msg, setMsg] = useState<Msg>({});
  const [pending, start] = useTransition();
  const [audio, setAudio] = useState<string | null>(null);
  const [scheduling, setScheduling] = useState(false);
  const [notes, setNotes] = useState(c.notes ?? "");
  const act = (fn: () => Promise<Msg>) => start(async () => setMsg(await fn()));
  const other = otherNumber(c);
  const listed = other ? entries.find((e) => e.line_id === c.line_id && e.number === other) : undefined;
  const back = outgoing(c) ? other : c.callback_number || c.from_number;
  const addContact = () => act(async () => {
    const [first, ...rest] = (c.caller_name || c.caller_id_name || "").trim().split(/\s+/).filter(Boolean);
    const r = await saveContact(null, { first_name: first || prettyNumber(other), last_name: rest.join(" "), phone: other ?? "", source: `Redial call (${line.label})`, notes: c.summary ?? "" });
    return r.error ? r : { ok: `${r.ok} It's in Admin → Contacts.` };
  });
  const facts: [string, React.ReactNode][] = [
    ["Direction", outgoing(c) ? "Outbound" : "Inbound"],
    ["Duration", c.duration_seconds ? clock(c.duration_seconds) : "—"],
    ["Date and time", <LocalDate key="d" iso={c.started_at} />],
    ["Cost", <CallCost key="c" call={c} costs={costs} />],
    ...(showLine ? [["Line", `${line.label} · ${prettyNumber(line.number)}`] as [string, React.ReactNode]] : []),
  ];

  return (
    <div className="space-y-4 border-t p-4">
      <dl className="grid grid-cols-2 gap-3 text-sm sm:grid-cols-4">
        {facts.map(([k, v]) => <div key={k}><dt className="text-[11px] font-medium tracking-wide text-muted-foreground uppercase">{k}</dt><dd>{v}</dd></div>)}
      </dl>
      {c.reason && <p className="text-xs text-muted-foreground">{statusText(c)} · {c.reason}</p>}

      <div className="flex flex-wrap gap-2">
        {back && (canDial
          ? <Button size="sm" variant="outline" onClick={() => onCall(back)}><Phone /> Call back</Button>
          : <Button size="sm" variant="outline" nativeButton={false} render={<a href={`tel:${back}`} />}><Phone /> Call back</Button>)}
        {back && <Button size="sm" variant="outline" nativeButton={false} render={<a href={`sms:${back}`} />}><MessageSquare /> Text</Button>}
        <Button size="sm" variant="outline" onClick={() => setScheduling(true)}><CalendarClock /> Remind me</Button>
        {canCrm && other && <Button size="sm" variant="outline" disabled={pending} onClick={addContact}><UserPlus /> Add to contacts</Button>}
      </div>

      {c.verdict && <Verdict call={c} />}
      {c.text_back_note && <p className="flex items-center gap-1.5 text-sm text-muted-foreground"><MessageSquare className="size-3.5" /> {c.text_back_note}</p>}
      {c.summary && <p className="rounded-lg bg-muted/60 p-3 text-sm">{c.summary}</p>}
      {c.purpose && <p className="text-sm"><span className="text-xs text-muted-foreground">Why they called: </span>{c.purpose}</p>}
      <EchoSection call={c} line={line} />

      {c.message && (
        <section className="space-y-1">
          <h3 className="flex items-center gap-1.5 text-xs font-medium text-muted-foreground">{c.recording_path ? <Voicemail className="size-3.5" /> : <Mail className="size-3.5" />} Message</h3>
          <p className="text-sm whitespace-pre-wrap">{c.message}</p>
        </section>
      )}
      {c.recording_path && (audio ? <audio controls autoPlay src={audio} className="w-full" /> : (
        <Button size="sm" variant="outline" disabled={pending} onClick={() => start(async () => { const r = await voicemailUrl(c.recording_path!); if (r.url) setAudio(r.url); else setMsg(r); })}><Play /> Play voicemail</Button>
      ))}
      {c.transcript.length > 0 && (
        <details>
          <summary className="cursor-pointer text-sm font-medium">Conversation with {line.assistant_name}</summary>
          <ol className="mt-3 space-y-2 text-sm">
            {c.transcript.map((t, i) => (
              <li key={i} className={cn("max-w-[85%] rounded-lg px-3 py-2", t.role === "assistant" ? "bg-muted" : "ml-auto bg-primary/10")}>
                <span className="block text-[10px] font-medium text-muted-foreground">{t.role === "assistant" ? line.assistant_name : "Caller"}</span>{t.text}
              </li>
            ))}
          </ol>
        </details>
      )}

      <section className="space-y-1.5">
        <label htmlFor={`notes-${c.id}`} className="text-[11px] font-medium tracking-wide text-muted-foreground uppercase">Call notes</label>
        <Textarea id={`notes-${c.id}`} rows={3} maxLength={10000} placeholder="Add a note…" value={notes} onChange={(e) => setNotes(e.target.value)} />
        {notes !== (c.notes ?? "") && <Button size="sm" disabled={pending} onClick={() => act(() => saveCallNotes(c.id, notes))}>Save notes</Button>}
      </section>

      <div className="flex flex-wrap items-center gap-2 border-t pt-3">
        <Pick label="Label" className="w-auto" size="sm" value={c.category ?? "unknown"} disabled={pending} onChange={(v) => act(() => updateCall(c.id, { category: v as Category }))}
          options={(Object.keys(CATEGORY_LABEL) as Category[]).map((k) => ({ value: k, label: CATEGORY_LABEL[k] }))} />
        {manage && other && listed?.kind !== "vip" && <Button size="sm" variant="ghost" disabled={pending} onClick={() => act(() => addListEntry(c.line_id, other, "vip", who(c)))}><Star /> VIP</Button>}
        {manage && other && !listed && <Button size="sm" variant="ghost" disabled={pending} onClick={() => act(() => addListEntry(c.line_id, other, "allow", who(c)))}><UserCheck /> Allow</Button>}
        {manage && other && listed?.kind !== "block" && (
          <Button size="sm" variant="ghost" disabled={pending} onClick={() => { if (confirm(`Block ${prettyNumber(other)}? Their calls will be rejected. You can undo this under Rules.`)) act(() => addListEntry(c.line_id, other, "block", who(c))); }}><Ban /> Block</Button>
        )}
        {listed && <span className="text-xs text-muted-foreground">{listed.kind === "block" ? "Blocked" : listed.kind === "vip" ? "VIP" : "On your allow list"}</span>}
        <span className="flex-1" />
        {!outgoing(c) && <Button size="sm" variant="ghost" disabled={pending} onClick={() => act(() => updateCall(c.id, { read: false }))}><MailOpen /> Mark unread</Button>}
        <Button size="sm" variant="ghost" disabled={pending} onClick={() => act(() => updateCall(c.id, { archived: !c.archived_at }))}>{c.archived_at ? <><ArchiveRestore /> Unarchive</> : <><Archive /> Archive</>}</Button>
      </div>
      {(msg.ok || msg.error) && <p className={msg.error ? "text-sm text-destructive" : "text-sm text-muted-foreground"}>{msg.error ?? msg.ok}</p>}
      {scheduling && <CallbackDialog line={line} call={c} onClose={() => setScheduling(false)} />}
    </div>
  );
}

// The price with an info icon; the icon opens the short breakdown.
const COST_PARTS: [string, CostItem["group"][]][] = [["Phone", ["phone"]], ["Recording", ["recording"]], ["Number checks", ["lookup"]], ["AI", ["ai"]]];
function CallCost({ call: c, costs }: { call: Call; costs: CallCosts | null }) {
  const text = costText(c, costs);
  if (text === "—") return <>{text}</>;
  const items = costs?.[c.id];
  const row = (k: string, v: string) => <div key={k} className="flex justify-between gap-4"><dt className="text-muted-foreground">{k}</dt><dd className="tabular-nums">{v}</dd></div>;
  return (
    <Popover>
      <PopoverTrigger render={<button type="button" aria-label={`Cost ${text}. See details`} className="-mx-1.5 -my-1 inline-flex min-h-8 items-center gap-1.5 rounded-md px-1.5 tabular-nums hover:bg-muted" />}>
        {text}<Info className="size-4 text-muted-foreground" />
      </PopoverTrigger>
      <PopoverContent align="end" className="w-64 p-4">
        {costs ? <>
          <p className="font-semibold">Redial&apos;s cost</p>
          {items ? (
            <dl className="space-y-1.5">
              {COST_PARTS.map(([k, g]) => row(k, money(total(items.filter((i) => g.includes(i.group))))))}
              <div className="border-t pt-1.5 font-semibold">{row("Total", text)}</div>
            </dl>
          ) : <p className="text-muted-foreground">The estimate appears a few minutes after the call ends.</p>}
          {items?.some((i) => i.source === "waiting") && <p className="text-xs text-muted-foreground">Estimate until Twilio sends its price.</p>}
          <dl>{row("Customer pays", userCost(c.ai_seconds))}</dl>
          <Button size="sm" variant="outline" nativeButton={false} render={<Link href={`/admin/billing?tab=costs&call=${c.id}`} />}>Full breakdown</Button>
        </> : <>
          <p className="font-semibold">Included in your plan</p>
          <p className="text-muted-foreground">{c.ai_seconds ? `The assistant used ${userCost(c.ai_seconds)}.` : "This call used no assistant minutes."}</p>
        </>}
      </PopoverContent>
    </Popover>
  );
}

// The call's Echo recording: progress, then the summary and action items,
// with the full transcript and Ask AI one click away.
function EchoSection({ call: c, line }: { call: Call; line: Line }) {
  const e = c.echo;
  if (!e) {
    if (c.recording_id || !c.duration_seconds || line.record_calls === false || c.status === "message" || !["completed", "connected", "forwarded"].includes(c.status)) return null;
    return <p className="flex items-center gap-2 rounded-lg border border-dashed p-3 text-xs text-muted-foreground"><AudioLines className="size-4" /> The recording usually appears a minute after the call ends. Refresh to check.</p>;
  }
  return (
    <section className="space-y-3 rounded-lg border p-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <h3 className="flex items-center gap-1.5 text-sm font-medium"><AudioLines className="size-4" /> Recording</h3>
        <Button size="sm" variant="outline" nativeButton={false} render={<Link href={`/recordings/${e.id}`} />}>Play, transcript and Ask AI</Button>
      </div>
      {e.status === "processing" ? <p className="text-sm text-muted-foreground">Transcribing and summarizing… this takes a minute or two.</p> : e.status === "failed" ? (
        <p className="text-sm text-muted-foreground">The transcript couldn&apos;t be made. Open the recording to try again.</p>
      ) : (
        <>
          {e.overview && <p className="text-sm">{e.overview}</p>}
          {e.actions.length > 0 && (
            <div className="space-y-1.5">
              <p className="text-[11px] font-medium tracking-wide text-muted-foreground uppercase">Action items</p>
              <ul className="space-y-1 text-sm">
                {e.actions.map((a, i) => (
                  <li key={i} className="flex items-start gap-2">{a.done ? <CheckSquare className="mt-0.5 size-4 shrink-0 text-muted-foreground" /> : <Square className="mt-0.5 size-4 shrink-0 text-muted-foreground" />}<span className={cn(a.done && "text-muted-foreground line-through")}>{a.text}</span></li>
                ))}
              </ul>
            </div>
          )}
        </>
      )}
    </section>
  );
}

// The fraud-protection verdict and what Redial noticed, with the report page.
function Verdict({ call: c }: { call: Call }) {
  const v = c.verdict!;
  const signals = (c.risk_signals ?? []).filter((s) => !s.code.startsWith("code_word_try"));
  const box = v === "likely_scam" ? "border-red-500/40 bg-red-500/10" : v === "unverified" ? "border-amber-500/40 bg-amber-500/10" : "border-emerald-500/40 bg-emerald-500/10";
  return (
    <section className={cn("space-y-2 rounded-lg border p-3 text-sm", box)}>
      <div className="flex flex-wrap items-center gap-2">
        <ShieldAlert className="size-4 shrink-0" />
        <span className={cn("rounded-full px-2 py-0.5 text-xs font-semibold", VERDICT_TONE[v])}>{VERDICT_LABEL[v]}</span>
        <span className="text-xs text-muted-foreground">{v === "likely_scam" ? "Redial stopped this call and didn't put it through." : v === "unverified" ? "Redial couldn't confirm who this was." : "Redial confirmed this caller."}</span>
        <span className="flex-1" />
        <Button size="sm" variant="outline" nativeButton={false} render={<Link href={`/calls/report/${c.id}`} />}>Report page</Button>
      </div>
      {signals.length > 0 && (
        <ul className="list-disc space-y-0.5 pl-5 text-xs">
          {signals.map((s) => <li key={s.code}>{signalText(s)}</li>)}
        </ul>
      )}
    </section>
  );
}
