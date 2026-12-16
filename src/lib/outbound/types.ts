// Outbound AI calls: the jobs, consent records and do-not-call entries.
// Shared by the screens, the server and the eligibility check; no server
// imports here. Rules: docs in supabase/migrations/20261223100000_outbound_foundation.sql.

export type Purpose = "informational" | "marketing";

export const OUTBOUND_JOBS = [
  { id: "follow_up", label: "Follow up new leads", purpose: "marketing", detail: "Call people who asked about you, answer questions and book a meeting." },
  { id: "reminder", label: "Appointment reminders", purpose: "informational", detail: "Confirm, move or cancel upcoming appointments." },
  { id: "check_in", label: "Client check-ins", purpose: "informational", detail: "Check in with clients, gather feedback and note new needs." },
  { id: "re_engage", label: "Re-engage cold leads", purpose: "marketing", detail: "Call leads who went quiet and see if the timing is better now." },
] as const satisfies readonly { id: string; label: string; purpose: Purpose; detail: string }[];
export type OutboundJob = (typeof OUTBOUND_JOBS)[number]["id"];
export const isOutboundJob = (v: unknown): v is OutboundJob => OUTBOUND_JOBS.some((j) => j.id === v);
export const jobPurpose = (job: OutboundJob): Purpose => OUTBOUND_JOBS.find((j) => j.id === job)!.purpose;

export const CONSENT_KINDS = [
  { id: "written", label: "Written", detail: "They agreed in writing (a form, a ticked box, a signed paper, an email or text)." },
  { id: "express", label: "Verbal or implied", detail: "They gave you the number and asked you to call, or said yes on a call." },
] as const;
export type ConsentKind = (typeof CONSENT_KINDS)[number]["id"];

export const CONSENT_PURPOSES = [
  { id: "both", label: "Sales and service calls" },
  { id: "informational", label: "Service calls only (reminders, check-ins)" },
  { id: "marketing", label: "Sales calls only" },
] as const;
export type ConsentPurpose = (typeof CONSENT_PURPOSES)[number]["id"];

export const CONSENT_SOURCES = [
  { id: "prior_consent", label: "Consent from before Redial", manual: true, hint: "Where and when they agreed: an old form, paper, another CRM." },
  { id: "business_landline", label: "Business landline", manual: true, hint: "How you know it's the business's landline (not a mobile)." },
  { id: "verbal_on_call", label: "Said yes on a call", manual: true, hint: "When they agreed, and to what." },
  { id: "manual", label: "Other", manual: true, hint: "How they agreed." },
  { id: "import", label: "Imported list", manual: false, hint: "" },
  { id: "web_form", label: "Website form", manual: false, hint: "" },
  { id: "booking", label: "Booked a meeting", manual: false, hint: "" },
  { id: "callback_request", label: "Asked for a call back", manual: false, hint: "" },
  { id: "text_yes", label: "Replied YES to a text", manual: false, hint: "" },
] as const;
export type ConsentSource = (typeof CONSENT_SOURCES)[number]["id"];
export const MANUAL_SOURCES = CONSENT_SOURCES.filter((s) => s.manual);
export const sourceLabel = (s: string) => CONSENT_SOURCES.find((x) => x.id === s)?.label ?? s;

export type CallConsent = {
  id: string; workspace_id: string | null; contact_id: string | null; phone: string;
  kind: ConsentKind; purpose: ConsentPurpose; source: ConsentSource; evidence: string;
  captured_at: string; captured_by: string | null; revoked_at: string | null;
};
export type DoNotCall = { id: string; workspace_id: string | null; phone: string; contact_id: string | null; source: string; reason: string | null; created_at: string };

// The words people agree to; the database saves the same text with each consent.
export const BOOKING_CALL_NOTICE = "By adding a phone number you agree to a reminder text or call about this appointment, which may come from our AI assistant.";
export const CONTACT_FORM_CONSENT = "Yes, Redial may call or text me at this number about my inquiry and its services, including with an AI assistant. Consent isn't required to buy anything, and I can opt out anytime.";

// Twilio line types that are never cold-called (only with consent).
export const PERSONAL_LINE_TYPES = ["mobile", "nonFixedVoip", "fixedVoip", "personal", "pager", "voicemail"];
export const BUSINESS_LINE_TYPES = ["landline", "tollFree"];

// Outbound AI Voice Agents: a campaign with its own name, voice and
// personality, a script (an outbound call tree), a line to call from and,
// later, the people it calls.
export const AGENT_STATUSES = [
  { id: "draft", label: "Draft" }, { id: "scheduled", label: "Scheduled" }, { id: "running", label: "Running" },
  { id: "paused", label: "Paused" }, { id: "completed", label: "Done" }, { id: "canceled", label: "Ended" },
] as const;
export type AgentStatus = (typeof AGENT_STATUSES)[number]["id"];
export const statusLabel = (s: string) => AGENT_STATUSES.find((x) => x.id === s)?.label ?? s;
export const jobLabel = (j: string) => OUTBOUND_JOBS.find((x) => x.id === j)?.label ?? j;

export type OutboundAgent = {
  id: string; name: string; agent_name: string | null; voice: string | null; about: string | null;
  job: OutboundJob; status: AgentStatus; flow_id: string | null; line_id: string | null; created_at: string; updated_at: string;
  people: number; booked: number;
  flow: { id: string; name: string; published: boolean } | null;
  line: { id: string; label: string; number: string; assistant_name: string; voice: string } | null;
};
/** A line an agent can call from (or that answers with an inbound assistant). */
export type AgentLine = { id: string; label: string; number: string; assistant_name: string; voice: string; owner: boolean };
/** An outbound script (call tree) an agent can use. */
export type AgentScript = { id: string; name: string; published: boolean };

// Adding people in bulk: the statements the user ticks. Saved word for word
// with each number's consent record, with who added them and when.
export const BULK_SERVICE_CONSENT = "These people are my existing clients or customers, or gave me this number and agreed to be called about their service, appointments or account, including by an AI assistant.";
export const BULK_SALES_CONSENT = "These people agreed in writing to get sales and marketing calls from my business at this number, including calls from an AI assistant, and I can show where and when they agreed.";

export const OUTCOMES = [
  { id: "booked", label: "Booked" }, { id: "confirmed", label: "Confirmed" }, { id: "rescheduled", label: "Rescheduled" },
  { id: "canceled", label: "Wants to cancel" }, { id: "qualified", label: "Qualified" }, { id: "not_interested", label: "Not interested" },
  { id: "callback_requested", label: "Wants a call back" }, { id: "transferred", label: "Transferred" }, { id: "completed", label: "Talked" },
  { id: "voicemail", label: "Left a voicemail" }, { id: "no_answer", label: "No answer" }, { id: "busy", label: "Busy" },
  { id: "wrong_number", label: "Wrong number" }, { id: "opted_out", label: "Asked not to be called" },
] as const;
export const outcomeLabel = (o: string | null) => (o ? OUTCOMES.find((x) => x.id === o)?.label ?? o : "");
/** Outcomes where someone picked up and talked. */
export const REACHED = ["booked", "confirmed", "rescheduled", "canceled", "qualified", "not_interested", "callback_requested", "transferred", "completed", "opted_out", "wrong_number"];

export const TARGET_STATUSES = [
  { id: "queued", label: "Waiting" }, { id: "calling", label: "Calling now" }, { id: "done", label: "Called" },
  { id: "skipped", label: "Skipped" }, { id: "failed", label: "Failed" }, { id: "canceled", label: "Canceled" },
] as const;
export const targetStatusLabel = (s: string) => TARGET_STATUSES.find((x) => x.id === s)?.label ?? s;

/** One person in an agent's list, for its People tab. */
export type AgentPerson = {
  id: string; contact_id: string; name: string; company: string | null; role: string; phone: string | null;
  status: string; outcome: string | null; attempts: number; next_attempt_at: string | null; skip_reason: string | null;
  added_via: string | null; created_at: string; updated_at: string;
  /** Can the agent call them (now, or once it's calling hours)? */
  check: { ok: boolean; wait: boolean; label: string };
};

/** One call an agent made. */
export type AgentCall = {
  id: string; contact_id: string | null; name: string; phone: string | null; outcome: string | null; status: string;
  duration: number | null; summary: string | null; created_at: string; recording_id: string | null;
};

/** When and how fast an agent calls. */
export type AgentSchedule = {
  call_days: number[]; window_start: number; window_end: number; start_at: string | null; end_at: string | null;
  max_concurrent: number; max_per_hour: number; max_attempts: number; retry_hours: number;
  voicemail: "message" | "hang_up"; voicemail_message: string | null;
};
export const DAY_NAMES = ["Sun", "Mon", "Tue", "Wed", "Thu", "Fri", "Sat"];
