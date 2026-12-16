import "server-only";
import { scopeFor, scopeStamp } from "@/lib/crm/scope";
import { pagedRows } from "@/lib/crm/paged";
import { createClient } from "@/lib/supabase/server";
import type { AgentScript, CallConsent, DoNotCall, OutboundAgent } from "./types";

// Reads for call consent and do-not-call, limited to the current CRM (staff's
// own, or the chosen workspace). RLS checks the same rule.

const CONSENT_COLS = "id, workspace_id, contact_id, phone, kind, purpose, source, evidence, captured_at, captured_by, revoked_at";
const DNC_COLS = "id, workspace_id, phone, contact_id, source, reason, created_at";

/** Consent for these numbers, or for this contact (revoked ones included, newest first). */
export async function consentsFor(opts: { contactId?: string; phones?: string[] }): Promise<CallConsent[]> {
  const phones = (opts.phones ?? []).filter(Boolean);
  if (!opts.contactId && !phones.length) return [];
  const supabase = await createClient();
  const scope = await scopeFor("call_consents");
  const ors = [opts.contactId ? `contact_id.eq.${opts.contactId}` : null, phones.length ? `phone.in.(${phones.map((p) => `"${p}"`).join(",")})` : null].filter(Boolean);
  // The whole query goes inside scope() (keeps TypeScript's types shallow).
  const { data, error } = await scope(supabase.from("call_consents").select(CONSENT_COLS).or(ors.join(",")).order("captured_at", { ascending: false }).limit(200));
  if (error) throw new Error(error.message);
  return (data ?? []) as unknown as CallConsent[];
}

export async function doNotCallFor(phones: string[]): Promise<DoNotCall[]> {
  const list = phones.filter(Boolean);
  if (!list.length) return [];
  const supabase = await createClient();
  const ws = (await scopeStamp()).workspace_id ?? null;
  const q = supabase.from("call_do_not_call").select(DNC_COLS).in("phone", list);
  const { data, error } = await (ws ? q.eq("workspace_id", ws) : q.is("workspace_id", null));
  if (error) throw new Error(error.message);
  return (data ?? []) as unknown as DoNotCall[];
}

export type ConsentRow = CallConsent & { contact: { id: string; first_name: string; last_name: string | null; company_name: string | null } | null };

/** Every consent record in this CRM, newest first. */
export async function listConsents(): Promise<ConsentRow[]> {
  const supabase = await createClient();
  const scope = await scopeFor("call_consents");
  return pagedRows<ConsentRow>(async (from, to) => {
    const { data, error } = await scope(supabase.from("call_consents")
      .select(`${CONSENT_COLS}, contact:crm_contacts(id, first_name, last_name, company_name)`)
      .order("captured_at", { ascending: false }).order("id").range(from, to));
    return { data: data as ConsentRow[] | null, error };
  }, 20000);
}

export type DncRow = DoNotCall & { contact: { id: string; first_name: string; last_name: string | null } | null };

export async function listDoNotCall(): Promise<DncRow[]> {
  const supabase = await createClient();
  const scope = await scopeFor("call_do_not_call");
  return pagedRows<DncRow>(async (from, to) => {
    const { data, error } = await scope(supabase.from("call_do_not_call")
      .select(`${DNC_COLS}, contact:crm_contacts(id, first_name, last_name)`)
      .order("created_at", { ascending: false }).order("id").range(from, to));
    return { data: data as DncRow[] | null, error };
  }, 20000);
}

type AgentDbRow = Omit<OutboundAgent, "people" | "booked" | "flow" | "line"> & {
  audience: Record<string, unknown> | null;
  people: { count: number }[] | null; booked: { count: number }[] | null;
  flow: { id: string; name: string; published_version_id: string | null } | null;
  line: OutboundAgent["line"];
};

/** The outbound AI voice agents in this CRM (one-off "Call with AI" calls aren't agents). */
export async function listOutboundAgents(): Promise<OutboundAgent[]> {
  const supabase = await createClient();
  const scope = await scopeFor("outbound_campaigns");
  const { data, error } = await scope(supabase.from("outbound_campaigns")
    .select("id, name, agent_name, voice, about, job, status, flow_id, line_id, created_at, updated_at, audience, "
      + "people:outbound_targets(count), booked:outbound_targets(count), flow:call_flows(id, name, published_version_id), "
      + "line:redial_lines(id, label, number, assistant_name, voice)")
    .eq("booked.outcome", "booked")
    .order("created_at", { ascending: false }).limit(500));
  if (error) throw new Error(error.message);
  return ((data ?? []) as unknown as AgentDbRow[]).filter((r) => r.audience?.single !== true).map((row) => {
    const { people, booked, flow, ...r } = row;
    delete (r as Partial<AgentDbRow>).audience;
    return {
      ...r, people: people?.[0]?.count ?? 0, booked: booked?.[0]?.count ?? 0,
      flow: flow ? { id: flow.id, name: flow.name, published: Boolean(flow.published_version_id) } : null,
    };
  });
}

/** Outbound scripts (call trees that make calls) this person can use. */
export async function listOutboundScripts(): Promise<AgentScript[]> {
  const supabase = await createClient();
  const { data, error } = await supabase.from("call_flows").select("id, name, published_version_id").eq("kind", "outbound").order("name").limit(200);
  if (error) throw new Error(error.message);
  return (data ?? []).map((f) => ({ id: f.id, name: f.name, published: Boolean(f.published_version_id) }));
}
