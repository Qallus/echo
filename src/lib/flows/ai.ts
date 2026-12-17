"use server";

import { generateText } from "ai";
import { logUsage, reportKeyFailure, resolveCandidates, type ModelChoice, type Resolved } from "@/lib/ai/providers";
import { getAiSettings } from "@/lib/ai/settings";
import { requireUser } from "@/lib/data";
import { createClient } from "@/lib/supabase/server";
import { DEFAULT_CONFIG, layoutFlow } from "./blocks";
import { BLOCKS, BLOCK_TYPES, FLOW_SCHEMA, blockFits, flowKind, flowSchema, validateFlow, type Flow, type FlowKind, type Issue } from "./schema";

// Build with AI: turns a plain-English description (or a change request) into
// a call tree. The model writes the JSON; it's checked with the same schema
// and validator as the builder, positions are laid out, and the person sees a
// preview before anything is applied.

// Start automation needs one of the person's automations picked, so it's added by hand.
const spec = (kind: FlowKind) => BLOCK_TYPES.filter((t) => blockFits(t, kind) && t !== "automation").map((t) => {
  const outs = [...BLOCKS[t].outs];
  const dyn = t === "gather" ? " plus one output per option (options[].out)" : t === "split" ? " plus one output per rule (rules[].out)" : t === "ai" ? " plus one output per intent (intents[].out)" : "";
  return `- "${t}" (${BLOCKS[t].label}): config like ${JSON.stringify(DEFAULT_CONFIG[t])}. Outputs: ${outs.length ? outs.join(", ") : "none"}${dyn}.`;
}).join("\n");

const INBOUND = `You design phone call trees (IVRs) for Redial. Reply with ONLY one JSON object, no prose, in this format:
{"schema":${FLOW_SCHEMA},"name":"...","settings":{"timezone":"America/Phoenix","recording":"off","onUnconnected":"ai_or_voicemail"},"start":"incoming","nodes":[{"id":"incoming","type":"trigger.call","label":"Incoming call","pos":[0,0],"config":{},"next":{"next":"<id>"}}, ...]}

Rules:
- Node ids are lowercase letters, digits and underscores, start with a letter, unique, at most 40 characters.
- Exactly one "trigger.call" node, and "start" is its id. Nothing may connect back to it.
- "next" maps an output name to the id of the block it goes to. Only use outputs the block has.
- Prompts are {"text":"..."} (read aloud) or {"audioId":"<uuid>"} for a recording the person already has; use text unless a recording id is given.
- Connect targets are {"number":"+1XXXXXXXXXX"}, {"extensionId":"<uuid>"} or {"directoryId":"<uuid>"}. Use only numbers and ids the person gave; if they didn't give one, leave targets empty so they can fill it in.
- Gather options: each has a unique "out" id, an optional single-character "key" (0-9, *, #) and optional "speech" words.
- Keep wording short and natural for a phone call. Don't invent business hours, prices or phone numbers.
- When changing an existing call tree, keep the ids of blocks you don't change.

Block types:
${spec("inbound")}`;

// Outbound trees: what the AI says when it calls people in an Outbound campaign.
const OUTBOUND = `You design outbound AI call scripts for Redial: the AI assistant calls people in a campaign. Reply with ONLY one JSON object, no prose, in this format:
{"schema":${FLOW_SCHEMA},"name":"...","settings":{"timezone":"America/Phoenix","recording":"all","onUnconnected":"goodbye"},"start":"answered","nodes":[{"id":"answered","type":"trigger.outbound","label":"Call answered","pos":[0,0],"config":{},"next":{"answered":"disclosure","voicemail":"<id>"}}, ...]}

Rules:
- Node ids are lowercase letters, digits and underscores, start with a letter, unique, at most 40 characters.
- Exactly one "trigger.outbound" node, and "start" is its id. Nothing may connect back to it.
- Its "answered" output must go straight to a "disclosure" block that says it is an AI assistant, who it calls for, and how to stop these calls (e.g. "If you'd rather not get these calls, just say so."). Keep the disclosure the person already has unless they ask to change it, and never remove those two parts.
- Its "voicemail" output is for answering machines: set an outcome of "voicemail", then a "leave_voicemail" block whose message says it's from an AI assistant.
- End each path with an "outcome" block, then a "hangup" block.
- Use {{contact.first_name}}, {{contact.name}}, {{contact.company}}, {{campaign.assistant}}, {{campaign.business}}, {{campaign.callback_number}} and {{campaign.appointment}} for details; don't invent names, prices, dates or phone numbers.
- "next" maps an output name to the id of the block it goes to. Only use outputs the block has.
- Keep wording short, friendly and natural for a phone call. Never pressure people.
- When changing an existing script, keep the ids of blocks you don't change.

Block types:
${spec("outbound")}`;

export type AiResult = { flow?: Flow; issues?: Issue[]; error?: string; model?: string };

function extractJson(text: string): unknown {
  const start = text.indexOf("{");
  const end = text.lastIndexOf("}");
  if (start < 0 || end <= start) return null;
  try { return JSON.parse(text.slice(start, end + 1)); } catch { return null; }
}

export async function buildFlowWithAi(request: string, current: unknown): Promise<AiResult> {
  await requireUser();
  const ask = request.trim().slice(0, 2000);
  if (ask.length < 5) return { error: "Describe what callers should hear and where calls should go." };
  const now = flowSchema.safeParse(current);
  const supabase = await createClient();
  const settings = await getAiSettings(supabase);
  const order = (settings.summaryOrder as ModelChoice[]).filter((m, i, a) => !!m && a.indexOf(m) === i);
  const attempts: Resolved[] = [];
  for (const choice of order) attempts.push(...(await resolveCandidates(supabase, choice, { settings })));
  if (!attempts.length) return { error: "AI isn't set up for your account yet." };

  const kind = now.success ? flowKind(now.data) : "inbound";
  const prompt = now.success
    ? `Here is the current call tree:\n${JSON.stringify({ ...now.data, nodes: now.data.nodes.map((n) => ({ ...n, pos: undefined })) })}\n\nChange it as follows: ${ask}`
    : `Create a call tree: ${ask}`;
  for (const [i, picked] of attempts.entries()) {
    const started = Date.now();
    try {
      const { text, usage } = await generateText({ model: picked.model, system: kind === "outbound" ? OUTBOUND : INBOUND, prompt, maxOutputTokens: 6000 });
      void logUsage(supabase, { feature: "chat", resolved: picked, fallback: i > 0, settings, inputTokens: usage.inputTokens, outputTokens: usage.outputTokens, latencyMs: Date.now() - started });
      const raw = extractJson(text) as Record<string, unknown> | null;
      if (!raw) continue;
      const parsed = flowSchema.safeParse({ ...raw, schema: FLOW_SCHEMA, name: raw.name || (now.success ? now.data.name : "New call tree") });
      if (!parsed.success || flowKind(parsed.data) !== kind) continue;
      const flow = layoutFlow(parsed.data, now.success ? now.data : null);
      return { flow, issues: validateFlow(flow).issues, model: picked.label };
    } catch (e) {
      if (picked.keyId) await reportKeyFailure(supabase, picked.keyId, e);
      console.error("[call tree ai]", e instanceof Error ? e.message : e);
    }
  }
  return { error: "The AI couldn't build a valid call tree from that. Try describing it a little differently." };
}
