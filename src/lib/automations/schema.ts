import { z } from "zod";
import { BLOCKS, BLOCK_TYPES, forStaff, isTrigger, lowerLabel, type BlockType, type Field } from "./blocks.ts";
import { callConfigSchema, callDefaultConfig, callIssues, callKind, callOutLabel, callOutputs, isCallType } from "./call-blocks.ts";

// The automation document (what the canvas edits and the JSON tab shows) and
// its checks. Blocks connect through `next` (output name -> block id); every
// trigger block is a way in. Pure, so it's unit-tested (schema.test.ts).

export const AUTOMATION_SCHEMA = 1;
export const MAX_BLOCKS = 200;

const id = z.string().regex(/^[a-z][a-z0-9_]{0,39}$/, "Block ids are lowercase letters, digits and _.");
const outId = z.string().regex(/^[a-z][a-z0-9_]{0,39}$/i, "Output ids are letters, digits and _.");
const hhmm = z.string().regex(/^([01]\d|2[0-3]):[0-5]\d$/, "Use a 24-hour time like 09:00.");

export const RULE_FIELDS = [
  ["contact.tags", "Tags"], ["contact.lead_status", "Lead status"], ["contact.role", "Contact type"], ["contact.email", "Email"],
  ["contact.phone", "Phone"], ["contact.state", "State"], ["contact.source", "Source"], ["deal.stage", "Deal stage"], ["deal.amount", "Deal amount"],
  ["reply.text", "Their last reply"], ["var", "A saved value"],
] as const;
export const RULE_OPS = [
  ["is", "is"], ["is_not", "is not"], ["contains", "contains"], ["not_contains", "doesn't contain"], ["gt", "is more than"], ["lt", "is less than"],
  ["is_set", "is set"], ["is_empty", "is empty"],
] as const;
const ruleField = z.enum(RULE_FIELDS.map(([v]) => v) as [string, ...string[]]);
const ruleOp = z.enum(RULE_OPS.map(([v]) => v) as [string, ...string[]]);

const ITEMS = {
  rule: z.object({ out: outId, label: z.string().max(60).default(""), field: ruleField, name: z.string().max(40).default(""), op: ruleOp, value: z.string().max(200).default("") }),
  branch: z.object({ out: outId, label: z.string().max(60).default(""), percent: z.number().int().min(1).max(100) }),
  intent: z.object({ out: outId, label: z.string().min(1, "Name each path.").max(60), hint: z.string().max(300).default("") }),
};
export type Rule = z.infer<typeof ITEMS.rule>;
export type Branch = z.infer<typeof ITEMS.branch>;
export type Intent = z.infer<typeof ITEMS.intent>;

function fieldSchema(f: Field): z.ZodType {
  switch (f.kind) {
    case "text": {
      let s = z.string().max(f.max ?? 2000);
      if (f.required) s = s.min(1, `Fill in ${lowerLabel(f.label.replace(/ \(.*\)$/, ""))}.`);
      if (/^(time|from|to)$/.test(f.key)) return hhmm.default(f.default ?? "09:00");
      return s.default(f.default ?? "");
    }
    case "number": return z.number().min(f.min).max(f.max).default(f.default);
    case "select": return z.enum(f.options.map(([v]) => v) as [string, ...string[]]).default(f.default);
    case "toggle": return z.boolean().default(f.default);
    case "pick": return f.required ? z.string().min(1, `Choose ${lowerLabel(f.label)}.`) : z.string().default("");
    case "tags": return z.array(z.string().min(1).max(40)).max(f.max ?? 20).default([]);
    case "list": return z.array(ITEMS[f.item]).min(f.min, `Add at least ${f.min}.`).max(f.max);
  }
}

// Phone call blocks are checked with Call Tree's own settings schemas.
const configSchemas = new Map<BlockType, z.ZodType>(BLOCK_TYPES.map((t) => [t, isCallType(t) ? callConfigSchema(t) : z.object(Object.fromEntries(BLOCKS[t].fields.map((f) => [f.key, fieldSchema(f)])))]));
export const configSchema = (t: BlockType) => configSchemas.get(t)!;

/** A new block's settings: every field's default (lists get starter rows). */
export function defaultConfig(t: BlockType): Record<string, unknown> {
  if (isCallType(t)) return callDefaultConfig(t);
  const out: Record<string, unknown> = {};
  for (const f of BLOCKS[t].fields) {
    if (f.kind === "list") {
      out[f.key] = f.item === "rule" ? [{ out: "match", label: "", field: "contact.tags", name: "", op: "contains", value: "" }]
        : f.item === "branch" ? [{ out: "a", label: "A", percent: 50 }, { out: "b", label: "B", percent: 50 }]
        : [{ out: "interested", label: "Interested", hint: "" }, { out: "not_now", label: "Not now", hint: "" }];
    } else if (f.kind === "pick") out[f.key] = "";
    else if (f.kind === "tags") out[f.key] = [];
    else out[f.key] = f.default ?? (f.kind === "text" ? "" : undefined);
  }
  return out;
}

const node = z.object({
  id,
  type: z.enum(BLOCK_TYPES as [BlockType, ...BlockType[]]),
  label: z.string().max(80).default(""),
  pos: z.tuple([z.number().finite(), z.number().finite()]).default([0, 0]),
  config: z.record(z.string(), z.unknown()).default({}),
  next: z.record(z.string(), id).default({}),
});

export const settingsSchema = z.object({
  description: z.string().max(500).default(""),
  timezone: z.string().max(60).default("America/Phoenix"),
  // No marketing texts or calls between these times in the contact's own time zone.
  quietFrom: hhmm.default("21:00"),
  quietTo: hhmm.default("08:00"),
  // Can the same person go through it again?
  reentry: z.enum(["once", "after_days", "always"]).default("once"),
  reentryDays: z.number().int().min(1).max(365).default(30),
  // Most texts and emails one person gets from all automations in a day.
  dailyCap: z.number().int().min(1).max(20).default(3),
  fromName: z.string().max(80).default(""),
  // Phone call automations: Call Tree's own settings (recording, the AI voice,
  // where unconnected outputs go). Checked by Call Tree when it runs.
  call: z.record(z.string(), z.unknown()).optional(),
});
export type Settings = z.infer<typeof settingsSchema>;

export const automationSchema = z.object({
  schema: z.literal(AUTOMATION_SCHEMA),
  name: z.string().min(1).max(80),
  settings: settingsSchema.default(settingsSchema.parse({})),
  nodes: z.array(node).min(1).max(MAX_BLOCKS),
});
export type Automation = z.infer<typeof automationSchema>;
export type AutoNode = Automation["nodes"][number];

/** A block's outputs: one per rule, branch or path, then its fixed ones. */
export function outputsOf(n: Pick<AutoNode, "type" | "config">): string[] {
  if (isCallType(n.type)) return callOutputs(n);
  const list = BLOCKS[n.type].fields.find((f) => f.kind === "list");
  const raw = list ? n.config[list.key] : undefined;
  const rows = Array.isArray(raw) ? (raw as { out?: unknown }[]) : [];
  return [...rows.map((r) => (typeof r?.out === "string" ? r.out : "")).filter(Boolean), ...BLOCKS[n.type].outs.map(([o]) => o)];
}

/** The label for one output of a block. */
export function outLabel(n: Pick<AutoNode, "type" | "config">, out: string): string {
  if (isCallType(n.type)) return callOutLabel(n, out);
  const list = BLOCKS[n.type].fields.find((f) => f.kind === "list");
  const row = list ? ((n.config[list.key] as { out: string; label?: string; field?: string; op?: string; value?: string; percent?: number }[] | undefined) ?? []).find((r) => r.out === out) : undefined;
  if (row) {
    if (row.label) return row.percent ? `${row.label} · ${row.percent}%` : row.label;
    if (row.field) return `${RULE_FIELDS.find(([v]) => v === row.field)?.[1] ?? row.field} ${RULE_OPS.find(([v]) => v === row.op)?.[1] ?? row.op} ${row.value ?? ""}`.trim();
    return out;
  }
  return BLOCKS[n.type].outs.find(([o]) => o === out)?.[1] ?? out;
}

// Blocks that wait, so a loop through one of them can't spin forever.
const PAUSES = new Set<BlockType>(["wait", "wait_until", "wait_for", "approval", "ai_call", "trigger.manual"]);

export type Issue = { level: "error" | "warning"; node?: string; message: string };
export type Scope = "workspace" | "staff";

const name = (n: AutoNode) => n.label || BLOCKS[n.type].label;

/** Checks an automation. Errors block publishing; warnings don't. */
export function validateAutomation(input: unknown, scope: Scope = "workspace"): { automation: Automation | null; issues: Issue[] } {
  const parsed = automationSchema.safeParse(input);
  if (!parsed.success) {
    return { automation: null, issues: parsed.error.issues.slice(0, 20).map((i) => ({ level: "error" as const, message: `${i.path.join(".") || "automation"}: ${i.message}` })) };
  }
  const a = parsed.data;
  if (callKind(a.nodes)) return { automation: a, issues: phoneIssues(a, scope) };
  const issues: Issue[] = [];
  const byId = new Map<string, AutoNode>();
  for (const n of a.nodes) {
    if (byId.has(n.id)) issues.push({ level: "error", node: n.id, message: `Two blocks share the id "${n.id}".` });
    byId.set(n.id, n);
  }
  const triggers = a.nodes.filter((n) => isTrigger(n.type));
  if (!triggers.length) issues.push({ level: "error", message: "Add a trigger: it decides who enters the automation." });

  for (const n of a.nodes) {
    if (BLOCKS[n.type].admin && scope !== "staff") issues.push({ level: "error", node: n.id, message: `${name(n)} is only for Redial staff automations.` });
    if (isCallType(n.type)) issues.push({ level: "error", node: n.id, message: `${name(n)} only works in a phone call automation (one that starts with Incoming call or Outbound call answered).` });
    else if (scope === "staff" && !forStaff(n.type)) issues.push({ level: "error", node: n.id, message: `${name(n)} isn't available in Admin automations yet.` });
    // Settings left out (JSON, AI) take the block's defaults, so the messages
    // say what to fill in rather than how the JSON is shaped.
    const merged = { ...defaultConfig(n.type), ...n.config };
    const cfg = configSchema(n.type).safeParse(merged);
    if (!cfg.success) for (const i of cfg.error.issues.slice(0, 3)) issues.push({ level: "error", node: n.id, message: `${name(n)}: ${i.message}` });
    const c = (cfg.success ? cfg.data : merged) as Record<string, unknown>;
    const outs = outputsOf({ ...n, config: c });
    // Links are checked even when the settings have problems.
    for (const [out, to] of Object.entries(n.next)) {
      if (!outs.includes(out)) issues.push({ level: "error", node: n.id, message: `${name(n)}: "${out}" isn't one of its outputs.` });
      else if (!byId.has(to)) issues.push({ level: "error", node: n.id, message: `${name(n)}: "${out}" goes to a block that doesn't exist.` });
      else if (isTrigger(byId.get(to)!.type)) issues.push({ level: "error", node: n.id, message: `${name(n)}: can't connect into a trigger.` });
    }
    if (!cfg.success) continue;
    if (new Set(outs).size !== outs.length) issues.push({ level: "error", node: n.id, message: `${name(n)}: two paths have the same id.` });
    if (n.type === "ab") {
      const total = (c.branches as Branch[]).reduce((s, b) => s + b.percent, 0);
      if (total !== 100) issues.push({ level: "error", node: n.id, message: `${name(n)}: the branches add up to ${total}%, not 100%.` });
    }
    if (n.type === "send_email" && !c.templateId && !(String(c.subject ?? "").trim() && String(c.body ?? "").trim())) {
      issues.push({ level: "error", node: n.id, message: `${name(n)}: choose a template, or write a subject and message.` });
    }
    if (n.type === "assign_owner" && c.mode === "person" && !c.userId) issues.push({ level: "error", node: n.id, message: `${name(n)}: choose the person.` });
    // The main path (first output) left open means people stop there.
    if (outs.length && !n.next[outs[0]]) issues.push({ level: "warning", node: n.id, message: `${name(n)}: "${outLabel({ ...n, config: c }, outs[0])}" isn't connected (the automation ends there).` });
  }

  // Blocks no trigger leads to.
  const seen = new Set(triggers.map((t) => t.id));
  const queue = [...seen];
  while (queue.length) {
    for (const to of Object.values(byId.get(queue.shift()!)?.next ?? {})) if (byId.has(to) && !seen.has(to)) { seen.add(to); queue.push(to); }
  }
  for (const n of a.nodes) if (!seen.has(n.id)) issues.push({ level: "warning", node: n.id, message: `${name(n)} can't be reached from a trigger.` });

  // A loop with no waiting block in it would run without end.
  const state = new Map<string, 1 | 2>();
  const visit = (nid: string, path: string[]): string[] | null => {
    state.set(nid, 1);
    for (const to of Object.values(byId.get(nid)!.next)) {
      const t = byId.get(to);
      if (!t || PAUSES.has(t.type)) continue;
      if (state.get(to) === 1) return [...path, to];
      if (!state.has(to)) { const found = visit(to, [...path, to]); if (found) return found; }
    }
    state.set(nid, 2);
    return null;
  };
  for (const n of a.nodes) {
    if (PAUSES.has(n.type) || state.has(n.id)) continue;
    const loop = visit(n.id, [n.id]);
    if (loop) { issues.push({ level: "error", node: n.id, message: `These blocks loop without a Wait: ${loop.join(" → ")}.` }); break; }
  }
  return { automation: a, issues };
}

/**
 * A phone call automation runs while the caller is on the line, block by
 * block, so it's made only of phone call blocks and checked by Call Tree's rules.
 */
function phoneIssues(a: Automation, scope: Scope): Issue[] {
  const issues: Issue[] = [];
  if (scope === "staff") issues.push({ level: "error", message: "Phone call automations answer a Redial line, so they aren't available in Admin yet." });
  for (const n of a.nodes) {
    if (!isCallType(n.type)) issues.push({ level: "error", node: n.id, message: `${name(n)} can't be used in a phone call automation. Use the Phone call blocks; to follow up after the call, start another automation with the Start automation block.` });
  }
  if (a.nodes.filter((n) => isTrigger(n.type)).length > 1) issues.push({ level: "error", message: "A phone call automation can have only one trigger." });
  if (issues.length) return issues;
  return callIssues(a);
}

export const canPublish = (issues: Issue[]) => !issues.some((i) => i.level === "error");
