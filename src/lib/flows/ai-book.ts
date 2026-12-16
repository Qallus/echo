// AI book (Plan: complex AI agents, step 4). When the call reaches the block,
// the runner works out open times from the block's hours and the owner's
// Redial calendar (their Personal workspace), and the assistant offers them.
// The caller's pick is booked when the call comes back to the tree. No
// Google or Outlook calls here: events made in Redial sync out on the owner's
// own next sync, like any other Redial event.

export type Day = "mon" | "tue" | "wed" | "thu" | "fri" | "sat" | "sun";
export type Hours = Partial<Record<Day, [string, string]>>;
export type Slot = { id: string; start: string; label: string };
export type Busy = { start: string; end: string };

export const DEFAULT_HOURS: Hours = { mon: ["09:00", "17:00"], tue: ["09:00", "17:00"], wed: ["09:00", "17:00"], thu: ["09:00", "17:00"], fri: ["09:00", "17:00"] };

// The UTC instant for a wall-clock time in a time zone.
export function zoned(day: string, time: string, tz: string): Date {
  const guess = new Date(`${day}T${time}:00Z`);
  try {
    const p = Object.fromEntries(new Intl.DateTimeFormat("en-US", {
      timeZone: tz, hourCycle: "h23", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit",
    }).formatToParts(guess).map((x) => [x.type, x.value]));
    return new Date(guess.getTime() - (Date.UTC(+p.year, +p.month - 1, +p.day, +p.hour, +p.minute) - guess.getTime()));
  } catch {
    return guess;
  }
}

function dayInfo(d: Date, tz: string) {
  const date = d.toLocaleDateString("en-CA", { timeZone: tz });
  const day = new Intl.DateTimeFormat("en-US", { timeZone: tz, weekday: "short" }).format(d).toLowerCase().slice(0, 3) as Day;
  return { date, day };
}

export const slotLabel = (start: Date, tz: string) =>
  start.toLocaleString("en-US", { timeZone: tz, weekday: "long", month: "long", day: "numeric", hour: "numeric", minute: "2-digit" });

// The confirmation text: {what}, {when} and {name} filled in.
export function confirmationText(template: string, v: { what: string; when: string; name: string }) {
  return template.replaceAll("{what}", v.what).replaceAll("{when}", v.when).replaceAll("{name}", v.name).replace(/\s+/g, " ").trim().slice(0, 320);
}

// Open times: inside the hours, after the notice, not overlapping anything on
// the calendar. A few per day so the list covers more days.
export function openSlots(o: {
  now: Date; tz: string; hours: Hours; minutes: number; noticeHours: number; daysAhead: number; busy: Busy[]; max?: number; perDay?: number; daysOff?: string[];
}): Slot[] {
  const max = o.max ?? 20, perDay = o.perDay ?? 5;
  const step = Math.max(15, Math.min(60, o.minutes)) * 60000;
  const len = o.minutes * 60000;
  const earliest = o.now.getTime() + o.noticeHours * 3600000;
  const busy = o.busy.map((b) => [Date.parse(b.start), Date.parse(b.end)] as const).filter(([s, e]) => !Number.isNaN(s) && !Number.isNaN(e));
  const out: Slot[] = [];
  for (let i = 0; i <= o.daysAhead && out.length < max; i++) {
    const { date, day } = dayInfo(new Date(o.now.getTime() + i * 86400000), o.tz);
    const h = o.hours[day];
    if (!h || o.daysOff?.includes(date)) continue;
    const open = zoned(date, h[0], o.tz).getTime(), close = zoned(date, h[1], o.tz).getTime();
    const free: number[] = [];
    for (let t = open; t + len <= close; t += step) {
      if (t >= earliest && !busy.some(([s, e]) => t < e && t + len > s)) free.push(t);
    }
    // Spread the day's offers from first to last open time, so a caller who
    // wants an afternoon isn't only offered the morning.
    const picks = free.length <= perDay ? free
      : [...new Set(Array.from({ length: perDay }, (_, k) => free[Math.round((k * (free.length - 1)) / (perDay - 1))]))];
    for (const t of picks) {
      if (out.length >= max) break;
      out.push({ id: `s${out.length}`, start: new Date(t).toISOString(), label: slotLabel(new Date(t), o.tz) });
    }
  }
  return out;
}

export function aiSlots(flowVars: Record<string, string>): Slot[] {
  try {
    const raw = JSON.parse(flowVars.ai_slots || "[]") as Partial<Slot>[];
    return raw.filter((s) => typeof s.id === "string" && /^s\d{1,2}$/.test(s.id) && typeof s.start === "string" && typeof s.label === "string").slice(0, 20) as Slot[];
  } catch {
    return [];
  }
}

export function bookTool(slots: Slot[], canText = false) {
  return {
    type: "function", name: "book_appointment",
    description: "Book the time the caller chose. Read the day and time back to them first, then call this.",
    parameters: {
      type: "object",
      properties: {
        slot: { type: "string", enum: slots.map((s) => s.id), description: "The open time the caller picked." },
        caller_name: { type: "string", description: "The caller's full name." },
        reason: { type: "string", description: "What the appointment is for, in a few words." },
        ...(canText ? { text_ok: { type: "boolean", description: "True only if the caller said yes when asked whether they'd like a text confirmation." } } : {}),
      },
      required: ["slot", "caller_name"],
    },
  };
}

export function bookInstructions(what: string, slots: Slot[], canSayNone: boolean, canText = false) {
  const list = slots.map((s) => `- ${s.id}: ${s.label}`).join("\n");
  return `Your job at this step of the phone menu is to book ${what || "an appointment"}. Booking is allowed here, even if you were told elsewhere not to book. These are the only open times:\n${list}\n`
    + "Ask what day and time suit the caller and offer two or three that fit; never offer a time that isn't on the list. Get their full name and what it's for. "
    + (canText ? "Ask if they'd like a text confirmation to the number they're calling from. " : "")
    + "Read the time back, then use book_appointment. Don't hang up yourself."
    + (canSayNone ? " If none of the times work, or they don't want to book, use route_call with path noTime." : " If none of the times work, take a message instead.");
}
