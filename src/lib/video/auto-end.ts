import "server-only";
import type { createAdminClient } from "@/lib/supabase/admin";
import { liveKitConfig, roomService } from "@/lib/video/livekit";
import { abandonedEnd, IDLE_MS } from "@/lib/video/abandoned";

// Cron (/api/cron/comms): meetings nobody ended. LiveKit closes an empty room
// within seconds, so the webhook can't tell a reload from the end; here a
// meeting ends once its room has been empty for 10 minutes, recorded as ending
// when the last person left. LiveKit's own list of open rooms is the authority:
// if it can't be read, nothing is ended this run.

type Db = ReturnType<typeof createAdminClient>;

export async function endAbandonedMeetings(db: Db): Promise<number> {
  const cfg = await liveKitConfig();
  if (!cfg) return 0;
  const { data: meetings } = await db.from("video_meetings")
    .select("id, room_name, started_at, created_at, people:video_participants(joined_at, left_at, denied_at)")
    .eq("status", "live").lt("started_at", new Date(Date.now() - IDLE_MS).toISOString())
    .order("started_at").limit(200);
  if (!meetings?.length) return 0;

  let open: Map<string, number>;
  try {
    const rooms = await roomService(cfg).listRooms();
    open = new Map(rooms.map((r) => [r.name, r.numParticipants]));
  } catch (e) {
    console.error("[video auto-end] rooms:", e instanceof Error ? e.message : e);
    return 0;
  }

  let ended = 0;
  const now = Date.now();
  for (const m of meetings) {
    if ((open.get(m.room_name) ?? 0) > 0) continue; // someone's still in the room
    const people = (m.people ?? []).filter((p) => !p.denied_at);
    const end = abandonedEnd(m, people, now);
    if (!end) continue;
    const { data } = await db.from("video_meetings").update({ status: "ended", ended_at: end })
      .eq("id", m.id).eq("status", "live").select("id").maybeSingle();
    if (!data) continue; // the host ended it meanwhile
    await db.from("video_participants").update({ left_at: end }).eq("meeting_id", m.id).not("joined_at", "is", null).is("left_at", null);
    ended++;
  }
  return ended;
}
