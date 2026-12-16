import { after } from "next/server";
import { deleteRecording, twilioRequest, twiml, verifyTwilio, xml } from "@/lib/comms/twilio";
import { isUuid } from "@/lib/data";
import { sayVoice } from "@/lib/flows/voices";
import { callContext, callScript, finishOutboundCall, linkOutboundRecording, outboundCallId } from "@/lib/outbound/call";
import { answeredLikeAPerson } from "@/lib/outbound/script";
import { saveCallRecording } from "@/lib/redial/call-log";
import { callToken, gatewayConfig } from "@/lib/redial/gateway";
import { agentStream } from "@/lib/redial/twiml";
import { createAdminClient } from "@/lib/supabase/admin";

// Outbound AI calls (signed by Twilio). Every request carries ?target=<id>.
// * no step: the person answered. The call row and its call-tree run are
//   made, and the audio streams to the voice gateway as "outbound_<call>".
// * step=amd: answering-machine detection finished (async, after the beep).
//   On a machine, the call switches to the voicemail message, or hangs up,
//   unless a real conversation is already under way (see talking()).
// * step=status: the call ended: outcome, retries, timeline, notification.
// * step=recording: the recording becomes an Echo recording.

export const maxDuration = 300;

export async function POST(req: Request) {
  const p = await verifyTwilio(req);
  if (!p) return new Response("Invalid signature", { status: 403 });
  const url = new URL(req.url);
  const targetId = url.searchParams.get("target") ?? "";
  const step = url.searchParams.get("step") ?? "answer";
  if (!isUuid(targetId)) return step === "answer" ? twiml("<Hangup/>") : new Response(null, { status: 204 });
  const db = createAdminClient();

  if (step === "status") {
    console.log("[outbound-ai] ended", targetId, p.CallStatus, p.CallDuration ?? "");
    after(() => finishOutboundCall(db, targetId, p).catch((e) => console.error("[outbound-ai] finish", e)));
    return new Response(null, { status: 204 });
  }

  if (step === "recording") {
    const { data: call } = await db.from("redial_calls").select("id").eq("twilio_sid", p.CallSid ?? "").maybeSingle();
    const seconds = Number(p.RecordingDuration ?? 0) || 0;
    if (!call || p.RecordingStatus !== "completed" || !p.RecordingUrl) return new Response(null, { status: 204 });
    if (seconds >= 2) {
      after(async () => {
        await saveCallRecording(db, call.id, p.RecordingUrl, p.RecordingSid, seconds).catch((e) => console.error("[outbound-ai] recording", e));
        await linkOutboundRecording(db, p.CallSid!);
      });
    } else if (p.RecordingSid) after(() => deleteRecording(p.RecordingSid));
    return new Response(null, { status: 204 });
  }

  if (step === "amd") {
    const by = p.AnsweredBy ?? "";
    console.log("[outbound-ai] answered by", targetId, by);
    if (!by.startsWith("machine") && by !== "fax") return new Response(null, { status: 204 });
    if (p.CallSid && await talking(db, p.CallSid)) {
      console.log("[outbound-ai] machine verdict ignored: a conversation is under way", targetId, by);
      return new Response(null, { status: 204 });
    }
    const s = await callScript(db, targetId);
    const message = by !== "fax" && s?.ctx.campaign.voicemail === "message" ? (s.ctx.campaign.voicemail_message?.trim() || s.script.voicemail?.text || "") : "";
    // The machine takes over from the AI: say the message after the beep, or just hang up.
    const voice = sayVoice({ provider: "xai", id: s?.ctx.campaign.voice || s?.ctx.line.voice || "ara" });
    const body = message
      ? `<Response><Pause length="1"/><Say${voice ? ` voice="${xml(voice)}"` : ""}>${xml(message)}</Say><Hangup/></Response>`
      : "<Response><Hangup/></Response>";
    if (p.CallSid) await twilioRequest(`/Calls/${p.CallSid}.json`, { Twiml: body });
    const outcome = by === "fax" ? "wrong_number" : message ? "voicemail" : "no_answer";
    await db.from("outbound_targets").update({ outcome }).eq("id", targetId);
    if (p.CallSid) await db.from("redial_calls").update({ outcome, ...(message ? { message: `Left a voicemail: ${message}`.slice(0, 10000) } : {}) }).eq("twilio_sid", p.CallSid);
    return new Response(null, { status: 204 });
  }

  // Answered: make the call row, then hand the audio to the AI.
  const ctx = await callContext(db, targetId);
  const { url: gateway, secret, ready } = await gatewayConfig();
  const why = !ctx ? "setup incomplete" : ctx.target.status !== "calling" ? `target ${ctx.target.status}` : !ready || !gateway || !secret ? "gateway not set up" : null;
  console.log("[outbound-ai] answered", targetId, why ?? "connecting to gateway");
  if (why || !ctx || !gateway || !secret || !p.CallSid) {
    await db.from("outbound_targets").update({ status: "failed", skip_reason: why ?? "no call id" }).eq("id", targetId).eq("status", "calling");
    return twiml("<Hangup/>");
  }
  const who = ctx.vars.contact?.name ?? "";
  const { data: call, error } = await db.from("redial_calls").upsert({
    line_id: ctx.line.id, owner_id: ctx.line.owner_id, twilio_sid: p.CallSid, direction: "outbound", status: "screening",
    from_number: ctx.line.number, to_number: ctx.target.phone, caller_name: who.slice(0, 120) || null,
    reason: `Outbound: ${ctx.campaign.name}`.slice(0, 200), campaign_id: ctx.campaign.id, target_id: targetId,
  }, { onConflict: "twilio_sid" }).select("id").single();
  if (error || !call) {
    console.error("[outbound-ai] call row", error?.message);
    return twiml("<Hangup/>");
  }
  await Promise.all([
    db.from("outbound_targets").update({ last_call_id: call.id }).eq("id", targetId),
    db.from("call_flow_runs").insert({
      flow_id: ctx.flowId, version_id: ctx.versionId, line_id: ctx.line.id, call_id: call.id, call_sid: p.CallSid, from_number: ctx.line.number,
      vars: { ...ctx.vars, flow: {} }, current_node: ctx.flow.start,
    }),
  ]);
  return twiml(agentStream(gateway, callToken(secret, outboundCallId(call.id))));
}

// Detection expects the person to speak first and briefly; our AI speaks
// first and people answer in full sentences, which can read as a voicemail
// greeting (and a timed-out check still says "machine"). A machine doesn't
// hold a conversation, or answer "This is Dana" and wait: see
// answeredLikeAPerson().
async function talking(db: ReturnType<typeof createAdminClient>, callSid: string) {
  const { data: call } = await db.from("redial_calls").select("id").eq("twilio_sid", callSid).maybeSingle();
  if (!call) return false;
  const { data: turns } = await db.from("redial_live_turns").select("role, text").eq("call_id", call.id).order("created_at").limit(50);
  return answeredLikeAPerson((turns ?? []).map((t) => ({ role: t.role, text: t.text ?? "" })));
}
