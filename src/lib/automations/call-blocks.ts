import {
  BLOCKS as FLOW_BLOCKS, BLOCK_TYPES as FLOW_TYPES, FLOW_SCHEMA, outputsOf as flowOutputs, validateFlow,
  type BlockType as FlowType, type Issue as FlowIssue,
} from "../flows/schema.ts";
import { DEFAULT_CONFIG, DESCRIPTIONS } from "../flows/blocks.ts";

// Phone call automations (step 8a of docs/AUTOMATIONS_CANVAS_PLAN.md): the
// Call Tree blocks (phone menus, AI receptionist and AI voice agent steps,
// outbound scripts) in the automations builder. An automation that starts
// with "Incoming call" or "Outbound call answered" is made only of these; it
// maps one to one onto a Call Tree flow, which the existing call runner runs.
// Settings, checks and forms are Call Tree's own. Pure (no "@/" imports).

type NonTrigger = Exclude<FlowType, "trigger.call" | "trigger.outbound">;
export type CallType = "trigger.incoming_call" | "trigger.outbound_answered" | `call.${NonTrigger}`;

const TRIGGER_OF = { "trigger.incoming_call": "trigger.call", "trigger.outbound_answered": "trigger.outbound" } as const satisfies Record<string, FlowType>;

/** The Call Tree block behind a phone call block, or null for any other block. */
export function flowTypeOf(t: string): FlowType | null {
  if (t in TRIGGER_OF) return TRIGGER_OF[t as keyof typeof TRIGGER_OF];
  const rest = t.startsWith("call.") ? t.slice(5) : "";
  return (FLOW_TYPES as string[]).includes(rest) && !rest.startsWith("trigger.") ? (rest as FlowType) : null;
}
export const callTypeOf = (f: FlowType): CallType =>
  f === "trigger.call" ? "trigger.incoming_call" : f === "trigger.outbound" ? "trigger.outbound_answered" : (`call.${f}` as CallType);
export const isCallType = (t: string) => flowTypeOf(t) !== null;

/** "noInput" -> "No input". */
export const prettyOut = (o: string) => {
  const words = o.replace(/_/g, " ").replace(/([a-z])([A-Z])/g, "$1 $2").toLowerCase();
  return words.charAt(0).toUpperCase() + words.slice(1);
};

export type CallBlockDef = {
  label: string; channel: "call" | "trigger"; icon: string; description: string;
  outs: readonly (readonly [string, string])[]; fields: readonly never[]; phase: number;
  /** The Call Tree block (and settings form) this is. */
  callForm: FlowType;
};

export const CALL_BLOCKS = Object.fromEntries(FLOW_TYPES.map((f) => {
  const trigger = f.startsWith("trigger.");
  const def: CallBlockDef = {
    label: f === "trigger.call" ? "Incoming call" : f === "trigger.outbound" ? "Outbound call answered" : FLOW_BLOCKS[f].label,
    channel: trigger ? "trigger" : "call", icon: FLOW_BLOCKS[f].icon,
    description: trigger ? `${DESCRIPTIONS[f]}: makes this a phone call automation (phone menu and AI voice blocks)` : DESCRIPTIONS[f],
    outs: FLOW_BLOCKS[f].outs.map((o) => [o, prettyOut(o)] as const), fields: [], phase: 8, callForm: f,
  };
  return [callTypeOf(f), def];
})) as Record<CallType, CallBlockDef>;

/** A phone call block's starting settings (Call Tree's). */
export const callDefaultConfig = (t: string): Record<string, unknown> => structuredClone(DEFAULT_CONFIG[flowTypeOf(t)!] ?? {});
/** A phone call block's settings check (Call Tree's). */
export const callConfigSchema = (t: string) => FLOW_BLOCKS[flowTypeOf(t)!].config;

/** Its outputs: one per menu option, rule or intent, then the fixed ones. */
export function callOutputs(n: { type: string; config: Record<string, unknown> }): string[] {
  const f = flowTypeOf(n.type);
  return f ? flowOutputs({ id: "x", type: f, label: "", pos: [0, 0], config: n.config, next: {} }) : [];
}

/** The label for one output: "Press 1", a rule, an intent's name, or the fixed output's name. */
export function callOutLabel(n: { type: string; config: Record<string, unknown> }, out: string): string {
  const c = n.config as { options?: { out: string; key?: string; speech?: string[] }[]; rules?: { out: string; variable: string; op: string; value?: string }[]; intents?: { out: string; label: string }[] };
  const opt = c.options?.find((o) => o.out === out);
  if (opt) return [opt.key ? `Press ${opt.key}` : "", opt.speech?.[0] ? `"${opt.speech[0]}"` : ""].filter(Boolean).join(" or ") || prettyOut(out);
  const rule = c.rules?.find((r) => r.out === out);
  if (rule) return `${rule.variable} ${rule.op} ${rule.value ?? ""}`.trim();
  const intent = c.intents?.find((i) => i.out === out);
  return intent ? intent.label : prettyOut(out);
}

/** "inbound" or "outbound" when the automation is a phone call automation, else null. */
export function callKind(nodes: readonly { type: string }[]): "inbound" | "outbound" | null {
  if (nodes.some((n) => n.type === "trigger.incoming_call")) return "inbound";
  if (nodes.some((n) => n.type === "trigger.outbound_answered")) return "outbound";
  return null;
}

type Doc = {
  name: string; settings: { timezone?: string; call?: Record<string, unknown> } & Record<string, unknown>;
  nodes: readonly { id: string; type: string; label: string; pos: [number, number]; config: Record<string, unknown>; next: Record<string, string> }[];
};

/** The Call Tree flow a phone call automation runs as (checked with validateFlow). */
export function toFlow(a: Doc): Record<string, unknown> {
  const start = a.nodes.find((n) => n.type in TRIGGER_OF)?.id ?? "";
  return {
    schema: FLOW_SCHEMA, name: a.name,
    settings: { timezone: a.settings.timezone ?? "America/Phoenix", recording: "off", onUnconnected: "ai_or_voicemail", ...(a.settings.call ?? {}) },
    start,
    nodes: a.nodes.map((n) => ({ id: n.id, type: flowTypeOf(n.type) ?? n.type, label: n.label, pos: n.pos, config: n.config, next: n.next })),
  };
}

type FlowDoc = {
  name: string; settings: { timezone: string } & Record<string, unknown>;
  nodes: readonly { id: string; type: FlowType; label: string; pos: [number, number]; config: Record<string, unknown>; next: Record<string, string> }[];
};

/** A Call Tree flow as a phone call automation (step 8b converts existing trees with this). */
export function fromFlow(f: FlowDoc, description = ""): Doc & { schema: 1 } {
  const { timezone, ...call } = f.settings;
  return {
    schema: 1, name: f.name,
    settings: { description, timezone, call },
    nodes: f.nodes.map((n) => ({ id: n.id, type: callTypeOf(n.type), label: n.label, pos: n.pos, config: n.config, next: n.next })),
  };
}

/** Call Tree's checks on a phone call automation, worded for Automations. */
export function callIssues(a: Doc): FlowIssue[] {
  return validateFlow(toFlow(a)).issues.map((i) => ({ ...i, message: i.message.replace(/call trees?/g, (m) => (m.endsWith("s") ? "phone call automations" : "phone call automation")) }));
}

const clip = (s: string, n = 90) => (s.length > n ? `${s.slice(0, n)}…` : s);

/** The one-line summary under a phone call block on the canvas. */
export function callSummary(t: string, c: Record<string, unknown>): string {
  const f = flowTypeOf(t);
  if (!f) return "";
  const said = (c.prompt as { text?: string; audioId?: string } | undefined);
  const words = said?.text ? `“${clip(said.text)}”` : said?.audioId ? "Plays a recording" : "";
  switch (f) {
    case "say": case "gather": case "hangup": case "voicemail": case "directory": case "callback": return words || DESCRIPTIONS[f];
    case "connect": { const n = (c.targets as unknown[] | undefined)?.length ?? 0; return n ? `Rings ${n} ${n === 1 ? "person or number" : "people or numbers"}` : "Choose who to ring"; }
    case "ai": case "ai_collect": case "ai_transfer": return c.instructions ? clip(String(c.instructions)) : DESCRIPTIONS[f];
    case "ai_book": return `Books ${String(c.what || "an appointment")}`;
    case "disclosure": case "leave_voicemail": return c.text ? `“${clip(String(c.text))}”` : DESCRIPTIONS[f];
    case "outcome": return `Outcome: ${prettyOut(String(c.outcome ?? ""))}`;
    case "retry": return `Call again in ${String(c.hours ?? 24)} hours`;
    case "hours": return `Open hours in ${String(c.tz || "your time zone")}`;
    case "message": return c.to ? `${c.channel === "email" ? "Email" : "Text"} ${String(c.to)}` : DESCRIPTIONS[f];
    default: return DESCRIPTIONS[f];
  }
}
