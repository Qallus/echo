import "server-only";
import { scopeFor, scopeStamp } from "@/lib/crm/scope";
import { pagedRows } from "@/lib/crm/paged";
import { createClient } from "@/lib/supabase/server";
import { SKIP_LABELS, type CallWindow } from "./eligibility";
import { judge } from "./judge";
import type { AgentCall, AgentPerson, AgentSchedule, AgentScript, CallConsent, DoNotCall, OutboundAgent, OutboundJob } from "./types";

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

/** One agent with its schedule, or null if it isn't in this CRM. */
export async function getOutboundAgent(id: string): Promise<(OutboundAgent & AgentSchedule & { workspace_id: string | null; owner_id: string }) | null> {
  if (!/^[0-9a-f-]{36}$/i.test(id)) return null;
  const supabase = await createClient();
  const scope = await scopeFor("outbound_campaigns");
  const { data } = await scope(supabase.from("outbound_campaigns")
    .select("id, name, agent_name, voice, about, job, status, flow_id, line_id, created_at, updated_at, audience, workspace_id, owner_id, "
      + "call_days, window_start, window_end, start_at, end_at, max_concurrent, max_per_hour, max_attempts, retry_hours, voicemail, voicemail_message, "
      + "people:outbound_targets(count), booked:outbound_targets(count), flow:call_flows(id, name, published_version_id), "
      + "line:redial_lines(id, label, number, assistant_name, voice)")
    .eq("id", id).eq("booked.outcome", "booked")).maybeSingle();
  const r = data as unknown as (AgentDbRow & AgentSchedule & { workspace_id: string | null; owner_id: string }) | null;
  if (!r || r.audience?.single === true) return null;
  const { people, booked, flow, audience, ...rest } = r;
  void audience;
  return {
    ...rest, people: people?.[0]?.count ?? 0, booked: booked?.[0]?.count ?? 0,
    flow: flow ? { id: flow.id, name: flow.name, published: Boolean(flow.published_version_id) } : null,
  };
}

type TargetRow = {
  id: string; contact_id: string; phone: string | null; timezone: string | null; status: string; outcome: string | null; attempts: number;
  next_attempt_at: string | null; skip_reason: string | null; added_via: string | null; created_at: string; updated_at: string;
  contact: { first_name: string; last_name: string | null; company_name: string | null; company_id: string | null; role: string; kind: string | null } | null;
};

/** The people on an agent's list, with whether each can be called. */
export async function listAgentPeople(agent: { id: string; job: OutboundJob; workspace_id: string | null } & Pick<AgentSchedule, "call_days" | "window_start" | "window_end">): Promise<AgentPerson[]> {
  const supabase = await createClient();
  const rows = await pagedRows<TargetRow>(async (from, to) => {
    const { data, error } = await supabase.from("outbound_targets")
      .select("id, contact_id, phone, timezone, status, outcome, attempts, next_attempt_at, skip_reason, added_via, created_at, updated_at, "
        + "contact:crm_contacts(first_name, last_name, company_name, company_id, role, kind)")
      .eq("campaign_id", agent.id).order("created_at").order("id").range(from, to);
    return { data: data as unknown as TargetRow[] | null, error };
  }, 10000);
  const window: CallWindow = { days: agent.call_days, start: agent.window_start, end: agent.window_end };
  const waiting = rows.filter((r) => r.status === "queued");
  const checks = await judge(supabase, { workspaceId: agent.workspace_id, job: agent.job, window }, waiting.map((r) => ({
    phone: r.phone, timezone: r.timezone, contact: r.contact ?? { role: "contact" },
  })));
  const byId = new Map(waiting.map((r, i) => [r.id, checks[i]]));
  return rows.map((r) => {
    const e = byId.get(r.id);
    const check = !e ? { ok: false, wait: false, label: "" }
      : e.ok ? { ok: true, wait: false, label: "Ready to call" }
      : { ok: false, wait: e.wait, label: SKIP_LABELS[e.reason] };
    return {
      id: r.id, contact_id: r.contact_id, name: [r.contact?.first_name, r.contact?.last_name].filter(Boolean).join(" ") || r.phone || "Someone",
      company: r.contact?.company_name ?? null, role: r.contact?.role ?? "contact", phone: r.phone, status: r.status, outcome: r.outcome,
      attempts: r.attempts, next_attempt_at: r.next_attempt_at, skip_reason: r.skip_reason, added_via: r.added_via,
      created_at: r.created_at, updated_at: r.updated_at, check,
    };
  });
}

/** The calls an agent has made, newest first (joined through target_id, not last_call_id). */
export async function listAgentCalls(agentId: string): Promise<AgentCall[]> {
  const supabase = await createClient();
  const { data, error } = await supabase.from("redial_calls")
    .select("id, to_number, outcome, status, duration_seconds, summary, created_at, recording_id, target:outbound_targets!redial_calls_target_id_fkey(contact_id, contact:crm_contacts(first_name, last_name))")
    .eq("campaign_id", agentId).order("created_at", { ascending: false }).limit(1000);
  if (error) throw new Error(error.message);
  type Row = { id: string; to_number: string | null; outcome: string | null; status: string; duration_seconds: number | null; summary: string | null; created_at: string; recording_id: string | null;
    target: { contact_id: string; contact: { first_name: string; last_name: string | null } | null } | null };
  return ((data ?? []) as unknown as Row[]).map((c) => ({
    id: c.id, contact_id: c.target?.contact_id ?? null,
    name: [c.target?.contact?.first_name, c.target?.contact?.last_name].filter(Boolean).join(" ") || c.to_number || "Someone",
    phone: c.to_number, outcome: c.outcome, status: c.status, duration: c.duration_seconds, summary: c.summary, created_at: c.created_at, recording_id: c.recording_id,
  }));
}
