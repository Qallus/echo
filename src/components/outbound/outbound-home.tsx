"use client";

import Link from "next/link";
import { useMemo, useState, useTransition } from "react";
import { PhoneOff, PhoneOutgoing, Plus, Search, ShieldCheck } from "lucide-react";
import { StatRow, StatTile } from "@/components/admin/crm/crm-kit";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { PhoneInput } from "@/components/ui/phone-input";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import type { ConsentRow, DncRow } from "@/lib/outbound/data";
import { addCallConsent, addDoNotCall, removeDoNotCall, revokeCallConsent } from "@/lib/outbound/consent-actions";
import { CONSENT_PURPOSES, OUTBOUND_JOBS, sourceLabel } from "@/lib/outbound/types";
import { ConsentForm } from "./consent-form";

const fmtPhone = (p: string) => (/^\+1\d{10}$/.test(p) ? `(${p.slice(2, 5)}) ${p.slice(5, 8)}-${p.slice(8)}` : p);
const fmtDate = (iso: string) => new Date(iso).toLocaleDateString(undefined, { month: "short", day: "numeric", year: "numeric" });
const who = (c: { first_name: string; last_name: string | null; company_name?: string | null } | null) =>
  c ? [c.first_name, c.last_name].filter(Boolean).join(" ") || c.company_name || "Contact" : null;

// Outbound: AI calls to your contacts. Campaigns come in the next steps; this
// page already holds who the AI may call (consent) and who it never will.
export function OutboundHome({ base, consents, dnc, readOnly }: { base: string; consents: ConsentRow[]; dnc: DncRow[]; readOnly: boolean }) {
  const [q, setQ] = useState("");
  const [adding, setAdding] = useState<"consent" | "dnc" | null>(null);
  const [dncPhone, setDncPhone] = useState("");
  const [dncReason, setDncReason] = useState("");
  const [showRevoked, setShowRevoked] = useState(false);
  const [msg, setMsg] = useState<{ ok?: string; error?: string }>({});
  const [pending, start] = useTransition();
  const run = (fn: () => Promise<{ ok?: string; error?: string }>, after?: () => void) =>
    start(async () => { const r = await fn(); setMsg(r); if (!r.error) after?.(); });

  const live = consents.filter((c) => !c.revoked_at);
  const match = (s: string) => s.toLowerCase().includes(q.trim().toLowerCase());
  const shown = useMemo(() => consents.filter((c) => (showRevoked || !c.revoked_at)
    && (!q.trim() || match(`${who(c.contact) ?? ""} ${c.phone} ${fmtPhone(c.phone)} ${sourceLabel(c.source)} ${c.evidence}`))),
  // eslint-disable-next-line react-hooks/exhaustive-deps
  [consents, q, showRevoked]);
  const shownDnc = dnc.filter((d) => !q.trim() || match(`${who(d.contact) ?? ""} ${d.phone} ${fmtPhone(d.phone)} ${d.reason ?? ""}`));
  const contactHref = (id: string) => `${base}/contacts/${id}`;

  return (
    <div className="space-y-4">
      <StatRow>
        <StatTile label="Numbers with consent" value={new Set(live.map((c) => c.phone)).size} accent />
        <StatTile label="Business landlines" value={new Set(live.filter((c) => c.source === "business_landline").map((c) => c.phone)).size} />
        <StatTile label="Do not call" value={dnc.length} />
        <StatTile label="Campaigns" value={0} hint="Coming next" />
      </StatRow>

      {(msg.ok || msg.error) && <p className={msg.error ? "text-sm text-destructive" : "text-sm text-muted-foreground"}>{msg.error ?? msg.ok}</p>}

      <Tabs defaultValue="consent">
        <TabsList>
          <TabsTrigger value="campaigns"><PhoneOutgoing /> Campaigns</TabsTrigger>
          <TabsTrigger value="consent"><ShieldCheck /> Consent</TabsTrigger>
          <TabsTrigger value="dnc"><PhoneOff /> Do not call</TabsTrigger>
        </TabsList>

        <TabsContent value="campaigns" className="space-y-3 pt-2">
          <div className="rounded-xl border bg-card p-6">
            <h2 className="font-semibold">AI call campaigns are on the way</h2>
            <p className="mt-1 max-w-2xl text-sm text-muted-foreground">
              Pick a job, choose who to call, and your assistant makes the calls in your voice settings, books meetings and logs every call to the contact.
              It only calls numbers with consent, existing clients (service calls) or business landlines, says it&apos;s an AI, and stops calling anyone who asks.
            </p>
            <ul className="mt-4 grid gap-2 sm:grid-cols-2">
              {OUTBOUND_JOBS.map((j) => (
                <li key={j.id} className="rounded-lg border p-3 text-sm"><p className="font-medium">{j.label}</p><p className="text-muted-foreground">{j.detail}</p></li>
              ))}
            </ul>
          </div>
        </TabsContent>

        <TabsContent value="consent" className="space-y-3 pt-2">
          <div className="flex flex-wrap items-center gap-2">
            <div className="relative w-full sm:w-72">
              <Search className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground" />
              <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search consent" className="pl-8" aria-label="Search consent" />
            </div>
            <label className="flex items-center gap-1.5 text-sm text-muted-foreground">
              <input type="checkbox" checked={showRevoked} onChange={(e) => setShowRevoked(e.target.checked)} /> Show revoked
            </label>
            {!readOnly && <Button size="sm" className="ml-auto" onClick={() => setAdding("consent")}><Plus /> Add consent</Button>}
          </div>
          {adding === "consent" && (
            <div className="max-w-xl">
              <ConsentForm askPhone busy={pending} onCancel={() => setAdding(null)}
                onSave={(d) => run(() => addCallConsent(null, d), () => setAdding(null))} />
            </div>
          )}
          <p className="text-xs text-muted-foreground">
            Tip: on Contacts, select people and use <b>Call consent (before Redial)</b> or <b>Mark business landline</b> to add many at once.
            Bookings and the website form add consent by themselves.
          </p>
          <div className="overflow-x-auto rounded-xl border bg-card">
            <table className="w-full text-sm">
              <thead className="border-b text-left text-xs text-muted-foreground uppercase">
                <tr><th className="px-3 py-2">Number</th><th className="px-3 py-2">Contact</th><th className="px-3 py-2">From</th><th className="px-3 py-2">Covers</th><th className="px-3 py-2">Note</th><th className="px-3 py-2">Added</th><th /></tr>
              </thead>
              <tbody>
                {shown.map((c) => (
                  <tr key={c.id} className="border-b last:border-0 align-top">
                    <td className="px-3 py-2 tabular-nums whitespace-nowrap">{fmtPhone(c.phone)}</td>
                    <td className="px-3 py-2">{c.contact ? <Link className="hover:underline" href={contactHref(c.contact.id)}>{who(c.contact)}</Link> : <span className="text-muted-foreground">—</span>}</td>
                    <td className="px-3 py-2 whitespace-nowrap">{sourceLabel(c.source)}</td>
                    <td className="px-3 py-2">{c.source === "business_landline" ? "Any job (landline)" : `${c.kind === "written" ? "Written" : "Verbal"} · ${CONSENT_PURPOSES.find((p) => p.id === c.purpose)?.label}`}</td>
                    <td className="max-w-sm px-3 py-2 text-muted-foreground"><span className="line-clamp-2" title={c.evidence}>{c.evidence}</span></td>
                    <td className="px-3 py-2 whitespace-nowrap text-muted-foreground">{fmtDate(c.captured_at)}</td>
                    <td className="px-3 py-2 text-right whitespace-nowrap">
                      {c.revoked_at ? <Badge variant="outline">Revoked {fmtDate(c.revoked_at)}</Badge>
                        : !readOnly && <Button variant="link" size="sm" className="h-auto p-0" disabled={pending}
                            onClick={() => confirm("Revoke this consent? The record is kept, marked revoked.") && run(() => revokeCallConsent(c.id))}>Revoke</Button>}
                    </td>
                  </tr>
                ))}
                {!shown.length && <tr><td colSpan={7} className="px-3 py-8 text-center text-muted-foreground">No consent saved yet.</td></tr>}
              </tbody>
            </table>
          </div>
        </TabsContent>

        <TabsContent value="dnc" className="space-y-3 pt-2">
          <div className="flex flex-wrap items-center gap-2">
            <div className="relative w-full sm:w-72">
              <Search className="pointer-events-none absolute top-1/2 left-2.5 size-4 -translate-y-1/2 text-muted-foreground" />
              <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search numbers" className="pl-8" aria-label="Search numbers" />
            </div>
            {!readOnly && <Button size="sm" variant="outline" className="ml-auto" onClick={() => setAdding("dnc")}><Plus /> Add number</Button>}
          </div>
          {adding === "dnc" && (
            <form className="flex max-w-xl flex-wrap items-end gap-2 rounded-lg border bg-muted/30 p-3"
              onSubmit={(e) => { e.preventDefault(); run(() => addDoNotCall(dncPhone, null, dncReason), () => { setAdding(null); setDncPhone(""); setDncReason(""); }); }}>
              <div className="min-w-44 flex-1"><PhoneInput value={dncPhone} onChange={setDncPhone} aria-label="Phone number" /></div>
              <Input className="min-w-44 flex-1" value={dncReason} onChange={(e) => setDncReason(e.target.value)} placeholder="Reason (optional)" maxLength={500} />
              <Button type="button" variant="ghost" size="sm" onClick={() => setAdding(null)}>Cancel</Button>
              <Button type="submit" size="sm" disabled={pending || !dncPhone}>Add</Button>
            </form>
          )}
          <p className="text-xs text-muted-foreground">The AI never calls these numbers. Anyone who asks on a call, or texts STOP, is blocked automatically.</p>
          <div className="overflow-x-auto rounded-xl border bg-card">
            <table className="w-full text-sm">
              <thead className="border-b text-left text-xs text-muted-foreground uppercase">
                <tr><th className="px-3 py-2">Number</th><th className="px-3 py-2">Contact</th><th className="px-3 py-2">Reason</th><th className="px-3 py-2">Added</th><th /></tr>
              </thead>
              <tbody>
                {shownDnc.map((d) => (
                  <tr key={d.id} className="border-b last:border-0">
                    <td className="px-3 py-2 tabular-nums whitespace-nowrap">{fmtPhone(d.phone)}</td>
                    <td className="px-3 py-2">{d.contact ? <Link className="hover:underline" href={contactHref(d.contact.id)}>{who(d.contact)}</Link> : <span className="text-muted-foreground">—</span>}</td>
                    <td className="px-3 py-2 text-muted-foreground">{d.reason ?? (d.source === "spoken_on_call" ? "Asked on a call" : d.source === "text_stop" ? "Texted STOP" : "—")}</td>
                    <td className="px-3 py-2 whitespace-nowrap text-muted-foreground">{fmtDate(d.created_at)}</td>
                    <td className="px-3 py-2 text-right">{!readOnly && <Button variant="link" size="sm" className="h-auto p-0" disabled={pending}
                      onClick={() => confirm(`Allow AI calls to ${fmtPhone(d.phone)} again?`) && run(() => removeDoNotCall(d.id))}>Remove</Button>}</td>
                  </tr>
                ))}
                {!shownDnc.length && <tr><td colSpan={5} className="px-3 py-8 text-center text-muted-foreground">No numbers on the do-not-call list.</td></tr>}
              </tbody>
            </table>
          </div>
        </TabsContent>
      </Tabs>
    </div>
  );
}
