import "server-only";
import { twilioLookup } from "@/lib/comms/twilio";
import { MIN_SECONDS_TO_SCREEN, redialUsage } from "@/lib/redial/usage";
import type { createAdminClient } from "@/lib/supabase/admin";
import { SKIP_LABELS, stateTimezone, type CallWindow } from "./eligibility";
import { judge } from "./judge";
import { placeOutboundCall } from "./place";
import type { OutboundJob } from "./types";

// The dialer: /api/cron/outbound runs this every minute (service role).
// For each running AI voice agent it claims the people who are due, within
// the agent's limits (calls at once, calls per hour, the owner's AI minutes),
// checks each one again right before dialing (consent, do-not-call, STOP,
// line type, calling hours in their time zone) and places the calls. The call
// webhooks then record the outcome and schedule retries (finishOutboundCall).

type Db = ReturnType<typeof createAdminClient>;
type Agent = {
  id: string; workspace_id: string | null; owner_id: string; name: string; agent_name: string | null; job: OutboundJob; status: string;
  flow_id: string | null; line_id: string | null; audience: { single?: boolean } | null; start_at: string | null; end_at: string | null;
  call_days: number[]; window_start: number; window_end: number; max_concurrent: number; max_per_hour: number;
};
type Claimed = { id: string; contact_id: string; phone: string | null; timezone: string | null; attempts: number };
type Contact = { id: string; role: string; kind: string | null; company_id: string | null; company_name: string | null; state: string | null };

const STUCK_MINUTES = 20; // a call that never reported back
const WAIT_MINUTES = 30; // outside calling hours: look again in a while
const PER_PERSON_HOURS = 20; // one AI call per person across agents, at most

export type DialerResult = { placed: number; skipped: number; waiting: number; finished: number; reaped: number };

export async function runOutboundDialer(db: Db, budgetMs = 45_000): Promise<DialerResult> {
  const started = Date.now();
  const out: DialerResult = { placed: 0, skipped: 0, waiting: 0, finished: 0, reaped: 0 };
  const now = new Date();

  // Calls that never reported back don't hold a slot forever.
  const { data: stuck } = await db.from("outbound_targets").update({ status: "failed", skip_reason: "The call never reported back." })
    .eq("status", "calling").lt("updated_at", new Date(now.getTime() - STUCK_MINUTES * 60000).toISOString()).select("id");
  out.reaped = stuck?.length ?? 0;

  // Scheduled agents whose start time has come.
  await db.from("outbound_campaigns").update({ status: "running" }).eq("status", "scheduled").lte("start_at", now.toISOString());

  const { data: agents } = await db.from("outbound_campaigns")
    .select("id, workspace_id, owner_id, name, agent_name, job, status, flow_id, line_id, audience, start_at, end_at, call_days, window_start, window_end, max_concurrent, max_per_hour")
    .eq("status", "running").limit(200);
  for (const agent of ((agents ?? []) as Agent[]).filter((a) => a.audience?.single !== true)) {
    if (Date.now() - started > budgetMs) break;
    try {
      if (agent.end_at && new Date(agent.end_at) <= now) { out.finished += await finish(db, agent, "ended"); continue; }
      await dialAgent(db, agent, now, out);
      out.finished += await finish(db, agent, "done");
    } catch (e) {
      console.error("[dialer]", agent.id, e);
    }
  }
  return out;
}

async function dialAgent(db: Db, agent: Agent, now: Date, out: DialerResult) {
  if (!agent.flow_id || !agent.line_id) return;
  const [{ data: line }, { data: flow }] = await Promise.all([
    db.from("redial_lines").select("id, number, owner_id").eq("id", agent.line_id).maybeSingle(),
    db.from("call_flows").select("kind, published_version_id").eq("id", agent.flow_id).maybeSingle(),
  ]);
  if (!line || line.owner_id !== agent.owner_id || flow?.kind !== "outbound" || !flow.published_version_id) return;

  // Room to call: calls at once, calls this hour, and AI minutes left.
  const hourAgo = new Date(now.getTime() - 3600000).toISOString();
  const [{ count: calling }, { count: lastHour }, usage] = await Promise.all([
    db.from("outbound_targets").select("id", { count: "exact", head: true }).eq("campaign_id", agent.id).eq("status", "calling"),
    db.from("outbound_targets").select("id", { count: "exact", head: true }).eq("campaign_id", agent.id).gte("last_dialed_at", hourAgo),
    redialUsage(db, agent.owner_id),
  ]);
  if (!usage || usage.remaining_seconds < MIN_SECONDS_TO_SCREEN) return;
  let room = Math.min(agent.max_concurrent - (calling ?? 0), agent.max_per_hour - (lastHour ?? 0));
  const window: CallWindow = { days: agent.call_days, start: agent.window_start, end: agent.window_end };

  // Claim a few more than there's room for: some will have to wait.
  for (let round = 0; room > 0 && round < 4; round++) {
    const { data: claimed, error } = await db.rpc("outbound_claim_targets", { p_campaign: agent.id, p_limit: Math.min(room * 3, 30) });
    if (error) { console.error("[dialer] claim", error.message); return; }
    const batch = (claimed ?? []) as Claimed[];
    if (!batch.length) return;

    const { data: cs } = await db.from("crm_contacts").select("id, role, kind, company_id, company_name, state").in("id", batch.map((t) => t.contact_id));
    const contacts = new Map(((cs ?? []) as Contact[]).map((c) => [c.id, c]));
    const people = batch.map((t) => {
      const c = contacts.get(t.contact_id);
      return { phone: t.phone, timezone: t.timezone ?? stateTimezone(c?.state), contact: c ?? { role: "contact" } };
    });
    // Anyone an AI agent called recently (any agent) waits: no pile-ons.
    const phones = batch.map((t) => t.phone).filter((p): p is string => Boolean(p));
    const { data: recent } = phones.length
      ? await db.from("outbound_targets").select("phone, campaign_id").in("phone", phones)
        .gte("last_dialed_at", new Date(now.getTime() - PER_PERSON_HOURS * 3600000).toISOString())
      : { data: [] };
    // Other agents' calls only (this agent's own retries follow its retry setting).
    const called = new Set((recent ?? []).filter((r) => r.campaign_id !== agent.id).map((r) => r.phone));
    let checks = await judge(db, { workspaceId: agent.workspace_id, job: agent.job, window, admin: true, now }, people);

    for (let i = 0; i < batch.length; i++) {
      const t = batch[i];
      let e = checks[i];
      // The carrier lookup only when it decides the answer (it costs money); kept 90 days for everyone.
      if (!e.ok && e.reason === "needs_lookup" && t.phone) {
        const look = await twilioLookup(t.phone, 4000);
        await db.from("phone_line_types").upsert({ phone: t.phone, valid: look?.valid ?? null, line_type: look?.lineType ?? "unknown", carrier: look?.carrier ?? null, checked_at: now.toISOString() });
        checks = await judge(db, { workspaceId: agent.workspace_id, job: agent.job, window, admin: true, now }, people);
        e = checks[i];
      }
      const putBack = (minutes: number) => db.from("outbound_targets")
        .update({ status: "queued", attempts: Math.max(0, t.attempts - 1), next_attempt_at: new Date(now.getTime() + minutes * 60000).toISOString() })
        .eq("id", t.id).eq("status", "calling");

      if (room <= 0) { await putBack(0); continue; }
      if (!e.ok && e.wait) { await putBack(WAIT_MINUTES); out.waiting++; continue; }
      if (!e.ok) {
        await db.from("outbound_targets").update({ status: "skipped", skip_reason: SKIP_LABELS[e.reason], attempts: Math.max(0, t.attempts - 1) }).eq("id", t.id).eq("status", "calling");
        out.skipped++;
        continue;
      }
      if (t.phone && called.has(t.phone)) { await putBack(PER_PERSON_HOURS * 60); out.waiting++; continue; }

      await db.from("outbound_targets").update({ last_dialed_at: now.toISOString() }).eq("id", t.id);
      const ok = await placeOutboundCall(t.id, t.phone!, line.number);
      if (!ok) {
        await db.from("outbound_targets").update({ status: "failed", skip_reason: "The phone company didn't place the call." }).eq("id", t.id).eq("status", "calling");
        continue;
      }
      if (t.phone) called.add(t.phone);
      room--;
      out.placed++;
    }
  }
}

// An agent with nobody left to call (or past its end date) is done; its owner gets a summary.
async function finish(db: Db, agent: Agent, why: "done" | "ended"): Promise<number> {
  if (why === "done") {
    const { count: left } = await db.from("outbound_targets").select("id", { count: "exact", head: true })
      .eq("campaign_id", agent.id).in("status", ["queued", "calling"]);
    if (left) return 0;
    const { count: anyone } = await db.from("outbound_targets").select("id", { count: "exact", head: true }).eq("campaign_id", agent.id);
    if (!anyone) return 0;
    // An agent that automations hand people to keeps running: more will come.
    const { count: fed } = await db.from("outbound_targets").select("id", { count: "exact", head: true }).eq("campaign_id", agent.id).eq("added_via", "automation");
    if (fed) return 0;
  } else {
    await db.from("outbound_targets").update({ status: "canceled", skip_reason: "The agent's end date passed." }).eq("campaign_id", agent.id).eq("status", "queued");
  }
  const { data: moved } = await db.from("outbound_campaigns").update({ status: "completed" }).eq("id", agent.id).eq("status", "running").select("id");
  if (!moved?.length) return 0;

  const { data: rows } = await db.from("outbound_targets").select("outcome, status").eq("campaign_id", agent.id).limit(10000);
  const all = rows ?? [];
  const n = (o: string) => all.filter((r) => r.outcome === o).length;
  const called = all.filter((r) => r.status === "done").length;
  const name = agent.agent_name || agent.name;
  const base = agent.workspace_id ? "" : "/admin";
  await db.from("notifications").insert({
    user_id: agent.owner_id, type: "outbound_call", url: `${base}/ai-agents/${agent.id}`,
    title: `${name} finished: ${called} called, ${n("booked")} booked`.slice(0, 200),
    body: [`${n("callback_requested")} want a call back`, `${n("voicemail")} voicemails`, `${n("opted_out")} asked not to be called`,
      why === "ended" ? "Its end date passed." : "Everyone on its list has been called."].join(" · ").slice(0, 1000),
    data: { campaign: agent.id },
  });
  return 1;
}
