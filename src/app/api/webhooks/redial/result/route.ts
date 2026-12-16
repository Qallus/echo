import { after } from "next/server";
import { isUuid } from "@/lib/data";
import { verifyGateway } from "@/lib/redial/gateway";
import { alertScam } from "@/lib/redial/alerts";
import { demoRowId } from "@/lib/redial/demo-ara";
import { applyRoute, outboundRowId } from "@/lib/outbound/call";
import { tryLineId } from "@/lib/redial/try-live";
import { cleanCollected, isRoute, treeTestRunId } from "@/lib/flows/tree-test";
import { reviewCall } from "@/lib/redial/protection";
import type { Category, Turn } from "@/lib/redial/types";
import { redialUsage } from "@/lib/redial/usage";
import { createAdminClient } from "@/lib/supabase/admin";

// The voice gateway reports a call's outcome (signed). Sent when the
// assistant saves details, asks to connect, or the stream ends. Only calls
// that are still being screened can be changed, except the AI time, which
// is recorded once at the end and may trigger a low-minutes notification.
// `turn` is one line of the live transcript, sent as it's spoken.
// `direction` says the gateway has given a private direction to the AI.
// The final report (with aiSeconds) also starts the fraud-protection review.

type Body = {
  callId?: string; connect?: boolean; route?: string; collected?: Record<string, unknown>; transcript?: Turn[]; aiSeconds?: number; turn?: Turn; direction?: { id?: string };
  details?: { caller_name?: string; purpose?: string; message?: string; callback_number?: string; category?: string; urgency?: string; summary?: string };
};

const CATEGORIES: Category[] = ["personal", "business", "sales", "spam", "unknown"];
const clip = (v: unknown, n: number) => (typeof v === "string" && v.trim() ? v.trim().slice(0, n) : null);

export async function POST(req: Request) {
  const body = (await verifyGateway(req)) as Body | null;
  const demo = body?.callId ? demoRowId(body.callId) : null;
  if (body && demo) return demoResult(demo, body);
  // A practice call from the dashboard: nothing is kept.
  if (body?.callId && tryLineId(body.callId)) return Response.json({ ok: true });
  const outbound = body?.callId ? outboundRowId(body.callId) : null;
  if (body && outbound) return outboundResult(outbound, body);
  // A studio test call's AI step: keep only its choice, on the test run.
  const treeRun = body?.callId ? treeTestRunId(body.callId) : null;
  if (body && treeRun) return treeTestResult(treeRun, body);
  if (!body?.callId || !isUuid(body.callId)) return Response.json({ error: "Not allowed." }, { status: 403 });
  const db = createAdminClient();
  if (body.turn) return liveTurn(db, body.callId, body.turn);
  if (body.direction) {
    if (isUuid(body.direction.id ?? "")) {
      await db.from("redial_live_directions").update({ status: "delivered", delivered_at: new Date().toISOString() })
        .eq("id", body.direction.id!).eq("call_id", body.callId).eq("status", "sending");
    }
    return Response.json({ ok: true });
  }
  if (typeof body.aiSeconds === "number" && body.aiSeconds > 0) {
    await recordAiTime(db, body.callId, Math.min(3600, Math.round(body.aiSeconds)));
    // The assistant is done: a second read of the call for missed scam signs
    // (runs after this response, once the transcript below is saved).
    const callId = body.callId;
    // A likely scam (live or from the review) then alerts the trusted contacts, once.
    after(async () => {
      await reviewCall(db, callId).catch((e) => console.error("[protection review]", e));
      await alertScam(db, callId).catch((e) => console.error("[protection alert]", e));
    });
  }
  const patch: Record<string, unknown> = {};
  if (Array.isArray(body.transcript)) {
    patch.transcript = body.transcript.filter((t) => (t.role === "caller" || t.role === "assistant") && typeof t.text === "string")
      .slice(-200).map((t) => ({ role: t.role, text: t.text.slice(0, 2000) }));
  }
  if (body.details) {
    const d = body.details;
    Object.assign(patch, {
      caller_name: clip(d.caller_name, 120), purpose: clip(d.purpose, 1000), message: clip(d.message, 10000), callback_number: clip(d.callback_number, 40),
      category: CATEGORIES.includes(d.category as Category) ? d.category : "unknown", urgency: ["low", "normal", "high"].includes(d.urgency ?? "") ? d.urgency : "normal",
      summary: clip(d.summary, 2000) ?? clip(d.purpose, 2000) ?? "Screened call",
    });
  }
  if (body.connect) patch.connect_requested = true;
  // A call tree's AI step chose where the call goes next (see flows/ai-routes.ts).
  if (isRoute(body.route)) patch.flow_route = body.route;
  // AI collect: the details the caller gave (plain text values only).
  const collected = cleanCollected(body.collected);
  if (collected) patch.flow_collected = collected;
  if (!Object.keys(patch).length) return Response.json({ ok: true });
  // A call taken over from the assistant (Gavel) still gets its transcript
  // up to that point, but nothing the assistant decided.
  if (patch.transcript) await db.from("redial_calls").update({ transcript: patch.transcript }).eq("id", body.callId).eq("status", "connected");
  const { error } = await db.from("redial_calls").update(patch).eq("id", body.callId).eq("status", "screening");
  if (error) return Response.json({ error: error.message }, { status: 500 });
  return Response.json({ ok: true });
}

async function liveTurn(db: ReturnType<typeof createAdminClient>, callId: string, t: Turn) {
  const text = typeof t.text === "string" ? t.text.trim().slice(0, 2000) : "";
  if (!text || (t.role !== "caller" && t.role !== "assistant")) return Response.json({ ok: true });
  const { data: call } = await db.from("redial_calls").select("line_id").eq("id", callId).eq("status", "screening").maybeSingle();
  if (call) await db.from("redial_live_turns").insert({ call_id: callId, line_id: call.line_id, role: t.role, text });
  return Response.json({ ok: true });
}

// Saves the call's AI time once, then warns the owner at 80% and 100% of the
// month's screening minutes (one notification per level per month).
async function recordAiTime(db: ReturnType<typeof createAdminClient>, callId: string, seconds: number) {
  const { data: call } = await db.from("redial_calls").update({ ai_seconds: seconds }).eq("id", callId).is("ai_seconds", null).select("owner_id").maybeSingle();
  if (!call) return;
  const usage = await redialUsage(db, call.owner_id);
  if (!usage || !usage.allowance) return;
  const level = usage.used_minutes >= usage.allowance ? 100 : usage.used_minutes >= usage.allowance * 0.8 ? 80 : 0;
  if (!level) return;
  const period = usage.period_start.slice(0, 7);
  const { count } = await db.from("notifications").select("id", { count: "exact", head: true })
    .eq("user_id", call.owner_id).eq("type", "redial_usage").eq("data->>period", period).eq("data->>level", String(level));
  if (count) return;
  await db.from("notifications").insert({
    user_id: call.owner_id, type: "redial_usage", url: "/calls",
    title: level === 100 ? "Your screening minutes are used up" : "You've used 80% of your screening minutes",
    body: level === 100
      ? "Unknown callers go to voicemail until next month. Add minutes or upgrade to keep your assistant answering."
      : `${usage.used_minutes} of ${usage.allowance} minutes used this month.`,
    data: { period, level: String(level) },
  });
}

// An outbound AI call: live lines, the summary, how it ended (route_call or
// a booking), the final transcript and the AI time.
async function outboundResult(id: string, body: Body) {
  const db = createAdminClient();
  if (body.turn) return liveTurn(db, id, body.turn);
  if (body.direction) return Response.json({ ok: true });
  if (typeof body.aiSeconds === "number" && body.aiSeconds > 0) await recordAiTime(db, id, Math.min(3600, Math.round(body.aiSeconds)));
  const patch: Record<string, unknown> = {};
  if (Array.isArray(body.transcript)) {
    patch.transcript = body.transcript.filter((t) => (t.role === "caller" || t.role === "assistant") && typeof t.text === "string")
      .slice(-200).map((t) => ({ role: t.role, text: t.text.slice(0, 2000) }));
  }
  if (body.details) {
    const d = body.details;
    Object.assign(patch, { summary: clip(d.summary, 2000), caller_name: clip(d.caller_name, 120), ...(clip(d.message, 10000) ? { message: clip(d.message, 10000) } : {}) });
  }
  if (Object.keys(patch).length) await db.from("redial_calls").update(patch).eq("id", id).eq("direction", "outbound");
  if (isRoute(body.route)) {
    const collected = cleanCollected(body.collected) as Record<string, string> | null;
    await applyRoute(db, id, body.route!, collected).catch((e) => console.error("[outbound result]", e));
  }
  return Response.json({ ok: true });
}

// The homepage demo call: keep the final transcript; the end report (with
// aiSeconds) marks it completed. Live lines and decisions aren't used.
async function demoResult(id: string, body: Body) {
  const patch: Record<string, unknown> = {};
  if (Array.isArray(body.transcript)) {
    patch.transcript = body.transcript.filter((t) => (t.role === "caller" || t.role === "assistant") && typeof t.text === "string")
      .slice(-100).map((t) => ({ role: t.role, text: t.text.slice(0, 2000) }));
  }
  if (typeof body.aiSeconds === "number") patch.status = "completed";
  if (Object.keys(patch).length) await createAdminClient().from("demo_calls").update(patch).eq("id", id).eq("status", "calling");
  return Response.json({ ok: true });
}

// A studio test call's AI step chose a path (runner.ts picks it up on "aitest").
async function treeTestResult(runId: string, body: Body) {
  if (!isRoute(body.route)) return Response.json({ ok: true });
  const db = createAdminClient();
  const { data: run } = await db.from("call_flow_runs").select("vars, version_id").eq("id", runId).maybeSingle();
  if (!run || run.version_id) return Response.json({ ok: true });
  const vars = run.vars as { flow?: Record<string, string> };
  vars.flow = { ...vars.flow, ai_result: JSON.stringify({ route: body.route, collected: cleanCollected(body.collected) ?? undefined }) };
  await db.from("call_flow_runs").update({ vars }).eq("id", runId);
  return Response.json({ ok: true });
}
