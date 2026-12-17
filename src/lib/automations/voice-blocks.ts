import "server-only";
import { createHash, randomBytes, randomInt } from "node:crypto";
import { e164, twilioSms } from "@/lib/comms/twilio";
import { pushEventChange } from "@/lib/google/calendar-sync";
import { msPushEventChange } from "@/lib/microsoft/calendar-sync";
import { siteUrl } from "@/lib/notify/senders";
import { stateTimezone } from "@/lib/outbound/eligibility";
import { segmentsOf } from "@/lib/sms/pricing";
import { loadVideoLimits } from "@/lib/video/access";
import { featureQuantity } from "@/lib/billing/features";
import { dialInNumber, formatNumber } from "@/lib/video/dial-in";
import { sendInvite, whenText, type InviteMeeting } from "@/lib/video/invites";
import { inviteText } from "@/lib/video/text-invite";
import { renderText } from "./rules";
import { dayAt } from "./timing";
import type { BlockResult, Runtime } from "./run-blocks";
import type { AutoNode } from "./schema";

// Voice and calendar blocks (Step 4): AI call, Add to calendar and Video
// meeting invite. They run as the service role for whoever published the
// automation, inside the automation's workspace, with the same rules as the
// pages they come from: the AI Voice Agent's dialer checks consent, do-not-call
// and calling hours before every call, and invites skip people who opted out.

const str = (v: unknown) => String(v ?? "");
const cfgOf = (n: AutoNode) => n.config as Record<string, unknown>;
const EMAIL = /^[^\s@<>"]+@[^\s@<>"]+\.[^\s@<>"]+$/;
const CODE_CHARS = "23456789abcdefghjkmnpqrstuvwxyz";
const shortCode = () => Array.from({ length: 12 }, () => CODE_CHARS[randomInt(CODE_CHARS.length)]).join("");
const skip = (detail: string): BlockResult => ({ status: "skipped", out: "skipped", detail });
const when = (d: Date, tz: string) => d.toLocaleString("en-US", { timeZone: tz, weekday: "short", month: "short", day: "numeric", hour: "numeric", minute: "2-digit" });

/** Can whoever published the automation text from this line (its owner, or shared with "send texts")? */
export async function lineFor(rt: Runtime, lineId: string) {
  if (!lineId) return null;
  const { data: line } = await rt.db.from("redial_lines").select("id, number, owner_id").eq("id", lineId).maybeSingle();
  if (!line?.number) return null;
  if (line.owner_id === rt.sender.id) return line;
  const { data: grant } = await rt.db.from("redial_line_grants").select("capabilities").eq("line_id", lineId).eq("user_id", rt.sender.id).maybeSingle();
  return (grant?.capabilities as string[] | null)?.includes("send_texts") ? line : null;
}

/** How long an AI call block waits for the agent's result (calling hours, retries). */
export const AI_CALL_WAIT_MS = 7 * 86_400_000;

/**
 * AI call: hands the person to an AI Voice Agent (queued for its dialer) and
 * returns out "queued"; the engine then waits for the agent's result. A Test
 * run only describes it.
 */
export async function queueAiCall(n: AutoNode, rt: Runtime): Promise<BlockResult> {
  const agentId = str(cfgOf(n).agentId);
  const { data: agent } = agentId
    ? await rt.db.from("outbound_campaigns").select("id, name, agent_name, status, workspace_id, flow_id, line_id").eq("id", agentId).maybeSingle()
    : { data: null };
  if (!agent || agent.workspace_id !== rt.ws) return skip("The AI Voice Agent was deleted or belongs to another workspace.");
  const name = agent.agent_name || agent.name;
  if (rt.test) return { status: "done", out: "booked", detail: `Test: ${name} would call them (no call placed). Carrying on as if they booked.` };
  if (["draft", "paused", "canceled"].includes(agent.status)) return skip(`${name} is ${agent.status === "draft" ? "still a draft" : agent.status}, so it can't call.`);
  if (!agent.flow_id || !agent.line_id) return skip(`${name} has no script or line to call from.`);
  const phone = e164(rt.person.phone);
  if (!phone) return skip("No phone number.");

  const { data: existing } = await rt.db.from("outbound_targets").select("id, status").eq("campaign_id", agent.id).eq("contact_id", rt.person.id).maybeSingle();
  const fields = { phone, timezone: stateTimezone(rt.person.state), status: "queued", added_via: "automation" };
  if (existing && ["queued", "calling"].includes(existing.status)) {
    // Already waiting for this agent: its result counts for this block too.
  } else if (existing) {
    const { error } = await rt.db.from("outbound_targets").update({ ...fields, attempts: 0, outcome: null, skip_reason: null, next_attempt_at: null, last_call_id: null }).eq("id", existing.id);
    if (error) return { status: "failed", out: "skipped", detail: `Couldn't hand them to ${name}: ${error.message}` };
  } else {
    const { error } = await rt.db.from("outbound_targets").insert({ campaign_id: agent.id, contact_id: rt.person.id, ...fields });
    if (error) return { status: "failed", out: "skipped", detail: `Couldn't hand them to ${name}: ${error.message}` };
  }
  // An agent that finished its list picks up again for people automations hand it.
  if (agent.status === "completed") await rt.db.from("outbound_campaigns").update({ status: "running" }).eq("id", agent.id).eq("status", "completed");
  return { status: "done", out: "queued", detail: `Handed to ${name}. Waiting for the call's result.` };
}

/** Add to calendar: an event on the workspace calendar (synced to Google or Outlook when connected). */
export async function createEventBlock(n: AutoNode, rt: Runtime): Promise<BlockResult> {
  const c = cfgOf(n);
  const title = renderText(str(c.title), rt.ctx).trim().slice(0, 200) || "Follow up";
  const tz = rt.settings.timezone;
  const start = dayAt(new Date(), tz, c.inDays, c.time);
  const minutes = Math.min(480, Math.max(5, Number(c.minutes) || 30));
  if (start.getTime() < Date.now() - 60_000) return { status: "skipped", out: "next", detail: `${when(start, tz)} has already passed today.` };
  if (rt.test) return { status: "done", out: "next", detail: `Test: would add "${title}" on ${when(start, tz)}.` };
  const { data: ev, error } = await rt.db.from("calendar_events").insert({
    workspace_id: rt.ws, kind: "event", title, starts_at: start.toISOString(), ends_at: new Date(start.getTime() + minutes * 60_000).toISOString(), all_day: false,
    notes: `Added by an automation for ${[rt.person.first_name, rt.person.last_name].filter(Boolean).join(" ")}.\n${siteUrl(`/contacts/${rt.person.id}`)}`.slice(0, 5000),
    attendees: [], created_by: rt.sender.id, source: "redial",
  }).select("id").single();
  if (error || !ev) return { status: "failed", out: "next", detail: `Couldn't add it to the calendar: ${error?.message ?? "unknown"}` };
  await Promise.all([pushEventChange(rt.db, rt.sender.id, ev.id), msPushEventChange(rt.db, rt.sender.id, ev.id)]);
  return { status: "done", out: "next", detail: `Added "${title}" on ${when(start, tz)}.` };
}

/** Can whoever published the automation host video meetings? (Same rule as the Video page.) */
async function mayHostVideo(rt: Runtime): Promise<boolean> {
  const { data: staff } = await rt.db.from("platform_staff").select("role").eq("user_id", rt.sender.id).maybeSingle();
  if (staff?.role) return true;
  const limits = await loadVideoLimits(rt.db);
  if (!limits.open) return false;
  return limits.who === "everyone" || (await featureQuantity(rt.db, rt.sender.id, "video")) > 0;
}

/**
 * Video meeting invite: makes a meeting hosted by whoever published the
 * automation, linked to the contact, and sends them their own link (already
 * let in) by text and/or email.
 */
export async function videoMeetingBlock(n: AutoNode, rt: Runtime): Promise<BlockResult> {
  const c = cfgOf(n);
  const tz = rt.settings.timezone;
  const now = str(c.when) === "now";
  const start = now ? new Date() : dayAt(new Date(), tz, c.inDays, c.time);
  if (!now && start.getTime() < Date.now() - 60_000) return { status: "failed", out: "failed", detail: `${when(start, tz)} has already passed today.` };
  const end = new Date(start.getTime() + 30 * 60_000);
  const title = renderText(str(c.title), rt.ctx).trim().slice(0, 200) || "Video call";
  const via = str(c.via) || "both";
  const email = (rt.test ? rt.test.email ?? "" : rt.person.email ?? "").trim().toLowerCase();
  const phone = e164(rt.test ? rt.test.phone : rt.person.phone);
  const wantText = via !== "email" && Boolean(phone);
  const wantEmail = via !== "sms" && EMAIL.test(email);
  if (!wantText && !wantEmail) return { status: "skipped", out: "failed", detail: via === "sms" ? "No phone number." : via === "email" ? "No email address." : "No phone number or email address." };
  const line = wantText ? await lineFor(rt, str(c.lineId)) : null;
  if (wantText && !line && !wantEmail) return { status: "failed", out: "failed", detail: `${rt.sender.name} can't text from that line. Pick a line under "From line".` };
  if (!(await mayHostVideo(rt))) return { status: "failed", out: "failed", detail: `${rt.sender.name} doesn't have Video yet.` };
  if (rt.test) return { status: "done", out: "sent", detail: `Test: would ${now ? "start a video meeting now" : `schedule "${title}" for ${when(start, tz)}`} and invite them by ${[line ? "text" : "", wantEmail ? "email" : ""].filter(Boolean).join(" and ")}.` };

  const { data: m, error } = await rt.db.from("video_meetings").insert({
    workspace_id: rt.ws, host_id: rt.sender.id, title, lobby: true, contact_id: rt.person.id, deal_id: rt.deal?.id ?? null,
    ...(now ? { status: "live", started_at: new Date().toISOString() } : { status: "scheduled", scheduled_start: start.toISOString(), scheduled_end: end.toISOString() }),
  }).select("id, title, join_code, dial_pin").single();
  if (error || !m) return { status: "failed", out: "failed", detail: `Couldn't set up the meeting: ${error?.message ?? "unknown"}` };
  const dialNumber = await dialInNumber();
  const dialIn = dialNumber && m.dial_pin ? { number: formatNumber(dialNumber), pin: m.dial_pin } : undefined;

  if (!now) {
    const { data: ev } = await rt.db.from("calendar_events").insert({
      workspace_id: rt.ws, kind: "appointment", title, starts_at: start.toISOString(), ends_at: end.toISOString(), all_day: false,
      location: siteUrl(`/video/${m.id}`), notes: `Redial video meeting with ${[rt.person.first_name, rt.person.last_name].filter(Boolean).join(" ")}.`,
      attendees: wantEmail ? [email] : [], created_by: rt.sender.id, source: "redial",
    }).select("id").single();
    if (ev) {
      await rt.db.from("video_meetings").update({ calendar_event_id: ev.id }).eq("id", m.id);
      await Promise.all([pushEventChange(rt.db, rt.sender.id, ev.id), msPushEventChange(rt.db, rt.sender.id, ev.id)]);
    }
  }

  // Each way they're invited gets its own guest row and link, like the Video page.
  const name = rt.person.first_name || "Guest";
  const guest = async (by: { email: string } | { phone: string }, key: string) => {
    const { data } = await rt.db.from("video_participants").insert({
      meeting_id: m.id, role: "guest", name: name.slice(0, 120), admitted: true, invited_at: new Date().toISOString(),
      guest_key_hash: createHash("sha256").update(key).digest("hex"), contact_id: rt.person.id, ...by,
    }).select("id").single();
    return data?.id as string | undefined;
  };
  const meeting: InviteMeeting = { id: m.id, title, start, end, timeZone: tz, host: rt.sender.name, hostEmail: rt.sender.email, now, dialIn };
  const sent: string[] = [];
  const problems: string[] = [];

  if (wantText && line) {
    const { data: stopped } = await rt.db.from("phone_opt_outs").select("number").eq("number", phone!).maybeSingle();
    if (stopped) problems.push("they replied STOP to texts");
    else {
      const key = shortCode();
      if (await guest({ phone: phone! }, key)) {
        const body = inviteText({ host: rt.sender.name, title, url: siteUrl(`/m/${key}`), when: now ? null : whenText(start, tz) });
        const res = await twilioSms(phone!, body, line.number);
        await rt.db.from("phone_messages").insert({
          direction: "outbound", from_number: line.number, to_number: phone, body, line_id: line.id, contact_id: rt.person.id, sent_by: rt.sender.id,
          status: res.ok ? res.status ?? "sent" : "failed", error: res.ok ? null : (res.error ?? "Not sent").slice(0, 500), twilio_sid: res.sid ?? null, segments: segmentsOf(body),
        });
        if (res.ok) sent.push("text"); else problems.push(`the text failed (${res.error ?? "not sent"})`);
      } else problems.push("couldn't save the text invitation");
    }
  } else if (wantText) problems.push(`${rt.sender.name} can't text from that line`);

  if (wantEmail) {
    const key = randomBytes(24).toString("hex");
    const pid = await guest({ email }, key);
    if (pid) {
      const r = await sendInvite(email, meeting, siteUrl(`/m/${m.join_code}?p=${pid}&k=${key}`));
      if (r.ok) sent.push("email"); else problems.push(`the email failed (${r.error ?? "not sent"})`);
    } else problems.push("couldn't save the email invitation");
  }

  const what = now ? "Started a video meeting" : `Scheduled "${title}" for ${when(start, tz)}`;
  if (!sent.length) return { status: "failed", out: "failed", detail: `${what}, but no invite went out: ${problems.join("; ")}.` };
  return { status: "done", out: "sent", detail: `${what}; invited them by ${sent.join(" and ")}.${problems.length ? ` Not sent: ${problems.join("; ")}.` : ""}` };
}
