"use server";

import { generateText } from "ai";
import { logUsage, reportKeyFailure, resolveCandidates, type ModelChoice, type Resolved } from "@/lib/ai/providers";
import { getAiSettings } from "@/lib/ai/settings";
import { createClient } from "@/lib/supabase/server";
import { automationsAccess } from "./data";
import { layout } from "./build";
import { catalogText } from "./catalog";
import { AUTOMATION_SCHEMA, automationSchema, validateAutomation, type Automation, type Issue } from "./schema";

// Build with AI: a plain-English request becomes an automation (or a change
// to one). The model writes JSON; it's checked with the builder's own schema
// and checks, laid out, and shown as a preview before anything is applied.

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
- Write short, warm, plain messages. Use merge fields like {{contact.first_name}}, {{business.name}}, {{owner.name}}, {{booking_link}}, {{booking.when}}. Never invent prices, dates, phone numbers or links.
- Marketing texts must stay respectful: no pressure, one clear ask.
- When changing an existing automation, keep the ids of blocks you don't change.

Block types (config keys and allowed values):
`;

export type AiResult = { automation?: Automation; issues?: Issue[]; error?: string; model?: string };

function extractJson(text: string): unknown {
  const start = text.indexOf("{");
  const end = text.lastIndexOf("}");
  if (start < 0 || end <= start) return null;
  try { return JSON.parse(text.slice(start, end + 1)); } catch { return null; }
}

export async function buildAutomationWithAi(request: string, current: unknown): Promise<AiResult> {
  await automationsAccess();
  const ask = request.trim().slice(0, 3000);
  if (ask.length < 5) return { error: "Describe who it's for and what should happen." };
  const now = automationSchema.safeParse(current);
  const supabase = await createClient();
  const settings = await getAiSettings(supabase);
  const order = (settings.summaryOrder as ModelChoice[]).filter((m, i, a) => !!m && a.indexOf(m) === i);
  const attempts: Resolved[] = [];
  for (const choice of order) attempts.push(...(await resolveCandidates(supabase, choice, { settings })));
  if (!attempts.length) return { error: "AI isn't set up for your account yet." };

  const prompt = now.success && now.data.nodes.length > 1
    ? `Here is the current automation:\n${JSON.stringify({ ...now.data, nodes: now.data.nodes.map((n) => ({ ...n, pos: undefined })) })}\n\nChange it as follows: ${ask}`
    : `Create an automation: ${ask}`;
  for (const [i, picked] of attempts.entries()) {
    const started = Date.now();
    try {
      const { text, usage } = await generateText({ model: picked.model, system: SYSTEM + catalogText("workspace"), prompt, maxOutputTokens: 8000 });
      void logUsage(supabase, { feature: "chat", resolved: picked, fallback: i > 0, settings, inputTokens: usage.inputTokens, outputTokens: usage.outputTokens, latencyMs: Date.now() - started });
      const raw = extractJson(text) as Record<string, unknown> | null;
      if (!raw) continue;
      const parsed = automationSchema.safeParse({ ...raw, schema: AUTOMATION_SCHEMA, name: raw.name || (now.success ? now.data.name : "New automation") });
      if (!parsed.success) continue;
      const automation = layout(parsed.data, now.success ? now.data : null);
      return { automation, issues: validateAutomation(automation).issues, model: picked.label };
    } catch (e) {
      if (picked.keyId) await reportKeyFailure(supabase, picked.keyId, e);
      console.error("[automations ai]", e instanceof Error ? e.message : e);
    }
  }
  return { error: "The AI couldn't build a valid automation from that. Try describing it a little differently." };
}
