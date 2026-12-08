import "server-only";
import { CONNECTION_COLS, type Connection } from "@/lib/google/oauth";
import { addDays, allRows, dayIn, describe, inWindow, LOCAL_COLS, ms, packToken, syncOff, SYNC_OFF_MESSAGE, timezoneOf, undescribe, unpackToken, validZone, windowEnd, windowStart, zoned, type Db, type LocalEvent, type Link, type SyncResult } from "@/lib/calendar/sync-shared";
import { msAccessToken, MicrosoftAuthError } from "./oauth";

// Two-way sync between a person's Redial calendar (one workspace, Personal by
// default) and their main Outlook calendar, through Microsoft Graph. Works
// the same way as the Google sync and runs as the signed-in person:
// - push: a Redial event saved or deleted goes to Outlook right away.
// - sync: pull Outlook's changes since the last sync (Graph delta link, kept
//   in sync_token), then send Redial events Outlook hasn't seen or that
//   changed. When both sides changed the same event, the newer edit wins.
// Redial never sends invitations: attendees stay as names in the notes.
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

async function pushOne(db: Db, c: Connection, token: string, e: LocalEvent, link: Link | undefined, tz: string) {
  let res = link
    ? await call(token, `/me/events/${encodeURIComponent(link.google_event_id)}`, { method: "PATCH", body: JSON.stringify(toGraph(e, tz)) })
    : await call(token, "/me/calendar/events", { method: "POST", body: JSON.stringify(toGraph(e, tz, e.id)) });
  // Deleted in Outlook: recreate (a fresh transactionId, as Outlook may remember the old one).
  if (link && (res.status === 404 || res.status === 410)) {
    res = await call(token, "/me/calendar/events", { method: "POST", body: JSON.stringify(toGraph(e, tz, `${e.id}.${Date.now()}`)) });
  }
  if (!res.ok) throw new Error(`Outlook said ${res.status} for "${e.title}".`);
  const g = (await res.json()) as GraphEvent;
  await db.from("calendar_sync_links").upsert({ connection_id: c.id, event_id: e.id, google_event_id: g.id, google_updated: g.lastModifiedDateTime ?? null, synced_at: new Date().toISOString() });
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
    await pushOne(db, c, await msAccessToken(db, c), e as LocalEvent, (link as Link | null) ?? undefined, await timezoneOf(db, userId));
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
// Full two-way sync
// ---------------------------------------------------------------------------
export async function syncOutlookCalendar(db: Db, userId: string): Promise<SyncResult> {
  const out: SyncResult = { pushed: 0, pulled: 0, removed: 0 };
  if (syncOff()) return { ...out, error: SYNC_OFF_MESSAGE };
  const c = await connectionFor(db, userId);
  if (!c) return { ...out, error: "Outlook isn't connected." };
  if (!c.workspace_id) return { ...out, error: "Pick which Redial calendar to sync." };
  try {
    const token = await msAccessToken(db, c);
    const tz = await timezoneOf(db, userId);
    // The delta window is fixed when it starts, so it's refreshed weekly (see packToken).
    const since = windowStart(), until = windowEnd();
    const fresh = () => `/me/calendarView/delta?${new URLSearchParams({ startDateTime: since, endDateTime: until })}`;

    const links = await allRows<Link>((from, to) => db.from("calendar_sync_links").select("*").eq("connection_id", c.id).range(from, to));
    const byEvent = new Map(links.map((l) => [l.event_id, l]));
    const byRemote = new Map(links.map((l) => [l.google_event_id, l]));

    // 1. Pull Outlook's changes first (so a newer Outlook edit isn't overwritten).
    const saved = unpackToken(c.sync_token); // none, or a week old: a full refresh of the window
    let url = saved ?? fresh();
    let saveLink: string | null = null;
    let restarted = !saved;
    const touched = new Set<string>();
    for (let page = 0; page < 20; page++) {
      const res = await call(token, url, { tz });
      if (res.status === 410 && !restarted) { restarted = true; url = fresh(); page = -1; continue; } // delta expired: start over once
      if (!res.ok) throw new Error(`Outlook said ${res.status}.`);
      const body = (await res.json()) as { value?: GraphEvent[]; "@odata.nextLink"?: string; "@odata.deltaLink"?: string };
      for (const g of body.value ?? []) {
        const link = byRemote.get(g.id);
        if (g["@removed"] || g.isCancelled) {
          if (link) { await db.from("calendar_events").delete().eq("id", link.event_id); out.removed++; }
          continue;
        }
        const row = fromGraph(g, tz);
        if (!row) continue;
        const remoteUpdated = g.lastModifiedDateTime ?? new Date().toISOString();
        if (link) {
          if (link.google_updated && ms(remoteUpdated) <= ms(link.google_updated)) continue; // nothing new
          const { data: local } = await db.from("calendar_events").select("updated_at").eq("id", link.event_id).maybeSingle();
          if (local && ms(local.updated_at) > ms(link.synced_at) && ms(local.updated_at) > ms(remoteUpdated)) continue; // Redial's edit is newer: pushed below
          await db.from("calendar_events").update(row).eq("id", link.event_id);
          await db.from("calendar_sync_links").update({ google_updated: remoteUpdated, synced_at: new Date().toISOString() }).eq("connection_id", c.id).eq("event_id", link.event_id);
          touched.add(link.event_id);
          out.pulled++;
        } else {
          if (!inWindow(row.starts_at, row.ends_at)) continue; // outside the 90-day window
          // An event Redial pushed earlier but lost the link to: relink, don't copy.
          const own = redialIdOf(g);
          const { data: made } = own && byEvent.has(own) ? { data: null } : await db.from("calendar_events").insert({ ...row, workspace_id: c.workspace_id, kind: "event" }).select("id").single();
          const eventId = made?.id ?? own;
          if (!eventId) continue;
          const now = new Date().toISOString();
          await db.from("calendar_sync_links").upsert({ connection_id: c.id, event_id: eventId, google_event_id: g.id, google_updated: remoteUpdated, synced_at: now });
          byEvent.set(eventId, { connection_id: c.id, event_id: eventId, google_event_id: g.id, google_updated: remoteUpdated, synced_at: now });
          touched.add(eventId);
          if (made) out.pulled++;
        }
      }
      if (body["@odata.deltaLink"]) { saveLink = body["@odata.deltaLink"]; break; }
      if (!body["@odata.nextLink"]) break;
      url = body["@odata.nextLink"];
      saveLink = url; // a big first sync carries on from here next time
    }

    // 2. Push Redial events in the window that Outlook hasn't seen or that changed since.
    const locals = await allRows<LocalEvent>((from, to) => db.from("calendar_events").select(LOCAL_COLS).eq("workspace_id", c.workspace_id!).gte("ends_at", since).lte("starts_at", until).order("starts_at").range(from, to));
    for (const e of locals) {
      if (touched.has(e.id)) continue;
      const link = byEvent.get(e.id);
      if (link && ms(e.updated_at) <= ms(link.synced_at)) continue;
      await pushOne(db, c, token, e, link, tz);
      out.pushed++;
    }

    await db.from("account_connections").update({
      sync_token: (saveLink ? packToken(saveLink) : null) ?? c.sync_token, status: "active", last_error: null, last_synced_at: new Date().toISOString(),
    }).eq("id", c.id);
    return out;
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
      await db.from("calendar_sync_links").delete().eq("connection_id", c.id).in("google_event_id", gone.slice(i, i + 200));
    }
    await db.from("account_connections").update({ sync_token: null }).eq("id", c.id);
    return { removed, kept };
  } catch (e) {
    const message = e instanceof MicrosoftAuthError ? "Microsoft access was removed or expired. Reconnect Outlook." : e instanceof Error ? e.message.slice(0, 300) : "Couldn't remove the events.";
    return { removed, kept, error: message };
  }
}
