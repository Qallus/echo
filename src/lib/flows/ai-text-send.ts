import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import type { Vars } from "./eval";
import { aiTexts, TEXTS_PER_CALL } from "./ai-text";
import { sendFlowMessage } from "./live-blocks";

// send_text on an inbound call tree AI step (the gateway's live tool): text
// the caller one of the block's prepared messages, to the number they're
// calling from. The answer goes straight back to the AI.
export async function sendCallerText(db: SupabaseClient, callId: string, args: Record<string, unknown>) {
  const { data: call } = await db.from("redial_calls").select("id, status, from_number, line:redial_lines(id, number)")
    .eq("id", callId).eq("direction", "inbound").maybeSingle();
  const line = call?.line as unknown as { id: string; number: string } | null;
  if (!call || !line || call.status !== "screening") return { error: "The call is over." };
  const { data: run } = await db.from("call_flow_runs").select("id, vars").eq("call_id", call.id).order("started_at", { ascending: false }).limit(1).maybeSingle();
  const vars = run?.vars as Vars | undefined;
  if (!run || !vars?.flow) return { error: "No texts are set up here. Say someone will follow up." };
  const pick = aiTexts(vars.flow).find((t) => t.id === String(args.which ?? ""));
  if (!pick) return { error: "That text isn't one you can send. Say someone will follow up." };
  const sent = Number(vars.flow.ai_texts_sent) || 0;
  if (sent >= TEXTS_PER_CALL) return { error: "You've already sent the most texts allowed on one call. Say someone will follow up." };
  if (!call.from_number) return { error: "Their number is hidden, so you can't text them. Offer to say it instead, or that someone will follow up." };

  const r = await sendFlowMessage(db, line, vars, { channel: "sms", to: call.from_number, body: pick.body }, call.id);
  if (!r.ok) {
    console.error("[ai text]", call.id, "error" in r ? r.error : "");
    const stopped = "error" in r && r.error === "They replied STOP.";
    return { error: stopped ? "This number opted out of texts, so you can't text it. Offer to say it instead." : "The text didn't go through. Offer to say it instead, or that someone will follow up." };
  }
  vars.flow.ai_texts_sent = String(sent + 1);
  await db.from("call_flow_runs").update({ vars }).eq("id", run.id);
  return { sent: true, text: pick.label };
}
