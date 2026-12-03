import "server-only";
import { deleteRecording, fetchRecording, twilioRequest } from "@/lib/comms/twilio";
import { minutesUp, parseRates, total, type CallRates, type CostItem } from "@/lib/redial/costs";
import { workspacesFor } from "@/lib/line/server";
import type { createAdminClient } from "@/lib/supabase/admin";
import { runTranscription } from "@/lib/transcription/run";

// The Redial call log (webhooks, service role): conversation recordings saved
// as Echo recordings (transcript, summary, action items, Ask AI) in the line
// owner's Personal workspace, and what each call cost.

type Db = ReturnType<typeof createAdminClient>;
const pretty = (n: string | null | undefined) => (n ? n.replace(/^\+1(\d{3})(\d{3})(\d{4})$/, "($1) $2-$3") : "unknown number");

export async function saveCallRecording(db: Db, callId: string, recordingUrl: string, recordingSid: string | undefined, seconds: number) {
  const { data: call } = await db.from("redial_calls").select("id, owner_id, direction, from_number, to_number, caller_name, caller_id_name, recording_id")
    .eq("id", callId).maybeSingle();
  if (!call || call.recording_id) return;
  const workspaceId = (await workspacesFor(db, call.owner_id)).personal?.id;
  if (!workspaceId) { console.error("[redial recording] no workspace for", callId); return; }
  const audio = await fetchRecording(recordingUrl);
  if (!audio) { console.error("[redial recording] couldn't download", callId); return; }

  const title = call.direction === "outbound"
    ? `Call with ${pretty(call.to_number)}`
    : `Call from ${call.caller_name || call.caller_id_name || pretty(call.from_number)}`;
  const { data: rec, error } = await db.from("recordings").insert({
    workspace_id: workspaceId, created_by: call.owner_id, title, source: "phone_call", duration_sec: Math.max(0, Math.round(seconds)), status: "processing",
  }).select("id").single();
  if (error || !rec) { console.error("[redial recording] row", error?.message); return; }
  const path = `${workspaceId}/${rec.id}/call.mp3`;
  const up = await db.storage.from("recordings").upload(path, audio, { contentType: "audio/mpeg", upsert: false });
  if (up.error) {
    console.error("[redial recording] upload", up.error.message);
    await db.from("recordings").delete().eq("id", rec.id);
    return;
  }
  await db.from("recordings").update({ storage_path: path }).eq("id", rec.id);
  await db.from("redial_calls").update({ recording_id: rec.id }).eq("id", callId);
  if (recordingSid) await deleteRecording(recordingSid);
  await runTranscription(db, rec.id);
}

// What each call cost Redial (staff only, redial_call_costs), from the comms
// cron: calls that ended over two minutes ago. Twilio can take hours to price
// an answered leg, so it's worked out from the rates first ("waiting") and
// checked again every half hour, for a week, until Twilio's price replaces it.
export async function fillCallCosts(db: Db, limit = 25): Promise<number> {
  const ago = (ms: number) => new Date(Date.now() - ms).toISOString();
  const cols = "id, twilio_sid, direction, duration_seconds, ai_seconds, line_type, caller_id_name, recording_path, ended_at, recording:recordings!redial_calls_recording_id_fkey(duration_sec), live:redial_live_sessions(agent_call_sid, people:redial_live_participants(call_sid, joined_at, left_at))";
  const [fresh, again, { data: setting }] = await Promise.all([
    db.from("redial_calls").select(`${cols}, redial_call_costs(call_id)`).is("redial_call_costs", null).not("twilio_sid", "is", null)
      .lt("ended_at", ago(2 * 60_000)).gt("ended_at", ago(60 * DAY)).order("cost_checked_at", { ascending: true, nullsFirst: true }).limit(limit),
    db.from("redial_calls").select(`${cols}, redial_call_costs!inner(call_id)`).contains("redial_call_costs.items", JSON.stringify([{ source: "waiting" }]))
      .lt("cost_checked_at", ago(30 * 60_000)).order("cost_checked_at", { ascending: true }).limit(limit),
    db.from("platform_settings").select("value").eq("key", "call_rates").maybeSingle(),
  ]);
  for (const e of [fresh.error, again.error]) if (e) console.error("[call costs]", e.message);
  const rates = parseRates(setting?.value);
  let filled = 0;
  const jobs = [...(fresh.data ?? []).map((c) => ({ c, recheck: false })), ...(again.data ?? []).map((c) => ({ c, recheck: true }))];
  for (const job of jobs) {
    const c = job.c as unknown as CostCall;
    const items = await callItems(c, rates, job.recheck);
    await db.from("redial_calls").update({ cost_checked_at: new Date().toISOString() }).eq("id", c.id);
    if (!items) continue;
    const { error: e } = await db.from("redial_call_costs").upsert({ call_id: c.id, items, cents: Math.round(total(items) * 10_000) / 10_000 });
    if (e) console.error("[call costs]", c.id, e.message); else filled++;
  }
  return filled;
}

const DAY = 24 * 3600_000;
type Live = { agent_call_sid: string | null; people: { call_sid: string; joined_at: string; left_at: string | null }[] };
type CostCall = {
  id: string; twilio_sid: string; direction: string; duration_seconds: number | null; ai_seconds: number | null; line_type: string | null;
  caller_id_name: string | null; recording_path: string | null; ended_at: string; recording: { duration_sec: number | null } | null; live: Live | Live[] | null;
};
const mins = (n: number) => `${n} min`;

// Null: Twilio couldn't be read, or the call isn't over; keep what there is and
// try again later.
async function callItems(c: CostCall, r: CallRates, recheck: boolean): Promise<CostItem[] | null> {
  const live = Array.isArray(c.live) ? c.live[0] : c.live;
  const extra = [...new Set([live?.agent_call_sid, ...(live?.people ?? []).map((p) => p.call_sid)])].filter((x): x is string => Boolean(x) && x !== c.twilio_sid);
  const [parent, children, ...others] = await Promise.all([
    twilioRequest(`/Calls/${c.twilio_sid}.json`, {}, "GET"),
    twilioRequest("/Calls.json", { ParentCallSid: c.twilio_sid, PageSize: "50" }, "GET"),
    ...extra.map((sid) => twilioRequest(`/Calls/${sid}.json`, {}, "GET")),
  ]);
  const age = Date.now() - Date.parse(c.ended_at);
  if ((!parent.ok || !children.ok || others.some((o) => !o.ok)) && (recheck || age < DAY)) return null;

  const bySid = new Map<string, Record<string, unknown>>();
  for (const l of [parent.ok ? parent.data : null, ...((children.data.calls ?? []) as Record<string, unknown>[]), ...others.filter((o) => o.ok).map((o) => o.data)]) if (l?.sid) bySid.set(String(l.sid), l);
  const items: CostItem[] = [];
  for (const l of bySid.values()) {
    const seconds = Number(l.duration ?? 0) || 0;
    const price = l.price == null ? null : Math.abs(Number(l.price)) * 100;
    if (["queued", "ringing", "in-progress"].includes(String(l.status)) && age < DAY) return null;
    const incoming = l.direction === "inbound";
    const ends = `${l.to ?? ""} ${l.from ?? ""}`;
    const soft = incoming ? /^(sip|client):/i.test(String(l.from ?? "")) : /(sip|client|app):/i.test(String(l.to ?? ""));
    const app = /app:/i.test(ends);
    const label = app ? "Assistant's connection" : incoming ? (soft ? "Call from a desk phone or browser" : "Incoming call") : soft ? "Rang a desk phone or browser" : c.direction === "outbound" ? "Outgoing call" : "Forwarded to a phone";
    const n = minutesUp(seconds);
    items.push({
      group: "phone", label, detail: seconds ? mins(n) : "Not answered",
      cents: price ?? n * (soft ? r.sip : incoming ? r.inbound : r.outbound), source: price != null || !seconds ? "billed" : age < 7 * DAY ? "waiting" : "estimate",
    });
  }
  if (!parent.ok) {
    const n = minutesUp(c.duration_seconds);
    items.push({ group: "phone", label: "Call", detail: `${mins(n)} · Twilio has no record`, cents: n * (c.direction === "outbound" ? r.outbound : r.inbound), source: "estimate" });
  }

  const est = (group: CostItem["group"], label: string, detail: string | undefined, cents: number) => { if (cents > 0) items.push({ group, label, detail, cents, source: "estimate" }); };
  const room = (live?.people ?? []).reduce((n, p) => n + minutesUp((Date.parse(p.left_at ?? c.ended_at) - Date.parse(p.joined_at)) / 1000), 0);
  est("phone", "Live call room", mins(room), room * r.conference);
  const ai = minutesUp(c.ai_seconds);
  est("phone", "Audio to the assistant", mins(ai), ai * r.stream);
  est("ai", "Assistant's voice (xAI)", `${c.ai_seconds ?? 0} sec`, ((c.ai_seconds ?? 0) / 60) * r.voiceAi);
  // A voicemail's own length isn't kept: at most two minutes of the call.
  const rec = c.recording ? minutesUp(c.recording.duration_sec) : c.recording_path ? minutesUp(Math.min(120, c.duration_seconds ?? 0)) : 0;
  est("recording", "Recording", mins(rec), rec * r.recording);
  if (c.line_type) est("lookup", "Phone type check", undefined, r.lineLookup);
  if (c.caller_id_name && c.direction === "inbound") est("lookup", "Caller name", undefined, r.callerName);
  return items;
}
