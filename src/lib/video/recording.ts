import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";
import { AudioCodec, EgressClient, EncodedFileOutput, EncodedFileType, EncodingOptions, S3Upload } from "livekit-server-sdk";
import { readSpeakers, type SpeakerMap } from "@/lib/speakers";
import { secrets } from "@/lib/secrets";
import type { LiveKitConfig } from "./livekit";
import { matchSpeakers } from "./speaker-match";

// Meeting recordings. LiveKit's egress mixes everyone's audio into one small
// Opus file (32 kbps, about 14 MB an hour, under transcription's 25 MB limit)
// and saves it straight into the recordings bucket through Supabase
// Storage's S3 protocol, at the path the Echo recording will use.

type Db = SupabaseClient;
export type StorageConfig = { accessKey: string; secret: string; region: string; endpoint: string };

export async function storageConfig(): Promise<StorageConfig | null> {
  const s = await secrets("VIDEO_S3_ACCESS_KEY_ID", "VIDEO_S3_SECRET_ACCESS_KEY", "VIDEO_S3_REGION");
  const base = process.env.NEXT_PUBLIC_SUPABASE_URL;
  if (!s.VIDEO_S3_ACCESS_KEY_ID || !s.VIDEO_S3_SECRET_ACCESS_KEY || !base) return null;
  return { accessKey: s.VIDEO_S3_ACCESS_KEY_ID, secret: s.VIDEO_S3_SECRET_ACCESS_KEY, region: s.VIDEO_S3_REGION || "us-east-1", endpoint: `${base.replace(/\/$/, "")}/storage/v1/s3` };
}

const egressClient = (cfg: LiveKitConfig) => new EgressClient(cfg.url.replace(/^ws(s?):\/\//, "http$1://"), cfg.key, cfg.secret);

/** Starts recording a room's audio to storagePath (in the recordings bucket). Returns the egress id. */
export async function startAudioEgress(cfg: LiveKitConfig, store: StorageConfig, room: string, storagePath: string): Promise<string> {
  const file = new EncodedFileOutput({
    fileType: EncodedFileType.OGG, filepath: storagePath, disableManifest: true,
    output: { case: "s3", value: new S3Upload({ accessKey: store.accessKey, secret: store.secret, region: store.region, endpoint: store.endpoint, bucket: "recordings", forcePathStyle: true }) },
  });
  const info = await egressClient(cfg).startRoomCompositeEgress(room, file, {
    audioOnly: true, encodingOptions: new EncodingOptions({ audioCodec: AudioCodec.OPUS, audioBitrate: 32 }),
  });
  return info.egressId;
}

export async function stopEgress(cfg: LiveKitConfig, egressId: string) {
  await egressClient(cfg).stopEgress(egressId);
}

/**
 * Puts real names on a meeting transcript's speakers. Diarization labels the
 * voices (A, B…); members' browsers logged who was talking when. Each label
 * goes to the person whose talking overlapped its lines the most. Labels
 * already named by hand are left alone.
 */
export async function nameMeetingSpeakers(db: Db, recordingId: string, meetingId: string, fileStartedAt: Date) {
  const [{ data: segs }, { data: turns }, { data: people }, { data: rec }] = await Promise.all([
    db.from("transcript_segments").select("speaker, start_sec").eq("recording_id", recordingId).order("position"),
    db.from("video_speaker_turns").select("identity, started_at, ended_at").eq("meeting_id", meetingId),
    db.from("video_participants").select("identity, name, email, user_id").eq("meeting_id", meetingId),
    db.from("recordings").select("speakers").eq("id", recordingId).maybeSingle(),
  ]);
  if (!segs?.length || !turns?.length || !people?.length) return;
  const best = matchSpeakers(segs.map((x) => ({ speaker: x.speaker, start: Number(x.start_sec) })),
    turns.map((t) => ({ who: t.identity, a: (Date.parse(t.started_at) - fileStartedAt.getTime()) / 1000, b: (Date.parse(t.ended_at) - fileStartedAt.getTime()) / 1000 })));
  const byIdentity = new Map(people.map((p) => [p.identity, p]));
  const map: SpeakerMap = readSpeakers(rec?.speakers);
  for (const [label, who] of best) {
    const p = byIdentity.get(who);
    if (p && !map[label]) map[label] = { name: p.name, email: p.email, userId: p.user_id, avatarUrl: null }; // labels named by hand stay
  }
  await db.from("recordings").update({ speakers: map }).eq("id", recordingId);
}

