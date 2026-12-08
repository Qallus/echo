"use server";

import { revalidatePath } from "next/cache";
import { redirect } from "next/navigation";
import { createClient } from "@/lib/supabase/server";
import { columnReady } from "@/lib/schema-ready";
import { getPersonalWorkspace, getRecordingDetail, getUser, isUuid, requireUser } from "@/lib/data";
import { linksForEvent, pushDeletes, pushEventChange } from "@/lib/google/calendar-sync";
import { msPushDeletes, msPushEventChange } from "@/lib/microsoft/calendar-sync";
import { namedLines, readSpeakers, type SpeakerInfo } from "@/lib/speakers";
import { isVisual, type VisualKind } from "@/lib/visuals";
import type { CalendarEvent } from "@/lib/types";
import { formatClock, formatDuration } from "@/lib/format";
import { SAMPLE, SAMPLE_FOLDERS } from "@/lib/sample-data";
import { siteOrigin } from "@/lib/site";
import { relocateAudio } from "@/lib/storage";
import { generateSummary } from "@/lib/summaries/generate";
import { isModelChoice } from "@/lib/ai/providers";

// Server actions. Each uses the signed-in user's client, so RLS still applies.
// Database guards raise plain-English messages, so those are shown as-is.

export type ActionResult = { error?: string };

export async function toggleActionItem(id: string, done: boolean) {
  await requireUser();
  const supabase = await createClient();
  const { error } = await supabase.from("action_items").update({ done }).eq("id", id);
  if (error) throw new Error(error.message);
}

export async function createFolder(name: string, workspaceId: string) {
  const clean = name.trim().slice(0, 120);
  if (!clean || !isUuid(workspaceId)) return;
  await requireUser();
  const supabase = await createClient();
  const { error } = await supabase.from("folders").insert({ workspace_id: workspaceId, name: clean });
  if (error) throw new Error(error.message);
  revalidatePath("/", "layout");
}

// ---------------------------------------------------------------------------
// Business workspaces
// ---------------------------------------------------------------------------

export async function createTeamWorkspace(_: ActionResult, form: FormData): Promise<ActionResult> {
  await requireUser();
  const name = String(form.get("name") ?? "").trim();
  if (!name) return { error: "Give your business workspace a name." };
  const supabase = await createClient();
  const { error } = await supabase.rpc("create_team_workspace", { ws_name: name });
  if (error) return { error: error.message };
  revalidatePath("/", "layout");
  return {};
}

export type InviteResult = ActionResult & { link?: string; email?: string };

export async function inviteMember(_: InviteResult, form: FormData): Promise<InviteResult> {
  await requireUser();
  const workspaceId = String(form.get("workspace_id") ?? "");
  const email = String(form.get("email") ?? "").trim().toLowerCase();
  const role = form.get("role") === "admin" ? "admin" : "member";
  if (!isUuid(workspaceId)) return { error: "Pick a workspace." };
  if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return { error: "Enter a valid email address." };

  const supabase = await createClient();
  const { data, error } = await supabase
    .from("workspace_invites").insert({ workspace_id: workspaceId, email, role }).select("token").single();
  if (error) {
    if (error.code === "23505") return { error: "There's already an open invite for that email. Copy its link below." };
    if (error.code === "42501") return { error: "Only owners and admins of a business workspace can invite people." };
    return { error: error.message };
  }
  revalidatePath("/team");
  return { link: `${await siteOrigin()}/invite/${data.token}`, email };
}

export async function revokeInvite(id: string) {
  await requireUser();
  const supabase = await createClient();
  const { error } = await supabase.from("workspace_invites").delete().eq("id", id);
  if (error) throw new Error(error.message);
  revalidatePath("/team");
}

export async function removeMember(workspaceId: string, userId: string): Promise<ActionResult> {
  const user = await requireUser();
  const supabase = await createClient();
  const { error, count } = await supabase
    .from("workspace_members").delete({ count: "exact" }).eq("workspace_id", workspaceId).eq("user_id", userId);
  if (error) return { error: error.message };
  if (!count) return { error: "Only owners can remove people." };
  revalidatePath("/", "layout");
  if (userId === user.id) redirect("/team");
  return {};
}

export async function acceptInvite(token: string): Promise<ActionResult> {
  await requireUser();
  if (!isUuid(token)) return { error: "This invite link isn't valid." };
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("accept_workspace_invite", { invite_token: token });
  if (error) return { error: error.message };
  revalidatePath("/", "layout");
  redirect(`/library/space/${data}`);
}

// ---------------------------------------------------------------------------
// Bulk recording actions (select one, many or all; also used by drag and drop)
// ---------------------------------------------------------------------------

export type BulkResult = { done: number; errors: string[] };
const MAX_BULK = 200;
const cleanIds = (ids: string[]) => [...new Set(ids)].filter(isUuid).slice(0, MAX_BULK);

// Runs one update per recording so a single refusal doesn't block the rest.
// Workspace changes also move the audio file into the new workspace's folder.
async function eachRecording(ids: string[], update: Record<string, unknown>): Promise<BulkResult> {
  const supabase = await createClient();
  const results = await Promise.all(cleanIds(ids).map(async (id): Promise<string | null> => {
    const r = await supabase.from("recordings").update(update, { count: "exact" }).eq("id", id);
    if (r.error) return r.error.message;
    if (!r.count) return "Recording not found or you don't have access.";
    if ("workspace_id" in update) {
      try { await relocateAudio(supabase, id); } catch (e) { return e instanceof Error ? e.message : String(e); }
    }
    return null;
  }));
  const errors = new Set(results.filter((e): e is string => e !== null));
  return { done: results.filter((e) => e === null).length, errors: [...errors] };
}

// Business <-> Personal. The database allows it only for the recording's
// creator or an owner/admin, and clears the folder.
export async function moveRecordings(ids: string[], workspaceId: string): Promise<BulkResult> {
  await requireUser();
  if (!isUuid(workspaceId)) return { done: 0, errors: ["Pick a workspace."] };
  const res = await eachRecording(ids, { workspace_id: workspaceId });
  revalidatePath("/", "layout");
  return res;
}

// Puts recordings in a folder (moving them to the folder's workspace first if
// needed), or takes them out of their folder when folderId is null.
export async function fileRecordings(ids: string[], folderId: string | null): Promise<BulkResult> {
  await requireUser();
  let res: BulkResult;
  if (!folderId) res = await eachRecording(ids, { folder_id: null });
  else {
    if (!isUuid(folderId)) return { done: 0, errors: ["Pick a folder."] };
    const supabase = await createClient();
    const { data: folder } = await supabase.from("folders").select("workspace_id").eq("id", folderId).maybeSingle();
    if (!folder) return { done: 0, errors: ["Folder not found."] };
    const moved = await eachRecording(ids, { workspace_id: folder.workspace_id }); // no-op when already there
    const filed = await eachRecording(ids, { folder_id: folderId });
    res = { done: filed.done, errors: [...new Set([...moved.errors, ...filed.errors])] };
  }
  revalidatePath("/", "layout");
  return res;
}

export async function trashRecordings(ids: string[], trash: boolean): Promise<BulkResult> {
  await requireUser();
  const res = await eachRecording(ids, { deleted_at: trash ? new Date().toISOString() : null });
  revalidatePath("/", "layout");
  return res;
}

// Archive: out of All files and Unfiled, still searchable and restorable.
export async function archiveRecordings(ids: string[], archived: boolean): Promise<BulkResult> {
  await requireUser();
  if (!(await columnReady("recordings", "archived_at"))) return { done: 0, errors: ["Archive needs a database update first (the recording archive SQL)."] };
  const res = await eachRecording(ids, { archived_at: archived ? new Date().toISOString() : null });
  revalidatePath("/", "layout");
  return res;
}

// Delete forever, from Trash only: the recording, its transcript, summary and
// audio. The database allows it for the creator or a workspace owner/admin.
export async function purgeRecordings(ids: string[]): Promise<BulkResult> {
  await requireUser();
  const supabase = await createClient();
  const results = await Promise.all(cleanIds(ids).map(async (id): Promise<string | null> => {
    const { data: rec } = await supabase.from("recordings").select("id, deleted_at, storage_path").eq("id", id).maybeSingle();
    if (!rec) return "Recording not found or you don't have access.";
    if (!rec.deleted_at) return "Move it to Trash first.";
    const { error, count } = await supabase.from("recordings").delete({ count: "exact" }).eq("id", id);
    if (error) return error.message;
    if (!count) return "Only the person who made a recording, or a workspace owner/admin, can delete it forever.";
    if (rec.storage_path) await supabase.storage.from("recordings").remove([rec.storage_path]);
    return null;
  }));
  revalidatePath("/", "layout");
  const errors = new Set(results.filter((e): e is string => e !== null));
  return { done: results.filter((e) => e === null).length, errors: [...errors] };
}

// One plain-text file: summary, key points, action items and transcript per recording.
export async function exportRecordings(ids: string[]): Promise<{ filename: string; text: string }> {
  await requireUser();
  const details = (await Promise.all(cleanIds(ids).map(getRecordingDetail))).filter((d) => d !== null);
  const text = details
    .map((d) => {
      const { recording: r, segments, summary } = d;
      const lines = [r.title, `${new Date(r.createdAt).toLocaleString("en-US")} · ${formatDuration(r.durationSec)}`, ""];
      if (summary) {
        lines.push("SUMMARY", summary.overview, "");
        if (summary.keyPoints.length) lines.push("KEY POINTS", ...summary.keyPoints.map((k) => `- ${k}`), "");
        const items = summary.actionGroups.flatMap((g) => g.items.map((i) => `- [${i.done ? "x" : " "}] ${i.text} (${g.owner})`));
        if (items.length) lines.push("ACTION ITEMS", ...items, "");
      }
      lines.push("TRANSCRIPT", ...(segments.length ? namedLines(d, formatClock) : ["No transcript yet."]));
      return lines.join("\n");
    })
    .join("\n\n" + "=".repeat(60) + "\n\n");
  const filename = details.length === 1
    ? `${details[0].recording.title.replace(/[^\w\- ]+/g, "").trim().slice(0, 60) || "recording"}.txt`
    : `echo-export-${details.length}-recordings.txt`;
  return { filename, text };
}

// Copies the sample recordings (with transcripts and summaries) into the Personal workspace.
export async function loadSampleData() {
  const user = await requireUser();
  const ws = await getPersonalWorkspace();
  const supabase = await createClient();

  const { data: folders, error: fErr } = await supabase
    .from("folders")
    .insert(SAMPLE_FOLDERS.map((name) => ({ workspace_id: ws.id, name })))
    .select("id, name");
  if (fErr) throw new Error(fErr.message);
  const folderId = (name: string | null) => folders.find((f) => f.name === name)?.id ?? null;

  for (const s of SAMPLE) {
    const r = s.recording;
    const { data: rec, error } = await supabase
      .from("recordings")
      .insert({
        workspace_id: ws.id, created_by: user.id, folder_id: folderId(r.folderId), title: r.title,
        source: r.source, status: r.status, duration_sec: r.durationSec, created_at: r.createdAt, deleted_at: r.deletedAt,
      })
      .select("id")
      .single();
    if (error) throw new Error(error.message);

    const writes = [];
    if (s.segments.length) {
      writes.push(supabase.from("transcript_segments").insert(
        s.segments.map((g, i) => ({ recording_id: rec.id, position: i, speaker: g.speaker, start_sec: g.startSec, text: g.text })),
      ));
    }
    if (s.highlights.length) {
      writes.push(supabase.from("highlights").insert(
        s.highlights.map((h) => ({ recording_id: rec.id, start_sec: h.startSec, text: h.text })),
      ));
    }
    if (s.summary) {
      const sum = s.summary;
      writes.push(supabase.from("summaries").insert({
        recording_id: rec.id, template: sum.template, model: sum.model, overview: sum.overview,
        key_points: sum.keyPoints, mind_map: sum.mindMap,
      }));
      writes.push(supabase.from("action_items").insert(
        sum.actionGroups.flatMap((g) => g.items.map((it) => ({ owner_name: g.owner, owner_role: g.role, text: it.text, done: it.done })))
          .map((it, i) => ({ ...it, recording_id: rec.id, position: i })),
      ));
    }
    const results = await Promise.all(writes);
    const failed = results.find((x) => x.error);
    if (failed?.error) throw new Error(failed.error.message);
  }
  revalidatePath("/", "layout");
}

// Generate (or regenerate) a summary, action items and highlights from a
// template. Takes 20-60 seconds; the page shows progress meanwhile.
export async function generateRecordingSummary(recordingId: string, templateId: string, modelId?: string, language?: string): Promise<{ error?: string }> {
  await requireUser();
  const supabase = await createClient();
  const res = await generateSummary(supabase, recordingId, {
    templateId,
    modelId: isModelChoice(modelId) ? modelId : undefined,
    language: language?.slice(0, 40),
  });
  revalidatePath(`/recordings/${recordingId}`);
  return res;
}

// ---------------------------------------------------------------------------
// Speakers, summary charts, calendar
// ---------------------------------------------------------------------------

// Who a speaker label is (null resets it to "Speaker B" etc.). Any member of
// the recording's workspace can set it.
export async function setSpeaker(recordingId: string, label: string, info: SpeakerInfo | null): Promise<ActionResult> {
  await requireUser();
  if (!isUuid(recordingId) || !label || label.length > 40) return { error: "Not found." };
  const supabase = await createClient();
  const { data: rec } = await supabase.from("recordings").select("speakers").eq("id", recordingId).maybeSingle();
  if (!rec) return { error: "Not found." };
  const map = readSpeakers(rec.speakers);
  const name = info?.name?.trim().slice(0, 80);
  if (name) map[label] = { name, email: info?.email?.slice(0, 200) ?? null, avatarUrl: info?.avatarUrl?.slice(0, 1000) ?? null, userId: info?.userId && isUuid(info.userId) ? info.userId : null };
  else delete map[label];
  const { error } = await supabase.from("recordings").update({ speakers: map }).eq("id", recordingId);
  if (error) return { error: error.message };
  revalidatePath(`/recordings/${recordingId}`);
  return {};
}

export async function setSummaryVisual(recordingId: string, visual: VisualKind): Promise<ActionResult> {
  await requireUser();
  if (!isUuid(recordingId) || !isVisual(visual)) return { error: "Not found." };
  const supabase = await createClient();
  const { error } = await supabase.from("summaries").update({ visual }).eq("recording_id", recordingId);
  return error ? { error: error.message } : {};
}

export type EventInput = {
  id?: string; workspaceId: string; recordingId?: string | null; kind: CalendarEvent["kind"]; title: string;
  startsAt: string; endsAt: string; allDay: boolean; location?: string | null; notes?: string | null; attendees?: string[];
};

export async function saveCalendarEvent(input: EventInput): Promise<ActionResult & { id?: string }> {
  await requireUser();
  const title = input.title?.trim().slice(0, 200);
  if (!title) return { error: "Give it a title." };
  if (!isUuid(input.workspaceId)) return { error: "Pick a workspace." };
  const starts = Date.parse(input.startsAt), ends = Date.parse(input.endsAt);
  if (Number.isNaN(starts) || Number.isNaN(ends)) return { error: "Pick a date and time." };
  if (ends < starts) return { error: "The end is before the start." };
  const row = {
    workspace_id: input.workspaceId, recording_id: input.recordingId && isUuid(input.recordingId) ? input.recordingId : null,
    kind: ["appointment", "event", "deadline"].includes(input.kind) ? input.kind : "appointment", title,
    starts_at: new Date(starts).toISOString(), ends_at: new Date(ends).toISOString(), all_day: Boolean(input.allDay),
    location: input.location?.trim().slice(0, 300) || null, notes: input.notes?.trim().slice(0, 5000) || null,
    attendees: (input.attendees ?? []).map((a) => a.trim().slice(0, 120)).filter(Boolean).slice(0, 30),
  };
  const supabase = await createClient();
  const res = input.id && isUuid(input.id)
    ? await supabase.from("calendar_events").update(row).eq("id", input.id).select("id").single()
    : await supabase.from("calendar_events").insert(row).select("id").single();
  if (res.error) return { error: res.error.message };
  // Send it to the person's Google and Outlook calendars when they've connected them.
  const user = await getUser();
  if (user) await Promise.all([pushEventChange(supabase, user.id, res.data.id), msPushEventChange(supabase, user.id, res.data.id)]);
  revalidatePath("/calendar");
  if (row.recording_id) revalidatePath(`/recordings/${row.recording_id}`);
  return { id: res.data.id };
}

export async function deleteCalendarEvent(id: string): Promise<ActionResult> {
  await requireUser();
  if (!isUuid(id)) return { error: "Not found." };
  const supabase = await createClient();
  const links = await linksForEvent(supabase, id);
  const { error } = await supabase.from("calendar_events").delete().eq("id", id);
  if (error) return { error: error.message };
  const user = await getUser();
  if (user && links.length) await Promise.all([pushDeletes(supabase, user.id, links), msPushDeletes(supabase, user.id, links)]);
  revalidatePath("/calendar");
  return {};
}
