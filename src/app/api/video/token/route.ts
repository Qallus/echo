import { getUser } from "@/lib/data";
import { videoAccess } from "@/lib/video/access";
import { createClient } from "@/lib/supabase/server";
import { ensureRoom, joinToken, liveKitConfig } from "@/lib/video/livekit";

// POST /api/video/token { meetingId, name? }: a signed-in workspace member's pass into
// one meeting's room. The meeting is read with the person's own client, so RLS
// decides who may join. Guests (no account) get theirs from a separate route
// in a later step. Staff, and everyone once Video is opened (Admin -> Billing -> Video).
export async function POST(req: Request) {
  const user = await getUser();
  if (!user) return Response.json({ error: "Sign in to join." }, { status: 401 });
  const supabase = await createClient();
  const access = await videoAccess(supabase);
  if (!access.allowed) return Response.json({ error: "Video calls aren't open yet." }, { status: 403 });

  const body = (await req.json().catch(() => null)) as { meetingId?: unknown; name?: unknown } | null;
  const meetingId = typeof body?.meetingId === "string" ? body.meetingId : "";
  if (!/^[0-9a-f-]{36}$/i.test(meetingId)) return Response.json({ error: "Which meeting?" }, { status: 400 });

  const cfg = await liveKitConfig();
  if (!cfg) return Response.json({ error: "The video server isn't connected yet (Admin -> Settings -> Integrations -> LiveKit)." }, { status: 503 });

  const { data: meeting } = await supabase.from("video_meetings").select("id, workspace_id, host_id, room_name, status, max_people").eq("id", meetingId).maybeSingle();
  if (!meeting) return Response.json({ error: "Meeting not found." }, { status: 404 });
  if (meeting.status === "ended" || meeting.status === "canceled") return Response.json({ error: "This meeting has ended." }, { status: 409 });

  const [{ data: member }, { data: prof }] = await Promise.all([
    supabase.from("workspace_members").select("role").eq("workspace_id", meeting.workspace_id).eq("user_id", user.id).maybeSingle(),
    supabase.from("profiles").select("full_name").eq("id", user.id).maybeSingle(),
  ]);
  const host = meeting.host_id === user.id;
  const runner = host || member?.role === "owner" || member?.role === "admin";
  // The name typed on the join screen, else their profile name.
  const typed = typeof body?.name === "string" ? body.name.trim() : "";
  const name = (typed || prof?.full_name || user.email.split("@")[0] || "Member").slice(0, 120);

  // One participant row per person per meeting.
  let { data: me } = await supabase.from("video_participants").select("id, identity").eq("meeting_id", meeting.id).eq("user_id", user.id).maybeSingle();
  if (!me) {
    const { data, error } = await supabase.from("video_participants")
      .insert({ meeting_id: meeting.id, user_id: user.id, name, email: user.email || null, role: host ? "host" : "member", admitted: true })
      .select("id, identity").single();
    if (error || !data) return Response.json({ error: "Couldn't add you to the meeting." }, { status: 500 });
    me = data;
  }
  await supabase.from("video_participants").update({ name, joined_at: "now", left_at: null }).eq("id", me.id);

  // A scheduled meeting goes live when its host or an admin opens it.
  if (meeting.status === "scheduled" && runner) await supabase.from("video_meetings").update({ status: "live", started_at: "now" }).eq("id", meeting.id);

  // The room holds at most this many people (LiveKit turns away the next one).
  await ensureRoom(cfg, meeting.room_name, Math.min(meeting.max_people ?? 10, access.limits.maxPeople));
  const token = await joinToken(cfg, { identity: me.identity, name, room: meeting.room_name, runner, metadata: { participantId: me.id, role: host ? "host" : "member" } });
  return Response.json({ url: cfg.url, token });
}
