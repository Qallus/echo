"use client";

import Link from "next/link";
import { useEffect, useState, useTransition } from "react";
import { Check, Copy, FileAudio, Loader2, Mail, Search, Share2, UserRound, Video } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { RecordingLinks } from "@/components/recording/recording-links";
import { ShareDialog } from "@/components/share/share-dialog";
import { toggleActionItem } from "@/lib/actions";
import { emailMeetingRecap, meetingDetails, type MeetingDetail } from "@/lib/video/detail-actions";
import { prettyPhone } from "@/lib/video/text-invite";
import { dateText, durationText, meetingSpan, timeText, type MeetingTimesRow } from "@/lib/video/times";
import { cn } from "@/lib/utils";

// The side panel for one meeting on the Video list: when it ran, quick
// actions (open, copy link, share, email a recap), what it's linked to in the
// CRM, and its summary, action items, transcript and people.

const clock = (s: number) => `${Math.floor(s / 60)}:${String(Math.floor(s % 60)).padStart(2, "0")}`;

export function MeetingFacts({ row }: { row: MeetingTimesRow }) {
  const s = meetingSpan(row);
  const facts: [string, string][] = [
    ["Date", dateText(s.start)],
    [s.planned ? "Starts" : "Started", timeText(s.start)],
    [s.planned ? "Ends" : "Ended", s.end ? timeText(s.end) : row.status === "live" ? "Still on" : "—"],
    [s.planned ? "Length" : "Duration", s.seconds !== null ? durationText(s.seconds) : row.status === "live" ? "Live now" : "—"],
  ];
  return (
    <dl className="grid grid-cols-2 gap-px overflow-hidden rounded-xl border bg-border sm:grid-cols-4" suppressHydrationWarning>
      {facts.map(([k, v]) => (
        <div key={k} className="bg-card px-3 py-2.5">
          <dt className="text-xs text-muted-foreground">{k}</dt>
          <dd className="mt-0.5 text-sm font-semibold tabular-nums" suppressHydrationWarning>{v}</dd>
        </div>
      ))}
    </dl>
  );
}

export function MeetingDetails({ row }: { row: MeetingTimesRow & { id: string; title: string; recording_id: string | null } }) {
  const [d, setD] = useState<MeetingDetail | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [share, setShare] = useState(false);
  const [copied, setCopied] = useState(false);

  useEffect(() => {
    let live = true;
    void meetingDetails(row.id).then((r) => { if (!live) return; if (r.ok) setD(r.data); else setError(r.error); });
    return () => { live = false; };
  }, [row.id]);

  const open = row.status === "live" || row.status === "scheduled";
  const rec = d?.recording ?? null;

  return (
    <div className="space-y-4 pb-4">
      <MeetingFacts row={row} />

      <div className="flex flex-wrap gap-2">
        <Button size="sm" nativeButton={false} render={<Link href={`/video/${row.id}`} />}><Video /> {open ? (row.status === "live" ? "Join" : "Open meeting") : "Meeting page"}</Button>
        {open && d && (
          <Button size="sm" variant="outline" onClick={() => { void navigator.clipboard.writeText(d.link); setCopied(true); setTimeout(() => setCopied(false), 2000); }}>
            {copied ? <Check /> : <Copy />} {copied ? "Copied" : "Copy guest link"}
          </Button>
        )}
        {rec && <Button size="sm" variant="outline" nativeButton={false} render={<Link href={`/recordings/${rec.id}`} />}><FileAudio /> Recording</Button>}
        {rec && <Button size="sm" variant="outline" onClick={() => setShare(true)}><Share2 /> Share</Button>}
      </div>
      {rec && d && <ShareDialog recordingId={rec.id} open={share} onOpenChange={setShare} canManage={d.canManage} />}

      {error && <p className="text-sm text-destructive">{error}</p>}
      {!d && !error && <div className="space-y-2"><div className="h-10 animate-pulse rounded-lg bg-muted" /><div className="h-32 animate-pulse rounded-lg bg-muted" /></div>}

      {d && <>
        <section className="overflow-hidden rounded-xl border">
          <h3 className="border-b bg-muted/40 px-3 py-2 text-xs font-semibold tracking-wide text-muted-foreground uppercase">Linked to</h3>
          {(d.contact || d.deal) && (
            <div className="flex flex-wrap gap-1.5 border-b px-3 py-2 text-xs">
              {d.contact && <Link href={`/admin/contacts/${d.contact.id}`} className="rounded-md border px-2 py-1 font-medium hover:bg-muted"><span className="text-muted-foreground">Started with: </span>{d.contact.name}</Link>}
              {d.deal && <Link href={`/admin/pipeline/${d.deal.id}`} className="rounded-md border px-2 py-1 font-medium hover:bg-muted"><span className="text-muted-foreground">Deal: </span>{d.deal.title}</Link>}
            </div>
          )}
          {rec
            ? <RecordingLinks recordingId={rec.id} />
            : <p className="px-3 py-2.5 text-sm text-muted-foreground">{row.status === "ended" ? "This meeting wasn't recorded, so there's nothing to link." : "Once it's recorded, link it to contacts, leads, clients, prospects, deals, plans and docs here."}</p>}
        </section>

        <Tabs defaultValue={rec?.overview || rec?.actions.length ? "summary" : "people"}>
          <TabsList className="w-full">
            <TabsTrigger value="summary">Summary</TabsTrigger>
            <TabsTrigger value="transcript">Transcript</TabsTrigger>
            <TabsTrigger value="people">People ({d.people.length})</TabsTrigger>
          </TabsList>
          <TabsContent value="summary" className="space-y-4 pt-2">
            {!rec ? <Empty text="No recording, so no summary." /> : !rec.overview && !rec.actions.length ? <Empty text={rec.status === "generated" || rec.status === "failed" ? "No summary for this recording." : "The summary is on its way. It's written once the transcript is ready."} /> : <>
              {rec.overview && <p className="text-sm leading-relaxed">{rec.overview}</p>}
              {rec.keyPoints.length > 0 && (
                <div><h4 className="mb-1.5 text-xs font-semibold tracking-wide text-muted-foreground uppercase">Key points</h4>
                  <ul className="list-disc space-y-1 pl-5 text-sm">{rec.keyPoints.map((k, i) => <li key={i}>{k}</li>)}</ul></div>
              )}
              {rec.actions.length > 0 && <ActionItems items={rec.actions} />}
              <RecapEmail meetingId={row.id} people={d.people} />
            </>}
          </TabsContent>
          <TabsContent value="transcript" className="pt-2">
            {rec?.transcript.length ? <Transcript lines={rec.transcript} /> : <Empty text={rec ? "The transcript isn't ready yet." : "This meeting wasn't recorded."} />}
          </TabsContent>
          <TabsContent value="people" className="pt-2">
            {d.people.length ? (
              <ul className="divide-y rounded-xl border">
                {d.people.map((p) => (
                  <li key={p.id} className="flex items-center gap-3 px-3 py-2.5 text-sm">
                    <UserRound className="size-4 shrink-0 text-muted-foreground" />
                    <div className="min-w-0 flex-1">
                      <p className="truncate font-medium">{p.name}<span className="font-normal text-muted-foreground"> · {p.role === "guest" ? "guest" : p.role}</span></p>
                      <p className="truncate text-xs text-muted-foreground">
                        {[p.email, p.phone && prettyPhone(p.phone), p.joinedAt && `joined ${timeText(p.joinedAt)}${p.leftAt ? `, left ${timeText(p.leftAt)} (${durationText(Math.round((Date.parse(p.leftAt) - Date.parse(p.joinedAt)) / 1000))})` : ""}`].filter(Boolean).join(" · ") || p.status}
                      </p>
                    </div>
                    {p.contactId
                      ? <Button size="xs" variant="ghost" nativeButton={false} render={<Link href={`/admin/contacts/${p.contactId}`} />}>Contact</Button>
                      : <span className={cn("rounded-full px-2 py-0.5 text-[11px]", p.status === "joined" ? "bg-emerald-500/15 text-emerald-700 dark:text-emerald-300" : "bg-muted text-muted-foreground")}>{p.status}</span>}
                  </li>
                ))}
              </ul>
            ) : <Empty text="No one has joined or been invited yet." />}
          </TabsContent>
        </Tabs>
      </>}
    </div>
  );
}

const Empty = ({ text }: { text: string }) => <p className="rounded-xl border border-dashed px-3 py-6 text-center text-sm text-muted-foreground">{text}</p>;

function ActionItems({ items }: { items: { id: string; text: string; done: boolean; owner: string }[] }) {
  const [done, setDone] = useState(() => new Map(items.map((i) => [i.id, i.done])));
  const [, start] = useTransition();
  const flip = (id: string, v: boolean) => {
    setDone((m) => new Map(m).set(id, v));
    start(async () => { try { await toggleActionItem(id, v); } catch { setDone((m) => new Map(m).set(id, !v)); } });
  };
  return (
    <div>
      <h4 className="mb-1.5 text-xs font-semibold tracking-wide text-muted-foreground uppercase">Action items</h4>
      <ul className="space-y-1.5">
        {items.map((i) => (
          <li key={i.id}>
            <label className="flex cursor-pointer items-start gap-2.5 rounded-lg px-2 py-1.5 text-sm hover:bg-muted/60">
              <Checkbox checked={done.get(i.id)} onCheckedChange={(v) => flip(i.id, Boolean(v))} className="mt-0.5" />
              <span className={cn("min-w-0 flex-1", done.get(i.id) && "text-muted-foreground line-through")}>{i.text}
                {i.owner !== "Unassigned" && <span className="ml-1 text-xs text-muted-foreground no-underline">· {i.owner}</span>}</span>
            </label>
          </li>
        ))}
      </ul>
    </div>
  );
}

function Transcript({ lines }: { lines: { who: string; at: number; text: string }[] }) {
  const [q, setQ] = useState("");
  const words = q.toLowerCase().split(/\s+/).filter(Boolean);
  const shown = words.length ? lines.filter((l) => words.every((w) => `${l.who} ${l.text}`.toLowerCase().includes(w))) : lines;
  return (
    <div className="space-y-2">
      <div className="relative">
        <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" />
        <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search the transcript" aria-label="Search the transcript" className="pl-9" />
      </div>
      <ol className="max-h-[55dvh] space-y-3 overflow-y-auto rounded-xl border p-3 text-sm">
        {shown.map((l, i) => (
          <li key={i}>
            <p className="text-xs text-muted-foreground"><span className="font-semibold text-foreground">{l.who}</span> · {clock(l.at)}</p>
            <p className="mt-0.5 leading-relaxed">{l.text}</p>
          </li>
        ))}
        {!shown.length && <li className="py-4 text-center text-muted-foreground">Nothing matches.</li>}
      </ol>
    </div>
  );
}

function RecapEmail({ meetingId, people }: { meetingId: string; people: MeetingDetail["people"] }) {
  const known = [...new Set(people.map((p) => p.email).filter((e): e is string => Boolean(e)))];
  const [open, setOpen] = useState(false);
  const [to, setTo] = useState(known.join(", "));
  const [msg, setMsg] = useState<{ text: string; error?: boolean } | null>(null);
  const [pending, start] = useTransition();
  const send = () => start(async () => {
    setMsg(null);
    const r = await emailMeetingRecap(meetingId, to.split(/[\s,;]+/).filter(Boolean), Intl.DateTimeFormat().resolvedOptions().timeZone);
    if (!r.ok) { setMsg({ text: r.error, error: true }); return; }
    setMsg({ text: `Sent to ${r.data.sent} ${r.data.sent === 1 ? "person" : "people"}.${r.data.failed.length ? ` Couldn't send to ${r.data.failed.join(", ")}.` : ""}`, error: r.data.failed.length > 0 });
  });
  if (!open) return <Button size="sm" variant="outline" onClick={() => setOpen(true)}><Mail /> Email a recap</Button>;
  return (
    <div className="space-y-2 rounded-xl border p-3">
      <p className="text-sm font-medium">Email the summary and action items</p>
      <Input value={to} onChange={(e) => setTo(e.target.value)} placeholder="Email addresses, separated by commas" aria-label="Send the recap to" />
      <div className="flex items-center gap-2">
        <Button size="sm" disabled={pending || !to.trim()} onClick={send}>{pending ? <Loader2 className="animate-spin" /> : <Mail />} Send recap</Button>
        <Button size="sm" variant="ghost" onClick={() => setOpen(false)}>Cancel</Button>
      </div>
      {msg && <p className={cn("text-sm", msg.error ? "text-destructive" : "text-emerald-700 dark:text-emerald-400")}>{msg.text}</p>}
    </div>
  );
}
