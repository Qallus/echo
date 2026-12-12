import { after } from "next/server";
import { verifyTwilio } from "@/lib/comms/twilio";
import { textBackMissedCall } from "@/lib/redial/text-back";
import { createAdminClient } from "@/lib/supabase/admin";

// Call status callback for Redial numbers (set as the number's "Call status
// changes" URL). Signed by Twilio. Records the length and closes out calls
// that ended mid-screening (caller hung up), and any call tree run. Then, if
// the line has missed-call text back on, texts a caller nobody answered.

export async function POST(req: Request) {
  const p = await verifyTwilio(req);
  if (!p) return new Response("Invalid signature", { status: 403 });
  if (!p.CallSid || !["completed", "busy", "failed", "no-answer", "canceled"].includes(p.CallStatus ?? "")) return new Response(null, { status: 204 });
  const db = createAdminClient();
  // A call tree run that was still going when the caller hung up.
  await db.from("call_flow_runs").update({ status: "completed", ended_at: new Date().toISOString() }).eq("call_sid", p.CallSid).eq("status", "running");
  const { data: call } = await db.from("redial_calls").select("id, status, ended_at").eq("twilio_sid", p.CallSid).maybeSingle();
  if (!call) return new Response(null, { status: 204 });
  const open = ["ringing", "screening", "connecting"].includes(call.status);
  await db.from("redial_calls").update({
    duration_seconds: Number(p.CallDuration ?? 0) || 0, ended_at: call.ended_at ?? new Date().toISOString(),
    ...(open ? { status: call.status === "screening" ? "completed" : p.CallStatus === "completed" ? "missed" : "failed" } : {}),
  }).eq("id", call.id);
  after(() => textBackMissedCall(db, call.id).catch((e) => console.error("[text back]", e)));
  return new Response(null, { status: 204 });
}
