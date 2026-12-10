import Link from "next/link";
import { notFound } from "next/navigation";
import { ArrowLeft, VideoOff } from "lucide-react";
import { Button } from "@/components/ui/button";
import { LocalDate } from "@/components/local-date";
import { isStaff } from "@/lib/billing/features";
import { getMyProfile, isUuid, requireUser } from "@/lib/data";
import { createClient } from "@/lib/supabase/server";
import { MeetingRoom } from "./meeting-room";

export const metadata = { title: "Video call · Redial" };

// One meeting: the full-screen room while it's on, a short summary once it's over.
export default async function MeetingPage({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!isUuid(id)) notFound();
  const user = await requireUser();
  const supabase = await createClient();
  if (!(await isStaff(supabase))) notFound();
  const { data: m } = await supabase.from("video_meetings").select("id, title, status, host_id, workspace_id, started_at, ended_at, join_code, scheduled_start, record").eq("id", id).maybeSingle();
  if (!m) notFound();

  if (m.status === "ended" || m.status === "canceled") {
    return (
      <div className="mx-auto w-full max-w-lg px-4 py-16 text-center">
        <VideoOff className="mx-auto size-10 text-muted-foreground" />
        <h1 className="mt-4 text-xl font-semibold">{m.title}</h1>
        <p className="mt-1 text-sm text-muted-foreground">
          {m.status === "canceled" ? "This meeting was canceled." : <>This meeting ended{m.ended_at ? <> <LocalDate iso={m.ended_at} short /></> : null}.</>}
        </p>
        <Button className="mt-6" variant="outline" nativeButton={false} render={<Link href="/video" />}><ArrowLeft /> All meetings</Button>
      </div>
    );
  }

  const [{ data: member }, profile] = await Promise.all([
    supabase.from("workspace_members").select("role").eq("workspace_id", m.workspace_id).eq("user_id", user.id).maybeSingle(),
    getMyProfile(),
  ]);
  const canEnd = m.host_id === user.id || member?.role === "owner" || member?.role === "admin";
  return <MeetingRoom meetingId={m.id} title={m.title} name={profile.fullName || user.email.split("@")[0]} canEnd={canEnd} joinCode={m.join_code} scheduledStart={m.status === "scheduled" ? m.scheduled_start : null} record={m.record as "off" | "ask" | "auto"} />;
}
