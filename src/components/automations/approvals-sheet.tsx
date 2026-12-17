"use client";

import { useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { Check, ShieldCheck, X } from "lucide-react";
import { Badge } from "@/components/ui/badge";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { Textarea } from "@/components/ui/textarea";
import { decideApproval } from "@/lib/automations/actions";
import type { PendingApproval } from "@/lib/automations/data";

// Approvals waiting on you (or on your team): Approval blocks, and messages
// the AI wrote that need an OK first. You can edit an AI draft before approving.

const when = (iso: string) => new Date(iso).toLocaleString("en-US", { month: "short", day: "numeric", hour: "numeric", minute: "2-digit" });

function Item({ a, onDone }: { a: PendingApproval; onDone: (msg: string) => void }) {
  const [body, setBody] = useState(a.draft?.body ?? "");
  const [subject, setSubject] = useState(a.draft?.subject ?? "");
  const [error, setError] = useState<string | null>(null);
  const [pending, start] = useTransition();
  const decide = (approve: boolean) => start(async () => {
    const edited = a.draft && approve ? { body: body !== a.draft.body ? body : undefined, subject: subject !== a.draft.subject ? subject : undefined } : {};
    const r = await decideApproval(a.id, approve, edited.body, edited.subject);
    if (r.error) { setError(r.error); return; }
    onDone(r.ok ?? "Saved.");
  });
  return (
    <div className="space-y-2 rounded-xl border p-3">
      <div className="flex flex-wrap items-center gap-2">
        <p className="font-medium">{a.automationName}</p>
        {!a.mine && <Badge variant="outline">Asked someone else</Badge>}
        <span className="ml-auto text-xs text-muted-foreground">Until {when(a.expiresAt)}</span>
      </div>
      <p className="text-sm">
        {a.contactId ? <Link href={`/contacts/${a.contactId}`} className="font-medium underline underline-offset-2">{a.contactName}</Link> : <span className="font-medium">{a.contactName}</span>}
        <span className="text-muted-foreground"> · {a.message}</span>
      </p>
      {a.draft && (
        <div className="space-y-2">
          {a.draft.via === "email" && <Input aria-label="Subject" value={subject} onChange={(e) => setSubject(e.target.value)} maxLength={300} />}
          <Textarea aria-label={a.draft.via === "sms" ? "Text message" : "Email"} value={body} onChange={(e) => setBody(e.target.value)} rows={a.draft.via === "sms" ? 4 : 8} maxLength={a.draft.via === "sms" ? 1600 : 20000} />
          <p className="text-xs text-muted-foreground">{a.draft.via === "sms" ? "A text" : "An email"} written by AI. Edit it if you like, then approve to send it.</p>
        </div>
      )}
      {error && <p className="text-sm text-destructive">{error}</p>}
      <div className="flex gap-2">
        <Button size="sm" disabled={pending || (a.draft !== null && !body.trim())} onClick={() => decide(true)}><Check /> {a.draft ? "Approve and send" : "Approve"}</Button>
        <Button size="sm" variant="outline" disabled={pending} onClick={() => decide(false)}><X /> Decline</Button>
      </div>
    </div>
  );
}

export function ApprovalsSheet({ open, onOpenChange, items }: { open: boolean; onOpenChange: (o: boolean) => void; items: PendingApproval[] }) {
  const router = useRouter();
  const [done, setDone] = useState<string[]>([]);
  const [msg, setMsg] = useState<string | null>(null);
  const left = items.filter((a) => !done.includes(a.id));
  return (
    <Sheet open={open} onOpenChange={onOpenChange}>
      <SheetContent className="w-full overflow-y-auto sm:max-w-lg">
        <SheetHeader>
          <SheetTitle className="flex items-center gap-2"><ShieldCheck className="size-4" /> Approvals</SheetTitle>
          <SheetDescription>People wait here until someone approves the next step, or the message the AI wrote for them.</SheetDescription>
        </SheetHeader>
        <div className="space-y-3 px-4 pb-6">
          {msg && <p className="text-sm text-muted-foreground">{msg}</p>}
          {left.length === 0 && <p className="text-sm text-muted-foreground">Nothing waiting for approval.</p>}
          {left.map((a) => <Item key={a.id} a={a} onDone={(m) => { setDone((d) => [...d, a.id]); setMsg(m); router.refresh(); }} />)}
        </div>
      </SheetContent>
    </Sheet>
  );
}
