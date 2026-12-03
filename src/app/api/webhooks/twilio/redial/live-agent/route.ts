import { twiml, verifyTwilio, xml } from "@/lib/comms/twilio";
import { isUuid } from "@/lib/data";
import { handoffFor, ringLiveAgent } from "@/lib/live-agents/handoff";
import { redialUrl, voicemail } from "@/lib/redial/twiml";
import { createAdminClient } from "@/lib/supabase/admin";

// Live Agent calls (signed by Twilio):
// * step=leg: the agent's browser answered or hung up (&s=<session>). A
//   transferred call skips the Dial action, so this closes the session.
// * step=start: the caller is being transferred; ring the person (&t=<transfer>).
// * step=whisper / accept: the person hears who and why, and presses 1.
// * step=done: taken, or nobody took it, so ring the agent again.

export async function POST(req: Request) {
  const p = await verifyTwilio(req);
  if (!p) return new Response("Invalid signature", { status: 403 });
  const q = new URL(req.url).searchParams;
  const step = q.get("step");
  const db = createAdminClient();
  const now = new Date().toISOString();

  if (step === "leg") {
    const s = q.get("s") ?? "";
    if (isUuid(s)) {
      if (p.CallStatus === "in-progress" || p.CallStatus === "answered") await db.from("live_agent_call_sessions").update({ answered_at: now }).eq("id", s).is("answered_at", null);
      // Only answered calls: a missed one is closed by the Dial action.
      else if (p.CallStatus === "completed") await db.from("live_agent_call_sessions").update({
        status: "answered", ended_at: now, billable_seconds: Math.max(0, Number(p.CallDuration ?? 0) || 0),
      }).eq("id", s).is("ended_at", null).not("answered_at", "is", null);
    }
    return new Response(null, { status: 204 });
  }

  const id = q.get("t") ?? "";
  if (!isUuid(id)) return twiml("<Hangup/>");
  const { data } = await db.from("live_agent_transfers").select(`id, status, note, person_id, person_name, workspace_id, redial_call_id,
    session:live_agent_call_sessions (engagement_id, caller_number, engagement:live_agent_engagements (live_agents (display_name), live_agent_threads (business_name))),
    call:redial_calls (redial_lines (number))`).eq("id", id).maybeSingle();
  type T = {
    id: string; status: string; note: string; person_id: string; person_name: string; workspace_id: string; redial_call_id: string;
    session: { engagement_id: string; caller_number: string | null; engagement: { live_agents: { display_name: string } | null; live_agent_threads: { business_name: string } | null } | null } | null;
    call: { redial_lines: { number: string } | null } | null;
  };
  const t = data as unknown as T | null;
  const from = t?.call?.redial_lines?.number;
  if (!t || !t.session || !from) return twiml("<Hangup/>");
  const next = (s: string) => xml(redialUrl("live-agent", t.redial_call_id, `&t=${t.id}&step=${s}`));
  const end = (status: string) => db.from("live_agent_transfers").update({ status, ended_at: now }).eq("id", t.id).is("ended_at", null);

  // Nobody took it: back to the same agent, then a message.
  const back = async () => {
    const h = await handoffFor(db, t.session!.engagement_id);
    const ring = h ? await ringLiveAgent(db, h, { callId: t.redial_call_id, lineNumber: from, caller: t.session!.caller_number, reason: `${t.person_name} didn't take the transfer` }) : null;
    if (ring) return twiml(ring);
    await db.from("redial_calls").update({ status: "missed", reason: "Transfer not answered" }).eq("id", t.redial_call_id);
    return twiml(voicemail(t.redial_call_id, "Sorry, no one can take your call right now. Please leave your name, number and a message after the tone."));
  };

  if (step === "start") {
    const { data: go } = await db.from("live_agent_transfers").update({ status: "ringing" }).eq("id", t.id).eq("status", "starting").select("id").maybeSingle();
    if (!go) return twiml("<Hangup/>");
    const { data: n } = await db.from("live_agent_playbook_numbers").select("number").eq("workspace_id", t.workspace_id).eq("person_id", t.person_id).maybeSingle();
    if (!n) { await end("no_answer"); return back(); }
    return twiml(`<Say>One moment while I connect you.</Say><Dial timeout="20" callerId="${xml(from)}" action="${next("done")}"><Number url="${next("whisper")}">${xml(n.number)}</Number></Dial>`);
  }
  if (step === "whisper") {
    if (t.status !== "ringing") return twiml("<Hangup/>");
    const e = t.session.engagement;
    const say = `Call for ${e?.live_agent_threads?.business_name ?? "your business"}, from your Live Agent ${e?.live_agents?.display_name ?? ""}. ${t.note}`;
    return twiml(`<Gather numDigits="1" timeout="8" action="${next("accept")}"><Say>${xml(say)} Press 1 to take the call.</Say></Gather><Hangup/>`);
  }
  if (step === "accept") {
    if (p.Digits !== "1") return twiml("<Hangup/>");
    const { data: ok } = await db.from("live_agent_transfers").update({ status: "accepted" }).eq("id", t.id).eq("status", "ringing").select("id").maybeSingle();
    if (ok) await db.from("redial_calls").update({ status: "connected", reason: `Live Agent transferred to ${t.person_name}` }).eq("id", t.redial_call_id);
    return twiml(ok ? "" : "<Hangup/>");
  }
  if (step === "done") {
    if (t.status === "accepted") {
      await end("completed");
      await db.from("redial_calls").update({ ended_at: now }).eq("id", t.redial_call_id);
      return twiml("<Hangup/>");
    }
    // Asked for once only: a repeat of this webhook must not ring twice.
    const { data: first } = await db.from("live_agent_transfers").update({ status: "no_answer", ended_at: now }).eq("id", t.id).eq("status", "ringing").select("id").maybeSingle();
    return first ? back() : twiml("<Hangup/>");
  }
  return twiml("<Hangup/>");
}
