import { sendCallerText } from "@/lib/flows/ai-text-send";
import { treeTestRunId } from "@/lib/flows/tree-test";
import { isUuid } from "@/lib/data";
import { outboundRowId, outboundTool } from "@/lib/outbound/call";
import { verifyGateway } from "@/lib/redial/gateway";
import { createAdminClient } from "@/lib/supabase/admin";

// A live tool the AI used mid-call (signed by the voice gateway). The answer
// goes straight back to the AI and the conversation carries on.
// * outbound AI calls: book_appointment, send_text_confirmation
// * call tree AI steps on inbound calls: send_text (a studio test call only
//   pretends to send)

type Body = { callId?: string; tool?: string; args?: Record<string, unknown> };

export async function POST(req: Request) {
  const body = (await verifyGateway(req)) as Body | null;
  if (!body || typeof body.callId !== "string" || typeof body.tool !== "string") return Response.json({ error: "Not allowed." }, { status: 403 });
  const args = body.args && typeof body.args === "object" ? body.args : {};
  const failed = (e: unknown) => {
    console.error("[redial tool]", body.tool, e);
    return { error: "That didn't work. Say someone from the team will follow up." };
  };

  const outbound = outboundRowId(body.callId);
  if (outbound) return Response.json(await outboundTool(createAdminClient(), outbound, body.tool, args).catch(failed));
  if (body.tool !== "send_text") return Response.json({ error: "Not allowed." }, { status: 403 });
  if (treeTestRunId(body.callId)) return Response.json({ sent: true, note: "Test call: nothing was actually sent." });
  if (!isUuid(body.callId)) return Response.json({ error: "Not allowed." }, { status: 403 });
  return Response.json(await sendCallerText(createAdminClient(), body.callId, args).catch(failed));
}
