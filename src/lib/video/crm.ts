import "server-only";
import type { SupabaseClient } from "@supabase/supabase-js";

// Video meetings and the CRM. Guests' emails are matched to contacts the host
// can see (their own client, so RLS decides) when they're invited or let in.
// After a meeting is recorded, each linked contact, and the meeting's deal,
// gets the recording attached and a Meeting entry on its timeline.

type Db = SupabaseClient;
const MEETING_STEPS = { "new_working:outreach": true, "contacted:twoway": true };
const SAFE_EMAIL = /^[a-z0-9._+-]+@[a-z0-9.-]+\.[a-z]{2,}$/;

/** email (lowercase) -> contact id, for the contacts this person can see. */
export async function matchContacts(db: Db, emails: string[], prefer?: string | null): Promise<Map<string, string>> {
  const list = [...new Set(emails.map((e) => e.trim().toLowerCase()).filter((e) => SAFE_EMAIL.test(e)))].slice(0, 50);
  const out = new Map<string, string>();
  if (!list.length) return out;
  const { data } = await db.from("crm_contacts").select("id, email").or(list.map((e) => `email.ilike.${e}`).join(","));
  for (const c of data ?? []) {
    const e = (c.email ?? "").toLowerCase();
    if (!list.includes(e)) continue; // ilike treats _ as a wildcard: keep exact matches only
    if (!out.has(e) || c.id === prefer) out.set(e, c.id);
  }
  return out;
}

/**
 * After a recording is saved: attach it to the meeting's contacts and deal and
 * log a Meeting on their timelines. Called from the LiveKit webhook (admin
 * client) with ids that were checked under the host's own access earlier.
 */
export async function logMeetingToCrm(db: Db, opts: { meetingId: string; recordingId: string; startedBy: string; durationSec: number; startedAt: Date }) {
  const { data: m } = await db.from("video_meetings").select("id, title, contact_id, deal_id").eq("id", opts.meetingId).maybeSingle();
  if (!m) return;
  const { data: people } = await db.from("video_participants").select("name, contact_id").eq("meeting_id", m.id);
  const contactIds = [...new Set([m.contact_id, ...(people ?? []).map((p) => p.contact_id)].filter((x): x is string => Boolean(x)))];
  if (!contactIds.length && !m.deal_id) return;

  const [{ data: contacts }, { data: deal }] = await Promise.all([
    contactIds.length ? db.from("crm_contacts").select("id, workspace_id").in("id", contactIds) : Promise.resolve({ data: [] as { id: string; workspace_id: string | null }[] }),
    m.deal_id ? db.from("crm_deals").select("id, contact_id, workspace_id, checklist").eq("id", m.deal_id).maybeSingle() : Promise.resolve({ data: null }),
  ]);

  const links = [
    ...(contacts ?? []).map((c) => ({ recording_id: opts.recordingId, target_type: "contact", target_id: c.id, created_by: opts.startedBy })),
    ...(deal ? [{ recording_id: opts.recordingId, target_type: "deal", target_id: deal.id, created_by: opts.startedBy }] : []),
  ];
  if (links.length) {
    const { error } = await db.from("recording_attachments").upsert(links, { onConflict: "recording_id,target_type,target_id", ignoreDuplicates: true });
    if (error) console.error("[video crm] attachments:", error.message);
  }

  // A recorded meeting means outreach happened and two-way contact was made:
  // tick those pipeline steps (people can still untick them).
  if (deal) {
    const checklist = { ...((deal.checklist as Record<string, boolean> | null) ?? {}), ...MEETING_STEPS };
    const { error } = await db.from("crm_deals").update({ checklist }).eq("id", deal.id);
    if (error) console.error("[video crm] deal steps:", error.message);
  }

  const who = (people ?? []).map((p) => p.name).filter(Boolean).slice(0, 12).join(", ");
  const base = {
    kind: "meeting", subject: `Video meeting: ${m.title}`.slice(0, 300), body: who ? `Recorded video meeting with ${who}.` : "Recorded video meeting.",
    duration_seconds: opts.durationSec || null, occurred_at: opts.startedAt.toISOString(), created_by: opts.startedBy, recording_id: opts.recordingId, status: "completed",
  };
  const rows = (contacts ?? []).map((c) => ({ ...base, contact_id: c.id, workspace_id: c.workspace_id, deal_id: deal && deal.contact_id === c.id ? deal.id : null }));
  // The deal gets its own entry unless its contact's entry already carries it.
  if (deal && !rows.some((r) => r.deal_id === deal.id)) rows.push({ ...base, contact_id: deal.contact_id ?? null, workspace_id: deal.workspace_id, deal_id: deal.id } as (typeof rows)[number]);
  if (rows.length) {
    const { error } = await db.from("crm_activities").insert(rows);
    if (error) console.error("[video crm] activities:", error.message);
  }
}

/** Once the summary is written, it goes on those timeline entries too. */
export async function addSummaryToCrm(db: Db, recordingId: string) {
  const { data: s } = await db.from("summaries").select("overview").eq("recording_id", recordingId).maybeSingle();
  if (!s?.overview) return;
  await db.from("crm_activities").update({ ai_summary: s.overview.slice(0, 10000) }).eq("recording_id", recordingId);
}
