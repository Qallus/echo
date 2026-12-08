import { test } from "node:test";
import assert from "node:assert/strict";
import { allRows, CREATE_LIMIT, runSync, type EventRow, type LocalEvent, type Link, type Provider, type RemoteEvent, type Source, type Store } from "./sync-engine.ts";

// The calendar sync engine against a fake calendar and a fake database.
// Never touches a real Google or Outlook calendar. Run with: npm test

const NOW = Date.parse("2026-12-08T18:00:00Z");
const at = (days: number, hour = 9) => new Date(NOW + days * 86400000 + (hour - 18) * 3600000).toISOString();
const uuid = (n: number) => `00000000-0000-4000-8000-${String(n).padStart(12, "0")}`;
const row = (title: string, day: number): EventRow => ({ title, starts_at: at(day), ends_at: at(day, 10), all_day: false, location: null, notes: null, attendees: [] });

// ---------------------------------------------------------------------------
// Fakes
// ---------------------------------------------------------------------------
class FakeDb {
  connectionId = "conn-1";
  savedCursor: string | null = null;
  events = new Map<string, LocalEvent>();
  links = new Map<string, Link>(); // by event_id
  lockedUntil = 0;
  writes = 0;
  failSaveLink = false;
  private next = 1000;

  add(title: string, day: number, source: Source, id = uuid(this.next++)) {
    this.events.set(id, { id, workspace_id: "ws-1", ...row(title, day), updated_at: new Date(NOW - 86400000).toISOString(), source });
    return id;
  }
  async lock() { if (this.lockedUntil > Date.now()) return false; this.lockedUntil = Date.now() + 300000; return true; }
  async unlock() { this.lockedUntil = 0; }
  // The Store the engine sees (the `links` field above holds the data).
  get store(): Store {
    return {
      connectionId: this.connectionId, savedCursor: this.savedCursor,
      lock: () => this.lock(), unlock: () => this.unlock(),
      links: async () => [...this.links.values()],
      locals: async ({ since, until }) => [...this.events.values()].filter((e) => e.ends_at >= since && e.starts_at <= until),
      eventsById: async (ids) => new Map(ids.filter((id) => this.events.has(id)).map((id) => [id, { updated_at: this.events.get(id)!.updated_at }])),
      insertEvent: async (r) => { this.writes++; const id = uuid(this.next++); this.events.set(id, { id, workspace_id: "ws-1", ...r, updated_at: new Date().toISOString() }); return id; },
      updateEvent: async (id, r) => { this.writes++; const e = this.events.get(id)!; this.events.set(id, { ...e, ...r, updated_at: new Date().toISOString() }); },
      deleteEvent: async (id) => { this.writes++; this.events.delete(id); this.links.delete(id); },
      saveLink: async (l) => {
        if (this.failSaveLink) throw new Error("Couldn't save a sync link. Nothing more was synced.");
        this.writes++;
        for (const [k, v] of this.links) if (v.google_event_id === l.google_event_id && k !== l.event_id) throw new Error("duplicate google_event_id");
        this.links.set(l.event_id, l);
      },
      dropLink: async (id) => { this.writes++; this.links.delete(id); },
      finish: async (cursor) => { this.writes++; this.savedCursor = cursor ?? this.savedCursor; },
      hold: async () => {},
    };
  }
}

class FakeCalendar implements Provider {
  source = "google" as const;
  name = "Google Calendar";
  maxPages = 40;
  events = new Map<string, RemoteEvent>();
  created = 0;
  reads = 0;
  pageSize = 250;
  private next = 1;

  add(title: string, day: number, redialId: string | null = null) {
    const id = `g${this.next++}`;
    this.events.set(id, { id, removed: false, updated: new Date(NOW - 3600000).toISOString(), redialId, row: row(title, day) });
    return id;
  }
  // Always the whole calendar (the worst case: a full refresh every run).
  async *pages() {
    this.reads++;
    const all = [...this.events.values()];
    for (let i = 0; i < all.length || i === 0; i += this.pageSize) {
      const last = i + this.pageSize >= all.length;
      yield { items: all.slice(i, i + this.pageSize), cursor: last ? "cursor-1" : undefined };
    }
  }
  async create(e: LocalEvent) {
    this.created++;
    const id = this.add(e.title, 0, e.id);
    const g = this.events.get(id)!;
    g.row = { title: e.title, starts_at: e.starts_at, ends_at: e.ends_at, all_day: e.all_day, location: e.location, notes: e.notes, attendees: [] };
    g.updated = new Date().toISOString();
    return { id, updated: g.updated };
  }
  async update(e: LocalEvent, remoteId: string) {
    const g = this.events.get(remoteId);
    if (!g) return null;
    g.updated = new Date().toISOString();
    return { id: remoteId, updated: g.updated };
  }
}

const sync = (cal: FakeCalendar, db: FakeDb, opt = {}) => runSync(cal, db.store, { now: NOW, ...opt });

// ---------------------------------------------------------------------------
// The five cases from the incident review
// ---------------------------------------------------------------------------
test("two runs in a row: the second creates nothing", async () => {
  const cal = new FakeCalendar(), db = new FakeDb();
  cal.add("Dentist", 1); cal.add("Team call", 2); cal.add("Bank payment", 5);
  db.add("Booking made in Redial", 3, "redial");

  const first = await sync(cal, db);
  assert.equal(first.error, undefined);
  assert.equal(first.pulled, 3);
  assert.equal(first.pushed, 1);
  assert.equal(db.events.size, 4);
  assert.equal(cal.events.size, 4);

  const second = await sync(cal, db);
  assert.equal(second.error, undefined);
  assert.deepEqual([second.pulled, second.pushed, second.removed, second.relinked], [0, 0, 0, 0]);
  assert.equal(db.events.size, 4, "no new events in Redial");
  assert.equal(cal.events.size, 4, "no new events in Google");
});

test("a failed link write stops the run before anything is sent", async () => {
  const cal = new FakeCalendar(), db = new FakeDb();
  cal.add("Dentist", 1);
  db.add("Booking made in Redial", 3, "redial");
  db.failSaveLink = true;

  await assert.rejects(sync(cal, db), /sync link/);
  assert.equal(cal.created, 0, "nothing was sent to Google");
  assert.equal(db.lockedUntil, 0, "the lock was released");
});

test("an overlapping run exits without writing", async () => {
  const cal = new FakeCalendar(), db = new FakeDb();
  cal.add("Dentist", 1);
  db.add("Booking made in Redial", 3, "redial");
  db.lockedUntil = Date.now() + 60000; // another run holds the lock

  const res = await sync(cal, db);
  assert.equal(res.busy, true);
  assert.equal(db.writes, 0);
  assert.equal(cal.reads, 0, "Google wasn't even read");
  assert.equal(cal.created, 0);

  // Two started at the same moment: one runs, the other steps aside.
  db.lockedUntil = 0;
  const [a, b] = await Promise.all([sync(cal, db), sync(cal, db)]);
  assert.equal([a, b].filter((r) => r.busy).length, 1);
  assert.equal(db.events.size, 2);
  assert.equal(cal.events.size, 2);
});

test("a lost link is relinked, not copied", async () => {
  const cal = new FakeCalendar(), db = new FakeDb();
  // An event Redial made and sent to Google; the link was lost.
  const made = db.add("Booking made in Redial", 3, "redial");
  cal.add("Booking made in Redial", 3, made);
  // An event brought in from Google earlier; the link was lost.
  db.add("Dentist", 1, "google");
  cal.add("Dentist", 1);

  const res = await sync(cal, db);
  assert.equal(res.error, undefined);
  assert.equal(res.relinked, 2);
  assert.equal(res.pulled, 0, "nothing copied into Redial");
  assert.equal(cal.created, 0, "nothing copied into Google");
  assert.equal(db.events.size, 2);
  assert.equal(cal.events.size, 2);
  assert.equal(db.links.size, 2);
});

test("more than 1,000 links still match", async () => {
  const cal = new FakeCalendar(), db = new FakeDb();
  for (let i = 0; i < 1500; i++) {
    const g = cal.add(`Event ${i}`, (i % 80) + 1);
    const id = db.add(`Event ${i}`, (i % 80) + 1, "google");
    db.links.set(id, { connection_id: "conn-1", event_id: id, google_event_id: g, google_updated: cal.events.get(g)!.updated, synced_at: new Date(NOW).toISOString() });
  }
  const res = await sync(cal, db);
  assert.equal(res.error, undefined);
  assert.deepEqual([res.pulled, res.pushed, res.relinked], [0, 0, 0]);
  assert.equal(db.events.size, 1500);
  assert.equal(cal.events.size, 1500);
});

test("reading rows: every page is read, past 1,000", async () => {
  const rows = Array.from({ length: 2500 }, (_, i) => i);
  const got = await allRows<number>(async (from, to) => ({ data: rows.slice(from, to + 1), error: null }));
  assert.equal(got.length, 2500);
});

test("reading rows: an error or too many rows stops instead of returning part", async () => {
  await assert.rejects(allRows(async () => ({ data: null, error: new Error("boom") })), /Couldn't read/);
  const full = Array.from({ length: 1000 }, (_, i) => i);
  await assert.rejects(allRows(async () => ({ data: full, error: null }), 3000), /Too many/);
});

// ---------------------------------------------------------------------------
// The other safety rules
// ---------------------------------------------------------------------------
test(`more than ${CREATE_LIMIT} new events waits for "Sync anyway"; a dry run changes nothing`, async () => {
  const cal = new FakeCalendar(), db = new FakeDb();
  for (let i = 0; i < CREATE_LIMIT + 10; i++) cal.add(`Event ${i}`, (i % 80) + 1);

  const dry = await sync(cal, db, { dryRun: true });
  assert.equal(dry.dryRun, true);
  assert.equal(dry.plan?.bringIn, CREATE_LIMIT + 10);
  assert.equal(db.writes, 0);

  const held = await sync(cal, db);
  assert.equal(held.needsConfirm, true);
  assert.equal(db.events.size, 0);

  const forced = await sync(cal, db, { force: true });
  assert.equal(forced.pulled, CREATE_LIMIT + 10);
  assert.equal(db.events.size, CREATE_LIMIT + 10);
});

test("events from Google or Outlook are never sent out as new", async () => {
  const cal = new FakeCalendar(), db = new FakeDb();
  db.add("From Outlook", 2, "microsoft");
  db.add("From Google, link lost, gone from Google", 4, "google");
  const res = await sync(cal, db);
  assert.equal(res.pushed, 0);
  assert.equal(cal.created, 0);
});

test("too many pages from the provider stops the run with nothing changed", async () => {
  const cal = new FakeCalendar(), db = new FakeDb();
  cal.maxPages = 2; cal.pageSize = 10;
  for (let i = 0; i < 30; i++) cal.add(`Event ${i}`, 1);
  await assert.rejects(sync(cal, db), /more changes than Redial syncs at once/);
  assert.equal(db.writes, 0);
  assert.equal(db.lockedUntil, 0);
});

test("events outside the window (30 days back, 90 ahead) aren't brought in", async () => {
  const cal = new FakeCalendar(), db = new FakeDb();
  cal.add("Next year", 200); cal.add("Long ago", -60); cal.add("Next week", 7);
  const res = await sync(cal, db);
  assert.equal(res.pulled, 1);
});

test("deleted there: moves to a remaining copy, or is removed when there's none", async () => {
  const cal = new FakeCalendar(), db = new FakeDb();
  const linkTo = (eventId: string, g: string) =>
    db.links.set(eventId, { connection_id: "conn-1", event_id: eventId, google_event_id: g, google_updated: cal.events.get(g)!.updated, synced_at: new Date(NOW).toISOString() });
  const cancel = (g: string) => { const e = cal.events.get(g)!; e.removed = true; e.row = null; e.updated = new Date(NOW).toISOString(); };

  // Made in Redial (from a recording); its linked Google copy was deleted, another copy remains.
  const made = db.add("A1Z Tint opening", 20, "redial");
  const g1 = cal.add("A1Z Tint opening", 20, made); linkTo(made, g1); cancel(g1);
  cal.add("A1Z Tint opening", 20, made);
  // Brought in from Google; the person deleted one of two identical copies there.
  const dentist = db.add("Dentist", 1, "google");
  const g3 = cal.add("Dentist", 1); linkTo(dentist, g3); cancel(g3);
  cal.add("Dentist", 1);
  // Really deleted in Google: no copy left.
  const lunch = db.add("Lunch", 2, "google");
  const g5 = cal.add("Lunch", 2); linkTo(lunch, g5); cancel(g5);

  const res = await sync(cal, db);
  assert.equal(res.error, undefined);
  assert.equal(res.relinked, 2, "the two with a remaining copy moved to it");
  assert.equal(res.removed, 1, "only Lunch was removed");
  assert.equal(res.pulled, 0, "nothing copied into Redial");
  assert.equal(cal.created, 0, "nothing copied into Google");
  assert.ok(db.events.has(made) && db.events.has(dentist) && !db.events.has(lunch));
});
