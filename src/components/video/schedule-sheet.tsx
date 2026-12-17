"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { CalendarPlus, Check, Copy, Video } from "lucide-react";
import { Button } from "@/components/ui/button";
import { DatePicker } from "@/components/ui/date-picker";
import { Input } from "@/components/ui/input";
import { Label } from "@/components/ui/label";
import { Sheet, SheetContent, SheetDescription, SheetHeader, SheetTitle } from "@/components/ui/sheet";
import { Switch } from "@/components/ui/switch";
import { TimePicker } from "@/components/ui/time-picker";
import { scheduleMeeting, type Scheduled } from "@/lib/video/actions";
import { inviteLines } from "@/lib/video/invite-actions";
import { toPhone, prettyPhone } from "@/lib/video/text-invite";
import { InviteFields, SentNote, type TextLine } from "./invite-sheet";
import { asEmails, asTexts, type Picked } from "./people-picker";
import { cn } from "@/lib/utils";

// Start a meeting now or schedule it: when, how long, who to invite. Invited
// guests get their own link by text or email (with a calendar file when it's
// later) and skip the waiting room. From a contact or deal it opens filled
// in (by text when they have a number and you have a line), and the meeting
// is linked to that record.

export type MeetingPreset = { title?: string; guests?: string; phone?: string | null; name?: string | null; contactId?: string | null; dealId?: string | null };

const LENGTHS = [15, 30, 45, 60, 90];
const pad = (n: number) => String(n).padStart(2, "0");

// The next half hour, at least 15 minutes out, in this browser's time.
function nextSlot() {
  const d = new Date(Date.now() + 15 * 60_000);
  d.setMinutes(d.getMinutes() < 30 ? 30 : 60, 0, 0);
  return { date: `${d.getFullYear()}-${pad(d.getMonth() + 1)}-${pad(d.getDate())}`, time: `${pad(d.getHours())}:${pad(d.getMinutes())}` };
}


export function ScheduleButton({ preset, label = "Schedule", startNow = false, variant = "outline" }: {
  preset?: MeetingPreset; label?: string; startNow?: boolean; variant?: "outline" | "default";
}) {
  const router = useRouter();
  const [open, setOpen] = useState(false);
  const [now, setNow] = useState(startNow);
  const [title, setTitle] = useState("");
  const [slot, setSlot] = useState(nextSlot);
  const [minutes, setMinutes] = useState(30);
  const [lines, setLines] = useState<TextLine[] | null>(null);
  const [texts, setTexts] = useState<Picked[]>([]);
  const [emails, setEmails] = useState<Picked[]>([]);
  const [lineId, setLineId] = useState("");
  const [lobby, setLobby] = useState(true);
  const [calendar, setCalendar] = useState(true);
  const [error, setError] = useState<string | null>(null);
  const [done, setDone] = useState<Scheduled | null>(null);
  const [copied, setCopied] = useState(false);
  const [pending, start] = useTransition();

  // Who it was opened for: by text when they have a number and you have a line, else by email.
  function prefill(l: TextLine[]) {
    const phone = toPhone(preset?.phone ?? "");
    const email = preset?.guests?.trim().toLowerCase();
    const who = { contactId: preset?.contactId ?? null, name: preset?.name ?? null };
    setTexts(phone && l.length ? [{ key: phone, label: preset?.name || prettyPhone(phone), phone, ...who }] : []);
    setEmails(!(phone && l.length) && email ? [{ key: email, label: preset?.name || email, email, ...who }] : []);
  }

  function openSheet() {
    setNow(startNow); setTitle(preset?.title ?? ""); setSlot(nextSlot()); setMinutes(30); setLobby(true); setCalendar(true); setError(null); setDone(null); setCopied(false);
    setOpen(true);
    if (lines) { prefill(lines); return; }
    setTexts([]); setEmails([]);
    // The lines they can text from, once per page.
    void inviteLines().then((l) => { setLines(l); setLineId((id) => id || l[0]?.id || ""); prefill(l); }).catch(() => setLines([]));
  }
  const count = texts.length + emails.length;

  function submit() {
    setError(null);
    const startsAt = new Date(`${slot.date}T${slot.time}:00`); // this browser's time zone
    if (Number.isNaN(startsAt.getTime())) { setError("Pick a date and time."); return; }
    start(async () => {
      const r = await scheduleMeeting({
        title, startsAt: startsAt.toISOString(), minutes, lobby, addToCalendar: calendar, now,
        emails: asEmails(emails), texts: asTexts(texts), lineId: lineId || null, timeZone: Intl.DateTimeFormat().resolvedOptions().timeZone,
        contactId: preset?.contactId ?? null, dealId: preset?.dealId ?? null,
      });
      if (!r.ok) { setError(r.error); return; }
      if (now && !r.data.skipped.length) { router.push(`/video/${r.data.id}`); return; }
      setDone(r.data);
      router.refresh();
    });
  }

  return (
    <>
      <Button size="sm" variant={variant} onClick={openSheet}>{startNow ? <Video /> : <CalendarPlus />} {label}</Button>
      <Sheet open={open} onOpenChange={setOpen}>
        <SheetContent className="w-full overflow-y-auto p-5 sm:max-w-md">
          <SheetHeader className="p-0">
            <SheetTitle>{done ? (now ? "Meeting started" : "Meeting scheduled") : now ? "Start a video call" : "Schedule a meeting"}</SheetTitle>
            <SheetDescription>{done ? "Here's the link for anyone else you want to bring." : "Guests join from their browser. No app or account needed."}</SheetDescription>
          </SheetHeader>

          {done ? (
            <div className="space-y-4">
              <SentNote sent={done} />
              {calendar && !now && <p className="text-sm text-muted-foreground">It&apos;s on your calendar.</p>}
              <div className="space-y-1.5">
                <Label>Guest link (opens the waiting room)</Label>
                <div className="flex gap-2">
                  <Input readOnly value={done.link} className="font-mono text-xs" />
                  <Button size="sm" variant="outline" onClick={() => { void navigator.clipboard.writeText(done.link); setCopied(true); }}>{copied ? <Check /> : <Copy />} {copied ? "Copied" : "Copy"}</Button>
                </div>
              </div>
              <div className="flex gap-2">
                <Button size="sm" onClick={() => router.push(`/video/${done.id}`)}>Open meeting</Button>
                <Button size="sm" variant="ghost" onClick={() => setOpen(false)}>Done</Button>
              </div>
            </div>
          ) : (
            <div className="space-y-4">
              <div className="grid grid-cols-2 gap-1 rounded-lg bg-muted p-1 text-sm">
                {[{ v: true, l: "Now" }, { v: false, l: "Later" }].map((o) => (
                  <button key={o.l} type="button" onClick={() => setNow(o.v)} className={cn("rounded-md py-1.5 font-medium", now === o.v ? "bg-background shadow-sm" : "text-muted-foreground")}>{o.l}</button>
                ))}
              </div>
              <div className="space-y-1.5">
                <Label htmlFor="vm-title">Title</Label>
                <Input id="vm-title" value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Video call" maxLength={200} />
              </div>
              {!now && <>
              <div className="grid grid-cols-2 gap-3">
                <div className="space-y-1.5">
                  <Label htmlFor="vm-date">Date</Label>
                  <DatePicker id="vm-date" value={slot.date} onChange={(date) => setSlot({ ...slot, date })} />
                </div>
                <div className="space-y-1.5">
                  <Label htmlFor="vm-time">Time</Label>
                  <TimePicker id="vm-time" value={slot.time} onChange={(time) => setSlot({ ...slot, time })} step={15} />
                </div>
              </div>
              <div className="space-y-1.5">
                <Label>Length</Label>
                <div className="flex flex-wrap gap-1.5">
                  {LENGTHS.map((m) => (
                    <button key={m} type="button" onClick={() => setMinutes(m)}
                      className={cn("rounded-md border px-3 py-1 text-sm", minutes === m ? "border-primary bg-primary text-primary-foreground" : "hover:bg-accent")}>
                      {m < 60 ? `${m} min` : m === 60 ? "1 hr" : `${m / 60} hr`}
                    </button>
                  ))}
                </div>
              </div>
              </>}
              {lines
                ? <InviteFields lines={lines} texts={texts} setTexts={setTexts} emails={emails} setEmails={setEmails} lineId={lineId} setLineId={setLineId} later={!now} />
                : <div className="h-40 animate-pulse rounded-xl bg-muted" />}
              <label className="flex items-start gap-3">
                <Switch checked={lobby} onCheckedChange={setLobby} className="mt-0.5" />
                <span className="text-sm"><span className="font-medium">Waiting room</span><br /><span className="text-muted-foreground">Anyone using the shared link waits until you let them in. Invited guests go straight in.</span></span>
              </label>
              {!now && <label className="flex items-start gap-3">
                <Switch checked={calendar} onCheckedChange={setCalendar} className="mt-0.5" />
                <span className="text-sm"><span className="font-medium">Add to my calendar</span><br /><span className="text-muted-foreground">Also shows in Google or Outlook if you&apos;ve connected them.</span></span>
              </label>}
              {error && <p className="text-sm text-destructive">{error}</p>}
              <Button disabled={pending} onClick={submit}>{pending ? (now ? "Starting…" : "Scheduling…") : now ? (count ? `Start and invite ${count}` : "Start now") : count ? `Schedule and invite ${count}` : "Schedule"}</Button>
            </div>
          )}
        </SheetContent>
      </Sheet>
    </>
  );
}
