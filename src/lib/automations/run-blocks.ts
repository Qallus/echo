import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { e164, phoneNumber, twilioSms } from "@/lib/comms/twilio";
import { contactRecipients, sendToRecipients, templateBody } from "@/lib/comms/send";
import { STOP_LINE } from "@/lib/comms/sms-kinds";
import { unsubscribeUrl } from "@/lib/comms/unsubscribe";
import { blockingSteps, parseStageConfig } from "@/lib/crm/guidance";
import { PIPELINE_PATH, STAGES, isStage } from "@/lib/crm/deals";
import type { Deal } from "@/lib/crm/types";
import { emailHtml, sendEmail, sendSms, siteUrl } from "@/lib/notify/senders";
import { segmentsOf } from "@/lib/sms/pricing";
import { BLOCKS, notRunning } from "./blocks";
import { inWs } from "./scope";
export { inWs };
import { quietUntil, renderText, splitPath, stateZone, waitMs, type RunContact, type RunContext, type RunDeal } from "./rules";
import { abPick, isOpen, nextLocal, type Weekday } from "./timing";
import { classifyBlock, summarizeBlock, writeDraft, type Draft } from "./ai-blocks";
import { createEventBlock, lineFor, placeBridgeCall, queueAiCall, sendToTreeBlock, videoMeetingBlock } from "./voice-blocks";
import type { Automation, AutoNode, Rule } from "./schema";

// What each block does for one person. The engine (engine.ts) decides when;
// this decides what. Every block works the same way in a Test run, except
// that messages go only to the tester and CRM changes are described, not made.

export type Person = RunContact & { owner_id: string | null; workspace_id: string | null };
export type Sender = { id: string; name: string; email: string | null };
export type Runtime = {
  db: SupabaseClient;
  test: null | { email: string | null; phone: string | null };
  ws: string | null; // null: a staff automation on Redial's own CRM (Admin)
  automationId: string;
  enrollmentId: string;
  settings: Automation["settings"];
  person: Person;
  deal: (RunDeal & { owner_id: string | null }) | null;
  ctx: RunContext;
  sender: Sender; // who published the version (or who is testing)
};
export type BlockResult = {
  status: "done" | "skipped" | "failed";
  out?: string; // which output to follow
  detail: string;
  wakeAt?: Date; // a Wait: continue then
  end?: boolean;
  counted?: boolean; // a marketing message (daily cap)
  dealId?: string; // a new deal to follow from here on
  goTo?: string; // Go to automation: move them into this one
  ref?: string; // Call me, then connect: the call it placed
};

const PER_DAY_EMAIL = 150;

/** Where a contact opens: the workspace CRM, or Admin for staff automations. */
const contactPath = (rt: Runtime) => `${rt.ws ? "" : "/admin"}/contacts/${rt.person.id}`;
const WAIT_FOR_LABEL: Record<string, string> = {
  reply_text: "a text reply", reply_email: "an email reply", email_open: "the email to be opened", email_click: "a link to be clicked", booking: "a booking", call_answered: "an answered call",
};
const EMAIL = /^[^\s@<>"]+@[^\s@<>"]+\.[^\s@<>"]+$/;
const esc = (s: string) => s.replace(/[&<>"']/g, (c) => ({ "&": "&amp;", "<": "&lt;", ">": "&gt;", '"': "&quot;", "'": "&#39;" })[c]!);
const cfgOf = (n: AutoNode) => n.config as Record<string, unknown>;
const str = (v: unknown) => String(v ?? "");
const render = (rt: Runtime, v: unknown) => renderText(str(v), rt.ctx).trim();
const ok = (detail: string, out = "next"): BlockResult => ({ status: "done", out, detail });
const marketing = (n: AutoNode) => cfgOf(n).purpose !== "transactional";
const clip = (s: string, n = 300) => (s.length > n ? `${s.slice(0, n - 1)}…` : s);

/** Before a message goes out: wait out quiet hours and the daily cap (marketing only). Calls wait out quiet hours too. */
export async function gate(n: AutoNode, rt: Runtime): Promise<{ retryAt: Date; detail: string } | null> {
  if (rt.test) return null;
  if (n.type === "call_bridge") {
    const until = quietUntil(new Date(), stateZone(rt.person.state, rt.settings.timezone), rt.settings.quietFrom, rt.settings.quietTo);
    return until ? { retryAt: until, detail: "Quiet hours: calling in the morning." } : null;
  }
  // AI-written messages sent straight away count as marketing messages too.
  const aiSend = n.type === "ai_write" && cfgOf(n).then === "send";
  if (!(n.type === "send_sms" || n.type === "send_email" || aiSend) || !marketing(n)) return null;
  if (n.type === "send_sms" || (aiSend && cfgOf(n).via !== "email")) {
    const until = quietUntil(new Date(), stateZone(rt.person.state, rt.settings.timezone), rt.settings.quietFrom, rt.settings.quietTo);
    if (until) return { retryAt: until, detail: "Quiet hours: waiting for the morning." };
  }
  const since = new Date(Date.now() - 86_400_000).toISOString();
  const { count } = await rt.db.from("automation_steps").select("id", { count: "exact", head: true })
    .eq("contact_id", rt.person.id).eq("counted", true).gte("created_at", since);
  if ((count ?? 0) >= rt.settings.dailyCap) return { retryAt: new Date(Date.now() + 3_600_000), detail: `Daily limit of ${rt.settings.dailyCap} messages reached: trying again later.` };
  return null;
}

async function members(rt: Runtime): Promise<string[]> {
  const { data } = rt.ws
    ? await rt.db.from("workspace_members").select("user_id").eq("workspace_id", rt.ws).order("user_id")
    : await rt.db.from("platform_staff").select("user_id").order("user_id");
  return (data ?? []).map((m) => m.user_id as string);
}

/** A teammate picked on the block, else the contact's owner, else the publisher. Always a member. */
export async function teammate(rt: Runtime, picked: unknown): Promise<string> {
  const ids = await members(rt);
  const want = str(picked);
  if (want && ids.includes(want)) return want;
  if (rt.person.owner_id && ids.includes(rt.person.owner_id)) return rt.person.owner_id;
  return rt.sender.id;
}

async function userEmail(rt: Runtime, id: string) {
  const { data } = await rt.db.auth.admin.getUserById(id);
  return data.user?.email ?? null;
}

function emailBody(rt: Runtime, body: string, to: string, isMarketing: boolean) {
  const who = rt.sender.name;
  const unsub = isMarketing ? unsubscribeUrl(to) : null;
  const html = `<div style="font-family:system-ui,sans-serif;font-size:15px;line-height:1.5;color:#18181b">${esc(body).replace(/\n/g, "<br>")}</div>`
    + `<p style="margin-top:24px;font-family:system-ui,sans-serif;font-size:12px;color:#71717a">Sent by ${esc(who)} with Redial. Reply to this email to answer ${esc(who)} directly.`
    + (unsub ? ` <a href="${esc(unsub)}" style="color:#71717a">Unsubscribe</a>` : "") + `</p>`;
  const text = `${body}\n\n--\nSent by ${who} with Redial. Reply to this email to answer ${who} directly.${unsub ? `\nUnsubscribe: ${unsub}` : ""}`;
  return { html, text, headers: unsub ? { "List-Unsubscribe": `<${unsub}>`, "List-Unsubscribe-Post": "List-Unsubscribe=One-Click" } : undefined };
}

/** Staff email: a staff template (Emails page) or the text written here, sent like Redial's other email (unsubscribe, tracking). */
async function staffEmailBlock(n: AutoNode, rt: Runtime): Promise<BlockResult> {
  const c = cfgOf(n);
  let msg: { subject: string; html: string; text: string; templateId: string | null };
  if (str(c.templateId)) {
    const { data: t } = await rt.db.from("email_templates").select("id, subject, preheader, schema, html, mode, status").eq("id", str(c.templateId)).maybeSingle();
    const body = t ? templateBody(t) : null;
    if (!t || !body) return { status: "failed", out: "failed", detail: "The email template was deleted." };
    if (t.status !== "active") return { status: "skipped", out: "skipped", detail: "The email template is a draft or archived." };
    msg = { subject: t.subject ?? "", ...body, templateId: t.id };
  } else {
    const subject = render(rt, c.subject).replace(/[\r\n]+/g, " ").slice(0, 300);
    const body = renderText(str(c.body), rt.ctx);
    if (!subject || !body.trim()) return { status: "failed", out: "failed", detail: "The email has no subject or message." };
    const html = `<div style="font-family:system-ui,sans-serif;font-size:15px;line-height:1.5;color:#18181b">${esc(body).replace(/\n/g, "<br>")}</div>`
      + `<p style="margin-top:24px;font-family:system-ui,sans-serif;font-size:12px;color:#71717a">Redial · <a href="{{unsubscribe_url}}" style="color:#71717a">Unsubscribe</a></p>`;
    msg = { subject, html, text: `${body}\n\n--\nRedial · Unsubscribe: {{unsubscribe_url}}`, templateId: null };
  }
  if (rt.test) {
    if (!rt.test.email) return { status: "skipped", out: "sent", detail: "Test: no email address on your account." };
    const r = await sendToRecipients(rt.db, { ...msg, test: true }, [{ email: rt.test.email, contact_id: null, deal_id: null, values: {} }]);
    return r.sent ? { status: "done", out: "sent", detail: `Test: emailed you "${clip(msg.subject, 80)}".` } : { status: "failed", out: "sent", detail: `Test email failed: ${r.errors[0] ?? "not sent"}` };
  }
  if (!EMAIL.test((rt.person.email ?? "").trim())) return { status: "skipped", out: "skipped", detail: "No email address." };
  const recipients = await contactRecipients(rt.db, [rt.person.id]);
  if (!recipients.length) return { status: "skipped", out: "skipped", detail: "No email address." };
  const r = await sendToRecipients(rt.db, msg, recipients);
  if (r.sent) return { status: "done", out: "sent", detail: `Emailed "${clip(msg.subject, 80)}".`, counted: marketing(n) };
  if (r.skipped) return { status: "skipped", out: "skipped", detail: "They unsubscribed from email." };
  return { status: "failed", out: "failed", detail: `Email failed: ${r.errors[0] ?? "not sent"}` };
}

async function sendEmailBlock(n: AutoNode, rt: Runtime, idem: string): Promise<BlockResult> {
  if (!rt.ws) return staffEmailBlock(n, rt);
  const c = cfgOf(n);
  let subject = render(rt, c.subject);
  let body = renderText(str(c.body), rt.ctx);
  if (str(c.templateId)) {
    const { data: t } = await rt.db.from("workspace_email_templates").select("subject, body").eq("id", str(c.templateId)).eq("workspace_id", rt.ws).maybeSingle();
    if (!t) return { status: "failed", out: "failed", detail: "The email template was deleted." };
    subject = renderText(t.subject ?? "", rt.ctx).trim();
    body = renderText(t.body ?? "", rt.ctx);
  }
  subject = subject.replace(/[\r\n]+/g, " ").slice(0, 300);
  if (!subject || !body.trim()) return { status: "failed", out: "failed", detail: "The email has no subject or message." };
  const isMarketing = marketing(n);

  if (rt.test) {
    if (!rt.test.email) return { status: "skipped", out: "sent", detail: "Test: no email address on your account." };
    const m = emailBody(rt, body, rt.test.email, false);
    const r = await sendEmail(rt.test.email, `[Test] ${subject}`, m.html, m.text, { fromName: rt.sender.name, replyTo: rt.sender.email ?? undefined });
    return r.ok ? { status: "done", out: "sent", detail: `Test: emailed you "${clip(subject, 80)}".` } : { status: "failed", out: "sent", detail: `Test email failed: ${r.error ?? "not sent"}` };
  }

  const to = (rt.person.email ?? "").trim().toLowerCase();
  if (!EMAIL.test(to)) return { status: "skipped", out: "skipped", detail: "No email address." };
  if (isMarketing) {
    const { data: unsub } = await rt.db.from("email_unsubscribes").select("email").eq("email", to).maybeSingle();
    if (unsub) return { status: "skipped", out: "skipped", detail: "They unsubscribed from marketing email." };
  }
  const since = new Date(Date.now() - 86_400_000).toISOString();
  const { count } = await rt.db.from("workspace_emails").select("id", { count: "exact", head: true }).eq("sent_by", rt.sender.id).gte("created_at", since);
  if ((count ?? 0) >= PER_DAY_EMAIL) return { status: "failed", out: "failed", detail: `Daily email limit (${PER_DAY_EMAIL}) reached for ${rt.sender.name}.` };

  const m = emailBody(rt, body, to, isMarketing);
  const res = await sendEmail(to, subject, m.html, m.text, { fromName: rt.settings.fromName || rt.sender.name, replyTo: rt.sender.email ?? undefined, idempotencyKey: idem, headers: m.headers });
  await rt.db.from("workspace_emails").insert({
    workspace_id: rt.ws, sent_by: rt.sender.id, contact_id: rt.person.id, to_email: to, subject, body,
    status: res.ok ? "sent" : "failed", provider_id: res.ok ? res.id ?? null : null, error: res.ok ? null : (res.error ?? "Not sent").slice(0, 1000),
  });
  return res.ok ? { status: "done", out: "sent", detail: `Emailed "${clip(subject, 80)}".`, counted: isMarketing }
    : { status: "failed", out: "failed", detail: `Email failed: ${res.error ?? "not sent"}` };
}

/** Staff texts go from Redial's own number (the notifications number), like Admin's other texts. */
async function staffTextBlock(n: AutoNode, rt: Runtime): Promise<BlockResult> {
  const c = cfgOf(n);
  let body = renderText(str(c.body), rt.ctx).trim().slice(0, 1600);
  if (!body) return { status: "failed", out: "failed", detail: "The text is empty." };
  const isMarketing = marketing(n);
  if (isMarketing && !/\bstop\b/i.test(body)) body = `${body}\n${STOP_LINE}`;
  const image = str(c.imageUrl).trim();
  const media = /^https:\/\/\S+$/.test(image) ? image : undefined;
  const to = rt.test ? e164(rt.test.phone) : e164(rt.person.phone);
  if (!to) return { status: "skipped", out: rt.test ? "sent" : "skipped", detail: rt.test ? "Test: add a phone number in Settings → Notifications to get test texts." : "No phone number." };
  const { data: stopped } = await rt.db.from("phone_opt_outs").select("number").eq("number", to).maybeSingle();
  if (stopped) return { status: "skipped", out: "skipped", detail: rt.test ? "Test: your number replied STOP." : "They replied STOP." };
  const from = (await phoneNumber()) ?? "";
  const res = await twilioSms(to, rt.test ? `[Test] ${body}` : body, undefined, media);
  await rt.db.from("phone_messages").insert({
    direction: "outbound", from_number: from, to_number: to, body, contact_id: rt.test ? null : rt.person.id, deal_id: rt.test ? null : rt.deal?.id ?? null,
    ...(rt.test ? {} : { sent_by: rt.sender.id }), segments: segmentsOf(body),
    status: res.ok ? res.status ?? "sent" : "failed", error: res.ok ? null : (res.error ?? "Not sent").slice(0, 500), twilio_sid: res.sid ?? null,
  });
  if (rt.test) return res.ok ? { status: "done", out: "sent", detail: `Test: texted you from ${from || "Redial's number"}.` } : { status: "failed", out: "sent", detail: `Test text failed: ${res.error ?? "not sent"}` };
  if (!res.ok) return { status: "failed", out: "failed", detail: `Text failed: ${res.error ?? "not sent"}` };
  await rt.db.from("crm_activities").insert({ kind: "sms", direction: "outbound", body, status: "sent", to_addr: to, contact_id: rt.person.id, deal_id: rt.deal?.id ?? null, created_by: rt.sender.id });
  return { status: "done", out: "sent", detail: `Texted from ${from || "Redial's number"}.`, counted: isMarketing };
}

async function sendTextBlock(n: AutoNode, rt: Runtime): Promise<BlockResult> {
  if (!rt.ws) return staffTextBlock(n, rt);
  const c = cfgOf(n);
  const line = await lineFor(rt, str(c.lineId));
  if (!line) return { status: "failed", out: "failed", detail: `${rt.sender.name} can't text from that line anymore.` };
  let body = renderText(str(c.body), rt.ctx).trim().slice(0, 1600);
  if (!body) return { status: "failed", out: "failed", detail: "The text is empty." };
  const isMarketing = marketing(n);
  if (isMarketing && !/\bstop\b/i.test(body)) body = `${body}\n${STOP_LINE}`;
  const image = str(c.imageUrl).trim();
  const media = /^https:\/\/\S+$/.test(image) ? image : undefined;

  const to = rt.test ? e164(rt.test.phone) : e164(rt.person.phone);
  if (!to) return { status: "skipped", out: rt.test ? "sent" : "skipped", detail: rt.test ? "Test: add a phone number in Settings → Notifications to get test texts." : "No phone number." };
  const { data: stopped } = await rt.db.from("phone_opt_outs").select("number").eq("number", to).maybeSingle();
  if (stopped) return { status: "skipped", out: "skipped", detail: rt.test ? "Test: your number replied STOP." : "They replied STOP." };
  const segments = segmentsOf(body);
  const { data: usage } = await rt.db.rpc("sms_line_usage", { p_line: line.id });
  const remaining = (usage as { remaining?: number } | null)?.remaining;
  if (typeof remaining === "number" && remaining < segments) return { status: "failed", out: "failed", detail: "The line is out of texts. Buy a text pack or add a text plan." };

  const res = await twilioSms(to, rt.test ? `[Test] ${body}` : body, line.number, media);
  const row = {
    direction: "outbound", from_number: line.number, to_number: to, body, line_id: line.id, contact_id: rt.test ? null : rt.person.id,
    // A test runs as the tester, whose client can't set sent_by (it defaults to them).
    ...(rt.test ? {} : { sent_by: rt.sender.id }),
    status: res.ok ? res.status ?? "sent" : "failed", error: res.ok ? null : (res.error ?? "Not sent").slice(0, 500), twilio_sid: res.sid ?? null, segments,
  };
  await rt.db.from("phone_messages").insert(row);
  if (rt.test) return res.ok ? { status: "done", out: "sent", detail: `Test: texted you from ${line.number}.` } : { status: "failed", out: "sent", detail: `Test text failed: ${res.error ?? "not sent"}` };
  return res.ok ? { status: "done", out: "sent", detail: `Texted from ${line.number}.`, counted: isMarketing }
    : { status: "failed", out: "failed", detail: `Text failed: ${res.error ?? "not sent"}` };
}

/** A Send text / Send email block carrying an AI-written (or approved) draft, with the same checks. */
export const draftNode = (n: AutoNode, d: Draft): AutoNode => ({
  ...n, type: d.via === "email" ? "send_email" : "send_sms",
  config: { lineId: d.lineId, subject: d.subject, body: d.body, purpose: "marketing", templateId: "" },
});

export async function sendDraft(n: AutoNode, rt: Runtime, d: Draft, idem: string): Promise<BlockResult> {
  const msg = draftNode(n, d);
  const r = d.via === "email" ? await sendEmailBlock(msg, rt, idem) : await sendTextBlock(msg, rt);
  return { ...r, out: r.out === "sent" ? "next" : "failed" };
}

/** AI writes a message: send it now or save it as {{ai.message}} (asking for approval runs in the engine). */
async function aiWriteBlock(n: AutoNode, rt: Runtime, idem: string): Promise<BlockResult> {
  const r = await writeDraft(n, rt);
  if ("error" in r) return { status: "failed", out: "failed", detail: r.error };
  const then = str(cfgOf(n).then) || "approve";
  rt.ctx.vars["ai.message"] = r.draft.body;
  if (then === "save") return ok(`Wrote: "${clip(r.draft.body, 200)}" (saved as {{ai.message}}).`);
  if (then === "approve" && !rt.test) return { status: "failed", detail: "Approvals run from the engine.", end: true };
  const sent = await sendDraft(n, rt, r.draft, idem);
  return { ...sent, detail: `${then === "approve" ? "Test: (would be approved first) " : ""}${sent.detail} Wrote: "${clip(r.draft.body, 200)}"` };
}

async function teamBlock(n: AutoNode, rt: Runtime): Promise<BlockResult> {
  const c = cfgOf(n);
  const to = await teammate(rt, c.to);
  const link = siteUrl(contactPath(rt));
  if (n.type === "notify") {
    const title = clip(render(rt, c.title) || "Automation alert", 200);
    const body = clip(render(rt, c.body), 1000) || null;
    if (rt.test) return ok(`Test: would alert ${to === rt.sender.id ? "you" : "a teammate"}: "${clip(title, 80)}".`);
    const { error } = await rt.db.from("notifications").insert({ user_id: to, type: "automation", title, body, url: contactPath(rt), data: { automation_id: rt.automationId } });
    return error ? { status: "failed", out: "next", detail: `Couldn't notify: ${error.message}` } : ok(`Alerted: "${clip(title, 80)}".`);
  }
  if (n.type === "email_team") {
    const email = rt.test ? rt.test.email : await userEmail(rt, to);
    if (!email) return { status: "failed", out: "failed", detail: "That teammate has no email address." };
    const subject = clip(render(rt, c.subject) || "Automation alert", 300);
    const r = await sendEmail(email, rt.test ? `[Test] ${subject}` : subject, emailHtml({ title: subject, body: render(rt, c.body) || null, url: link, cta: "Open the contact", footer: "Sent by one of your Redial automations." }), `${render(rt, c.body)}\n\n${link}`);
    return r.ok ? { status: "done", out: "sent", detail: `${rt.test ? "Test: emailed you" : "Emailed a teammate"}: "${clip(subject, 80)}".` } : { status: "failed", out: "failed", detail: `Email failed: ${r.error ?? "not sent"}` };
  }
  // sms_team: to the teammate's verified phone (Settings → Notifications), from Redial's number.
  let phone = rt.test?.phone ?? null;
  if (!rt.test) {
    const { data } = await rt.db.from("notification_channels").select("address").eq("user_id", to).eq("kind", "sms").not("verified_at", "is", null).limit(1).maybeSingle();
    phone = data?.address ?? null;
  }
  if (!phone) return { status: "failed", out: "failed", detail: "That teammate hasn't added a phone in Settings → Notifications." };
  const body = clip(render(rt, c.body), 600);
  const r = await sendSms(phone, rt.test ? `[Test] ${body}` : body);
  return r.ok ? { status: "done", out: "sent", detail: rt.test ? "Test: texted you." : "Texted a teammate." } : { status: "failed", out: "failed", detail: `Text failed: ${r.error ?? "not sent"}` };
}

const CONTACT_FIELDS = new Set(["first_name", "last_name", "company_name", "email", "phone", "city", "state", "notes"]);

async function crmBlock(n: AutoNode, rt: Runtime): Promise<BlockResult> {
  const c = cfgOf(n);
  const db = rt.db;
  const updateContact = (patch: Record<string, unknown>) => inWs(db.from("crm_contacts").update(patch).eq("id", rt.person.id), rt.ws);
  switch (n.type) {
    case "update_contact": {
      const field = str(c.field);
      if (!CONTACT_FIELDS.has(field)) return { status: "failed", out: "next", detail: "That field can't be changed here." };
      const value = render(rt, c.value).slice(0, field === "notes" ? 10000 : 200);
      if (field === "first_name" && !value) return { status: "skipped", out: "next", detail: "A first name can't be empty." };
      if (rt.test) return ok(`Test: would set ${field.replace("_", " ")} to "${clip(value, 60)}".`);
      const { error } = await updateContact({ [field]: value || null });
      return error ? { status: "failed", out: "next", detail: error.message } : ok(`Set ${field.replace("_", " ")}.`);
    }
    case "tag": {
      const tags = (Array.isArray(c.tags) ? c.tags : []).map((t) => str(t).trim()).filter(Boolean);
      if (!tags.length) return { status: "skipped", out: "next", detail: "No tags chosen." };
      const remove = c.action === "remove";
      if (rt.test) return ok(`Test: would ${remove ? "remove" : "add"} ${tags.join(", ")}.`);
      const have = rt.person.tags ?? [];
      const next = remove ? have.filter((t) => !tags.some((x) => x.toLowerCase() === t.toLowerCase()))
        : [...have, ...tags.filter((t) => !have.some((h) => h.toLowerCase() === t.toLowerCase()))].slice(0, 20);
      const { error } = await updateContact({ tags: next });
      if (!error) rt.person.tags = next;
      return error ? { status: "failed", out: "next", detail: error.message } : ok(`${remove ? "Removed" : "Added"} ${tags.join(", ")}.`);
    }
    case "lead_status": {
      if (rt.test) return ok(`Test: would set the lead status to ${str(c.status)}.`);
      const { error } = await updateContact({ lead_status: str(c.status) });
      if (!error) rt.person.lead_status = str(c.status);
      return error ? { status: "failed", out: "next", detail: error.message } : ok(`Lead status: ${str(c.status)}.`);
    }
    case "assign_owner": {
      const ids = await members(rt);
      let owner = str(c.userId);
      if (c.mode === "round_robin") {
        const { count } = await db.from("automation_steps").select("id", { count: "exact", head: true }).eq("automation_id", rt.automationId).eq("node", n.id).eq("status", "done");
        owner = ids[(count ?? 0) % Math.max(ids.length, 1)] ?? "";
      }
      if (!ids.includes(owner)) return { status: "failed", out: "next", detail: "That person isn't in the workspace anymore." };
      if (rt.test) return ok("Test: would assign an owner.");
      const { error } = await updateContact({ owner_id: owner });
      if (!error) rt.person.owner_id = owner;
      return error ? { status: "failed", out: "next", detail: error.message } : ok("Assigned an owner.");
    }
    case "add_note": case "create_task": {
      const text = render(rt, n.type === "add_note" ? c.text : c.title);
      if (!text) return { status: "skipped", out: "next", detail: "Nothing to write." };
      if (rt.test) return ok(`Test: would ${n.type === "add_note" ? "log a note" : "create a task"}: "${clip(text, 80)}".`);
      const task = n.type === "create_task";
      const row: Record<string, unknown> = { kind: task ? "task" : "note", body: text.slice(0, 5000), contact_id: rt.person.id, workspace_id: rt.ws, created_by: task ? await teammate(rt, c.assignee) : rt.sender.id };
      if (task) row.due_at = new Date(Date.now() + Math.max(0, Number(c.dueInDays) || 0) * 86_400_000).toISOString();
      const { error } = await db.from("crm_activities").insert(row);
      return error ? { status: "failed", out: "next", detail: error.message } : ok(task ? `Task: "${clip(text, 80)}".` : "Logged a note.");
    }
    case "plan_task": {
      const title = render(rt, c.title).slice(0, 300);
      const pq = db.from("plans").select("id, name").eq("id", str(c.planId)).eq("status", "active");
      const { data: plan } = await (rt.ws ? pq.eq("workspace_id", rt.ws) : pq.is("workspace_id", null)).maybeSingle();
      if (!plan) return { status: "failed", out: "next", detail: "That Plan is gone or no longer active." };
      if (!title) return { status: "skipped", out: "next", detail: "No task title." };
      if (rt.test) return ok(`Test: would add "${clip(title, 60)}" to ${plan.name}.`);
      const { error } = await db.from("plan_tasks").insert({ plan_id: plan.id, title, created_by: rt.sender.id });
      return error ? { status: "failed", out: "next", detail: error.message } : ok(`Added to ${plan.name}.`);
    }
    case "opt_out": {
      const ch = str(c.channel);
      const phone = e164(rt.person.phone);
      const email = (rt.person.email ?? "").trim().toLowerCase();
      if (rt.test) return ok(`Test: would stop ${ch === "all" ? "texts and marketing email" : ch} to them.`);
      if ((ch === "all" || ch === "sms") && phone) await db.from("phone_opt_outs").upsert({ number: phone }, { onConflict: "number", ignoreDuplicates: true });
      if ((ch === "all" || ch === "email") && EMAIL.test(email)) await db.from("email_unsubscribes").upsert({ email, reason: "automation" }, { onConflict: "email", ignoreDuplicates: true });
      if ((ch === "all" || ch === "calls") && phone && rt.ws) {
        // The AI Voice Agents' do-not-call list for this workspace (checked before every call).
        await db.from("call_do_not_call").upsert({ workspace_id: rt.ws, phone, contact_id: rt.person.id, source: "automation", created_by: rt.sender.id }, { onConflict: "workspace_id,phone", ignoreDuplicates: true });
      }
      return ok("Opted out.");
    }
    case "create_deal": {
      const stage = str(c.stage);
      if (!isStage(stage)) return { status: "failed", out: "next", detail: "Choose a stage." };
      const title = (render(rt, c.title) || rt.ctx.contact.first_name).slice(0, 120);
      if (rt.test) return ok(`Test: would create the deal "${clip(title, 60)}" in ${STAGES[stage].label}.`);
      const { data, error } = await db.from("crm_deals").insert({
        title, stage, probability: STAGES[stage].prob, value_cents: Math.round((Number(c.amount) || 0) * 100), contact_id: rt.person.id,
        owner_id: rt.person.owner_id, workspace_id: rt.ws, created_by: rt.sender.id, source: "Automation",
      }).select("id, title, stage, value_cents, owner_id").maybeSingle();
      if (error || !data) return { status: "failed", out: "next", detail: error?.message ?? "Couldn't create the deal." };
      rt.deal = data; rt.ctx.deal = data;
      return { ...ok(`Created the deal "${clip(title, 60)}".`), dealId: data.id };
    }
    case "move_stage": {
      const stage = str(c.stage);
      if (!isStage(stage)) return { status: "failed", out: "blocked", detail: "Choose a stage." };
      let deal = rt.deal;
      if (!deal) {
        const dq = db.from("crm_deals").select("id, title, stage, value_cents, owner_id").eq("contact_id", rt.person.id);
        const { data } = await (rt.ws ? dq.eq("workspace_id", rt.ws) : dq.is("workspace_id", null))
          .not("stage", "in", "(closed_won,closed_lost)").order("updated_at", { ascending: false }).limit(1).maybeSingle();
        deal = data;
      }
      if (!deal) return { status: "skipped", out: "blocked", detail: "They have no open deal." };
      if (deal.stage === stage) return ok(`Already in ${STAGES[stage].label}.`, "moved");
      const from = PIPELINE_PATH.indexOf(deal.stage as never);
      if (stage !== "closed_won" && from >= 0 && PIPELINE_PATH.indexOf(stage) > from) {
        const [{ data: full }, { data: cfg }] = await Promise.all([
          db.from("crm_deals").select("*").eq("id", deal.id).maybeSingle(),
          db.from("platform_settings").select("value").eq("key", "crm_stages").maybeSingle(),
        ]);
        const missing = full ? blockingSteps(full as Deal, parseStageConfig(cfg?.value)) : [];
        if (missing.length) return { status: "done", out: "blocked", detail: `Steps missing: ${missing.map((m) => m.label).join(", ")}.` };
      }
      if (rt.test) return ok(`Test: would move "${clip(deal.title, 60)}" to ${STAGES[stage].label}.`, "moved");
      const { error } = await inWs(db.from("crm_deals").update({ stage, probability: STAGES[stage].prob }).eq("id", deal.id), rt.ws);
      if (error) return { status: "failed", out: "blocked", detail: error.message };
      rt.deal = { ...deal, stage }; rt.ctx.deal = rt.deal;
      return { ...ok(`Moved to ${STAGES[stage].label}.`, "moved"), dealId: deal.id };
    }
  }
  return { status: "failed", out: "next", detail: "Unknown block." };
}

/** Run one block for one person. */
export async function runBlock(n: AutoNode, rt: Runtime, idem: string): Promise<BlockResult> {
  const later = notRunning(n);
  if (later) return { status: "failed", detail: `${later} isn't running yet.`, end: true };
  const c = cfgOf(n);
  switch (n.type) {
    case "end": return { status: "done", detail: "Finished.", end: true };
    case "wait": {
      const ms = waitMs(c.amount, c.unit);
      const n2 = Number(c.amount), unitName = String(c.unit);
      const span = `${n2} ${n2 === 1 ? unitName.replace(/s$/, "") : unitName}`;
      return rt.test ? ok(`Test: skipped a wait of ${span}.`) : { status: "done", out: "next", detail: `Waiting ${span}.`, wakeAt: new Date(Date.now() + ms) };
    }
    case "split": {
      const out = splitPath((c.rules as Rule[]) ?? [], rt.ctx);
      return ok(`Took "${out === "else" ? "Everyone else" : ((c.rules as Rule[]).find((r) => r.out === out)?.label || out)}".`, out);
    }
    case "wait_until": {
      const zone = stateZone(rt.person.state, rt.settings.timezone);
      const mode = str(c.mode);
      if (mode !== "time" && mode !== "weekday") return { status: "failed", detail: "Waiting around a booking comes with the calendar blocks.", end: true };
      const at = nextLocal(new Date(), zone, c.time, mode === "weekday" ? (str(c.weekday) as Weekday) : undefined);
      const when = at.toLocaleString("en-US", { timeZone: zone, weekday: "short", month: "short", day: "numeric", hour: "numeric", minute: "2-digit" });
      return rt.test ? ok(`Test: skipped waiting until ${when} (their time).`) : { status: "done", out: "next", detail: `Waiting until ${when} (their time).`, wakeAt: at };
    }
    case "wait_for": // Live runs are handled by the engine (it listens for the event).
      return ok(`Test: would wait up to ${c.amount} ${c.unit} for ${WAIT_FOR_LABEL[str(c.event)] ?? "the event"}. Carrying on as if it happened.`, "happened");
    case "hours": {
      const open = isOpen(new Date(), rt.settings.timezone, c.days, c.from, c.to);
      return ok(open ? "Open: within business hours." : "Closed: outside business hours.", open ? "open" : "closed");
    }
    case "ab": {
      const branches = (c.branches as { out: string; label?: string; percent: number }[]) ?? [];
      const out = abPick(`${rt.enrollmentId}:${n.id}`, branches);
      if (!out) return { status: "failed", detail: "The A/B split has no branches.", end: true };
      const b = branches.find((x) => x.out === out)!;
      return ok(`Went to ${b.label || out} (${b.percent}%).`, out);
    }
    case "goal": return ok("Reached the goal.");
    case "go_to": {
      const target = str(c.automationId);
      if (!target) return { status: "failed", detail: "Choose the automation to move them into.", end: true };
      if (target === rt.automationId) return { status: "failed", detail: "An automation can't move people into itself.", end: true };
      return rt.test ? { ...ok("Test: would move them into the other automation."), end: true } : { status: "done", detail: "Moving them into another automation.", end: true, goTo: target };
    }
    case "send_email": return sendEmailBlock(n, rt, idem);
    case "send_sms": return sendTextBlock(n, rt);
    case "notify": case "email_team": case "sms_team": return teamBlock(n, rt);
    // Live AI calls are handled by the engine (it waits for the agent's result); this describes it in a Test.
    case "ai_call": return rt.test ? queueAiCall(n, rt) : { status: "failed", detail: "AI calls run from the engine.", end: true };
    case "create_event": return createEventBlock(n, rt);
    case "video_meeting": return videoMeetingBlock(n, rt);
    case "send_to_tree": return sendToTreeBlock(n, rt);
    case "ai_write": return aiWriteBlock(n, rt, idem);
    case "ai_classify": return classifyBlock(n, rt);
    case "ai_summarize": return summarizeBlock(n, rt);
    // Live approvals wait in the engine; a Test only describes them.
    case "approval": return rt.test
      ? ok(`Test: would ask ${(await teammate(rt, cfgOf(n).to)) === rt.sender.id ? "you" : "a teammate"} to approve "${clip(render(rt, cfgOf(n).message), 80)}". Carrying on as approved.`, "approved")
      : { status: "failed", detail: "Approvals run from the engine.", end: true };
    // Live bridge calls are handled by the engine (it waits for the call to end); this describes it in a Test.
    case "call_bridge": return rt.test ? placeBridgeCall(n, rt, await teammate(rt, cfgOf(n).to)) : { status: "failed", detail: "Calls run from the engine.", end: true };
    default:
      if (BLOCKS[n.type].channel === "crm") return crmBlock(n, rt);
      return { status: "failed", detail: `${BLOCKS[n.type].label} can't run here.`, end: true };
  }
}
