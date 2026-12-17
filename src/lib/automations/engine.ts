import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { OPEN_STAGES } from "@/lib/crm/deals";
import { BLOCKS, isTrigger } from "./blocks";
import { aiCallPath, bridgePath, mayEnter, renderText, triggerMatches, waitMs, type RunContact, type RunContext } from "./rules";
import { WAIT_FOR_KINDS, dateTarget, goalReached, scheduleDue } from "./timing";
import { draftNode, gate, inWs, runBlock, sendDraft, teammate, type BlockResult, type Person, type Runtime, type Sender } from "./run-blocks";
import { writeDraft, type Draft } from "./ai-blocks";
import { AI_CALL_WAIT_MS, BRIDGE_WAIT_MS, placeBridgeCall, queueAiCall } from "./voice-blocks";
import { automationSchema, configSchema, defaultConfig, outputsOf, type Automation, type AutoNode } from "./schema";

// The automations engine. Runs as the service role from /api/automations/run
// (the database pings it when a CRM change could start someone) and
// /api/cron/automations (every minute, for waits). Each run:
//   1. turns new CRM events into enrollments (respecting re-entry rules),
//   2. enrolls open deals that have stalled,
//   3. moves everyone who is due through their blocks until they reach a
//      wait, finish, or the time budget runs out.
// A person is never moved by two runs at once (automation_claim leases them),
// and each block's work is recorded once (automation_steps.idem), so a retry
// can't send the same text or email twice.

type Enrollment = {
  id: string; automation_id: string; version_id: string; workspace_id: string | null; contact_id: string; deal_id: string | null;
  node: string | null; vars: Vars;
};
/** Per-person state: visits per block, saved values, and an open Wait for. */
type Vars = { v?: Record<string, number>; s?: Record<string, string>; w?: Waiting | null };
type Waiting = { node: string; visit: number; since: string; until: string; kinds: string[]; agent?: string; ref?: string };
type Version = { id: string; automationId: string; def: Automation; byId: Map<string, AutoNode>; publishedBy: string | null };

const CONTACT_COLUMNS = "id, first_name, last_name, email, phone, company_name, tags, lead_status, role, state, source, owner_id, workspace_id";
const MAX_STEPS_PER_RUN = 30;
/** How often a waiting "Call me, then connect" checks whether its call has ended. */
const BRIDGE_CHECK_MS = 3 * 60_000;
/** How long an AI-written message waits for approval before it's dropped. */
const AI_APPROVAL_MS = 3 * 86_400_000;
const clip = (s: string, n: number) => (s.length > n ? `${s.slice(0, n - 1)}…` : s);

/** A published definition, with every block's settings filled in from its defaults. */
export function normalized(definition: unknown): Automation | null {
  const parsed = automationSchema.safeParse(definition);
  if (!parsed.success) return null;
  const a = parsed.data;
  return {
    ...a, nodes: a.nodes.map((n) => {
      const c = configSchema(n.type).safeParse({ ...defaultConfig(n.type), ...n.config });
      return { ...n, config: c.success ? (c.data as Record<string, unknown>) : { ...defaultConfig(n.type), ...n.config } };
    }),
  };
}

class Cache {
  versions = new Map<string, Version | null>();
  senders = new Map<string, Sender | null>();
  names = new Map<string, string>();
  constructor(public db: SupabaseClient) {}

  async version(id: string): Promise<Version | null> {
    if (!this.versions.has(id)) {
      const { data } = await this.db.from("automation_versions").select("id, automation_id, definition, published_by").eq("id", id).maybeSingle();
      const def = data ? normalized(data.definition) : null;
      this.versions.set(id, data && def ? { id, automationId: data.automation_id, def, byId: new Map(def.nodes.map((n) => [n.id, n])), publishedBy: data.published_by } : null);
    }
    return this.versions.get(id)!;
  }

  async sender(id: string | null): Promise<Sender | null> {
    if (!id) return null;
    if (!this.senders.has(id)) {
      const [{ data: p }, { data: u }] = await Promise.all([
        this.db.from("profiles").select("full_name, suspended_at").eq("id", id).maybeSingle(),
        this.db.auth.admin.getUserById(id),
      ]);
      const email = u.user?.email ?? null;
      this.senders.set(id, p && !p.suspended_at ? { id, name: p.full_name?.trim() || email || "Your team", email } : null);
    }
    return this.senders.get(id)!;
  }

  async name(table: "profiles" | "workspaces", id: string | null): Promise<string> {
    if (!id) return "";
    const key = `${table}:${id}`;
    if (!this.names.has(key)) {
      const { data } = table === "profiles"
        ? await this.db.from("profiles").select("full_name").eq("id", id).maybeSingle()
        : await this.db.from("workspaces").select("name").eq("id", id).maybeSingle();
      this.names.set(key, String((data as { full_name?: string; name?: string } | null)?.full_name ?? (data as { name?: string } | null)?.name ?? ""));
    }
    return this.names.get(key)!;
  }
}

async function runtimeFor(cache: Cache, opts: {
  ws: string | null; automationId: string; enrollmentId: string; def: Automation; person: Person; dealId: string | null; sender: Sender;
  values: Record<string, string>; test: Runtime["test"];
}): Promise<Runtime> {
  const { db } = cache;
  const dq = opts.dealId ? db.from("crm_deals").select("id, title, stage, value_cents, owner_id").eq("id", opts.dealId) : null;
  const { data: deal } = dq ? await (opts.ws ? dq.eq("workspace_id", opts.ws) : dq.is("workspace_id", null)).maybeSingle() : { data: null };
  const ctx: RunContext = {
    contact: opts.person as RunContact, deal: deal ?? null, vars: opts.values,
    ownerName: (await cache.name("profiles", opts.person.owner_id)) || opts.sender.name,
    businessName: (opts.ws ? await cache.name("workspaces", opts.ws) : "Redial") || opts.sender.name,
  };
  return { db, test: opts.test, ws: opts.ws, automationId: opts.automationId, enrollmentId: opts.enrollmentId, settings: opts.def.settings, person: opts.person, deal: deal ?? null, ctx, sender: opts.sender };
}

async function finish(db: SupabaseClient, id: string, status: "done" | "failed" | "exited", reason: string) {
  await db.from("automation_enrollments").update({ status, node: null, exited_at: new Date().toISOString(), exit_reason: reason.slice(0, 300), locked_until: null, updated_at: new Date().toISOString() }).eq("id", id);
}

/** Record a block's result exactly once. A repeat returns what happened the first time. */
async function once(db: SupabaseClient, row: { enrollment_id: string; automation_id: string; contact_id: string; node: string; type: string; idem: string }, work: () => Promise<BlockResult>, n: AutoNode): Promise<BlockResult> {
  const ins = await db.from("automation_steps").insert({ ...row, status: "started" }).select("id").maybeSingle();
  if (ins.error || !ins.data) {
    const { data: prior } = await db.from("automation_steps").select("status, output, detail").eq("idem", row.idem).maybeSingle();
    if (!prior) return { status: "failed", detail: `Couldn't record the step: ${ins.error?.message ?? "unknown"}`, end: true };
    if (prior.status === "started") {
      // A run stopped part-way through this block: don't risk doing it twice.
      const outs = outputsOf(n);
      return { status: "failed", out: outs.includes("failed") ? "failed" : outs[0], detail: "Interrupted earlier, so not repeated." };
    }
    return { status: prior.status as BlockResult["status"], out: prior.output ?? undefined, detail: prior.detail ?? "" };
  }
  let r: BlockResult;
  try { r = await work(); } catch (e) { r = { status: "failed", detail: e instanceof Error ? e.message : "Something went wrong.", end: true }; }
  await db.from("automation_steps").update({ status: r.status, output: r.out ?? null, detail: r.detail.slice(0, 1000), counted: Boolean(r.counted) }).eq("id", ins.data.id);
  return r;
}

/** Move one person forward until they wait, finish, or this run's step limit. */
async function advance(cache: Cache, e: Enrollment) {
  const { db } = cache;
  const version = await cache.version(e.version_id);
  if (!version) return finish(db, e.id, "failed", "The automation version is missing.");
  const sender = await cache.sender(version.publishedBy);
  if (!sender) return finish(db, e.id, "failed", "Whoever published this version can't send anymore. Publish it again.");
  const { data: person } = await inWs(db.from("crm_contacts").select(CONTACT_COLUMNS).eq("id", e.contact_id), e.workspace_id).maybeSingle();
  if (!person) return finish(db, e.id, "exited", "The contact was removed.");

  const visits = { ...(e.vars?.v ?? {}) };
  const values = { ...(e.vars?.s ?? {}) };
  let waiting: Waiting | null = e.vars?.w ?? null;
  let dealId = e.deal_id;
  const rt = await runtimeFor(cache, { ws: e.workspace_id, automationId: e.automation_id, enrollmentId: e.id, def: version.def, person: person as Person, dealId, sender, values, test: null });
  const save = (patch: Record<string, unknown>) => db.from("automation_enrollments")
    .update({ ...patch, deal_id: dealId, vars: { v: visits, s: values, w: waiting }, locked_until: null, updated_at: new Date().toISOString() }).eq("id", e.id);

  let nodeId = e.node;
  for (let i = 0; i < MAX_STEPS_PER_RUN; i++) {
    const n = nodeId ? version.byId.get(nodeId) : undefined;
    if (!n) { await save({}); return finish(db, e.id, "done", nodeId ? "The next block is missing." : "Finished."); }
    if (isTrigger(n.type)) { await save({}); return finish(db, e.id, "failed", "A path leads into a trigger."); }
    const visit = visits[n.id] ?? 0;
    if (n.type === "wait_for") {
      const c = n.config as { event?: string; amount?: number; unit?: string };
      if (!waiting || waiting.node !== n.id || waiting.visit !== visit) {
        // Start listening, and wake at the deadline (or sooner, when an event comes in).
        const idem = `${e.id}:${n.id}:${visit}:waiting`;
        await db.from("automation_steps").upsert({ enrollment_id: e.id, automation_id: e.automation_id, contact_id: e.contact_id, node: n.id, type: n.type, status: "waiting", detail: `Waiting up to ${c.amount} ${c.unit}.`, idem }, { onConflict: "idem", ignoreDuplicates: true });
        // "Since" is the database's clock (the step's time), the same clock events are stamped with.
        const { data: step } = await db.from("automation_steps").select("created_at").eq("idem", idem).maybeSingle();
        const since = step?.created_at ?? new Date().toISOString();
        waiting = { node: n.id, visit, since, until: new Date(Date.now() + waitMs(c.amount, c.unit)).toISOString(), kinds: WAIT_FOR_KINDS[c.event ?? ""] ?? [] };
        await save({ node: n.id, wake_at: waiting.until });
        return;
      }
      const w = waiting;
      const { data: hit } = await inWs(db.from("automation_events").select("kind, data, created_at"), e.workspace_id).eq("contact_id", e.contact_id)
        .in("kind", w.kinds.length ? w.kinds : ["none"]).gte("created_at", w.since).order("created_at").limit(1).maybeSingle();
      if (!hit && Date.now() < Date.parse(w.until)) { await save({ node: n.id, wake_at: w.until }); return; }
      if (hit?.kind === "text_received") values.reply = String((hit.data as { body?: string }).body ?? "").slice(0, 500);
      waiting = null;
      const r = await once(db, { enrollment_id: e.id, automation_id: e.automation_id, contact_id: e.contact_id, node: n.id, type: n.type, idem: `${e.id}:${n.id}:${visit}` },
        async () => (hit ? { status: "done", out: "happened", detail: "It happened." } : { status: "done", out: "timedOut", detail: "Timed out." }), n);
      visits[n.id] = visit + 1;
      const next = n.next[r.out ?? "timedOut"];
      if (!next) { await save({}); return finish(db, e.id, "done", "Reached the end of a path."); }
      nodeId = next;
      continue;
    }
    if (n.type === "ai_call") {
      // Hand them to the AI Voice Agent once, then wait for its result (or give up after 7 days).
      const idem = `${e.id}:${n.id}:${visit}`;
      const agent = String((n.config as { agentId?: string }).agentId ?? "");
      if (!waiting || waiting.node !== n.id || waiting.visit !== visit) {
        const step = { enrollment_id: e.id, automation_id: e.automation_id, contact_id: e.contact_id, node: n.id, type: n.type };
        const q = await once(db, { ...step, idem: `${idem}:queue` }, () => queueAiCall(n, rt), n);
        if (q.out === "queued") {
          const { data: row } = await db.from("automation_steps").select("created_at").eq("idem", `${idem}:queue`).maybeSingle();
          waiting = { node: n.id, visit, since: row?.created_at ?? new Date().toISOString(), until: new Date(Date.now() + AI_CALL_WAIT_MS).toISOString(), kinds: ["ai_outcome"], agent };
          await save({ node: n.id, wake_at: waiting.until });
          return;
        }
        visits[n.id] = visit + 1;
        const next = n.next[q.out ?? "skipped"];
        if (!next) { await save({}); return finish(db, e.id, "done", "Reached the end of a path."); }
        nodeId = next;
        continue;
      }
      const w = waiting;
      const { data: hit } = await inWs(db.from("automation_events").select("data"), e.workspace_id).eq("contact_id", e.contact_id)
        .eq("kind", "ai_outcome").eq("data->>campaign_id", w.agent ?? agent).gte("created_at", w.since).order("created_at").limit(1).maybeSingle();
      if (!hit && Date.now() < Date.parse(w.until)) { await save({ node: n.id, wake_at: w.until }); return; }
      waiting = null;
      const d = (hit?.data ?? {}) as { outcome?: string; status?: string; reason?: string };
      const out = hit ? aiCallPath(d.outcome, d.status) : "skipped";
      const r = await once(db, { enrollment_id: e.id, automation_id: e.automation_id, contact_id: e.contact_id, node: n.id, type: n.type, idem },
        async () => ({ status: "done", out, detail: hit ? `Call result: ${(d.outcome ?? d.status ?? "none").replace(/_/g, " ")}${d.reason ? ` (${d.reason})` : ""}.` : "No result from the agent after 7 days." }), n);
      visits[n.id] = visit + 1;
      const next = n.next[r.out ?? "skipped"];
      if (!next) { await save({}); return finish(db, e.id, "done", "Reached the end of a path."); }
      nodeId = next;
      continue;
    }
    if (n.type === "approval" || (n.type === "ai_write" && ((n.config as { then?: string }).then ?? "approve") === "approve")) {
      // Ask a teammate (for AI writes: to OK the draft first), then wait for their answer.
      const idem = `${e.id}:${n.id}:${visit}`;
      const step = { enrollment_id: e.id, automation_id: e.automation_id, contact_id: e.contact_id, node: n.id, type: n.type };
      const c = n.config as Record<string, unknown>;
      const ai = n.type === "ai_write";
      const take = async (out: string) => {
        visits[n.id] = visit + 1;
        const next = n.next[out];
        if (!next) { await save({}); await finish(db, e.id, "done", "Reached the end of a path."); return null; }
        return next;
      };
      if (!waiting || waiting.node !== n.id || waiting.visit !== visit) {
        let draft: Draft | null = null;
        if (ai) {
          const w = await once(db, { ...step, idem: `${idem}:write` }, async () => {
            const r = await writeDraft(n, rt);
            if ("error" in r) return { status: "failed", out: "failed", detail: r.error };
            draft = r.draft;
            return { status: "done", out: "drafted", detail: `Drafted: "${clip(r.draft.body, 200)}"` };
          }, n);
          if (w.out !== "drafted" || !draft) {
            const next = await take("failed");
            if (!next) return;
            nodeId = next;
            continue;
          }
        }
        const approver = await teammate(rt, c.to);
        const who = [person.first_name, person.last_name].filter(Boolean).join(" ") || person.phone || "a contact";
        const d = draft as Draft | null;
        const message = ai ? `AI wrote ${d!.via === "sms" ? "a text" : "an email"} to ${who}. OK it before it's sent.` : renderText(String(c.message ?? ""), rt.ctx).trim().slice(0, 1000) || `Approve the next step for ${who}?`;
        const until = new Date(Date.now() + (ai ? AI_APPROVAL_MS : waitMs(c.amount, c.unit))).toISOString();
        const { data: added } = await db.from("automation_approvals").upsert({
          workspace_id: e.workspace_id, automation_id: e.automation_id, enrollment_id: e.id, contact_id: e.contact_id, node: n.id, visit,
          approver_id: approver, message, draft: d, expires_at: until,
        }, { onConflict: "enrollment_id,node,visit", ignoreDuplicates: true }).select("id");
        const { data: row } = await db.from("automation_approvals").select("id, expires_at").eq("enrollment_id", e.id).eq("node", n.id).eq("visit", visit).maybeSingle();
        if (!row) {
          await once(db, { ...step, idem }, async () => ({ status: "failed", out: ai ? "failed" : "timedOut", detail: "Couldn't ask for approval." }), n);
          const next = await take(ai ? "failed" : "timedOut");
          if (!next) return;
          nodeId = next;
          continue;
        }
        if (added?.length) {
          await db.from("notifications").insert({ user_id: approver, type: "automation", title: `Approval needed: ${clip(who, 60)}`, body: message, url: e.workspace_id ? "/automations?approvals=1" : "/admin/automation?approvals=1", data: { automation_id: e.automation_id, approval_id: row.id } });
        }
        await db.from("automation_steps").upsert({ ...step, status: "waiting", detail: `Waiting for ${approver === sender.id ? sender.name : "a teammate"} to approve.`, idem: `${idem}:waiting` }, { onConflict: "idem", ignoreDuplicates: true });
        waiting = { node: n.id, visit, since: new Date().toISOString(), until: row.expires_at, kinds: ["approval"], ref: row.id };
        await save({ node: n.id, wake_at: row.expires_at });
        return;
      }
      const w = waiting;
      const { data: ap } = await db.from("automation_approvals").select("status, draft").eq("id", w.ref ?? "00000000-0000-0000-0000-000000000000").maybeSingle();
      if (ap?.status === "pending" && Date.now() < Date.parse(w.until)) { await save({ node: n.id, wake_at: w.until }); return; }
      if (ap?.status === "pending") await db.from("automation_approvals").update({ status: "expired" }).eq("id", w.ref!).eq("status", "pending");
      const decided = ap?.status === "approved" || ap?.status === "declined" ? ap.status : "expired";
      let r: BlockResult;
      if (!ai) {
        const out = decided === "approved" ? "approved" : decided === "declined" ? "declined" : "timedOut";
        waiting = null;
        r = await once(db, { ...step, idem }, async () => ({ status: "done", out, detail: out === "approved" ? "Approved." : out === "declined" ? "Declined." : "Nobody answered in time." }), n);
      } else if (decided !== "approved") {
        waiting = null;
        r = await once(db, { ...step, idem }, async () => ({ status: "skipped", out: "failed", detail: decided === "declined" ? "Declined, so it wasn't sent." : "Nobody approved it in 3 days, so it wasn't sent." }), n);
      } else {
        const d = ap!.draft as Draft;
        const held = await gate(draftNode(n, d), rt);
        if (held) {
          await db.from("automation_steps").upsert({ ...step, status: "waiting", detail: `Approved. ${held.detail}`, idem: `${idem}:held` }, { onConflict: "idem", ignoreDuplicates: true });
          await save({ node: n.id, wake_at: held.retryAt.toISOString() });
          return;
        }
        waiting = null;
        values["ai.message"] = d.body;
        r = await once(db, { ...step, idem }, () => sendDraft(n, rt, d, idem), n);
      }
      const next = await take(r.out ?? (ai ? "failed" : "timedOut"));
      if (!next) return;
      nodeId = next;
      continue;
    }
    if (n.type === "call_bridge") {
      // Ring a teammate, then the contact; wait for the call to end (checked every few minutes, or sooner when it ends).
      const idem = `${e.id}:${n.id}:${visit}`;
      const step = { enrollment_id: e.id, automation_id: e.automation_id, contact_id: e.contact_id, node: n.id, type: n.type };
      if (!waiting || waiting.node !== n.id || waiting.visit !== visit) {
        const held = await gate(n, rt);
        if (held) {
          await db.from("automation_steps").upsert({ ...step, status: "waiting", detail: held.detail, idem: `${idem}:held` }, { onConflict: "idem", ignoreDuplicates: true });
          await save({ node: n.id, wake_at: held.retryAt.toISOString() });
          return;
        }
        const ringUser = await teammate(rt, (n.config as { to?: string }).to);
        let ref: string | undefined;
        const q = await once(db, { ...step, idem: `${idem}:place` }, async () => { const r = await placeBridgeCall(n, rt, ringUser); ref = r.ref; return r; }, n);
        if (q.out === "placed") {
          waiting = { node: n.id, visit, since: new Date().toISOString(), until: new Date(Date.now() + BRIDGE_WAIT_MS).toISOString(), kinds: ["call_ended"], ref };
          await save({ node: n.id, wake_at: new Date(Date.now() + BRIDGE_CHECK_MS).toISOString() });
          return;
        }
        visits[n.id] = visit + 1;
        const next = n.next[q.out ?? "failed"];
        if (!next) { await save({}); return finish(db, e.id, "done", "Reached the end of a path."); }
        nodeId = next;
        continue;
      }
      const w = waiting;
      const { data: call } = w.ref ? await db.from("redial_calls").select("status, outcome, duration_seconds, ended_at").eq("id", w.ref).maybeSingle() : { data: null };
      const over = Boolean(call?.ended_at) || call?.status === "failed" || !call;
      if (!over && Date.now() < Date.parse(w.until)) { await save({ node: n.id, wake_at: new Date(Math.min(Date.parse(w.until), Date.now() + BRIDGE_CHECK_MS)).toISOString() }); return; }
      waiting = null;
      const out = call && over ? bridgePath(call.status) : "failed";
      const detail = !call ? "Lost track of the call." : !over ? "The call didn't finish within a day."
        : out === "connected" ? `Connected for ${Math.round((call.duration_seconds ?? 0) / 60) || "under a"} minute${Math.round((call.duration_seconds ?? 0) / 60) === 1 ? "" : "s"}.`
        : out === "noAnswer" ? (call.outcome === "teammate_no_answer" ? "The teammate didn't pick up." : call.outcome === "declined" ? "The teammate didn't press 1." : "They didn't answer.")
        : "The call failed.";
      const r = await once(db, { ...step, idem }, async () => ({ status: out === "failed" ? "failed" : "done", out, detail }), n);
      visits[n.id] = visit + 1;
      const next = n.next[r.out ?? "failed"];
      if (!next) { await save({}); return finish(db, e.id, "done", "Reached the end of a path."); }
      nodeId = next;
      continue;
    }
    const held = await gate(n, rt);
    if (held) {
      await db.from("automation_steps").upsert({ enrollment_id: e.id, automation_id: e.automation_id, contact_id: e.contact_id, node: n.id, type: n.type, status: "waiting", detail: held.detail, idem: `${e.id}:${n.id}:${visit}:held` }, { onConflict: "idem", ignoreDuplicates: true });
      await save({ node: n.id, wake_at: held.retryAt.toISOString() });
      return;
    }
    const r = await once(db, { enrollment_id: e.id, automation_id: e.automation_id, contact_id: e.contact_id, node: n.id, type: n.type, idem: `${e.id}:${n.id}:${visit}` }, () => runBlock(n, rt, `${e.id}:${n.id}:${visit}`), n);
    visits[n.id] = visit + 1;
    if (r.dealId) dealId = r.dealId;
    if (r.goTo) {
      await save({});
      await finish(db, e.id, "done", "Moved into another automation.");
      const [target] = (await liveAutomations(cache, [e.workspace_id])).filter((a) => a.id === r.goTo);
      const start = target?.version.def.nodes.find((x) => isTrigger(x.type))?.next.next;
      if (target && start) await enroll(cache, target, e.contact_id, dealId, start);
      return;
    }
    if (r.end) { await save({}); return finish(db, e.id, r.status === "failed" ? "failed" : "done", r.detail); }
    const out = r.out ?? outputsOf(n)[0];
    const next = out ? n.next[out] : undefined;
    if (!next) { await save({}); return finish(db, e.id, "done", "Reached the end of a path."); }
    if (r.wakeAt) { await save({ node: next, wake_at: r.wakeAt.toISOString() }); return; }
    nodeId = next;
  }
  await save({ node: nodeId, wake_at: new Date().toISOString() }); // long path: carry on next run
}

/** A live automation; workspace_id null is a staff automation (Redial's own CRM). */
type Live = { id: string; workspace_id: string | null; version: Version };

async function liveAutomations(cache: Cache, workspaces: (string | null)[]): Promise<Live[]> {
  const ids = workspaces.filter((w): w is string => Boolean(w));
  const staff = workspaces.includes(null);
  if (!ids.length && !staff) return [];
  const pick = () => cache.db.from("automations").select("id, workspace_id, published_version_id").eq("status", "live");
  const [byWs, ofStaff] = await Promise.all([
    ids.length ? pick().in("workspace_id", ids) : Promise.resolve({ data: [] }),
    staff ? pick().is("workspace_id", null) : Promise.resolve({ data: [] }),
  ]);
  const out: Live[] = [];
  for (const a of [...(byWs.data ?? []), ...(ofStaff.data ?? [])]) {
    const version = a.published_version_id ? await cache.version(a.published_version_id) : null;
    if (version) out.push({ id: a.id, workspace_id: a.workspace_id, version });
  }
  return out;
}

/** Start someone on an automation, if its re-entry setting allows. */
async function enroll(cache: Cache, a: Live, contactId: string, dealId: string | null, start: string | undefined, values?: Record<string, string>): Promise<boolean> {
  if (!start) return false;
  const { data: past } = await cache.db.from("automation_enrollments").select("status, entered_at").eq("automation_id", a.id).eq("contact_id", contactId).order("entered_at", { ascending: false }).limit(20);
  if (!mayEnter(a.version.def.settings, past ?? [])) return false;
  const { error } = await cache.db.from("automation_enrollments").insert({
    automation_id: a.id, version_id: a.version.id, workspace_id: a.workspace_id, contact_id: contactId, deal_id: dealId, node: start, source: "trigger",
    ...(values ? { vars: { s: values } } : {}),
  });
  return !error;
}

/** Start many people at once (schedules, date fields), checking re-entry in bulk. */
async function enrollMany(cache: Cache, a: Live, contactIds: string[], start: string): Promise<number> {
  let n = 0;
  for (let i = 0; i < contactIds.length; i += 200) {
    const chunk = contactIds.slice(i, i + 200);
    const { data: past } = await cache.db.from("automation_enrollments").select("contact_id, status, entered_at").eq("automation_id", a.id).in("contact_id", chunk);
    const by = new Map<string, { status: string; entered_at: string }[]>();
    for (const p of past ?? []) by.set(p.contact_id, [...(by.get(p.contact_id) ?? []), p]);
    const rows = chunk.filter((id) => mayEnter(a.version.def.settings, by.get(id) ?? []))
      .map((id) => ({ automation_id: a.id, version_id: a.version.id, workspace_id: a.workspace_id, contact_id: id, node: start, source: "trigger" }));
    if (!rows.length) continue;
    const { error } = await cache.db.from("automation_enrollments").insert(rows);
    if (!error) n += rows.length;
    else console.error("[automations enroll many]", error.message);
  }
  return n;
}

type Ev = { workspace_id: string | null; kind: string; contact_id: string | null; deal_id: string | null; data: Record<string, unknown> };

/**
 * Can whoever published this automation see the line an event came in on?
 * Texts need "send texts"; calls, any access to the line.
 */
async function publisherHasLine(cache: Cache, a: Live, lineId: string, texts: boolean): Promise<boolean> {
  const who = a.version.publishedBy;
  if (!who || !lineId) return false;
  const { data: line } = await cache.db.from("redial_lines").select("owner_id").eq("id", lineId).maybeSingle();
  if (line?.owner_id === who) return true;
  const { data: grant } = await cache.db.from("redial_line_grants").select("capabilities").eq("line_id", lineId).eq("user_id", who).maybeSingle();
  const caps = (grant?.capabilities as string[] | null) ?? null;
  return texts ? Boolean(caps?.includes("send_texts")) : Boolean(caps);
}

const LINE_TRIGGERS = new Set(["trigger.text_received", "trigger.missed_call", "trigger.voicemail", "trigger.call_ended"]);

/** A text or call from a number that isn't in the CRM yet becomes a new lead. */
async function leadFromEvent(cache: Cache, a: Live, ev: Ev): Promise<string | null> {
  const from = String(ev.data.from ?? "").trim();
  const inbound = ev.kind === "text_received" || ev.data.direction === "inbound";
  if (!from || !inbound) return null;
  const name = String(ev.data.caller_name ?? "").trim();
  const { data } = await cache.db.from("crm_contacts").insert({
    workspace_id: a.workspace_id, owner_id: a.version.publishedBy, first_name: name || from, phone: from, role: "lead", lead_status: "new",
    source: ev.kind === "text_received" ? "Text message" : "Phone call",
  }).select("id").maybeSingle();
  return data?.id ?? null;
}

/** Staff triggers (sign-up, purchase) for someone not in Redial's CRM yet: add them. */
async function contactFromEmail(cache: Cache, a: Live, ev: Ev): Promise<string | null> {
  const email = String(ev.data.email ?? "").trim().toLowerCase();
  if (a.workspace_id || !email.includes("@")) return null;
  const { data: found } = await cache.db.from("crm_contacts").select("id").is("workspace_id", null).ilike("email", email).limit(1).maybeSingle();
  if (found) return found.id;
  const name = String(ev.data.name ?? "").trim();
  const [first, ...rest] = name ? name.split(/\s+/) : [email.split("@")[0]];
  const { data } = await cache.db.from("crm_contacts").insert({
    workspace_id: null, owner_id: a.version.publishedBy, first_name: first.slice(0, 80), last_name: rest.join(" ").slice(0, 80) || null, email,
    role: "lead", lead_status: "new", source: ev.kind === "signup" ? "Sign-up" : "Purchase",
  }).select("id").maybeSingle();
  return data?.id ?? null;
}

/** An event for someone already in an automation: skip ahead to a goal, or wake a Wait for. */
async function reactToEvent(cache: Cache, ev: Ev) {
  const { db } = cache;
  const now = new Date().toISOString();
  // Due right away, even if this server's clock is a little ahead of the database's.
  const due = new Date(Date.now() - 600_000).toISOString();
  const { data: active } = await inWs(db.from("automation_enrollments").select("id, version_id, node, vars"), ev.workspace_id)
    .eq("contact_id", ev.contact_id!).eq("status", "active").limit(50);
  for (const e of active ?? []) {
    const version = await cache.version(e.version_id);
    const vars = (e.vars ?? {}) as Vars;
    // A goal they haven't passed yet (never back to one they already went through).
    const goal = version?.def.nodes.find((x) => x.type === "goal" && !(vars.v?.[x.id] ?? 0) && goalReached(x.config, ev));
    const patch = goal ? { node: goal.id, wake_at: due, vars: { ...vars, w: null } }
      : vars.w && vars.w.kinds.includes(ev.kind) ? { wake_at: due } : null;
    if (!patch) continue;
    // Not while a run is moving them (it would overwrite this); a missed wake still
    // finds the event at the deadline.
    await db.from("automation_enrollments").update({ ...patch, updated_at: now }).eq("id", e.id).eq("status", "active").or(`locked_until.is.null,locked_until.lt.${now}`);
  }
}

async function processEvents(cache: Cache): Promise<number> {
  const { data: events } = await cache.db.rpc("automation_claim_events", { p_limit: 300 });
  const list = (events ?? []) as Ev[];
  if (!list.length) return 0;
  const autos = await liveAutomations(cache, [...new Set(list.map((ev) => ev.workspace_id))]);
  let n = 0;
  for (const ev of list) {
    if (ev.contact_id) await reactToEvent(cache, ev);
    let contactId = ev.contact_id;
    if (ev.kind === "call_tree") {
      // A Call Tree's "Start automation" block: that one automation, from its "Added by hand" trigger.
      const a = autos.find((x) => x.id === ev.data.automation_id && x.workspace_id === ev.workspace_id);
      const nodes = a?.version.def.nodes ?? [];
      const t = nodes.find((x) => x.type === "trigger.manual" && x.next.next) ?? nodes.find((x) => isTrigger(x.type) && x.next.next);
      if (!a || !t) continue;
      contactId ??= await leadFromEvent(cache, a, ev);
      if (contactId && (await enroll(cache, a, contactId, null, t.next.next))) n++;
      continue;
    }
    for (const a of autos.filter((x) => x.workspace_id === ev.workspace_id)) {
      const t = a.version.def.nodes.find((node) => isTrigger(node.type) && triggerMatches(node, ev));
      if (!t || !t.next.next) continue;
      // Staff automations hear the platform number (no line); workspace ones only lines their publisher can use.
      if (a.workspace_id && LINE_TRIGGERS.has(t.type) && !(await publisherHasLine(cache, a, String(ev.data.line_id ?? ""), t.type === "trigger.text_received"))) continue;
      if (!contactId && LINE_TRIGGERS.has(t.type)) contactId = await leadFromEvent(cache, a, ev);
      if (!contactId && (ev.kind === "signup" || ev.kind === "purchase")) contactId = await contactFromEmail(cache, a, ev);
      if (!contactId) continue;
      const values = ev.kind === "text_received" ? { reply: String(ev.data.body ?? "").slice(0, 500) } : undefined;
      if (await enroll(cache, a, contactId, ev.deal_id, t.next.next, values)) n++;
    }
  }
  return n;
}

/** Who an "On a schedule" trigger starts (up to 5,000). */
async function audience(db: SupabaseClient, ws: string | null, c: Record<string, unknown>): Promise<string[]> {
  const ids: string[] = [];
  for (let from = 0; from < 5000; from += 1000) {
    let q = inWs(db.from("crm_contacts").select("id"), ws).order("id").range(from, from + 999);
    if (c.who === "leads") q = q.eq("role", "lead").not("lead_status", "in", "(disqualified,in_pipeline)");
    else if (c.who === "clients") q = q.eq("role", "client");
    else if (c.who === "tag") q = q.contains("tags", [String(c.tag ?? "").trim().toLowerCase()]);
    const { data } = await q;
    ids.push(...(data ?? []).map((r) => r.id));
    if ((data ?? []).length < 1000) break;
  }
  return ids;
}

/** Contacts whose birthday (MM-DD) is the target day. */
async function birthdays(db: SupabaseClient, ws: string | null, target: string): Promise<string[]> {
  const ids: string[] = [];
  for (let from = 0; from < 20_000; from += 1000) {
    const { data } = await inWs(db.from("crm_contacts").select("id, birthday"), ws).not("birthday", "is", null).order("id").range(from, from + 999);
    ids.push(...(data ?? []).filter((r) => String(r.birthday).slice(5, 10) === target).map((r) => r.id));
    if ((data ?? []).length < 1000) break;
  }
  return ids;
}

/** "On a schedule" and "Date field" triggers: each run happens once (automation_runs). */
async function enrollScheduled(cache: Cache): Promise<number> {
  const { db } = cache;
  const { data } = await db.from("automations").select("id, workspace_id, published_version_id").eq("status", "live");
  const now = new Date();
  let n = 0;
  for (const a of data ?? []) {
    const version = a.published_version_id ? await cache.version(a.published_version_id) : null;
    if (!version) continue;
    const live: Live = { id: a.id, workspace_id: a.workspace_id, version };
    const tz = version.def.settings.timezone;
    for (const t of version.def.nodes.filter((x) => (x.type === "trigger.schedule" || x.type === "trigger.date") && x.next.next)) {
      const c = t.config as Record<string, unknown>;
      // Date fields are checked once a day at 9:00 in the automation's time zone.
      const due = t.type === "trigger.schedule" ? scheduleDue(now, tz, c) : scheduleDue(now, tz, { every: "day", time: "09:00" });
      if (!due) continue;
      const key = `${t.id}:${due}`.slice(0, 80);
      const { error } = await db.from("automation_runs").insert({ automation_id: a.id, run_key: key });
      if (error) continue; // already ran
      const ids = t.type === "trigger.schedule" ? await audience(db, live.workspace_id, c) : await birthdays(db, live.workspace_id, dateTarget(now, tz, c.daysBefore));
      const count = await enrollMany(cache, live, ids, t.next.next!);
      await db.from("automation_runs").update({ enrolled: count }).eq("automation_id", a.id).eq("run_key", key);
      n += count;
    }
  }
  return n;
}

/** "Deal stalled": open deals with no change for the chosen number of days. */
async function enrollStalled(cache: Cache): Promise<number> {
  const { data } = await cache.db.from("automations").select("id, workspace_id, published_version_id").eq("status", "live");
  let n = 0;
  for (const a of data ?? []) {
    const version = a.published_version_id ? await cache.version(a.published_version_id) : null;
    const trigger = version?.def.nodes.find((node) => node.type === "trigger.deal_stalled");
    if (!version || !trigger || !trigger.next.next) continue;
    const days = Math.max(1, Number((trigger.config as { days?: number }).days) || 14);
    const before = new Date(Date.now() - days * 86_400_000).toISOString();
    const { data: deals } = await inWs(cache.db.from("crm_deals").select("id, contact_id, updated_at"), a.workspace_id).in("stage", OPEN_STAGES)
      .not("contact_id", "is", null).lt("updated_at", before).order("updated_at").limit(100);
    for (const d of deals ?? []) {
      // Once per quiet spell: not again until the deal changes.
      const { count } = await cache.db.from("automation_enrollments").select("id", { count: "exact", head: true }).eq("automation_id", a.id).eq("deal_id", d.id).gt("entered_at", d.updated_at);
      if (count) continue;
      if (await enroll(cache, { id: a.id, workspace_id: a.workspace_id, version }, d.contact_id!, d.id, trigger.next.next)) n++;
    }
  }
  return n;
}

/** One engine run. Stops claiming new work once the time budget is spent. */
export async function runAutomations(db: SupabaseClient, budgetMs = 25_000) {
  const started = Date.now();
  const cache = new Cache(db);
  const enrolled = await processEvents(cache).catch((e) => { console.error("[automations events]", e); return 0; });
  const stalled = await enrollStalled(cache).catch((e) => { console.error("[automations stalled]", e); return 0; });
  const scheduled = await enrollScheduled(cache).catch((e) => { console.error("[automations scheduled]", e); return 0; });
  let advanced = 0;
  while (Date.now() - started < budgetMs) {
    const { data, error } = await db.rpc("automation_claim", { p_limit: 25, p_lease_seconds: 120 });
    if (error) { console.error("[automations claim]", error.message); break; }
    const batch = (data ?? []) as Enrollment[];
    if (!batch.length) break;
    for (const e of batch) {
      try { await advance(cache, e); } catch (err) {
        console.error("[automations advance]", err);
        await db.from("automation_enrollments").update({ locked_until: null, wake_at: new Date(Date.now() + 300_000).toISOString() }).eq("id", e.id);
      }
      advanced++;
    }
  }
  return { enrolled: enrolled + stalled + scheduled, advanced };
}

// Test runs ---------------------------------------------------------------

export type TestLine = { node: string; label: string; status: BlockResult["status"]; detail: string };

/**
 * Walk a draft for one person, right now: waits are skipped, messages go only
 * to the tester, and CRM changes are described instead of made. Runs with the
 * tester's own client, so it can only use what they can.
 */
export async function testRun(db: SupabaseClient, opts: {
  def: Automation; ws: string | null; automationId: string; tester: Sender & { phone: string | null }; person: Person; dealId: string | null; startAt?: string;
}): Promise<TestLine[]> {
  const def = normalized(opts.def);
  if (!def) return [{ node: "", label: "Automation", status: "failed", detail: "The automation isn't valid." }];
  const byId = new Map(def.nodes.map((n) => [n.id, n]));
  const trigger = def.nodes.find((n) => n.id === opts.startAt) ?? def.nodes.find((n) => isTrigger(n.type));
  if (!trigger) return [{ node: "", label: "Automation", status: "failed", detail: "Add a trigger first." }];
  const cache = new Cache(db);
  const rt = await runtimeFor(cache, {
    ws: opts.ws, automationId: opts.automationId, enrollmentId: "test", def, person: opts.person, dealId: opts.dealId, sender: opts.tester,
    values: {}, test: { email: opts.tester.email, phone: opts.tester.phone },
  });
  const lines: TestLine[] = [{ node: trigger.id, label: trigger.label || "Trigger", status: "done", detail: `Started ${opts.person.id === "test" ? "with a sample person (you)" : `with ${[opts.person.first_name, opts.person.last_name].filter(Boolean).join(" ")}`}.` }];
  const seen = new Map<string, number>();
  let nodeId: string | undefined = trigger.next.next;
  for (let i = 0; nodeId && i < 40; i++) {
    const n = byId.get(nodeId);
    if (!n) break;
    const count = (seen.get(n.id) ?? 0) + 1;
    seen.set(n.id, count);
    if (count > 2) { lines.push({ node: n.id, label: n.label || BLOCKS[n.type].label, status: "skipped", detail: "Test stopped here: this loops back." }); break; }
    let r: BlockResult;
    try { r = await runBlock(n, rt, `test:${opts.automationId}:${n.id}:${Date.now()}`); } catch (e) { r = { status: "failed", detail: e instanceof Error ? e.message : "Something went wrong.", end: true }; }
    lines.push({ node: n.id, label: n.label || BLOCKS[n.type].label, status: r.status, detail: r.detail });
    if (r.end) break;
    const out = r.out ?? outputsOf(n)[0];
    nodeId = out ? n.next[out] : undefined;
  }
  return lines;
}
