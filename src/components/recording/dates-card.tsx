"use client";

import { useState } from "react";
import Link from "next/link";
import { CalendarCheck, CalendarPlus, MapPin, Users } from "lucide-react";
import { Button } from "@/components/ui/button";
import { EventDialog, type EventDraft } from "@/components/calendar/event-dialog";
import { formatTime } from "@/components/ui/time-picker";
import type { CalendarEvent, Workspace } from "@/lib/types";
import type { MentionedDate } from "@/lib/visuals";

const KIND_LABEL = { appointment: "Appointment", event: "Event", deadline: "Deadline" } as const;

export function draftFromMention(m: MentionedDate, workspaceId: string, recordingId: string): EventDraft {
  return {
    workspaceId, recordingId, kind: m.kind, title: m.title, date: m.date, endDate: m.endDate ?? m.date,
    start: m.start ?? "09:00", end: m.end ?? (m.start ? `${String(Math.min(23, Number(m.start.slice(0, 2)) + 1)).padStart(2, "0")}${m.start.slice(2)}` : "10:00"),
    allDay: m.allDay, location: m.location ?? "", attendees: m.people.join(", "), notes: m.quote ? `“${m.quote}”` : "",
  };
}

// Appointments, events and deadlines the recording mentions, each one a click
// from the calendar.
export function DatesCard({ dates, events, recordingId, workspace }: { dates: MentionedDate[]; events: CalendarEvent[]; recordingId: string; workspace: Workspace }) {
  const [draft, setDraft] = useState<EventDraft | null>(null);
  const added = (m: MentionedDate) => events.find((e) => e.title === m.title && e.startsAt.slice(0, 10) <= m.date && e.endsAt.slice(0, 10) >= m.date);
  if (!dates.length && !events.length) return null;
  return (
    <section className="space-y-3 rounded-xl border bg-card p-4">
      <div className="flex items-center justify-between gap-2">
        <h2 className="flex items-center gap-2 text-base font-semibold"><CalendarPlus className="size-4" /> Dates mentioned</h2>
        <Button size="sm" variant="ghost" render={<Link href="/calendar" />} nativeButton={false}>Open calendar</Button>
      </div>
      <ul className="space-y-3">
        {dates.map((m, i) => (
          <DateItem key={i} m={m} done={Boolean(added(m))} onAdd={() => setDraft(draftFromMention(m, workspace.id, recordingId))} />
        ))}
        {events.filter((e) => !dates.some((m) => added(m)?.id === e.id)).map((e) => (
          <li key={e.id} className="space-y-1 rounded-lg border p-3 text-sm">
            <Kind label={KIND_LABEL[e.kind]} />
            <p className="font-medium">{e.title}</p>
            <p className="text-muted-foreground">{new Date(e.startsAt).toLocaleString([], { dateStyle: "medium", ...(e.allDay ? {} : { timeStyle: "short" }) })}</p>
          </li>
        ))}
      </ul>
      {draft && <EventDialog draft={draft} workspaces={[workspace]} onClose={() => setDraft(null)} />}
    </section>
  );
}

const Kind = ({ label }: { label: string }) => (
  <span className="inline-block rounded-md bg-muted px-1.5 py-0.5 text-[11px] font-medium tracking-wide text-muted-foreground uppercase">{label}</span>
);

// One date: stacked so nothing is squeezed on a phone. The button sits under
// the text on phones and to the right on wider screens.
function DateItem({ m, done, onAdd }: { m: MentionedDate; done: boolean; onAdd: () => void }) {
  const [more, setMore] = useState(false);
  const when = new Date(`${m.date}T12:00:00`).toLocaleDateString([], { weekday: "short", month: "short", day: "numeric" });
  const until = m.endDate && m.endDate !== m.date ? ` – ${new Date(`${m.endDate}T12:00:00`).toLocaleDateString([], { month: "short", day: "numeric" })}` : "";
  const time = m.start ? ` · ${formatTime(m.start)}${m.end ? ` – ${formatTime(m.end)}` : ""}` : m.allDay ? " · All day" : "";
  return (
    <li className="flex flex-col gap-3 rounded-lg border p-3 sm:flex-row sm:items-start">
      <div className="min-w-0 flex-1 space-y-1.5 text-sm">
        <Kind label={KIND_LABEL[m.kind]} />
        <p className="font-medium">{m.title}</p>
        <p className="text-muted-foreground">{when}{until}{time}</p>
        {(m.location || m.people.length > 0) && (
          <div className="space-y-1 text-muted-foreground">
            {m.location && <p className="flex gap-1.5"><MapPin className="mt-0.5 size-3.5 shrink-0" />{m.location}</p>}
            {m.people.length > 0 && <p className="flex gap-1.5"><Users className="mt-0.5 size-3.5 shrink-0" />{m.people.join(", ")}</p>}
          </div>
        )}
        {m.quote && (
          <div className="rounded-md bg-muted/60 px-2.5 py-2 text-xs text-muted-foreground">
            <p className={more ? "italic" : "line-clamp-2 italic"}>“{m.quote}”</p>
            {m.quote.length > 120 && (
              <button type="button" onClick={() => setMore(!more)} className="mt-1 font-medium text-foreground hover:underline">{more ? "Less" : "More"}</button>
            )}
          </div>
        )}
      </div>
      {done
        ? <span className="inline-flex items-center gap-1 text-xs font-medium text-emerald-600 sm:pt-1 dark:text-emerald-400"><CalendarCheck className="size-4" /> On your calendar</span>
        : <Button variant="outline" className="w-full sm:w-auto" onClick={onAdd}><CalendarPlus /> Add to calendar</Button>}
    </li>
  );
}
