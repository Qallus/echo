import { twiml, verifyTwilio, xml } from "@/lib/comms/twilio";
import { isUuid } from "@/lib/data";
import { siteUrl } from "@/lib/notify/senders";
import { createAdminClient } from "@/lib/supabase/admin";

// "Call me, then connect" (an automation block, placeBridgeCall). Redial rings
// a teammate from the line's number; they hear who it's for and press 1, then
// Redial dials the contact showing the line's number. Signed by Twilio.
// Steps: answer (the teammate picked up), press (their key), dial (the
// contact's leg ended), status (the teammate's leg ended). Setting ended_at
// fires the call_ended event the automation is waiting for.

const hook = (id: string, step: string) => xml(siteUrl(`/api/webhooks/twilio/redial/bridge?call=${id}&step=${step}`));
const DIAL_STATUS: Record<string, string> = { completed: "connected", answered: "connected", "no-answer": "missed", busy: "missed", failed: "failed", canceled: "missed" };

export async function POST(req: Request) {
  const p = await verifyTwilio(req);
  if (!p) return new Response("Invalid signature", { status: 403 });
  const url = new URL(req.url);
  const id = url.searchParams.get("call") ?? "";
  const step = url.searchParams.get("step") ?? "";
  const done = step === "status" ? () => new Response(null, { status: 204 }) : () => twiml("<Hangup/>");
  if (!isUuid(id)) return done();
  const db = createAdminClient();
  const { data: call } = await db.from("redial_calls").select("id, status, from_number, to_number, purpose, ended_at")
    .eq("id", id).eq("direction", "outbound").eq("reason", "Automation: call me, then connect").maybeSingle();
  if (!call?.to_number || !call.from_number) return done();
  const now = new Date().toISOString();
  const close = (patch: Record<string, unknown>) => db.from("redial_calls").update({ ended_at: now, ...patch }).eq("id", id).is("ended_at", null);

  if (step === "status") {
    // The teammate's leg ended. Close the call if the contact's leg didn't already.
    if (!call.ended_at) {
      await close(call.status === "ringing" ? { status: "missed", outcome: "teammate_no_answer", duration_seconds: 0 }
        : call.status === "connecting" ? { status: "missed", outcome: "no_answer", duration_seconds: 0 } : {});
    }
    return done();
  }
  if (call.ended_at || !["ringing", "connecting"].includes(call.status)) return done();

  if (step === "answer") {
    return twiml(`<Gather numDigits="1" timeout="8" action="${hook(id, "press")}"><Say>${xml(call.purpose || "Redial automation call.")} Press 1 to connect.</Say></Gather><Say>No key pressed. Goodbye.</Say><Hangup/>`);
  }
  if (step === "press") {
    if (p.Digits !== "1") {
      await close({ status: "missed", outcome: "declined", duration_seconds: 0 });
      return twiml("<Say>Call canceled.</Say><Hangup/>");
    }
    await db.from("redial_calls").update({ status: "connecting" }).eq("id", id);
    return twiml(`<Dial callerId="${xml(call.from_number)}" timeout="30" action="${hook(id, "dial")}"><Number>${xml(call.to_number)}</Number></Dial>`);
  }
  if (step === "dial") {
    const status = DIAL_STATUS[p.DialCallStatus ?? ""] ?? "failed";
    await close({ status, duration_seconds: Number(p.DialCallDuration ?? 0) || 0, outcome: status === "missed" ? "no_answer" : null });
    return twiml(status === "connected" ? "<Hangup/>" : "<Say>They didn't answer.</Say><Hangup/>");
  }
  return done();
}
