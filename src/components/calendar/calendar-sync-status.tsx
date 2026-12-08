"use client";

import Link from "next/link";
import { useEffect, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { RefreshCw } from "lucide-react";
import { syncCalendarNow, syncCalendarsIfStale, type CalendarProvider } from "@/app/(app)/settings/connections/actions";

export type SyncedCalendar = { provider: CalendarProvider; email: string | null };
const NAME: Record<CalendarProvider, string> = { google: "Google Calendar", microsoft: "Outlook" };

// A quiet sync when the Calendar opens (at most every two minutes each).
export function CalendarQuietSync({ any }: { any: boolean }) {
  const router = useRouter();
  useEffect(() => {
    if (!any) return;
    let live = true;
    syncCalendarsIfStale().then((r) => { if (live && r.changed) router.refresh(); }).catch(() => {});
    return () => { live = false; };
  }, [any, router]);
  return null;
}

// In the Calendar's info window: which calendars sync (Google, Outlook) and Sync now.
export function CalendarSyncStatus({ calendars }: { calendars: SyncedCalendar[] }) {
  const router = useRouter();
  const [note, setNote] = useState<string>();
  const [pending, start] = useTransition();
  const any = calendars.length > 0;

  if (!any) {
    return <p className="text-sm text-muted-foreground"><Link href="/settings/connections" className="underline">Connect Google or Outlook</Link> to keep your calendars in step.</p>;
  }
  const names = calendars.map((c) => `${NAME[c.provider]}${c.email ? ` (${c.email})` : ""}`).join(" and ");
  return (
    <p className="flex flex-wrap items-center gap-2 text-sm text-muted-foreground">
      Syncing with {names}.
      <button type="button" disabled={pending} className="inline-flex items-center gap-1 font-medium text-foreground hover:underline disabled:opacity-60"
        onClick={() => start(async () => {
          const results = await Promise.all(calendars.map((c) => syncCalendarNow(c.provider)));
          const error = results.find((r) => r.error)?.error;
          const moved = results.reduce((n, r) => n + r.pushed + r.pulled + r.removed, 0);
          setNote(error ?? (moved ? "Synced." : "Already up to date."));
          router.refresh();
        })}>
        <RefreshCw className={pending ? "size-3.5 animate-spin" : "size-3.5"} /> Sync now
      </button>
      {note && <span>{note}</span>}
    </p>
  );
}
