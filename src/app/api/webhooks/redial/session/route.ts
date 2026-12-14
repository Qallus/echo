import { aiSlots, bookInstructions, bookTool } from "@/lib/flows/ai-book";
import { aiCollect, aiRoutes, collectInstructions, collectTool, isPerson, routeInstructions, routeTool, transferInstructions, transferTool } from "@/lib/flows/ai-routes";
import { instructions, tools } from "@/lib/redial/assistant";
import { DEMO_SECONDS, demoInstructions, demoRowId, demoTools } from "@/lib/redial/demo-ara";
import { gatewayConfig, readCallToken, verifyGateway } from "@/lib/redial/gateway";
import { callFacts, protectBrief, type Signal } from "@/lib/redial/protection";
import { TRY_SECONDS, tryLineId } from "@/lib/redial/try-live";
import { GUARDRAILS } from "@/lib/redial/assistant-options";
import { VOICES, type Line } from "@/lib/redial/types";
import { MIN_SECONDS_TO_SCREEN, redialUsage } from "@/lib/redial/usage";
import { createAdminClient } from "@/lib/supabase/admin";

// The voice gateway asks how to run a call (signed with REDIAL_GATEWAY_SECRET,
// carrying the call's short-lived token from the TwiML). Returns the
// assistant's instructions, voice, tools and limits, and the xAI key.

export async function POST(req: Request) {
  const body = (await verifyGateway(req)) as { token?: string } | null;
  const { secret, xaiKey } = await gatewayConfig();
  const id = body?.token && secret ? readCallToken(secret, body.token) : null;
  if (!id || !xaiKey) return Response.json({ error: "Not allowed." }, { status: 403 });

  const db = createAdminClient();
  const demo = demoRowId(id);
  if (demo) {
    // The homepage demo call: Ara, a minute or two, no tools but hanging up.
    const { data: row } = await db.from("demo_calls").select("first_name, status").eq("id", demo).maybeSingle();
    if (row?.status !== "calling") return Response.json({ error: "Call isn't active." }, { status: 409 });
    return Response.json({
      callId: id, xaiKey, model: "grok-voice-latest", voice: "ara", maxSeconds: DEMO_SECONDS,
      instructions: demoInstructions(row.first_name ?? ""), tools: demoTools,
    });
  }
  const practice = tryLineId(id);
  if (practice) {
    // "Try it live": the owner practicing with their own assistant in the browser.
    const { data: line } = await db.from("redial_lines").select("*").eq("id", practice).maybeSingle();
    if (!line) return Response.json({ error: "Line not found." }, { status: 404 });
    const { data: owner } = await db.from("profiles").select("full_name").eq("id", line.owner_id).maybeSingle();
    const first = owner?.full_name?.trim().split(/\s+/)[0] || "the person you answer for";
    return Response.json({
      callId: id, xaiKey, model: "grok-voice-latest", voice: line.voice, maxSeconds: TRY_SECONDS, browser: true,
      instructions: `${instructions(line as Line, first, null, false)}\n\nThis is a practice call: ${first} is testing you from the Redial dashboard and may pretend to be any kind of caller. Treat them exactly like a real caller.`,
      tools: tools(false), interruptGreeting: line.interrupt_greeting !== false, ...silence(line as Line),
    });
  }
  const { data: call } = await db.from("redial_calls").select("id, status, from_number, owner_id, stir_verstat, line_type, risk_signals, line:redial_lines(*)").eq("id", id).maybeSingle();
  const line = call?.line as unknown as Line | null;
  if (!call || !line || call.status !== "screening") return Response.json({ error: "Call isn't screening." }, { status: 409 });
  const { data: profile } = await db.from("profiles").select("full_name").eq("id", call.owner_id).maybeSingle();
  const first = profile?.full_name?.trim().split(/\s+/)[0] || "the person you called";
  const canConnect = line.allow_connect && Boolean(line.forward_to);
  const usage = await redialUsage(db, call.owner_id);
  if (!usage || usage.remaining_seconds < MIN_SECONDS_TO_SCREEN) return Response.json({ error: "No screening minutes left." }, { status: 409 });
  const maxSeconds = Math.max(MIN_SECONDS_TO_SCREEN, Math.min(line.max_seconds, usage.remaining_seconds));
  const protect = await protectBrief(db, line.id);
  // A call tree's AI receptionist block can add instructions and a time limit.
  const { data: run } = await db.from("call_flow_runs").select("vars").eq("call_id", call.id).order("started_at", { ascending: false }).limit(1).maybeSingle();
  const flowVars = ((run?.vars as { flow?: Record<string, string> } | null)?.flow) ?? {};
  const extra = flowVars.ai_instructions?.trim();
  const treeMax = Number(flowVars.ai_max_minutes) * 60 || 0;
  // A call tree's AI step: paths it can send the caller down, or details to collect.
  const fields = aiCollect(flowVars);
  const all = aiRoutes(flowVars);
  const people = all.filter(isPerson);
  const slots = aiSlots(flowVars);
  const routes = all.filter((r) => r.out !== "done" && r.out !== "booked" && !isPerson(r));
  const flowTools = [
    ...(slots.length ? [bookTool(slots)] : []), ...(fields.length ? [collectTool(fields)] : []), ...(people.length ? [transferTool(people)] : []), ...(routes.length ? [routeTool(routes)] : []),
  ];
  const what = (() => { try { return String(JSON.parse(flowVars.ai_book || "{}").what || ""); } catch { return ""; } })();
  const flowNote = slots.length ? bookInstructions(what, slots, routes.some((r) => r.out === "noTime"))
    : fields.length ? collectInstructions(fields, routes.some((r) => r.out === "refused"))
    : people.length ? transferInstructions(people, routes.some((r) => r.out === "noMatch"))
    : routes.length ? routeInstructions(routes) : "";
  // The step's own voice, extra guardrails and facts (an AI book step may always book).
  const voice = VOICES.some((v) => v.id === flowVars.ai_voice) ? flowVars.ai_voice : line.voice;
  const railIds = (flowVars.ai_rails ?? "").split(",");
  const rails = GUARDRAILS.filter((g) => railIds.includes(g.id) && !(slots.length && g.id === "no_booking")).map((g) => `- ${g.rule.replaceAll("{owner}", first)}`);
  const knows = flowVars.ai_knowledge?.trim();
  const stepNote = (rails.length ? `\n\nExtra rules at this step of the phone menu:\n${rails.join("\n")}` : "")
    + (knows ? `\n\nWhat you know at this step (use it to answer; if something isn't here or in your other instructions, say ${first} will follow up):\n${knows}` : "");
  const limit = treeMax ? Math.max(MIN_SECONDS_TO_SCREEN, Math.min(maxSeconds, treeMax)) : maxSeconds;

  return Response.json({
    callId: call.id, xaiKey, model: "grok-voice-latest", voice, maxSeconds: limit,
    instructions: instructions(line, first, call.from_number, canConnect, callFacts(call as { risk_signals?: Signal[] | null }), protect)
      + (extra ? `\n\nFrom the call tree (the menu the caller went through): ${extra}` : "")
      + stepNote + (flowNote ? `\n\n${flowNote}` : ""),
    tools: [...tools(canConnect, protect), ...flowTools],
    // Gateway behavior from the assistant's settings (older gateways ignore these).
    interruptGreeting: line.interrupt_greeting !== false, ...silence(line),
  });
}

// Follow up after silence, with the owner's own words when they wrote some.
function silence(line: Line) {
  return {
    silenceFollowup: line.silence_followup === true,
    silenceCheckin: line.silence_checkin?.trim() || null, silenceGoodbye: line.silence_goodbye?.trim() || null,
  };
}
