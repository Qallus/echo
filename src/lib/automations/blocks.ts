// Automations: every block in one catalog. Each block says what it is, which
// channel it belongs to, its outputs and its settings fields. The schema and
// checks, the block library, the settings forms, Build with AI and the
// connector's catalog are all made from this list, so adding a block (the
// phone menu and AI voice agent blocks later on) is one entry here.
// Pure (no "@/" imports), so it's unit-tested with node --test.

import { CALL_BLOCKS, isCallType, type CallType } from "./call-blocks.ts";

export type Channel = "trigger" | "logic" | "email" | "sms" | "voice" | "call" | "crm" | "calendar" | "ai" | "team" | "data";

/** Where a picker's choices come from (loaded for the builder in data.ts). */
export type Source = "line" | "emailTemplate" | "agent" | "callTree" | "member" | "automation" | "stage" | "plan";

type Base = { key: string; label: string; help?: string };
export type Field = Base & (
  | { kind: "text"; placeholder?: string; max?: number; rows?: number; required?: boolean; default?: string; merge?: boolean }
  | { kind: "number"; min: number; max: number; default: number; unit?: string }
  | { kind: "select"; options: readonly (readonly [string, string])[]; default: string }
  | { kind: "toggle"; default: boolean }
  | { kind: "pick"; source: Source; required?: boolean; none?: string }
  | { kind: "tags"; max?: number; placeholder?: string }
  // Rows that each become an output: rules (Split), branches (A/B), intents (AI sorts a reply).
  | { kind: "list"; item: "rule" | "branch" | "intent"; min: number; max: number }
);

export type BlockDef = {
  label: string; channel: Channel; icon: string; description: string;
  outs: readonly (readonly [string, string])[];
  fields: readonly Field[];
  /** The build step whose engine runs it (docs/AUTOMATIONS_CANVAS_PLAN.md). */
  phase: number;
  /** Staff automations only (Admin). */
  admin?: boolean;
  /** A phone call block: the Call Tree block (and settings form) it is (call-blocks.ts). */
  callForm?: string;
};

/** Blocks from build steps up to this one run; later ones show "Soon" and can't be published. */
export const LIVE_PHASE = 8;
export const isRunning = (t: BlockType) => BLOCKS[t].phase <= LIVE_PHASE;

// Settings whose engine comes in a later step, inside blocks that already run.
const LATER_SETTINGS: [BlockType, string, string[], string][] = [
  ["wait_for", "event", ["reply_email"], "Wait for an email reply"],
  ["wait_until", "mode", ["before_booking", "after_booking"], "Wait until around a booking"],
];

/**
 * Blocks staff automations (Admin, Redial's own CRM) can't use yet: they need a
 * Redial line, an AI Voice Agent or a workspace calendar.
 */
const NOT_FOR_STAFF = new Set<string>([
  "trigger.missed_call", "trigger.call_ended", "trigger.voicemail", "trigger.ai_outcome", "trigger.recording_ready", "trigger.meeting_ended",
  "ai_call", "call_bridge", "send_to_tree", "create_event", "video_meeting",
]);
// Phone call blocks need a Redial line too.
export const forStaff = (t: string) => !NOT_FOR_STAFF.has(t) && !isCallType(t);
/** Does this block belong in a workspace ("workspace") or staff ("staff") automation? */
export const fitsScope = (t: BlockType, scope: "workspace" | "staff") => (scope === "staff" ? forStaff(t) : !BLOCKS[t].admin);

/** What in this block isn't running yet (its name), or null when all of it runs. */
export function notRunning(n: { type: BlockType; config: Record<string, unknown> }): string | null {
  if (!isRunning(n.type)) return BLOCKS[n.type].label;
  const later = LATER_SETTINGS.find(([t, key, values]) => t === n.type && values.includes(String(n.config[key] ?? "")));
  return later ? later[3] : null;
}

export const CHANNELS: readonly { id: Channel; label: string; title: string }[] = [
  { id: "trigger", label: "Triggers", title: "Triggers (who enters)" },
  { id: "logic", label: "Logic", title: "Timing and logic" },
  { id: "email", label: "Email", title: "Email" },
  { id: "sms", label: "SMS", title: "SMS" },
  { id: "voice", label: "Voice", title: "Voice" },
  { id: "call", label: "Phone call", title: "Phone call (menus and AI voice)" },
  { id: "crm", label: "CRM", title: "CRM and work" },
  { id: "calendar", label: "Calendar", title: "Calendar and video" },
  { id: "ai", label: "AI", title: "AI" },
  { id: "team", label: "Team", title: "Team" },
  { id: "data", label: "Data", title: "Data" },
];

const NEXT = [["next", "Next"]] as const;
const UNITS = [["minutes", "Minutes"], ["hours", "Hours"], ["days", "Days"], ["weeks", "Weeks"]] as const;
const amount = (label: string, def: number, max = 365): Field => ({ key: "amount", kind: "number", label, min: 1, max, default: def });
const unit = (def: string): Field => ({ key: "unit", kind: "select", label: "Unit", options: UNITS, default: def });
const PURPOSE: Field = {
  key: "purpose", kind: "select", label: "Kind of message", default: "marketing",
  options: [["marketing", "Marketing (adds the opt-out line or unsubscribe link)"], ["transactional", "Transactional (reminders, confirmations, replies)"]],
};
const LEAD_STATUS = [["new", "New"], ["attempting", "Attempting"], ["contacted", "Contacted"], ["nurture", "Nurture"], ["qualified", "Qualified"], ["disqualified", "Disqualified"], ["in_pipeline", "In pipeline"], ["existing", "Existing"]] as const;
// An AI Voice Agent call's result: the AI call block's paths and the trigger's choices.
const AI_RESULTS = [["booked", "Booked"], ["interested", "Interested"], ["notInterested", "Not interested"], ["callback", "Callback"], ["voicemail", "Voicemail"],
  ["noAnswer", "No answer"], ["optedOut", "Opted out"], ["talked", "Talked, no result"], ["skipped", "Skipped"]] as const;
const anyLine: Field = { key: "lineId", kind: "pick", source: "line", label: "Line", none: "Any of your lines" };

const RAW = {
  // Triggers -----------------------------------------------------------------
  "trigger.manual": { label: "Added by hand", channel: "trigger", icon: "hand", phase: 2, outs: NEXT, fields: [],
    description: "People you (or Claude / ChatGPT) add from a list or a record, or a Call Tree's Start automation block" },
  "trigger.lead_created": { label: "New lead", channel: "trigger", icon: "user-plus", phase: 2, outs: NEXT,
    description: "A lead is added: by hand, an import, a form or a call",
    fields: [{ key: "source", kind: "select", label: "From", default: "any", options: [["any", "Anywhere"], ["form", "A website or booking form"], ["call", "A call"], ["import", "An import"], ["manual", "Added by hand"]] }] },
  "trigger.tag": { label: "Tag added or removed", channel: "trigger", icon: "tag", phase: 2, outs: NEXT,
    description: "A contact gets (or loses) a tag",
    fields: [{ key: "tag", kind: "text", label: "Tag", max: 40, required: true, placeholder: "vip" }, { key: "change", kind: "select", label: "When it's", default: "added", options: [["added", "Added"], ["removed", "Removed"]] }] },
  "trigger.lead_status": { label: "Lead status changed", channel: "trigger", icon: "list-checks", phase: 2, outs: NEXT,
    description: "A lead moves to a status",
    fields: [{ key: "status", kind: "select", label: "New status", default: "qualified", options: LEAD_STATUS }] },
  "trigger.deal_added": { label: "Added to pipeline", channel: "trigger", icon: "kanban", phase: 2, outs: NEXT, fields: [],
    description: "A deal is created in the pipeline" },
  "trigger.deal_stage": { label: "Deal stage changed", channel: "trigger", icon: "kanban", phase: 2, outs: NEXT,
    description: "A deal moves to a stage (including won or lost)",
    fields: [{ key: "stage", kind: "pick", source: "stage", label: "Stage", none: "Any stage" }] },
  "trigger.deal_stalled": { label: "Deal stalled", channel: "trigger", icon: "hourglass", phase: 2, outs: NEXT,
    description: "An open deal hasn't changed in a while",
    fields: [{ key: "days", kind: "number", label: "Days without a change", min: 1, max: 365, default: 14 }] },
  "trigger.booking": { label: "Booking", channel: "trigger", icon: "calendar-check", phase: 9, outs: NEXT,
    description: "Someone books, cancels, reschedules or doesn't show",
    fields: [{ key: "event", kind: "select", label: "When a booking is", default: "created", options: [["created", "Made"], ["canceled", "Canceled"], ["rescheduled", "Rescheduled"], ["no_show", "Marked no-show"]] }] },
  "trigger.before_booking": { label: "Before a booking", channel: "trigger", icon: "alarm-clock", phase: 9, outs: NEXT,
    description: "A set time before each booking starts (reminders)",
    fields: [amount("How long before", 24, 720), unit("hours")] },
  "trigger.missed_call": { label: "Missed call", channel: "trigger", icon: "phone-missed", phase: 4, outs: NEXT,
    description: "A call to your line wasn't answered", fields: [anyLine] },
  "trigger.call_ended": { label: "Call ended", channel: "trigger", icon: "phone-off", phase: 4, outs: NEXT,
    description: "An answered call ends",
    fields: [anyLine, { key: "direction", kind: "select", label: "Calls", default: "any", options: [["any", "Incoming and outgoing"], ["inbound", "Incoming"], ["outbound", "Outgoing"]] },
      { key: "minSeconds", kind: "number", label: "At least (seconds)", min: 0, max: 3600, default: 30 }] },
  "trigger.voicemail": { label: "Voicemail left", channel: "trigger", icon: "voicemail", phase: 4, outs: NEXT,
    description: "A caller leaves a voicemail", fields: [anyLine] },
  "trigger.ai_outcome": { label: "AI Voice Agent result", channel: "trigger", icon: "bot", phase: 4, outs: NEXT,
    description: "An AI Voice Agent call ends with a result",
    fields: [{ key: "agentId", kind: "pick", source: "agent", label: "Agent", none: "Any agent" },
      { key: "outcome", kind: "select", label: "Result", default: "any", options: [["any", "Any result"], ...AI_RESULTS] }] },
  "trigger.text_received": { label: "Text received", channel: "trigger", icon: "message-square", phase: 3, outs: NEXT,
    description: "Someone texts your line, optionally with a keyword",
    fields: [anyLine, { key: "keyword", kind: "text", label: "Keyword (optional)", max: 30, placeholder: "PRICING", help: "Only texts that start with this word. Leave empty for every text." }] },
  "trigger.email_received": { label: "Email received", channel: "trigger", icon: "inbox", phase: 9, outs: NEXT, fields: [],
    description: "Someone emails you (a reply or a new message)" },
  "trigger.email_engaged": { label: "Email opened or clicked", channel: "trigger", icon: "mouse-pointer-click", phase: 3, outs: NEXT,
    description: "Someone opens an email or clicks a link in it",
    fields: [{ key: "event", kind: "select", label: "When they", default: "clicked", options: [["opened", "Open an email"], ["clicked", "Click a link"]] }] },
  "trigger.recording_ready": { label: "Recording summary ready", channel: "trigger", icon: "audio-lines", phase: 4, outs: NEXT, fields: [],
    description: "Echo finishes a call or meeting summary for a contact" },
  "trigger.meeting_ended": { label: "Video meeting ended", channel: "trigger", icon: "video", phase: 4, outs: NEXT, fields: [],
    description: "A video meeting with a contact ends" },
  "trigger.form": { label: "Form submitted", channel: "trigger", icon: "file-input", phase: 9, outs: NEXT,
    description: "A website, booking or business card form is sent",
    fields: [{ key: "form", kind: "select", label: "Form", default: "any", options: [["any", "Any form"], ["website", "Website contact form"], ["booking", "Booking form"], ["card", "Digital business card"]] }] },
  "trigger.webhook": { label: "Inbound webhook", channel: "trigger", icon: "webhook", phase: 9, outs: NEXT, fields: [],
    description: "Another app adds someone through the Redial API" },
  "trigger.schedule": { label: "On a schedule", channel: "trigger", icon: "calendar-clock", phase: 3, outs: NEXT,
    description: "Every day, week or month, for a group of contacts",
    fields: [
      { key: "every", kind: "select", label: "Every", default: "week", options: [["day", "Day"], ["week", "Week"], ["month", "Month"]] },
      { key: "weekday", kind: "select", label: "On (weekly)", default: "mon", options: [["mon", "Monday"], ["tue", "Tuesday"], ["wed", "Wednesday"], ["thu", "Thursday"], ["fri", "Friday"], ["sat", "Saturday"], ["sun", "Sunday"]] },
      { key: "time", kind: "text", label: "At", max: 5, default: "09:00", placeholder: "09:00" },
      { key: "who", kind: "select", label: "Who", default: "tag", options: [["leads", "Open leads"], ["clients", "Clients"], ["tag", "Contacts with a tag"], ["all", "All contacts"]] },
      { key: "tag", kind: "text", label: "Tag (when Who is a tag)", max: 40 },
    ] },
  "trigger.date": { label: "Date field", channel: "trigger", icon: "cake", phase: 3, outs: NEXT,
    description: "A day before (or on) a contact's birthday",
    fields: [{ key: "field", kind: "select", label: "Date", default: "birthday", options: [["birthday", "Birthday"]] }, { key: "daysBefore", kind: "number", label: "Days before (0 = on the day)", min: 0, max: 90, default: 0 }] },
  "trigger.waitlist": { label: "Joined the waitlist", channel: "trigger", icon: "list-plus", phase: 7, admin: true, outs: NEXT, fields: [],
    description: "Someone joins a Redial or Echo waitlist (Admin)" },
  "trigger.signup": { label: "New account", channel: "trigger", icon: "user-check", phase: 7, admin: true, outs: NEXT, fields: [],
    description: "Someone signs up for Redial (Admin)" },
  "trigger.purchase": { label: "Purchase or subscription", channel: "trigger", icon: "credit-card", phase: 7, admin: true, outs: NEXT,
    description: "An order is paid, or a subscription starts or ends (Admin)",
    fields: [{ key: "event", kind: "select", label: "When", default: "paid", options: [["paid", "An order is paid"], ["started", "A subscription starts"], ["canceled", "A subscription is canceled"]] }] },

  // Timing and logic -----------------------------------------------------------
  wait: { label: "Wait", channel: "logic", icon: "hourglass", phase: 2, outs: NEXT,
    description: "Pause for a while before the next step", fields: [amount("Wait for", 1), unit("days")] },
  wait_until: { label: "Wait until", channel: "logic", icon: "clock", phase: 3, outs: NEXT,
    description: "Pause until a time of day, a weekday, or around a booking",
    fields: [
      { key: "mode", kind: "select", label: "Until", default: "time", options: [["time", "A time of day"], ["weekday", "A weekday"], ["before_booking", "Before their next booking"], ["after_booking", "After their last booking"]] },
      { key: "time", kind: "text", label: "Time (24h, their time zone)", max: 5, default: "09:00" },
      { key: "weekday", kind: "select", label: "Weekday", default: "mon", options: [["mon", "Monday"], ["tue", "Tuesday"], ["wed", "Wednesday"], ["thu", "Thursday"], ["fri", "Friday"], ["sat", "Saturday"], ["sun", "Sunday"]] },
      { key: "amount", kind: "number", label: "Hours (for bookings)", min: 0, max: 720, default: 2 },
    ] },
  wait_for: { label: "Wait for", channel: "logic", icon: "timer", phase: 3, outs: [["happened", "It happened"], ["timedOut", "Timed out"]],
    description: "Wait for a reply, open, click, booking or answered call",
    fields: [
      { key: "event", kind: "select", label: "Wait for", default: "reply_text", options: [["reply_text", "A text reply"], ["reply_email", "An email reply"], ["email_open", "The email to be opened"], ["email_click", "A link to be clicked"], ["booking", "A booking"], ["call_answered", "An answered call"]] },
      amount("Give up after", 2), unit("days"),
    ] },
  split: { label: "Split", channel: "logic", icon: "split", phase: 2, outs: [["else", "Everyone else"]],
    description: "Send people down a path by rules", fields: [{ key: "rules", kind: "list", item: "rule", label: "Rules (checked in order)", min: 1, max: 10 }] },
  ab: { label: "A/B split", channel: "logic", icon: "shuffle", phase: 3, outs: [],
    description: "Split people at random to compare messages", fields: [{ key: "branches", kind: "list", item: "branch", label: "Branches", min: 2, max: 5 }] },
  hours: { label: "Business hours", channel: "logic", icon: "sun", phase: 3, outs: [["open", "Open"], ["closed", "Closed"]],
    description: "Go one way during your hours, another way outside them",
    fields: [{ key: "days", kind: "select", label: "Days", default: "weekdays", options: [["weekdays", "Monday to Friday"], ["everyday", "Every day"], ["mon_sat", "Monday to Saturday"]] },
      { key: "from", kind: "text", label: "Opens (24h)", max: 5, default: "09:00" }, { key: "to", kind: "text", label: "Closes (24h)", max: 5, default: "17:00" }] },
  goal: { label: "Goal", channel: "logic", icon: "flag", phase: 3, outs: NEXT,
    description: "When this happens, people skip ahead to here",
    fields: [{ key: "event", kind: "select", label: "Goal", default: "booked", options: [["booked", "They book"], ["replied", "They reply"], ["deal_won", "Their deal is won"], ["tag", "They get a tag"]] }, { key: "tag", kind: "text", label: "Tag (for the tag goal)", max: 40 }] },
  go_to: { label: "Go to automation", channel: "logic", icon: "git-branch", phase: 3, outs: [],
    description: "Move people into another automation", fields: [{ key: "automationId", kind: "pick", source: "automation", label: "Automation", required: true }] },
  end: { label: "End", channel: "logic", icon: "circle-stop", phase: 2, outs: [], description: "People leave the automation here", fields: [] },

  // Email --------------------------------------------------------------------
  send_email: { label: "Send email", channel: "email", icon: "mail", phase: 2, outs: [["sent", "Sent"], ["skipped", "Skipped"], ["failed", "Failed"]],
    description: "Send one of your templates, or write it here",
    fields: [
      { key: "templateId", kind: "pick", source: "emailTemplate", label: "Email template", none: "Write it here instead", help: "Templates are sent as they are. Edit them on the Emails page." },
      { key: "subject", kind: "text", label: "Subject (when writing it here)", max: 200, merge: true },
      { key: "body", kind: "text", label: "Message (when writing it here)", rows: 8, max: 10000, merge: true },
      PURPOSE,
    ] },
  email_team: { label: "Email a team member", channel: "email", icon: "mail-plus", phase: 2, outs: [["sent", "Sent"], ["failed", "Failed"]],
    description: "An internal email, like a hot lead alert",
    fields: [{ key: "to", kind: "pick", source: "member", label: "To", none: "The contact's owner" }, { key: "subject", kind: "text", label: "Subject", max: 200, required: true, merge: true }, { key: "body", kind: "text", label: "Message", rows: 5, max: 4000, merge: true }] },

  // SMS ----------------------------------------------------------------------
  send_sms: { label: "Send text", channel: "sms", icon: "message-square-text", phase: 2, outs: [["sent", "Sent"], ["skipped", "Skipped"], ["failed", "Failed"]],
    description: "Text the contact from one of your lines",
    fields: [
      { key: "lineId", kind: "pick", source: "line", label: "From line", required: true },
      { key: "body", kind: "text", label: "Message", rows: 5, max: 1600, required: true, merge: true, help: "Skipped for people who opted out, have no mobile number, or during quiet hours (it waits for morning instead)." },
      { key: "imageUrl", kind: "text", label: "Picture link (optional)", max: 500, placeholder: "https://…" },
      PURPOSE,
    ] },
  sms_team: { label: "Text a team member", channel: "sms", icon: "message-square-plus", phase: 2, outs: [["sent", "Sent"], ["failed", "Failed"]],
    description: "An internal text alert",
    fields: [{ key: "to", kind: "pick", source: "member", label: "To", none: "The contact's owner" }, { key: "body", kind: "text", label: "Message", rows: 4, max: 600, required: true, merge: true }] },

  // Voice --------------------------------------------------------------------
  ai_call: { label: "AI call", channel: "voice", icon: "phone-outgoing", phase: 4,
    outs: AI_RESULTS,
    description: "One of your AI Voice Agents calls them",
    fields: [{ key: "agentId", kind: "pick", source: "agent", label: "AI Voice Agent", required: true, help: "The agent calls with its own script, calling hours, retries and consent rules, and this waits up to 7 days for the result. People it can't call take the Skipped path." }] },
  call_bridge: { label: "Call me, then connect", channel: "voice", icon: "phone-call", phase: 4, outs: [["connected", "Connected"], ["noAnswer", "No answer"], ["failed", "Failed"]],
    description: "Rings you or a teammate first, then calls the contact",
    fields: [{ key: "to", kind: "pick", source: "member", label: "Ring first", none: "The contact's owner" }, { key: "lineId", kind: "pick", source: "line", label: "Call from line", required: true },
      { key: "whisper", kind: "text", label: "What you hear first", max: 300, default: "Calling {{contact.name}} now.", merge: true }] },
  send_to_tree: { label: "Next call goes to a Call Tree", channel: "voice", icon: "workflow", phase: 4, outs: NEXT,
    description: "Their next call to your line is answered by a chosen Call Tree",
    fields: [{ key: "callTreeId", kind: "pick", source: "callTree", label: "Call Tree", required: true }, { key: "days", kind: "number", label: "For (days)", min: 1, max: 90, default: 7 }] },

  // CRM and work -------------------------------------------------------------
  update_contact: { label: "Update contact", channel: "crm", icon: "user-pen", phase: 2, outs: NEXT, description: "Change a field on the contact",
    fields: [{ key: "field", kind: "select", label: "Field", default: "company_name", options: [["first_name", "First name"], ["last_name", "Last name"], ["company_name", "Company"], ["email", "Email"], ["phone", "Phone"], ["city", "City"], ["state", "State"], ["notes", "Notes"]] },
      { key: "value", kind: "text", label: "New value", max: 500, merge: true }] },
  tag: { label: "Add or remove tags", channel: "crm", icon: "tag", phase: 2, outs: NEXT, description: "Tag the contact (or take tags off)",
    fields: [{ key: "action", kind: "select", label: "Action", default: "add", options: [["add", "Add"], ["remove", "Remove"]] }, { key: "tags", kind: "tags", label: "Tags", max: 10, placeholder: "hot-lead" }] },
  lead_status: { label: "Set lead status", channel: "crm", icon: "list-checks", phase: 2, outs: NEXT, description: "Move the lead to a status",
    fields: [{ key: "status", kind: "select", label: "Status", default: "contacted", options: LEAD_STATUS }] },
  create_deal: { label: "Create deal", channel: "crm", icon: "circle-dollar-sign", phase: 2, outs: NEXT, description: "Add a deal to the pipeline",
    fields: [{ key: "title", kind: "text", label: "Deal name", max: 120, default: "{{contact.name}}", merge: true }, { key: "stage", kind: "pick", source: "stage", label: "Stage", required: true },
      { key: "amount", kind: "number", label: "Amount ($)", min: 0, max: 10000000, default: 0 }] },
  move_stage: { label: "Move deal stage", channel: "crm", icon: "kanban", phase: 2, outs: [["moved", "Moved"], ["blocked", "Steps missing"]],
    description: "Move their open deal (follows the stage checklist)", fields: [{ key: "stage", kind: "pick", source: "stage", label: "Move to", required: true }] },
  assign_owner: { label: "Assign owner", channel: "crm", icon: "user-round-check", phase: 2, outs: NEXT, description: "Give the contact an owner",
    fields: [{ key: "mode", kind: "select", label: "How", default: "person", options: [["person", "A person"], ["round_robin", "Take turns (round robin)"]] }, { key: "userId", kind: "pick", source: "member", label: "Person" }] },
  add_note: { label: "Log a note", channel: "crm", icon: "notebook-pen", phase: 2, outs: NEXT, description: "Add a note to the contact's timeline",
    fields: [{ key: "text", kind: "text", label: "Note", rows: 4, max: 2000, required: true, merge: true }] },
  create_task: { label: "Create task", channel: "crm", icon: "square-check", phase: 2, outs: NEXT, description: "A to-do for you or a teammate",
    fields: [{ key: "title", kind: "text", label: "Task", max: 200, required: true, merge: true }, { key: "dueInDays", kind: "number", label: "Due in (days)", min: 0, max: 365, default: 1 },
      { key: "assignee", kind: "pick", source: "member", label: "Assign to", none: "The contact's owner" }] },
  plan_task: { label: "Add plan task", channel: "crm", icon: "list-todo", phase: 2, outs: NEXT, description: "Add a checklist task to one of your Plans",
    fields: [{ key: "planId", kind: "pick", source: "plan", label: "Plan", required: true }, { key: "title", kind: "text", label: "Task", max: 200, required: true, merge: true }] },
  opt_out: { label: "Opt out", channel: "crm", icon: "ban", phase: 2, outs: NEXT, description: "Stop texts, emails or calls to them",
    fields: [{ key: "channel", kind: "select", label: "Stop", default: "all", options: [["all", "Everything"], ["sms", "Texts"], ["email", "Marketing email"], ["calls", "AI calls"]] }] },

  // Calendar and video ---------------------------------------------------------
  booking_link: { label: "Send booking link", channel: "calendar", icon: "calendar-plus", phase: 9, outs: [["sent", "Sent"], ["failed", "Failed"]],
    description: "Text or email your booking page",
    fields: [{ key: "via", kind: "select", label: "Send by", default: "sms", options: [["sms", "Text"], ["email", "Email"]] }, { key: "lineId", kind: "pick", source: "line", label: "From line (texts)" },
      { key: "message", kind: "text", label: "Message", rows: 3, max: 600, default: "Pick a time that works for you: {{booking_link}}", merge: true }] },
  create_event: { label: "Add to calendar", channel: "calendar", icon: "calendar-days", phase: 4, outs: NEXT, description: "Put an event on your calendar",
    fields: [{ key: "title", kind: "text", label: "Title", max: 120, default: "Follow up with {{contact.name}}", merge: true }, { key: "inDays", kind: "number", label: "In (days)", min: 0, max: 365, default: 1 },
      { key: "time", kind: "text", label: "At (24h)", max: 5, default: "10:00" }, { key: "minutes", kind: "number", label: "Length (minutes)", min: 5, max: 480, default: 30 }] },
  video_meeting: { label: "Video meeting invite", channel: "calendar", icon: "video", phase: 4, outs: [["sent", "Sent"], ["failed", "Failed"]],
    description: "Set up a Redial video meeting and send the invite",
    fields: [{ key: "title", kind: "text", label: "Title", max: 120, default: "Call with {{contact.first_name}}", merge: true },
      { key: "when", kind: "select", label: "When", default: "scheduled", options: [["now", "Right now"], ["scheduled", "Later"]] },
      { key: "inDays", kind: "number", label: "In (days)", min: 0, max: 60, default: 1 }, { key: "time", kind: "text", label: "At (24h)", max: 5, default: "10:00" },
      { key: "via", kind: "select", label: "Invite by", default: "both", options: [["both", "Text and email"], ["sms", "Text"], ["email", "Email"]] },
      { key: "lineId", kind: "pick", source: "line", label: "From line (texts)" }] },

  // AI -------------------------------------------------------------------------
  ai_write: { label: "AI writes a message", channel: "ai", icon: "sparkles", phase: 5, outs: [["next", "Next"], ["failed", "Failed"]],
    description: "AI drafts a text or email from the contact's history",
    fields: [{ key: "via", kind: "select", label: "Message", default: "sms", options: [["sms", "Text"], ["email", "Email"]] },
      { key: "prompt", kind: "text", label: "What to write", rows: 4, max: 2000, required: true, default: "A short, friendly follow-up asking if they have any questions.", merge: true },
      { key: "then", kind: "select", label: "Then", default: "approve", options: [["approve", "Ask me to approve it, then send"], ["send", "Send it"], ["save", "Save it for the next block ({{ai.message}})"]] },
      { key: "lineId", kind: "pick", source: "line", label: "From line (texts)" }] },
  ai_classify: { label: "AI sorts the reply", channel: "ai", icon: "brain", phase: 5, outs: [["other", "Something else"]],
    description: "Reads their last reply and picks a path", fields: [{ key: "intents", kind: "list", item: "intent", label: "Paths", min: 1, max: 8 }] },
  ai_summarize: { label: "AI summary", channel: "ai", icon: "file-text", phase: 5, outs: NEXT,
    description: "Sums up the conversation so far as a note", fields: [{ key: "save", kind: "select", label: "Save to", default: "note", options: [["note", "A note on the contact"], ["var", "{{ai.summary}} for later blocks"]] }] },

  // Team ---------------------------------------------------------------------
  notify: { label: "Notify", channel: "team", icon: "bell", phase: 2, outs: NEXT, description: "An alert in Redial and on your phone",
    fields: [{ key: "to", kind: "pick", source: "member", label: "Who", none: "The contact's owner" }, { key: "title", kind: "text", label: "Title", max: 120, required: true, default: "{{contact.name}} needs a look", merge: true },
      { key: "body", kind: "text", label: "Details", rows: 3, max: 1000, merge: true }] },
  approval: { label: "Approval", channel: "team", icon: "shield-check", phase: 5, outs: [["approved", "Approved"], ["declined", "Declined"], ["timedOut", "Timed out"]],
    description: "Pause until a teammate approves",
    fields: [{ key: "to", kind: "pick", source: "member", label: "Who approves", none: "The contact's owner" }, { key: "message", kind: "text", label: "What to approve", rows: 3, max: 1000, required: true, merge: true },
      amount("Give up after", 1), unit("days")] },

  // Data -----------------------------------------------------------------------
  set: { label: "Set a value", channel: "data", icon: "variable", phase: 2, outs: NEXT, description: "Save a value to use in later blocks",
    fields: [{ key: "name", kind: "text", label: "Name", max: 40, required: true, placeholder: "offer" }, { key: "value", kind: "text", label: "Value", max: 500, merge: true }] },
  http: { label: "HTTP / webhook", channel: "data", icon: "webhook", phase: 2, outs: [["success", "Success"], ["failed", "Failed"]], description: "Send data to another app",
    fields: [{ key: "method", kind: "select", label: "Method", default: "POST", options: [["POST", "POST"], ["GET", "GET"], ["PUT", "PUT"], ["PATCH", "PATCH"]] },
      { key: "url", kind: "text", label: "URL", max: 500, required: true, placeholder: "https://…" }, { key: "body", kind: "text", label: "Body", rows: 6, max: 8000, merge: true }] },
  lookup: { label: "Find a contact", channel: "data", icon: "search", phase: 2, outs: [["found", "Found"], ["notFound", "Not found"]],
    description: "Look someone up by email or phone",
    fields: [{ key: "by", kind: "select", label: "By", default: "email", options: [["email", "Email"], ["phone", "Phone"]] }, { key: "value", kind: "text", label: "Value", max: 200, required: true, merge: true }] },
} as const satisfies Record<string, BlockDef>;

export type BlockType = keyof typeof RAW | CallType;
// The phone call blocks (Call Tree's, step 8a) come from call-blocks.ts.
export const BLOCKS: Record<BlockType, BlockDef> = { ...RAW, ...CALL_BLOCKS };
export const BLOCK_TYPES = Object.keys(BLOCKS) as BlockType[];
export const def = (t: BlockType): BlockDef => BLOCKS[t];
export const isTrigger = (t: string) => t.startsWith("trigger.");

/** Merge fields people can use in text. */
export const MERGE_FIELDS = [
  "{{contact.first_name}}", "{{contact.name}}", "{{contact.company}}", "{{contact.email}}", "{{contact.phone}}",
  "{{owner.name}}", "{{business.name}}", "{{booking.when}}", "{{booking_link}}", "{{deal.name}}", "{{deal.stage}}",
] as const;

/** A field label mid-sentence: "Email template" -> "email template", but "AI Voice Agent" keeps its capitals. */
export function lowerLabel(label: string) {
  return /^[A-Z]{2}/.test(label) ? label : label.charAt(0).toLowerCase() + label.slice(1);
}
