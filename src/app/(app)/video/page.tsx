import { notFound } from "next/navigation";
import { PageTitle } from "@/components/shell/page-title";
import { canUseVideo } from "@/lib/video/access";
import { requireUser } from "@/lib/data";
import { createClient } from "@/lib/supabase/server";
import { liveKitConfig } from "@/lib/video/livekit";
import { MeetingsList, type MeetingRow } from "./meetings-list";

export const metadata = { title: "Video · Redial" };

// Video meetings across the person's workspaces (RLS decides which).
// Staff only while video is being built.
export default async function VideoPage() {
  await requireUser();
  const supabase = await createClient();
  if (!(await canUseVideo(supabase))) notFound();
  const [{ data }, cfg] = await Promise.all([
    supabase.from("video_meetings")
      .select("id, title, status, scheduled_start, scheduled_end, started_at, ended_at, created_at, recording_id, workspace:workspaces(name), people:video_participants(count), contact:crm_contacts(first_name, last_name, company_name)")
      .order("created_at", { ascending: false }).limit(300),
    liveKitConfig(),
  ]);
  return (
    <div className="w-full space-y-4 px-4 pt-4 pb-6 sm:px-6 lg:px-8 2xl:px-10">
      <PageTitle title="Video">
        <p>Video meetings with your team, clients and leads, recorded and summarized like your calls.</p>
      </PageTitle>
      {!cfg && (
        <p className="rounded-xl border border-amber-500/40 bg-amber-500/10 px-4 py-3 text-sm">
          The video server isn&apos;t connected yet. Add the LiveKit details in Admin → Settings → Integrations.
        </p>
      )}
      <MeetingsList rows={(data ?? []) as unknown as MeetingRow[]} />
    </div>
  );
}
