"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { CalendarClock, Plus, Radio, Video } from "lucide-react";
import { Button } from "@/components/ui/button";
import { CollectionView } from "@/components/collection/collection-view";
import { LocalDate } from "@/components/local-date";
import { cn } from "@/lib/utils";
import { startMeeting } from "@/lib/video/actions";
import { ScheduleButton } from "@/components/video/schedule-sheet";

// Video meetings in the shared list layout: upcoming, live now and past.

export type MeetingRow = {
  id: string; title: string; status: "scheduled" | "live" | "ended" | "canceled";
  scheduled_start: string | null; scheduled_end: string | null; started_at: string | null; ended_at: string | null; created_at: string;
  recording_id: string | null; workspace: { name: string } | null; people: { count: number }[];
};

const STATUS: Record<MeetingRow["status"], { label: string; tone: string }> = {
  scheduled: { label: "Upcoming", tone: "bg-sky-500/15 text-sky-700 dark:text-sky-300" },
  live: { label: "Live now", tone: "bg-emerald-500/15 text-emerald-700 dark:text-emerald-300" },
  ended: { label: "Ended", tone: "bg-muted text-muted-foreground" },
  canceled: { label: "Canceled", tone: "bg-muted text-muted-foreground" },
};

const when = (r: MeetingRow) => r.scheduled_start ?? r.started_at ?? r.created_at;
const people = (r: MeetingRow) => r.people?.[0]?.count ?? 0;

export function MeetingsList({ rows }: { rows: MeetingRow[] }) {
  const router = useRouter();
  return (
    <CollectionView<MeetingRow>
      toolbar={<div className="flex items-center gap-2"><ScheduleButton /><StartButton /></div>}
      onOpen={(r) => router.push(`/video/${r.id}`)}
      items={rows} getId={(r) => r.id} title={(r) => r.title} noun={["meeting", "meetings"]} storageKey="video-meetings" defaultView="list"
      empty="No video meetings yet. Meetings you start or schedule show up here, with their recordings and summaries."
      subtitle={(r) => [r.workspace?.name, people(r) ? `${people(r)} ${people(r) === 1 ? "person" : "people"}` : null].filter(Boolean).join(" · ")}
      media={(r) => <span className="grid size-9 shrink-0 place-items-center rounded-lg bg-muted">{r.status === "live" ? <Radio className="size-4 text-emerald-600" /> : r.status === "scheduled" ? <CalendarClock className="size-4" /> : <Video className="size-4" />}</span>}
      badge={(r) => <span className={cn("rounded-full px-2 py-0.5 text-xs font-medium", STATUS[r.status].tone)}>{STATUS[r.status].label}</span>}
      meta={(r) => <LocalDate iso={when(r)} short />}
      searchText={(r) => `${r.title} ${r.workspace?.name ?? ""}`}
      filters={[
        { id: "all", label: "All", test: () => true },
        { id: "upcoming", label: "Upcoming", test: (r) => r.status === "scheduled" },
        { id: "live", label: "Live now", test: (r) => r.status === "live" },
        { id: "past", label: "Past", test: (r) => r.status === "ended" },
        { id: "recorded", label: "Recorded", test: (r) => Boolean(r.recording_id) },
      ]}
      date={(r) => when(r)}
      columns={[
        { id: "title", label: "Meeting", sort: (r) => r.title.toLowerCase(), cell: (r) => <span className="font-medium">{r.title}</span> },
        { id: "status", label: "Status", sort: (r) => r.status, cell: (r) => STATUS[r.status].label },
        { id: "people", label: "People", sort: (r) => people(r), cell: (r) => <span className="tabular-nums text-muted-foreground">{people(r)}</span> },
        { id: "when", label: "When", sort: (r) => when(r), cell: (r) => <span className="text-muted-foreground"><LocalDate iso={when(r)} short /></span> },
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
