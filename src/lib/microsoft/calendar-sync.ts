import "server-only";
import { CONNECTION_COLS, type Connection } from "@/lib/google/oauth";
import { addDays, allRows, dayIn, dbStore, describe, LOCAL_COLS, syncOff, SYNC_OFF_MESSAGE, timezoneOf, undescribe, validZone, zoned, type Db, type LocalEvent, type Link, type SyncOptions, type SyncResult } from "@/lib/calendar/sync-shared";
import { pushOne, runSync, type Provider, type RemoteEvent } from "@/lib/calendar/sync-engine";
import { msAccessToken, MicrosoftAuthError } from "./oauth";

// Two-way sync between a person's Redial calendar (one workspace, Personal by
// default) and their main Outlook calendar, through Microsoft Graph. Works
// the same way as the Google sync and runs as the signed-in person:
// - push: a Redial event saved or deleted goes to Outlook right away.
// - sync: pull Outlook's changes since the last sync (Graph delta link, kept
//   in sync_token), then send Redial events Outlook hasn't seen or that
//   changed. When both sides changed the same event, the newer edit wins.
// Redial never sends invitations: attendees stay as names in the notes.
// The rules (checked writes, relinking, the lock, limits) live in the shared
// engine, src/lib/calendar/sync-engine.ts; this file only talks to Outlook.
// Outlook event IDs are kept in calendar_sync_links.google_event_id (the
// column is shared by both providers). Each event Redial creates carries the
// Redial event ID in transactionId, so a lost link relinks instead of copying.

type GraphTime = { dateTime?: string; timeZone?: string };
type GraphEvent = {
  id: string; "@removed"?: unknown; isCancelled?: boolean; isAllDay?: boolean; subject?: string;
  body?: { contentType?: string; content?: string }; location?: { displayName?: string };
  start?: GraphTime; end?: GraphTime; lastModifiedDateTime?: string; transactionId?: string | null;
};

const API = "https://graph.microsoft.com/v1.0";
const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;

// ---------------------------------------------------------------------------
// Mapping
// ---------------------------------------------------------------------------
const graphTime = (iso: string) => ({ dateTime: iso.replace(/Z$/, "").slice(0, 19), timeZone: "UTC" });

function toGraph(e: LocalEvent, tz: string, transactionId?: string) {
  const timing = e.all_day
    ? {
        isAllDay: true,
        start: { dateTime: `${dayIn(e.starts_at, tz)}T00:00:00`, timeZone: tz },
        end: { dateTime: `${addDays(dayIn(e.ends_at > e.starts_at ? e.ends_at : e.starts_at, tz), 1)}T00:00:00`, timeZone: tz },
      }
    : { isAllDay: false, start: graphTime(e.starts_at), end: graphTime(e.ends_at) };
  return {
    subject: e.title, body: { contentType: "text", content: describe(e) }, location: { displayName: e.location ?? "" },
    ...timing, ...(transactionId ? { transactionId } : {}),
  };
}

// Graph times are wall-clock times in the zone it names (UTC, or the zone in
// the Prefer header); fall back to the person's zone when it isn't one we know.
function instant(t: GraphTime | undefined, tz: string) {
  if (!t?.dateTime) return null;
  const day = t.dateTime.slice(0, 10), time = t.dateTime.slice(11, 16);
  if (!t.timeZone || t.timeZone === "UTC" || t.timeZone === "tzone://Microsoft/Utc") return new Date(`${day}T${t.dateTime.slice(11, 19)}Z`).toISOString();
  return zoned(day, time, validZone(t.timeZone) ? t.timeZone : tz);
}

// Outlook may send the body back as HTML even when Redial wrote plain text.
const plain = (b: GraphEvent["body"]) => {
  const c = b?.content ?? "";
  if (b?.contentType?.toLowerCase() !== "html") return c;
  return c.replace(/<br\s*\/?>/gi, "\n").replace(/<\/(p|div)>/gi, "\n").replace(/<[^>]+>/g, "")
    .replace(/&nbsp;/g, " ").replace(/&amp;/g, "&").replace(/&lt;/g, "<").replace(/&gt;/g, ">").replace(/&quot;/g, '"').replace(/&#39;/g, "'")
    .replace(/\n{3,}/g, "\n\n").trim();
};

function fromGraph(g: GraphEvent, tz: string) {
  let start: string | null, end: string | null;
  const allDay = Boolean(g.isAllDay);
  if (allDay) {
    // All-day events are whole days; the end is midnight after the last day.
    const first = g.start?.dateTime?.slice(0, 10), after = g.end?.dateTime?.slice(0, 10);
    if (!first) return null;
    const last = after ? addDays(after, -1) : first;
    start = zoned(first, "00:00", tz);
    end = zoned(last >= first ? last : first, "23:59", tz);
  } else {
    start = instant(g.start, tz);
    end = instant(g.end, tz) ?? start;
  }
  if (!start || !end) return null;
  return {
    title: (g.subject?.trim() || "(No title)").slice(0, 200), starts_at: start, ends_at: end < start ? start : end, all_day: allDay,
    location: g.location?.displayName?.trim().slice(0, 300) || null, ...undescribe(plain(g.body)),
  };
}

// The Redial event an Outlook event came from, if Redial created it.
const redialIdOf = (g: GraphEvent) => {
  const id = g.transactionId?.split(".")[0];
  return id && UUID.test(id) ? id : null;
};

// ---------------------------------------------------------------------------
// Graph API
// ---------------------------------------------------------------------------
async function call(token: string, url: string, init?: RequestInit & { tz?: string }) {
  return fetch(url.startsWith("http") ? url : `${API}${url}`, {
    ...init, cache: "no-store",
    headers: {
      authorization: `Bearer ${token}`, "content-type": "application/json",
      prefer: `outlook.body-content-type="text", odata.maxpagesize=100${init?.tz ? `, outlook.timezone="${init.tz}"` : ""}`,
      ...init?.headers,
    },
  });
}

const remoteOf = (g: GraphEvent, tz: string): RemoteEvent => {
  const removed = Boolean(g["@removed"] || g.isCancelled);
  return { id: g.id, removed, updated: g.lastModifiedDateTime ?? null, redialId: redialIdOf(g), row: removed ? null : fromGraph(g, tz) };
};

// Outlook for the engine: 100 events a page, at most 100 pages (10,000).
function outlook(token: string, tz: string): Provider {
  const saved = async (res: Response, e: LocalEvent) => {
    if (!res.ok) throw new Error(`Outlook said ${res.status} for "${e.title}".`);
    const g = (await res.json()) as GraphEvent;
    return { id: g.id, updated: g.lastModifiedDateTime ?? null };
  };
  return {
    source: "microsoft", name: "Outlook", maxPages: 100,
    async *pages(cursor, { since, until }) {
      const fresh = `/me/calendarView/delta?${new URLSearchParams({ startDateTime: since, endDateTime: until })}`;
      let url = cursor ?? fresh, restarted = !cursor;
      for (;;) {
        const res = await call(token, url, { tz });
        if (res.status === 410 && !restarted) { restarted = true; url = fresh; continue; } // delta expired: full window
        if (!res.ok) throw new Error(`Outlook said ${res.status}.`);
        const body = (await res.json()) as { value?: GraphEvent[]; "@odata.nextLink"?: string; "@odata.deltaLink"?: string };
        yield { items: (body.value ?? []).map((g) => remoteOf(g, tz)), cursor: body["@odata.deltaLink"] };
        if (body["@odata.deltaLink"] || !body["@odata.nextLink"]) return;
        url = body["@odata.nextLink"];
      }
    },
    // Recreating one deleted in Outlook needs a fresh transactionId (Outlook may remember the old one).
    create: async (e, again) => saved(await call(token, "/me/calendar/events", { method: "POST", body: JSON.stringify(toGraph(e, tz, again ? `${e.id}.${Date.now()}` : e.id)) }), e),
    async update(e, remoteId) {
      const res = await call(token, `/me/events/${encodeURIComponent(remoteId)}`, { method: "PATCH", body: JSON.stringify(toGraph(e, tz)) });
      return res.status === 404 || res.status === 410 ? null : saved(res, e);
    },
  };
}

async function connectionFor(db: Db, userId: string): Promise<Connection | null> {
  const { data } = await db.from("account_connections").select(CONNECTION_COLS).eq("user_id", userId).eq("provider", "microsoft").maybeSingle();
  return (data as Connection | null) ?? null;
}

// ---------------------------------------------------------------------------
// Push on save / delete (called by the calendar actions; never throws)
// ---------------------------------------------------------------------------
export async function msPushEventChange(db: Db, userId: string, eventId: string) {
  if (syncOff()) return;
  try {
    const c = await connectionFor(db, userId);
    if (!c || c.status !== "active" || !c.workspace_id) return;
    const { data: e } = await db.from("calendar_events").select(LOCAL_COLS).eq("id", eventId).maybeSingle();
    if (!e || (e as LocalEvent).workspace_id !== c.workspace_id) return;
    const { data: link } = await db.from("calendar_sync_links").select("*").eq("connection_id", c.id).eq("event_id", eventId).maybeSingle();
    await pushOne(outlook(await msAccessToken(db, c), await timezoneOf(db, userId)), dbStore(db, c), e as LocalEvent, (link as Link | null) ?? undefined);
  } catch (err) {
    console.error("[outlook-calendar] push failed:", err instanceof Error ? err.message : err);
  }
}

// After a Redial event is deleted (links read beforehand with linksForEvent).
export async function msPushDeletes(db: Db, userId: string, links: Pick<Link, "connection_id" | "google_event_id">[]) {
  if (syncOff()) return;
  try {
    const c = await connectionFor(db, userId);
    const mine = links.filter((l) => l.connection_id === c?.id);
    if (!c || c.status !== "active" || !mine.length) return;
    const token = await msAccessToken(db, c);
    for (const l of mine) await call(token, `/me/events/${encodeURIComponent(l.google_event_id)}`, { method: "DELETE" });
  } catch (err) {
    console.error("[outlook-calendar] delete failed:", err instanceof Error ? err.message : err);
  }
}

// ---------------------------------------------------------------------------
// Full two-way sync (dryRun: report only; force: past the new-event limit)
// ---------------------------------------------------------------------------
export async function syncOutlookCalendar(db: Db, userId: string, opt: SyncOptions = {}): Promise<SyncResult> {
  const out: SyncResult = { pushed: 0, pulled: 0, removed: 0 };
  if (syncOff()) return { ...out, error: SYNC_OFF_MESSAGE };
  const c = await connectionFor(db, userId);
  if (!c) return { ...out, error: "Outlook isn't connected." };
  if (!c.workspace_id) return { ...out, error: "Pick which Redial calendar to sync." };
  try {
    return await runSync(outlook(await msAccessToken(db, c), await timezoneOf(db, userId)), dbStore(db, c), opt);
  } catch (e) {
    const message = e instanceof MicrosoftAuthError && (e.code === "invalid_grant" || e.code === "interaction_required")
      ? "Microsoft access was removed or expired. Reconnect Outlook."
      : e instanceof Error ? e.message.slice(0, 300) : "Sync failed.";
    await db.from("account_connections").update({ last_error: message, last_synced_at: new Date().toISOString() }).eq("id", c.id);
    return { ...out, error: message };
  }
}

// ---------------------------------------------------------------------------
// Undo: remove the events Redial added to Outlook
// ---------------------------------------------------------------------------
// Deletes from Outlook only events Redial created (their transactionId names
// the linked Redial event), checked with Microsoft first, 20 per batch call.
// Events that came from Outlook stay. Redial's own events aren't touched.
// Runs whatever the connection's status, so a paused connection can be
// cleaned up without syncing again.
type BatchReply = { responses?: { id: string; status: number; body?: GraphEvent; headers?: Record<string, string> }[] };

async function batch(token: string, requests: { id: string; method: string; url: string }[]) {
  const res = await fetch(`${API}/$batch`, {
    method: "POST", cache: "no-store", headers: { authorization: `Bearer ${token}`, "content-type": "application/json" },
    body: JSON.stringify({ requests }),
  });
  if (!res.ok) throw new Error(`Outlook said ${res.status}.`);
  return ((await res.json()) as BatchReply).responses ?? [];
}
const pause = (ms: number) => new Promise((r) => setTimeout(r, ms));

export async function msRemoveAddedEvents(db: Db, userId: string): Promise<{ removed: number; kept: number; error?: string }> {
  const c = await connectionFor(db, userId);
  if (!c) return { removed: 0, kept: 0, error: "Outlook isn't connected." };
  let removed = 0, kept = 0;
  try {
    const token = await msAccessToken(db, c);
    const links = await allRows<Link>((from, to) => db.from("calendar_sync_links").select("*").eq("connection_id", c.id).range(from, to));
    const gone: string[] = []; // Outlook IDs whose link can be dropped

    // Run batches, retrying the ones Microsoft asks to slow down on.
    async function each(items: Link[], make: (l: Link) => { method: string; url: string }, onReply: (l: Link, status: number, body?: GraphEvent) => void) {
      let todo = items;
      for (let round = 0; round < 5 && todo.length; round++) {
        const retry: Link[] = [];
        for (let i = 0; i < todo.length; i += 20) {
          const part = todo.slice(i, i + 20);
          const replies = await batch(token, part.map((l, n) => ({ id: String(n), ...make(l) })));
          for (const r of replies) {
            const l = part[Number(r.id)];
            if (!l) continue;
            if (r.status === 429 || r.status === 503) retry.push(l); else onReply(l, r.status, r.body);
          }
        }
        todo = retry;
        if (todo.length) await pause(2000 * (round + 1));
      }
      kept += todo.length; // still throttled after five tries: left for next time
    }

    // 1. Ask Outlook which of the linked events Redial created.
    const mine: Link[] = [];
    await each(links, (l) => ({ method: "GET", url: `/me/events/${encodeURIComponent(l.google_event_id)}?$select=id,transactionId` }), (l, status, body) => {
      if (status === 404) gone.push(l.google_event_id);
      else if (status === 200 && body && redialIdOf(body) === l.event_id) mine.push(l);
      else kept++;
    });

    // 2. Delete those.
    await each(mine, (l) => ({ method: "DELETE", url: `/me/events/${encodeURIComponent(l.google_event_id)}` }), (l, status) => {
      if (status === 204 || status === 404) { gone.push(l.google_event_id); removed++; } else kept++;
    });

    // 3. Forget the links to events no longer in Outlook (so a later sync doesn't recreate them blindly).
    for (let i = 0; i < gone.length; i += 200) {
      const { error } = await db.from("calendar_sync_links").delete().eq("connection_id", c.id).in("google_event_id", gone.slice(i, i + 200));
      if (error) throw new Error("Couldn't update the sync links.");
    }
    const { error } = await db.from("account_connections").update({ sync_token: null }).eq("id", c.id);
    if (error) throw new Error("Couldn't update the sync status.");
    return { removed, kept };
  } catch (e) {
    const message = e instanceof MicrosoftAuthError ? "Microsoft access was removed or expired. Reconnect Outlook." : e instanceof Error ? e.message.slice(0, 300) : "Couldn't remove the events.";
    return { removed, kept, error: message };
  }
}
