"use server";

import { dialInNumber, formatNumber, formatPin } from "./dial-in";
import { createHash, randomBytes } from "node:crypto";
import { revalidatePath } from "next/cache";
import { saveContact } from "@/lib/admin/actions/crm";
import { videoAccess } from "./access";
import { getMyProfile, isUuid, listWorkspaces, requireUser } from "@/lib/data";
import { linksForEvent, pushDeletes, pushEventChange } from "@/lib/google/calendar-sync";
import { msPushDeletes, msPushEventChange } from "@/lib/microsoft/calendar-sync";
import { siteUrl } from "@/lib/notify/senders";
import { createClient } from "@/lib/supabase/server";
import { matchContacts } from "./crm";
import { sendCancellation, sendInvite, type InviteMeeting } from "./invites";
import { liveKitConfig, roomService } from "./livekit";
import { startAudioEgress, stopEgress, storageConfig } from "./recording";

// Video step 2: members start, end and chat in meetings. Every write goes
// through the person's own client, so RLS decides (host or workspace
// owner/admin may end a meeting). Staff, and everyone once Video is opened.

type Result<T = null> = { ok: true; data: T } | { ok: false; error: string };

async function guard() {
  const user = await requireUser();
  const supabase = await createClient();
  const access = await videoAccess(supabase);
  if (!access.allowed) return { ok: false, error: "Video calls aren't open yet." } as const;
  return { ok: true, user, supabase, access } as const;
}

/** Starts a meeting now, in the person's Personal workspace unless they pick another. */
export async function startMeeting(input: { title?: string; workspaceId?: string }): Promise<Result<{ id: string }>> {
  const g = await guard();
  if (!g.ok) return { ok: false, error: g.error };
  const workspaces = await listWorkspaces();
  const ws = (input.workspaceId && workspaces.find((w) => w.id === input.workspaceId)) || workspaces.find((w) => w.isPersonal);
  if (!ws) return { ok: false, error: "No workspace to hold the meeting in." };
  const title = (input.title ?? "").trim().slice(0, 200) || "Video call";
  const { data, error } = await g.supabase.from("video_meetings")
    .insert({ workspace_id: ws.id, host_id: g.user.id, title, status: "live", started_at: "now" })
    .select("id").single();
  if (error || !data) return { ok: false, error: "Couldn't start the meeting." };
  revalidatePath("/video");
  return { ok: true, data: { id: data.id } };
}

/** Ends the meeting for everyone: the room closes and the meeting is marked ended. */
export async function endMeeting(meetingId: string): Promise<Result> {
  if (!isUuid(meetingId)) return { ok: false, error: "Which meeting?" };
  const g = await guard();
  if (!g.ok) return { ok: false, error: g.error };
  const { data, error } = await g.supabase.from("video_meetings")
    .update({ status: "ended", ended_at: "now" }).eq("id", meetingId).in("status", ["scheduled", "live"])
    .select("room_name").maybeSingle();
  if (error) return { ok: false, error: "Couldn't end the meeting." };
  if (!data) return { ok: false, error: "Only the host or a workspace admin can end this meeting." };
  const cfg = await liveKitConfig();
  if (cfg) await roomService(cfg).deleteRoom(data.room_name).catch(() => {}); // already empty is fine
  await g.supabase.from("video_participants").update({ left_at: "now" }).eq("meeting_id", meetingId).is("left_at", null);
  revalidatePath("/video");
  revalidatePath(`/video/${meetingId}`);
  return { ok: true, data: null };
}

/** Keeps a chat line the person sent, with the meeting. */
export async function saveChatMessage(meetingId: string, body: string): Promise<Result> {
  const text = body.trim().slice(0, 4000);
  if (!isUuid(meetingId) || !text) return { ok: false, error: "Nothing to save." };
  const g = await guard();
  if (!g.ok) return { ok: false, error: g.error };
  const { data: me } = await g.supabase.from("video_participants").select("id, name").eq("meeting_id", meetingId).eq("user_id", g.user.id).maybeSingle();
  if (!me) return { ok: false, error: "You're not in this meeting." };
  const { error } = await g.supabase.from("video_messages").insert({ meeting_id: meetingId, participant_id: me.id, name: me.name, body: text });
  return error ? { ok: false, error: "Couldn't save the message." } : { ok: true, data: null };
}

/** Lets waiting guests in, or turns them away. RLS allows only whoever runs the meeting. */
export async function letGuestsIn(meetingId: string, participantIds: string[], admit: boolean): Promise<Result> {
  const ids = participantIds.filter(isUuid).slice(0, 100);
  if (!isUuid(meetingId) || !ids.length) return { ok: false, error: "Who?" };
  const g = await guard();
  if (!g.ok) return { ok: false, error: g.error };
  const { data, error } = await g.supabase.from("video_participants")
    .update(admit ? { admitted: true } : { denied_at: "now", left_at: "now" })
    .eq("meeting_id", meetingId).eq("role", "guest").in("id", ids).select("id, email, contact_id");
  if (error) return { ok: false, error: "Couldn't update the waiting room." };
  if (!data?.length) return { ok: false, error: "Only the host or a workspace admin can let guests in." };
  // Guests who gave an email the host has as a contact: the meeting goes on that contact's timeline.
  if (admit) {
    const found = await matchContacts(g.supabase, data.filter((p) => p.email && !p.contact_id).map((p) => p.email!));
    await Promise.all(data.filter((p) => p.email && found.has(p.email.toLowerCase())).map((p) =>
      g.supabase.from("video_participants").update({ contact_id: found.get(p.email!.toLowerCase())! }).eq("id", p.id)));
  }
  return { ok: true, data: null };
}

const EMAIL = /^[^@\s]+@[^@\s]+\.[^@\s]+$/;

export type ScheduleInput = {
  title?: string; startsAt: string; minutes: number; guests: string[]; lobby: boolean; addToCalendar: boolean; timeZone: string;
  /** Start it now instead (no calendar entry; guests are emailed a link to join now). */
  now?: boolean;
  /** Started from a contact or deal: the meeting is linked to it. */
  contactId?: string | null; dealId?: string | null;
};

/**
 * Schedules a meeting for later: invited guests each get their own link
 * (already let in, so they skip the waiting room) by email with a calendar
 * file, and the meeting can go on the host's Redial calendar, which syncs to
 * their Google or Outlook calendar when connected.
 */
export async function scheduleMeeting(input: ScheduleInput): Promise<Result<{ id: string; link: string; invited: number; failed: string[] }>> {
  const g = await guard();
  if (!g.ok) return { ok: false, error: g.error };
  const now = Boolean(input.now);
  const start = now ? new Date() : new Date(input.startsAt);
  if (Number.isNaN(start.getTime())) return { ok: false, error: "Pick a date and time." };
  if (start.getTime() < Date.now() - 5 * 60_000) return { ok: false, error: "That time has already passed." };
  const minutes = Math.round(Number(input.minutes));
  if (!(minutes >= 5 && minutes <= 480)) return { ok: false, error: "Pick how long it runs." };
  const end = new Date(start.getTime() + minutes * 60_000);
  const guests = [...new Set((input.guests ?? []).map((e) => e.trim().toLowerCase()).filter(Boolean))];
  const bad = guests.find((e) => !EMAIL.test(e) || e.length > 320);
  if (bad) return { ok: false, error: `"${bad}" doesn't look like an email address.` };
  if (guests.length > 20) return { ok: false, error: "Invite up to 20 guests." };

  const ws = (await listWorkspaces()).find((w) => w.isPersonal);
  if (!ws) return { ok: false, error: "No workspace to hold the meeting in." };
  const title = (input.title ?? "").trim().slice(0, 200) || "Video call";

  // A contact or deal it was started from, if this person can see it (RLS).
  const [{ data: deal }, { data: contact }] = await Promise.all([
    input.dealId && isUuid(input.dealId) ? g.supabase.from("crm_deals").select("id, contact_id").eq("id", input.dealId).maybeSingle() : Promise.resolve({ data: null }),
    input.contactId && isUuid(input.contactId) ? g.supabase.from("crm_contacts").select("id").eq("id", input.contactId).maybeSingle() : Promise.resolve({ data: null }),
  ]);
  const contactId = contact?.id ?? deal?.contact_id ?? null;

  const { data: m, error } = await g.supabase.from("video_meetings")
    .insert({
      workspace_id: ws.id, host_id: g.user.id, title, lobby: Boolean(input.lobby), contact_id: contactId, deal_id: deal?.id ?? null,
      ...(now ? { status: "live", started_at: "now" } : { status: "scheduled", scheduled_start: start.toISOString(), scheduled_end: end.toISOString() }),
    })
    .select("id, join_code, dial_pin").single();
  if (error || !m) return { ok: false, error: "Couldn't schedule the meeting." };
  const link = siteUrl(`/m/${m.join_code}`);
  const dialNumber = await dialInNumber();
  const dialIn = dialNumber && m.dial_pin ? { number: formatNumber(dialNumber), pin: m.dial_pin } : undefined;

  // Each guest's own link: their participant id plus a key only they get.
  const keys = new Map(guests.map((e) => [e, randomBytes(24).toString("hex")]));
  const known = await matchContacts(g.supabase, guests, contactId);
  const { data: rows } = guests.length ? await g.supabase.from("video_participants").insert(guests.map((e) => ({
    meeting_id: m.id, role: "guest", name: e.split("@")[0].slice(0, 120), email: e, admitted: true, invited_at: "now", contact_id: known.get(e) ?? null,
    guest_key_hash: createHash("sha256").update(keys.get(e)!).digest("hex"),
  }))).select("id, email") : { data: [] as { id: string; email: string | null }[] };

  if (input.addToCalendar && !now) {
    const { data: ev } = await g.supabase.from("calendar_events").insert({
      workspace_id: ws.id, kind: "appointment", title, starts_at: start.toISOString(), ends_at: end.toISOString(), all_day: false,
      location: siteUrl(`/video/${m.id}`), notes: `Redial video meeting.\nGuest link: ${link}${dialIn ? `\nJoin by phone: ${dialIn.number}, PIN ${formatPin(dialIn.pin)}#` : ""}`, attendees: guests.slice(0, 30),
    }).select("id").single();
    if (ev) {
      await g.supabase.from("video_meetings").update({ calendar_event_id: ev.id }).eq("id", m.id);
      await Promise.all([pushEventChange(g.supabase, g.user.id, ev.id), msPushEventChange(g.supabase, g.user.id, ev.id)]);
      revalidatePath("/calendar");
    }
  }

  const profile = await getMyProfile();
  const meeting: InviteMeeting = { id: m.id, title, start, end, timeZone: input.timeZone, host: profile.fullName || g.user.email.split("@")[0], hostEmail: g.user.email || null, now, dialIn };
  const failed: string[] = [];
  await Promise.all((rows ?? []).map(async (r) => {
    if (!r.email) return;
    const res = await sendInvite(r.email, meeting, siteUrl(`/m/${m.join_code}?p=${r.id}&k=${keys.get(r.email)}`));
    if (!res.ok) { failed.push(r.email); console.error("[video] invite email failed:", res.error); }
  }));
  revalidatePath("/video");
  return { ok: true, data: { id: m.id, link, invited: (rows?.length ?? 0) - failed.length, failed } };
}

/** Cancels a scheduled meeting: invited guests are told, and it comes off the calendar. */
export async function cancelMeeting(meetingId: string, timeZone: string): Promise<Result<{ told: number }>> {
  if (!isUuid(meetingId)) return { ok: false, error: "Which meeting?" };
  const g = await guard();
  if (!g.ok) return { ok: false, error: g.error };
  const { data: m } = await g.supabase.from("video_meetings").update({ status: "canceled" })
    .eq("id", meetingId).eq("status", "scheduled").select("id, title, scheduled_start, scheduled_end, calendar_event_id").maybeSingle();
  if (!m) return { ok: false, error: "Only the host or a workspace admin can cancel a meeting that hasn't started." };

  if (m.calendar_event_id) {
    const links = await linksForEvent(g.supabase, m.calendar_event_id);
    const { error } = await g.supabase.from("calendar_events").delete().eq("id", m.calendar_event_id);
    if (!error && links.length) await Promise.all([pushDeletes(g.supabase, g.user.id, links), msPushDeletes(g.supabase, g.user.id, links)]);
    revalidatePath("/calendar");
  }

  let told = 0;
  if (m.scheduled_start) {
    const { data: invited } = await g.supabase.from("video_participants").select("email").eq("meeting_id", m.id).not("invited_at", "is", null).not("email", "is", null);
    const profile = await getMyProfile();
    const start = new Date(m.scheduled_start);
    const meeting: InviteMeeting = { id: m.id, title: m.title, start, end: m.scheduled_end ? new Date(m.scheduled_end) : start, timeZone, host: profile.fullName || g.user.email.split("@")[0], hostEmail: g.user.email || null };
    const results = await Promise.all((invited ?? []).map((r) => sendCancellation(r.email!, meeting)));
    told = results.filter((r) => r.ok).length;
  }
  revalidatePath("/video");
  revalidatePath(`/video/${meetingId}`);
  return { ok: true, data: { told } };
}

/** Starts recording the meeting (host or workspace owner/admin). Everyone in it sees a Recording badge. */
export async function startRecording(meetingId: string): Promise<Result> {
  if (!isUuid(meetingId)) return { ok: false, error: "Which meeting?" };
  const g = await guard();
  if (!g.ok) return { ok: false, error: g.error };
  if (!g.access.staff && !g.access.limits.recording) return { ok: false, error: "Recording meetings isn't available on your plan yet." };
  const [cfg, store] = await Promise.all([liveKitConfig(), storageConfig()]);
  if (!cfg) return { ok: false, error: "The video server isn't connected." };
  if (!store) return { ok: false, error: "Recording isn't set up yet: add the storage key in Admin → Settings → Integrations → Video." };
  const { data: m } = await g.supabase.from("video_meetings").select("id, workspace_id, room_name, status, record").eq("id", meetingId).maybeSingle();
  if (!m || m.status !== "live") return { ok: false, error: "The meeting isn't on." };
  if (m.record === "off") return { ok: false, error: "Recording is turned off for this meeting." };
  const { data: running } = await g.supabase.from("video_egresses").select("egress_id").eq("meeting_id", m.id).eq("status", "active").limit(1);
  if (running?.length) return { ok: true, data: null };

  const recordingId = crypto.randomUUID();
  const storagePath = `${m.workspace_id}/${recordingId}/meeting.ogg`;
  let egressId: string;
  try { egressId = await startAudioEgress(cfg, store, m.room_name, storagePath); }
  catch (e) { console.error("[video] start recording:", e instanceof Error ? e.message : e); return { ok: false, error: "The recorder couldn't start. Try again in a moment." }; }
  const { error } = await g.supabase.from("video_egresses").insert({ egress_id: egressId, meeting_id: m.id, recording_id: recordingId, storage_path: storagePath, started_by: g.user.id });
  if (error) {
    await stopEgress(cfg, egressId).catch(() => {});
    return { ok: false, error: "Only the host or a workspace admin can record." };
  }
  return { ok: true, data: null };
}

/** Stops the meeting's recording. The transcript and summary follow a minute or two later. */
export async function stopRecording(meetingId: string): Promise<Result> {
  if (!isUuid(meetingId)) return { ok: false, error: "Which meeting?" };
  const g = await guard();
  if (!g.ok) return { ok: false, error: g.error };
  const cfg = await liveKitConfig();
  if (!cfg) return { ok: false, error: "The video server isn't connected." };
  const { data: m } = await g.supabase.from("video_meetings").select("id, host_id, workspace_id").eq("id", meetingId).maybeSingle();
  if (!m) return { ok: false, error: "Meeting not found." };
  const { data: member } = await g.supabase.from("workspace_members").select("role").eq("workspace_id", m.workspace_id).eq("user_id", g.user.id).maybeSingle();
  if (m.host_id !== g.user.id && member?.role !== "owner" && member?.role !== "admin") return { ok: false, error: "Only the host or a workspace admin can stop the recording." };
  const { data: running } = await g.supabase.from("video_egresses").select("egress_id").eq("meeting_id", m.id).eq("status", "active");
  await Promise.all((running ?? []).map((r) => stopEgress(cfg, r.egress_id).catch((e) => console.error("[video] stop recording:", e instanceof Error ? e.message : e))));
  return { ok: true, data: null };
}

export type SpeakerTurn = { identity: string; start: number; end: number }; // epoch ms

/** Who was talking when, from a member's browser while recording, to name the transcript's speakers. */
export async function saveSpeakerTurns(meetingId: string, turns: SpeakerTurn[]): Promise<Result> {
  if (!isUuid(meetingId)) return { ok: false, error: "Which meeting?" };
  const rows = (Array.isArray(turns) ? turns : []).slice(0, 500)
    .filter((t) => typeof t?.identity === "string" && t.identity.length <= 100 && Number.isFinite(t.start) && Number.isFinite(t.end) && t.end >= t.start && t.end - t.start < 3_600_000)
    .map((t) => ({ meeting_id: meetingId, identity: t.identity, started_at: new Date(t.start).toISOString(), ended_at: new Date(t.end).toISOString() }));
  if (!rows.length) return { ok: true, data: null };
  const g = await guard();
  if (!g.ok) return { ok: false, error: g.error };
  const { error } = await g.supabase.from("video_speaker_turns").insert(rows);
  return error ? { ok: false, error: "Couldn't save." } : { ok: true, data: null };
}

/**
 * "Save as contact" for a guest who wasn't in the CRM: matches their email
 * first, otherwise adds them as a lead (source "Video call"). The meeting's
 * recording, if any, is attached to them and logged on their timeline.
 */
export async function saveGuestAsContact(meetingId: string, participantId: string): Promise<Result<{ contactId: string }>> {
  const g = await guard();
  if (!g.ok) return { ok: false, error: g.error };
  if (!isUuid(meetingId) || !isUuid(participantId)) return { ok: false, error: "Not found." };
  const { data: p } = await g.supabase.from("video_participants").select("id, name, email, contact_id")
    .eq("id", participantId).eq("meeting_id", meetingId).eq("role", "guest").maybeSingle();
  if (!p) return { ok: false, error: "Not found." };
  if (p.contact_id) return { ok: true, data: { contactId: p.contact_id } };

  let contactId = p.email ? (await matchContacts(g.supabase, [p.email])).get(p.email.toLowerCase()) : undefined;
  if (!contactId) {
    const [first, ...rest] = (p.name || p.email?.split("@")[0] || "Guest").trim().split(/\s+/);
    const saved = await saveContact(null, { first_name: first, last_name: rest.join(" "), email: p.email ?? "", role: "lead", source: "Video call" });
    if (!saved.id) return { ok: false, error: saved.error ?? "Couldn't save the contact." };
    contactId = saved.id;
  }
  const { error } = await g.supabase.from("video_participants").update({ contact_id: contactId }).eq("id", p.id);
  if (error) return { ok: false, error: "Saved the contact, but couldn't link them to the meeting." };

  const { data: m } = await g.supabase.from("video_meetings").select("title, started_at, ended_at").eq("id", meetingId).maybeSingle();
  const { data: rec } = await g.supabase.from("video_egresses").select("recording_id").eq("meeting_id", meetingId).eq("status", "done").not("recording_id", "is", null);
  for (const r of rec ?? []) {
    await g.supabase.from("recording_attachments").upsert({ recording_id: r.recording_id, target_type: "contact", target_id: contactId, created_by: g.user.id },
      { onConflict: "recording_id,target_type,target_id", ignoreDuplicates: true });
    const { data: c } = await g.supabase.from("crm_contacts").select("workspace_id").eq("id", contactId).maybeSingle();
    const secs = m?.started_at && m.ended_at ? Math.round((Date.parse(m.ended_at) - Date.parse(m.started_at)) / 1000) : null;
    const { error: e } = await g.supabase.from("crm_activities").insert({
      kind: "meeting", subject: `Video meeting: ${m?.title ?? "Video call"}`.slice(0, 300), body: "Recorded video meeting.", status: "completed",
      contact_id: contactId, workspace_id: c?.workspace_id ?? null, recording_id: r.recording_id,
      duration_seconds: secs, occurred_at: m?.started_at ?? new Date().toISOString(),
    });
    if (e) console.error("[video] guest activity:", e.message);
  }
  revalidatePath(`/video/${meetingId}`);
  return { ok: true, data: { contactId } };
}
