import "server-only";
import { AccessToken, RoomServiceClient } from "livekit-server-sdk";
import { secrets } from "@/lib/secrets";

// LiveKit (open source, self-hosted on Coolify) carries the audio and video of
// Redial meetings. Redial keeps its own record of each meeting (video_meetings)
// and hands each person a short-lived token for one room.

export type LiveKitConfig = { url: string; key: string; secret: string };

export async function liveKitConfig(): Promise<LiveKitConfig | null> {
  const s = await secrets("LIVEKIT_URL", "LIVEKIT_API_KEY", "LIVEKIT_API_SECRET");
  if (!s.LIVEKIT_URL || !s.LIVEKIT_API_KEY || !s.LIVEKIT_API_SECRET) return null;
  return { url: s.LIVEKIT_URL, key: s.LIVEKIT_API_KEY, secret: s.LIVEKIT_API_SECRET };
}

export type JoinAs = { identity: string; name: string; room: string; runner: boolean; metadata?: Record<string, string> };

// Good for joining within 10 minutes; once in, LiveKit keeps the person
// connected. Runners (host, workspace owner/admin) can mute and remove people.
export async function joinToken(cfg: LiveKitConfig, who: JoinAs): Promise<string> {
  const at = new AccessToken(cfg.key, cfg.secret, {
    identity: who.identity, name: who.name, ttl: "10m",
    metadata: who.metadata ? JSON.stringify(who.metadata) : undefined,
  });
  at.addGrant({ room: who.room, roomJoin: true, canPublish: true, canSubscribe: true, canPublishData: true, roomAdmin: who.runner });
  return at.toJwt();
}

/** Creates the room with its people limit before the first person joins
 *  (LiveKit returns the existing room if it's already open). Never blocks a join. */
export async function ensureRoom(cfg: LiveKitConfig, room: string, maxPeople: number) {
  try {
    await roomService(cfg).createRoom({ name: room, maxParticipants: maxPeople, emptyTimeout: 300 });
  } catch (e) {
    console.error("[video] room limit:", e instanceof Error ? e.message : e);
  }
}

// Room controls (end a meeting for everyone). The server API is the same
// address over https.
export function roomService(cfg: LiveKitConfig) {
  return new RoomServiceClient(cfg.url.replace(/^ws(s?):\/\//, "http$1://"), cfg.key, cfg.secret);
}
