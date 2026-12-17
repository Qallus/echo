"use server";

import { getMyProfile, getRecordingDetail, isUuid, requireUser } from "@/lib/data";
import { emailHtml, sendEmail, siteUrl } from "@/lib/notify/senders";
import { resolveSpeakers, speakerName } from "@/lib/speakers";
import { createClient } from "@/lib/supabase/server";
import { videoAccess } from "./access";
import { dateText, durationText, meetingSpan, timeText, type MeetingTimesRow } from "./times";

// The details panel on the Video list: who was there, the summary, action
// items and transcript (when it was recorded), and a recap email. Reads and
// sends as the signed-in person, so RLS decides what they see.

type Result<T> = { ok: true; data: T } | { ok: false; error: string };

export type MeetingPerson = {
  id: string; name: string; email: string | null; phone: string | null; role: string; contactId: string | null;
  joinedAt: string | null; leftAt: string | null; invited: boolean; status: "joined" | "invited" | "waiting" | "turned away";
};

export type MeetingDetail = {
  people: MeetingPerson[];
  link: string;
  contact: { id: string; name: string } | null;
  deal: { id: string; title: string } | null;
  canManage: boolean;
  recording: null | {
    id: string; status: string;
    overview: string | null; keyPoints: string[];
    actions: { id: string; text: string; done: boolean; owner: string }[];
    transcript: { who: string; at: number; text: string }[];
  };
};

export async function meetingDetails(meetingId: string): Promise<Result<MeetingDetail>> {
  if (!isUuid(meetingId)) return { ok: false, error: "Which meeting?" };
  const user = await requireUser();
  const supabase = await createClient();
  if (!(await videoAccess(supabase)).allowed) return { ok: false, error: "Video calls aren't open yet." };
  const { data: m } = await supabase.from("video_meetings")
    .select("id, join_code, host_id, workspace_id, recording_id, contact:crm_contacts(id, first_name, last_name, company_name), deal:crm_deals(id, title)")
    .eq("id", meetingId).maybeSingle();
  if (!m) return { ok: false, error: "Meeting not found." };

  const [{ data: rows }, { data: member }, rec] = await Promise.all([
    supabase.from("video_participants").select("id, name, email, phone, role, contact_id, joined_at, left_at, invited_at, admitted, denied_at")
      .eq("meeting_id", m.id).order("created_at"),
    supabase.from("workspace_members").select("role").eq("workspace_id", m.workspace_id).eq("user_id", user.id).maybeSingle(),
    m.recording_id ? getRecordingDetail(m.recording_id) : Promise.resolve(null),
  ]);

  const contact = (Array.isArray(m.contact) ? m.contact[0] : m.contact) as { id: string; first_name: string | null; last_name: string | null; company_name: string | null } | null;
  const deal = (Array.isArray(m.deal) ? m.deal[0] : m.deal) as { id: string; title: string } | null;
  const speakers = rec ? resolveSpeakers(rec.segments, rec.speakers, rec.owner) : null;

  return {
    ok: true,
    data: {
      people: (rows ?? []).map((p) => ({
        id: p.id, name: p.name || "Guest", email: p.email, phone: p.phone, role: p.role, contactId: p.contact_id,
        joinedAt: p.joined_at, leftAt: p.left_at, invited: Boolean(p.invited_at),
        status: p.denied_at ? "turned away" : p.joined_at ? "joined" : p.admitted ? "invited" : "waiting",
      })),
      link: siteUrl(`/m/${m.join_code}`),
      contact: contact ? { id: contact.id, name: [contact.first_name, contact.last_name].filter(Boolean).join(" ") || contact.company_name || "Contact" } : null,
      deal,
      canManage: m.host_id === user.id || member?.role === "owner" || member?.role === "admin",
      recording: rec ? {
        id: rec.recording.id, status: rec.recording.status,
        overview: rec.summary?.overview ?? null, keyPoints: rec.summary?.keyPoints ?? [],
        actions: (rec.summary?.actionGroups ?? []).flatMap((g) => g.items.map((i) => ({ ...i, owner: g.owner }))),
        transcript: rec.segments.slice(0, 3000).map((s) => ({ who: speakerName(speakers!, s.speaker), at: s.startSec, text: s.text })),
      } : null,
    },
  };
}

const EMAIL = /^[^@\s]+@[^@\s]+\.[^@\s]+$/;

/** Emails the meeting's summary and action items to the addresses given (people who were there, by default). */
export async function emailMeetingRecap(meetingId: string, emails: string[], timeZone: string): Promise<Result<{ sent: number; failed: string[] }>> {
  if (!isUuid(meetingId)) return { ok: false, error: "Which meeting?" };
  const user = await requireUser();
  const supabase = await createClient();
  if (!(await videoAccess(supabase)).allowed) return { ok: false, error: "Video calls aren't open yet." };
  const to = [...new Set((emails ?? []).map((e) => String(e).trim().toLowerCase()).filter((e) => EMAIL.test(e) && e.length <= 320))].slice(0, 20);
  if (!to.length) return { ok: false, error: "Add at least one email address." };

  const { data: m } = await supabase.from("video_meetings")
    .select("id, title, status, scheduled_start, scheduled_end, started_at, ended_at, created_at, recording_id").eq("id", meetingId).maybeSingle();
  if (!m) return { ok: false, error: "Meeting not found." };
  const rec = m.recording_id ? await getRecordingDetail(m.recording_id) : null;
  if (!rec?.summary) return { ok: false, error: "There's no summary to send yet. It's made once the recording is transcribed." };

  const span = meetingSpan(m as MeetingTimesRow);
  let tz: string | undefined = timeZone;
  try { dateText(span.start, tz); } catch { tz = undefined; }
  const when = `${dateText(span.start, tz)}, ${timeText(span.start, tz)}${span.end ? ` to ${timeText(span.end, tz)}` : ""}${span.seconds ? ` (${durationText(span.seconds)})` : ""}`;
  const items = rec.summary.actionGroups.flatMap((g) => g.items.map((i) => `${i.done ? "✓" : "•"} ${i.text}${g.owner !== "Unassigned" ? ` (${g.owner})` : ""}`));
  const text = [
    when,
    rec.summary.overview ? `\n${rec.summary.overview}` : "",
    rec.summary.keyPoints.length ? `\nKey points:\n${rec.summary.keyPoints.map((k) => `• ${k}`).join("\n")}` : "",
    items.length ? `\nAction items:\n${items.join("\n")}` : "",
  ].filter(Boolean).join("\n");

  const host = (await getMyProfile()).fullName || user.email.split("@")[0];
  const title = `Recap: ${m.title}`;
  // emailHtml escapes the body; keep its line breaks.
  const html = emailHtml({ title, body: text, footer: `Sent by Redial for ${host}. Reply to this email to reach them.` })
    .replace('color:#404040">', 'color:#404040;white-space:pre-line">');
  const failed: string[] = [];
  let sent = 0;
  for (const email of to) {
    const r = await sendEmail(email, title, html, `${title}\n\n${text}`, { fromName: host, replyTo: user.email || undefined });
    if (r.ok) sent++; else failed.push(email);
  }
  return { ok: true, data: { sent, failed } };
}
