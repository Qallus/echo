import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { generateText } from "ai";
import { logUsage, reportKeyFailure, resolveCandidates, type ModelChoice, type Resolved } from "@/lib/ai/providers";
import { getAiSettings } from "@/lib/ai/settings";
import { publishCallTree } from "@/lib/flows/publish";
import { flowKind, flowSchema } from "@/lib/flows/schema";
import { notRunning } from "./blocks";
import { callKind, toFlow } from "./call-blocks";
import { layout } from "./build";
import { catalogText } from "./catalog";
import { testRun, type TestLine } from "./engine";
import { inWs, type Person } from "./run-blocks";
import { AUTOMATION_SCHEMA, automationSchema, canPublish, validateAutomation, type Automation, type Issue, type Scope } from "./schema";

// Automation work shared by the pages (server actions, cookie session) and the
// Redial connector (MCP, the caller's token). Both pass the signed-in person's
// own client, so RLS decides what they can reach.

/** Why a draft can't be published yet, or null when it can. */
export function publishProblem(draft: unknown, workspaceId: string | null): string | null {
  const { issues } = validateAutomation(draft, workspaceId ? "workspace" : "staff");
  if (!canPublish(issues)) {
    const errors = issues.filter((i) => i.level === "error");
    return `Fix ${errors.length} problem(s) first: ${errors.slice(0, 5).map((i) => i.message).join("; ")}`;
  }
  // Blocks marked Soon would stop people mid-flow, so they can't go live yet.
  const soon = [...new Set(automationSchema.parse(draft).nodes.map((n) => notRunning(n)).filter((x): x is string => Boolean(x)))];
  if (soon.length) return `${soon.join(", ")} ${soon.length === 1 ? "isn't" : "aren't"} running yet. Change or remove ${soon.length === 1 ? "it" : "them"} to publish.`;
  return null;
}

/**
 * Run a draft once, right now, as the tester: waits are skipped, emails and
 * texts come only to them, and CRM changes are described, not made. With no
 * contact, the tester plays the contact.
 */
export async function testAs(supabase: SupabaseClient, user: { id: string; email: string | null }, automationId: string, draft: unknown, contactId: string | null): Promise<{ lines?: TestLine[]; error?: string }> {
  const { data: a } = await supabase.from("automations").select("workspace_id").eq("id", automationId).maybeSingle();
  if (!a) return { error: "This automation was deleted, or you no longer have access." };
  const ws: string | null = a.workspace_id;
  const { automation, issues } = validateAutomation(draft, ws ? "workspace" : "staff");
  if (automation && callKind(automation.nodes)) return { error: "Phone call automations are tested by calling them: use Test call in the builder." };
  if (!automation || !canPublish(issues)) return { error: `Fix ${issues.filter((i) => i.level === "error").length} problem(s) first (see Issues).` };

  const [{ data: profile }, { data: channel }] = await Promise.all([
    supabase.rpc("get_my_profile").maybeSingle<{ full_name: string | null; phone: string | null }>(),
    supabase.from("notification_channels").select("address").eq("user_id", user.id).eq("kind", "sms").not("verified_at", "is", null).limit(1).maybeSingle(),
  ]);
  const phone = channel?.address ?? profile?.phone ?? null;
  const name = profile?.full_name || user.email || "You";
  const tester = { id: user.id, name, email: user.email, phone };

  let person: Person;
  let dealId: string | null = null;
  if (contactId) {
    const { data: c } = await inWs(supabase.from("crm_contacts").select("id, first_name, last_name, email, phone, company_name, tags, lead_status, role, state, source, owner_id, workspace_id")
      .eq("id", contactId), ws).maybeSingle();
    if (!c) return { error: ws ? "That contact isn't in this workspace." : "That contact isn't in Redial's CRM." };
    person = { ...(c as Person), tags: (c.tags as string[] | null) ?? [] };
    const { data: deal } = await inWs(supabase.from("crm_deals").select("id").eq("contact_id", contactId), ws).order("updated_at", { ascending: false }).limit(1).maybeSingle();
    dealId = deal?.id ?? null;
  } else {
    const [first, ...rest] = name.split(" ");
    person = {
      id: "test", first_name: first, last_name: rest.join(" ") || null, email: tester.email, phone, company_name: null, tags: [],
      lead_status: null, role: "lead", state: null, source: null, owner_id: user.id, workspace_id: ws,
    };
  }
  return { lines: await testRun(supabase, { def: automation, ws, automationId, tester, person, dealId }) };
}

// ---- Build with AI ----

const SYSTEM = `You design marketing and follow-up automations for Redial, a business phone, text, email and CRM app. An automation moves each person (a contact, lead or client) through blocks over minutes, hours or days.
Reply with ONLY one JSON object, no prose, in this format:
{"schema":${AUTOMATION_SCHEMA},"name":"...","settings":{"description":"one sentence","timezone":"America/Phoenix","quietFrom":"21:00","quietTo":"08:00","reentry":"once","reentryDays":30,"dailyCap":3,"fromName":""},"nodes":[{"id":"new_lead","type":"trigger.lead_created","label":"New lead","config":{},"next":{"next":"text_now"}}, ...]}

Rules:
- Block ids are lowercase letters, digits and underscores, start with a letter, unique, at most 40 characters.
- At least one trigger block (type starting with "trigger."). Triggers are ways in: nothing may connect into a trigger.
- "next" maps an output name to the id of the block it goes to. Only use outputs the block has. Leave outputs you don't need unconnected.
- Split rules, A/B branches and AI paths each become an output named by their "out" id.
- Any loop must pass through a wait, wait_until, wait_for or approval block.
- Leave pickers (line, email template, agent, member, plan, call tree) as "" unless the person gave an id; they'll pick them.
- Write short, warm, plain messages. Use merge fields like {{contact.first_name}}, {{business.name}}, {{owner.name}}. Never invent prices, dates, phone numbers or links.
- Marketing texts must stay respectful: no pressure, one clear ask.
- When changing an existing automation, keep the ids of blocks you don't change.

Block types (config keys and allowed values):
`;

export type AiBuild = { automation?: Automation; issues?: Issue[]; error?: string; model?: string };

function extractJson(text: string): unknown {
  const start = text.indexOf("{");
  const end = text.lastIndexOf("}");
  if (start < 0 || end <= start) return null;
  try { return JSON.parse(text.slice(start, end + 1)); } catch { return null; }
}

/** Build with AI: a plain-English request becomes an automation (or a change to `current`). Nothing is saved. */
export async function buildWithAi(supabase: SupabaseClient, request: string, current: unknown, workspaceId?: string | null, scope: Scope = "workspace"): Promise<AiBuild> {
  const ask = request.trim().slice(0, 3000);
  if (ask.length < 5) return { error: "Describe who it's for and what should happen." };
  const now = automationSchema.safeParse(current);
  const settings = await getAiSettings(supabase);
  const order = (settings.summaryOrder as ModelChoice[]).filter((m, i, a) => !!m && a.indexOf(m) === i);
  const attempts: Resolved[] = [];
  for (const choice of order) attempts.push(...(await resolveCandidates(supabase, choice, { settings, workspaceId })));
  if (!attempts.length) return { error: "AI isn't set up for your account yet." };

  const prompt = now.success && now.data.nodes.length > 1
    ? `Here is the current automation:\n${JSON.stringify({ ...now.data, nodes: now.data.nodes.map((n) => ({ ...n, pos: undefined })) })}\n\nChange it as follows: ${ask}`
    : `Create an automation: ${ask}`;
  for (const [i, picked] of attempts.entries()) {
    const started = Date.now();
    try {
      const { text, usage } = await generateText({ model: picked.model, system: SYSTEM + catalogText(scope), prompt, maxOutputTokens: 8000 });
      void logUsage(supabase, { workspaceId, feature: "chat", resolved: picked, fallback: i > 0, settings, inputTokens: usage.inputTokens, outputTokens: usage.outputTokens, latencyMs: Date.now() - started });
      const raw = extractJson(text) as Record<string, unknown> | null;
      if (!raw) continue;
      const parsed = automationSchema.safeParse({ ...raw, schema: AUTOMATION_SCHEMA, name: raw.name || (now.success ? now.data.name : "New automation") });
      if (!parsed.success) continue;
      const automation = layout(parsed.data, now.success ? now.data : null);
      return { automation, issues: validateAutomation(automation, scope).issues, model: picked.label };
    } catch (e) {
      if (picked.keyId) await reportKeyFailure(supabase, picked.keyId, e);
      console.error("[automations ai]", e instanceof Error ? e.message : e);
    }
  }
  return { error: "The AI couldn't build a valid automation from that. Try describing it a little differently." };
}

// ---- Phone call automations (step 8a) ----

/**
 * Bring a phone call automation's linked call tree in step with its draft,
 * making the tree the first time. The tree is what the call runner, test
 * calls, lines and AI Voice Agents use; like every call tree it belongs to one
 * person, so only the automation's maker can do this. Returns its id.
 */
export async function syncCallTree(supabase: SupabaseClient, userId: string, automationId: string): Promise<{ flowId?: string; error?: string }> {
  const { data: a } = await supabase.from("automations").select("id, name, owner_id, draft").eq("id", automationId).maybeSingle();
  if (!a) return { error: "This automation was deleted, or you no longer have access." };
  const parsed = automationSchema.safeParse(a.draft);
  if (!parsed.success || !callKind(parsed.data.nodes)) return { error: "This isn't a phone call automation." };
  if (a.owner_id !== userId) return { error: "Only the automation's maker can test or publish a phone call automation: it runs as their call tree, with their lines and voice clips." };
  const flow = flowSchema.safeParse(toFlow(parsed.data));
  if (!flow.success) return { error: `Fix the problems first: ${flow.error.issues[0]?.message ?? "the call doesn't check out"}.` };
  const { data: linked } = await supabase.from("call_flows").select("id, draft, kind").eq("automation_id", automationId).maybeSingle();
  // Voice clips made on an earlier publish stay on the tree (they're reused while the words match).
  const voiced = (linked?.draft as { settings?: { voiced?: unknown } } | null)?.settings?.voiced;
  const draft = voiced && !flow.data.settings.voiced ? { ...flow.data, settings: { ...flow.data.settings, voiced } } : flow.data;
  const kind = flowKind(flow.data);
  if (linked) {
    // A tree's kind is set when it's made (lines and AI Voice Agents rely on it).
    if (linked.kind !== kind) return { error: kind === "outbound" ? "This automation already answers incoming calls. Make a new automation for outbound calls." : "This automation already runs outbound calls. Make a new automation to answer incoming calls." };
    const { error } = await supabase.from("call_flows").update({ name: flow.data.name, draft }).eq("id", linked.id);
    if (error) { console.error("[automations] call tree", error.message); return { error: "Couldn't update its call tree." }; }
    return { flowId: linked.id };
  }
  const id = crypto.randomUUID();
  const { error } = await supabase.from("call_flows").insert({ id, name: flow.data.name, draft, kind, automation_id: automationId });
  if (error) { console.error("[automations] call tree", error.message); return { error: "Couldn't make its call tree." }; }
  return { flowId: id };
}

/**
 * Sync a phone call automation's draft to its call tree and publish the tree
 * for the lines already answering with it.
 */
export async function republishCallTree(supabase: SupabaseClient, userId: string, automationId: string, note: string): Promise<{ version?: number; error?: string }> {
  const sync = await syncCallTree(supabase, userId, automationId);
  if (!sync.flowId) return { error: sync.error };
  const { data: lines } = await supabase.from("call_flow_lines").select("line_id").eq("flow_id", sync.flowId);
  return publishCallTree(supabase, userId, sync.flowId, note, (lines ?? []).map((l) => l.line_id), true);
}

/**
 * Publish a phone call automation: its call tree gets a new version (with
 * AI voice clips, like Call Tree's publish), the lines already answering
 * with it keep doing so, and the automation records the same version.
 */
export async function publishCallAutomation(supabase: SupabaseClient, userId: string, automationId: string, note: string): Promise<{ version?: number; error?: string }> {
  const tree = await republishCallTree(supabase, userId, automationId, note);
  if (tree.error && !tree.version) return { error: tree.error };
  const { data: version, error } = await supabase.rpc("automation_publish", { p_automation: automationId, p_note: note.trim().slice(0, 300) || null });
  if (error) return { error: error.message.startsWith("Redial turned") ? error.message : "Its call tree is published, but the automation couldn't record the version." };
  return { version: version as number, ...(tree.error ? { error: tree.error } : {}) };
}
