import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { phoneNumber, xml } from "@/lib/comms/twilio";
import { siteUrl, toE164 } from "@/lib/notify/senders";
import { assistantTwiml, VOICEMAIL_PROMPT } from "@/lib/redial/screen";
import { lineSipUris, RECORDING_NOTICE, recordAttrs, recordsCalls, redialUrl, voicemail } from "@/lib/redial/twiml";
import type { Line } from "@/lib/redial/types";
import { BLOCKS, flowKind, flowSchema, type Flow, type FlowNode } from "./schema";
import { emptyVars, hoursOut, matchOption, render, splitOut, type Vars } from "./eval";
import { callWebhook } from "./http";
import { DIRECTORY_CONNECTING, DIRECTORY_NOT_FOUND, PHRASES, sayVoice, voiceKey } from "./voices";
import { aiSlots, confirmationText, openSlots, type Hours } from "./ai-book";
import { aiTextsFrom } from "./ai-text";
import { workspacesFor } from "@/lib/line/server";
import { callToken, gatewayConfig } from "@/lib/redial/gateway";
import { treeTestCallId } from "./tree-test";
import { crmLookup, crmUpdate, matchName, namesOnLine, sendFlowMessage } from "./live-blocks";

// Runs a call through its line's published call tree. Twilio asks what to do
// at each step: server-side blocks (hours, split, variables, webhooks) run
// right away, and the first block that needs the caller returns TwiML whose
// action URL comes back here (/api/webhooks/twilio/flow/step). Every block
// visited is logged in call_flow_run_steps. Runs with the service role, from
// Twilio-signed webhooks only.

const MAX_HOPS = 25;
const MAX_TRIES = 2;
const BUCKET = "studio-audio";

type Run = { id: string; flow_id: string; version_id: string | null; line_id: string | null; call_id: string | null; call_sid: string; vars: Vars; current_node: string | null };
// `test`: a browser test call of the draft (no version). AI, voicemail and
// callbacks are stood in for; nothing is saved to the line's calls.
type Ctx = { db: SupabaseClient; run: Run; flow: Flow; ownerId: string; line: Line; seq: number; test: boolean };

const stepUrl = (run: string, node: string, ev: string, extra = "") => siteUrl(`/api/webhooks/twilio/flow/step?run=${run}&node=${encodeURIComponent(node)}&ev=${ev}${extra}`);
const hook = (run: string, node: string, ev: string, extra = "") => xml(stepUrl(run, node, ev, extra));

// The AI sent the call on (see webhooks/twilio/redial/after): continue the
// call tree down the path it chose from its AI block.
export async function returnFromAi(db: SupabaseClient, callId: string, out: string, collected?: Record<string, string> | null): Promise<string | null> {
  const { data: run } = await db.from("call_flow_runs").select("id, vars").eq("call_id", callId).order("started_at", { ascending: false }).limit(1).maybeSingle();
  return run ? continueAi(db, run as { id: string; vars: Vars }, out, collected, false) : null;
}

// Shared by real calls and studio test calls (which book nothing).
async function continueAi(db: SupabaseClient, run: { id: string; vars: Vars }, out: string, collected: Record<string, string> | null | undefined, test: boolean): Promise<string | null> {
  const flow = run.vars?.flow;
  const node = flow?.ai_node;
  const allowed = (flow?.ai_routes ?? "").split("\n").map((l) => l.split("|")[0]);
  if (!node || !allowed.includes(out)) return null;
  // AI collect: what the caller gave, for later blocks ({{blocks.<node>.<key>}}).
  const vars = run.vars;
  // AI book: put the caller's pick on the owner's calendar (or "noTime" if it's gone).
  if (out === "booked") {
    const booked = test ? testBooking(flow, collected ?? {}) : await bookSlot(db, flow, collected ?? {}, vars);
    if (!booked) out = "noTime";
    else collected = booked;
    if (!allowed.includes(out)) return null;
  }
  if (collected && Object.keys(collected).length) vars.blocks = { ...vars.blocks, [node]: { ...vars.blocks?.[node], ...collected } };
  await db.from("call_flow_runs").update({ status: "running", ended_at: null, vars }).eq("id", run.id);
  // The call log: the path the AI chose, and what it collected or booked.
  const { count } = await db.from("call_flow_run_steps").select("id", { count: "exact", head: true }).eq("run_id", run.id);
  const label = (flow.ai_routes ?? "").split("\n").find((l) => l.startsWith(`${out}|`))?.slice(out.length + 1) ?? "";
  const kept = Object.fromEntries(Object.entries(collected ?? {}).filter(([k, v]) => k !== "slot" && k !== "event_id" && v));
  await db.from("call_flow_run_steps").insert({
    run_id: run.id, seq: (count ?? 0) + 1, node_id: node, node_type: flow.ai_type || "ai",
    transition: /^person_\d+$/.test(out) ? "transfer" : out, data: { by: "ai", label, collected: kept },
  });
  // AI transfer: ring the person it chose; any other path goes on as usual.
  const person = /^person_(\d+)$/.exec(out);
  return person
    ? `<Redirect method="POST">${hook(run.id, node, "transfer", `&i=${person[1]}`)}</Redirect>`
    : `<Redirect method="POST">${hook(run.id, node, "next", `&out=${encodeURIComponent(out)}`)}</Redirect>`;
}

// A test call books nothing: just what would have been booked.
function testBooking(flow: Record<string, string>, picked: Record<string, string>): Record<string, string> | null {
  const slot = aiSlots(flow).find((x) => x.id === picked.slot);
  return slot ? {
    when: slot.label, caller_name: (picked.caller_name ?? "").slice(0, 120), reason: (picked.reason ?? "").slice(0, 300),
    ...(picked.text_ok === "yes" ? { texted: "would text (test call)" } : {}),
  } : null;
}

// AI book: the slot the caller picked goes on the owner's Redial calendar,
// unless something took it meanwhile. What's saved for later blocks.
type BookInfo = { ws?: string | null; minutes?: number; what?: string; from?: string; owner?: string; text?: boolean; textBody?: string; lineNumber?: string; lineId?: string | null };
async function bookSlot(db: SupabaseClient, flow: Record<string, string>, picked: Record<string, string>, vars: Vars): Promise<Record<string, string> | null> {
  const slot = aiSlots(flow).find((x) => x.id === picked.slot);
  let book: BookInfo;
  try { book = JSON.parse(flow.ai_book || "{}"); } catch { return null; }
  if (!slot || !book.ws) return null;
  const start = new Date(slot.start), end = new Date(start.getTime() + (Number(book.minutes) || 30) * 60000);
  const { count } = await db.from("calendar_events").select("id", { count: "exact", head: true }).eq("workspace_id", book.ws).eq("all_day", false)
    .lt("starts_at", end.toISOString()).gt("ends_at", start.toISOString());
  if (count) return null;
  const name = (picked.caller_name ?? "").trim().slice(0, 120), reason = (picked.reason ?? "").trim().slice(0, 300);
  const what = (book.what || "Appointment").replace(/^(an?|the)\s+/i, "");
  const { data: ev, error } = await db.from("calendar_events").insert({
    workspace_id: book.ws, kind: "appointment", title: `${what.charAt(0).toUpperCase()}${what.slice(1)}${name ? `: ${name}` : ""}`.slice(0, 200),
    starts_at: start.toISOString(), ends_at: end.toISOString(),
    notes: [`Booked by your AI assistant on a call${book.from ? ` from ${book.from}` : ""}.`, reason && `Reason: ${reason}`].filter(Boolean).join("\n"),
    attendees: name ? [name] : [], created_by: book.owner ?? null,
  }).select("id").single();
  if (error || !ev) { console.error("[call tree] book", error?.message); return null; }
  // The caller said yes to a text confirmation on the call.
  let texted = "";
  if (book.text && picked.text_ok === "yes" && book.from && book.lineNumber) {
    const body = confirmationText(book.textBody || "You're booked: {what} on {when}.", { what: book.what || what, when: slot.label, name });
    const r = await sendFlowMessage(db, { number: book.lineNumber, id: book.lineId ?? undefined }, vars, { channel: "sms", to: book.from, body }, null)
      .catch((e) => ({ ok: false, error: e instanceof Error ? e.message : "failed" }));
    texted = r.ok ? "yes" : `no (${"error" in r ? r.error : "failed"})`;
  }
  return { when: slot.label, caller_name: name, reason, event_id: ev.id, ...(texted ? { texted } : {}) };
}

// The published call tree on a line, if there is one.
export async function lineFlow(db: SupabaseClient, lineId: string) {
  const { data } = await db.from("call_flow_lines").select("flow:call_flows(id, name, owner_id, published_version_id)").eq("line_id", lineId).maybeSingle();
  const f = data?.flow as unknown as { id: string; name: string; owner_id: string; published_version_id: string | null } | null;
  return f?.published_version_id ? f : null;
}

/**
 * "Next call goes to a Call Tree" (an automation block): this caller's next
 * call to any of the owner's lines is answered by that tree, once. Every
 * waiting route for the caller is used up here; the newest one wins.
 */
export async function routedFlow(db: SupabaseClient, ownerId: string, from: string | null) {
  if (!from) return null;
  const now = new Date().toISOString();
  const { data: used } = await db.from("call_tree_next").update({ used_at: now })
    .eq("owner_id", ownerId).eq("phone", from).is("used_at", null).gt("expires_at", now).select("flow_id, created_at");
  const newest = (used ?? []).sort((a, b) => b.created_at.localeCompare(a.created_at))[0];
  if (!newest) return null;
  const { data: f } = await db.from("call_flows").select("id, name, owner_id, kind, published_version_id").eq("id", newest.flow_id).maybeSingle();
  return f && f.owner_id === ownerId && f.kind === "inbound" && f.published_version_id ? f : null;
}

async function loadVersion(db: SupabaseClient, versionId: string): Promise<Flow | null> {
  const { data } = await db.from("call_flow_versions").select("definition").eq("id", versionId).maybeSingle();
  const parsed = data ? flowSchema.safeParse(data.definition) : null;
  return parsed?.success ? parsed.data : null;
}

// A new call: create the run and walk from Incoming call.
export async function startFlowRun(db: SupabaseClient, f: { id: string; owner_id: string; published_version_id: string | null }, line: Line, call: { id: string; sid: string; from: string | null; callerName: string | null; to: string }): Promise<string> {
  const flow = f.published_version_id ? await loadVersion(db, f.published_version_id) : null;
  // An outbound tree never answers incoming calls, even if a line points at it.
  if (!flow || flowKind(flow) !== "inbound") return assistantTwiml(db, line, call.id, call.sid);
  const vars = emptyVars({ from: call.from ?? "", callerName: call.callerName ?? "", to: call.to }, { name: line.label, number: line.number });
  const { data: run, error } = await db.from("call_flow_runs").insert({
    flow_id: f.id, version_id: f.published_version_id, line_id: line.id, call_id: call.id, call_sid: call.sid, from_number: call.from, vars,
  }).select("id, flow_id, version_id, line_id, call_id, call_sid, vars, current_node").single();
  if (error || !run) {
    console.error("[call tree] start", error?.message);
    return assistantTwiml(db, line, call.id, call.sid);
  }
  const ctx: Ctx = { db, run: run as Run, flow, ownerId: f.owner_id, line, seq: 0, test: false };
  return finish(ctx, await advance(ctx, flow.start));
}

// The line a test call uses: the owner's first line (so extensions and the
// Directory work), or a stand-in on the platform number.
async function testLine(db: SupabaseClient, ownerId: string, name: string): Promise<Line> {
  const { data } = await db.from("redial_lines").select("*").eq("owner_id", ownerId).order("created_at").limit(1).maybeSingle<Line>();
  return data ?? ({ id: "", owner_id: ownerId, label: name, number: (await phoneNumber()) ?? "", forward_to: null, live_routing: false } as unknown as Line);
}

async function loadDraft(db: SupabaseClient, flowId: string): Promise<{ flow: Flow; ownerId: string } | null> {
  const { data } = await db.from("call_flows").select("owner_id, draft").eq("id", flowId).maybeSingle();
  const parsed = data ? flowSchema.safeParse(data.draft) : null;
  return parsed?.success && data ? { flow: parsed.data, ownerId: data.owner_id } : null;
}

// A browser test call of a call tree's current draft.
export async function startTestRun(db: SupabaseClient, flowId: string, callSid: string): Promise<string> {
  const d = await loadDraft(db, flowId);
  if (!d) return "<Say>That call tree couldn't be loaded.</Say><Hangup/>";
  const line = await testLine(db, d.ownerId, d.flow.name);
  const vars = emptyVars({ from: "test", callerName: "Test call", to: line.number }, { name: line.label, number: line.number });
  const { data: run, error } = await db.from("call_flow_runs").insert({
    flow_id: flowId, version_id: null, line_id: line.id || null, call_id: null, call_sid: callSid, from_number: "Test call", vars,
  }).select("id, flow_id, version_id, line_id, call_id, call_sid, vars, current_node").single();
  if (error || !run) return "<Say>The test call couldn't start.</Say><Hangup/>";
  const ctx: Ctx = { db, run: run as Run, flow: d.flow, ownerId: d.ownerId, line, seq: 0, test: true };
  return finish(ctx, `<Say>Test call of ${xml(d.flow.name)}.</Say>${await advance(ctx, d.flow.start)}`);
}

// Twilio came back from a caller-facing block (`ev` says which kind).
export async function stepFlowRun(db: SupabaseClient, runId: string, nodeId: string, ev: string, p: Record<string, string>, extra: URLSearchParams): Promise<string> {
  const { data: run } = await db.from("call_flow_runs").select("id, flow_id, version_id, line_id, call_id, call_sid, vars, current_node").eq("id", runId).maybeSingle();
  if (!run) return "<Hangup/>";
  const test = !run.version_id;
  const [{ data: flowRow }, flow, { count }] = await Promise.all([
    db.from("call_flows").select("owner_id, name").eq("id", run.flow_id).maybeSingle(),
    run.version_id ? loadVersion(db, run.version_id) : loadDraft(db, run.flow_id).then((d) => d?.flow ?? null),
    db.from("call_flow_run_steps").select("id", { count: "exact", head: true }).eq("run_id", runId),
  ]);
  if (!flowRow || !flow) return "<Hangup/>";
  const line = run.line_id
    ? (await db.from("redial_lines").select("*").eq("id", run.line_id).maybeSingle<Line>()).data
    : test ? await testLine(db, flowRow.owner_id, flowRow.name) : null;
  if (!line) return "<Hangup/>";
  const ctx: Ctx = { db, run: run as Run, flow, ownerId: flowRow.owner_id, line, seq: count ?? 0, test };
  const node = flow.nodes.find((n) => n.id === nodeId);
  if (!node) return finish(ctx, await unconnected(ctx));
  return finish(ctx, await resume(ctx, node, ev, p, extra));
}

async function finish(ctx: Ctx, inner: string): Promise<string> {
  await ctx.db.from("call_flow_runs").update({ vars: ctx.run.vars, current_node: ctx.run.current_node }).eq("id", ctx.run.id);
  // Everything said live uses the voice closest to the call tree's AI voice.
  const live = sayVoice(ctx.flow.settings.voice);
  return live ? inner.replace(/<Say(?![^>]*\bvoice=)/g, `<Say voice="${live}"`) : inner;
}

async function logStep(ctx: Ctx, node: FlowNode, transition: string | null, data: Record<string, unknown> = {}) {
  ctx.seq += 1;
  await ctx.db.from("call_flow_run_steps").insert({ run_id: ctx.run.id, seq: ctx.seq, node_id: node.id, node_type: node.type, transition, data });
}

async function complete(ctx: Ctx, status: "completed" | "failed" = "completed") {
  await ctx.db.from("call_flow_runs").update({ status, ended_at: new Date().toISOString() }).eq("id", ctx.run.id);
}

// Walk from `nodeId` until a block needs the caller.
async function advance(ctx: Ctx, start: string | undefined, hops = 0): Promise<string> {
  let nodeId = start;
  for (let h = hops; h < MAX_HOPS; h++) {
    const node = nodeId ? ctx.flow.nodes.find((n) => n.id === nodeId) : undefined;
    if (!node) return unconnected(ctx);
    ctx.run.current_node = node.id;
    const cfg = node.config as Record<string, unknown>;
    const vars = ctx.run.vars;
    let out: string | null = null;
    switch (node.type) {
      case "trigger.call": out = "next"; break;
      case "hours": out = hoursOut(cfg as Parameters<typeof hoursOut>[0], new Date()); break;
      case "split": out = splitOut(cfg.rules as Parameters<typeof splitOut>[0], vars); break;
      case "set":
        for (const v of (cfg.vars as { key: string; value: string }[]) ?? []) vars.flow[v.key] = render(v.value, vars).slice(0, 500);
        out = "next";
        break;
      case "http": {
        const r = await callWebhook(cfg as Parameters<typeof callWebhook>[0], vars);
        vars.blocks[node.id] = r;
        out = r.ok ? "success" : "failed";
        break;
      }
      case "flow": {
        const target = await ctx.db.from("call_flows").select("published_version_id, owner_id").eq("id", String(cfg.flowId)).maybeSingle();
        const loaded = target.data?.owner_id === ctx.ownerId && target.data.published_version_id ? await loadVersion(ctx.db, target.data.published_version_id) : null;
        const next = loaded && flowKind(loaded) === flowKind(ctx.flow) ? loaded : null;
        await logStep(ctx, node, next ? "continued" : "missing");
        if (!next) return unconnected(ctx);
        ctx.flow = next;
        ctx.run.version_id = target.data!.published_version_id;
        await ctx.db.from("call_flow_runs").update({ version_id: ctx.run.version_id }).eq("id", ctx.run.id);
        nodeId = next.start;
        continue;
      }
      case "crm_lookup": {
        const hit = ctx.test ? null : await crmLookup(ctx.db, ctx.ownerId, vars.call.from ?? "").catch(() => null);
        if (hit) Object.assign(vars.flow, { contact_id: hit.id, contact_name: hit.name, contact_email: hit.email, company: hit.company, client: hit.role === "client" ? "yes" : "no" });
        vars.blocks[node.id] = { found: Boolean(hit) };
        out = hit ? "found" : "notFound";
        break;
      }
      case "crm_update": {
        const id = ctx.test ? null : await crmUpdate(ctx.db, ctx.ownerId, vars, cfg as Parameters<typeof crmUpdate>[3], ctx.flow.name).catch((e) => { console.error("[call tree] crm update", e); return null; });
        vars.blocks[node.id] = { contact: id, newLead: vars.flow.new_lead === "yes" };
        out = "next";
        break;
      }
      case "message": {
        const r = ctx.test ? { ok: true, skipped: "test call" } : await sendFlowMessage(ctx.db, ctx.line, vars, cfg as Parameters<typeof sendFlowMessage>[3], ctx.run.call_id).catch((e) => ({ ok: false, error: e instanceof Error ? e.message : "failed" }));
        vars.blocks[node.id] = r;
        out = r.ok ? "sent" : "failed";
        break;
      }
      case "automation": {
        // The owner's automation picks the caller up (a new lead if they aren't in its CRM yet).
        const { data: r } = ctx.test ? { data: "started" } : await ctx.db.rpc("automation_from_call_tree", {
          p_automation: String(cfg.automationId ?? ""), p_owner: ctx.ownerId, p_from: vars.call.from || null, p_call: ctx.run.call_id, p_line: ctx.line.id || null,
        });
        vars.blocks[node.id] = { result: r ?? "failed" };
        out = r === "started" ? "started" : "skipped";
        break;
      }
      // Not available yet on calls: take the "nothing happened" output.
      case "human": out = "none"; break;
      case "queue": out = "timedOut"; break;
      default:
        return enter(ctx, node);
    }
    await logStep(ctx, node, out);
    nodeId = node.next[out];
  }
  console.error("[call tree] too many steps without the caller", ctx.run.id);
  await complete(ctx, "failed");
  return `<Say>Sorry, something went wrong.</Say>${lineVoicemail(ctx, VOICEMAIL_PROMPT)}`;
}

const TEST_AI = "<Say>This is where your AI assistant takes the call. The test call ends here.</Say><Hangup/>";
const testVoicemail = (prompt = "") => `${prompt || "<Say>This is where callers leave a message.</Say>"}<Record maxLength="20" playBeep="true" trim="trim-silence"/><Say>On a real call, that message would be saved and transcribed. Goodbye.</Say><Hangup/>`;

// The AI assistant and voicemail, or their stand-ins on a test call.
const assistant = (ctx: Ctx) => (ctx.test ? Promise.resolve(TEST_AI) : assistantTwiml(ctx.db, ctx.line, ctx.run.call_id!, ctx.run.call_sid));
// An AI block: on a test call, the real assistant when the voice gateway is
// set up (see tree-test.ts), then the test carries on from this block.
async function aiAssistant(ctx: Ctx): Promise<string> {
  if (!ctx.test) return assistant(ctx);
  const gw = await gatewayConfig();
  const node = ctx.run.vars.flow.ai_node;
  if (!gw.ready || !node) return TEST_AI;
  const token = callToken(gw.secret!, treeTestCallId(ctx.run.id));
  return `<Connect><Stream url="${xml(`${gw.url}/twilio`)}"><Parameter name="token" value="${xml(token)}"/></Stream></Connect>`
    + `<Redirect method="POST">${hook(ctx.run.id, node, "aitest")}</Redirect>`;
}
const lineVoicemail = (ctx: Ctx, prompt: string) => (ctx.test ? testVoicemail() : voicemail(ctx.run.call_id!, prompt));

// An output with nothing connected: the call tree's fallback setting.
async function unconnected(ctx: Ctx): Promise<string> {
  const mode = ctx.flow.settings.onUnconnected;
  if (mode === "goodbye") { await complete(ctx); return `${await speak(ctx, PHRASES.goodbye)}<Hangup/>`; }
  await complete(ctx);
  if (mode === "voicemail") return lineVoicemail(ctx, VOICEMAIL_PROMPT);
  return assistant(ctx);
}

type Prompt = { audioId?: string; text?: string; ai?: { audioId: string; text: string; voice: string } } | undefined;

// <Play> one of the owner's Studio clips, or "" if it isn't available.
async function clipTwiml(ctx: Ctx, id: string, loop = 1): Promise<string> {
  const { data: clip } = await ctx.db.from("studio_audio").select("storage_path, owner_id").eq("id", id).maybeSingle();
  if (!clip || clip.owner_id !== ctx.ownerId) return "";
  const { data } = await ctx.db.storage.from(BUCKET).createSignedUrl(clip.storage_path, 3600);
  return data?.signedUrl ? `<Play loop="${loop}">${xml(data.signedUrl)}</Play>` : "";
}

// A short phrase: its clip in the call tree's voice, or said live.
async function speak(ctx: Ctx, words: string): Promise<string> {
  const v = ctx.flow.settings.voice;
  const hit = v ? ctx.flow.settings.voiced?.[words] : undefined;
  if (v && hit && hit.voice === voiceKey(v)) { const t = await clipTwiml(ctx, hit.audioId); if (t) return t; }
  return `<Say>${xml(words)}</Say>`;
}

// <Play> a Studio clip (only the call tree owner's) or <Say> the text.
async function promptTwiml(ctx: Ctx, prompt: Prompt, loop = 1): Promise<string> {
  if (!prompt) return "";
  // The clip made in the call tree's AI voice, while the words and voice still match.
  const v = ctx.flow.settings.voice;
  const aiClip = !prompt.audioId && prompt.ai && v && prompt.ai.voice === voiceKey(v) && prompt.ai.text === prompt.text?.trim() ? prompt.ai.audioId : null;
  const clipId = prompt.audioId ?? aiClip;
  if (clipId) {
    const { data: clip } = await ctx.db.from("studio_audio").select("storage_path, owner_id").eq("id", clipId).maybeSingle();
    if (clip && clip.owner_id === ctx.ownerId) {
      const { data } = await ctx.db.storage.from(BUCKET).createSignedUrl(clip.storage_path, 3600);
      if (data?.signedUrl) return `<Play loop="${loop}">${xml(data.signedUrl)}</Play>`;
    }
  }
  const text = render(prompt.text ?? "", ctx.run.vars).trim();
  return text ? `<Say loop="${loop}">${xml(text)}</Say>` : "";
}

// Start a caller-facing block.
// What every AI block hands the assistant's session (webhooks/redial/session):
// its instructions and time limit, and its own voice, guardrails and facts.
function aiStep(ctx: Ctx, node: FlowNode, minutes: number) {
  const cfg = node.config as Record<string, unknown>;
  Object.assign(ctx.run.vars.flow, {
    ai_node: node.id, ai_type: node.type, ai_result: "",
    ai_instructions: render(String(cfg.instructions ?? ""), ctx.run.vars).trim().slice(0, 4000), // the AI receptionist block allows 4000
    // Texts the AI may send the caller mid-call (ai-text.ts), filled in now.
    ai_texts: JSON.stringify(aiTextsFrom(cfg.texts, ctx.run.vars)),
    ai_max_minutes: String(Number(cfg.maxMinutes) || minutes),
    ai_voice: typeof cfg.voice === "string" ? cfg.voice : "",
    ai_rails: Array.isArray(cfg.rails) ? cfg.rails.join(",") : "",
    ai_knowledge: render(String(cfg.knowledge ?? ""), ctx.run.vars).trim().slice(0, 12000),
  });
}

async function enter(ctx: Ctx, node: FlowNode): Promise<string> {
  const cfg = node.config as Record<string, unknown>;
  const run = ctx.run.id;
  switch (node.type) {
    case "say":
      await logStep(ctx, node, "next");
      return `${await promptTwiml(ctx, cfg.prompt as Prompt, Number(cfg.loop) || 1)}<Redirect method="POST">${hook(run, node.id, "next")}</Redirect>`;
    case "gather": {
      const options = (cfg.options as { key?: string }[]) ?? [];
      const input = ((cfg.input as string[]) ?? ["dtmf"]).join(" ");
      const ext = Boolean(cfg.extensions);
      const hints = ((cfg.options as { speech?: string[] }[]) ?? []).flatMap((o) => o.speech ?? []).join(", ");
      const attrs = [
        `input="${input}"`, `action="${hook(run, node.id, "gather")}"`, `method="POST"`, `actionOnEmptyResult="false"`,
        ext ? `timeout="3" finishOnKey="#"` : `timeout="${Number(cfg.timeout) || 5}"`,
        !ext && options.every((o) => !o.key || o.key.length === 1) ? `numDigits="1"` : "",
        input.includes("speech") ? `speechTimeout="auto"${hints ? ` hints="${xml(hints.slice(0, 900))}"` : ""}` : "",
      ].filter(Boolean).join(" ");
      return `<Gather ${attrs}>${await promptTwiml(ctx, cfg.prompt as Prompt)}</Gather><Redirect method="POST">${hook(run, node.id, "noinput")}</Redirect>`;
    }
    case "connect": return dialTargets(ctx, node, 0);
    case "directory": {
      const people = ctx.line.id ? await namesOnLine(ctx.db, ctx.line) : [];
      const hints = people.map((x) => x.name).join(", ").slice(0, 900);
      const prompt = (await promptTwiml(ctx, cfg.prompt as Prompt)) || "<Say>Please say the name of the person you're trying to reach.</Say>";
      return `<Gather input="speech" speechTimeout="auto" action="${hook(run, node.id, "name")}" method="POST" actionOnEmptyResult="true"${hints ? ` hints="${xml(hints)}"` : ""}>${prompt}</Gather><Redirect method="POST">${hook(run, node.id, "name")}</Redirect>`;
    }
    case "voicemail": {
      const prompt = (await promptTwiml(ctx, cfg.prompt as Prompt)) || `<Say>${xml(VOICEMAIL_PROMPT)}</Say>`;
      if (ctx.test) { await logStep(ctx, node, "recorded", { test: true }); await complete(ctx); return testVoicemail(prompt); }
      return `${prompt}<Record maxLength="${Number(cfg.maxSeconds) || 120}" playBeep="true" trim="trim-silence" action="${hook(run, node.id, "record")}" recordingStatusCallback="${xml(redialUrl("recording", ctx.run.call_id!))}" recordingStatusCallbackEvent="completed"/>`;
    }
    case "callback": {
      const from = ctx.run.vars.call.from;
      if (!ctx.test && ctx.line.id) await ctx.db.from("redial_callbacks").insert({
        owner_id: ctx.line.owner_id, line_id: ctx.line.id, call_id: ctx.run.call_id, number: from || null, name: ctx.run.vars.call.callerName || null,
        due_at: new Date().toISOString(), timezone: ctx.flow.settings.timezone, note: `Callback requested in the call tree "${ctx.flow.name}".`,
      });
      await logStep(ctx, node, "saved");
      const prompt = (await promptTwiml(ctx, cfg.prompt as Prompt)) || "<Say>Thanks. We'll call you back as soon as we can.</Say>";
      return `${prompt}<Redirect method="POST">${hook(run, node.id, "next", "&out=saved")}</Redirect>`;
    }
    case "ai":
      // Read by the assistant's session (webhooks/redial/session).
      aiStep(ctx, node, 5);
      // Where the AI may send the call on: each intent with a connected path,
      // and "handoff" when that's connected. One "out|label" per line.
      ctx.run.vars.flow.ai_collect = "";
      ctx.run.vars.flow.ai_slots = "";
      ctx.run.vars.flow.ai_routes = [
        ...((cfg.intents as { out: string; label: string }[] | undefined) ?? []).filter((i) => node.next[i.out]).map((i) => `${i.out}|${i.label}`),
        ...(node.next.handoff ? ["handoff|Hand off to the next step"] : []),
      ].join("\n");
      await logStep(ctx, node, "handoff");
      await complete(ctx);
      return aiAssistant(ctx);
    case "ai_transfer":
      // The assistant works out who the caller needs, says a short line and
      // transfers; the person answering hears its summary first (whisper).
      aiStep(ctx, node, 3);
      ctx.run.vars.flow.ai_collect = "";
      ctx.run.vars.flow.ai_slots = "";
      ctx.run.vars.flow.ai_routes = [
        ...((cfg.people as { label: string }[] | undefined) ?? []).map((p, i) => `person_${i}|${p.label}`),
        ...(node.next.noMatch ? ["noMatch|Nobody on the list fits"] : []),
      ].join("\n");
      await logStep(ctx, node, "handoff");
      await complete(ctx);
      return aiAssistant(ctx);
    case "ai_book": {
      // Open times from the block's hours and the owner's Redial calendar;
      // the assistant offers them and books the caller's pick (returnFromAi).
      const minutes = Number(cfg.minutes) || 30;
      const ws = ctx.test ? null : (await workspacesFor(ctx.db, ctx.line.owner_id)).personal?.id ?? null;
      const now = new Date(), days = Number(cfg.daysAhead) || 14;
      const { data: busy } = ws
        ? await ctx.db.from("calendar_events").select("starts_at, ends_at").eq("workspace_id", ws).eq("all_day", false)
          .lt("starts_at", new Date(now.getTime() + (days + 1) * 86400000).toISOString()).gt("ends_at", now.toISOString()).limit(1000)
        : { data: [] };
      const slots = openSlots({
        now, tz: ctx.flow.settings.timezone, hours: (cfg.week as Hours) ?? {}, minutes, noticeHours: Number(cfg.noticeHours ?? 2), daysAhead: days,
        busy: (busy ?? []).map((b) => ({ start: b.starts_at, end: b.ends_at })), daysOff: (cfg.daysOff as string[] | undefined) ?? [],
      });
      if (!slots.length) {
        await logStep(ctx, node, "noTime", { open: 0 });
        return advance(ctx, node.next.noTime);
      }
      aiStep(ctx, node, 4);
      ctx.run.vars.flow.ai_collect = "";
      ctx.run.vars.flow.ai_slots = JSON.stringify(slots);
      ctx.run.vars.flow.ai_book = JSON.stringify({
        ws, minutes, what: String(cfg.what ?? "Appointment").slice(0, 80), from: ctx.run.vars.call.from ?? "", owner: ctx.line.owner_id,
        // A text confirmation from the line, if the block offers one and the caller can get texts.
        text: cfg.textConfirm === true && Boolean(ctx.line.number) && /^\+1\d{10}$/.test(ctx.run.vars.call.from ?? ""),
        textBody: String(cfg.textBody ?? ""), lineNumber: ctx.line.number, lineId: ctx.line.id || null,
      });
      ctx.run.vars.flow.ai_routes = ["booked|Booked a time", ...(node.next.noTime ? ["noTime|None of the times work"] : [])].join("\n");
      await logStep(ctx, node, "handoff", { open: slots.length });
      await complete(ctx);
      return aiAssistant(ctx);
    }
    case "ai_collect":
      // The assistant asks for these details, then the call goes on down
      // "done" with them saved as {{blocks.<this block>.<key>}}.
      aiStep(ctx, node, 3);
      ctx.run.vars.flow.ai_collect = JSON.stringify(cfg.fields ?? []);
      ctx.run.vars.flow.ai_slots = "";
      ctx.run.vars.flow.ai_routes = [
        ...(node.next.done ? ["done|Got the details"] : []),
        ...(node.next.refused ? ["refused|The caller won't give the details"] : []),
      ].join("\n");
      await logStep(ctx, node, "handoff");
      await complete(ctx);
      return aiAssistant(ctx);
    case "hangup":
      await logStep(ctx, node, null);
      await complete(ctx);
      await ctx.db.from("redial_calls").update({ status: "completed" }).eq("id", ctx.run.call_id).in("status", ["ringing"]);
      return `${await promptTwiml(ctx, cfg.prompt as Prompt)}<Hangup/>`;
    default:
      return unconnected(ctx);
  }
}

// Numbers to ring for a Connect block (the owner's extensions and Directory only).
async function resolveTargets(ctx: Ctx, targets: { directoryId?: string; extensionId?: string; number?: string; owner?: boolean }[]) {
  const out: { number: string; seconds?: number; sip?: boolean }[] = [];
  for (const t of targets) {
    if (t.owner) {
      // The line owner's phones: their cell (the line's "ring my phone" number) and desk phones.
      if (ctx.line.forward_to) out.push({ number: ctx.line.forward_to });
      if (ctx.line.id) for (const uri of await lineSipUris(ctx.db, ctx.line.id)) out.push({ number: uri, sip: true });
      continue;
    }
    if (t.number) { const n = toE164(t.number); if (n) out.push({ number: n }); continue; }
    if (t.extensionId) {
      const { data: e } = await ctx.db.from("redial_extensions").select("number, ring_seconds, directory:redial_directory(number), line:redial_lines(owner_id)").eq("id", t.extensionId).maybeSingle();
      const line = e?.line as unknown as { owner_id: string } | null;
      const dir = e?.directory as unknown as { number: string } | null;
      const n = dir?.number ?? e?.number;
      if (e && line?.owner_id === ctx.line.owner_id && n) out.push({ number: n, seconds: e.ring_seconds });
      continue;
    }
    if (t.directoryId) {
      const { data: d } = await ctx.db.from("redial_directory").select("number, line:redial_lines(owner_id)").eq("id", t.directoryId).maybeSingle();
      if (d && (d.line as unknown as { owner_id: string } | null)?.owner_id === ctx.line.owner_id) out.push({ number: d.number });
    }
  }
  return out;
}

async function dialTargets(ctx: Ctx, node: FlowNode, index: number, extraParams = ""): Promise<string> {
  const cfg = node.config as { targets: { directoryId?: string; extensionId?: string; number?: string; owner?: boolean }[]; mode: string; ringSeconds: number; whisper?: string };
  const targets = await resolveTargets(ctx, cfg.targets ?? []);
  // "Your phones" (cell and desk phones) ring together when they're the only target.
  const ownerOnly = cfg.targets?.length === 1 && Boolean(cfg.targets[0].owner);
  const pick = cfg.mode === "all" || ownerOnly ? targets : targets.slice(index, index + 1);
  if (!pick.length) {
    await logStep(ctx, node, "failed", { reason: "nobody to ring" });
    return advance(ctx, node.next.failed);
  }
  const whisper = cfg.whisper ? ` url="${hook(ctx.run.id, node.id, "whisper")}"` : "";
  const seconds = pick[0].seconds ?? cfg.ringSeconds ?? 20;
  const numbers = pick.map((t) => (t.sip ? `<Sip${whisper}>${xml(t.number)}</Sip>` : `<Number${whisper}>${xml(t.number)}</Number>`)).join("");
  await ctx.db.from("redial_calls").update({ status: "connecting" }).eq("id", ctx.run.call_id);
  // Recorded like every call on the line (two channels), so it becomes an Echo
  // recording with a transcript, summary and action items.
  const record = !ctx.test && ctx.run.call_id && recordsCalls(ctx.line);
  const notice = record && ctx.line.record_notice !== false && !ctx.run.vars.flow.noticed ? await speak(ctx, RECORDING_NOTICE) : "";
  if (notice) ctx.run.vars.flow.noticed = "yes";
  return `${notice}<Dial timeout="${seconds}" callerId="${xml(ctx.line.number)}" action="${hook(ctx.run.id, node.id, "dial", `&i=${index}${extraParams}`)}"${record ? recordAttrs(ctx.line, ctx.run.call_id!) : ""}>${numbers}</Dial>`;
}

// What happened in the block Twilio is reporting on.
async function resume(ctx: Ctx, node: FlowNode, ev: string, p: Record<string, string>, extra: URLSearchParams): Promise<string> {
  const cfg = node.config as Record<string, unknown>;
  const vars = ctx.run.vars;
  const go = async (out: string, data: Record<string, unknown> = {}) => { await logStep(ctx, node, out, data); return advance(ctx, node.next[out]); };

  switch (ev) {
    case "next": return advance(ctx, node.next[extra.get("out") ?? "next"]);
    case "aitest": {
      // A studio test call is back from the real assistant (tree-test.ts).
      let r: { route?: string; collected?: Record<string, string> } = {};
      try { r = JSON.parse(ctx.run.vars.flow.ai_result || "{}"); } catch { /* nothing chosen */ }
      ctx.run.vars.flow.ai_result = "";
      const next = r.route ? await continueAi(ctx.db, ctx.run, r.route, r.collected ?? null, true) : null;
      if (next) return next;
      await logStep(ctx, node, "ended", { by: "ai", label: "Ended without choosing a path" });
      return "<Say>The AI step ended without sending the call on. On a real call, it would save a message. The test call ends here.</Say><Hangup/>";
    }
    case "whisper": {
      if (node.type !== "ai_transfer") return `<Say>${xml(render(String(cfg.whisper ?? ""), vars))}</Say>`;
      // AI transfer: what the assistant learned, before the caller joins.
      const b = (vars.blocks[node.id] ?? {}) as { caller_name?: string; summary?: string };
      const who = b.caller_name ? ` from ${b.caller_name}` : "";
      return `<Say>${xml(`Redial transfer${who}. ${b.summary ?? ""} Connecting you now.`.replace(/\s+/g, " ").slice(0, 600))}</Say>`;
    }
    case "transfer": {
      const people = (cfg.people as { label: string; target: Record<string, unknown> }[] | undefined) ?? [];
      const person = people[Number(extra.get("i") ?? -1)];
      if (!person) return go(node.next.noMatch ? "noMatch" : "noAnswer", { reason: "unknown person" });
      await logStep(ctx, node, "dialing", { person: person.label });
      const ghost: FlowNode = { ...node, config: { targets: [person.target], mode: "one", ringSeconds: Number(cfg.ringSeconds) || 20, whisper: "summary" } };
      return dialTargets(ctx, ghost, 0);
    }
    case "gather":
    case "noinput": {
      const digits = (p.Digits ?? "").replace(/[^0-9*#]/g, "");
      const speech = (p.SpeechResult ?? "").slice(0, 300);
      vars.blocks[node.id] = { digits, speech };
      const chosen = ev === "gather" ? matchOption((cfg.options as Parameters<typeof matchOption>[0]) ?? [], digits, speech) : null;
      if (chosen) return go(chosen, { digits, speech });
      if (ev === "gather" && cfg.extensions && /^[0-9]{2,6}$/.test(digits)) {
        const { data: e } = await ctx.db.from("redial_extensions").select("id, name").eq("line_id", ctx.line.id).eq("ext", digits).maybeSingle();
        if (e) {
          await logStep(ctx, node, "extension", { digits, extension: e.name });
          const ghost: FlowNode = { ...node, type: "connect", config: { targets: [{ extensionId: e.id }], mode: "one", ringSeconds: 20 }, next: {} };
          return dialTargets(ctx, ghost, 0, `&ext=${e.id}`);
        }
      }
      const out = ev === "noinput" ? "noInput" : "noMatch";
      const sorry = await speak(ctx, ev === "noinput" ? PHRASES.noInput : PHRASES.noMatch);
      if (node.next[out] === node.id) { await logStep(ctx, node, out, { digits, speech }); return `${sorry}${await enter(ctx, node)}`; }
      if (node.next[out]) return go(out, { digits, speech });
      // Nothing connected: ask again, then fall back.
      const tries = (vars.tries ??= {});
      tries[node.id] = (tries[node.id] ?? 0) + 1;
      await logStep(ctx, node, out, { digits, speech, retry: tries[node.id] });
      if (tries[node.id] <= MAX_TRIES) return `${sorry}${await enter(ctx, node)}`;
      return unconnected(ctx);
    }
    case "name": {
      const said = (p.SpeechResult ?? "").slice(0, 200);
      const people = ctx.line.id ? await namesOnLine(ctx.db, ctx.line) : [];
      const hit = matchName(people, said);
      vars.blocks[node.id] = { said, matched: hit?.name ?? null };
      if (!hit) {
        const tries = (vars.tries ??= {});
        tries[node.id] = (tries[node.id] ?? 0) + 1;
        await logStep(ctx, node, "retry", { said, retry: tries[node.id] });
        if (said && tries[node.id] <= MAX_TRIES) return `${await speak(ctx, String(cfg.notFound || DIRECTORY_NOT_FOUND).trim())}${await enter(ctx, node)}`;
        return go("notFound", { said });
      }
      await logStep(ctx, node, "dialing", { said, name: hit.name });
      const ghost: FlowNode = { ...node, config: { targets: [hit.target], mode: "one", ringSeconds: Number(cfg.ringSeconds) || 20 } };
      const connecting = String(cfg.connecting || DIRECTORY_CONNECTING).replace(/\{\{\s*name\s*\}\}/g, hit.name).trim();
      return `${await speak(ctx, connecting)}${await dialTargets(ctx, ghost, 0)}`;
    }
    case "dial": {
      const status = p.DialCallStatus ?? "failed";
      if (status === "completed") {
        await ctx.db.from("redial_calls").update({ status: "forwarded", ended_at: new Date().toISOString() }).eq("id", ctx.run.call_id);
        await logStep(ctx, node, "connected", { seconds: Number(p.DialCallDuration ?? 0) || 0 });
        if (node.next.connected) return advance(ctx, node.next.connected);
        await complete(ctx);
        return "<Hangup/>";
      }
      const i = Number(extra.get("i") ?? 0) || 0;
      const cfgT = cfg as { mode?: string; targets?: unknown[] };
      if (node.type === "connect" && cfgT.mode === "order" && i + 1 < (cfgT.targets?.length ?? 0)) {
        await logStep(ctx, node, "next_target", { status });
        return dialTargets(ctx, node, i + 1);
      }
      await ctx.db.from("redial_calls").update({ status: "ringing" }).eq("id", ctx.run.call_id);
      // A dialed extension that didn't answer: its own voicemail greeting.
      const extId = extra.get("ext");
      if (extId) {
        const { data: e } = await ctx.db.from("redial_extensions").select("name, voicemail_audio_id, line_id").eq("id", extId).maybeSingle();
        await logStep(ctx, node, "extension_voicemail", { status, extension: e?.name });
        await complete(ctx);
        const greeting = e?.line_id === ctx.line.id && e.voicemail_audio_id ? await promptTwiml(ctx, { audioId: e.voicemail_audio_id }) : "";
        if (ctx.test) return testVoicemail(greeting);
        return greeting
          ? `${greeting}<Record maxLength="120" playBeep="true" trim="trim-silence" recordingStatusCallback="${xml(redialUrl("recording", ctx.run.call_id!))}" recordingStatusCallbackEvent="completed"/><Hangup/>`
          : voicemail(ctx.run.call_id!, `${e?.name ?? "They"} can't take your call right now. Please leave a message after the tone.`);
      }
      const out = node.type === "directory" || node.type === "ai_transfer" ? "noAnswer" : status === "busy" ? "busy" : status === "no-answer" ? "noAnswer" : "failed";
      return go(out, { status });
    }
    case "record": {
      const seconds = Number(p.RecordingDuration ?? 0) || 0;
      return go(seconds > 1 ? "recorded" : "none", { seconds });
    }
    default:
      return unconnected(ctx);
  }
}

export const blockLabel = (n: FlowNode) => n.label || BLOCKS[n.type].label;
