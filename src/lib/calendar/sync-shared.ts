import "server-only";
import type { createClient } from "@/lib/supabase/server";
import type { Connection } from "@/lib/google/oauth";
import { LOCK_MINUTES, type LocalEvent, type Link, type Store } from "./sync-engine";

// What the Google and Outlook calendar syncs share: the Redial event shape,
// time-zone helpers (all-day events are dates in the person's time zone) and
// how attendees ride along in the notes (Redial never sends invitations).

export type Db = Awaited<ReturnType<typeof createClient>>;
export type { LocalEvent, Link, SyncResult, SyncOptions } from "./sync-engine";
export { AHEAD_DAYS, inWindow, ms, PAST_DAYS } from "./sync-engine";

// Kill switch: CALENDAR_SYNC_OFF=1 (Coolify variable) stops every Google and
// Outlook sync and push.
export const SYNC_OFF_MESSAGE = "Calendar sync is turned off for maintenance.";
export const syncOff = () => process.env.CALENDAR_SYNC_OFF === "1";

// Every row of a query, 1000 at a time (the API returns at most 1000 per
// call). Stops with an error rather than quietly returning part of the rows.
export async function allRows<T>(page: (from: number, to: number) => PromiseLike<{ data: T[] | null; error: unknown }>, max = 50000): Promise<T[]> {
  const out: T[] = [];
  for (let from = 0; ; from += 1000) {
    if (from >= max) throw new Error("Too many calendar rows to sync safely. Nothing was changed.");
    const { data, error } = await page(from, from + 999);
    if (error) throw new Error("Couldn't read the calendar.");
    out.push(...(data ?? []));
    if (!data || data.length < 1000) return out;
  }
}

export const LOCAL_COLS = "id, workspace_id, title, starts_at, ends_at, all_day, location, notes, attendees, updated_at, source";

// The database side of a sync, as the signed-in person (RLS applies).
// Every write is checked and throws on failure.
export function dbStore(db: Db, c: Connection): Store {
  const ws = c.workspace_id!;
  const must = (what: string) => ({ error }: { error: unknown }) => { if (error) throw new Error(`Couldn't save ${what}. Nothing more was synced.`); };
  return {
    connectionId: c.id,
    savedCursor: c.sync_token,
    async lock() {
      const now = new Date();
      const { data, error } = await db.from("account_connections").update({ sync_lock_until: new Date(now.getTime() + LOCK_MINUTES * 60000).toISOString() })
        .eq("id", c.id).or(`sync_lock_until.is.null,sync_lock_until.lt.${now.toISOString()}`).select("id");
      if (error) throw new Error("Couldn't start the sync.");
      return (data?.length ?? 0) > 0;
    },
    async unlock() { await db.from("account_connections").update({ sync_lock_until: null }).eq("id", c.id); },
    links: () => allRows<Link>((from, to) => db.from("calendar_sync_links").select("*").eq("connection_id", c.id).order("event_id").range(from, to)),
    locals: ({ since, until }) => allRows<LocalEvent>((from, to) => db.from("calendar_events").select(LOCAL_COLS).eq("workspace_id", ws).gte("ends_at", since).lte("starts_at", until).order("id").range(from, to)),
    async eventsById(ids) {
      const found = new Map<string, { updated_at: string }>();
      for (let i = 0; i < ids.length; i += 200) {
        const { data, error } = await db.from("calendar_events").select("id, updated_at").eq("workspace_id", ws).in("id", ids.slice(i, i + 200));
        if (error) throw new Error("Couldn't read the calendar.");
        for (const e of data ?? []) found.set(e.id, { updated_at: e.updated_at });
      }
      return found;
    },
    async insertEvent(row) {
      const { data, error } = await db.from("calendar_events").insert({ ...row, workspace_id: ws, kind: "event" }).select("id").single();
      if (error || !data) throw new Error("Couldn't save an event. Nothing more was synced.");
      return data.id as string;
    },
    updateEvent: async (id, row) => must("an event")(await db.from("calendar_events").update(row).eq("id", id)),
    deleteEvent: async (id) => must("a removal")(await db.from("calendar_events").delete().eq("id", id)),
    saveLink: async (l) => must("a sync link")(await db.from("calendar_sync_links").upsert(l)),
    dropLink: async (eventId) => must("a sync link")(await db.from("calendar_sync_links").delete().eq("connection_id", c.id).eq("event_id", eventId)),
    finish: async (cursor) => must("the sync status")(await db.from("account_connections").update({
      sync_token: cursor ?? c.sync_token, status: "active", last_error: null, last_synced_at: new Date().toISOString(),
    }).eq("id", c.id)),
    hold: async (message) => must("the sync status")(await db.from("account_connections").update({ last_error: message }).eq("id", c.id)),
  };
}

export const MARK = "\n\nWith: ";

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
