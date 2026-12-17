import { STAGES, isStage } from "../crm/deals.ts";
import type { AutoNode, Rule } from "./schema.ts";

// The engine's pure parts: merge fields, split rules, which trigger an event
// matches, re-entry, waits and quiet hours. No database, so they're tested
// directly (rules.test.ts).

export type RunContact = {
  id: string; first_name: string; last_name: string | null; email: string | null; phone: string | null;
  company_name: string | null; tags: string[]; lead_status: string | null; role: string; state: string | null; source: string | null;
};
export type RunDeal = { id: string; title: string; stage: string; value_cents: number };
export type RunContext = {
  contact: RunContact; deal: RunDeal | null; ownerName: string; businessName: string; vars: Record<string, string>;
};

const fullName = (c: RunContact) => [c.first_name, c.last_name].filter(Boolean).join(" ");

/** The value behind a merge field, or "" when there isn't one. */
export function mergeValue(key: string, ctx: RunContext): string {
  const c = ctx.contact;
  switch (key) {
    case "contact.first_name": return c.first_name ?? "";
    case "contact.last_name": return c.last_name ?? "";
    case "contact.name": return fullName(c);
    case "contact.company": return c.company_name ?? "";
    case "contact.email": return c.email ?? "";
    case "contact.phone": return c.phone ?? "";
    case "owner.name": return ctx.ownerName;
    case "business.name": return ctx.businessName;
    case "deal.name": return ctx.deal?.title ?? "";
    case "deal.stage": return ctx.deal && isStage(ctx.deal.stage) ? STAGES[ctx.deal.stage].label : "";
    // {{var.name}} from Set a value; {{ai.message}} and {{ai.summary}} from the AI blocks.
    default: return key.startsWith("var.") ? ctx.vars[key.slice(4)] ?? "" : key.startsWith("ai.") ? ctx.vars[key] ?? "" : "";
  }
}

/** Fill in {{merge.fields}}. Unknown fields become empty, never the raw braces. */
export function renderText(text: string, ctx: RunContext): string {
  return String(text ?? "").replace(/\{\{\s*([a-z_.]+)\s*\}\}/gi, (_, k: string) => mergeValue(k.toLowerCase(), ctx));
}

function ruleValue(r: Rule, ctx: RunContext): string | string[] | number | null {
  const c = ctx.contact;
  switch (r.field) {
    case "contact.tags": return c.tags ?? [];
    case "contact.lead_status": return c.lead_status;
    case "contact.role": return c.role;
    case "contact.email": return c.email;
    case "contact.phone": return c.phone;
    case "contact.state": return c.state;
    case "contact.source": return c.source;
    case "deal.stage": return ctx.deal?.stage ?? null;
    case "deal.amount": return ctx.deal ? ctx.deal.value_cents / 100 : null;
    case "reply.text": return ctx.vars.reply ?? null;
    case "var": return ctx.vars[r.name] ?? null;
    default: return null;
  }
}

/** Does one split rule match? Text compares ignore case. */
export function ruleMatches(r: Rule, ctx: RunContext): boolean {
  const v = ruleValue(r, ctx);
  const want = r.value.trim().toLowerCase();
  const list = Array.isArray(v) ? v.map((x) => x.toLowerCase()) : null;
  const text = Array.isArray(v) ? v.join(", ").toLowerCase() : v == null ? "" : String(v).toLowerCase();
  const empty = list ? list.length === 0 : text.trim() === "";
  switch (r.op) {
    case "is_set": return !empty;
    case "is_empty": return empty;
    case "is": return list ? list.includes(want) : text === want;
    case "is_not": return list ? !list.includes(want) : text !== want;
    case "contains": return list ? list.some((x) => x.includes(want)) : text.includes(want);
    case "not_contains": return list ? !list.some((x) => x.includes(want)) : !text.includes(want);
    case "gt": case "lt": {
      const a = typeof v === "number" ? v : Number.parseFloat(text);
      const b = Number.parseFloat(want);
      if (!Number.isFinite(a) || !Number.isFinite(b)) return false;
      return r.op === "gt" ? a > b : a < b;
    }
    default: return false;
  }
}

/** The path a Split block takes: the first rule that matches, otherwise "else". */
export const splitPath = (rules: Rule[], ctx: RunContext) => rules.find((r) => ruleMatches(r, ctx))?.out ?? "else";

// CRM events written by the database triggers (automation_events).
export type AutomationEvent = { kind: string; data: Record<string, unknown> };

const SOURCE_WORDS: Record<string, RegExp> = { form: /form|web|site|booking|landing/i, call: /call|phone|redial|voicemail/i, import: /import|csv|upload/i };

/** Does this trigger block start for this event? */
export function triggerMatches(node: Pick<AutoNode, "type" | "config">, ev: AutomationEvent): boolean {
  const c = node.config as Record<string, unknown>;
  const s = (v: unknown) => String(v ?? "").trim().toLowerCase();
  switch (node.type) {
    case "trigger.lead_created": {
      if (ev.kind !== "lead_created") return false;
      const want = s(c.source) || "any";
      if (want === "any") return true;
      const source = String(ev.data.source ?? "");
      if (want === "manual") return !Object.values(SOURCE_WORDS).some((re) => re.test(source));
      return SOURCE_WORDS[want]?.test(source) ?? false;
    }
    case "trigger.tag":
      return ev.kind === (s(c.change) === "removed" ? "tag_removed" : "tag_added") && s(ev.data.tag) === s(c.tag) && s(c.tag) !== "";
    case "trigger.lead_status": return ev.kind === "lead_status" && s(ev.data.status) === s(c.status);
    case "trigger.deal_added": return ev.kind === "deal_added";
    case "trigger.deal_stage": return ev.kind === "deal_stage" && (!s(c.stage) || s(ev.data.stage) === s(c.stage));
    // Message events (Step 3): data { line_id, body } / { form } / {}.
    case "trigger.text_received": {
      if (ev.kind !== "text_received") return false;
      if (s(c.lineId) && s(c.lineId) !== s(ev.data.line_id)) return false;
      const keyword = s(c.keyword);
      return !keyword || s(ev.data.body).split(/\s+/)[0]?.replace(/[^\p{L}\p{N}]/gu, "") === keyword.replace(/[^\p{L}\p{N}]/gu, "");
    }
    case "trigger.email_received": return ev.kind === "email_received";
    case "trigger.email_engaged": return ev.kind === (s(c.event) === "opened" ? "email_opened" : "email_clicked");
    case "trigger.form": return ev.kind === "form_submitted" && (s(c.form) === "any" || !s(c.form) || s(ev.data.form) === s(c.form));
    // Calls and meetings (Step 4): data { line_id, direction, status, seconds } / { campaign_id, outcome, status } / {}.
    case "trigger.missed_call": return ev.kind === "call_missed" && onLine(c, ev);
    case "trigger.voicemail": return ev.kind === "voicemail" && onLine(c, ev);
    case "trigger.call_ended": {
      if (ev.kind !== "call_answered" || !onLine(c, ev)) return false;
      const dir = s(c.direction) || "any";
      return (dir === "any" || s(ev.data.direction) === dir) && Number(ev.data.seconds ?? 0) >= (Number(c.minSeconds) || 0);
    }
    case "trigger.ai_outcome": {
      if (ev.kind !== "ai_outcome" || (s(c.agentId) && s(c.agentId) !== s(ev.data.campaign_id))) return false;
      const want = String(c.outcome ?? "any");
      return want === "any" || aiCallPath(ev.data.outcome, ev.data.status) === want;
    }
    case "trigger.recording_ready": return ev.kind === "recording_ready";
    case "trigger.meeting_ended": return ev.kind === "meeting_ended";
    // Staff only (Step 7): data { products } / { email } / { event: paid | started | canceled }.
    case "trigger.waitlist": return ev.kind === "waitlist_joined";
    case "trigger.signup": return ev.kind === "signup";
    case "trigger.purchase": return ev.kind === "purchase" && s(ev.data.event) === (s(c.event) || "paid");
    default: return false;
  }
}

const onLine = (c: Record<string, unknown>, ev: AutomationEvent) => !String(c.lineId ?? "").trim() || String(c.lineId) === String(ev.data.line_id ?? "");

/** An AI Voice Agent's result for someone (outbound_targets outcome) → the AI call block's path. */
/** Which path a finished "Call me, then connect" call takes (from its redial_calls status). */
export function bridgePath(status: unknown): "connected" | "noAnswer" | "failed" {
  return status === "connected" || status === "completed" ? "connected" : status === "missed" ? "noAnswer" : "failed";
}

export function aiCallPath(outcome: unknown, status?: unknown): string {
  switch (String(outcome ?? "")) {
    case "booked": case "confirmed": case "rescheduled": return "booked";
    case "qualified": case "transferred": return "interested";
    case "not_interested": case "canceled": return "notInterested";
    case "callback_requested": return "callback";
    case "voicemail": return "voicemail";
    case "no_answer": case "busy": return status === "skipped" ? "skipped" : "noAnswer";
    case "opted_out": return "optedOut";
    case "completed": return "talked";
    default: return "skipped"; // wrong number, not called (consent, do-not-call, hours), failed
  }
}

export type Reentry = { reentry: "once" | "after_days" | "always"; reentryDays: number };
export type PastEnrollment = { status: string; entered_at: string };

/** May this person go through the automation (again)? Nobody is in it twice at once. */
export function mayEnter(settings: Reentry, past: PastEnrollment[], now = Date.now()): boolean {
  if (past.some((p) => p.status === "active")) return false;
  if (!past.length || settings.reentry === "always") return true;
  if (settings.reentry === "once") return false;
  const last = Math.max(...past.map((p) => Date.parse(p.entered_at)));
  return now - last >= settings.reentryDays * 86_400_000;
}

const UNIT_MS: Record<string, number> = { minutes: 60_000, hours: 3_600_000, days: 86_400_000, weeks: 604_800_000 };
/** How long a Wait block waits. */
export const waitMs = (amount: unknown, unit: unknown) => Math.max(1, Number(amount) || 1) * (UNIT_MS[String(unit)] ?? UNIT_MS.days);

const minutesOf = (hhmm: string) => { const [h, m] = hhmm.split(":").map(Number); return (h || 0) * 60 + (m || 0); };

/** Local hour and minute in a time zone (falls back to UTC for unknown zones). */
export function localMinutes(now: Date, tz: string): number {
  let parts: string;
  try { parts = new Intl.DateTimeFormat("en-GB", { timeZone: tz, hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).format(now); }
  catch { parts = new Intl.DateTimeFormat("en-GB", { timeZone: "UTC", hour: "2-digit", minute: "2-digit", hourCycle: "h23" }).format(now); }
  return minutesOf(parts);
}

/** During quiet hours, when they end; otherwise null. Handles overnight ranges like 21:00 to 08:00. */
export function quietUntil(now: Date, tz: string, from: string, to: string): Date | null {
  const n = localMinutes(now, tz), s = minutesOf(from), e = minutesOf(to);
  if (s === e) return null;
  const inside = s < e ? n >= s && n < e : n >= s || n < e;
  if (!inside) return null;
  const wait = (e - n + 1440) % 1440;
  return new Date(Math.ceil((now.getTime() + wait * 60_000) / 60_000) * 60_000);
}

// A contact's time zone from their US state (two-letter code or full name).
const ZONES: [string, string][] = [
  ["America/New_York", "CT DE DC FL GA ME MD MA MI NH NJ NY NC OH PA RI SC VT VA WV IN KY"],
  ["America/Chicago", "AL AR IL IA KS LA MN MS MO NE ND OK SD TN TX WI"],
  ["America/Denver", "CO MT NM UT WY ID"],
  ["America/Phoenix", "AZ"],
  ["America/Los_Angeles", "CA NV OR WA"],
  ["America/Anchorage", "AK"],
  ["Pacific/Honolulu", "HI"],
];
const STATE_NAMES: Record<string, string> = {
  alabama: "AL", alaska: "AK", arizona: "AZ", arkansas: "AR", california: "CA", colorado: "CO", connecticut: "CT", delaware: "DE", florida: "FL", georgia: "GA",
  hawaii: "HI", idaho: "ID", illinois: "IL", indiana: "IN", iowa: "IA", kansas: "KS", kentucky: "KY", louisiana: "LA", maine: "ME", maryland: "MD",
  massachusetts: "MA", michigan: "MI", minnesota: "MN", mississippi: "MS", missouri: "MO", montana: "MT", nebraska: "NE", nevada: "NV", "new hampshire": "NH",
  "new jersey": "NJ", "new mexico": "NM", "new york": "NY", "north carolina": "NC", "north dakota": "ND", ohio: "OH", oklahoma: "OK", oregon: "OR",
  pennsylvania: "PA", "rhode island": "RI", "south carolina": "SC", "south dakota": "SD", tennessee: "TN", texas: "TX", utah: "UT", vermont: "VT",
  virginia: "VA", washington: "WA", "west virginia": "WV", wisconsin: "WI", wyoming: "WY", "district of columbia": "DC",
};
export function stateZone(state: string | null | undefined, fallback: string): string {
  const raw = String(state ?? "").trim();
  const code = raw.length === 2 ? raw.toUpperCase() : STATE_NAMES[raw.toLowerCase()];
  if (!code) return fallback;
  return ZONES.find(([, codes]) => codes.split(" ").includes(code))?.[0] ?? fallback;
}
