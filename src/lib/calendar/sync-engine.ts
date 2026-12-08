// The calendar sync engine, shared by Google and Outlook. It has no server
// imports so it can be tested with a fake calendar and a fake database
// (sync-engine.test.ts). The provider files supply a Provider (talks to
// Google or Outlook) and a Store (talks to the database).
//
// Safety rules (after the Nov 24 - Dec 5 duplicate incident):
// 1. Every database write is checked: a failure throws and the run stops
//    before anything is sent out.
// 2. A lost link is found again, never copied: by the Redial event ID that
//    Redial stamps on what it creates, or by an identical unlinked event
//    brought in earlier from the same calendar.
// 3. One run per connection at a time (Store.lock); push-on-save uses it too.
// 4. Reading is finished before anything is written. If the provider sends
//    more pages than the limit, the run stops without writing.
// 5. More than CREATE_LIMIT new events (in Redial or in the provider) stops
//    the run until the person says "Sync anyway". A dry run only reports.
// 6. Only events made in Redial are created in a provider. Events brought in
//    from Google never go to Outlook (or the other way), and an event that
//    lost its link is never sent back out as a new one.

export const PAST_DAYS = 30;
export const AHEAD_DAYS = 90;
export const CREATE_LIMIT = 50;
export const LOCK_MINUTES = 5;
const DAY = 86400000;

export type Source = "redial" | "google" | "microsoft";
export type LocalEvent = {
  id: string; workspace_id: string; title: string; starts_at: string; ends_at: string; all_day: boolean;
  location: string | null; notes: string | null; attendees: unknown; updated_at: string; source: Source;
};
// google_event_id holds the provider's event ID (Google or Outlook).
export type Link = { connection_id: string; event_id: string; google_event_id: string; google_updated: string | null; synced_at: string };
export type EventRow = { title: string; starts_at: string; ends_at: string; all_day: boolean; location: string | null; notes: string | null; attendees: string[] };
export type RemoteEvent = { id: string; removed: boolean; updated: string | null; redialId: string | null; row: EventRow | null };
export type Window = { since: string; until: string };

export type Provider = {
  source: "google" | "microsoft";
  name: string;
  maxPages: number;
  // Every change since `saved` (or the whole window without it). The last page carries the cursor to save.
  pages(saved: string | undefined, window: Window): AsyncIterable<{ items: RemoteEvent[]; cursor?: string }>;
  create(e: LocalEvent, again?: boolean): Promise<{ id: string; updated: string | null }>;
  update(e: LocalEvent, remoteId: string): Promise<{ id: string; updated: string | null } | null>; // null: gone there
};

// Every method throws on a database error.
export type Store = {
  connectionId: string;
  savedCursor: string | null;
  lock(): Promise<boolean>;
  unlock(): Promise<void>;
  links(): Promise<Link[]>;
  locals(window: Window): Promise<LocalEvent[]>;
  eventsById(ids: string[]): Promise<Map<string, { updated_at: string }>>; // only this workspace's
  insertEvent(row: EventRow & { source: Source }): Promise<string>;
  updateEvent(id: string, row: EventRow): Promise<void>;
  deleteEvent(id: string): Promise<void>;
  saveLink(link: Link): Promise<void>;
  dropLink(eventId: string): Promise<void>;
  finish(cursor: string | null): Promise<void>; // saved cursor, status active, last synced now
  hold(message: string): Promise<void>; // waiting for the person (too many new events)
};

export type SyncPlan = { bringIn: number; sendNew: number; update: number; remove: number; relink: number };
export type SyncResult = {
  pushed: number; pulled: number; removed: number; relinked?: number; error?: string;
  busy?: boolean; dryRun?: boolean; needsConfirm?: boolean; plan?: SyncPlan;
};
export type SyncOptions = { dryRun?: boolean; force?: boolean; now?: number };

// ---------------------------------------------------------------------------
// Helpers
// ---------------------------------------------------------------------------
// Database and provider timestamps differ in format, so compare as times.
export const ms = (s: string | null | undefined) => (s ? Date.parse(s) : 0);
export const syncWindow = (now = Date.now()): Window => ({
  since: new Date(now - PAST_DAYS * DAY).toISOString(), until: new Date(now + AHEAD_DAYS * DAY).toISOString(),
});
export const inWindow = (startsAt: string, endsAt: string, now = Date.now()) =>
  ms(endsAt) >= now - PAST_DAYS * DAY && ms(startsAt) <= now + AHEAD_DAYS * DAY;

// The provider's cursor is stored with the date of its next full refresh
// ("<ISO>|<cursor>"), so events that move into the window are picked up
// within a week. A cursor without a date is due now.
const REFRESH_DAYS = 7;
export const packToken = (token: string | null | undefined, now = Date.now()) =>
  token ? `${new Date(now + REFRESH_DAYS * DAY).toISOString()}|${token}` : null;
export function unpackToken(stored: string | null | undefined, now = Date.now()): string | undefined {
  if (!stored) return undefined;
  const bar = stored.indexOf("|");
  const due = bar > 0 ? Date.parse(stored.slice(0, bar)) : NaN;
  return Number.isNaN(due) || due <= now ? undefined : stored.slice(bar + 1);
}

// Every row of a query, 1000 at a time (the database API returns at most 1000
// per call). Stops with an error rather than quietly returning part of the
// rows (the cause of the Nov 24 duplicates: links past the first 1000 were
// never seen).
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

const sameKey = (r: Pick<EventRow, "title" | "starts_at" | "ends_at" | "all_day">) => `${r.title}|${ms(r.starts_at)}|${ms(r.ends_at)}|${r.all_day}`;

// ---------------------------------------------------------------------------
// Plan: read everything first, decide, write nothing.
// ---------------------------------------------------------------------------
type Plan = {
  remove: Link[];
  update: { eventId: string; row: EventRow; remote: RemoteEvent }[];
  relink: { eventId: string; remote: RemoteEvent }[];
  bringIn: { row: EventRow; remote: RemoteEvent }[];
  patch: { e: LocalEvent; link: Link }[];
  sendNew: LocalEvent[];
  cursor: string | null;
};

async function makePlan(p: Provider, s: Store, now: number): Promise<Plan> {
  const window = syncWindow(now);
  const links = await s.links();
  const byEvent = new Map(links.map((l) => [l.event_id, l]));
  const byRemote = new Map(links.map((l) => [l.google_event_id, l]));
  const locals = await s.locals(window);
  const localById = new Map(locals.map((e) => [e.id, e]));

  // Read every page before deciding anything. Too many pages: stop.
  const remotes = new Map<string, RemoteEvent>(); // a later change to the same event wins
  let cursor: string | null = null, pages = 0;
  for await (const page of p.pages(unpackToken(s.savedCursor, now), window)) {
    if (++pages > p.maxPages) throw new Error(`${p.name} sent more changes than Redial syncs at once. Nothing was changed.`);
    for (const r of page.items) remotes.set(r.id, r);
    if (page.cursor) cursor = page.cursor;
  }

  // Events this run needs to look at: changed linked ones, and the ones Redial made.
  const ask = new Set<string>();
  for (const r of remotes.values()) {
    const link = byRemote.get(r.id);
    if (link && !r.removed) ask.add(link.event_id);
    else if (!link && r.redialId) ask.add(r.redialId);
  }
  const known = await s.eventsById([...ask]);

  // Unlinked events brought in earlier from this calendar: a lost link to match.
  const orphans = new Map<string, string[]>();
  for (const e of locals) {
    if (byEvent.has(e.id) || e.source !== p.source) continue;
    const k = sameKey(e);
    orphans.set(k, [...(orphans.get(k) ?? []), e.id]);
  }

  const plan: Plan = { remove: [], update: [], relink: [], bringIn: [], patch: [], sendNew: [], cursor };
  const touched = new Set<string>();
  // A deleted-there event with the same title and time, still waiting to be removed.
  const takeGone = (ids: string[] | undefined) => {
    while (ids?.length) { const id = ids.shift()!; if (gone.delete(id)) return id; }
    return undefined;
  };
  const link = (eventId: string, remote: RemoteEvent) => {
    const l: Link = { connection_id: s.connectionId, event_id: eventId, google_event_id: remote.id, google_updated: remote.updated, synced_at: new Date(now).toISOString() };
    byEvent.set(eventId, l); byRemote.set(remote.id, l); touched.add(eventId);
  };

  // Deleted there. Decided after the loop: if another copy of the same event
  // is still there (a duplicate the person cleaned up), Redial's event moves
  // to that copy instead of being deleted.
  const gone = new Map<string, Link>();
  const goneByKey = new Map<string, string[]>();
  for (const r of remotes.values()) {
    const l = r.removed ? byRemote.get(r.id) : undefined;
    if (!l || gone.has(l.event_id)) continue;
    gone.set(l.event_id, l);
    const e = localById.get(l.event_id);
    if (e) goneByKey.set(sameKey(e), [...(goneByKey.get(sameKey(e)) ?? []), e.id]);
  }

  for (const r of remotes.values()) {
    const l = byRemote.get(r.id);
    if (r.removed || !r.row) continue;
    if (l) {
      if (l.google_updated && ms(r.updated) <= ms(l.google_updated)) continue; // nothing new
      const local = known.get(l.event_id);
      if (!local) continue;
      if (ms(local.updated_at) > ms(l.synced_at) && ms(local.updated_at) > ms(r.updated)) continue; // Redial's edit is newer: sent below
      plan.update.push({ eventId: l.event_id, row: r.row, remote: r });
      touched.add(l.event_id);
      continue;
    }
    if (!inWindow(r.row.starts_at, r.row.ends_at, now)) continue;
    // Made by Redial (it carries the Redial event ID).
    if (r.redialId) {
      if (!known.has(r.redialId)) continue; // deleted in Redial (or another calendar's): never copied in
      const old = byEvent.get(r.redialId);
      if (old && !(gone.has(r.redialId) && old.google_event_id !== r.id)) continue; // linked to another copy there: leave this one alone
      gone.delete(r.redialId);
      plan.relink.push({ eventId: r.redialId, remote: r });
      link(r.redialId, r);
      continue;
    }
    // Brought in earlier but lost its link: the same event, unlinked, from this calendar.
    const orphan = takeGone(goneByKey.get(sameKey(r.row))) ?? orphans.get(sameKey(r.row))?.shift();
    if (orphan) {
      plan.relink.push({ eventId: orphan, remote: r });
      link(orphan, r);
      continue;
    }
    plan.bringIn.push({ row: r.row, remote: r });
  }

  // Deleted there and no other copy: delete in Redial too.
  for (const l of gone.values()) { plan.remove.push(l); touched.add(l.event_id); }

  // Redial's side: changed linked events, and new events made in Redial.
  for (const e of locals) {
    if (touched.has(e.id)) continue;
    const l = byEvent.get(e.id);
    if (l) { if (ms(e.updated_at) > ms(l.synced_at)) plan.patch.push({ e, link: l }); continue; }
    if (e.source === "redial") plan.sendNew.push(e);
  }
  return plan;
}

const summary = (plan: Plan): SyncPlan => ({
  bringIn: plan.bringIn.length, sendNew: plan.sendNew.length, update: plan.update.length + plan.patch.length,
  remove: plan.remove.length, relink: plan.relink.length,
});

// ---------------------------------------------------------------------------
// Run
// ---------------------------------------------------------------------------
export async function runSync(p: Provider, s: Store, opt: SyncOptions = {}): Promise<SyncResult> {
  const now = opt.now ?? Date.now();
  const out: SyncResult = { pushed: 0, pulled: 0, removed: 0, relinked: 0 };
  if (!(await s.lock())) return { ...out, busy: true, error: `A ${p.name} sync is already running. Try again in a minute.` };
  try {
    const plan = await makePlan(p, s, now);
    const counts = summary(plan);
    if (opt.dryRun) return { ...out, dryRun: true, plan: counts };
    const creates = counts.bringIn + counts.sendNew;
    if (creates > CREATE_LIMIT && !opt.force) {
      const message = `This sync would add ${creates} events (${counts.bringIn} into Redial, ${counts.sendNew} into ${p.name}). Nothing was changed. Check, then click Sync anyway.`;
      await s.hold(message);
      return { ...out, needsConfirm: true, plan: counts, error: message };
    }

    // Into Redial first. Any failed write stops the run before anything is sent.
    const stamp = () => new Date().toISOString();
    for (const l of plan.remove) { await s.deleteEvent(l.event_id); out.removed++; }
    for (const u of plan.update) {
      await s.updateEvent(u.eventId, u.row);
      await s.saveLink({ connection_id: s.connectionId, event_id: u.eventId, google_event_id: u.remote.id, google_updated: u.remote.updated, synced_at: stamp() });
      out.pulled++;
    }
    for (const r of plan.relink) {
      await s.saveLink({ connection_id: s.connectionId, event_id: r.eventId, google_event_id: r.remote.id, google_updated: r.remote.updated, synced_at: stamp() });
      out.relinked!++;
    }
    for (const b of plan.bringIn) {
      const id = await s.insertEvent({ ...b.row, source: p.source });
      await s.saveLink({ connection_id: s.connectionId, event_id: id, google_event_id: b.remote.id, google_updated: b.remote.updated, synced_at: stamp() });
      out.pulled++;
    }

    // Then out to the provider.
    for (const { e, link } of plan.patch) { if (await send(p, s, e, link)) out.pushed++; }
    for (const e of plan.sendNew) { if (await send(p, s, e)) out.pushed++; }

    await s.finish(plan.cursor ? packToken(plan.cursor, now) : null);
    return out;
  } finally {
    await s.unlock().catch(() => {});
  }
}

// One Redial event out to the provider: changes to a linked event, or a new
// one if Redial made it. Returns whether anything was sent.
async function send(p: Provider, s: Store, e: LocalEvent, link?: Link): Promise<boolean> {
  let res: { id: string; updated: string | null } | null = null;
  if (link) {
    res = await p.update(e, link.google_event_id);
    if (!res) {
      // Deleted there. Recreate only what Redial made; otherwise just forget the link.
      if (e.source !== "redial") { await s.dropLink(e.id); return false; }
      res = await p.create(e, true);
    }
  } else {
    if (e.source !== "redial") return false;
    res = await p.create(e);
  }
  await s.saveLink({ connection_id: s.connectionId, event_id: e.id, google_event_id: res.id, google_updated: res.updated, synced_at: new Date().toISOString() });
  return true;
}

// Push on save: one event, under the same lock as a full sync. If a sync is
// running it's skipped; the next sync sends it (it's new or changed since).
export async function pushOne(p: Provider, s: Store, e: LocalEvent, link?: Link): Promise<"sent" | "skipped" | "busy"> {
  if (!(await s.lock())) return "busy";
  try {
    return (await send(p, s, e, link)) ? "sent" : "skipped";
  } finally {
    await s.unlock().catch(() => {});
  }
}
