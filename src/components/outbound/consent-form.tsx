"use client";

import { useState } from "react";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Pick } from "@/components/ui/pick";
import { PhoneInput } from "@/components/ui/phone-input";
import { Textarea } from "@/components/ui/textarea";
import { CONSENT_KINDS, CONSENT_PURPOSES, MANUAL_SOURCES } from "@/lib/outbound/types";

export type ConsentDraft = { phone: string; kind: string; purpose: string; source: string; evidence: string };

// Add consent by hand: where it came from, how they agreed, which calls, and
// a note that's kept as the evidence. Used on a contact and on the Consents list.
export function ConsentForm({ phones, askPhone = false, busy, onSave, onCancel }: {
  phones?: { value: string; label: string }[]; askPhone?: boolean; busy?: boolean;
  onSave: (d: ConsentDraft) => void; onCancel: () => void;
}) {
  const [d, setD] = useState<ConsentDraft>({ phone: phones?.[0]?.value ?? "", kind: "written", purpose: "both", source: "prior_consent", evidence: "" });
  const set = (k: keyof ConsentDraft) => (v: string) => setD((x) => ({ ...x, [k]: v }));
  const landline = d.source === "business_landline";
  const hint = MANUAL_SOURCES.find((s) => s.id === d.source)?.hint;

  return (
    <form className="space-y-3 rounded-lg border bg-muted/30 p-3" onSubmit={(e) => { e.preventDefault(); onSave(landline ? { ...d, kind: "written", purpose: "both" } : d); }}>
      {askPhone
        ? <div className="space-y-1.5"><Label htmlFor="consent-phone">Phone number</Label><PhoneInput id="consent-phone" value={d.phone} onChange={set("phone")} /></div>
        : phones && phones.length > 1 && <div className="space-y-1.5"><Label>Number</Label><Pick label="Number" value={d.phone} onChange={set("phone")} options={phones} /></div>}
      <div className="space-y-1.5"><Label>Where it came from</Label><Pick label="Where it came from" value={d.source} onChange={set("source")} options={MANUAL_SOURCES.map((s) => ({ value: s.id, label: s.label }))} /></div>
      {!landline && (
        <div className="grid gap-3 sm:grid-cols-2">
          <div className="space-y-1.5"><Label>How they agreed</Label><Pick label="How they agreed" value={d.kind} onChange={set("kind")} options={CONSENT_KINDS.map((k) => ({ value: k.id, label: k.label }))} /></div>
          <div className="space-y-1.5"><Label>Which calls</Label><Pick label="Which calls" value={d.purpose} onChange={set("purpose")} options={CONSENT_PURPOSES.map((p) => ({ value: p.id, label: p.label }))} /></div>
        </div>
      )}
      <div className="space-y-1.5">
        <Label htmlFor="consent-note">Note (kept as the record)</Label>
        <Textarea id="consent-note" rows={3} maxLength={2000} required value={d.evidence} onChange={(e) => set("evidence")(e.target.value)} placeholder={hint} />
        <p className="text-xs text-muted-foreground">
          {landline
            ? "The AI may call a business landline for any job. If a carrier check shows it's a mobile, it won't."
            : d.kind === "written" ? "Written consent covers sales calls (follow-ups, re-engaging leads)." : "Verbal consent covers service calls only (reminders, check-ins)."}
          {" "}You&apos;re confirming this is true; it&apos;s saved with your name.
        </p>
      </div>
      <div className="flex justify-end gap-2">
        <Button type="button" variant="ghost" size="sm" onClick={onCancel}>Cancel</Button>
        <Button type="submit" size="sm" disabled={busy || d.evidence.trim().length < 3 || (askPhone && !d.phone)}>Save consent</Button>
      </div>
    </form>
  );
}
