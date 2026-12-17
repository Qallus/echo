import { after } from "next/server";
import { EgressStatus, WebhookReceiver } from "livekit-server-sdk";
import { createAdminClient } from "@/lib/supabase/admin";
import { runTranscription } from "@/lib/transcription/run";
import { liveKitConfig } from "@/lib/video/livekit";
import { addSummaryToCrm, logMeetingToCrm } from "@/lib/video/crm";
import { nameMeetingSpeakers } from "@/lib/video/recording";

// POST /api/webhooks/livekit: events from our LiveKit server, signed with its
// API key and secret (no user session, so the admin client is used, only for
// the rows each event names).
//   egress_ended      a recording's file is saved: create the Echo recording
//                     (source video_call), log it on the CRM timelines of the
//                     meeting's contacts and deal, transcribe it, name the speakers
//   participant_joined  a phone caller (dial-in, over SIP) is listed as a guest
//   participant_left  mark when that person left
// (An empty room isn't treated as the end of the meeting: LiveKit closes it
// seconds after the last person leaves, e.g. while the host reloads. The
// comms cron ends a meeting once its room has been empty for 10 minutes:
// lib/video/auto-end.ts.)

const ns = (v: bigint | number | undefined) => Number(v ?? 0);
const SIP_KIND = 3; // ParticipantInfo_Kind.SIP (not exported by livekit-server-sdk)

export async function POST(req: Request) {
  const cfg = await liveKitConfig();
  if (!cfg) return new Response("not configured", { status: 503 });
  const body = await req.text();
  let event;
  try { event = await new WebhookReceiver(cfg.key, cfg.secret).receive(body, req.headers.get("authorization") ?? undefined); }
  catch { return new Response("bad signature", { status: 401 }); }

  const db = createAdminClient();

  if (event.event === "egress_ended" && event.egressInfo) {
    const info = event.egressInfo;
    const { data: eg } = await db.from("video_egresses").select("egress_id, meeting_id, recording_id, storage_path, started_by, status").eq("egress_id", info.egressId).maybeSingle();
    if (!eg || eg.status !== "active") return Response.json({ ok: true }); // not ours, or already handled
    const file = info.fileResults?.[0];
    if (info.status !== EgressStatus.EGRESS_COMPLETE || !file || ns(file.size) === 0) {
      await db.from("video_egresses").update({ status: "failed", error: (info.error || "No audio was recorded.").slice(0, 1000) }).eq("egress_id", eg.egress_id);
      return Response.json({ ok: true });
    }
    const { data: m } = await db.from("video_meetings").select("id, workspace_id, title").eq("id", eg.meeting_id).maybeSingle();
    if (!m) return Response.json({ ok: true });
    const startedAt = new Date(ns(file.startedAt) / 1e6);
    const { error } = await db.from("recordings").insert({
      id: eg.recording_id, workspace_id: m.workspace_id, created_by: eg.started_by, title: m.title, source: "video_call",
      duration_sec: Math.round(ns(file.duration) / 1e9), status: "processing", storage_path: eg.storage_path,
    });
    if (error) {
      console.error("[livekit webhook] recording row:", error.message);
      await db.from("video_egresses").update({ status: "failed", error: error.message.slice(0, 1000) }).eq("egress_id", eg.egress_id);
      return Response.json({ ok: true });
    }
    await Promise.all([
      db.from("video_egresses").update({ status: "done", file_started_at: startedAt.toISOString() }).eq("egress_id", eg.egress_id),
      db.from("video_meetings").update({ recording_id: eg.recording_id }).eq("id", m.id),
    ]);
    await logMeetingToCrm(db, { meetingId: m.id, recordingId: eg.recording_id, startedBy: eg.started_by, durationSec: Math.round(ns(file.duration) / 1e9), startedAt })
      .catch((e) => console.error("[livekit webhook] crm:", e instanceof Error ? e.message : e));
    after(() => runTranscription(db, eg.recording_id, {
      afterTranscript: () => nameMeetingSpeakers(db, eg.recording_id, m.id, startedAt),
      afterSummary: () => addSummaryToCrm(db, eg.recording_id),
    }));
    return Response.json({ ok: true });
  }

  // Dial-in callers join the room straight from the SIP service, so Redial
  // has no row for them yet: list them with the last digits of their number.
  if (event.event === "participant_joined" && event.room?.name && event.participant && Number(event.participant.kind) === SIP_KIND) {
    const { data: m } = await db.from("video_meetings").select("id").eq("room_name", event.room.name).maybeSingle();
    if (m) {
      const number = event.participant.attributes?.["sip.phoneNumber"] ?? "";
      const name = number.length >= 4 ? `Phone caller ···${number.slice(-4)}` : "Phone caller";
      await db.from("video_participants").upsert(
        { meeting_id: m.id, identity: event.participant.identity, name, role: "guest", admitted: true, joined_at: new Date().toISOString(), left_at: null },
        { onConflict: "meeting_id,identity" },
      );
    }
    return Response.json({ ok: true });
  }

  if (event.event === "participant_left" && event.room?.name && event.participant?.identity) {
    const { data: m } = await db.from("video_meetings").select("id").eq("room_name", event.room.name).maybeSingle();
    if (m) await db.from("video_participants").update({ left_at: "now" }).eq("meeting_id", m.id).eq("identity", event.participant.identity);
    return Response.json({ ok: true });
  }

  return Response.json({ ok: true });
}
