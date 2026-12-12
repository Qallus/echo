import type { SupabaseClient } from "@supabase/supabase-js";
import { twilioSms } from "@/lib/comms/twilio";
import { segmentsOf } from "@/lib/sms/pricing";
import { textBackBody, textBackFrom } from "./assistant-options";

// Missed-call text back. Called (service role) when a Redial call ends.
// If the line has it on and nobody answered, or the caller left a voicemail,
// text the caller once from the line's own number. Never for blocked or scam
// calls, numbers that replied STOP, landlines, or the same caller twice in a
// day. Every text counts against the owner's texts like any other.
// Each call is claimed once (text_back_at), so retried webhooks can't double
// send; text_back_note says what happened, for the call log.

const DAY = 24 * 3600 * 1000;

export async function textBackMissedCall(db: SupabaseClient, callId: string) {
  const { data: call } = await db.from("redial_calls")
    .select("id, status, summary, reason, verdict, category, line_type, from_number, text_back_at, line:redial_lines(id, owner_id, number, label, paused, text_back, text_back_message)")
    .eq("id", callId).maybeSingle();
  const line = call?.line as unknown as { id: string; owner_id: string; number: string; label: string; paused: boolean; text_back: boolean; text_back_message: string | null } | null;
  if (!call || !line?.text_back || line.paused || call.text_back_at) return;

  // Only calls nobody handled: missed, or a voicemail (a message without the
  // assistant's summary). Call trees, scams and spam are left alone.
  const missed = call.status === "missed" || (call.status === "message" && !call.summary);
  if (!missed || call.verdict === "likely_scam" || call.category === "spam" || /^Call tree/.test(call.reason ?? "")) return;
  const to = call.from_number ?? "";
  if (!/^\+1\d{10}$/.test(to) || to === line.number) return;

  const skip = async (note: string) => {
    await db.from("redial_calls").update({ text_back_note: note }).eq("id", call.id).is("text_back_at", null);
  };
  if (call.line_type === "landline") return skip("Not texted: the caller is on a landline");

  const [{ data: blocked }, { data: stop }, { data: recent }] = await Promise.all([
    db.from("redial_list_entries").select("id").eq("line_id", line.id).eq("number", to).eq("kind", "block").limit(1),
    db.from("phone_opt_outs").select("number").eq("number", to).limit(1),
    db.from("redial_calls").select("id").eq("line_id", line.id).eq("from_number", to)
      .gte("text_back_at", new Date(Date.now() - DAY).toISOString()).limit(1),
  ]);
  if (blocked?.length) return;
  if (stop?.length) return skip("Not texted: they replied STOP before");
  if (recent?.length) return skip("Not texted: already texted them today");

  const { data: owner } = await db.from("profiles").select("full_name, company").eq("id", line.owner_id).maybeSingle();
  const first = owner?.full_name?.trim().split(/\s+/)[0] ?? "";
  const body = textBackBody(line.text_back_message, textBackFrom(owner?.company, first));
  const segments = segmentsOf(body);
  const { data: usage } = await db.rpc("sms_line_usage", { p_line: line.id });
  if (usage && Number((usage as { remaining?: number }).remaining ?? 0) < segments) return skip("Not texted: out of texts this month");

  // Claim the call so a retried webhook can't send twice.
  const { data: claimed } = await db.from("redial_calls").update({ text_back_at: new Date().toISOString(), text_back_note: "Sending" })
    .eq("id", call.id).is("text_back_at", null).select("id");
  if (!claimed?.length) return;

  const res = await twilioSms(to, body, line.number);
  await db.from("phone_messages").insert({
    direction: "outbound", from_number: line.number, to_number: to, body, line_id: line.id, segments, sent_by: null,
    status: res.ok ? res.status ?? "sent" : "failed", error: res.ok ? null : (res.error ?? "Not sent").slice(0, 500), twilio_sid: res.sid ?? null,
  });
  await db.from("redial_calls").update({
    text_back_note: res.ok ? "Texted them back" : `Text back failed: ${res.error ?? "not sent"}`.slice(0, 200),
  }).eq("id", call.id);
  if (!res.ok) console.error("[text back]", call.id, res.error);
}

// A caller replied CALL (or "call me") to a line: add a call back for the
// owner, once per caller while one is still open. Returns the reply to send.
const CALL_WORDS = new Set(["CALL", "CALL ME", "CALLBACK", "CALL BACK", "CALL ME BACK", "PLEASE CALL", "PLEASE CALL ME"]);
export function isCallRequest(text: string) {
  return CALL_WORDS.has(text.trim().toUpperCase().replace(/[.!?]+$/, ""));
}

export async function requestCallBack(db: SupabaseClient, line: { id: string; owner_id: string }, from: string): Promise<string> {
  const { data: open } = await db.from("redial_callbacks").select("id").eq("line_id", line.id).eq("number", from).is("done_at", null).limit(1);
  if (!open?.length) {
    const { data: lastCall } = await db.from("redial_calls").select("id, caller_name").eq("line_id", line.id).eq("from_number", from)
      .order("started_at", { ascending: false }).limit(1).maybeSingle();
    const { error } = await db.from("redial_callbacks").insert({
      owner_id: line.owner_id, line_id: line.id, call_id: lastCall?.id ?? null, name: lastCall?.caller_name ?? null,
      number: from, due_at: new Date().toISOString(), note: "Asked for a call back by text.",
    });
    if (error) { console.error("[call back request]", error.message); return ""; }
    await db.from("notifications").insert({
      user_id: line.owner_id, type: "callback_requested", title: `${lastCall?.caller_name ?? from} asked for a call back`.slice(0, 200),
      body: `They replied CALL to your text. Their number: ${from}`, url: "/calls", data: { line_id: line.id, from },
    });
  }
  return "Thanks! We'll call you back as soon as we can.";
}
