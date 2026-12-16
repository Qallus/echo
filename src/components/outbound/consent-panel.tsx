"use client";

import { useState, useTransition } from "react";
import { PhoneOff, PhoneOutgoing, Plus, ShieldCheck } from "lucide-react";
import { Panel } from "@/components/admin/crm/crm-kit";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { addCallConsent, addDoNotCall, removeDoNotCall, revokeCallConsent } from "@/lib/outbound/consent-actions";
import { CONSENT_PURPOSES, sourceLabel, type CallConsent, type DoNotCall } from "@/lib/outbound/types";
import { AiCallSheet } from "./ai-call-sheet";
import { ConsentForm } from "./consent-form";

const fmtPhone = (p: string) => (/^\+1\d{10}$/.test(p) ? `(${p.slice(2, 5)}) ${p.slice(5, 8)}-${p.slice(8)}` : p);
const fmtDate = (iso: string) => new Date(iso).toLocaleDateString(undefined, { month: "short", day: "numeric", year: "numeric" });

// A contact's call consent, number by number: what they agreed to, how, and
// whether the AI may call them at all (do not call).
export function ConsentPanel({ contactId, name = "this contact", numbers, consents, dnc, readOnly }: {
  contactId: string; name?: string; numbers: { phone: string; label: string }[]; consents: CallConsent[]; dnc: DoNotCall[]; readOnly: boolean;
}) {
  const [adding, setAdding] = useState(false);
  const [calling, setCalling] = useState(false);
  const [msg, setMsg] = useState<{ ok?: string; error?: string }>({});
  const [pending, start] = useTransition();
  const run = (fn: () => Promise<{ ok?: string; error?: string }>) => start(async () => setMsg(await fn()));
  const live = consents.filter((c) => !c.revoked_at);
  const revoked = consents.filter((c) => c.revoked_at);

  return (
    <Panel title="Call consent" action={!readOnly && numbers.length > 0 && !adding
      ? <Button variant="ghost" size="sm" onClick={() => setAdding(true)}><Plus /> Add</Button> : undefined}>
      <div className="space-y-3 text-sm">
        {!numbers.length && <p className="text-muted-foreground">Add a phone number first.</p>}
        {!readOnly && numbers.length > 0 && (
          <Button size="sm" variant="outline" className="w-full" onClick={() => setCalling(true)}><PhoneOutgoing /> Call with AI</Button>
        )}
        {numbers.map((n) => {
          const blocked = dnc.find((d) => d.phone === n.phone);
          const mine = live.filter((c) => c.phone === n.phone);
          return (
            <div key={n.phone} className="space-y-1.5 border-b pb-3 last:border-0 last:pb-0">
              <div className="flex flex-wrap items-center gap-2">
                <span className="font-medium tabular-nums">{fmtPhone(n.phone)}</span>
                <span className="text-xs text-muted-foreground">{n.label}</span>
                {blocked
                  ? <Badge variant="destructive" className="gap-1"><PhoneOff className="size-3" /> Do not call</Badge>
                  : mine.length ? <Badge className="gap-1"><ShieldCheck className="size-3" /> Consent</Badge>
                  : <Badge variant="outline">No consent</Badge>}
                {!readOnly && (blocked
                  ? <Button variant="link" size="sm" className="ml-auto h-auto p-0" disabled={pending} onClick={() => run(() => removeDoNotCall(blocked.id))}>Allow calls</Button>
                  : <Button variant="link" size="sm" className="ml-auto h-auto p-0 text-destructive" disabled={pending}
                      onClick={() => confirm(`The AI will never call ${fmtPhone(n.phone)}. Continue?`) && run(() => addDoNotCall(n.phone, contactId, "Added on the contact"))}>Do not call</Button>)}
              </div>
              {mine.map((c) => (
                <div key={c.id} className="rounded-md bg-muted/40 px-2.5 py-2">
                  <div className="flex flex-wrap items-center gap-x-2 text-xs">
                    <span className="font-medium">{sourceLabel(c.source)}</span>
                    <span className="text-muted-foreground">· {c.kind === "written" ? "Written" : "Verbal"} · {CONSENT_PURPOSES.find((p) => p.id === c.purpose)?.label} · {fmtDate(c.captured_at)}</span>
                    {!readOnly && <Button variant="link" size="sm" className="ml-auto h-auto p-0 text-xs" disabled={pending}
                      onClick={() => confirm("Revoke this consent? The record is kept, marked revoked.") && run(() => revokeCallConsent(c.id))}>Revoke</Button>}
                  </div>
                  <p className="mt-1 text-xs whitespace-pre-wrap text-muted-foreground">{c.evidence}</p>
                </div>
              ))}
            </div>
          );
        })}
        {adding && (
          <ConsentForm busy={pending} phones={numbers.map((n) => ({ value: n.phone, label: `${fmtPhone(n.phone)} · ${n.label}` }))}
            onCancel={() => setAdding(false)}
            onSave={(d) => start(async () => { const res = await addCallConsent(contactId, d); setMsg(res); if (!res.error) setAdding(false); })} />
        )}
        {revoked.length > 0 && (
          <details className="text-xs text-muted-foreground">
            <summary className="cursor-pointer">Revoked ({revoked.length})</summary>
            {revoked.map((c) => <p key={c.id} className="mt-1">{fmtPhone(c.phone)} · {sourceLabel(c.source)} · revoked {fmtDate(c.revoked_at!)}</p>)}
          </details>
        )}
        {(msg.ok || msg.error) && <p className={msg.error ? "text-destructive" : "text-muted-foreground"}>{msg.error ?? msg.ok}</p>}
        {!readOnly && <AiCallSheet contactId={contactId} name={name} open={calling} onOpenChange={setCalling} callTreeHref="/call-tree" />}
        <p className="text-xs text-muted-foreground">Redial&apos;s AI only calls numbers with consent, existing clients (service calls), or business landlines, and always says it&apos;s an AI.</p>
      </div>
    </Panel>
  );
}
