// When a video meeting ran: its date, start, end and length, for lists and
// detail panels. Past meetings use when they really started and ended;
// upcoming ones use the scheduled times. Client-safe.

export type MeetingTimesRow = {
  status: "scheduled" | "live" | "ended" | "canceled";
  scheduled_start: string | null; scheduled_end: string | null; started_at: string | null; ended_at: string | null; created_at: string;
};

export type MeetingSpan = { start: string; end: string | null; seconds: number | null; planned: boolean };

export function meetingSpan(r: MeetingTimesRow): MeetingSpan {
  const planned = r.status === "scheduled" || (r.status === "canceled" && !r.started_at);
  const start = (planned ? r.scheduled_start : r.started_at) ?? r.scheduled_start ?? r.created_at;
  const end = planned ? r.scheduled_end : r.status === "live" ? null : r.ended_at;
  const seconds = end ? Math.max(0, Math.round((Date.parse(end) - Date.parse(start)) / 1000)) : null;
  return { start, end, seconds, planned };
}

/** 435 -> "7 min 15 sec"; 3725 -> "1 hr 2 min 5 sec"; 45 -> "45 sec". */
export function durationText(seconds: number | null): string {
  if (seconds === null || !Number.isFinite(seconds)) return "";
  const s = Math.max(0, Math.round(seconds));
  const h = Math.floor(s / 3600), m = Math.floor((s % 3600) / 60), sec = s % 60;
  const parts = [h && `${h} hr`, m && `${m} min`, sec && `${sec} sec`].filter(Boolean);
  return parts.length ? parts.join(" ") : "0 sec";
}

/** 12/16/2026, in the viewer's time zone (or the one given). */
export const dateText = (iso: string, timeZone?: string) =>
  new Intl.DateTimeFormat("en-US", { month: "2-digit", day: "2-digit", year: "numeric", timeZone }).format(new Date(iso));

/** 3:04 PM */
export const timeText = (iso: string, timeZone?: string) =>
  new Intl.DateTimeFormat("en-US", { hour: "numeric", minute: "2-digit", timeZone }).format(new Date(iso));
