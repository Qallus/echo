// Calendar logic for automations, with no database: Wait until, Business
// hours, A/B splits, "On a schedule" and "Date field" triggers, and which
// events a Wait for or Goal block is listening for. Tested in timing.test.ts.

export const WEEKDAYS = ["sun", "mon", "tue", "wed", "thu", "fri", "sat"] as const;
export type Weekday = (typeof WEEKDAYS)[number];

export type LocalParts = { year: number; month: number; day: number; weekday: number; minutes: number };

/** The local date, weekday (0 = Sunday) and minute of the day in a time zone (UTC if unknown). */
export function localParts(now: Date, tz: string): LocalParts {
  let f: Intl.DateTimeFormat;
  try { f = new Intl.DateTimeFormat("en-US", { timeZone: tz, year: "numeric", month: "numeric", day: "numeric", weekday: "short", hour: "2-digit", minute: "2-digit", hourCycle: "h23" }); }
  catch { f = new Intl.DateTimeFormat("en-US", { timeZone: "UTC", year: "numeric", month: "numeric", day: "numeric", weekday: "short", hour: "2-digit", minute: "2-digit", hourCycle: "h23" }); }
  const p = Object.fromEntries(f.formatToParts(now).map((x) => [x.type, x.value]));
  return {
    year: Number(p.year), month: Number(p.month), day: Number(p.day),
    weekday: WEEKDAYS.indexOf(String(p.weekday).slice(0, 3).toLowerCase() as Weekday),
    minutes: (Number(p.hour) % 24) * 60 + Number(p.minute),
  };
}

/** "09:30" → 570. Bad input reads as 9:00. */
export function hhmm(text: unknown): number {
  const m = /^(\d{1,2}):(\d{2})$/.exec(String(text ?? "").trim());
  if (!m) return 540;
  return Math.min(23, Number(m[1])) * 60 + Math.min(59, Number(m[2]));
}

/**
 * The next time the clock in `tz` reads `time` (strictly after now), optionally on a
 * given weekday. Counted in local minutes, so it's right except across a DST change hour.
 */
export function nextLocal(now: Date, tz: string, time: unknown, weekday?: Weekday): Date {
  const p = localParts(now, tz);
  const target = hhmm(time);
  let days = target > p.minutes ? 0 : 1;
  if (weekday) {
    const want = WEEKDAYS.indexOf(weekday);
    days = (want - p.weekday + 7) % 7;
    if (days === 0 && target <= p.minutes) days = 7;
  }
  const delta = days * 1440 + target - p.minutes;
  return new Date(Math.floor(now.getTime() / 60_000) * 60_000 + delta * 60_000);
}

/** `days` from today at `time` on the clock in `tz` (Add to calendar, Video meeting invite). */
export function dayAt(now: Date, tz: string, days: unknown, time: unknown): Date {
  const p = localParts(now, tz);
  const delta = Math.max(0, Math.floor(Number(days) || 0)) * 1440 + hhmm(time) - p.minutes;
  return new Date(Math.floor(now.getTime() / 60_000) * 60_000 + delta * 60_000);
}

const OPEN_DAYS: Record<string, number[]> = { weekdays: [1, 2, 3, 4, 5], everyday: [0, 1, 2, 3, 4, 5, 6], mon_sat: [1, 2, 3, 4, 5, 6] };

/** Is the business open right now? (Business hours block.) */
export function isOpen(now: Date, tz: string, days: unknown, from: unknown, to: unknown): boolean {
  const p = localParts(now, tz);
  if (!(OPEN_DAYS[String(days)] ?? OPEN_DAYS.weekdays).includes(p.weekday)) return false;
  const s = hhmm(from), e = hhmm(to);
  return s < e ? p.minutes >= s && p.minutes < e : p.minutes >= s || p.minutes < e;
}

/** A/B split: the same person always gets the same branch (seeded by enrollment and block). */
export function abPick(seed: string, branches: { out: string; percent: number }[]): string | undefined {
  if (!branches.length) return undefined;
  let h = 2166136261;
  for (let i = 0; i < seed.length; i++) { h ^= seed.charCodeAt(i); h = Math.imul(h, 16777619); }
  const total = branches.reduce((s, b) => s + Math.max(0, b.percent), 0) || 1;
  let roll = ((h >>> 0) % 10_000) / 10_000 * total;
  for (const b of branches) { roll -= Math.max(0, b.percent); if (roll < 0) return b.out; }
  return branches[branches.length - 1].out;
}

const pad = (n: number) => String(n).padStart(2, "0");
const dayKey = (p: LocalParts) => `${p.year}-${pad(p.month)}-${pad(p.day)}`;

/**
 * "On a schedule": the key of the run that's due now (so it runs once), or null when
 * it isn't time yet today. A monthly schedule runs on the 1st.
 */
export function scheduleDue(now: Date, tz: string, cfg: { every?: unknown; weekday?: unknown; time?: unknown }): string | null {
  const p = localParts(now, tz);
  if (p.minutes < hhmm(cfg.time)) return null;
  switch (String(cfg.every)) {
    case "day": return `day:${dayKey(p)}`;
    case "month": return p.day === 1 ? `month:${p.year}-${pad(p.month)}` : null;
    default: return WEEKDAYS[p.weekday] === String(cfg.weekday ?? "mon") ? `week:${dayKey(p)}` : null;
  }
}

/** The month and day (MM-DD) a date field must have for a "Date field" trigger to fire today. */
export function dateTarget(now: Date, tz: string, daysBefore: unknown): string {
  const p = localParts(now, tz);
  const ahead = new Date(Date.UTC(p.year, p.month - 1, p.day) + Math.max(0, Number(daysBefore) || 0) * 86_400_000);
  return `${pad(ahead.getUTCMonth() + 1)}-${pad(ahead.getUTCDate())}`;
}

// Events a Wait for block listens for (automation_events.kind).
export const WAIT_FOR_KINDS: Record<string, string[]> = {
  reply_text: ["text_received"], reply_email: ["email_received"], email_open: ["email_opened", "email_clicked"],
  email_click: ["email_clicked"], booking: ["booking_created"], call_answered: ["call_answered"],
};

/** Does an event reach a Goal block's goal? */
export function goalReached(cfg: { event?: unknown; tag?: unknown }, ev: { kind: string; data: Record<string, unknown> }): boolean {
  switch (String(cfg.event ?? "booked")) {
    case "booked": return ev.kind === "booking_created";
    case "replied": return ev.kind === "text_received" || ev.kind === "email_received";
    case "deal_won": return ev.kind === "deal_stage" && ev.data.stage === "closed_won";
    case "tag": {
      const want = String(cfg.tag ?? "").trim().toLowerCase();
      return Boolean(want) && ev.kind === "tag_added" && String(ev.data.tag ?? "").trim().toLowerCase() === want;
    }
    default: return false;
  }
}
