"use server";

import { revalidatePath } from "next/cache";
import { adminAudit } from "@/lib/admin/audit";
import { isStaff } from "@/lib/billing/features";
import { twilioLookup, twilioRequest } from "@/lib/comms/twilio";
import { crmGuard, scopeStamp } from "@/lib/crm/scope";
import { isUuid } from "@/lib/data";
import { siteUrl, toE164 } from "@/lib/notify/senders";
import { myLines } from "@/lib/redial/data";
import { createClient } from "@/lib/supabase/server";
import { consentsFor } from "./data";
import { eligibility, SKIP_LABELS, stateTimezone, type Eligibility } from "./eligibility";
import { isOutboundJob, OUTBOUND_JOBS, type OutboundJob } from "./types";

// "Call with AI" on a contact: one outbound AI call now, as a one-person
// campaign (so the outcome, timeline and results work like campaigns).
// While outbound calling is being tested, only Redial staff can place calls.

export type AiCallSetup = {
  allowed: boolean;
  trees: { id: string; name: string }[];
  lines: { id: string; label: string; number: string; assistant: string }[];
  numbers: string[];
};

type Contact = { id: string; first_name: string; last_name: string | null; phone: string | null; phones: { number?: string }[] | null; role: string; kind: string | null; company_id: string | null; company_name: string | null; state: string | null; workspace_id: string | null };

async function loadContact(contactId: string): Promise<Contact | null> {
  if (!isUuid(contactId)) return null;
  const supabase = await createClient();
  const stamp = await scopeStamp();
  const { data } = await supabase.from("crm_contacts").select("id, first_name, last_name, phone, phones, role, kind, company_id, company_name, state, workspace_id").eq("id", contactId).maybeSingle<Contact>();
  return data && (data.workspace_id ?? null) === (stamp.workspace_id ?? null) ? data : null;
}

const numbersOf = (c: Contact) => [...new Set([c.phone, ...(c.phones ?? []).map((p) => p?.number ?? null)].map((n) => (n ? toE164(n) : null)).filter((n): n is string => Boolean(n)))];

/** What the "Call with AI" sheet offers for this contact. */
export async function aiCallSetup(contactId: string): Promise<AiCallSetup | { error: string }> {
  await crmGuard("crm.manage");
  const supabase = await createClient();
  const contact = await loadContact(contactId);
  if (!contact) return { error: "Contact not found." };
  const [staff, lines, { data: trees }] = await Promise.all([
    isStaff(supabase),
    myLines(),
    supabase.from("call_flows").select("id, name").eq("kind", "outbound").not("published_version_id", "is", null).order("name"),
  ]);
  return {
    allowed: staff,
    trees: (trees ?? []).map((t) => ({ id: t.id, name: t.name })),
    lines: lines.filter((l) => l.access.owner).map((l) => ({ id: l.id, label: l.label, number: l.number, assistant: l.assistant_name?.trim() || "Your assistant" })),
    numbers: numbersOf(contact),
  };
}

/** Whether this number may be called for this job right now, and why not. */
async function check(contact: Contact, phone: string, job: OutboundJob): Promise<Eligibility> {
  const supabase = await createClient();
  const ws = (await scopeStamp()).workspace_id ?? null;
  const [consents, { data: blocked }] = await Promise.all([
    consentsFor({ contactId: contact.id, phones: [phone] }),
    supabase.rpc("outbound_blocked_phones", { p_workspace: ws, p_phones: [phone] }),
  ]);
  const input = {
    job, phone, contact, consents,
    blocked: ((blocked ?? []) as { reason: string }[])[0]?.reason as "do_not_call" | "texted_stop" | undefined ?? null,
    lineType: (await supabase.from("phone_line_types").select("line_type").eq("phone", phone).maybeSingle()).data?.line_type ?? null,
    timezone: stateTimezone(contact.state),
  };
  let result = eligibility(input);
  // Only look up the line type when it decides the answer (a lookup costs money).
  if (!result.ok && result.reason === "needs_lookup") {
    const look = await twilioLookup(phone, 4000);
    result = eligibility({ ...input, lineType: look?.lineType ?? "unknown" });
  }
  return result;
}

export async function checkAiCall(contactId: string, phone: string, job: string): Promise<{ ok: true; basis: string } | { error: string }> {
  await crmGuard("crm.manage");
  const contact = await loadContact(contactId);
  const number = toE164(phone ?? "");
  if (!contact || !number || !isOutboundJob(job)) return { error: "Pick a number and a job." };
  const r = await check(contact, number, job);
  return r.ok ? { ok: true, basis: r.basis } : { error: SKIP_LABELS[r.reason] };
}

export async function callWithAi(input: { contactId: string; phone: string; job: string; flowId: string; lineId: string }): Promise<{ ok?: string; error?: string }> {
  await crmGuard("crm.manage");
  const supabase = await createClient();
  if (!(await isStaff(supabase))) return { error: "Outbound AI calls are still being tested. They'll open to everyone soon." };
  const contact = await loadContact(input.contactId);
  const phone = toE164(input.phone ?? "");
  if (!contact) return { error: "Contact not found." };
  if (!phone || !numbersOf(contact).includes(phone)) return { error: "Pick one of the contact's numbers." };
  if (!isOutboundJob(input.job)) return { error: "Pick what the call is for." };
  const job = input.job;
  if (!isUuid(input.flowId) || !isUuid(input.lineId)) return { error: "Pick a script and a line." };

  const { data: flow } = await supabase.from("call_flows").select("id, name, kind, published_version_id").eq("id", input.flowId).maybeSingle();
  if (!flow || flow.kind !== "outbound" || !flow.published_version_id) return { error: "Publish the outbound script first." };
  const line = (await myLines()).find((l) => l.id === input.lineId && l.access.owner);
  if (!line) return { error: "Pick one of your Redial lines to call from." };

  const ok = await check(contact, phone, job);
  if (!ok.ok) return { error: `Can't call this number: ${SKIP_LABELS[ok.reason]}.` };

  const stamp = await scopeStamp();
  const name = [contact.first_name, contact.last_name].filter(Boolean).join(" ") || phone;
  const jobLabel = OUTBOUND_JOBS.find((j) => j.id === job)!.label;
  const { data: campaign, error: ce } = await supabase.from("outbound_campaigns").insert({
    ...stamp, name: `Call with AI: ${name}`.slice(0, 120), job, goal: jobLabel, flow_id: flow.id, line_id: line.id, status: "running",
    audience: { single: true, contact_id: contact.id }, max_attempts: 1, voicemail: "message", max_seconds: 300,
  }).select("id").single();
  if (ce || !campaign) return { error: ce?.message ?? "Couldn't start the call." };
  const { data: target, error: te } = await supabase.from("outbound_targets").insert({
    campaign_id: campaign.id, contact_id: contact.id, phone, timezone: stateTimezone(contact.state), status: "calling", attempts: 1,
  }).select("id").single();
  if (te || !target) return { error: te?.message ?? "Couldn't start the call." };

  // Answering-machine detection runs alongside the AI (no dead air); it
  // reports after the beep so a voicemail can be left (step=amd).
  const hook = (step?: string) => siteUrl(`/api/webhooks/twilio/outbound-ai?target=${target.id}${step ? `&step=${step}` : ""}`);
  const r = await twilioRequest("/Calls.json", {
    To: phone, From: line.number, Url: hook(), Method: "POST", Timeout: "30",
    MachineDetection: "DetectMessageEnd", AsyncAmd: "true", AsyncAmdStatusCallback: hook("amd"), AsyncAmdStatusCallbackMethod: "POST",
    StatusCallback: hook("status"), StatusCallbackEvent: "completed",
    Record: "true", RecordingStatusCallback: hook("recording"), RecordingStatusCallbackEvent: "completed",
  });
  if (!r.ok) {
    await supabase.from("outbound_targets").update({ status: "failed", skip_reason: "Twilio didn't place the call." }).eq("id", target.id);
    await supabase.from("outbound_campaigns").update({ status: "canceled" }).eq("id", campaign.id);
    console.error("[outbound] place call", r.status, (r.data as { message?: string }).message);
    return { error: "The phone company didn't place the call. Try again in a minute." };
  }
  await adminAudit(supabase, "outbound.call", { type: "crm_contact", id: contact.id }, { job, flow: flow.id, line: line.id, basis: ok.basis });
  revalidatePath("/outbound", "layout");
  revalidatePath("/admin/outbound", "layout");
  return { ok: `Calling ${name} now. You'll get a notification with how it went.` };
}
