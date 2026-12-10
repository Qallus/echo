"use server";

import { revalidatePath } from "next/cache";
import { isStaff } from "@/lib/billing/features";
import { isUuid, listWorkspaces, requireUser } from "@/lib/data";
import { createClient } from "@/lib/supabase/server";
import { liveKitConfig, roomService } from "./livekit";

// Video step 2: members start, end and chat in meetings. Every write goes
// through the person's own client, so RLS decides (host or workspace
// owner/admin may end a meeting). Staff only while video is being built.

type Result<T = null> = { ok: true; data: T } | { ok: false; error: string };

async function guard() {
  const user = await requireUser();
  const supabase = await createClient();
  if (!(await isStaff(supabase))) return { ok: false, error: "Video calls aren't open yet." } as const;
  return { ok: true, user, supabase } as const;
}

/** Starts a meeting now, in the person's Personal workspace unless they pick another. */
export async function startMeeting(input: { title?: string; workspaceId?: string }): Promise<Result<{ id: string }>> {
  const g = await guard();
  if (!g.ok) return { ok: false, error: g.error };
  const workspaces = await listWorkspaces();
  const ws = (input.workspaceId && workspaces.find((w) => w.id === input.workspaceId)) || workspaces.find((w) => w.isPersonal);
  if (!ws) return { ok: false, error: "No workspace to hold the meeting in." };
  const title = (input.title ?? "").trim().slice(0, 200) || "Video call";
  const { data, error } = await g.supabase.from("video_meetings")
    .insert({ workspace_id: ws.id, host_id: g.user.id, title, status: "live", started_at: "now" })
    .select("id").single();
  if (error || !data) return { ok: false, error: "Couldn't start the meeting." };
  revalidatePath("/video");
  return { ok: true, data: { id: data.id } };
}

/** Ends the meeting for everyone: the room closes and the meeting is marked ended. */
export async function endMeeting(meetingId: string): Promise<Result> {
  if (!isUuid(meetingId)) return { ok: false, error: "Which meeting?" };
  const g = await guard();
  if (!g.ok) return { ok: false, error: g.error };
  const { data, error } = await g.supabase.from("video_meetings")
    .update({ status: "ended", ended_at: "now" }).eq("id", meetingId).in("status", ["scheduled", "live"])
    .select("room_name").maybeSingle();
  if (error) return { ok: false, error: "Couldn't end the meeting." };
  if (!data) return { ok: false, error: "Only the host or a workspace admin can end this meeting." };
  const cfg = await liveKitConfig();
  if (cfg) await roomService(cfg).deleteRoom(data.room_name).catch(() => {}); // already empty is fine
  await g.supabase.from("video_participants").update({ left_at: "now" }).eq("meeting_id", meetingId).is("left_at", null);
  revalidatePath("/video");
  revalidatePath(`/video/${meetingId}`);
  return { ok: true, data: null };
}

/** Keeps a chat line the person sent, with the meeting. */
export async function saveChatMessage(meetingId: string, body: string): Promise<Result> {
  const text = body.trim().slice(0, 4000);
  if (!isUuid(meetingId) || !text) return { ok: false, error: "Nothing to save." };
  const g = await guard();
  if (!g.ok) return { ok: false, error: g.error };
  const { data: me } = await g.supabase.from("video_participants").select("id, name").eq("meeting_id", meetingId).eq("user_id", g.user.id).maybeSingle();
  if (!me) return { ok: false, error: "You're not in this meeting." };
  const { error } = await g.supabase.from("video_messages").insert({ meeting_id: meetingId, participant_id: me.id, name: me.name, body: text });
  return error ? { ok: false, error: "Couldn't save the message." } : { ok: true, data: null };
}

/** Lets waiting guests in, or turns them away. RLS allows only whoever runs the meeting. */
export async function letGuestsIn(meetingId: string, participantIds: string[], admit: boolean): Promise<Result> {
  const ids = participantIds.filter(isUuid).slice(0, 100);
  if (!isUuid(meetingId) || !ids.length) return { ok: false, error: "Who?" };
  const g = await guard();
  if (!g.ok) return { ok: false, error: g.error };
  const { data, error } = await g.supabase.from("video_participants")
    .update(admit ? { admitted: true } : { denied_at: "now", left_at: "now" })
    .eq("meeting_id", meetingId).eq("role", "guest").in("id", ids).select("id");
  if (error) return { ok: false, error: "Couldn't update the waiting room." };
  if (!data?.length) return { ok: false, error: "Only the host or a workspace admin can let guests in." };
  return { ok: true, data: null };
}
