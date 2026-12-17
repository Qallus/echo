import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft, FileAudio, Video, VideoOff } from "lucide-react";
import { Button } from "@/components/ui/button";
import { LocalDate } from "@/components/local-date";
import { canUseVideo } from "@/lib/video/access";
import { getMyProfile, isUuid, requireUser } from "@/lib/data";
import { createClient } from "@/lib/supabase/server";
import { GuestContacts } from "./guest-contacts";
import { MeetingRoom } from "./meeting-room";
import { dialInNumber, formatNumber, formatPin } from "@/lib/video/dial-in";
import { textLines } from "@/lib/video/deliver";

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
    const ended = m.status === "ended";
    const minutes = ended && m.started_at && m.ended_at ? Math.max(1, Math.round((Date.parse(m.ended_at) - Date.parse(m.started_at)) / 60000)) : null;
    const guests = (people ?? []).filter((p) => p.role === "guest").length;
    return (
      <div className="mx-auto w-full max-w-2xl px-4 py-8 sm:py-14">
        <Button variant="ghost" size="sm" className="-ml-2 mb-4" nativeButton={false} render={<Link href="/video" />}><ArrowLeft /> All meetings</Button>
        <section className="overflow-hidden rounded-2xl border bg-card">
          <div className="flex items-start gap-4 border-b bg-muted/40 p-5 sm:p-6">
            <span className="grid size-11 shrink-0 place-items-center rounded-xl bg-foreground text-background">{ended ? <Video className="size-5" /> : <VideoOff className="size-5" />}</span>
            <div className="min-w-0 flex-1">
              <p className="text-xs font-medium tracking-wide text-muted-foreground uppercase">{ended ? "Meeting ended" : "Meeting canceled"}</p>
              <h1 className="mt-0.5 truncate text-xl font-semibold tracking-tight">{m.title}</h1>
              <p className="mt-1 text-sm text-muted-foreground">
                {ended ? <>{m.ended_at ? <LocalDate iso={m.ended_at} short /> : "Ended"}</> : "Invited guests were told, and it came off your calendar."}
              </p>
            </div>
          </div>
          {ended && (
            <dl className="grid grid-cols-3 divide-x border-b text-center">
              {[["Length", minutes ? (minutes < 60 ? `${minutes} min` : `${Math.floor(minutes / 60)} hr ${minutes % 60 ? `${minutes % 60} min` : ""}`.trim()) : "—"], ["People", String(people?.length ?? 0)], ["Guests", String(guests)]].map(([k, v]) => (
                <div key={k} className="px-2 py-3"><dt className="text-xs text-muted-foreground">{k}</dt><dd className="mt-0.5 text-lg font-semibold tabular-nums">{v}</dd></div>
              ))}
            </dl>
          )}
          <div className="flex flex-wrap gap-2 p-5 sm:px-6">
            {rec?.recording_id
              ? <Button nativeButton={false} render={<Link href={`/recordings/${rec.recording_id}`} />}><FileAudio /> Transcript and summary</Button>
              : ended && <p className="text-sm text-muted-foreground">This meeting wasn&apos;t recorded.</p>}
          </div>
        </section>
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
  const lines = canEnd ? await textLines() : [];
  return <MeetingRoom lines={lines} meetingId={m.id} title={m.title} name={profile.fullName || user.email.split("@")[0]} canEnd={canEnd} joinCode={m.join_code} scheduledStart={m.status === "scheduled" ? m.scheduled_start : null} record={m.record as "off" | "ask" | "auto"} dialIn={dialNumber && m.dial_pin ? { number: formatNumber(dialNumber), pin: formatPin(m.dial_pin) } : null} />;
}
