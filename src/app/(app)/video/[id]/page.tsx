import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft, FileAudio, VideoOff } from "lucide-react";
import { Button } from "@/components/ui/button";
import { LocalDate } from "@/components/local-date";
import { canUseVideo } from "@/lib/video/access";
import { getMyProfile, isUuid, requireUser } from "@/lib/data";
import { createClient } from "@/lib/supabase/server";
import { GuestContacts } from "./guest-contacts";
import { MeetingRoom } from "./meeting-room";
import { dialInNumber, formatNumber, formatPin } from "@/lib/video/dial-in";

export const metadata = { title: "Video call · Redial" };

// One meeting: the full-screen room while it's on, a short summary once it's over.
export default async function MeetingPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!isUuid(id)) notFound();
  const user = await requireUser();
  const supabase = await createClient();
  if (!(await canUseVideo(supabase))) notFound();
  const { data: m } = await supabase.from("video_meetings").select("id, title, status, host_id, workspace_id, started_at, ended_at, join_code, scheduled_start, record, dial_pin").eq("id", id).maybeSingle();
  if (!m) notFound();

  if (m.status === "ended" || m.status === "canceled") {
    const { data: people } = m.status === "ended"
      ? await supabase.from("video_participants").select("id, name, email, role, contact_id").eq("meeting_id", m.id).is("denied_at", null).order("created_at")
      : { data: [] };
    const { data: rec } = await supabase.from("video_egresses").select("recording_id").eq("meeting_id", m.id).eq("status", "done").not("recording_id", "is", null).limit(1).maybeSingle();
    return (
      <div className="mx-auto w-full max-w-lg px-4 py-16 text-center">
        <VideoOff className="mx-auto size-10 text-muted-foreground" />
        <h1 className="mt-4 text-xl font-semibold">{m.title}</h1>
        <p className="mt-1 text-sm text-muted-foreground">
          {m.status === "canceled" ? "This meeting was canceled." : <>This meeting ended{m.ended_at ? <> <LocalDate iso={m.ended_at} short /></> : null}.</>}
        </p>
        <div className="mt-6 flex justify-center gap-2">
          <Button variant="outline" nativeButton={false} render={<Link href="/video" />}><ArrowLeft /> All meetings</Button>
          {rec?.recording_id && <Button nativeButton={false} render={<Link href={`/recordings/${rec.recording_id}`} />}><FileAudio /> Recording</Button>}
        </div>
        <GuestContacts meetingId={m.id} people={(people ?? []).map((p) => ({ id: p.id, name: p.name || "Guest", email: p.email, role: p.role, contactId: p.contact_id }))} />
      </div>
    );
  }

  const [{ data: member }, profile, dialNumber] = await Promise.all([
    supabase.from("workspace_members").select("role").eq("workspace_id", m.workspace_id).eq("user_id", user.id).maybeSingle(),
    getMyProfile(),
    dialInNumber(),
  ]);
  const canEnd = m.host_id === user.id || member?.role === "owner" || member?.role === "admin";
  return <MeetingRoom meetingId={m.id} title={m.title} name={profile.fullName || user.email.split("@")[0]} canEnd={canEnd} joinCode={m.join_code} scheduledStart={m.status === "scheduled" ? m.scheduled_start : null} record={m.record as "off" | "ask" | "auto"} dialIn={dialNumber && m.dial_pin ? { number: formatNumber(dialNumber), pin: formatPin(m.dial_pin) } : null} />;
}
