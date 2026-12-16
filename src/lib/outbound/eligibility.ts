// May the AI call this number now? One check used everywhere a call can
// start (the campaign preview, the dialer right before it dials, single
// calls, automations and the Claude connector). Pure: callers load the facts.
//
// Rules (decided 2026-12-15):
//  * never a number on the do-not-call list or one that texted STOP;
//  * only inside the calling window, in the person's own time zone;
//  * service calls (reminders, check-ins): saved consent, or an existing client;
//  * sales calls (follow-up, re-engage): written consent, or a business
//    landline (carrier lookup, or the user's own record that it is one,
//    unless the lookup says it's a mobile). Mobiles without consent: never.

import { BUSINESS_LINE_TYPES, PERSONAL_LINE_TYPES, jobPurpose, type CallConsent, type OutboundJob } from "./types.ts";

export type SkipReason =
  | "no_phone" | "do_not_call" | "texted_stop" | "no_consent" | "mobile_no_consent"
  | "needs_lookup" | "outside_hours";

export const SKIP_LABELS: Record<SkipReason, string> = {
  no_phone: "No phone number",
  do_not_call: "On the do-not-call list",
  texted_stop: "Texted STOP",
  no_consent: "No call consent",
  mobile_no_consent: "Mobile number without consent",
  needs_lookup: "Line type checked when calling",
  outside_hours: "Outside calling hours",
};

export type CallWindow = { days: number[]; start: number; end: number };
export const DEFAULT_WINDOW: CallWindow = { days: [1, 2, 3, 4, 5], start: 9, end: 20 };

export type EligibilityInput = {
  job: OutboundJob;
  phone: string | null;
  contact: { role: string; kind?: string | null; company_id?: string | null; company_name?: string | null };
  consents: Pick<CallConsent, "phone" | "kind" | "purpose" | "source" | "revoked_at">[];
  blocked?: "do_not_call" | "texted_stop" | null;
  lineType?: string | null; // from the carrier lookup; null = not checked yet
  timezone: string | null; // IANA; null = unknown (then it must be calling hours coast to coast)
  window?: CallWindow;
  now?: Date;
};

// basis: why it's allowed (shown to the user and kept with the call).
export type Eligibility =
  | { ok: true; basis: "consent" | "written_consent" | "existing_client" | "business_landline" }
  | { ok: false; reason: SkipReason; wait: boolean };

const isBusiness = (c: EligibilityInput["contact"]) => c.kind === "business" || c.kind === "both" || Boolean(c.company_id) || Boolean(c.company_name);

// The local hour and weekday (0 = Sunday) in a time zone.
export function localTime(now: Date, timeZone: string): { day: number; hour: number } {
  const parts = new Intl.DateTimeFormat("en-US", { timeZone, weekday: "short", hour: "numeric", hourCycle: "h23" }).formatToParts(now);
  const wd = parts.find((p) => p.type === "weekday")?.value ?? "Mon";
  const hour = Number(parts.find((p) => p.type === "hour")?.value ?? 0);
  return { day: ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"].indexOf(wd), hour };
}

export function inWindow(now: Date, timeZone: string | null, w: CallWindow = DEFAULT_WINDOW): boolean {
  // Unknown time zone: only when it's calling hours on both coasts.
  const zones = timeZone ? [timeZone] : ["America/New_York", "America/Los_Angeles"];
  return zones.every((z) => {
    const t = localTime(now, z);
    return w.days.includes(t.day) && t.hour >= w.start && t.hour < w.end;
  });
}

export function eligibility(i: EligibilityInput): Eligibility {
  if (!i.phone) return { ok: false, reason: "no_phone", wait: false };
  if (i.blocked) return { ok: false, reason: i.blocked, wait: false };

  const live = i.consents.filter((c) => c.phone === i.phone && !c.revoked_at);
  const purpose = jobPurpose(i.job);
  const personal = i.lineType != null && PERSONAL_LINE_TYPES.includes(i.lineType);
  const landline = i.lineType != null && BUSINESS_LINE_TYPES.includes(i.lineType);

  let basis: Extract<Eligibility, { ok: true }>["basis"] | null = null;
  if (purpose === "informational") {
    if (live.some((c) => c.source !== "business_landline")) basis = "consent";
    else if (i.contact.role === "client") basis = "existing_client";
  } else if (live.some((c) => c.kind === "written" && (c.purpose === "marketing" || c.purpose === "both") && c.source !== "business_landline")) {
    basis = "written_consent";
  }
  // A business landline is enough for any job, unless the carrier says it's a mobile.
  if (!basis && !personal && isBusiness(i.contact)) {
    if (landline || live.some((c) => c.source === "business_landline")) basis = "business_landline";
    else if (i.lineType == null) return { ok: false, reason: "needs_lookup", wait: true };
  }
  if (!basis) return { ok: false, reason: personal ? "mobile_no_consent" : "no_consent", wait: false };

  if (!inWindow(i.now ?? new Date(), i.timezone, i.window)) return { ok: false, reason: "outside_hours", wait: true };
  return { ok: true, basis };
}

// A US state (name or code) to its main time zone.
const STATE_TZ: Record<string, string> = {
  AL: "America/Chicago", AK: "America/Anchorage", AZ: "America/Phoenix", AR: "America/Chicago", CA: "America/Los_Angeles",
  CO: "America/Denver", CT: "America/New_York", DE: "America/New_York", DC: "America/New_York", FL: "America/New_York",
  GA: "America/New_York", HI: "Pacific/Honolulu", ID: "America/Boise", IL: "America/Chicago", IN: "America/Indiana/Indianapolis",
  IA: "America/Chicago", KS: "America/Chicago", KY: "America/New_York", LA: "America/Chicago", ME: "America/New_York",
  MD: "America/New_York", MA: "America/New_York", MI: "America/Detroit", MN: "America/Chicago", MS: "America/Chicago",
  MO: "America/Chicago", MT: "America/Denver", NE: "America/Chicago", NV: "America/Los_Angeles", NH: "America/New_York",
  NJ: "America/New_York", NM: "America/Denver", NY: "America/New_York", NC: "America/New_York", ND: "America/Chicago",
  OH: "America/New_York", OK: "America/Chicago", OR: "America/Los_Angeles", PA: "America/New_York", RI: "America/New_York",
  SC: "America/New_York", SD: "America/Chicago", TN: "America/Chicago", TX: "America/Chicago", UT: "America/Denver",
  VT: "America/New_York", VA: "America/New_York", WA: "America/Los_Angeles", WV: "America/New_York", WI: "America/Chicago",
  WY: "America/Denver", PR: "America/Puerto_Rico",
};
const STATE_NAMES: Record<string, string> = {
  alabama: "AL", alaska: "AK", arizona: "AZ", arkansas: "AR", california: "CA", colorado: "CO", connecticut: "CT", delaware: "DE",
  "district of columbia": "DC", florida: "FL", georgia: "GA", hawaii: "HI", idaho: "ID", illinois: "IL", indiana: "IN", iowa: "IA",
  kansas: "KS", kentucky: "KY", louisiana: "LA", maine: "ME", maryland: "MD", massachusetts: "MA", michigan: "MI", minnesota: "MN",
  mississippi: "MS", missouri: "MO", montana: "MT", nebraska: "NE", nevada: "NV", "new hampshire": "NH", "new jersey": "NJ",
  "new mexico": "NM", "new york": "NY", "north carolina": "NC", "north dakota": "ND", ohio: "OH", oklahoma: "OK", oregon: "OR",
  pennsylvania: "PA", "rhode island": "RI", "south carolina": "SC", "south dakota": "SD", tennessee: "TN", texas: "TX", utah: "UT",
  vermont: "VT", virginia: "VA", washington: "WA", "west virginia": "WV", wisconsin: "WI", wyoming: "WY", "puerto rico": "PR",
};
export function stateTimezone(state: string | null | undefined): string | null {
  const s = (state ?? "").trim();
  if (!s) return null;
  const code = s.length === 2 ? s.toUpperCase() : STATE_NAMES[s.toLowerCase()];
  return (code && STATE_TZ[code]) || null;
}
