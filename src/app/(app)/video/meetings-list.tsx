"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { CalendarClock, ExternalLink, Plus, Radio, Video } from "lucide-react";
import { Button } from "@/components/ui/button";
import { CollectionView } from "@/components/collection/collection-view";
import { cn } from "@/lib/utils";
import { startMeeting } from "@/lib/video/actions";
import { ScheduleButton } from "@/components/video/schedule-sheet";
import { dateText, durationText, meetingSpan, timeText } from "@/lib/video/times";
import { MeetingDetails } from "./meeting-details";

// Video meetings in the shared list layout: upcoming, live now and past.

export type MeetingRow = {
  id: string; title: string; status: "scheduled" | "live" | "ended" | "canceled";
  scheduled_start: string | null; scheduled_end: string | null; started_at: string | null; ended_at: string | null; created_at: string;
  recording_id: string | null; workspace: { name: string } | null; people: { count: number }[];
  contact: { first_name: string | null; last_name: string | null; company_name: string | null } | null;
};

const STATUS: Record<MeetingRow["status"], { label: string; tone: string }> = {
  scheduled: { label: "Upcoming", tone: "bg-sky-500/15 text-sky-700 dark:text-sky-300" },
  live: { label: "Live now", tone: "bg-emerald-500/15 text-emerald-700 dark:text-emerald-300" },
  ended: { label: "Ended", tone: "bg-muted text-muted-foreground" },
  canceled: { label: "Canceled", tone: "bg-muted text-muted-foreground" },
};

const people = (r: MeetingRow) => r.people?.[0]?.count ?? 0;
// A scheduled meeting whose time has passed and nobody started it.
const MISSED = { label: "Didn't start", tone: "bg-amber-500/15 text-amber-700 dark:text-amber-300" };
const missed = (r: MeetingRow) => r.status === "scheduled" && Boolean(r.scheduled_end) && Date.parse(r.scheduled_end!) < Date.now();
const statusOf = (r: MeetingRow) => (missed(r) ? MISSED : STATUS[r.status]);
const span = (r: MeetingRow) => meetingSpan(r);
const when = (r: MeetingRow) => span(r).start;
const contactName = (r: MeetingRow) => r.contact ? [r.contact.first_name, r.contact.last_name].filter(Boolean).join(" ") || r.contact.company_name || "" : "";
// Times are shown in the viewer's own time zone, so they're only right in the browser.
const T = ({ children }: { children: React.ReactNode }) => <span className="tabular-nums" suppressHydrationWarning>{children}</span>;
const length = (r: MeetingRow) => { const s = span(r); return s.seconds !== null ? durationText(s.seconds) : r.status === "live" ? "Live now" : "—"; };
/** "12/16/2026 · 3:04 PM–3:11 PM · 7 min 15 sec" */
function Times({ r }: { r: MeetingRow }) {
  const s = span(r);
  return (
    <span className="flex flex-wrap gap-x-1 whitespace-normal tabular-nums" suppressHydrationWarning>
      <span className="whitespace-nowrap">{dateText(s.start)} ·</span>
      <span className="whitespace-nowrap">{timeText(s.start)}–{s.end ? timeText(s.end) : r.status === "live" ? "now" : "?"}</span>
      {s.seconds !== null && <span className="whitespace-nowrap font-medium text-foreground">· {durationText(s.seconds)}</span>}
    </span>
  );
}

export function MeetingsList({ rows }: { rows: MeetingRow[] }) {
  const router = useRouter();
  return (
    <CollectionView<MeetingRow>
      toolbar={<div className="flex items-center gap-2"><ScheduleButton /><StartButton /></div>}
      preview={(r) => <MeetingDetails row={r} />}
      previewActions={(r) => <Button size="sm" variant="ghost" onClick={() => router.push(`/video/${r.id}`)}><ExternalLink /> Open</Button>}
      items={rows} getId={(r) => r.id} title={(r) => r.title} noun={["meeting", "meetings"]} storageKey="video-meetings" defaultView="list"
      empty="No video meetings yet. Meetings you start or schedule show up here, with their recordings and summaries."
      subtitle={(r) => <span className="flex flex-col gap-0.5 whitespace-normal"><Times r={r} /><span className="truncate">{[contactName(r) && `with ${contactName(r)}`, r.workspace?.name, people(r) ? `${people(r)} ${people(r) === 1 ? "person" : "people"}` : null].filter(Boolean).join(" · ")}</span></span>}
      media={(r) => <span className="grid size-9 shrink-0 place-items-center rounded-lg bg-muted">{r.status === "live" ? <Radio className="size-4 text-emerald-600" /> : r.status === "scheduled" ? <CalendarClock className="size-4" /> : <Video className="size-4" />}</span>}
      badge={(r) => <span className={cn("rounded-full px-2 py-0.5 text-xs font-medium", statusOf(r).tone)} suppressHydrationWarning>{statusOf(r).label}</span>}
      meta={(r) => <T>{length(r)}</T>}
      searchText={(r) => `${r.title} ${r.workspace?.name ?? ""} ${contactName(r)}`}
      filters={[
        { id: "all", label: "All", test: () => true },
        { id: "upcoming", label: "Upcoming", test: (r) => r.status === "scheduled" && !missed(r) },
        { id: "live", label: "Live now", test: (r) => r.status === "live" },
        { id: "past", label: "Past", test: (r) => r.status === "ended" },
        { id: "recorded", label: "Recorded", test: (r) => Boolean(r.recording_id) },
      ]}
      date={(r) => when(r)}
      columns={[
        { id: "title", label: "Meeting", sort: (r) => r.title.toLowerCase(), cell: (r) => <span className="font-medium">{r.title}</span> },
        { id: "status", label: "Status", sort: (r) => r.status, cell: (r) => <span suppressHydrationWarning>{statusOf(r).label}</span> },
        { id: "people", label: "People", sort: (r) => people(r), cell: (r) => <span className="tabular-nums text-muted-foreground">{people(r)}</span> },
        { id: "date", label: "Date", sort: (r) => when(r), cell: (r) => <T>{dateText(when(r))}</T> },
        { id: "start", label: "Started", sort: (r) => when(r), cell: (r) => <span className="text-muted-foreground"><T>{timeText(when(r))}</T></span> },
        { id: "end", label: "Ended", sort: (r) => span(r).end, cell: (r) => <span className="text-muted-foreground"><T>{span(r).end ? timeText(span(r).end!) : r.status === "live" ? "Now" : "—"}</T></span> },
        { id: "duration", label: "Duration", sort: (r) => span(r).seconds, cell: (r) => <T>{length(r)}</T> },
        { id: "with", label: "With", sort: (r) => contactName(r).toLowerCase(), cell: (r) => <span className="text-muted-foreground">{contactName(r) || "—"}</span> },
      ]}
    />
  );
}

function StartButton() {
  const router = useRouter();
  const [pending, start] = useTransition();
  const [error, setError] = useState<string | null>(null);
  return (
    <div className="flex items-center gap-2">
      {error && <span className="text-xs text-destructive">{error}</span>}
      <Button size="sm" disabled={pending}
        onClick={() => start(async () => { setError(null); const r = await startMeeting({}); if (r.ok) router.push(`/video/${r.data.id}`); else setError(r.error); })}>
        <Plus /> Start meeting
      </Button>
    </div>
  );
}
