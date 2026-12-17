import "server-only";
import { z } from "zod";
import type { McpServer } from "@modelcontextprotocol/server";
import { BLOCKS, BLOCK_TYPES, MERGE_FIELDS, isRunning, isTrigger, notRunning, type BlockType } from "@/lib/automations/blocks";
import { STARTERS, addBlock, connectBlocks, layout, removeBlock, starter, updateBlock, type StarterId } from "@/lib/automations/build";
import { catalogData } from "@/lib/automations/catalog";
import { buildWithAi, publishCallAutomation, publishProblem, testAs } from "@/lib/automations/ops";
import { callKind } from "@/lib/automations/call-blocks";
import { AUTOMATION_SCHEMA, automationSchema, outputsOf, validateAutomation, type Automation } from "@/lib/automations/schema";
import { siteUrl } from "@/lib/notify/senders";
import type { McpContext } from "../auth";
import { ToolError, defineTool } from "../audit";
import { confirmable, prepare } from "../confirm";
import { resolveWorkspace, workspaceArg } from "../workspace";
import { check, found, id } from "./shared";

// Automations for Claude and ChatGPT, as the signed-in person (RLS: members
// of the workspace). Staff only while automations are a preview.
// Read: automation_blocks, _list, _get, _runs, _approvals.
// Write (the draft only; nothing goes live): automation_create, _set_definition,
// _add_block, _update_block, _connect, _delete_block, _validate.
// High (preview, then confirm_action): automation_publish, _pause, _resume,
// _enroll, _test (sends only to you), _approval_decide.

const blockId = z.string().regex(/^[a-z][a-z0-9_]{0,39}$/).describe("Block id (from automation_get)");
const STARTER_IDS = STARTERS.map((s) => s.id) as [StarterId, ...StarterId[]];
const link = (automationId: string) => siteUrl(`/automations/${automationId}`);
const issueText = (issues: { level: string; message: string }[]) => issues.map((i) => `${i.level}: ${i.message}`);

async function loadAutomation(ctx: McpContext, automationId: string) {
  const { data, error } = await ctx.supabase.from("automations")
    .select("id, name, status, workspace_id, draft, draft_rev, published_version_id, draft_updated_at, disabled_reason").eq("id", automationId).maybeSingle();
  check(error);
  return found(data, "Automation");
}

/** The draft as a parsed automation (a broken draft can still be replaced whole with automation_set_definition). */
function draftOf(a: { draft: unknown }): Automation {
  const parsed = automationSchema.safeParse(a.draft);
  if (!parsed.success) throw new ToolError("This automation's draft isn't valid. Replace it with automation_set_definition.");
  return parsed.data;
}

/** Run a block edit; its errors are written for the person. */
function edit<T>(run: () => T): T {
  try { return run(); } catch (e) { throw new ToolError(`${e instanceof Error ? e.message : "That change isn't possible."} automation_get lists the blocks and their outputs.`); }
}

async function saveDraft(ctx: McpContext, automationId: string, rev: number, draft: unknown) {
  const parsed = automationSchema.safeParse(draft);
  if (!parsed.success) throw new ToolError(`That isn't a valid automation: ${parsed.error.issues.slice(0, 3).map((i) => `${i.path.join(".")}: ${i.message}`).join("; ")}`);
  const { data, error } = await ctx.supabase.from("automations").update({ draft: parsed.data, name: parsed.data.name }).eq("id", automationId).eq("draft_rev", rev).select("draft_rev").maybeSingle();
  check(error);
  if (!data) throw new ToolError("Someone changed this automation at the same moment. Read it again with automation_get and retry.");
  const { issues } = validateAutomation(parsed.data);
  return { issues: issueText(issues), soon: [...new Set(parsed.data.nodes.map((n) => notRunning(n)).filter(Boolean))], link: link(automationId) };
}

const nodeOut = (draft: Automation) => draft.nodes.map((n) => ({
  id: n.id, type: n.type, label: n.label || BLOCKS[n.type].label, config: n.config, next: n.next, outputs: outputsOf(n), running: !notRunning(n),
}));

// ---- Confirmed actions ----

confirmable("automation_publish", async (ctx, p) => {
  const a = await loadAutomation(ctx, String(p.automation_id));
  const problem = publishProblem(a.draft, a.workspace_id);
  if (problem) throw new ToolError(problem);
  // A phone call automation publishes its call tree (lines answering with it keep doing so).
  if (callKind(draftOf(a).nodes)) {
    const r = await publishCallAutomation(ctx.supabase, ctx.user.id, a.id, String(p.note ?? ""));
    if (!r.version) throw new ToolError(r.error ?? "Couldn't publish.");
    return { targetId: a.id, workspaceId: a.workspace_id ?? undefined, data: { published_version: r.version, status: "live", note: r.error ?? "Its call tree is published. Choose which lines answer with it in Call Tree.", link: link(a.id) } };
  }
  const { data, error } = await ctx.supabase.rpc("automation_publish", { p_automation: a.id, p_note: String(p.note ?? "").slice(0, 300) });
  check(error);
  return { targetId: a.id, workspaceId: a.workspace_id ?? undefined, data: { published_version: data, status: "live", link: link(a.id) } };
});

confirmable("automation_status", async (ctx, p) => {
  const status = p.status === "live" ? "live" : "paused";
  const { data, error } = await ctx.supabase.from("automations").update({ status }).eq("id", String(p.automation_id)).select("id, workspace_id").maybeSingle();
  check(error);
  if (!data) throw new ToolError(status === "live" ? "Publish it first." : "Couldn't pause it.");
  return { targetId: data.id, workspaceId: data.workspace_id ?? undefined, data: { status } };
});

confirmable("automation_enroll", async (ctx, p) => {
  const { data, error } = await ctx.supabase.rpc("automation_enroll", { p_automation: String(p.automation_id), p_contacts: p.contact_ids as string[] });
  check(error);
  return { targetId: String(p.automation_id), data: { added: data ?? 0, note: "People already in it, or who can't enter again (its re-entry setting), were skipped." } };
});

confirmable("automation_test", async (ctx, p) => {
  const a = await loadAutomation(ctx, String(p.automation_id));
  const r = await testAs(ctx.supabase, { id: ctx.user.id, email: ctx.user.email }, a.id, a.draft, (p.contact_id as string | null) ?? null);
  if (r.error) throw new ToolError(r.error);
  return { targetId: a.id, data: { steps: r.lines } };
});

confirmable("automation_approval_decide", async (ctx, p) => {
  const { data, error } = await ctx.supabase.rpc("automation_decide", { p_id: String(p.approval_id), p_approve: Boolean(p.approve), p_body: (p.body as string | null) ?? null, p_subject: (p.subject as string | null) ?? null });
  check(error);
  if (data !== "approved" && data !== "declined") throw new ToolError(data === "not_allowed" ? "Only the person asked, or someone who can edit automations, can decide this." : `It can't be decided now (${data}).`);
  return { targetId: String(p.approval_id), data: { decision: data } };
});

export function registerAutomationTools(server: McpServer, ctx: McpContext) {
  const base = { prefix: "", domain: "automation" };

  // ---- Read ----

  defineTool(server, ctx, "automation_blocks", {
    ...base, risk: "read", title: "Automation blocks and format",
    description: "Everything needed to write a valid automation: every block type (triggers, waits and logic, email, SMS, voice, CRM, calendar, AI, team, data) with its settings, outputs, defaults and whether it runs yet, the JSON format, merge fields and the starters. Read this before creating or editing an automation.",
    inputSchema: z.object({}),
  }, async () => ({
    data: {
      format: {
        schema: AUTOMATION_SCHEMA,
        shape: '{"schema":1,"name":"...","settings":{"description":"","timezone":"America/Phoenix","quietFrom":"21:00","quietTo":"08:00","reentry":"once|after_days|always","reentryDays":30,"dailyCap":3,"fromName":""},"nodes":[{"id":"new_lead","type":"trigger.lead_created","label":"","config":{},"next":{"next":"text_now"}}]}',
        rules: [
          "Block ids: lowercase letters, digits and _ (start with a letter, up to 40).",
          "At least one trigger (type trigger.*). Nothing connects into a trigger.",
          "next maps an output id to the block it goes to. Unconnected outputs end the path.",
          "List rows (split rules, A/B branches, AI paths) each add an output named by their out id.",
          "A loop must pass through a wait, wait_until, wait_for or approval block.",
          "Pickers (line, emailTemplate, agent, callTree, member, plan, automation) take an id; leave \"\" when unknown.",
          "Blocks with running: false show Soon and stop the automation from being published.",
        ],
      },
      blocks: catalogData("workspace").map((b) => ({ ...b, running: isRunning(b.type as BlockType) })),
      merge_fields: MERGE_FIELDS,
      starters: STARTERS,
    },
  }));

  defineTool(server, ctx, "automation_list", {
    ...base, risk: "read", title: "List automations",
    description: "Automations in a workspace: name, status (draft, live or paused), published version, triggers, block count and when the draft last changed.",
    inputSchema: z.object({ workspace_id: workspaceArg }),
  }, async ({ workspace_id }) => {
    const ws = await resolveWorkspace(ctx, workspace_id);
    const { data, error } = await ctx.supabase.from("automations")
      .select("id, name, status, draft, draft_updated_at, published:automation_versions!automations_published_version_fk(version)")
      .eq("workspace_id", ws.id).order("draft_updated_at", { ascending: false }).limit(200);
    check(error);
    return {
      workspaceId: ws.id,
      data: {
        workspace: { id: ws.id, name: ws.name },
        automations: (data ?? []).map((a) => {
          const nodes = ((a.draft as { nodes?: { type?: string }[] } | null)?.nodes ?? []);
          return {
            id: a.id, name: a.name, status: a.status, published_version: (a.published as unknown as { version: number } | null)?.version ?? null,
            triggers: nodes.filter((n) => isTrigger(n.type ?? "")).map((n) => (BLOCKS as Record<string, { label: string }>)[n.type ?? ""]?.label ?? n.type),
            blocks: nodes.length, updated_at: a.draft_updated_at, link: link(a.id),
          };
        }),
      },
    };
  });

  defineTool(server, ctx, "automation_get", {
    ...base, risk: "read", title: "Get an automation",
    description: "An automation's draft (settings and every block: id, type, label, settings, its outputs and where each goes), its problems (errors block publishing), status, the live version and the version history.",
    inputSchema: z.object({ automation_id: id("Automation") }),
  }, async ({ automation_id }) => {
    const a = await loadAutomation(ctx, automation_id);
    const { automation, issues } = validateAutomation(a.draft, a.workspace_id ? "workspace" : "staff");
    const { data: versions } = await ctx.supabase.from("automation_versions").select("id, version, note, published_at").eq("automation_id", a.id).order("version", { ascending: false }).limit(20);
    return {
      targetId: a.id, workspaceId: a.workspace_id ?? undefined,
      data: {
        id: a.id, name: a.name, status: a.status, workspace_id: a.workspace_id, link: link(a.id), updated_at: a.draft_updated_at,
        settings: automation?.settings ?? null, blocks: automation ? nodeOut(automation) : a.draft,
        issues: issueText(issues), can_publish: !publishProblem(a.draft, a.workspace_id),
        live_version: (versions ?? []).find((v) => v.id === a.published_version_id)?.version ?? null,
        versions: (versions ?? []).map((v) => ({ version: v.version, note: v.note, published_at: v.published_at })),
      },
    };
  });

  defineTool(server, ctx, "automation_runs", {
    ...base, risk: "read", title: "People in an automation",
    description: "Who is in an automation and how it's going: counts by status (active, done, exited, failed), insights for the last 30 days (people entered per status, and per block how often it ran, skipped or failed), then the most recent people with where they are, when they move next, and their last steps (what each block did).",
    inputSchema: z.object({ automation_id: id("Automation"), status: z.enum(["active", "done", "exited", "failed"]).optional(), limit: z.number().int().min(1).max(50).default(20) }),
  }, async ({ automation_id, status, limit }) => {
    const a = await loadAutomation(ctx, automation_id);
    const labels = new Map((automationSchema.safeParse(a.draft).data?.nodes ?? []).map((n) => [n.id, n.label || BLOCKS[n.type].label]));
    const counts: Record<string, number> = {};
    for (const s of ["active", "done", "exited", "failed"]) {
      const { count } = await ctx.supabase.from("automation_enrollments").select("id", { count: "exact", head: true }).eq("automation_id", a.id).eq("status", s);
      counts[s] = count ?? 0;
    }
    let q = ctx.supabase.from("automation_enrollments").select("id, status, node, wake_at, entered_at, exited_at, exit_reason, contact:crm_contacts(id, first_name, last_name)")
      .eq("automation_id", a.id).order("entered_at", { ascending: false }).limit(limit);
    if (status) q = q.eq("status", status);
    const { data: people, error } = await q;
    check(error);
    const ids = (people ?? []).map((p) => p.id);
    const { data: ins } = await ctx.supabase.rpc("automation_insights", { p_automation: a.id, p_days: 30 });
    const insights = ins as { entered: number; done: number; exited: number; failed: number; nodes: { node: string; done: number; skipped: number; failed: number }[] } | null;
    const { data: steps } = ids.length ? await ctx.supabase.from("automation_steps").select("enrollment_id, node, status, output, detail, created_at").in("enrollment_id", ids).order("created_at", { ascending: false }).limit(limit * 6) : { data: [] };
    return {
      targetId: a.id, workspaceId: a.workspace_id ?? undefined,
      data: {
        counts,
        last_30_days: insights ? {
          entered: insights.entered, finished: insights.done, removed: insights.exited, failed: insights.failed,
          blocks: insights.nodes.map((n) => ({ block: labels.get(n.node) ?? n.node, ran: n.done, skipped: n.skipped, failed: n.failed })),
        } : null,
        turned_off_by_redial: a.disabled_reason ?? null,
        people: (people ?? []).map((p) => {
          const c = p.contact as unknown as { id: string; first_name: string | null; last_name: string | null } | null;
          return {
            enrollment_id: p.id, contact: c ? { id: c.id, name: [c.first_name, c.last_name].filter(Boolean).join(" ") } : null, status: p.status,
            at: p.node ? labels.get(p.node) ?? p.node : null, next_move: p.status === "active" ? p.wake_at : null, entered_at: p.entered_at, exited_at: p.exited_at, exit_reason: p.exit_reason,
            last_steps: (steps ?? []).filter((s) => s.enrollment_id === p.id).slice(0, 5).map((s) => ({ block: labels.get(s.node) ?? s.node, status: s.status, path: s.output, detail: s.detail, at: s.created_at })),
          };
        }),
      },
    };
  });

  defineTool(server, ctx, "automation_approvals", {
    ...base, risk: "read", title: "Approvals waiting",
    description: "Approvals waiting in a workspace or on you: Approval blocks, and messages the AI wrote that need an OK before they're sent (with the draft). Decide with automation_approval_decide.",
    inputSchema: z.object({ workspace_id: workspaceArg }),
  }, async ({ workspace_id }) => {
    const ws = await resolveWorkspace(ctx, workspace_id);
    const { data, error } = await ctx.supabase.from("automation_approvals")
      .select("id, approver_id, message, draft, created_at, expires_at, automation:automations(id, name), contact:crm_contacts(id, first_name, last_name)")
      .eq("status", "pending").gt("expires_at", new Date().toISOString()).or(`approver_id.eq.${ctx.user.id},workspace_id.eq.${ws.id}`).order("created_at").limit(50);
    check(error);
    return {
      workspaceId: ws.id,
      data: {
        approvals: (data ?? []).map((r) => {
          const c = r.contact as unknown as { id: string; first_name: string | null; last_name: string | null } | null;
          return { id: r.id, automation: r.automation, contact: c ? { id: c.id, name: [c.first_name, c.last_name].filter(Boolean).join(" ") } : null, asks_you: r.approver_id === ctx.user.id, message: r.message, draft: r.draft, expires_at: r.expires_at };
        }),
      },
    };
  });

  // ---- Write (draft only) ----

  defineTool(server, ctx, "automation_create", {
    ...base, risk: "write", title: "Create an automation",
    description: "Create a new automation as a draft (nothing runs until automation_publish). Give exactly one of: starter (a ready-made flow, see automation_blocks), definition (the full JSON), or request (plain English; Build with AI writes it). Returns its id, the blocks and any problems to fix.",
    inputSchema: z.object({
      name: z.string().trim().min(1).max(80), workspace_id: workspaceArg,
      starter: z.enum(STARTER_IDS).optional(), definition: z.record(z.string(), z.unknown()).optional(),
      request: z.string().trim().min(5).max(3000).optional().describe("What it should do, e.g. 'when a lead comes in, text them, wait a day, then email the price sheet'"),
    }),
  }, async ({ name, workspace_id, starter: from, definition, request }) => {
    if ([from, definition, request].filter(Boolean).length > 1) throw new ToolError("Give only one of starter, definition or request.");
    const ws = await resolveWorkspace(ctx, workspace_id);
    let draft: Automation;
    if (definition) {
      const parsed = automationSchema.safeParse({ ...definition, schema: AUTOMATION_SCHEMA, name });
      if (!parsed.success) throw new ToolError(`That definition isn't valid: ${parsed.error.issues.slice(0, 3).map((i) => `${i.path.join(".")}: ${i.message}`).join("; ")}`);
      draft = layout(parsed.data);
    } else if (request) {
      const r = await buildWithAi(ctx.supabase, request, null, ws.id);
      if (!r.automation) throw new ToolError(r.error ?? "Build with AI couldn't make that.");
      draft = { ...r.automation, name };
    } else draft = starter(from ?? "blank", name);
    const newId = crypto.randomUUID();
    const { error } = await ctx.supabase.from("automations").insert({ id: newId, workspace_id: ws.id, name, draft });
    check(error);
    const { issues } = validateAutomation(draft);
    return { targetId: newId, workspaceId: ws.id, data: { id: newId, name, status: "draft", link: link(newId), blocks: nodeOut(draft), issues: issueText(issues) } };
  });

  defineTool(server, ctx, "automation_set_definition", {
    ...base, risk: "write", title: "Replace an automation's draft",
    description: "Replace the whole draft: either definition (the full JSON, as from automation_get) or request (plain English: Build with AI changes the current draft, keeping blocks it doesn't touch). The live version keeps running until you publish.",
    inputSchema: z.object({ automation_id: id("Automation"), definition: z.record(z.string(), z.unknown()).optional(), request: z.string().trim().min(5).max(3000).optional() }),
  }, async ({ automation_id, definition, request }) => {
    if (!definition === !request) throw new ToolError("Give definition or request (one of them).");
    const a = await loadAutomation(ctx, automation_id);
    const current = automationSchema.safeParse(a.draft).data ?? null;
    let next: unknown;
    if (request) {
      const r = await buildWithAi(ctx.supabase, request, current, a.workspace_id);
      if (!r.automation) throw new ToolError(r.error ?? "Build with AI couldn't make that change.");
      next = r.automation;
    } else {
      const parsed = automationSchema.safeParse({ ...definition, schema: AUTOMATION_SCHEMA, name: definition!.name || a.name });
      if (!parsed.success) throw new ToolError(`That definition isn't valid: ${parsed.error.issues.slice(0, 3).map((i) => `${i.path.join(".")}: ${i.message}`).join("; ")}`);
      next = layout(parsed.data, current);
    }
    const saved = await saveDraft(ctx, a.id, a.draft_rev, next);
    return { targetId: a.id, workspaceId: a.workspace_id ?? undefined, data: { saved: true, blocks: nodeOut(next as Automation), ...saved, note: "Saved to the draft. Publish with automation_publish." } };
  });

  defineTool(server, ctx, "automation_add_block", {
    ...base, risk: "write", title: "Add a block",
    description: "Add one block to the draft, with its settings (merged over the defaults from automation_blocks). Give after {block_id, output} to connect it from an existing block's output (replacing what that output pointed to, which then follows the new block's first output).",
    inputSchema: z.object({
      automation_id: id("Automation"), type: z.enum(BLOCK_TYPES as [BlockType, ...BlockType[]]), label: z.string().trim().max(80).optional(),
      config: z.record(z.string(), z.unknown()).optional(), after: z.object({ block_id: blockId, output: z.string().max(40).default("next") }).optional(),
    }),
  }, async ({ automation_id, type, label, config, after }) => {
    const a = await loadAutomation(ctx, automation_id);
    const { automation, block } = edit(() => addBlock(draftOf(a), type, { label, config, after: after && { blockId: after.block_id, output: after.output } }));
    const saved = await saveDraft(ctx, a.id, a.draft_rev, automation);
    return { targetId: a.id, workspaceId: a.workspace_id ?? undefined, data: { added: block.id, outputs: outputsOf(block), ...saved } };
  });

  defineTool(server, ctx, "automation_update_block", {
    ...base, risk: "write", title: "Change a block",
    description: "Change one block in the draft: its label and/or settings (config is merged into the current settings; set a key to null to reset it to its default).",
    inputSchema: z.object({ automation_id: id("Automation"), block_id: blockId, label: z.string().trim().max(80).optional(), config: z.record(z.string(), z.unknown()).optional() }),
  }, async ({ automation_id, block_id, label, config }) => {
    const a = await loadAutomation(ctx, automation_id);
    const { automation, block } = edit(() => updateBlock(draftOf(a), block_id, label, config));
    const saved = await saveDraft(ctx, a.id, a.draft_rev, automation);
    return { targetId: a.id, workspaceId: a.workspace_id ?? undefined, data: { updated: block_id, outputs: outputsOf(block), ...saved } };
  });

  defineTool(server, ctx, "automation_connect", {
    ...base, risk: "write", title: "Connect blocks",
    description: "Point one block's output at another block (to_block), or disconnect it (to_block omitted). Outputs are listed per block in automation_get.",
    inputSchema: z.object({ automation_id: id("Automation"), from_block: blockId, output: z.string().max(40).default("next"), to_block: blockId.optional() }),
  }, async ({ automation_id, from_block, output, to_block }) => {
    const a = await loadAutomation(ctx, automation_id);
    const automation = edit(() => connectBlocks(draftOf(a), from_block, output, to_block));
    const saved = await saveDraft(ctx, a.id, a.draft_rev, automation);
    return { targetId: a.id, workspaceId: a.workspace_id ?? undefined, data: { [from_block]: automation.nodes.find((n) => n.id === from_block)?.next ?? {}, ...saved } };
  });

  defineTool(server, ctx, "automation_delete_block", {
    ...base, risk: "write", title: "Remove a block",
    description: "Remove a block from the draft. Outputs that pointed at it are disconnected. (The live version is unchanged until you publish.)",
    inputSchema: z.object({ automation_id: id("Automation"), block_id: blockId }),
  }, async ({ automation_id, block_id }) => {
    const a = await loadAutomation(ctx, automation_id);
    const saved = await saveDraft(ctx, a.id, a.draft_rev, edit(() => removeBlock(draftOf(a), block_id)));
    return { targetId: a.id, workspaceId: a.workspace_id ?? undefined, data: { removed: block_id, ...saved } };
  });

  defineTool(server, ctx, "automation_validate", {
    ...base, risk: "read", title: "Check an automation",
    description: "Check an automation's draft (automation_id) or a JSON definition before saving it: errors (which block publishing), warnings, and blocks that aren't running yet.",
    inputSchema: z.object({ automation_id: id("Automation").optional(), definition: z.record(z.string(), z.unknown()).optional() }),
  }, async ({ automation_id, definition }) => {
    if (!automation_id === !definition) throw new ToolError("Give automation_id or definition (one of them).");
    const a = automation_id ? await loadAutomation(ctx, automation_id) : null;
    const draft = a ? a.draft : { schema: AUTOMATION_SCHEMA, name: "Check", ...definition };
    const { automation, issues } = validateAutomation(draft);
    return {
      targetId: a?.id,
      data: { valid: Boolean(automation), issues: issueText(issues), soon: automation ? [...new Set(automation.nodes.map((n) => notRunning(n)).filter(Boolean))] : [], can_publish: automation ? !publishProblem(draft, a?.workspace_id ?? "ws") : false },
    };
  });

  // ---- High risk (preview, then confirm_action) ----

  defineTool(server, ctx, "automation_publish", {
    ...base, risk: "high", previewOnly: true, title: "Publish an automation",
    description: "Make the draft the live version: its triggers start enrolling people and it sends real texts, emails and calls. Returns a preview and confirmation_id; only after a clear yes call confirm_action.",
    inputSchema: z.object({ automation_id: id("Automation"), note: z.string().trim().max(300).optional() }),
  }, async ({ automation_id, note }) => {
    const a = await loadAutomation(ctx, automation_id);
    const problem = publishProblem(a.draft, a.workspace_id);
    if (problem) throw new ToolError(problem);
    const draft = draftOf(a);
    const { issues } = validateAutomation(draft);
    const triggers = draft.nodes.filter((n) => isTrigger(n.type)).map((n) => BLOCKS[n.type].label);
    const sends = [...new Set(draft.nodes.filter((n) => ["email", "sms", "voice"].includes(BLOCKS[n.type].channel)).map((n) => BLOCKS[n.type].label))];
    return prepare(ctx, "automation_publish", { automation_id, note: note ?? "" },
      `Publish "${a.name}" (starts on: ${triggers.join(", ") || "nothing"})`,
      { blocks: draft.nodes.length, triggers, sends, warnings: issueText(issues), live_now: a.status === "live", link: link(a.id) });
  });

  for (const [tool, status, title, what] of [
    ["automation_pause", "paused", "Pause an automation", "Nobody new enters, and nobody already in it moves on until it's resumed."],
    ["automation_resume", "live", "Resume an automation", "It starts enrolling people and moving them on again (the published version)."],
  ] as const) {
    defineTool(server, ctx, tool, {
      ...base, risk: "high", previewOnly: true, title,
      description: `${what} Returns a preview and confirmation_id; only after a clear yes call confirm_action.`,
      inputSchema: z.object({ automation_id: id("Automation") }),
    }, async ({ automation_id }) => {
      const a = await loadAutomation(ctx, automation_id);
      if (status === "live" && !a.published_version_id) throw new ToolError("Publish it first (automation_publish).");
      const { count } = await ctx.supabase.from("automation_enrollments").select("id", { count: "exact", head: true }).eq("automation_id", a.id).eq("status", "active");
      const effect = !callKind(draftOf(a).nodes) ? what : status === "paused"
        ? "It's a phone call automation: its lines answer with their usual screening and AI Voice Agents using it stop calling until it's resumed. Calls already going finish."
        : "It's a phone call automation: its lines and AI Voice Agents use its published version again.";
      return prepare(ctx, "automation_status", { automation_id, status }, `${status === "live" ? "Resume" : "Pause"} "${a.name}"`, { people_in_it: count ?? 0, effect });
    });
  }

  defineTool(server, ctx, "automation_enroll", {
    ...base, risk: "high", previewOnly: true, title: "Add people to an automation",
    description: "Start contacts on a live automation from its \"Added by hand\" trigger (they'll get its texts, emails and calls). Up to 500. Returns a preview with who; only after a clear yes call confirm_action.",
    inputSchema: z.object({ automation_id: id("Automation"), contact_ids: z.array(z.uuid()).min(1).max(500) }),
  }, async ({ automation_id, contact_ids }) => {
    const a = await loadAutomation(ctx, automation_id);
    if (a.status !== "live") throw new ToolError("Publish it (and keep it live) before adding people.");
    const ids = [...new Set(contact_ids)];
    const { data: people } = await ctx.supabase.from("crm_contacts").select("id, first_name, last_name, phone, email").eq("workspace_id", a.workspace_id ?? "").in("id", ids);
    if (!people?.length) throw new ToolError("None of those contacts are in this automation's workspace.");
    return prepare(ctx, "automation_enroll", { automation_id, contact_ids: people.map((p) => p.id) },
      `Add ${people.length} ${people.length === 1 ? "person" : "people"} to "${a.name}"`,
      { people: people.slice(0, 25).map((p) => [p.first_name, p.last_name].filter(Boolean).join(" ") || p.phone || p.email), more: Math.max(0, people.length - 25), not_found: ids.length - people.length });
  });

  defineTool(server, ctx, "automation_test", {
    ...base, risk: "high", previewOnly: true, title: "Test an automation",
    description: "Run the draft once right now, as you: waits are skipped, its texts and emails go only to you (your Notifications phone and your email), AI calls and CRM changes are described, not made. contact_id fills merge fields from a real contact (still sending only to you). Returns a preview; only after a clear yes call confirm_action.",
    inputSchema: z.object({ automation_id: id("Automation"), contact_id: z.uuid().optional() }),
  }, async ({ automation_id, contact_id }) => {
    const a = await loadAutomation(ctx, automation_id);
    const { automation, issues } = validateAutomation(a.draft);
    if (!automation || issues.some((i) => i.level === "error")) throw new ToolError(`Fix these first: ${issueText(issues.filter((i) => i.level === "error")).slice(0, 5).join("; ")}`);
    const messages = automation.nodes.filter((n) => ["send_email", "send_sms", "email_team", "sms_team", "ai_write", "video_meeting"].includes(n.type)).length;
    return prepare(ctx, "automation_test", { automation_id, contact_id: contact_id ?? null },
      `Test "${a.name}" now, sending its ${messages} message block(s) only to you`, { to: ctx.user.email, contact: contact_id ?? "you" });
  });

  defineTool(server, ctx, "automation_approval_decide", {
    ...base, risk: "high", previewOnly: true, title: "Approve or decline",
    description: "Decide an approval from automation_approvals. For an AI-written message, approving sends it (optionally with your edited body/subject). Returns a preview; only after the person's clear yes call confirm_action.",
    inputSchema: z.object({ approval_id: id("Approval"), approve: z.boolean(), body: z.string().trim().max(20000).optional(), subject: z.string().trim().max(300).optional() }),
  }, async ({ approval_id, approve, body, subject }) => {
    const { data: ap, error } = await ctx.supabase.from("automation_approvals").select("id, status, message, draft, automation:automations(name)").eq("id", approval_id).maybeSingle();
    check(error);
    const row = found(ap, "Approval");
    if (row.status !== "pending") throw new ToolError(`It's already ${row.status}.`);
    const draft = row.draft as { via?: string; body?: string; subject?: string } | null;
    return prepare(ctx, "automation_approval_decide", { approval_id, approve, body: body ?? null, subject: subject ?? null },
      `${approve ? (draft ? "Approve and send" : "Approve") : "Decline"}: ${row.message}`,
      { automation: (row.automation as unknown as { name: string } | null)?.name, message: draft ? { via: draft.via, subject: subject ?? draft.subject, body: body ?? draft.body } : null });
  });
}
