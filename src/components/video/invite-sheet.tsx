"use client";

import { useState, useTransition } from "react";
import { Check, Copy, Link2, Mail, MessageSquareText, Phone, Send, UserPlus } from "lucide-react";
import { Button } from "@/components/ui/button";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Pick } from "@/components/ui/pick";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { inviteToMeeting } from "@/lib/video/invite-actions";
import { prettyPhone } from "@/lib/video/text-invite";
import { asEmails, asTexts, PeoplePicker, type Picked } from "./people-picker";

// Invite people to a meeting: text them their own link from one of your
// Redial lines, email it, or copy the shared link and dial-in. Used in the
// meeting header; InviteFields is also used when scheduling.

export type TextLine = { id: string; label: string; number: string };
export type Sent = { emailed: number; texted: number; skipped: string[] };

export function InviteFields({ lines, texts, setTexts, emails, setEmails, lineId, setLineId, later }: {
  lines: TextLine[]; texts: Picked[]; setTexts: (v: Picked[]) => void; emails: Picked[]; setEmails: (v: Picked[]) => void;
  lineId: string; setLineId: (v: string) => void; later?: boolean;
}) {
  return (
    <div className="space-y-4">
      <section className="space-y-2 rounded-xl border p-3">
        <div className="flex items-center gap-2">
          <span className="grid size-7 place-items-center rounded-lg bg-primary/10 text-primary"><MessageSquareText className="size-4" /></span>
          <Label htmlFor="inv-texts" className="text-sm font-semibold">Send a text invitation</Label>
        </div>
        {lines.length ? <>
          <PeoplePicker id="inv-texts" mode="phone" value={texts} onChange={setTexts} max={20 - emails.length} />
          <div className="flex items-center gap-2 text-xs text-muted-foreground">
            <span className="shrink-0">From</span>
            {lines.length > 1
              ? <Pick size="sm" label="Text from" value={lineId} onChange={setLineId} options={lines.map((l) => ({ value: l.id, label: `${l.label} · ${prettyPhone(l.number)}` }))} />
              : <span className="font-medium text-foreground">{lines[0].label} · {prettyPhone(lines[0].number)}</span>}
          </div>
          <p className="text-xs text-muted-foreground">Each person gets their own link{later ? " with the date and time" : ""}. People who replied STOP to your texts are skipped.</p>
        </> : <p className="text-sm text-muted-foreground">Texting invites needs a Redial line you can text from. Send them by email, or copy the link.</p>}
      </section>

      <section className="space-y-2 rounded-xl border p-3">
        <div className="flex items-center gap-2">
          <span className="grid size-7 place-items-center rounded-lg bg-primary/10 text-primary"><Mail className="size-4" /></span>
          <Label htmlFor="inv-emails" className="text-sm font-semibold">Send an email invitation</Label>
        </div>
        <PeoplePicker id="inv-emails" mode="email" value={emails} onChange={setEmails} max={20 - texts.length} />
        <p className="text-xs text-muted-foreground">Each person gets their own link{later ? " and a calendar file" : ""}.</p>
      </section>
    </div>
  );
}

export function SentNote({ sent }: { sent: Sent }) {
  const parts = [sent.texted && `${sent.texted} ${sent.texted === 1 ? "text" : "texts"}`, sent.emailed && `${sent.emailed} ${sent.emailed === 1 ? "email" : "emails"}`].filter(Boolean);
  return (
    <div className="space-y-1 rounded-lg bg-muted/60 p-3 text-sm">
      <p className="flex items-center gap-2 font-medium">{parts.length ? <><Check className="size-4 text-emerald-600" /> Sent {parts.join(" and ")}.</> : "Nothing was sent."}</p>
      {sent.skipped.length > 0 && <ul className="list-disc space-y-0.5 pl-5 text-xs text-muted-foreground">{sent.skipped.map((s) => <li key={s}>{s}</li>)}</ul>}
    </div>
  );
}

function CopyRow({ label, text, value, icon: Icon }: { label: string; text: string; value: string; icon: typeof Link2 }) {
  const [copied, setCopied] = useState(false);
  return (
    <div className="space-y-1.5">
      <Label className="flex items-center gap-1.5 text-xs text-muted-foreground"><Icon className="size-3.5" />{label}</Label>
      <div className="flex gap-2">
        <Input readOnly value={value} className="font-mono text-xs" onFocus={(e) => e.currentTarget.select()} />
        <Button size="sm" variant="outline" onClick={() => { void navigator.clipboard.writeText(text); setCopied(true); setTimeout(() => setCopied(false), 2000); }}>
          {copied ? <Check /> : <Copy />} {copied ? "Copied" : "Copy"}
        </Button>
      </div>
    </div>
  );
}

export function InviteButton({ meetingId, joinCode, dialIn, lines, canInvite }: {
  meetingId: string; joinCode: string; dialIn: { number: string; pin: string } | null; lines: TextLine[]; canInvite: boolean;
}) {
  const [open, setOpen] = useState(false);
  const [texts, setTexts] = useState<Picked[]>([]);
  const [emails, setEmails] = useState<Picked[]>([]);
  const [lineId, setLineId] = useState(lines[0]?.id ?? "");
  const [error, setError] = useState<string | null>(null);
  const [sent, setSent] = useState<Sent | null>(null);
  const [pending, start] = useTransition();
  const count = texts.length + emails.length;
  const link = typeof window === "undefined" ? `/m/${joinCode}` : `${location.origin}/m/${joinCode}`;

  function send() {
    setError(null);
    start(async () => {
      const r = await inviteToMeeting(meetingId, { texts: asTexts(texts), emails: asEmails(emails), lineId, timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone });
      if (!r.ok) { setError(r.error); return; }
      setSent(r.data); setTexts([]); setEmails([]);
    });
  }

  return (
    <>
      <Button size="sm" className="rounded-full" onClick={() => { setSent(null); setError(null); setOpen(true); }}><UserPlus /> Invite</Button>
      <Sheet open={open} onOpenChange={setOpen}>
        <SheetContent className="w-full overflow-y-auto p-5 sm:max-w-md">
          <SheetHeader className="p-0">
            <SheetTitle>Invite people</SheetTitle>
            <SheetDescription>{canInvite ? "Everyone you invite gets their own link and goes straight in. No app or account needed." : "Share the link. People using it wait until the host lets them in."}</SheetDescription>
          </SheetHeader>

          {canInvite && <>
            <InviteFields lines={lines} texts={texts} setTexts={setTexts} emails={emails} setEmails={setEmails} lineId={lineId} setLineId={setLineId} />
            {error && <p className="text-sm text-destructive">{error}</p>}
            {sent && <SentNote sent={sent} />}
            <Button disabled={pending || !count} onClick={send}><Send /> {pending ? "Sending…" : count ? `Send ${count} ${count === 1 ? "invitation" : "invitations"}` : "Send invitations"}</Button>
          </>}

          <div className="space-y-3 border-t pt-4">
            <CopyRow label="Shared link (opens the waiting room)" icon={Link2} value={link} text={link} />
            {dialIn && <CopyRow label="Join by phone" icon={Phone} value={`${dialIn.number} · PIN ${dialIn.pin}#`} text={`Join by phone: call ${dialIn.number} and enter PIN ${dialIn.pin} then #`} />}
          </div>
        </SheetContent>
      </Sheet>
    </>
  );
}
