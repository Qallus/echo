import "server-only";
import { accessToken, CONNECTION_COLS, GoogleAuthError, type Connection } from "./oauth";
import { addDays, dayIn, dbStore, describe, LOCAL_COLS, syncOff, SYNC_OFF_MESSAGE, timezoneOf, undescribe, zoned, type Db, type LocalEvent, type Link, type SyncOptions, type SyncResult } from "@/lib/calendar/sync-shared";
import { pushOne, runSync, type Provider, type RemoteEvent } from "@/lib/calendar/sync-engine";

// Two-way sync between a person's Redial calendar (one workspace, Personal by
// default) and their Google Calendar. Runs as the signed-in person. The rules
// (checked writes, relinking, the lock, limits) live in the shared engine,
// src/lib/calendar/sync-engine.ts; this file only talks to Google.
// - push: a Redial event saved or deleted goes to Google right away.
// - sync: pull Google's changes since the last sync (incremental sync token),
//   then send Redial events Google hasn't seen or that changed.
// When both sides changed the same event, the newer edit wins.
// Redial never sends invitations: attendees stay as names in the notes.

type GoogleEvent = {
  id: string; status?: string; summary?: string; description?: string; location?: string; updated?: string;
  start?: { date?: string; dateTime?: string; timeZone?: string }; end?: { date?: string; dateTime?: string };
  extendedProperties?: { private?: Record<string, string> };
};

const API = "https://www.googleapis.com/calendar/v3";

// ---------------------------------------------------------------------------
// Mapping
// ---------------------------------------------------------------------------
function toGoogle(e: LocalEvent, tz: string) {
  const description = describe(e) || undefined;
  const timing = e.all_day
    ? { start: { date: dayIn(e.starts_at, tz) }, end: { date: addDays(dayIn(e.ends_at > e.starts_at ? e.ends_at : e.starts_at, tz), 1) } }
    : { start: { dateTime: e.starts_at }, end: { dateTime: e.ends_at } };
  return { summary: e.title, location: e.location ?? undefined, description, ...timing, extendedProperties: { private: { redialEventId: e.id } } };
}

function fromGoogle(g: GoogleEvent, tz: string) {
  const allDay = Boolean(g.start?.date);
  const start = allDay ? zoned(g.start!.date!, "00:00", tz) : g.start?.dateTime ? new Date(g.start.dateTime).toISOString() : null;
  const endDay = g.end?.date ? addDays(g.end.date, -1) : null;
  const end = allDay ? zoned(endDay && endDay >= g.start!.date! ? endDay : g.start!.date!, "23:59", tz) : g.end?.dateTime ? new Date(g.end.dateTime).toISOString() : start;
  if (!start || !end) return null;
  return {
    title: (g.summary?.trim() || "(No title)").slice(0, 200), starts_at: start, ends_at: end < start ? start : end, all_day: allDay,
    location: g.location?.trim().slice(0, 300) || null, ...undescribe(g.description),
  };
}

// ---------------------------------------------------------------------------
// Google API
// ---------------------------------------------------------------------------
async function call(token: string, path: string, init?: RequestInit) {
  return fetch(`${API}${path}`, { ...init, cache: "no-store", headers: { authorization: `Bearer ${token}`, "content-type": "application/json", ...init?.headers } });
}
const calPath = (c: Connection) => `/calendars/${encodeURIComponent(c.calendar_id)}/events`;
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

const remoteOf = (g: GoogleEvent, tz: string): RemoteEvent => {
  const own = g.extendedProperties?.private?.redialEventId;
  return { id: g.id, removed: g.status === "cancelled", updated: g.updated ?? null, redialId: own && UUID.test(own) ? own : null, row: g.status === "cancelled" ? null : fromGoogle(g, tz) };
};

// Google Calendar for the engine: 250 events a page, at most 40 pages (10,000).
function google(c: Connection, token: string, tz: string): Provider {
  const saved = async (res: Response, e: LocalEvent) => {
    if (!res.ok) throw new Error(`Google Calendar said ${res.status} for "${e.title}".`);
    const g = (await res.json()) as GoogleEvent;
    return { id: g.id, updated: g.updated ?? null };
  };
  return {
    source: "google", name: "Google Calendar", maxPages: 40,
    async *pages(cursor, { since, until }) {
      let syncToken = cursor, pageToken: string | undefined, restarted = false;
      for (;;) {
        const q = new URLSearchParams({ singleEvents: "true", maxResults: "250", showDeleted: "true" });
        if (syncToken) q.set("syncToken", syncToken); else { q.set("timeMin", since); q.set("timeMax", until); }
        if (pageToken) q.set("pageToken", pageToken);
        const res = await call(token, `${calPath(c)}?${q}`);
        if (res.status === 410 && syncToken && !restarted) { syncToken = undefined; pageToken = undefined; restarted = true; continue; } // token expired: full window
        if (!res.ok) throw new Error(`Google Calendar said ${res.status}.`);
        const body = (await res.json()) as { items?: GoogleEvent[]; nextPageToken?: string; nextSyncToken?: string };
        yield { items: (body.items ?? []).map((g) => remoteOf(g, tz)), cursor: body.nextPageToken ? undefined : body.nextSyncToken };
        if (!body.nextPageToken) return;
        pageToken = body.nextPageToken;
      }
    },
    create: async (e) => saved(await call(token, calPath(c), { method: "POST", body: JSON.stringify(toGoogle(e, tz)) }), e),
    async update(e, remoteId) {
      const res = await call(token, `${calPath(c)}/${encodeURIComponent(remoteId)}`, { method: "PATCH", body: JSON.stringify(toGoogle(e, tz)) });
      return res.status === 404 || res.status === 410 ? null : saved(res, e);
    },
  };
}

async function connectionFor(db: Db, userId: string): Promise<Connection | null> {
  const { data } = await db.from("account_connections").select(CONNECTION_COLS).eq("user_id", userId).eq("provider", "google").maybeSingle();
  return (data as Connection | null) ?? null;
}

// ---------------------------------------------------------------------------
// Push on save / delete (called by the calendar actions; never throws)
// ---------------------------------------------------------------------------
export async function pushEventChange(db: Db, userId: string, eventId: string) {
  if (syncOff()) return;
  try {
    const c = await connectionFor(db, userId);
    if (!c || c.status !== "active" || !c.workspace_id) return;
    const { data: e } = await db.from("calendar_events").select(LOCAL_COLS).eq("id", eventId).maybeSingle();
    if (!e || (e as LocalEvent).workspace_id !== c.workspace_id) return;
    const { data: link } = await db.from("calendar_sync_links").select("*").eq("connection_id", c.id).eq("event_id", eventId).maybeSingle();
    const provider = google(c, await accessToken(db, c), await timezoneOf(db, userId));
    await pushOne(provider, dbStore(db, c), e as LocalEvent, (link as Link | null) ?? undefined);
  } catch (err) {
    console.error("[google-calendar] push failed:", err instanceof Error ? err.message : err);
  }
}

// Before a Redial event is deleted: the Google events to remove afterwards.
export async function linksForEvent(db: Db, eventId: string) {
  const { data } = await db.from("calendar_sync_links").select("connection_id, google_event_id").eq("event_id", eventId);
  return (data ?? []) as Pick<Link, "connection_id" | "google_event_id">[];
}

export async function pushDeletes(db: Db, userId: string, links: Pick<Link, "connection_id" | "google_event_id">[]) {
  if (syncOff()) return;
  try {
    const c = await connectionFor(db, userId);
    const mine = links.filter((l) => l.connection_id === c?.id);
    if (!c || c.status !== "active" || !mine.length) return;
    const token = await accessToken(db, c);
    for (const l of mine) await call(token, `${calPath(c)}/${encodeURIComponent(l.google_event_id)}`, { method: "DELETE" });
  } catch (err) {
    console.error("[google-calendar] delete failed:", err instanceof Error ? err.message : err);
  }
}

// ---------------------------------------------------------------------------
// Full two-way sync (dryRun: report only; force: past the new-event limit)
// ---------------------------------------------------------------------------
export type { SyncResult };

export async function syncGoogleCalendar(db: Db, userId: string, opt: SyncOptions = {}): Promise<SyncResult> {
  const out: SyncResult = { pushed: 0, pulled: 0, removed: 0 };
  if (syncOff()) return { ...out, error: SYNC_OFF_MESSAGE };
  const c = await connectionFor(db, userId);
  if (!c) return { ...out, error: "Google isn't connected." };
  if (!c.workspace_id) return { ...out, error: "Pick which Redial calendar to sync." };
  try {
    const provider = google(c, await accessToken(db, c), await timezoneOf(db, userId));
    return await runSync(provider, dbStore(db, c), opt);
  } catch (e) {
    const message = e instanceof GoogleAuthError && e.code === "invalid_grant" ? "Google access was removed or expired. Reconnect Google."
      : e instanceof Error ? e.message.slice(0, 300) : "Sync failed.";
    await db.from("account_connections").update({ last_error: message, last_synced_at: new Date().toISOString() }).eq("id", c.id);
    return { ...out, error: message };
  }
}
