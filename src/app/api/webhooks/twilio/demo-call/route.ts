import { twiml, verifyTwilio } from "@/lib/comms/twilio";
import { isUuid } from "@/lib/data";
import { demoCallId } from "@/lib/redial/demo-ara";
import { callToken, gatewayConfig } from "@/lib/redial/gateway";
import { agentStream } from "@/lib/redial/twiml";
import { createAdminClient } from "@/lib/supabase/admin";

// The homepage demo call (signed by Twilio).
// * first request: the visitor answered. A person gets Ara (the call's audio
//   streams to the voice gateway); a voicemail greeting gets a hang-up.
// * step=status: the call ended. One that never reached Ara is marked failed;
//   a finished conversation is marked completed by the gateway's report.

export async function POST(req: Request) {
  const p = await verifyTwilio(req);
  if (!p) return new Response("Invalid signature", { status: 403 });
  const url = new URL(req.url);
  const id = url.searchParams.get("demo") ?? "";
  const status = url.searchParams.get("step") === "status";
  if (!isUuid(id)) return status ? new Response(null, { status: 204 }) : twiml("<Hangup/>");
  const db = createAdminClient();

  if (status) {
    const reached = p.CallStatus === "completed" && !String(p.AnsweredBy ?? "").startsWith("machine");
    if (!reached) await db.from("demo_calls").update({ status: "failed" }).eq("id", id).eq("status", "calling");
    return new Response(null, { status: 204 });
  }

  const { data: row } = await db.from("demo_calls").select("status, call_sid").eq("id", id).maybeSingle();
  const { url: gateway, secret, ready } = await gatewayConfig();
  const machine = /^(machine|fax)/.test(String(p.AnsweredBy ?? ""));
  if (!row || row.status !== "calling" || (row.call_sid && row.call_sid !== p.CallSid) || machine || !ready || !gateway || !secret) {
    if (row?.status === "calling") await db.from("demo_calls").update({ status: "failed" }).eq("id", id).eq("status", "calling");
    return twiml("<Hangup/>");
  }
  return twiml(agentStream(gateway, callToken(secret, demoCallId(id))));
}
