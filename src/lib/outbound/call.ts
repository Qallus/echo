import "server-only";
import { isUuid } from "@/lib/data";
import { workspacesFor } from "@/lib/line/server";
import { aiSlots, bookTool, openSlots, slotLabel, type Hours, type Slot } from "@/lib/flows/ai-book";
import { routeTool } from "@/lib/flows/ai-routes";
import { emptyVars, type Vars } from "@/lib/flows/eval";
import { flowKind, flowSchema, type Flow } from "@/lib/flows/schema";
import { MIN_SECONDS_TO_SCREEN, redialUsage } from "@/lib/redial/usage";
import type { Line } from "@/lib/redial/types";
import type { createAdminClient } from "@/lib/supabase/admin";
import { sendFlowMessage } from "@/lib/flows/live-blocks";
import { assistantRules } from "@/lib/redial/assistant-options";
import { compileScript, realName, scriptInstructions, type Outcome, type Script } from "./script";

// One outbound AI call, from the webhooks (service role; signed by Twilio or
// the voice gateway). A call belongs to an outbound target (a person in a
// campaign; "Call with AI" on a contact is a one-person campaign). The
// gateway knows the call as "outbound_<redial_calls.id>".

type Db = ReturnType<typeof createAdminClient>;

export const OUTBOUND_PREFIX = "outbound_";
export const outboundCallId = (id: string) => `${OUTBOUND_PREFIX}${id}`;
export const outboundRowId = (callId: string) => {
  const id = callId.startsWith(OUTBOUND_PREFIX) ? callId.slice(OUTBOUND_PREFIX.length) : "";
  return isUuid(id) ? id : null;
};

export const pretty = (n: string | null | undefined) => (n ? n.replace(/^\+1(\d{3})(\d{3})(\d{4})$/, "($1) $2-$3") : "");

export const OUTCOME_LABELS: Record<Outcome, string> = {
  booked: "Booked", confirmed: "Confirmed", rescheduled: "Rescheduled", canceled: "Wants to cancel", qualified: "Qualified",
  not_interested: "Not interested", callback_requested: "Wants a call back", voicemail: "Left a voicemail", wrong_number: "Wrong number",
  transferred: "Transferred", completed: "Talked", opted_out: "Asked not to be called", no_answer: "No answer", busy: "Busy",
};

const NOTIFY_OUTCOMES: Outcome[] = ["booked", "callback_requested", "qualified", "transferred", "rescheduled", "canceled"];

export type Target = { id: string; campaign_id: string; contact_id: string; phone: string | null; status: string; attempts: number; outcome: string | null; last_call_id: string | null };
type Campaign = {
  id: string; workspace_id: string | null; owner_id: string; name: string; job: string; flow_id: string | null; line_id: string | null; status: string;
  audience: Record<string, unknown> | null; max_attempts: number; retry_hours: number; voicemail: "message" | "hang_up"; voicemail_message: string | null; max_seconds: number;
  agent_name: string | null; voice: string | null; about: string | null;
};
type Contact = { id: string; first_name: string; last_name: string | null; company_name: string | null; company_id: string | null; role: string; lead_status: string | null; interest: string | null };

export type CallContext = {
  target: Target; campaign: Campaign; contact: Contact; line: Line; flow: Flow; flowId: string; versionId: string;
  vars: Vars; business: string; assistant: string; single: boolean;
};

/** Everything a call needs, from its target. Null if anything is missing or the script isn't a published outbound tree. */
export async function callContext(db: Db, targetId: string): Promise<CallContext | null> {
  const { data: target } = await db.from("outbound_targets").select("id, campaign_id, contact_id, phone, status, attempts, outcome, last_call_id").eq("id", targetId).maybeSingle<Target>();
  if (!target) return null;
  const { data: campaign } = await db.from("outbound_campaigns").select("*").eq("id", target.campaign_id).maybeSingle<Campaign>();
  if (!campaign?.flow_id || !campaign.line_id) return null;
  const [{ data: contact }, { data: line }, { data: f }] = await Promise.all([
    db.from("crm_contacts").select("id, first_name, last_name, company_name, company_id, role, lead_status, interest").eq("id", target.contact_id).maybeSingle<Contact>(),
    db.from("redial_lines").select("*").eq("id", campaign.line_id).maybeSingle<Line>(),
    db.from("call_flows").select("published_version_id").eq("id", campaign.flow_id).maybeSingle(),
  ]);
  if (!contact || !line || !f?.published_version_id) return null;
  const { data: version } = await db.from("call_flow_versions").select("definition").eq("id", f.published_version_id).maybeSingle();
  const parsed = version ? flowSchema.safeParse(version.definition) : null;
  if (!parsed?.success || flowKind(parsed.data) !== "outbound") return null;
  const flow = parsed.data;

  const business = campaign.workspace_id
    ? (await db.from("workspaces").select("name").eq("id", campaign.workspace_id).maybeSingle()).data?.name ?? line.label
    : "Redial";
  // The agent's own name, or the line's assistant.
  const assistant = campaign.agent_name?.trim() || line.assistant_name?.trim() || "the assistant";
  // The next appointment, for reminders.
  const { data: next } = await db.from("bookings").select("title, starts_at").eq("contact_id", contact.id).gt("starts_at", new Date().toISOString())
    .neq("status", "canceled").order("starts_at").limit(1).maybeSingle();
  // Placeholder names ("Caller", a phone number) become "there": "Hi there".
  const first = realName(contact.first_name), last = first ? realName(contact.last_name) : "";
  const name = [first, last].filter(Boolean).join(" ");
  const vars: Vars = {
    ...emptyVars({ to: target.phone ?? "", from: line.number }, { name: line.label, number: line.number }),
    contact: { first_name: first || "there", last_name: last, name: name || "there", company: contact.company_name ?? "", interest: contact.interest ?? "" },
    campaign: {
      name: campaign.name, assistant, business, callback_number: pretty(line.number),
      appointment: next ? `${next.title ? `${next.title}, ` : ""}${slotLabel(new Date(next.starts_at), flow.settings.timezone)}` : "",
    },
  };
  return {
    target, campaign, contact, line, flow, flowId: campaign.flow_id, versionId: f.published_version_id, vars, business, assistant,
    single: campaign.audience?.single === true,
  };
}

const saveTool = {
  type: "function", name: "save_call_details",
  description: "Save a short record of this call. Call once near the end, before saying goodbye.",
  parameters: {
    type: "object",
    properties: {
      summary: { type: "string", description: "Two or three sentences: what was discussed and what happens next." },
      caller_name: { type: "string", description: "The name of the person you spoke with, if they said it." },
      message: { type: "string", description: "Anything they asked you to pass on, in their words where possible." },
    },
    required: ["summary"],
  },
};

// Where a booking goes: the campaign's workspace calendar, or the line owner's own.
async function bookingWorkspace(db: Db, ctx: CallContext) {
  return ctx.campaign.workspace_id ?? (await workspacesFor(db, ctx.line.owner_id)).personal?.id ?? null;
}

const textTool = {
  type: "function", name: "send_text_confirmation",
  description: "Text them the day and time you just booked, to the number you called. Only after book_appointment worked and they said yes to a text.",
  parameters: { type: "object", properties: {} },
};

// Line rules written for answering calls; on a call we placed, the script decides.
const INBOUND_ONLY_RAILS = new Set(["no_booking", "no_surveys", "on_topic"]);

/** The gateway's session for an outbound call, or an error message. */
export async function outboundSession(db: Db, rowId: string): Promise<{ error: string } | Record<string, unknown>> {
  const { data: call } = await db.from("redial_calls").select("id, status, owner_id, direction, target_id, twilio_sid").eq("id", rowId).maybeSingle();
  if (!call || call.direction !== "outbound" || call.status !== "screening" || !call.target_id) return { error: "Call isn't active." };
  const ctx = await callContext(db, call.target_id);
  if (!ctx) return { error: "Call setup is incomplete." };
  const usage = await redialUsage(db, call.owner_id);
  if (!usage || usage.remaining_seconds < MIN_SECONDS_TO_SCREEN) return { error: "No AI minutes left." };

  const script = compileScript(ctx.flow, ctx.vars);
  const tools: Record<string, unknown>[] = [saveTool, routeTool(script.paths.map((p) => ({ out: p.id, label: p.label })))];
  let bookNote = "";
  const liveTools: string[] = [];
  const runVars: Record<string, string> = {};
  const known = ctx.vars.contact?.name && ctx.vars.contact.name !== "there" ? ctx.vars.contact.name : "";
  if (script.book) {
    const cfg = script.book.node.config as { what?: string; minutes?: number; week?: Hours; noticeHours?: number; daysAhead?: number; daysOff?: string[]; instructions?: string };
    const ws = await bookingWorkspace(db, ctx);
    const minutes = Number(cfg.minutes) || 30, days = Number(cfg.daysAhead) || 14, now = new Date();
    const { data: busy } = ws
      ? await db.from("calendar_events").select("starts_at, ends_at").eq("workspace_id", ws).eq("all_day", false)
        .lt("starts_at", new Date(now.getTime() + (days + 1) * 86400000).toISOString()).gt("ends_at", now.toISOString()).limit(1000)
      : { data: [] };
    const slots: Slot[] = ws ? openSlots({
      now, tz: ctx.flow.settings.timezone, hours: cfg.week ?? {}, minutes, noticeHours: Number(cfg.noticeHours ?? 2), daysAhead: days,
      busy: (busy ?? []).map((b) => ({ start: b.starts_at, end: b.ends_at })), daysOff: cfg.daysOff ?? [],
    }) : [];
    const what = String(cfg.what || "an appointment");
    if (slots.length) {
      tools.push(bookTool(slots), textTool);
      liveTools.push("book_appointment", "send_text_confirmation");
      runVars.ai_slots = JSON.stringify(slots);
      runVars.ai_book = JSON.stringify({ ws, minutes, what, owner: ctx.campaign.owner_id });
      bookNote = `Booking: if they want to book ${what}, these are the only open times (never offer or accept one that isn't listed):\n${slots.map((s) => `- ${s.id}: ${s.label}`).join("\n")}\n`
        + "Ask what day and time works best for them. If what they ask for is open, take it. If not, say so simply and suggest the one or two closest open times (\"I don't have 11 open, but I could do 10 or 10:30\"). "
        + (known ? `You already know their name (${known}); don't ask for it again. ` : "Ask their first and last name if you don't have it. ")
        + "Once they pick a time, use book_appointment straight away. It tells you whether the time was booked: if it was, confirm the day and time in your own words; if it wasn't, apologize and offer the other times it gives you. "
        + "After it's booked, ask if they'd like a text with the details. If they say yes (or ask for one at any point), use send_text_confirmation and tell them it's on its way. The call doesn't end when you book: carry on until they're done. "
        + `If none of the times work, use route_call with path noTime.${cfg.instructions?.trim() ? `\n${cfg.instructions.trim()}` : ""}`;
    } else {
      bookNote = `Booking: there are no open times you can book right now. If they want to book ${what}, say someone from ${ctx.business} will call to set it up, and use route_call with path noTime.`;
    }
  }
  if (Object.keys(runVars).length) {
    const { data: run } = await db.from("call_flow_runs").select("id, vars").eq("call_id", rowId).maybeSingle();
    if (run) {
      const vars = run.vars as { flow?: Record<string, string> };
      await db.from("call_flow_runs").update({ vars: { ...vars, flow: { ...vars.flow, ...runVars } } }).eq("id", run.id);
    }
  }
  const person = known || "this person";
  const maxSeconds = Math.max(MIN_SECONDS_TO_SCREEN, Math.min(ctx.campaign.max_seconds, script.maxMinutes * 60 + 60, usage.remaining_seconds));
  return {
    callId: outboundCallId(rowId), model: "grok-voice-latest", voice: ctx.campaign.voice || ctx.line.voice, maxSeconds,
    instructions: scriptInstructions(script, {
      assistant: ctx.assistant, business: ctx.business, person, bookNote, about: ctx.campaign.about?.trim() || ctx.line.about || "", interest: ctx.contact.interest ?? "", callback: pretty(ctx.line.number), rules: assistantRules({ ...ctx.line, guardrails: (ctx.line.guardrails ?? []).filter((g) => !INBOUND_ONLY_RAILS.has(g)) }, ctx.business),
    }),
    tools,
    // Booking and the text confirmation are done by Echo mid-call (/api/webhooks/redial/tool).
    liveTools,
    // The disclosure always plays in full; check in once if it goes quiet.
    interruptGreeting: false, silenceFollowup: true, silenceCheckin: null, silenceGoodbye: null,
  };
}

/** The script for a call (for the AMD and result webhooks). */
export async function callScript(db: Db, targetId: string): Promise<{ ctx: CallContext; script: Script } | null> {
  const ctx = await callContext(db, targetId);
  return ctx ? { ctx, script: compileScript(ctx.flow, ctx.vars) } : null;
}

// The AI chose how the call ends (route_call), or booked a time (route "booked").
export async function applyRoute(db: Db, rowId: string, route: string, collected: Record<string, string> | null) {
  const { data: call } = await db.from("redial_calls").select("id, target_id, to_number, outcome").eq("id", rowId).maybeSingle();
  if (!call?.target_id) return;
  const s = await callScript(db, call.target_id);
  if (!s) return;
  const { ctx, script } = s;
  // Booked mid-call (outboundTool): the call's ending doesn't undo that, unless they opted out.
  if (call.outcome === "booked" && route !== "opted_out" && route !== "booked") {
    await db.from("redial_calls").update({ flow_route: route }).eq("id", rowId);
    return;
  }
  let outcome: Outcome | null = null, retryHours: number | null = null, note = "";

  if (route === "booked" && script.book) {
    const when = await bookOutbound(db, rowId, ctx, collected ?? {});
    if (when) { outcome = script.book.booked.outcome ?? "booked"; retryHours = script.book.booked.retryHours; note = `Booked ${when}.`; }
    else { outcome = "callback_requested"; note = "They chose a time, but it was taken before it could be booked. Call them back to set it up."; }
  } else {
    const path = script.paths.find((p) => p.id === route);
    if (!path) return;
    outcome = path.outcome ?? "completed";
    retryHours = path.retryHours;
  }
  if (outcome === "opted_out" && call.to_number) {
    // Spoken opt-out: on the do-not-call list at once. Never deleted by this.
    await db.from("call_do_not_call").upsert({
      workspace_id: ctx.campaign.workspace_id, phone: call.to_number, contact_id: ctx.contact.id, source: "spoken_on_call",
      reason: "Asked on an AI call not to be called again.", created_by: ctx.campaign.owner_id,
    }, { onConflict: "workspace_id,phone", ignoreDuplicates: true });
  }
  await db.from("redial_calls").update({ outcome, flow_route: route, ...(note ? { message: note } : {}) }).eq("id", rowId);
  await db.from("outbound_targets").update({
    outcome, ...(retryHours && !ctx.single ? { next_attempt_at: new Date(Date.now() + retryHours * 3600000).toISOString() } : {}),
  }).eq("id", ctx.target.id);
}

// A tool the AI uses mid-call (the gateway's liveTools): its answer goes
// straight back to the AI and the conversation carries on.
export async function outboundTool(db: Db, rowId: string, tool: string, args: Record<string, unknown>): Promise<Record<string, unknown>> {
  const { data: call } = await db.from("redial_calls").select("id, status, direction, target_id, to_number").eq("id", rowId).maybeSingle();
  if (!call || call.direction !== "outbound" || call.status !== "screening" || !call.target_id) return { error: "This call isn't active." };
  const ctx = await callContext(db, call.target_id);
  const { data: run } = await db.from("call_flow_runs").select("id, vars").eq("call_id", rowId).maybeSingle();
  if (!ctx || !run) return { error: "This call isn't set up for that." };
  const runVars = run.vars as { flow?: Record<string, string> };
  const flow = runVars.flow ?? {};
  const remember = (extra: Record<string, string>) =>
    db.from("call_flow_runs").update({ vars: { ...runVars, flow: { ...flow, ...extra } } }).eq("id", run.id);

  if (tool === "book_appointment") {
    if (flow.booked_when) return { booked: true, when: flow.booked_when, note: "Already booked on this call." };
    const picked = { slot: String(args.slot ?? ""), caller_name: String(args.caller_name ?? ""), reason: String(args.reason ?? "") };
    const when = await bookOutbound(db, rowId, ctx, picked);
    if (!when) {
      const others = aiSlots(flow).filter((x) => x.id !== picked.slot).slice(0, 4).map((x) => `${x.id}: ${x.label}`);
      return { booked: false, error: "That time isn't open any more.", other_times: others };
    }
    await remember({ booked_when: when });
    const booked = compileScript(ctx.flow, ctx.vars).book?.booked;
    const outcome = booked?.outcome ?? "booked";
    await db.from("redial_calls").update({ outcome: "booked", flow_route: "booked" }).eq("id", rowId);
    await db.from("outbound_targets").update({
      outcome, ...(booked?.retryHours && !ctx.single ? { next_attempt_at: new Date(Date.now() + booked.retryHours * 3600000).toISOString() } : {}),
    }).eq("id", ctx.target.id);
    return { booked: true, when };
  }

  if (tool === "send_text_confirmation") {
    if (!flow.booked_when) return { sent: false, error: "Nothing is booked yet, so there's nothing to confirm." };
    if (flow.texted === "yes") return { sent: true, note: "Already sent on this call." };
    if (!call.to_number) return { sent: false, error: "No number to text." };
    let what = "your appointment";
    try { what = String((JSON.parse(flow.ai_book || "{}") as { what?: string }).what || what); } catch {}
    const first = ctx.vars.contact?.first_name && ctx.vars.contact.first_name !== "there" ? ctx.vars.contact.first_name : "";
    const body = `${first ? `Hi ${first}, ` : ""}you're booked for ${what} with ${ctx.business} on ${flow.booked_when}. Questions? Call ${pretty(ctx.line.number)}. Reply STOP to opt out.`;
    // Asked for on the call; numbers that replied STOP are still skipped.
    const r = await sendFlowMessage(db, { number: ctx.line.number, id: ctx.line.id }, { ...ctx.vars, flow: { contact_id: ctx.contact.id } }, { channel: "sms", to: call.to_number, body }, rowId)
      .catch((e) => ({ ok: false, error: e instanceof Error ? e.message : "failed" }));
    await remember({ texted: r.ok ? "yes" : "no" });
    return r.ok ? { sent: true } : { sent: false, error: "The text couldn't be sent. Say someone will follow up with the details." };
  }
  return { error: "Unknown tool." };
}

// Puts the chosen time on the calendar, unless something took it meanwhile.
async function bookOutbound(db: Db, rowId: string, ctx: CallContext, picked: Record<string, string>): Promise<string | null> {
  const { data: run } = await db.from("call_flow_runs").select("vars").eq("call_id", rowId).maybeSingle();
  const flowVars = ((run?.vars as { flow?: Record<string, string> } | null)?.flow) ?? {};
  const slot = aiSlots(flowVars).find((x) => x.id === picked.slot);
  let book: { ws?: string | null; minutes?: number; what?: string; owner?: string };
  try { book = JSON.parse(flowVars.ai_book || "{}"); } catch { return null; }
  if (!slot || !book.ws) return null;
  const start = new Date(slot.start), end = new Date(start.getTime() + (Number(book.minutes) || 30) * 60000);
  const { count } = await db.from("calendar_events").select("id", { count: "exact", head: true }).eq("workspace_id", book.ws).eq("all_day", false)
    .lt("starts_at", end.toISOString()).gt("ends_at", start.toISOString());
  if (count) return null;
  const name = (picked.caller_name || ctx.vars.contact?.name || "").trim().slice(0, 120);
  const what = (book.what || "Appointment").replace(/^(an?|the)\s+/i, "");
  const { error } = await db.from("calendar_events").insert({
    workspace_id: book.ws, kind: "appointment", title: `${what.charAt(0).toUpperCase()}${what.slice(1)}${name ? `: ${name}` : ""}`.slice(0, 200),
    starts_at: start.toISOString(), ends_at: end.toISOString(),
    notes: [`Booked by ${ctx.assistant} (AI) on an outbound call to ${pretty(ctx.target.phone)} (${ctx.campaign.name}).`, picked.reason && `Reason: ${picked.reason.slice(0, 300)}`].filter(Boolean).join("\n"),
    attendees: name ? [name] : [], created_by: book.owner ?? null,
  });
  if (error) { console.error("[outbound] book", error.message); return null; }
  return slot.label;
}

// The call ended (Twilio status callback): the call row, the target, the
// CRM timeline, the lead status and a notification for the owner.
export async function finishOutboundCall(db: Db, targetId: string, p: { CallSid?: string; CallStatus?: string; CallDuration?: string }) {
  const ctx = await callContext(db, targetId);
  if (!ctx) return;
  const status = p.CallStatus ?? "failed";
  const answered = status === "completed";
  const { data: call } = p.CallSid
    ? await db.from("redial_calls").select("id, outcome, summary, message, transcript, recording_id").eq("twilio_sid", p.CallSid).maybeSingle()
    : { data: null };
  const fallback: Outcome = status === "busy" ? "busy" : status === "no-answer" ? "no_answer" : answered ? "completed" : "no_answer";
  const outcome = (ctx.target.outcome ?? call?.outcome ?? fallback) as Outcome;
  const duration = Number(p.CallDuration ?? 0) || 0;
  if (call) {
    await db.from("redial_calls").update({
      status: answered ? "completed" : status === "failed" ? "failed" : "missed", outcome, ended_at: new Date().toISOString(), duration_seconds: duration,
    }).eq("id", call.id);
    await db.from("call_flow_runs").update({ status: "completed", ended_at: new Date().toISOString() }).eq("call_id", call.id);
  }

  // Try again later: no answer or busy (campaigns only, up to the attempt limit).
  const retry = !ctx.single && (outcome === "no_answer" || outcome === "busy") && ctx.target.attempts < ctx.campaign.max_attempts;
  await db.from("outbound_targets").update({
    outcome, status: retry ? "queued" : status === "failed" && !call ? "failed" : "done",
    ...(retry ? { next_attempt_at: new Date(Date.now() + ctx.campaign.retry_hours * 3600000).toISOString() } : {}),
  }).eq("id", targetId).eq("status", "calling");
  if (ctx.single) await db.from("outbound_campaigns").update({ status: "completed" }).eq("id", ctx.campaign.id).eq("status", "running");

  // The contact's timeline: one entry per call.
  const transcript = Array.isArray(call?.transcript)
    ? (call!.transcript as { role: string; text: string }[]).map((t) => `${t.role === "assistant" ? ctx.assistant : ctx.vars.contact?.first_name || "Them"}: ${t.text}`).join("\n")
    : "";
  const label = OUTCOME_LABELS[outcome] ?? outcome;
  const row = {
    kind: "call", direction: "outbound", subject: `AI call: ${label}`, status: outcome,
    body: [call?.summary, call?.message].filter(Boolean).join("\n\n") || `${ctx.assistant} called for "${ctx.campaign.name}". ${label}.`,
    transcript: transcript || null, duration_seconds: duration, from_addr: ctx.line.number, to_addr: ctx.target.phone,
    external_id: p.CallSid ?? null, contact_id: ctx.contact.id, company_id: ctx.contact.company_id, workspace_id: ctx.campaign.workspace_id,
    occurred_at: new Date(Date.now() - duration * 1000).toISOString(), created_by: ctx.campaign.owner_id, recording_id: call?.recording_id ?? null,
  };
  const { error } = await db.from("crm_activities").insert(row);
  if (error && error.code !== "23505") console.error("[outbound] activity", error.message);

  // A lead we reached is no longer new.
  if (ctx.contact.role === "lead" && answered && outcome !== "voicemail" && outcome !== "wrong_number" && (!ctx.contact.lead_status || ctx.contact.lead_status === "new" || ctx.contact.lead_status === "attempting")) {
    await db.from("crm_contacts").update({ lead_status: outcome === "qualified" || outcome === "booked" ? "qualified" : "contacted" }).eq("id", ctx.contact.id);
  } else if (ctx.contact.role === "lead" && !ctx.contact.lead_status) {
    await db.from("crm_contacts").update({ lead_status: "attempting" }).eq("id", ctx.contact.id);
  }

  // An agent working through a list only notifies when there's something to do
  // (it sends a summary when it finishes); a single "Call with AI" always does.
  if (!ctx.single && !NOTIFY_OUTCOMES.includes(outcome)) return;
  const who = ctx.vars.contact?.name && ctx.vars.contact.name !== "there" ? ctx.vars.contact.name : pretty(ctx.target.phone);
  const base = ctx.campaign.workspace_id ? "" : "/admin";
  await db.from("notifications").insert({
    user_id: ctx.campaign.owner_id, type: "outbound_call", url: `${base}/contacts/${ctx.contact.id}`,
    title: `${ctx.assistant} called ${who}: ${label}`.slice(0, 200),
    body: (call?.summary || call?.message || (answered ? "The call ended." : "They didn't pick up.")).slice(0, 1000),
    data: { target: targetId, outcome },
  });
}

/** After the recording is saved, link it to the timeline entry. */
export async function linkOutboundRecording(db: Db, callSid: string) {
  const { data: call } = await db.from("redial_calls").select("recording_id").eq("twilio_sid", callSid).maybeSingle();
  if (call?.recording_id) await db.from("crm_activities").update({ recording_id: call.recording_id }).eq("kind", "call").eq("external_id", callSid);
}
