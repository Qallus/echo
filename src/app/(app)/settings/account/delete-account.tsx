"use client";

import { useState, useTransition } from "react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Textarea } from "@/components/ui/textarea";
import { LocalDate } from "@/components/local-date";
import { cancelAccountDeletion, requestAccountDeletion, type DeletionRequest } from "@/lib/account-deletion";

// Settings -> Account -> Delete account. Typing DELETE confirms; staff finish
// the deletion within 30 days and it can be cancelled until then.
export function DeleteAccount({ request }: { request: DeletionRequest }) {
  const [confirmText, setConfirmText] = useState("");
  const [reason, setReason] = useState("");
  const [msg, setMsg] = useState<{ ok?: string; error?: string }>({});
  const [pending, start] = useTransition();
  const open = request && !request.cancelled_at;

  if (open) {
    return (
      <div className="space-y-3">
        <p className="text-sm">You asked to delete your account on <LocalDate iso={request.requested_at} />. We&apos;ll finish within 30 days and email you when it&apos;s done.</p>
        <Button variant="outline" disabled={pending} onClick={() => start(async () => { setConfirmText(""); setMsg(await cancelAccountDeletion()); })}>{pending ? "Cancelling…" : "Cancel the request"}</Button>
        {(msg.ok || msg.error) && <p role="status" className={msg.error ? "text-sm text-destructive" : "text-sm text-muted-foreground"}>{msg.error ?? msg.ok}</p>}
      </div>
    );
  }
  return (
    <div className="space-y-4">
      <ul className="list-disc space-y-1 pl-5 text-sm text-muted-foreground">
        <li>Your profile, sign-in, Personal workspace and its recordings, transcripts and summaries are deleted.</li>
        <li>Your Redial lines, calls, voicemail, screening rules and connected accounts are deleted.</li>
        <li>Business workspaces you share with others stay with them. If you own one, transfer it first on the Team page.</li>
        <li>Cancel any paid plan first under Billing. We keep billing records as tax law requires.</li>
      </ul>
      <div className="space-y-1.5">
        <Label htmlFor="delete-reason">Why are you leaving? (optional)</Label>
        <Textarea id="delete-reason" rows={2} maxLength={1000} value={reason} onChange={(e) => setReason(e.target.value)} />
      </div>
      <div className="space-y-1.5">
        <Label htmlFor="delete-confirm">Type DELETE to confirm</Label>
        <Input id="delete-confirm" value={confirmText} autoComplete="off" onChange={(e) => setConfirmText(e.target.value)} className="max-w-48" />
      </div>
      <Button variant="destructive" disabled={pending || confirmText.trim() !== "DELETE"} onClick={() => start(async () => setMsg(await requestAccountDeletion(reason)))}>
        {pending ? "Sending…" : "Delete my account"}
      </Button>
      {(msg.ok || msg.error) && <p role="status" className={msg.error ? "text-sm text-destructive" : "text-sm text-muted-foreground"}>{msg.error ?? msg.ok}</p>}
    </div>
  );
}
