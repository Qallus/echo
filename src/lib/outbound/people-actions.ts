"use server";

import { revalidatePath } from "next/cache";
import { adminAudit } from "@/lib/admin/audit";
import { importContactRows } from "@/lib/crm/import-rows";
import type { ImportRow } from "@/lib/crm/ops";
import { pagedRows } from "@/lib/crm/paged";
import { crmGuard, scopeFor, scopeStamp } from "@/lib/crm/scope";
import { isUuid } from "@/lib/data";
import { toE164 } from "@/lib/notify/senders";
import { createClient } from "@/lib/supabase/server";
import { stateTimezone } from "./eligibility";
import { BULK_SALES_CONSENT, BULK_SERVICE_CONSENT } from "./types";

// Adding people to an AI voice agent in bulk: picked from the CRM (a
// selection on Contacts, Leads or Clients, or the picker in the sheet), a CSV
// file, or pasted lines. New numbers become CRM contacts first. The user can
// tick consent statements for the whole batch; each number then gets its own
// consent record with the exact wording, who added it and when.

type Result = { ok?: string; error?: string; added?: number };
type Via = "crm" | "import" | "paste";
type Consent = { service: boolean; sales: boolean };

const digits = (v: string | null | undefined) => (v ?? "").replace(/\D/g, "").replace(/^1(?=\d{10}$)/, "");
const chunks = <T,>(a: T[], n = 200) => Array.from({ length: Math.ceil(a.length / n) }, (_, i) => a.slice(i * n, i * n + n));
const refresh = (id?: string) => {
  revalidatePath("/ai-agents", "layout");
  revalidatePath("/admin/communications");
  if (id) revalidatePath(`/admin/ai-agents/${id}`);
};

/** Someone in the CRM the "From the CRM" picker can add. */
export type Pickable = { id: string; name: string; company: string | null; role: string; lead_status: string | null; tags: string[]; phone: string | null };
/** An agent people can be added to (for the "Add to AI agent" action on CRM lists). */
export type AgentChoice = { id: string; name: string; status: string };

// A plain string keeps TypeScript from expanding the row types (TS2589).
const CONTACT_COLS: string = "id, first_name, last_name, company_name, role, lead_status, tags, phone, phones, state";
type ContactRow = {
  id: string; first_name: string; last_name: string | null; company_name: string | null; role: string; lead_status: string | null;
  tags: string[] | null; phone: string | null; phones: { number?: string }[] | null; state: string | null;
};
const firstPhone = (c: Pick<ContactRow, "phone" | "phones">) =>
  [c.phone, ...(c.phones ?? []).map((p) => p?.number ?? null)].map((n) => (n ? toE164(n) : null)).find(Boolean) ?? null;

/** The CRM people and the agents, for the Add people sheet. */
export async function addPeopleSetup(): Promise<{ people: Pickable[]; agents: AgentChoice[] }> {
  await crmGuard("crm.manage");
  const supabase = await createClient();
  const [cs, as] = await Promise.all([scopeFor("crm_contacts"), scopeFor("outbound_campaigns")]);
  const rows = await pagedRows<ContactRow>(async (from, to) => {
    const { data, error } = await cs(supabase.from("crm_contacts")
      .select(CONTACT_COLS)
      .neq("status", "archived").order("first_name").order("id").range(from, to));
    return { data: data as ContactRow[] | null, error };
  }, 10000);
  const { data: agents } = await as(supabase.from("outbound_campaigns").select("id, name, agent_name, status, audience")
    .in("status", ["draft", "scheduled", "running", "paused"]).order("created_at", { ascending: false }).limit(200));
  return {
    people: rows.map((c) => ({
      id: c.id, name: [c.first_name, c.last_name].filter(Boolean).join(" "), company: c.company_name, role: c.role,
      lead_status: c.lead_status, tags: c.tags ?? [], phone: firstPhone(c),
    })),
    agents: ((agents ?? []) as { id: string; name: string; agent_name: string | null; status: string; audience: { single?: boolean } | null }[])
      .filter((a) => a.audience?.single !== true)
      .map((a) => ({ id: a.id, name: a.agent_name ? `${a.agent_name} (${a.name.replace(/^.*?:\s*/, "")})` : a.name, status: a.status })),
  };
}

export async function addAgentPeople(agentId: string, input: {
  contactIds?: string[]; rows?: ImportRow[]; via: Via; role?: "contact" | "lead"; consent: Consent;
}): Promise<Result> {
  await crmGuard("crm.manage");
  if (!isUuid(agentId)) return { error: "Agent not found." };
  const supabase = await createClient();
  const { data: agent } = await supabase.from("outbound_campaigns").select("id, name, agent_name, status, audience, workspace_id").eq("id", agentId).maybeSingle();
  if (!agent || (agent.audience as { single?: boolean } | null)?.single) return { error: "Agent not found." };
  if (agent.status === "completed" || agent.status === "canceled") return { error: "This agent has ended. Make a new one to call more people." };
  const via: Via = input.via === "import" || input.via === "paste" ? input.via : "crm";

  // Who: CRM contact IDs, or rows that are matched to (or become) contacts by phone.
  let ids = (input.contactIds ?? []).filter(isUuid);
  let created = 0;
  if (input.rows?.length) {
    const rows = input.rows.slice(0, 2000).filter((r) => toE164(r.phone ?? ""));
    if (!rows.length) return { error: "None of those rows has a phone number we can call." };
    const imported = await importContactRows(supabase, rows, input.role === "lead" ? "lead" : "contact");
    if (imported.error) return { error: imported.error };
    created = imported.imported ?? 0;
    const want = new Set(rows.map((r) => digits(r.phone)));
    const scope = await scopeFor("crm_contacts");
    const all = await pagedRows<{ id: string; phone: string | null; phones: { number?: string }[] | null }>(async (from, to) => {
      const { data, error } = await scope(supabase.from("crm_contacts").select("id, phone, phones").order("id").range(from, to));
      return { data: data as { id: string; phone: string | null; phones: { number?: string }[] | null }[] | null, error };
    });
    const found = new Map<string, string>();
    for (const c of all) for (const n of [c.phone, ...(c.phones ?? []).map((p) => p?.number)]) {
      const d = digits(n);
      if (d && want.has(d) && !found.has(d)) found.set(d, c.id);
    }
    ids = [...ids, ...found.values()];
  }
  ids = [...new Set(ids)].slice(0, 5000);
  if (!ids.length) return { error: "Pick at least one person." };

  // Their numbers and time zones (only contacts in this CRM come back).
  const scope = await scopeFor("crm_contacts");
  const contacts: ContactRow[] = [];
  for (const part of chunks(ids)) {
    const { data } = await scope(supabase.from("crm_contacts").select(CONTACT_COLS).in("id", part));
    contacts.push(...((data ?? []) as unknown as ContactRow[]));
  }
  const withPhone = contacts.map((c) => ({ c, phone: firstPhone(c) })).filter((x): x is { c: ContactRow; phone: string } => Boolean(x.phone));
  const noPhone = contacts.length - withPhone.length;

  const existing = new Set<string>();
  for (const part of chunks(withPhone.map((x) => x.c.id))) {
    const { data } = await supabase.from("outbound_targets").select("contact_id").eq("campaign_id", agentId).in("contact_id", part);
    for (const r of data ?? []) existing.add(r.contact_id);
  }
  const fresh = withPhone.filter((x) => !existing.has(x.c.id));
  let added = 0;
  for (const part of chunks(fresh, 500)) {
    const { data, error } = await supabase.from("outbound_targets").upsert(part.map(({ c, phone }) => ({
      campaign_id: agentId, contact_id: c.id, phone, timezone: stateTimezone(c.state), status: "queued", added_via: via,
    })), { onConflict: "campaign_id,contact_id", ignoreDuplicates: true }).select("id");
    if (error) return { error: error.message };
    added += data?.length ?? 0;
  }

  // The consent the user vouched for, saved per number (not repeated).
  let consents = 0;
  if (input.consent.service || input.consent.sales) {
    const kind = input.consent.sales ? "written" : "express";
    const purpose = input.consent.sales && input.consent.service ? "both" : input.consent.sales ? "marketing" : "informational";
    const statement = [input.consent.service && BULK_SERVICE_CONSENT, input.consent.sales && BULK_SALES_CONSENT].filter(Boolean).join(" ");
    const when = new Date().toLocaleDateString("en-US", { month: "short", day: "numeric", year: "numeric" });
    const evidence = `${statement} (Ticked when adding ${withPhone.length} ${withPhone.length === 1 ? "person" : "people"} to the AI voice agent "${agent.agent_name || agent.name}" on ${when}.)`.slice(0, 2000);
    const have = new Set<string>();
    for (const part of chunks([...new Set(withPhone.map((x) => x.phone))])) {
      const q = supabase.from("call_consents").select("phone").in("phone", part).is("revoked_at", null).eq("kind", kind).eq("purpose", purpose);
      const { data } = await (agent.workspace_id ? q.eq("workspace_id", agent.workspace_id) : q.is("workspace_id", null));
      for (const r of data ?? []) have.add(r.phone);
    }
    const stamp = await scopeStamp();
    const seen = new Set<string>();
    const rows = withPhone.filter(({ phone }) => !have.has(phone) && !seen.has(phone) && seen.add(phone)).map(({ c, phone }) => ({
      ...stamp, contact_id: c.id, phone, kind, purpose, source: "prior_consent", evidence,
    }));
    for (const part of chunks(rows, 500)) {
      const { error } = await supabase.from("call_consents").insert(part);
      if (error) return { error: `People added, but the consent wasn't saved: ${error.message}` };
      consents += part.length;
    }
  }

  await adminAudit(supabase, "outbound.agent.add_people", { type: "outbound_campaign", id: agentId },
    { via, added, already: existing.size, no_phone: noPhone, created_contacts: created, consents, service: input.consent.service, sales: input.consent.sales });
  refresh(agentId);
  const parts = [
    `${added} added`, existing.size && `${existing.size} already on the list`, noPhone && `${noPhone} without a phone number`,
    created && `${created} new ${created === 1 ? "contact" : "contacts"} saved to the CRM`,
  ].filter(Boolean);
  return { ok: `${parts.join(", ")}.`, added };
}

/** Takes people off an agent's list (not anyone it's calling right now). */
export async function removeAgentPeople(agentId: string, targetIds: string[]): Promise<Result> {
  await crmGuard("crm.manage");
  const ids = targetIds.filter(isUuid).slice(0, 5000);
  if (!isUuid(agentId) || !ids.length) return { error: "Pick at least one person." };
  const supabase = await createClient();
  let removed = 0;
  for (const part of chunks(ids, 500)) {
    const { data, error } = await supabase.from("outbound_targets").delete().eq("campaign_id", agentId).in("id", part).neq("status", "calling").select("id");
    if (error) return { error: error.message };
    removed += data?.length ?? 0;
  }
  await adminAudit(supabase, "outbound.agent.remove_people", { type: "outbound_campaign", id: agentId }, { removed });
  refresh(agentId);
  return { ok: `${removed} removed.` };
}

/** Puts skipped or failed people back in line (after adding consent, say). */
export async function requeueAgentPeople(agentId: string, targetIds: string[]): Promise<Result> {
  await crmGuard("crm.manage");
  const ids = targetIds.filter(isUuid).slice(0, 5000);
  if (!isUuid(agentId) || !ids.length) return { error: "Pick at least one person." };
  const supabase = await createClient();
  let n = 0;
  for (const part of chunks(ids, 500)) {
    const { data, error } = await supabase.from("outbound_targets").update({ status: "queued", skip_reason: null, next_attempt_at: null })
      .eq("campaign_id", agentId).in("id", part).in("status", ["skipped", "failed", "canceled"]).select("id");
    if (error) return { error: error.message };
    n += data?.length ?? 0;
  }
  refresh(agentId);
  return { ok: `${n} back in line.` };
}
