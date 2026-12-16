import { outboundRowId, outboundTool } from "@/lib/outbound/call";
import { verifyGateway } from "@/lib/redial/gateway";
import { createAdminClient } from "@/lib/supabase/admin";

// A live tool the AI used mid-call (signed by the voice gateway). The answer
// goes straight back to the AI and the conversation carries on. Only outbound
// AI calls use these so far: book_appointment, send_text_confirmation.

type Body = { callId?: string; tool?: string; args?: Record<string, unknown> };

export async function POST(req: Request) {
  const body = (await verifyGateway(req)) as Body | null;
  const id = body?.callId ? outboundRowId(body.callId) : null;
  if (!body || !id || typeof body.tool !== "string") return Response.json({ error: "Not allowed." }, { status: 403 });
  const args = body.args && typeof body.args === "object" ? body.args : {};
  const out = await outboundTool(createAdminClient(), id, body.tool, args).catch((e) => {
    console.error("[redial tool]", body.tool, e);
    return { error: "That didn't work. Say someone from the team will follow up." };
  });
  return Response.json(out);
}
