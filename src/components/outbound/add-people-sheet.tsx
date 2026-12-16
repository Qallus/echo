"use client";

import { useEffect, useMemo, useState, useTransition } from "react";
import { CheckCircle2, ClipboardPaste, Search, Upload, UsersRound } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Checkbox } from "@/components/ui/checkbox";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Pick } from "@/components/ui/pick";
import { ResponsivePanel } from "@/components/ui/responsive-panel";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { Textarea } from "@/components/ui/textarea";
import type { ImportRow } from "@/lib/crm/ops";
import { parseCsv, rowsToImport } from "@/lib/crm/csv";
import { addAgentPeople, addPeopleSetup, type AgentChoice, type Pickable } from "@/lib/outbound/people-actions";
import { BULK_SALES_CONSENT, BULK_SERVICE_CONSENT } from "@/lib/outbound/types";
import { cn } from "@/lib/utils";

// Add people to an AI voice agent in bulk: from the CRM (or the rows already
// ticked on Contacts, Leads or Clients), a CSV file, or pasted lines. Two
// consent statements can be ticked for the whole batch; each number's record
// keeps the exact words, who ticked them and when.

const ROLES = [
  { id: "", label: "Everyone" }, { id: "client", label: "Clients" }, { id: "lead", label: "Leads" },
  { id: "contact", label: "Contacts" }, { id: "prospect", label: "Prospects" }, { id: "partner", label: "Partners" },
];
const SHOWN = 300;
const fmtPhone = (p: string | null) => (p && /^\+1\d{10}$/.test(p) ? `(${p.slice(2, 5)}) ${p.slice(5, 8)}-${p.slice(8)}` : p ?? "");
const PHONE = /(\+?1?[\s.-]?\(?\d{3}\)?[\s.-]?\d{3}[\s.-]?\d{4})/;

// Pasted lines: "Dana Ortiz, (602) 555-0101", "602-555-0101 Dana", or a CSV with a header row.
function parsePasted(text: string): ImportRow[] {
  const lines = text.split(/\r?\n/).map((l) => l.trim()).filter(Boolean);
  if (!lines.length) return [];
  const csv = parseCsv(text);
  if (csv[0]?.some((h) => /^(phone|mobile|cell|name|first ?name)$/i.test(h.trim()))) return rowsToImport(csv);
  return lines.map((l) => {
    const phone = l.match(PHONE)?.[1]?.trim();
    const email = l.match(/[^\s,;]+@[^\s,;]+\.[a-z]{2,}/i)?.[0];
    const name = l.replace(phone ?? "", "").replace(email ?? "", "").replace(/[,;\t|]+/g, " ").replace(/\s+/g, " ").trim();
    const [first, ...rest] = name.split(" ");
    return { first_name: first || undefined, last_name: rest.join(" ") || undefined, phone, email, details: {} };
  });
}
const callable = (r: ImportRow) => (r.phone ?? "").replace(/\D/g, "").length >= 10;

export function AddPeopleSheet({ open, onOpenChange, agentId, contactIds, onAdded }: {
  open: boolean; onOpenChange: (open: boolean) => void;
  /** The agent to add to; without it the sheet asks which one. */
  agentId?: string;
  /** People already ticked on a CRM list. */
  contactIds?: string[];
  onAdded?: () => void;
}) {
  return (
    <ResponsivePanel open={open} onOpenChange={onOpenChange} id="agent-add-people" defaultWidth={640}
      title="Add people to call" description="From your CRM, a file or a pasted list. New numbers are saved to your CRM as contacts.">
      {open && <AddPeople agentId={agentId} contactIds={contactIds} onAdded={onAdded} close={() => onOpenChange(false)} />}
    </ResponsivePanel>
  );
}

function AddPeople({ agentId, contactIds, onAdded, close }: { agentId?: string; contactIds?: string[]; onAdded?: () => void; close: () => void }) {
  const [setup, setSetup] = useState<{ people: Pickable[]; agents: AgentChoice[] } | null>(null);
  const [loadError, setLoadError] = useState("");
  const [agent, setAgent] = useState(agentId ?? "");
  const [tab, setTab] = useState<"crm" | "import" | "paste">("crm");
  const [picked, setPicked] = useState<Set<string>>(() => new Set(contactIds ?? []));
  const [q, setQ] = useState("");
  const [role, setRole] = useState("");
  const [tag, setTag] = useState("");
  const [file, setFile] = useState("");
  const [pasted, setPasted] = useState("");
  const [newRole, setNewRole] = useState<"contact" | "lead">("contact");
  const [service, setService] = useState(false);
  const [sales, setSales] = useState(false);
  const [result, setResult] = useState<{ ok?: string; error?: string }>({});
  const [pending, start] = useTransition();

  useEffect(() => {
    addPeopleSetup().then((s) => { setSetup(s); if (!agentId && s.agents[0]) setAgent((a) => a || s.agents[0].id); })
      .catch(() => setLoadError("Couldn't load your CRM. Close this and try again."));
  }, [agentId]);

  const tags = useMemo(() => [...new Set((setup?.people ?? []).flatMap((p) => p.tags))].sort(), [setup]);
  const matching = useMemo(() => {
    const s = q.trim().toLowerCase();
    return (setup?.people ?? []).filter((p) => (!role || p.role === role) && (!tag || p.tags.includes(tag))
      && (!s || `${p.name} ${p.company ?? ""} ${p.phone ?? ""}`.toLowerCase().includes(s)));
  }, [setup, q, role, tag]);
  const fileRows = useMemo(() => rowsToImport(parseCsv(file)), [file]);
  const pasteRows = useMemo(() => parsePasted(pasted), [pasted]);
  const rows = tab === "import" ? fileRows : tab === "paste" ? pasteRows : [];
  const withPhone = rows.filter(callable);
  const preset = Boolean(contactIds?.length);
  const pickedWithPhone = (setup?.people ?? []).filter((p) => picked.has(p.id) && p.phone).length;
  const count = tab === "crm" ? picked.size : withPhone.length;

  if (loadError) return <p className="text-sm text-destructive">{loadError}</p>;
  if (!setup) return <p className="text-sm text-muted-foreground">Loading your CRM…</p>;
  if (!agentId && !setup.agents.length) return <p className="text-sm text-muted-foreground">Make an outbound AI voice agent first (Communications → AI Voice Agents), then add people to it.</p>;

  if (result.ok) {
    return (
      <div className="space-y-4 text-sm">
        <p className="flex items-center gap-2 font-medium"><CheckCircle2 className="size-4 text-emerald-600" /> {result.ok}</p>
        <p className="text-muted-foreground">Before anyone is called, the agent checks each number again: consent, the do-not-call list, texts of STOP, and calling hours in their time zone.</p>
        <div className="flex gap-2"><Button onClick={close}>Done</Button></div>
      </div>
    );
  }

  const toggle = (id: string) => setPicked((s) => { const n = new Set(s); if (n.has(id)) n.delete(id); else n.add(id); return n; });
  const allMatching = matching.length > 0 && matching.every((p) => picked.has(p.id));
  const submit = () => start(async () => {
    setResult({});
    const r = await addAgentPeople(agent, {
      via: tab, consent: { service, sales }, role: newRole,
      ...(tab === "crm" ? { contactIds: [...picked] } : { rows: withPhone }),
    });
    setResult(r);
    if (r.ok) onAdded?.();
  });

  return (
    <div className="space-y-5">
      {!agentId && (
        <div className="space-y-1.5">
          <Label>Add them to</Label>
          <Pick label="Agent" value={agent} onChange={setAgent} options={setup.agents.map((a) => ({ value: a.id, label: a.name }))} />
        </div>
      )}

      {preset ? (
        <p className="flex items-center gap-2 rounded-xl border bg-muted/30 p-3 text-sm">
          <UsersRound className="size-4 text-muted-foreground" />
          <span><span className="font-medium">{picked.size}</span> {picked.size === 1 ? "person" : "people"} picked
            {pickedWithPhone < picked.size && <span className="text-muted-foreground"> ({picked.size - pickedWithPhone} without a phone number are left out)</span>}.</span>
        </p>
      ) : (
        <Tabs value={tab} onValueChange={(v) => setTab(v as typeof tab)}>
          <TabsList className="w-full">
            <TabsTrigger value="crm"><UsersRound /> From the CRM</TabsTrigger>
            <TabsTrigger value="import"><Upload /> Import a file</TabsTrigger>
            <TabsTrigger value="paste"><ClipboardPaste /> Paste</TabsTrigger>
          </TabsList>

          <TabsContent value="crm" className="space-y-3 pt-3">
            <div className="flex flex-wrap gap-2">
              <div className="relative min-w-0 flex-1">
                <Search className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground" />
                <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search names, companies, numbers" className="pl-8" aria-label="Search the CRM" />
              </div>
              {tags.length > 0 && (
                <div className="w-40"><Pick label="Tag" value={tag} onChange={setTag} options={[{ value: "", label: "Any tag" }, ...tags.map((t) => ({ value: t, label: t }))]} /></div>
              )}
            </div>
            <div className="flex flex-wrap gap-1.5" role="radiogroup" aria-label="Who">
              {ROLES.map((r) => (
                <button key={r.id} type="button" role="radio" aria-checked={role === r.id} onClick={() => setRole(r.id)}
                  className={cn("rounded-full border px-3 py-1 text-xs", role === r.id ? "border-foreground bg-foreground text-background" : "hover:bg-muted")}>{r.label}</button>
              ))}
            </div>
            <div className="flex items-center justify-between gap-2 text-sm">
              <label className="flex items-center gap-2">
                <Checkbox checked={allMatching} onCheckedChange={() => setPicked((s) => { const n = new Set(s); matching.forEach((p) => (allMatching ? n.delete(p.id) : n.add(p.id))); return n; })} />
                Select all {matching.length}
              </label>
              <span className="text-muted-foreground">{picked.size} picked</span>
            </div>
            <ul className="max-h-80 divide-y overflow-y-auto rounded-xl border">
              {matching.slice(0, SHOWN).map((p) => (
                <li key={p.id}>
                  <label className={cn("flex cursor-pointer items-center gap-3 px-3 py-2 hover:bg-muted/40", !p.phone && "opacity-60")}>
                    <Checkbox checked={picked.has(p.id)} onCheckedChange={() => toggle(p.id)} aria-label={`Pick ${p.name}`} />
                    <span className="min-w-0 flex-1">
                      <span className="block truncate text-sm">{p.name}</span>
                      <span className="block truncate text-xs text-muted-foreground">{[p.role, p.company].filter(Boolean).join(" · ")}</span>
                    </span>
                    <span className="shrink-0 text-xs text-muted-foreground">{p.phone ? fmtPhone(p.phone) : "No phone"}</span>
                  </label>
                </li>
              ))}
              {matching.length === 0 && <li className="p-4 text-center text-sm text-muted-foreground">Nobody matches.</li>}
            </ul>
            {matching.length > SHOWN && <p className="text-xs text-muted-foreground">Showing {SHOWN} of {matching.length}. Select all picks every match.</p>}
          </TabsContent>

          <TabsContent value="import" className="space-y-3 pt-3">
            <label className="flex cursor-pointer items-center justify-center gap-2 rounded-xl border border-dashed p-6 text-sm text-muted-foreground hover:bg-muted/40">
              <Upload className="size-4" /> Choose a .csv file
              <input type="file" accept=".csv,text/csv" className="sr-only" onChange={async (e) => { const f = e.target.files?.[0]; if (f) setFile(await f.text()); }} />
            </label>
            <p className="text-xs text-muted-foreground">A header row with a phone column. Name, email, company, state and tags are saved too. The state sets their calling hours.</p>
            {file && <RowsFound rows={fileRows} />}
          </TabsContent>

          <TabsContent value="paste" className="space-y-3 pt-3">
            <Textarea rows={7} value={pasted} onChange={(e) => setPasted(e.target.value)} className="font-mono text-xs"
              placeholder={"One person per line, for example:\nDana Ortiz, (602) 555-0101\nSam Lee 480-555-0199"} aria-label="Paste people" />
            {pasted && <RowsFound rows={pasteRows} />}
          </TabsContent>
        </Tabs>
      )}

      {tab !== "crm" && !preset && (
        <div className="space-y-1.5">
          <Label>Save new people as</Label>
          <Pick label="Save new people as" value={newRole} onChange={(v) => setNewRole(v as "contact" | "lead")} options={[{ value: "contact", label: "Contacts" }, { value: "lead", label: "Leads" }]} />
        </div>
      )}

      <fieldset className="space-y-3 rounded-xl border p-3">
        <legend className="px-1 text-sm font-semibold">Consent for this list <span className="font-normal text-muted-foreground">(optional)</span></legend>
        <label className="flex items-start gap-3 text-sm">
          <Checkbox checked={service} onCheckedChange={(v) => setService(Boolean(v))} className="mt-0.5" />
          <span><span className="block font-medium">Service calls</span><span className="text-muted-foreground">{BULK_SERVICE_CONSENT}</span></span>
        </label>
        <label className="flex items-start gap-3 text-sm">
          <Checkbox checked={sales} onCheckedChange={(v) => setSales(Boolean(v))} className="mt-0.5" />
          <span><span className="block font-medium">Sales calls</span><span className="text-muted-foreground">{BULK_SALES_CONSENT}</span></span>
        </label>
        <p className="text-xs text-muted-foreground">
          What you tick is saved with each number, with your name and the date. Reminders and check-ins to your clients can go without it; sales calls (follow-ups, re-engaging) need written consent. Every call says it&apos;s an AI and offers an opt-out.
        </p>
      </fieldset>

      {result.error && <p className="text-sm text-destructive" role="alert">{result.error}</p>}
      <div className="flex justify-end gap-2 border-t pt-4">
        <Button type="button" variant="outline" onClick={close}>Cancel</Button>
        <Button onClick={submit} disabled={pending || !count || !agent}>{pending ? "Adding…" : `Add ${count || ""} ${count === 1 ? "person" : "people"}`.replace("  ", " ")}</Button>
      </div>
    </div>
  );
}

function RowsFound({ rows }: { rows: ImportRow[] }) {
  const ok = rows.filter(callable);
  return (
    <div className="space-y-2 text-sm">
      <p><span className="font-medium">{ok.length}</span> with a phone number{rows.length > ok.length && <span className="text-muted-foreground"> · {rows.length - ok.length} without one are left out</span>}.</p>
      {ok.length > 0 && (
        <ul className="max-h-40 divide-y overflow-y-auto rounded-lg border text-xs">
          {ok.slice(0, 50).map((r, i) => (
            <li key={i} className="flex justify-between gap-3 px-3 py-1.5">
              <span className="truncate">{[r.first_name, r.last_name].filter(Boolean).join(" ") || "No name"}</span>
              <span className="shrink-0 text-muted-foreground">{r.phone}</span>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}
