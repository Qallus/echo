import { twiml, verifyTwilio } from "@/lib/comms/twilio";
import { isUuid } from "@/lib/data";
import { demoCallId } from "@/lib/redial/demo-ara";
import { callToken, gatewayConfig } from "@/lib/redial/gateway";
import { agentStream } from "@/lib/redial/twiml";
import { createAdminClient } from "@/lib/supabase/admin";

// The homepage demo call (signed by Twilio).
// * first request: the visitor answered. The call's audio streams to the
//   voice gateway, where Redial's AI assistant talks with them.
// Each decision is logged ([demo-call]) so a failed call shows why.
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
    console.log("[demo-call] ended", id, p.CallStatus, p.CallDuration ?? "");
    if (p.CallStatus !== "completed") await db.from("demo_calls").update({ status: "failed" }).eq("id", id).eq("status", "calling");
    return new Response(null, { status: 204 });
  }

  const { data: row } = await db.from("demo_calls").select("status, call_sid").eq("id", id).maybeSingle();
  const { url: gateway, secret, ready } = await gatewayConfig();
  const why = !row ? "no request" : row.status !== "calling" ? `status ${row.status}` : row.call_sid && row.call_sid !== p.CallSid ? "other call"
    : !ready || !gateway || !secret ? "gateway not set up" : null;
  console.log("[demo-call] answered", id, why ?? "connecting to gateway");
  if (why || !gateway || !secret) {
    if (row?.status === "calling") await db.from("demo_calls").update({ status: "failed" }).eq("id", id).eq("status", "calling");
    return twiml("<Hangup/>");
  }
  return twiml(agentStream(gateway, callToken(secret, demoCallId(id))));
}
