import "server-only";
import type { createClient } from "@/lib/supabase/server";

// What the Google and Outlook calendar syncs share: the Redial event shape,
// time-zone helpers (all-day events are dates in the person's time zone) and
// how attendees ride along in the notes (Redial never sends invitations).

export type Db = Awaited<ReturnType<typeof createClient>>;
export type LocalEvent = {
  id: string; workspace_id: string; title: string; starts_at: string; ends_at: string; all_day: boolean;
  location: string | null; notes: string | null; attendees: unknown; updated_at: string;
};
export type Link = { connection_id: string; event_id: string; google_event_id: string; google_updated: string | null; synced_at: string };
export type SyncResult = { pushed: number; pulled: number; removed: number; error?: string };

export const LOCAL_COLS = "id, workspace_id, title, starts_at, ends_at, all_day, location, notes, attendees, updated_at";
export const MARK = "\n\nWith: ";
// Database and provider timestamps differ in format, so compare as times.
export const ms = (s: string | null | undefined) => (s ? Date.parse(s) : 0);

export const dayIn = (iso: string, tz: string) => new Intl.DateTimeFormat("en-CA", { timeZone: tz, year: "numeric", month: "2-digit", day: "2-digit" }).format(new Date(iso));
export const addDays = (day: string, n: number) => new Date(Date.parse(`${day}T12:00:00Z`) + n * 86400000).toISOString().slice(0, 10);

// A wall-clock day and "HH:MM" in a time zone, as a UTC ISO time.
export function zoned(day: string, time: string, tz: string) {
  const guess = Date.parse(`${day}T${time}:00Z`);
  const offset = (t: number) => {
    const p = Object.fromEntries(new Intl.DateTimeFormat("en-US", { timeZone: tz, hourCycle: "h23", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit", second: "2-digit" })
      .formatToParts(new Date(t)).map((x) => [x.type, x.value]));
    return Date.UTC(+p.year, +p.month - 1, +p.day, +p.hour, +p.minute, +p.second) - t;
  };
  const first = guess - offset(guess);
  return new Date(guess - offset(first)).toISOString();
}

export const validZone = (tz: string | null | undefined) => {
  if (!tz) return false;
  try { new Intl.DateTimeFormat("en-US", { timeZone: tz }); return true; } catch { return false; }
};

export async function timezoneOf(db: Db, userId: string) {
  const { data } = await db.from("profiles").select("timezone").eq("id", userId).maybeSingle();
  return validZone(data?.timezone) ? (data!.timezone as string) : "America/Phoenix";
}

// Notes plus "With: names" for the provider's description.
export function describe(e: LocalEvent) {
  const people = Array.isArray(e.attendees) ? e.attendees.filter((a): a is string => typeof a === "string") : [];
  return [e.notes ?? "", people.length ? `${MARK}${people.join(", ")}` : ""].join("").trim();
}

// A provider description back into notes and attendees.
export function undescribe(text: string | null | undefined) {
  const [notes, people] = (text ?? "").split(MARK);
  return {
    notes: notes?.trim().slice(0, 5000) || null,
    attendees: people ? people.split(",").map((p) => p.trim().slice(0, 120)).filter(Boolean).slice(0, 30) : [],
  };
}
