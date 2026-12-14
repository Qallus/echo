"use server";

import { revalidatePath } from "next/cache";
import { requireUser } from "@/lib/data";
import { twilioRequest, voiceToken } from "@/lib/comms/twilio";
import { sendEmail, toE164 } from "@/lib/notify/senders";
import { createClient } from "@/lib/supabase/server";
import { SHAREABLE } from "./features";
import { gatewayConfig, gatewayControl, listenTicket } from "./gateway";
import { memberIdentity, tellAgent } from "./live";
import { redialUrl } from "./twiml";
import { closeMirrorStream, openMirrorStream, type MirrorSettings } from "./mirror";
import { VOICES, type Category, type ListKind, type Mode } from "./types";
import { GUARDRAILS, LANGUAGES, PACES, type AssistantSettings } from "./assistant-options";

// Member actions for Redial call screening. Everything runs as the signed-in
// member; RLS limits it to their own lines, lists, calls and callbacks.

type Result = { ok?: string; error?: string };
const done = (ok: string): Result => { revalidatePath("/calls"); revalidatePath("/agents/ai/assistant"); return { ok }; };

export type LineSettings = {
  label: string; forward_to: string; mode: Mode; paused: boolean; allow_connect: boolean;
  assistant_name: string; voice: string; greeting: string; about: string; max_seconds: number;
  record_calls?: boolean; record_notice?: boolean; // the call log; left out by older clients
};

export async function saveLine(lineId: string, s: LineSettings): Promise<Result> {
  await requireUser();
  const forward = s.forward_to.trim() ? toE164(s.forward_to) : null;
  if (s.forward_to.trim() && !forward) return { error: "Enter the phone number to ring, e.g. (480) 555-0142." };
  if (s.mode === "spam") return { error: "Screening suspected spam needs a spam-check service, which isn't connected yet." };
  if (!["all", "unknown", "off"].includes(s.mode)) return { error: "Choose a screening mode." };
  if (!VOICES.some((v) => v.id === s.voice)) return { error: "Choose a voice." };
  if (!s.assistant_name.trim()) return { error: "Give your assistant a name." };
  const supabase = await createClient();
  const { data: line } = await supabase.from("redial_lines").select("number").eq("id", lineId).maybeSingle();
  if (!line) return { error: "Line not found." };
  if (forward === line.number) return { error: "That's your Redial number; calls would loop. Use your own cell number." };
  const { error } = await supabase.from("redial_lines").update({
    label: s.label.trim().slice(0, 60) || "My line", forward_to: forward, mode: s.mode, paused: s.paused, allow_connect: s.allow_connect,
    assistant_name: s.assistant_name.trim().slice(0, 40), voice: s.voice, greeting: s.greeting.trim().slice(0, 500) || null,
    about: s.about.trim().slice(0, 4000) || null, max_seconds: Math.min(300, Math.max(30, Math.round(s.max_seconds) || 120)),
  }).eq("id", lineId);
  if (error) return { error: error.message };
  if (typeof s.record_calls === "boolean" || typeof s.record_notice === "boolean") {
    const { error: e } = await supabase.from("redial_lines").update({
      ...(typeof s.record_calls === "boolean" ? { record_calls: s.record_calls } : {}),
      ...(typeof s.record_notice === "boolean" ? { record_notice: s.record_notice } : {}),
    }).eq("id", lineId);
    if (e) return { error: /record_/.test(e.message) ? "Saved, but call recording settings need a database update first (ask your admin)." : e.message };
  }
  return done("Saved.");
}

// The AI Call Assistant's settings (Configuration and Speech tabs).
export async function saveAssistant(lineId: string, a: AssistantSettings): Promise<Result> {
  await requireUser();
  if (!VOICES.some((v) => v.id === a.voice)) return { error: "Choose a voice." };
  if (!a.assistant_name.trim()) return { error: "Give your assistant a name." };
  const supabase = await createClient();
  const { error, count } = await supabase.from("redial_lines").update({
    assistant_name: a.assistant_name.trim().slice(0, 40), voice: a.voice, greeting: a.greeting.trim().slice(0, 500) || null,
    about: a.about.trim().slice(0, 4000) || null, max_seconds: Math.min(300, Math.max(30, Math.round(a.max_seconds) || 120)),
    guardrails: GUARDRAILS.map((g) => g.id).filter((id) => a.guardrails.includes(id)),
    own_rules: a.own_rules.trim().slice(0, 2000) || null,
    know_caller_number: Boolean(a.know_caller_number), interrupt_greeting: Boolean(a.interrupt_greeting), silence_followup: Boolean(a.silence_followup),
    silence_checkin: a.silence_checkin.trim().slice(0, 200) || null, silence_goodbye: a.silence_goodbye.trim().slice(0, 200) || null,
    language: LANGUAGES.some((l) => l.id === a.language) ? a.language : "auto",
    speech_pace: PACES.some((p) => p.id === a.speech_pace) ? a.speech_pace : "normal",
    keyterms: a.keyterms.trim().slice(0, 1000) || null,
    pronunciations: a.pronunciations
      .map((p) => ({ word: String(p.word ?? "").trim().slice(0, 60), say: String(p.say ?? "").trim().slice(0, 80) }))
      .filter((p) => p.word && p.say).slice(0, 30),
    text_back: Boolean(a.text_back), text_back_message: a.text_back_message.trim().slice(0, 320) || null,
  }, { count: "exact" }).eq("id", lineId);
  if (error) return { error: error.message };
  if (!count) return { error: "Line not found." };
  return done("Saved.");
}

// Notes on a call (the call log).
export async function saveCallNotes(callId: string, notes: string): Promise<Result> {
  await requireUser();
  const supabase = await createClient();
  const { error, count } = await supabase.from("redial_calls").update({ notes: notes.trim().slice(0, 10000) || null }, { count: "exact" }).eq("id", callId);
  if (error) return { error: error.message };
  return count ? done("Notes saved.") : { error: "You can't edit this call." };
}

export async function addListEntry(lineId: string, raw: string, kind: ListKind, label: string): Promise<Result> {
  await requireUser();
  const number = toE164(raw);
  if (!number) return { error: "Enter a valid phone number." };
  if (!["allow", "block", "vip"].includes(kind)) return { error: "Choose a list." };
  const supabase = await createClient();
  const { error } = await supabase.from("redial_list_entries").upsert({ line_id: lineId, number, kind, label: label.trim().slice(0, 100) || null }, { onConflict: "line_id,number" });
  return error ? { error: error.message } : done(kind === "block" ? "Blocked." : "Added.");
}

export async function removeListEntry(id: string): Promise<Result> {
  await requireUser();
  const supabase = await createClient();
  const { error } = await supabase.from("redial_list_entries").delete().eq("id", id);
  return error ? { error: error.message } : done("Removed.");
}

export async function updateCall(id: string, patch: { read?: boolean; archived?: boolean; category?: Category }): Promise<Result> {
  await requireUser();
  const now = new Date().toISOString();
  const row: Record<string, unknown> = {};
  if (patch.read !== undefined) row.read_at = patch.read ? now : null;
  if (patch.archived !== undefined) row.archived_at = patch.archived ? now : null;
  if (patch.category) row.category = patch.category;
  const supabase = await createClient();
  const { error } = await supabase.from("redial_calls").update(row).eq("id", id);
  return error ? { error: error.message } : done("Updated.");
}

export async function voicemailUrl(path: string): Promise<{ url?: string; error?: string }> {
  await requireUser();
  const supabase = await createClient();
  const { data, error } = await supabase.storage.from("redial-voicemail").createSignedUrl(path, 600);
  return error || !data ? { error: "Couldn't load the recording." } : { url: data.signedUrl };
}

// due: "YYYY-MM-DDTHH:MM" in the given time zone.
export async function addCallback(input: { lineId: string; callId?: string | null; name: string; number: string; due: string; timezone: string; note: string }): Promise<Result> {
  await requireUser();
  const dueAt = zonedToUtc(input.due, input.timezone);
  if (!dueAt) return { error: "Choose a date and time." };
  const supabase = await createClient();
  const { error } = await supabase.from("redial_callbacks").insert({
    line_id: input.lineId, call_id: input.callId ?? null, name: input.name.trim().slice(0, 120) || null,
    number: (toE164(input.number) ?? input.number.trim()).slice(0, 40) || null, due_at: dueAt, timezone: input.timezone, note: input.note.trim().slice(0, 2000) || null,
  });
  return error ? { error: error.message } : done("Callback scheduled.");
}

export async function setCallbackDone(id: string, isDone: boolean): Promise<Result> {
  await requireUser();
  const supabase = await createClient();
  const { error } = await supabase.from("redial_callbacks").update({ done_at: isDone ? new Date().toISOString() : null }).eq("id", id);
  return error ? { error: error.message } : done(isDone ? "Done." : "Reopened.");
}

export async function deleteCallback(id: string): Promise<Result> {
  await requireUser();
  const supabase = await createClient();
  const { error } = await supabase.from("redial_callbacks").delete().eq("id", id);
  return error ? { error: error.message } : done("Deleted.");
}

// A wall-clock time in an IANA zone -> UTC ISO string.
function zonedToUtc(local: string, tz: string): string | null {
  const m = /^(\d{4})-(\d{2})-(\d{2})T(\d{2}):(\d{2})$/.exec(local);
  if (!m) return null;
  const guess = Date.UTC(+m[1], +m[2] - 1, +m[3], +m[4], +m[5]);
  try {
    const parts = Object.fromEntries(new Intl.DateTimeFormat("en-US", { timeZone: tz, hourCycle: "h23", year: "numeric", month: "2-digit", day: "2-digit", hour: "2-digit", minute: "2-digit" })
      .formatToParts(new Date(guess)).map((p) => [p.type, p.value]));
    const asZone = Date.UTC(+parts.year, +parts.month - 1, +parts.day, +parts.hour, +parts.minute);
    return new Date(guess - (asZone - guess)).toISOString();
  } catch {
    return null;
  }
}

// Sharing a line: the owner grants someone in one of their workspaces
// specific capabilities (the database re-checks ownership and workspace).
// Anything else on a line needs seeing its calls, so read_summary comes along.
const cleanCaps = (caps: string[]) => {
  const ok = [...new Set(caps)].filter((c) => SHAREABLE.some((x) => x.id === c));
  return ok.length && !ok.includes("read_summary") ? ["read_summary", ...ok] : ok;
};

export async function shareLine(lineId: string, email: string, caps: string[]): Promise<Result> {
  await requireUser();
  const capabilities = cleanCaps(caps);
  if (!/^\S+@\S+\.\S+$/.test(email.trim())) return { error: "Enter their email address." };
  if (!capabilities.length) return { error: "Choose at least one thing they can do." };
  const supabase = await createClient();
  const { error } = await supabase.rpc("redial_grant", { p_line: lineId, p_email: email.trim(), p_capabilities: capabilities });
  return error ? { error: error.message } : done("Shared.");
}

// Losing the listen permission (or the share) drops them from any live call
// they're listening to, right away.
export async function updateShare(grantId: string, caps: string[]): Promise<Result> {
  await requireUser();
  const capabilities = cleanCaps(caps);
  if (!capabilities.length) return { error: "Leave at least one option on, or remove them." };
  const supabase = await createClient();
  const { data: grant } = await supabase.from("redial_line_grants").select("line_id, user_id").eq("id", grantId).maybeSingle();
  const listening = grant && !capabilities.includes("monitor_live") ? await listenersFor(supabase, grant.line_id, grant.user_id) : [];
  const { error } = await supabase.from("redial_line_grants").update({ capabilities }).eq("id", grantId);
  if (error) return { error: error.message };
  await Promise.all(listening.map(dropParticipant));
  return done("Updated.");
}

export async function removeShare(grantId: string): Promise<Result> {
  await requireUser();
  const supabase = await createClient();
  const { data: grant } = await supabase.from("redial_line_grants").select("line_id, user_id").eq("id", grantId).maybeSingle();
  const listening = grant ? await listenersFor(supabase, grant.line_id, grant.user_id) : [];
  const { error } = await supabase.from("redial_line_grants").delete().eq("id", grantId);
  if (error) return { error: error.message };
  await Promise.all(listening.map(dropParticipant));
  return done("Removed.");
}

// Calls happening now on a line, for the live view (polled while Calls is
// open). RLS limits it to lines the member can see; live transcript lines
// only come back with the read_transcript capability.
export type LiveParticipant = { id: string; role: string; status: string; muted: boolean; me: boolean };
export type LiveCall = {
  id: string; from_number: string | null; caller_id_name: string | null; caller_name: string | null; status: string; started_at: string;
  session: { state: string; ai_state: string; taken_over: "me" | "other" | null; participants: LiveParticipant[] } | null;
  turns: { id: number; role: "caller" | "assistant" | "person"; text: string }[];
  directions: LiveDirection[];
  transfers: LiveTransfer[];
  mirror: { state: string; error: string | null } | null;
  suggestions: LiveSuggestion[];
};
export type LiveSuggestion = {
  id: string; kind: "say" | "answer" | "info" | "caution" | "sms" | "email"; title: string; body: string; subject: string | null;
  source: string | null; status: "new" | "dismissed" | "sending" | "sent" | "failed"; sent_to: string | null; created_at: string;
};
export type LiveTransfer = { id: string; label: string; status: "ringing" | "accepted" | "connected" | "declined" | "no_answer" | "failed" | "ended"; created_at: string };
export type LiveDirection = { id: string; text: string; status: "sending" | "delivered" | "failed"; created_at: string; mine: boolean };

const mirrorOf = (m?: { state: string; error: string | null }) => (m ? { state: m.state, error: m.error } : null);

export async function liveCalls(lineId: string): Promise<LiveCall[]> {
  const user = await requireUser();
  const supabase = await createClient();
  const since = new Date(Date.now() - 30 * 60 * 1000).toISOString();
  const { data: calls } = await supabase.from("redial_calls").select("id, from_number, caller_id_name, caller_name, status, started_at")
    .eq("line_id", lineId).in("status", ["ringing", "screening", "connecting", "connected"]).is("ended_at", null)
    .gte("started_at", since).order("started_at", { ascending: false }).limit(5);
  if (!calls?.length) return [];
  const ids = calls.map((c) => c.id);
  const [{ data: sessions }, { data: turns }, { data: directions }, { data: transfers }, { data: mirrors }, { data: suggestions }] = await Promise.all([
    supabase.from("redial_live_sessions").select("call_id, state, ai_state, taken_over_by, participants:redial_live_participants(id, role, status, muted, user_id)").in("call_id", ids),
    supabase.from("redial_live_turns").select("id, call_id, role, text").in("call_id", ids).order("id").limit(400),
    supabase.from("redial_live_directions").select("id, call_id, text, status, created_at, author_id").in("call_id", ids).order("created_at"),
    supabase.from("redial_transfers").select("id, call_id, label, status, created_at").in("call_id", ids).order("created_at"),
    supabase.from("redial_mirror_sessions").select("call_id, state, error").in("call_id", ids),
    supabase.from("redial_mirror_suggestions").select("id, call_id, kind, title, body, subject, source, status, sent_to, created_at").in("call_id", ids).order("created_at", { ascending: false }).limit(60),
  ]);
  return calls.map((c) => {
    const s = sessions?.find((x) => x.call_id === c.id);
    return {
      ...c,
      session: s ? {
        state: s.state, ai_state: s.ai_state, taken_over: s.taken_over_by ? (s.taken_over_by === user.id ? "me" : "other") : null, participants: (s.participants ?? []).map(({ user_id, ...p }) => ({ ...p, me: user_id === user.id })) } : null,
      turns: (turns ?? []).filter((t) => t.call_id === c.id).map(({ id, role, text }) => ({ id, role: role as "caller" | "assistant" | "person", text })),
      directions: (directions ?? []).filter((d) => d.call_id === c.id)
        .map((d) => ({ id: d.id, text: d.text, status: d.status as LiveDirection["status"], created_at: d.created_at, mine: d.author_id === user.id })),
      transfers: (transfers ?? []).filter((t) => t.call_id === c.id).map(({ id, label, status, created_at }) => ({ id, label, status: status as LiveTransfer["status"], created_at })),
      mirror: mirrorOf(mirrors?.find((m) => m.call_id === c.id)),
      suggestions: (suggestions ?? []).filter((g) => g.call_id === c.id) as LiveSuggestion[],
    };
  });
}

// Insider: a browser voice token and a two-minute ticket to join one live
// call as a muted listener. The joining webhook checks the permission again.
export async function startListening(callId: string): Promise<{ token?: string; ticket?: string; error?: string }> {
  const user = await requireUser();
  const supabase = await createClient();
  const { data: s } = await supabase.from("redial_live_sessions").select("id, line_id, state").eq("call_id", callId).maybeSingle();
  if (!s || s.state !== "live") return { error: "This call isn't live any more." };
  const allowed = (await canOnLine(supabase, s.line_id, user.id, "monitor_live")) || (await canOnLine(supabase, s.line_id, user.id, "takeover_live"));
  if (!allowed) return { error: "You don't have permission to join this line's calls." };
  const gw = await gatewayConfig();
  const token = gw.aiApp && gw.secret ? await voiceToken(memberIdentity(user.id), { app: gw.aiApp, incoming: false }) : null;
  if (!token) return { error: "Live listening isn't set up yet (Twilio API key or the Redial TwiML App is missing)." };
  return { token, ticket: listenTicket(gw.secret!, s.id, user.id) };
}

// The owner removes someone who is listening to a call on their line.
export async function removeListener(participantId: string): Promise<Result> {
  const user = await requireUser();
  const supabase = await createClient();
  const { data: p } = await supabase.from("redial_live_participants").select("call_sid, role, status, line_id, session:redial_live_sessions(conference_sid)").eq("id", participantId).maybeSingle();
  if (!p || p.role !== "member") return { error: "They're not on the call." };
  const { data: line } = await supabase.from("redial_lines").select("owner_id").eq("id", p.line_id).maybeSingle();
  if (line?.owner_id !== user.id) return { error: "Only the line's owner can remove listeners." };
  if (p.status === "joined") await dropParticipant({ call_sid: p.call_sid, conference_sid: confSid(p.session) });
  return { ok: "Removed from the call." };
}

type Listener = { call_sid: string; conference_sid: string | null };
type Db = Awaited<ReturnType<typeof createClient>>;
const confSid = (session: unknown) => (session as { conference_sid: string | null } | null)?.conference_sid ?? null;

async function canOnLine(supabase: Db, lineId: string, userId: string, cap: string) {
  const [{ data: line }, { data: grant }] = await Promise.all([
    supabase.from("redial_lines").select("owner_id").eq("id", lineId).maybeSingle(),
    supabase.from("redial_line_grants").select("capabilities").eq("line_id", lineId).eq("user_id", userId).maybeSingle(),
  ]);
  return line?.owner_id === userId || Boolean(grant?.capabilities?.includes(cap));
}

async function listenersFor(supabase: Db, lineId: string, userId: string): Promise<Listener[]> {
  const { data } = await supabase.from("redial_live_participants").select("call_sid, session:redial_live_sessions(conference_sid)")
    .eq("line_id", lineId).eq("user_id", userId).eq("role", "member").eq("status", "joined");
  return (data ?? []).map((p) => ({ call_sid: p.call_sid, conference_sid: confSid(p.session) }));
}

// Removes a participant from the conference; the conference webhook records it.
async function dropParticipant(l: Listener) {
  const r = l.conference_sid
    ? await twilioRequest(`/Conferences/${l.conference_sid}/Participants/${l.call_sid}.json`, {}, "DELETE")
    : await twilioRequest(`/Calls/${l.call_sid}.json`, { Status: "completed" });
  if (!r.ok && r.status !== 404) console.error("[redial listener]", r.status, r.data.message);
}

// Gavel: take the call over from the AI, on the same call. The person must
// already be on it as a listener (muted). Order matters, so there's only
// ever one speaker: claim it (redial_takeover, once, logged), silence the AI
// and put it on hold, stop it in the gateway, remove it from the call, and
// only then unmute the person. If the AI can't be removed they stay muted;
// the AI is never put back. Safe to retry by the same person.
export async function takeOver(callId: string): Promise<Result & { speaking?: boolean }> {
  const user = await requireUser();
  const supabase = await createClient();
  const { data: s } = await supabase.from("redial_live_sessions").select("id, line_id").eq("call_id", callId).maybeSingle();
  const { data: me } = s
    ? await supabase.from("redial_live_participants").select("call_sid").eq("session_id", s.id).eq("user_id", user.id).eq("role", "member").eq("status", "joined").maybeSingle()
    : { data: null };
  if (!me) return { error: "Join the call first." };
  const { data: rows, error } = await supabase.rpc("redial_takeover", { p_call: callId });
  const row = (rows as { conference_sid: string | null }[] | null)?.[0];
  if (error || !row) return { error: error?.message ?? "Couldn't take over the call." };
  if (!row.conference_sid) return { error: "The call isn't ready yet. Try again in a moment." };

  const agent = `/Conferences/${row.conference_sid}/Participants/agent.json`;
  const gone = (r: { ok: boolean; status: number }) => r.ok || r.status === 404;
  await twilioRequest(agent, { Muted: "true", Hold: "true" });
  await gatewayControl(callId, "stop");
  const removed = gone(await twilioRequest(agent, {}, "DELETE"));
  if (!removed) return { error: "Couldn't remove the assistant from the call yet, so you're still muted. Try again." };

  const unmuted = await twilioRequest(`/Conferences/${row.conference_sid}/Participants/${me.call_sid}.json`, { Muted: "false" });
  if (!unmuted.ok) return { error: "The assistant is off the call, but your microphone couldn't be turned on. Try again." };
  const { data: mirror } = await supabase.from("redial_mirror_settings").select("enabled, auto_start").eq("line_id", s?.line_id ?? "").maybeSingle();
  if (mirror?.enabled && mirror.auto_start) await startMirror(callId).catch(() => null);
  revalidatePath("/calls");
  return { ok: "You're on the call.", speaking: true };
}

// Audible: a private direction to the AI on a call it's handling. Recorded
// as "sending" (redial_direct checks the permission and the call); the
// gateway marks it delivered once the AI has it. If the gateway can't take
// it, it's marked failed, so the screen never claims more than happened.
export async function directAgent(callId: string, text: string): Promise<Result> {
  await requireUser();
  const clean = text.trim().slice(0, 500);
  if (!clean) return { error: "Type a direction first." };
  const supabase = await createClient();
  const { data: id, error } = await supabase.rpc("redial_direct", { p_call: callId, p_text: clean });
  if (error || !id) return { error: error?.message ?? "Couldn't send it." };
  const taken = await gatewayControl(callId, "direct", { id: id as string, text: clean });
  if (!taken) {
    await supabase.rpc("redial_direction_failed", { p_id: id });
    return { error: "The assistant couldn't be reached, so it wasn't delivered." };
  }
  return { ok: "Sent." };
}

// Directory: saved transfer destinations for a line (manage_directory).
export async function addDirectoryEntry(lineId: string, label: string, raw: string, note: string): Promise<Result> {
  await requireUser();
  const number = toE164(raw);
  if (!label.trim()) return { error: "Give it a name, e.g. Office manager." };
  if (!number) return { error: "Enter a valid phone number." };
  const supabase = await createClient();
  const { error } = await supabase.from("redial_directory").insert({ line_id: lineId, label: label.trim().slice(0, 80), number, note: note.trim().slice(0, 300) || null });
  if (error) return { error: error.code === "23505" ? "That number is already in the directory." : error.code === "42501" ? "You can't edit this line's directory." : error.message };
  return done("Added.");
}

export async function removeDirectoryEntry(id: string): Promise<Result> {
  await requireUser();
  const supabase = await createClient();
  const { error, count } = await supabase.from("redial_directory").delete({ count: "exact" }).eq("id", id);
  if (error) return { error: error.message };
  return count ? done("Removed.") : { error: "You can't edit this line's directory." };
}

// Directory: transfer a live conference call. redial_transfer_start checks
// the permissions, the destination and loops; then the target is called with
// a private briefing and press 1. Nothing says "transferred" until they've
// accepted and joined (the conference webhook records that).
export async function transferCall(callId: string, to: { destinationId?: string; number?: string; confirmed?: boolean }): Promise<Result> {
  await requireUser();
  const custom = to.destinationId ? null : toE164(to.number ?? "");
  if (!to.destinationId && !custom) return { error: "Enter a valid phone number." };
  const supabase = await createClient();
  const { data: rows, error } = await supabase.rpc("redial_transfer_start", {
    p_call: callId, p_destination: to.destinationId ?? null, p_number: custom, p_confirmed: Boolean(to.confirmed),
  });
  const t = (rows as { transfer_id: string; number: string; label: string; from_number: string }[] | null)?.[0];
  if (error || !t) return { error: error?.message ?? "Couldn't start the transfer." };
  const r = await twilioRequest("/Calls.json", {
    To: t.number, From: t.from_number, Url: redialUrl("transfer", callId, `&t=${t.transfer_id}`), Method: "POST",
    StatusCallback: redialUrl("transfer", callId, `&t=${t.transfer_id}&step=status`), StatusCallbackEvent: "completed", Timeout: "25",
  });
  if (!r.ok) {
    await supabase.rpc("redial_transfer_failed", { p_id: t.transfer_id, p_error: String(r.data.message ?? `Twilio ${r.status}`) });
    return { error: "Couldn't place the call to that number." };
  }
  await tellAgent(callId, `You're connecting the caller to ${t.label} now. Tell them, and ask them to stay on the line for a moment.`);
  return { ok: `Calling ${t.label}…` };
}

// Mirror settings for a line (manage_rules): what it may read and do.
export async function saveMirrorSettings(lineId: string, s: Omit<MirrorSettings, "line_id">): Promise<Result> {
  await requireUser();
  const supabase = await createClient();
  const row = {
    enabled: Boolean(s.enabled), auto_start: Boolean(s.auto_start), use_knowledge: Boolean(s.use_knowledge), use_history: Boolean(s.use_history),
    use_directory: Boolean(s.use_directory), allow_sms: Boolean(s.allow_sms), allow_email: Boolean(s.allow_email), knowledge: s.knowledge?.trim().slice(0, 20000) || null,
  };
  const { data: existing } = await supabase.from("redial_mirror_settings").select("line_id").eq("line_id", lineId).maybeSingle();
  const { error } = existing
    ? await supabase.from("redial_mirror_settings").update(row).eq("line_id", lineId)
    : await supabase.from("redial_mirror_settings").insert({ line_id: lineId, ...row });
  return error ? { error: error.code === "42501" ? "You can't change this line's Mirror settings." : error.message } : done("Saved.");
}

// Mirror on a call a person is on: opens the media stream on the caller's call.
export async function startMirror(callId: string): Promise<Result> {
  await requireUser();
  const supabase = await createClient();
  const { data: sid, error } = await supabase.rpc("redial_mirror_start", { p_call: callId });
  if (error || !sid) return { error: error?.message ?? "Couldn't start Mirror." };
  const r = await openMirrorStream(callId, sid as string);
  if (!r.ok) {
    await supabase.rpc("redial_mirror_stop", { p_call: callId, p_error: r.error ?? "stream failed" });
    return { error: "Couldn't start Mirror on this call." };
  }
  return { ok: "Mirror is listening." };
}

export async function stopMirror(callId: string): Promise<Result> {
  await requireUser();
  const supabase = await createClient();
  const { data: sid, error } = await supabase.rpc("redial_mirror_stop", { p_call: callId });
  if (error) return { error: error.message };
  if (sid) await closeMirrorStream(callId, sid as string);
  return { ok: "Mirror stopped." };
}

export async function dismissSuggestion(id: string): Promise<Result> {
  await requireUser();
  const supabase = await createClient();
  const { error } = await supabase.rpc("redial_mirror_act", { p_suggestion: id, p_action: "dismiss" });
  return error ? { error: error.message } : { ok: "Dismissed." };
}

// Sends a drafted text or email to the caller after the person reviewed it.
// Texts come from the Redial line's number; emails from Echo, with replies
// going to the person. Marked sent only once the provider accepted it.
export async function sendSuggestion(id: string, draft: { to: string; subject?: string; body: string }): Promise<Result> {
  const user = await requireUser();
  const supabase = await createClient();
  const body = draft.body.trim().slice(0, 1600);
  if (!body) return { error: "The message is empty." };
  const { data: g } = await supabase.from("redial_mirror_suggestions").select("kind").eq("id", id).maybeSingle();
  if (!g) return { error: "Suggestion not found." };
  const to = g.kind === "sms" ? toE164(draft.to) : /^\S+@\S+\.\S+$/.test(draft.to.trim()) ? draft.to.trim() : null;
  if (!to) return { error: g.kind === "sms" ? "Enter the caller's mobile number." : "Enter the caller's email address." };
  const { data: rows, error } = await supabase.rpc("redial_mirror_act", { p_suggestion: id, p_action: "send", p_sent_to: to });
  const info = (rows as { kind: string; line_number: string; line_label: string }[] | null)?.[0];
  if (error || !info) return { error: error?.message ?? "Couldn't send it." };
  let ok = false;
  if (info.kind === "sms") {
    const r = await twilioRequest("/Messages.json", { To: to, From: info.line_number, Body: body });
    ok = r.ok;
  } else {
    const subject = (draft.subject?.trim() || "Following up on our call").slice(0, 200);
    const html = `<div style="font-family:system-ui,sans-serif;font-size:15px;line-height:1.5;white-space:pre-wrap">${body.replace(/[&<>"']/g, (c) => `&#${c.charCodeAt(0)};`)}</div>`;
    const r = await sendEmail(to, subject, html, body, { replyTo: user.email ?? undefined, idempotencyKey: `mirror/${id}` });
    ok = r.ok;
  }
  await supabase.rpc("redial_mirror_act", { p_suggestion: id, p_action: ok ? "sent" : "failed" });
  return ok ? { ok: info.kind === "sms" ? "Text sent." : "Email sent." } : { error: "It didn't send. Check the address and try again." };
}
