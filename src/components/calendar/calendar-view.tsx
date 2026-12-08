"use client";

import { useRouter } from "next/navigation";
import { useState } from "react";
import { Mic, Pencil, Plus, Trash2 } from "lucide-react";
import { Button } from "@/components/ui/button";
import { CollectionView } from "@/components/collection/collection-view";
import { deleteCalendarEvent } from "@/lib/actions";
import { spaceLabel } from "@/lib/format";
import type { CalendarEvent, Workspace } from "@/lib/types";
import { cn } from "@/lib/utils";
import { PeriodCalendar } from "./period-calendar";
import { EventDialog, blankDraft, draftFromEvent, localDay, type EventDraft } from "./event-dialog";

const KIND_COLOR: Record<CalendarEvent["kind"], string> = {
  appointment: "bg-blue-500/15 text-blue-700 dark:text-blue-300",
  event: "bg-violet-500/15 text-violet-700 dark:text-violet-300",
  deadline: "bg-amber-500/20 text-amber-800 dark:text-amber-300",
};
const KIND_LABEL = { appointment: "Appointment", event: "Event", deadline: "Deadline" } as const;

// Your appointments, events and deadlines across your workspaces, in the same
// layout as every other list: search, filters, sort, and list, table, cards
// and the calendar (Day, Week, Month, Year). A click opens the event.
export function CalendarView({ events, workspaces }: { events: CalendarEvent[]; workspaces: Workspace[] }) {
  const router = useRouter();
  const [draft, setDraft] = useState<EventDraft | null>(null);
  const defaultWs = workspaces.find((w) => w.isPersonal)?.id ?? workspaces[0]?.id ?? "";
  const space = (e: CalendarEvent) => { const w = workspaces.find((x) => x.id === e.workspaceId); return w ? spaceLabel(w) : ""; };
  const today = localDay(new Date());
  const day = (iso: string) => localDay(new Date(iso));

  const time = (e: CalendarEvent) => (e.allDay ? "All day" : new Date(e.startsAt).toLocaleTimeString([], { hour: "numeric", minute: "2-digit" }));
  const when = (e: CalendarEvent) => {
    const date = new Date(e.startsAt).toLocaleDateString([], { weekday: "short", month: "short", day: "numeric", year: "numeric" });
    const to = day(e.endsAt) !== day(e.startsAt) ? ` to ${new Date(e.endsAt).toLocaleDateString([], { month: "short", day: "numeric" })}` : "";
    return `${date} · ${time(e)}${to}`;
  };
  const kind = (e: CalendarEvent) => <span className={cn("rounded-full px-2 py-0.5 text-[11px] font-medium", KIND_COLOR[e.kind])}>{KIND_LABEL[e.kind]}</span>;
  const open = (e: CalendarEvent) => setDraft(draftFromEvent(e));
  const remove = async (rows: CalendarEvent[]) => {
    if (!confirm(rows.length === 1 ? `Delete "${rows[0].title}"?` : `Delete ${rows.length} events?`)) return;
    for (const e of rows) { const r = await deleteCalendarEvent(e.id); if (r.error) { alert(r.error); break; } }
    router.refresh();
  };

  // The calendar: colored by kind, times on the first day, events that span
  // several days on each of them, and + to add on a day.
  const calendar = (rows: CalendarEvent[]) => (
    <PeriodCalendar<CalendarEvent> getId={(e) => e.id}
      itemsOn={(d) => { const k = localDay(d); return rows.filter((e) => day(e.startsAt) <= k && day(e.endsAt) >= k); }}
      onAddDay={defaultWs ? (d) => setDraft(blankDraft(defaultWs, localDay(d))) : undefined}
      chip={(e, d) => (
        <button type="button" onClick={() => open(e)} className={cn("block w-full truncate rounded px-1 py-0.5 text-left text-[11px]", KIND_COLOR[e.kind])}>
          {!e.allDay && day(e.startsAt) === localDay(d) && <span className="font-medium">{time(e)} </span>}{e.title}
        </button>
      )}
      row={(e) => (
        <button type="button" onClick={() => open(e)} className="flex w-full items-center gap-3 rounded-xl border bg-card p-3 text-left hover:bg-muted/50">
          <span className={cn("shrink-0 rounded-full px-2 py-0.5 text-[11px] font-medium", KIND_COLOR[e.kind])}>{time(e)}</span>
          <span className="min-w-0 flex-1">
            <span className="block truncate text-sm font-medium">{e.title}</span>
            {e.location && <span className="block truncate text-xs text-muted-foreground">{e.location}</span>}
          </span>
        </button>
      )} />
  );

  return (
    <>
      <CollectionView<CalendarEvent>
        items={events} getId={(e) => e.id} title={(e) => e.title} noun={["event", "events"]} storageKey="calendar" defaultView="calendar"
        empty="Nothing here. Add something, or use “Add to calendar” on a recording's dates."
        media={(e) => (
          <div className="w-11 shrink-0 text-center">
            <p className="text-[10px] text-muted-foreground uppercase">{new Date(e.startsAt).toLocaleDateString([], { month: "short" })}</p>
            <p className="text-lg leading-tight font-semibold tabular-nums">{new Date(e.startsAt).getDate()}</p>
          </div>
        )}
        subtitle={(e) => [when(e), e.location].filter(Boolean).join(" · ")}
        badge={kind}
        meta={(e) => <span className="flex items-center gap-2">{space(e)}{e.recordingId && <Mic className="size-3" aria-label="From a recording" />}</span>}
        searchText={(e) => `${e.title} ${e.location ?? ""} ${e.notes ?? ""} ${e.attendees.join(" ")} ${space(e)}`}
        filters={[
          { id: "all", label: "All", test: () => true },
          { id: "upcoming", label: "Upcoming", test: (e) => day(e.endsAt) >= today },
          { id: "appointment", label: "Appointments", test: (e) => e.kind === "appointment" },
          { id: "event", label: "Events", test: (e) => e.kind === "event" },
          { id: "deadline", label: "Deadlines", test: (e) => e.kind === "deadline" },
          { id: "recordings", label: "From recordings", test: (e) => Boolean(e.recordingId) },
        ]}
        date={(e) => e.startsAt}
        renderCalendar={calendar}
        columns={[
          { id: "title", label: "Title", sort: (e) => e.title.toLowerCase(), cell: (e) => <span className="font-medium">{e.title}</span> },
          { id: "when", label: "When", sort: (e) => e.startsAt, cell: (e) => <span className="text-muted-foreground">{when(e)}</span> },
          { id: "kind", label: "Kind", sort: (e) => e.kind, cell: kind },
          { id: "where", label: "Location", sort: (e) => e.location, cell: (e) => <span className="text-muted-foreground">{e.location ?? "—"}</span> },
          { id: "workspace", label: "Workspace", sort: (e) => space(e), cell: (e) => <span className="text-muted-foreground">{space(e)}</span> },
        ]}
        toolbar={<Button disabled={!defaultWs} onClick={() => setDraft(blankDraft(defaultWs))}><Plus /> New</Button>}
        actions={[
          { label: "Edit", icon: Pencil, single: true, run: ([e]) => open(e) },
          { label: "Open recording", icon: Mic, single: true, show: ([e]) => Boolean(e?.recordingId), run: ([e]) => router.push(`/recordings/${e.recordingId}`) },
          { label: "Delete", icon: Trash2, destructive: true, run: remove },
        ]}
        onOpen={open}
      />
      {draft && <EventDialog draft={draft} workspaces={workspaces} onClose={() => setDraft(null)} onSaved={() => router.refresh()} />}
    </>
  );
}
