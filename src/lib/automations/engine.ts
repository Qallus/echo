import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { OPEN_STAGES } from "@/lib/crm/deals";
import { isTrigger } from "./blocks";
import { mayEnter, triggerMatches, type RunContact, type RunContext } from "./rules";
import { gate, runBlock, type BlockResult, type Person, type Runtime, type Sender } from "./run-blocks";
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
  node: string | null; vars: { v?: Record<string, number>; s?: Record<string, string> };
};
type Version = { id: string; automationId: string; def: Automation; byId: Map<string, AutoNode>; publishedBy: string | null };

const CONTACT_COLUMNS = "id, first_name, last_name, email, phone, company_name, tags, lead_status, role, state, source, owner_id, workspace_id";
const MAX_STEPS_PER_RUN = 30;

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
  ws: string; automationId: string; enrollmentId: string; def: Automation; person: Person; dealId: string | null; sender: Sender;
  values: Record<string, string>; test: Runtime["test"];
}): Promise<Runtime> {
  const { db } = cache;
  const { data: deal } = opts.dealId
    ? await db.from("crm_deals").select("id, title, stage, value_cents, owner_id").eq("id", opts.dealId).eq("workspace_id", opts.ws).maybeSingle()
    : { data: null };
  const ctx: RunContext = {
    contact: opts.person as RunContact, deal: deal ?? null, vars: opts.values,
    ownerName: (await cache.name("profiles", opts.person.owner_id)) || opts.sender.name,
    businessName: (await cache.name("workspaces", opts.ws)) || opts.sender.name,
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
  if (!version || !e.workspace_id) return finish(db, e.id, "failed", "The automation version is missing.");
  const sender = await cache.sender(version.publishedBy);
  if (!sender) return finish(db, e.id, "failed", "Whoever published this version can't send anymore. Publish it again.");
  const { data: person } = await db.from("crm_contacts").select(CONTACT_COLUMNS).eq("id", e.contact_id).eq("workspace_id", e.workspace_id).maybeSingle();
  if (!person) return finish(db, e.id, "exited", "The contact was removed.");

  const visits = { ...(e.vars?.v ?? {}) };
  const values = { ...(e.vars?.s ?? {}) };
  let dealId = e.deal_id;
  const rt = await runtimeFor(cache, { ws: e.workspace_id, automationId: e.automation_id, enrollmentId: e.id, def: version.def, person: person as Person, dealId, sender, values, test: null });
  const save = (patch: Record<string, unknown>) => db.from("automation_enrollments")
    .update({ ...patch, deal_id: dealId, vars: { v: visits, s: values }, locked_until: null, updated_at: new Date().toISOString() }).eq("id", e.id);

  let nodeId = e.node;
  for (let i = 0; i < MAX_STEPS_PER_RUN; i++) {
    const n = nodeId ? version.byId.get(nodeId) : undefined;
    if (!n) { await save({}); return finish(db, e.id, "done", nodeId ? "The next block is missing." : "Finished."); }
    if (isTrigger(n.type)) { await save({}); return finish(db, e.id, "failed", "A path leads into a trigger."); }
    const visit = visits[n.id] ?? 0;
    const held = await gate(n, rt);
    if (held) {
      await db.from("automation_steps").upsert({ enrollment_id: e.id, automation_id: e.automation_id, contact_id: e.contact_id, node: n.id, type: n.type, status: "waiting", detail: held.detail, idem: `${e.id}:${n.id}:${visit}:held` }, { onConflict: "idem", ignoreDuplicates: true });
      await save({ node: n.id, wake_at: held.retryAt.toISOString() });
      return;
    }
    const r = await once(db, { enrollment_id: e.id, automation_id: e.automation_id, contact_id: e.contact_id, node: n.id, type: n.type, idem: `${e.id}:${n.id}:${visit}` }, () => runBlock(n, rt, `${e.id}:${n.id}:${visit}`), n);
    visits[n.id] = visit + 1;
    if (r.dealId) dealId = r.dealId;
    if (r.end) { await save({}); return finish(db, e.id, r.status === "failed" ? "failed" : "done", r.detail); }
    const out = r.out ?? outputsOf(n)[0];
    const next = out ? n.next[out] : undefined;
    if (!next) { await save({}); return finish(db, e.id, "done", "Reached the end of a path."); }
    if (r.wakeAt) { await save({ node: next, wake_at: r.wakeAt.toISOString() }); return; }
    nodeId = next;
  }
  await save({ node: nodeId, wake_at: new Date().toISOString() }); // long path: carry on next run
}

type Live = { id: string; workspace_id: string; version: Version };

async function liveAutomations(cache: Cache, workspaces: string[]): Promise<Live[]> {
  if (!workspaces.length) return [];
  const { data } = await cache.db.from("automations").select("id, workspace_id, published_version_id").in("workspace_id", workspaces).eq("status", "live");
  const out: Live[] = [];
  for (const a of data ?? []) {
    const version = a.published_version_id ? await cache.version(a.published_version_id) : null;
    if (version && a.workspace_id) out.push({ id: a.id, workspace_id: a.workspace_id, version });
  }
  return out;
}

/** Start someone on an automation, if its re-entry setting allows. */
async function enroll(cache: Cache, a: Live, contactId: string, dealId: string | null, start: string | undefined): Promise<boolean> {
  if (!start) return false;
  const { data: past } = await cache.db.from("automation_enrollments").select("status, entered_at").eq("automation_id", a.id).eq("contact_id", contactId).order("entered_at", { ascending: false }).limit(20);
  if (!mayEnter(a.version.def.settings, past ?? [])) return false;
  const { error } = await cache.db.from("automation_enrollments").insert({
    automation_id: a.id, version_id: a.version.id, workspace_id: a.workspace_id, contact_id: contactId, deal_id: dealId, node: start, source: "trigger",
  });
  return !error;
}

async function processEvents(cache: Cache): Promise<number> {
  const { data: events } = await cache.db.rpc("automation_claim_events", { p_limit: 300 });
  const list = (events ?? []) as { workspace_id: string; kind: string; contact_id: string | null; deal_id: string | null; data: Record<string, unknown> }[];
  if (!list.length) return 0;
  const autos = await liveAutomations(cache, [...new Set(list.map((ev) => ev.workspace_id))]);
  let n = 0;
  for (const ev of list) {
    if (!ev.contact_id) continue;
    for (const a of autos.filter((x) => x.workspace_id === ev.workspace_id)) {
      const t = a.version.def.nodes.find((node) => isTrigger(node.type) && triggerMatches(node, ev));
      if (t && (await enroll(cache, a, ev.contact_id, ev.deal_id, t.next.next))) n++;
    }
  }
  return n;
}

/** "Deal stalled": open deals with no change for the chosen number of days. */
async function enrollStalled(cache: Cache): Promise<number> {
  const { data } = await cache.db.from("automations").select("id, workspace_id, published_version_id").eq("status", "live").not("workspace_id", "is", null);
  let n = 0;
  for (const a of data ?? []) {
    const version = a.published_version_id ? await cache.version(a.published_version_id) : null;
    const trigger = version?.def.nodes.find((node) => node.type === "trigger.deal_stalled");
    if (!version || !trigger || !trigger.next.next) continue;
    const days = Math.max(1, Number((trigger.config as { days?: number }).days) || 14);
    const before = new Date(Date.now() - days * 86_400_000).toISOString();
    const { data: deals } = await cache.db.from("crm_deals").select("id, contact_id, updated_at").eq("workspace_id", a.workspace_id).in("stage", OPEN_STAGES)
      .not("contact_id", "is", null).lt("updated_at", before).order("updated_at").limit(100);
    for (const d of deals ?? []) {
      // Once per quiet spell: not again until the deal changes.
      const { count } = await cache.db.from("automation_enrollments").select("id", { count: "exact", head: true }).eq("automation_id", a.id).eq("deal_id", d.id).gt("entered_at", d.updated_at);
      if (count) continue;
      if (await enroll(cache, { id: a.id, workspace_id: a.workspace_id!, version }, d.contact_id!, d.id, trigger.next.next)) n++;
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
  return { enrolled: enrolled + stalled, advanced };
}

// Test runs ---------------------------------------------------------------

export type TestLine = { node: string; label: string; status: BlockResult["status"]; detail: string };

/**
 * Walk a draft for one person, right now: waits are skipped, messages go only
 * to the tester, and CRM changes are described instead of made. Runs with the
 * tester's own client, so it can only use what they can.
 */
export async function testRun(db: SupabaseClient, opts: {
  def: Automation; ws: string; automationId: string; tester: Sender & { phone: string | null }; person: Person; dealId: string | null; startAt?: string;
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
    if (count > 2) { lines.push({ node: n.id, label: n.label || n.type, status: "skipped", detail: "Test stopped here: this loops back." }); break; }
    let r: BlockResult;
    try { r = await runBlock(n, rt, `test:${opts.automationId}:${n.id}:${Date.now()}`); } catch (e) { r = { status: "failed", detail: e instanceof Error ? e.message : "Something went wrong.", end: true }; }
    lines.push({ node: n.id, label: n.label || n.type, status: r.status, detail: r.detail });
    if (r.end) break;
    const out = r.out ?? outputsOf(n)[0];
    nodeId = out ? n.next[out] : undefined;
  }
  return lines;
}
