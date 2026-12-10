import { createClient } from "@/lib/supabase/server";
import { joinToken, liveKitConfig } from "@/lib/video/livekit";

// POST /api/video/guest: guests (no account) joining from a /m/<code> link.
//   { action: "join", code, name, email? }          -> asks to join; returns { participantId, key, admitted }
//   { action: "check", code, participantId, key }   -> { status }, plus { url, token } once let in
//   { action: "line", code, participantId, key, body } keeps a chat line they sent
//   { action: "name", code, participantId, key, name } sets how an invited guest's name shows
// Guests never touch tables: each call goes through a security-definer
// function that checks the join code and the guest's own key.

type Body = { action?: unknown; code?: unknown; name?: unknown; email?: unknown; participantId?: unknown; key?: unknown; body?: unknown };
const str = (v: unknown, max: number) => (typeof v === "string" ? v.trim().slice(0, max) : "");
const JOIN_ERRORS: Record<string, string> = {
  not_found: "This meeting link isn't valid.", ended: "This meeting has ended.", name: "Add your name.",
  email: "That email doesn't look right.", full: "This meeting can't take more guests.",
};

export async function POST(req: Request) {
  const b = ((await req.json().catch(() => null)) ?? {}) as Body;
  const code = str(b.code, 20);
  if (!/^[0-9a-f]{3}-[0-9a-f]{4}-[0-9a-f]{3}$/i.test(code)) return Response.json({ error: "This meeting link isn't valid." }, { status: 400 });
  const supabase = await createClient();

  if (b.action === "join") {
    const { data, error } = await supabase.rpc("video_guest_join", { p_code: code, p_name: str(b.name, 120), p_email: str(b.email, 320) || null });
    const r = (data ?? {}) as { error?: string; participant_id?: string; key?: string; admitted?: boolean };
    if (error || r.error || !r.participant_id) return Response.json({ error: JOIN_ERRORS[r.error ?? ""] ?? "Couldn't join the meeting." }, { status: 400 });
    return Response.json({ participantId: r.participant_id, key: r.key, admitted: r.admitted });
  }

  const participantId = str(b.participantId, 36);
  const key = str(b.key, 100);
  if (!/^[0-9a-f-]{36}$/i.test(participantId) || !key) return Response.json({ error: "Join the meeting first." }, { status: 400 });

  if (b.action === "name") {
    const { data } = await supabase.rpc("video_guest_set_name", { p_code: code, p_participant: participantId, p_key: key, p_name: str(b.name, 120) });
    return Response.json({ ok: data === true });
  }

  if (b.action === "line") {
    const { data } = await supabase.rpc("video_guest_message", { p_code: code, p_participant: participantId, p_key: key, p_body: str(b.body, 4000) });
    return Response.json({ ok: data === true });
  }

  if (b.action === "check") {
    const cfg = await liveKitConfig();
    const { data } = await supabase.rpc("video_guest_check", { p_code: code, p_participant: participantId, p_key: key, p_joining: Boolean(cfg) });
    const r = (data ?? {}) as { status?: string; room?: string; identity?: string; name?: string; meeting_id?: string };
    if (r.status !== "admitted") return Response.json({ status: r.status ?? "not_found" });
    if (!cfg || !r.room || !r.identity) return Response.json({ status: "admitted", error: "The video server isn't available right now." }, { status: 503 });
    const token = await joinToken(cfg, { identity: r.identity, name: r.name ?? "Guest", room: r.room, runner: false, metadata: { participantId, role: "guest" } });
    return Response.json({ status: "admitted", url: cfg.url, token });
  }

  return Response.json({ error: "Unknown action." }, { status: 400 });
}
