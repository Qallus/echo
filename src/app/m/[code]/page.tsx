import type { Metadata } from "next";
import { cache } from "react";
import { notFound } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { GuestJoin } from "./guest-join";

// A guest's way into a video meeting: no account needed. They check their
// camera and mic, give their name, and wait until the host lets them in.

type PublicMeeting = { title: string; status: string; lobby: boolean; record: "off" | "ask" | "auto"; scheduled_start: string | null; host: string; company?: string | null };
const CODE = /^[0-9a-f]{3}-[0-9a-f]{4}-[0-9a-f]{3}$/;

const load = cache(async (code: string): Promise<PublicMeeting | null> => {
  if (!CODE.test(code)) return null;
  const supabase = await createClient();
  const { data } = await supabase.rpc("video_meeting_public", { p_code: code });
  return (data as PublicMeeting | null) ?? null;
});

export async function generateMetadata({ params }: { params: Promise<{ code: string }> }): Promise<Metadata> {
  const m = await load((await params).code.toLowerCase());
  return { title: m ? `${m.title} · Redial video` : "Meeting not found", robots: { index: false } };
}

export default async function GuestMeetingPage({ params, searchParams }: { params: Promise<{ code: string }>; searchParams: Promise<{ p?: string; k?: string }> }) {
  const code = (await params).code.toLowerCase();
  const { p, k } = await searchParams;
  // An invited guest's own link carries their pass (participant id + key).
  const invite = typeof p === "string" && /^[0-9a-f-]{36}$/i.test(p) && typeof k === "string" && /^[0-9a-f]{20,100}$/i.test(k) ? { participantId: p, key: k } : null;
  const m = await load(code);
  if (!m) notFound();
  return <GuestJoin code={code} title={m.title} host={m.host} company={m.company ?? null} startsAt={m.status === "scheduled" ? m.scheduled_start : null} ended={m.status === "ended" || m.status === "canceled"} record={m.record} invite={invite} />;
}
