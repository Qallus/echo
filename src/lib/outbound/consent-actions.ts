"use server";

import { revalidatePath } from "next/cache";
import { adminAudit } from "@/lib/admin/audit";
import { crmGuard, scopeFor, scopeStamp } from "@/lib/crm/scope";
import { refresh, text, uuids, type Result } from "@/lib/crm/validate";
import { isUuid, requireUser } from "@/lib/data";
import { toE164 } from "@/lib/notify/senders";
import { createClient } from "@/lib/supabase/server";
import { CONSENT_KINDS, CONSENT_PURPOSES, MANUAL_SOURCES } from "./types";

// Business users manage their own call consent and do-not-call list: consent
// they got before Redial, a number they know is a business landline, a yes
// on a call. Each record keeps who added it and their note. Consent is never
// deleted, only revoked, so there's always a record of what was given.

export type ConsentInput = { phone: string; kind: string; purpose: string; source: string; evidence: string };

function cleanConsent(i: ConsentInput): { phone: string; kind: string; purpose: string; source: string; evidence: string } | string {
  if (!CONSENT_KINDS.some((k) => k.id === i.kind)) return "Pick how they agreed.";
  if (!CONSENT_PURPOSES.some((p) => p.id === i.purpose)) return "Pick which calls they agreed to.";
  if (!MANUAL_SOURCES.some((s) => s.id === i.source)) return "Pick where the consent came from.";
  const evidence = text(i.evidence, 2000);
  if (!evidence || evidence.length < 3) return "Add a note: where and when they agreed.";
  const phone = toE164(i.phone ?? "");
  if (!phone) return "Enter a valid phone number.";
  return { phone, kind: i.kind, purpose: i.purpose, source: i.source, evidence };
}

function refreshAll() {
  refresh();
  revalidatePath("/outbound", "layout");
  revalidatePath("/admin/outbound", "layout");
}

/** Saves consent for one number, optionally tied to a contact in this CRM. */
export async function addCallConsent(contactId: string | null, input: ConsentInput): Promise<Result> {
  await crmGuard("crm.manage");
  const row = cleanConsent(input);
  if (typeof row === "string") return { error: row };
  const supabase = await createClient();
  const stamp = await scopeStamp();
  if (contactId) {
    // The contact must be in the CRM being worked in (RLS hides the rest).
    if (!isUuid(contactId)) return { error: "Contact not found." };
    const { data } = await supabase.from("crm_contacts").select("workspace_id").eq("id", contactId).maybeSingle();
    if (!data || (data.workspace_id ?? null) !== (stamp.workspace_id ?? null)) return { error: "Contact not found." };
  }
  const { data, error } = await supabase.from("call_consents")
    .insert({ ...row, contact_id: contactId, ...stamp }).select("id").single();
  if (error) return { error: error.message };
  await adminAudit(supabase, "outbound.consent.add", { type: "call_consent", id: data.id }, { source: row.source, kind: row.kind, purpose: row.purpose });
  refreshAll();
  return { ok: "Consent saved.", id: data.id };
}

/** The same consent for many contacts at once (their main phone). */
export async function addCallConsentBulk(contactIds: string[], input: Omit<ConsentInput, "phone">): Promise<Result> {
  await crmGuard("crm.manage");
  const ids = uuids(contactIds);
  if (!ids.length) return { error: "Choose at least one contact." };
  const check = cleanConsent({ ...input, phone: "+10000000000" });
  if (typeof check === "string") return { error: check };
  const supabase = await createClient();
  const { data: found, error: readErr } = await supabase.from("crm_contacts").select("id, phone, workspace_id").in("id", ids);
  if (readErr) return { error: readErr.message };
  const stamp = await scopeStamp();
  // Only contacts in the CRM being worked in (RLS hides the rest).
  const people = (found ?? []).filter((p) => (p.workspace_id ?? null) === (stamp.workspace_id ?? null));
  const rows = people.flatMap((p) => {
    const phone = p.phone ? toE164(p.phone) : null;
    return phone ? [{ ...check, phone, contact_id: p.id, ...stamp }] : [];
  });
  const missing = ids.length - rows.length;
  if (!rows.length) return { error: "None of them has a phone number." };
  const { error } = await supabase.from("call_consents").insert(rows);
  if (error) return { error: error.message };
  await adminAudit(supabase, "outbound.consent.bulk", { type: "call_consent", id: rows[0].contact_id }, { count: rows.length, source: check.source });
  refreshAll();
  return { ok: `Consent saved for ${rows.length}.${missing ? ` ${missing} had no phone number.` : ""}` };
}

export async function revokeCallConsent(id: string): Promise<Result> {
  await crmGuard("crm.manage");
  if (!isUuid(id)) return { error: "Not found." };
  const user = await requireUser();
  const supabase = await createClient();
  const { data, error } = await (await scopeFor("call_consents"))(supabase.from("call_consents")
    .update({ revoked_at: new Date().toISOString(), revoked_by: user.id }).eq("id", id).is("revoked_at", null)).select("id").maybeSingle();
  if (error) return { error: error.message };
  if (!data) return { error: "Not found, or already revoked." };
  await adminAudit(supabase, "outbound.consent.revoke", { type: "call_consent", id });
  refreshAll();
  return { ok: "Consent revoked." };
}

export async function addDoNotCall(phoneRaw: string, contactId: string | null, reason?: string): Promise<Result> {
  await crmGuard("crm.manage");
  const phone = toE164(phoneRaw ?? "");
  if (!phone) return { error: "Enter a valid phone number." };
  if (contactId && !isUuid(contactId)) return { error: "Contact not found." };
  const supabase = await createClient();
  const { error } = await supabase.from("call_do_not_call")
    .insert({ phone, contact_id: contactId, source: "manual", reason: text(reason, 500), ...(await scopeStamp()) });
  if (error && error.code !== "23505") return { error: error.message };
  await adminAudit(supabase, "outbound.dnc.add", contactId ? { type: "crm_contact", id: contactId } : undefined);
  refreshAll();
  return { ok: "The AI won't call this number." };
}

export async function removeDoNotCall(id: string): Promise<Result> {
  await crmGuard("crm.manage");
  if (!isUuid(id)) return { error: "Not found." };
  const supabase = await createClient();
  const { data, error } = await (await scopeFor("call_do_not_call"))(supabase.from("call_do_not_call").delete().eq("id", id)).select("id").maybeSingle();
  if (error) return { error: error.message };
  if (!data) return { error: "Only a workspace owner or admin can take a number off the do-not-call list." };
  await adminAudit(supabase, "outbound.dnc.remove", { type: "call_do_not_call", id });
  refreshAll();
  return { ok: "Removed from the do-not-call list." };
}
