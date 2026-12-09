"use client";

import { useRouter } from "next/navigation";
import { useState, useTransition } from "react";
import Link from "next/link";
import {
  Archive, CalendarClock, ExternalLink, Fingerprint as FingerprintIcon, GitBranchPlus, Globe, Kanban, Mail, MapPin, MessageSquare, Pencil, Phone,
  LayoutTemplate, Plus, Radar, RefreshCw, Star, Trash2, UserPlus, X,
} from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { ResponsivePanel } from "@/components/ui/responsive-panel";
import { Textarea } from "@/components/ui/textarea";
import { CollectionView, type CollectionAction } from "@/components/collection/collection-view";
import { muted } from "@/components/collection/kit";
import { ComposeDialog, type Person } from "@/components/admin/comms/compose-dialog";
import { StatRow, StatTile } from "@/components/admin/crm/crm-kit";
import { LookupPanel } from "@/app/(admin)/admin/prospects/lookup-panel";
import { LINE_TYPES } from "@/lib/prospects/types";
import { checkSites, deleteResults, resultsToLeads, resultsToProspects, scheduleFollowUp, setResultStatus, updateResult } from "@/lib/lead-gen/actions";
import { RESULT_STATUSES, SITE_STATUSES, type Fingerprint, type LeadGenResult, type LeadGenSearch, type ResultPatch, type ResultStatus } from "@/lib/lead-gen/types";
import { cn } from "@/lib/utils";

// Lead Gen -> New Leads: every business the searches found, with the
// software its website uses and where we saw it. Views, search, filters and
// sorting come from the shared list layout; tick one or all and the bar at
// the bottom adds them to Leads or the pipeline, emails, texts, calls,
// schedules a follow-up, edits, archives or deletes.

type Msg = { ok?: string; error?: string };
const where = (r: LeadGenResult) => [r.city, r.state].filter(Boolean).join(", ");
const host = (u: string | null) => { try { return u ? new URL(u).hostname.replace(/^www\./, "") : null; } catch { return u; } };

export function StatusBadge({ status }: { status: ResultStatus }) {
  const s = RESULT_STATUSES.find((x) => x.id === status) ?? RESULT_STATUSES[0];
  return <Badge className={cn("border-transparent", s.tone)}>{s.label}</Badge>;
}

export function ResultsView({ results, prints, searches, readOnly, canLookup }: {
  results: LeadGenResult[]; prints: Fingerprint[]; searches: Pick<LeadGenSearch, "id" | "name">[]; readOnly: boolean; canLookup: boolean;
}) {
  const router = useRouter();
  const [list, setList] = useState(results);
  const [prev, setPrev] = useState(results);
  if (results !== prev) { setPrev(results); setList(results); }
  const [msg, setMsg] = useState<Msg>({});
  const [editing, setEditing] = useState<LeadGenResult | null>(null);
  const [scheduling, setScheduling] = useState<LeadGenResult[] | null>(null);
  const [composeTo, setComposeTo] = useState<Person[] | null>(null);
  const [reading, setReading] = useState<string | null>(null);
  const [lookup, setLookup] = useState<{ ids: string[]; label: string } | null>(null);
  const [pending, start] = useTransition();
  const [now] = useState(() => Date.now());

  const names = new Map(prints.map((p) => [p.slug, p.name]));
  const searchName = new Map(searches.map((s) => [s.id, s.name]));
  const soft = (r: LeadGenResult) => r.software.map((s) => names.get(s) ?? s);
  const ids = (rows: LeadGenResult[]) => rows.map((r) => r.id);
  const done = async (p: Promise<Msg>) => { const r = await p; setMsg(r); if (!r.error) router.refresh(); return r; };
  const run = (fn: () => Promise<Msg>) => start(async () => { await done(fn()); });
  const pendingSites = list.filter((r) => r.site_status === "pending").length;
  const due = list.filter((r) => r.follow_up_at && new Date(r.follow_up_at).getTime() <= now + 86400_000 && r.status !== "archived").length;

  // Software filters: the ones actually found, most common first.
  const counts = new Map<string, number>();
  for (const r of list) for (const s of r.software) counts.set(s, (counts.get(s) ?? 0) + 1);
  const topSoftware = [...counts].sort((a, b) => b[1] - a[1]).slice(0, 10);
  const pcounts = new Map<string, number>();
  for (const r of list) for (const s of r.platforms ?? []) pcounts.set(s, (pcounts.get(s) ?? 0) + 1);
  const topPlatforms = [...pcounts].sort((a, b) => b[1] - a[1]).slice(0, 10);
  const built = (r: LeadGenResult) => (r.platforms ?? []).map((s) => names.get(s) ?? s).join(", ");

  const move = (r: LeadGenResult, status: ResultStatus) => {
    if (readOnly || r.status === status) return;
    const before = list;
    setList(list.map((x) => (x.id === r.id ? { ...x, status } : x)));
    start(async () => { const res = await setResultStatus([r.id], status); setMsg(res); if (res.error) setList(before); });
  };

  // Reads websites a few at a time until all are checked.
  const readSites = (only?: LeadGenResult[]) => start(async () => {
    let total = 0, matched = 0;
    for (let i = 0; i < 400; i++) {
      setReading(`Reading websites: ${total} done…`);
      const c = await checkSites(null, only ? ids(only).slice(i * 8, i * 8 + 8) : undefined);
      if (c.error) { setMsg({ error: c.error }); break; }
      total += c.checked ?? 0;
      matched += c.matched ?? 0;
      if (only ? (i + 1) * 8 >= only.length : !c.remaining || !c.checked) break;
    }
    setReading(null);
    setMsg({ ok: `Read ${total} ${total === 1 ? "website" : "websites"}: ${matched} use software we recognize.` });
    router.refresh();
  });

  // Email needs a CRM contact (to log the email), so they're added to Leads first.
  const email = (rows: LeadGenResult[]) => start(async () => {
    const withEmail = rows.filter((r) => r.email);
    if (!withEmail.length) { setMsg({ error: "None of these have an email yet. Add one with Edit, or read the website again." }); return; }
    const r = await resultsToLeads(ids(withEmail));
    if (r.error || !r.contactIds) { setMsg(r); return; }
    setComposeTo(withEmail.map((x, i) => ({ id: r.contactIds![i], name: x.name, email: x.email })));
    router.refresh();
  });

  const call = ([r]: LeadGenResult[]) => {
    if (!r.phone_e164 && !r.phone) { setMsg({ error: "No phone number for this business. Add one with Edit." }); return; }
    window.open(`tel:${r.phone_e164 ?? r.phone}`, "_self");
    if (!readOnly && r.status === "new") move(r, "contacted");
  };
  const text = ([r]: LeadGenResult[]) => {
    if (!r.phone_e164) { setMsg({ error: "No phone number for this business. Add one with Edit." }); return; }
    if (!confirm("Only text businesses that have agreed to hear from you (for example, they asked you to text). Cold texts break carrier rules. Continue?")) return;
    window.open(`sms:${r.phone_e164}`, "_self");
  };

  // Carrier lookup: the businesses join Prospects (where Lookup lives), then
  // the same panel shows the cost, asks, and runs it.
  const lookUp = (rows: LeadGenResult[]) => start(async () => {
    const r = await resultsToProspects(ids(rows));
    if (r.error || !r.prospectIds?.length) { setMsg({ error: r.error ?? "None of these have a phone number." }); return; }
    if (r.noPhone) setMsg({ ok: `${r.noPhone} ${r.noPhone === 1 ? "has" : "have"} no phone number and ${r.noPhone === 1 ? "was" : "were"} skipped.` });
    setLookup({ ids: r.prospectIds, label: `${r.prospectIds.length} selected` });
  });
  const line = (r: LeadGenResult) => (r.lookup ? [LINE_TYPES[r.lookup.line_type ?? ""] ?? r.lookup.line_type, r.lookup.carrier_name].filter(Boolean).join(" · ") || "Looked up" : null);
  const lineTypes = [...new Set(list.map((r) => r.lookup?.line_type).filter((t): t is string => Boolean(t)))];

  const actions: CollectionAction<LeadGenResult>[] = [
    ...(readOnly ? [] : [
      { label: "Add to pipeline", icon: GitBranchPlus, run: (rows: LeadGenResult[]) => done(resultsToLeads(ids(rows), true)) },
      { label: "Add to Leads", icon: UserPlus, run: (rows: LeadGenResult[]) => done(resultsToLeads(ids(rows))) },
      { label: "Email", icon: Mail, run: email },
    ] satisfies CollectionAction<LeadGenResult>[]),
    { label: "Call", icon: Phone, single: true, run: call },
    { label: "Text", icon: MessageSquare, single: true, run: text },
    ...(readOnly ? [] : [
      { label: "Schedule", icon: CalendarClock, run: (rows: LeadGenResult[]) => setScheduling(rows) },
      { label: "Edit", icon: Pencil, single: true, run: ([r]: LeadGenResult[]) => setEditing(r) },
      { label: "Status", icon: Kanban, options: RESULT_STATUSES.map((s) => ({ value: s.id, label: s.label })), pick: (rows: LeadGenResult[], v: string) => done(setResultStatus(ids(rows), v as ResultStatus)) },
      { label: "Read website again", icon: RefreshCw, run: (rows: LeadGenResult[]) => readSites(rows) },
      ...(canLookup ? [{ label: "Look up carriers", icon: Radar, run: lookUp }] : []),
      { label: "Archive", icon: Archive, run: (rows: LeadGenResult[]) => done(setResultStatus(ids(rows), "archived")) },
      { label: "Delete", icon: Trash2, destructive: true,
        run: (rows: LeadGenResult[]) => confirm(`Delete ${rows.length === 1 ? rows[0].name : `${rows.length} businesses`}? Leads already added stay in your CRM.`) && done(deleteResults(ids(rows))) },
    ] satisfies CollectionAction<LeadGenResult>[]),
  ];

  return (
    <div className="space-y-6">
      <StatRow>
        <StatTile label="New" value={list.filter((r) => r.status === "new").length} />
        <StatTile label="Use your software" value={list.filter((r) => r.software.length).length} accent />
        <StatTile label="In Leads or pipeline" value={list.filter((r) => r.status === "lead" || r.status === "in_pipeline").length} />
        <StatTile label="Follow-ups due" value={due} />
      </StatRow>

      {reading && <p className="flex items-center gap-2 rounded-lg border bg-muted/40 px-3 py-2 text-sm"><RefreshCw className="size-4 animate-spin" /> {reading}</p>}
      {(msg.ok || msg.error) && (
        <p className={cn("flex items-center gap-2 rounded-lg border px-3 py-2 text-sm", msg.error ? "border-destructive/30 bg-destructive/10 text-destructive" : "bg-muted/40")}>
          <span className="flex-1">{msg.error ?? msg.ok}</span>
          <button type="button" aria-label="Dismiss" onClick={() => setMsg({})} className="text-muted-foreground hover:text-foreground"><X className="size-4" /></button>
        </p>
      )}

      <CollectionView<LeadGenResult>
        items={list} getId={(r) => r.id} title={(r) => r.name} noun={["business", "businesses"]} storageKey="lead-gen-results" defaultView="table"
        media={(r) => <span className={cn("flex size-8 shrink-0 items-center justify-center rounded-full text-xs font-medium", r.software.length ? "bg-emerald-500/15 text-emerald-700 dark:text-emerald-300" : "bg-muted")}>
          {r.name.split(/\s+/).slice(0, 2).map((w) => w[0]).join("").toUpperCase()}</span>}
        subtitle={(r) => [soft(r).join(", ") || SITE_STATUSES[r.site_status], r.category, where(r)].filter(Boolean).join(" · ")}
        badge={(r) => <StatusBadge status={r.status} />}
        meta={(r) => (r.follow_up_at ? `Follow up ${new Date(r.follow_up_at).toLocaleDateString()}` : host(r.website) ?? "")}
        searchText={(r) => `${r.name} ${soft(r).join(" ")} ${built(r)} ${r.category ?? ""} ${r.city ?? ""} ${r.state ?? ""} ${r.zip ?? ""} ${r.website ?? ""} ${r.email ?? ""} ${r.phone ?? ""} ${r.notes ?? ""} ${searchName.get(r.search_id ?? "") ?? ""}`}
        filters={[
          { id: "match", label: "Use your software", test: (r) => r.software.length > 0 && r.status !== "archived" },
          { id: "new", label: "New", group: "Status", icon: Kanban, test: (r) => r.status === "new" },
          { id: "open", label: "Not archived", group: "Status", icon: Kanban, test: (r) => r.status !== "archived" },
          { id: "archived", label: "Archived", group: "Status", icon: Kanban, test: (r) => r.status === "archived" },
          { id: "all", label: "All", group: "Status", icon: Kanban, test: () => true },
          ...topSoftware.map(([slug]) => ({ id: `sw-${slug}`, label: names.get(slug) ?? slug, group: "Software", icon: FingerprintIcon, test: (r: LeadGenResult) => r.software.includes(slug) })),
          ...topPlatforms.map(([slug]) => ({ id: `pf-${slug}`, label: names.get(slug) ?? slug, group: "Built on", icon: LayoutTemplate, test: (r: LeadGenResult) => (r.platforms ?? []).includes(slug) })),
          { id: "nomatch", label: "No match", group: "Website", icon: Globe, test: (r) => r.site_status === "checked" && !r.software.length },
          { id: "pending", label: "Not read yet", group: "Website", icon: Globe, test: (r) => r.site_status === "pending" },
          { id: "email", label: "Has email", group: "Contact", icon: Mail, test: (r) => Boolean(r.email) },
          ...lineTypes.map((t) => ({ id: `line-${t}`, label: LINE_TYPES[t] ?? t, group: "Phone line", icon: Phone, test: (r: LeadGenResult) => r.lookup?.line_type === t })),
          { id: "nolookup", label: "Carrier not looked up", group: "Phone line", icon: Phone, test: (r) => Boolean(r.phone_e164) && !r.lookup },
          { id: "followup", label: "Has a follow-up", group: "Follow-ups", icon: CalendarClock, test: (r) => Boolean(r.follow_up_at) },
        ]}
        columns={[
          { id: "name", label: "Business", cell: (r) => <span className="font-medium">{r.name}</span>, sort: (r) => r.name },
          { id: "software", label: "Software", cell: (r) => (r.software.length
            ? <span className="flex flex-wrap gap-1">{soft(r).map((s) => <Badge key={s} variant="outline" className="font-normal">{s}</Badge>)}</span>
            : muted(SITE_STATUSES[r.site_status])), sort: (r) => soft(r).join(", ") || null },
          { id: "built", label: "Built on", cell: (r) => muted(built(r) || null), sort: (r) => built(r) || null },
          { id: "status", label: "Status", cell: (r) => <StatusBadge status={r.status} />, sort: (r) => RESULT_STATUSES.findIndex((s) => s.id === r.status) },
          { id: "category", label: "Category", cell: (r) => muted(r.category), sort: (r) => r.category },
          { id: "city", label: "City", cell: (r) => muted(where(r) || null), sort: (r) => where(r) || null },
          { id: "phone", label: "Phone", cell: (r) => muted(r.phone), sort: (r) => r.phone },
          { id: "line", label: "Line", cell: (r) => muted(line(r)), sort: (r) => line(r) },
          { id: "email", label: "Email", cell: (r) => muted(r.email), sort: (r) => r.email },
          { id: "rating", label: "Rating", cell: (r) => (r.rating != null ? `${r.rating.toFixed(1)} (${r.reviews ?? 0})` : muted(null)), sort: (r) => r.rating },
          { id: "website", label: "Website", cell: (r) => muted(host(r.website)), sort: (r) => host(r.website) },
          { id: "search", label: "Search", cell: (r) => muted(searchName.get(r.search_id ?? "") ?? null), sort: (r) => searchName.get(r.search_id ?? "") ?? null },
          { id: "found", label: "Found", cell: (r) => new Date(r.created_at).toLocaleDateString(), sort: (r) => r.created_at },
          { id: "follow", label: "Follow up", cell: (r) => muted(r.follow_up_at ? new Date(r.follow_up_at).toLocaleString() : null), sort: (r) => r.follow_up_at },
        ]}
        board={{
          lanes: RESULT_STATUSES.map((s) => ({ id: s.id, label: <StatusBadge status={s.id} /> })),
          lane: (r) => r.status,
          onMove: readOnly ? undefined : (r, lane) => move(r, lane as ResultStatus),
        }}
        location={(r) => (r.latitude != null && r.longitude != null ? { lat: r.latitude, lng: r.longitude } : null)}
        date={(r) => r.follow_up_at ?? r.created_at}
        actions={actions}
        preview={(r, close) => (
          <ResultPreview r={r} line={line(r)} names={names} search={searchName.get(r.search_id ?? "") ?? null} readOnly={readOnly} pending={pending}
            onPipeline={() => run(() => resultsToLeads([r.id], true))} onLead={() => run(() => resultsToLeads([r.id]))}
            onEdit={() => { close(); setEditing(r); }} onSchedule={() => { close(); setScheduling([r]); }}
            onCall={() => call([r])} onEmail={() => { close(); email([r]); }} onRecheck={() => readSites([r])} />
        )}
        toolbar={
          <>
            {!readOnly && pendingSites > 0 && <Button variant="outline" disabled={pending} onClick={() => readSites()}><RefreshCw /> Read websites ({pendingSites})</Button>}
            {!readOnly && <Button nativeButton={false} render={<Link href="/leads/lead-gen?new=1" />}><Plus /> New search</Button>}
          </>
        }
        empty="Nothing found yet. Run a search from the Searches tab."
      />

      {lookup && <LookupPanel ids={lookup.ids} label={lookup.label} onClose={() => { setLookup(null); router.refresh(); }} />}
      {editing && <EditPanel r={editing} onClose={() => setEditing(null)} onSaved={(m) => { setEditing(null); setMsg({ ok: m }); router.refresh(); }} />}
      {scheduling && <SchedulePanel rows={scheduling} onClose={() => setScheduling(null)} onDone={(m) => { setScheduling(null); setMsg(m); router.refresh(); }} />}
      {composeTo && <ComposeDialog initial={composeTo} people={composeTo} onClose={() => setComposeTo(null)}
        onSent={(m) => { setMsg({ ok: m }); start(async () => { await setResultStatus(list.filter((r) => composeTo.some((p) => p.email === r.email)).map((r) => r.id), "contacted"); router.refresh(); }); }} />}
    </div>
  );
}

function ResultPreview({ r, line, names, search, readOnly, pending, onPipeline, onLead, onEdit, onSchedule, onCall, onEmail, onRecheck }: {
  r: LeadGenResult; line: string | null; names: Map<string, string>; search: string | null; readOnly: boolean; pending: boolean;
  onPipeline: () => void; onLead: () => void; onEdit: () => void; onSchedule: () => void; onCall: () => void; onEmail: () => void; onRecheck: () => void;
}) {
  return (
    <div className="space-y-5 text-sm">
      {r.category && <p className="text-muted-foreground">{r.category}</p>}

      <section className="space-y-2">
        <h3 className="flex items-center gap-1.5 font-medium"><FingerprintIcon className="size-4" /> Software on their website</h3>
        {r.evidence.length ? (
          <ul className="space-y-2">
            {r.evidence.map((e) => (
              <li key={e.slug} className="rounded-lg border p-2.5">
                <p className="font-medium">{names.get(e.slug) ?? e.slug}{r.platforms?.includes(e.slug) && <span className="ml-1.5 text-xs font-normal text-muted-foreground">website platform</span>}</p>
                <p className="mt-0.5 truncate text-xs text-muted-foreground" title={e.match}>Trace: <code>{e.match}</code></p>
                <a href={e.page} target="_blank" rel="noreferrer" className="mt-0.5 inline-flex items-center gap-1 text-xs hover:underline">Seen on {e.page.replace(/^https?:\/\/(www\.)?/, "").slice(0, 60)} <ExternalLink className="size-3" /></a>
              </li>
            ))}
          </ul>
        ) : <p className="text-muted-foreground">{r.site_status === "checked" ? "Nothing we recognize. Add the software they use in the Software tab." : SITE_STATUSES[r.site_status]}</p>}
      </section>

      <dl className="grid grid-cols-[6rem_1fr] gap-x-3 gap-y-2">
        <dt className="text-muted-foreground">Phone</dt><dd>{r.phone ? <a href={`tel:${r.phone_e164 ?? r.phone}`} className="hover:underline">{r.phone}</a> : "—"}</dd>
        <dt className="text-muted-foreground">Phone line</dt><dd>{line ?? "Not looked up"}{r.lookup?.caller_name ? ` · ${r.lookup.caller_name}` : ""}</dd>
        <dt className="text-muted-foreground">Email</dt><dd className="break-all">{r.email ?? "—"}</dd>
        <dt className="text-muted-foreground">Website</dt><dd className="break-all">{r.website ? <a href={r.website} target="_blank" rel="noreferrer" className="inline-flex items-center gap-1 hover:underline"><Globe className="size-3" />{host(r.website)}</a> : "—"}</dd>
        <dt className="text-muted-foreground">Address</dt><dd className="flex items-start gap-1">{r.city ? <><MapPin className="mt-0.5 size-3 shrink-0" />{[r.address, r.city, r.state, r.zip].filter(Boolean).join(", ")}</> : "—"}</dd>
        <dt className="text-muted-foreground">Rating</dt><dd className="flex items-center gap-1">{r.rating != null ? <><Star className="size-3" />{r.rating.toFixed(1)} ({r.reviews ?? 0} reviews)</> : "—"}</dd>
        <dt className="text-muted-foreground">Found by</dt><dd>{search ?? "—"} · {new Date(r.created_at).toLocaleDateString()}</dd>
        {r.follow_up_at && <><dt className="text-muted-foreground">Follow up</dt><dd>{new Date(r.follow_up_at).toLocaleString()}</dd></>}
        {r.notes && <><dt className="text-muted-foreground">Notes</dt><dd className="whitespace-pre-wrap">{r.notes}</dd></>}
      </dl>

      {r.contact_id && <Button variant="outline" size="sm" nativeButton={false} render={<Link href={`/admin/contacts/${r.contact_id}`} />}><UserPlus /> Open the lead</Button>}

      {!readOnly && (
        <div className="flex flex-wrap gap-2 border-t pt-4">
          <Button disabled={pending} onClick={onPipeline}><GitBranchPlus /> Add to pipeline</Button>
          {!r.contact_id && <Button variant="outline" disabled={pending} onClick={onLead}><UserPlus /> Add to Leads</Button>}
          <Button variant="outline" onClick={onCall}><Phone /> Call</Button>
          {r.email && <Button variant="outline" disabled={pending} onClick={onEmail}><Mail /> Email</Button>}
          <Button variant="outline" onClick={onSchedule}><CalendarClock /> Schedule</Button>
          <Button variant="outline" onClick={onEdit}><Pencil /> Edit</Button>
          {r.website && <Button variant="ghost" disabled={pending} onClick={onRecheck}><RefreshCw /> Read again</Button>}
        </div>
      )}
    </div>
  );
}

function EditPanel({ r, onClose, onSaved }: { r: LeadGenResult; onClose: () => void; onSaved: (msg: string) => void }) {
  const [f, setF] = useState<ResultPatch>({ name: r.name, website: r.website, phone: r.phone, email: r.email, address: r.address, city: r.city, state: r.state, zip: r.zip, category: r.category, notes: r.notes });
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const field = (k: keyof ResultPatch, label: string, type = "text") => (
    <div className="space-y-1.5">
      <Label htmlFor={`lge-${k}`}>{label}</Label>
      <Input id={`lge-${k}`} type={type} value={f[k] ?? ""} onChange={(e) => setF({ ...f, [k]: e.target.value })} />
    </div>
  );
  const save = () => start(async () => {
    const res = await updateResult(r.id, f);
    if (res.error) setError(res.error); else onSaved(`${f.name} saved.`);
  });
  return (
    <ResponsivePanel open onOpenChange={(o) => !o && onClose()} id="lead-gen-edit" title={`Edit ${r.name}`}
      footer={<div className="flex justify-end gap-2"><Button variant="ghost" onClick={onClose}>Cancel</Button><Button disabled={pending} onClick={save}>{pending ? "Saving…" : "Save"}</Button></div>}>
      <div className="space-y-4">
        {error && <p className="rounded-lg border border-destructive/30 bg-destructive/10 px-3 py-2 text-sm text-destructive">{error}</p>}
        {field("name", "Business name")}
        <div className="grid gap-3 sm:grid-cols-2">{field("phone", "Phone", "tel")}{field("email", "Email", "email")}</div>
        {field("website", "Website", "url")}
        {field("address", "Street address")}
        <div className="grid gap-3 sm:grid-cols-[2fr_1fr_1fr]">{field("city", "City")}{field("state", "State")}{field("zip", "ZIP")}</div>
        {field("category", "Category")}
        <div className="space-y-1.5">
          <Label htmlFor="lge-notes">Notes</Label>
          <Textarea id="lge-notes" rows={4} value={f.notes ?? ""} onChange={(e) => setF({ ...f, notes: e.target.value })} />
        </div>
      </div>
    </ResponsivePanel>
  );
}

const pad = (n: number) => String(n).padStart(2, "0");
const local = (d: Date) => `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}T${pad(d.getHours())}:${pad(d.getMinutes())}`;
function at(days: number, hour = 9) { const d = new Date(); d.setDate(d.getDate() + days); d.setHours(hour, 0, 0, 0); return d; }
function nextMonday() { const d = at(1); while (d.getDay() !== 1) d.setDate(d.getDate() + 1); return d; }

function SchedulePanel({ rows, onClose, onDone }: { rows: LeadGenResult[]; onClose: () => void; onDone: (m: Msg) => void }) {
  const [when, setWhen] = useState(local(at(1)));
  const [pending, start] = useTransition();
  const save = (value: string | null) => start(async () => onDone(await scheduleFollowUp(rows.map((r) => r.id), value ? new Date(value).toISOString() : null)));
  return (
    <ResponsivePanel open onOpenChange={(o) => !o && onClose()} id="lead-gen-schedule" defaultWidth={420}
      title="Schedule a follow-up" description={rows.length === 1 ? rows[0].name : `${rows.length} businesses`}
      footer={
        <div className="flex justify-end gap-2">
          {rows.some((r) => r.follow_up_at) && <Button variant="ghost" className="mr-auto" disabled={pending} onClick={() => save(null)}>Clear</Button>}
          <Button variant="ghost" onClick={onClose}>Cancel</Button>
          <Button disabled={pending || !when} onClick={() => save(when)}>{pending ? "Saving…" : "Schedule"}</Button>
        </div>
      }>
      <div className="space-y-4">
        <div className="flex flex-wrap gap-1.5">
          {[["Tomorrow 9 AM", at(1)], ["In 3 days", at(3)], ["Next Monday", nextMonday()], ["In 2 weeks", at(14)]].map(([label, d]) => (
            <button key={label as string} type="button" onClick={() => setWhen(local(d as Date))} className="rounded-full border px-2.5 py-0.5 text-xs hover:bg-muted">{label as string}</button>
          ))}
        </div>
        <div className="space-y-1.5">
          <Label htmlFor="lg-when">Date and time</Label>
          <Input id="lg-when" type="datetime-local" value={when} onChange={(e) => setWhen(e.target.value)} />
        </div>
        <p className="text-xs text-muted-foreground">Shows on the New Leads calendar. Businesses already in Leads also get a follow-up task there.</p>
      </div>
    </ResponsivePanel>
  );
}
