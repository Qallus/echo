"use client";

import { useEffect, useState, useTransition } from "react";
import Link from "next/link";
import { CheckCircle2, PhoneOutgoing, ShieldAlert } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Label } from "@/components/ui/label";
import { Pick } from "@/components/ui/pick";
import { Sheet, SheetContent, SheetDescription, SheetTitle } from "@/components/ui/sheet";
import { aiCallSetup, callWithAi, checkAiCall, type AiCallSetup } from "@/lib/outbound/call-actions";
import { OUTBOUND_JOBS } from "@/lib/outbound/types";

const fmtPhone = (p: string) => (/^\+1\d{10}$/.test(p) ? `(${p.slice(2, 5)}) ${p.slice(5, 8)}-${p.slice(8)}` : p);
const BASIS: Record<string, string> = {
  consent: "They gave consent", written_consent: "They gave written consent", existing_client: "Existing client (service call)", business_landline: "Business landline",
};

// "Call with AI": pick the number, what the call is for, the script and the
// line; the eligibility check runs before anything is dialed.
export function AiCallSheet({ contactId, name, open, onOpenChange, callTreeHref }: {
  contactId: string; name: string; open: boolean; onOpenChange: (o: boolean) => void; callTreeHref: string;
}) {
  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent className="w-full overflow-y-auto p-5 sm:max-w-md">
        <SheetTitle className="flex items-center gap-2 pt-4 pr-6"><PhoneOutgoing className="size-4" /> Call {name} with AI</SheetTitle>
        <SheetDescription>Your assistant calls now, says it&apos;s an AI and how to opt out, and follows the outbound script you pick.</SheetDescription>
        {/* Mounted only while open, so each opening starts fresh. */}
        {open && <CallForm contactId={contactId} close={() => onOpenChange(false)} callTreeHref={callTreeHref} />}
      </SheetContent>
    </Sheet>
  );
}

function CallForm({ contactId, close, callTreeHref }: { contactId: string; close: () => void; callTreeHref: string }) {
  const [setup, setSetup] = useState<AiCallSetup | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [phone, setPhone] = useState("");
  const [job, setJob] = useState<string>("follow_up");
  const [flowId, setFlowId] = useState("");
  const [lineId, setLineId] = useState("");
  const [result, setResult] = useState<{ key: string; ok?: string; error?: string } | null>(null);
  const key = `${phone}|${job}`;
  const checked = result?.key === key ? result : null;
  const [done, setDone] = useState<string | null>(null);
  const [pending, start] = useTransition();

  useEffect(() => {
    let live = true;
    void aiCallSetup(contactId).then((r) => {
      if (!live) return;
      if ("error" in r) { setError(r.error); return; }
      setSetup(r);
      setPhone((p) => p || r.numbers[0] || "");
      setFlowId((f) => f || r.trees[0]?.id || "");
      setLineId((l) => l || r.lines[0]?.id || "");
    });
    return () => { live = false; };
  }, [contactId]);

  // Re-check whenever the number or the job changes.
  useEffect(() => {
    if (!phone) return;
    let live = true;
    const k = `${phone}|${job}`;
    void checkAiCall(contactId, phone, job).then((r) => { if (live) setResult("error" in r ? { key: k, error: r.error } : { key: k, ok: BASIS[r.basis] ?? r.basis }); });
    return () => { live = false; };
  }, [contactId, phone, job]);

  const ready = Boolean(setup?.allowed && phone && flowId && lineId && checked?.ok);
  const line = setup?.lines.find((l) => l.id === lineId);

  return (
    <>
        {error ? <p className="mt-4 text-sm text-destructive">{error}</p> : !setup ? <p className="mt-4 text-sm text-muted-foreground">Loading…</p> : done ? (
          <div className="mt-6 space-y-3 text-sm">
            <p className="flex items-center gap-2 font-medium"><CheckCircle2 className="size-4 text-emerald-600" /> {done}</p>
            <p className="text-muted-foreground">The recording, transcript, summary and outcome are added to the contact when the call ends.</p>
            <Button variant="outline" onClick={close}>Close</Button>
          </div>
        ) : (
          <div className="mt-5 space-y-4">
            {!setup.allowed && <p className="rounded-lg border border-amber-500/40 bg-amber-500/5 p-3 text-sm">Outbound AI calls are still being tested. They&apos;ll open to everyone soon.</p>}
            <div className="space-y-1.5">
              <Label>Number</Label>
              {setup.numbers.length
                ? <Pick label="Number" value={phone} onChange={setPhone} options={setup.numbers.map((n) => ({ value: n, label: fmtPhone(n) }))} />
                : <p className="text-sm text-muted-foreground">This contact has no phone number.</p>}
            </div>
            <div className="space-y-1.5">
              <Label>What the call is for</Label>
              <Pick label="What the call is for" value={job} onChange={setJob} options={OUTBOUND_JOBS.map((j) => ({ value: j.id, label: j.label }))} />
            </div>
            <div className="space-y-1.5">
              <Label>Script</Label>
              {setup.trees.length
                ? <Pick label="Script" value={flowId} onChange={setFlowId} options={setup.trees.map((t) => ({ value: t.id, label: t.name }))} />
                : <p className="text-sm text-muted-foreground">No published outbound script yet. <Link href={callTreeHref} className="underline underline-offset-4">Make one in Call Tree</Link> (New call tree → Makes calls) and publish it.</p>}
            </div>
            <div className="space-y-1.5">
              <Label>Call from</Label>
              {setup.lines.length
                ? <Pick label="Call from" value={lineId} onChange={setLineId} options={setup.lines.map((l) => ({ value: l.id, label: `${l.label} · ${fmtPhone(l.number)}` }))} />
                : <p className="text-sm text-muted-foreground">You need your own Redial line to call from.</p>}
              {line && <p className="text-xs text-muted-foreground">{line.assistant} makes the call; the caller ID is this line&apos;s number.</p>}
            </div>

            {phone && (
              <div className="rounded-lg border p-3 text-sm" aria-live="polite">
                {!checked ? <span className="text-muted-foreground">Checking whether this number can be called…</span>
                  : checked.ok ? <span className="flex items-center gap-2"><CheckCircle2 className="size-4 text-emerald-600" /> OK to call: {checked.ok}</span>
                  : <span className="flex items-start gap-2"><ShieldAlert className="mt-0.5 size-4 shrink-0 text-destructive" /> Can&apos;t call this number: {checked.error}</span>}
              </div>
            )}

            {checked?.error && <p className="text-xs text-muted-foreground">Add their consent in the Call consent panel if they gave it, or pick another number or job.</p>}
            <div className="flex justify-end gap-2">
              <Button variant="outline" onClick={close}>Cancel</Button>
              <Button disabled={!ready || pending} onClick={() => start(async () => {
                const r = await callWithAi({ contactId, phone, job, flowId, lineId });
                if (r.error) setResult({ key, error: r.error }); else setDone(r.ok ?? "Calling now.");
              })}><PhoneOutgoing /> {pending ? "Calling…" : "Call now"}</Button>
            </div>
          </div>
        )}
    </>
  );
}
