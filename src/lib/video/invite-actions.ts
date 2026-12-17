"use server";

import { revalidatePath } from "next/cache";
import { crmGuard, scopeFor } from "@/lib/crm/scope";
import { getMyProfile, isUuid, requireUser } from "@/lib/data";
import { createClient } from "@/lib/supabase/server";
import { videoAccess } from "./access";
import { cleanGuests, deliverInvites, textLines, type Delivered, type EmailGuest, type TextGuest } from "./deliver";
import { dialInNumber, formatNumber } from "./dial-in";
import { prettyPhone, toPhone } from "./text-invite";

// The Invite sheet: find people in the CRM, then send each one their own link
// by text or email. Runs as the signed-in person (RLS).

type Result<T = null> = { ok: true; data: T } | { ok: false; error: string };

/** Someone the picker can offer: a CRM contact, lead, client or prospect. */
export type Invitee = { id: string; name: string; company: string | null; role: string; phone: string | null; email: string | null };

type Row = { id: string; first_name: string | null; last_name: string | null; company_name: string | null; role: string; email: string | null; phone: string | null; phones: { number?: string }[] | null };

/** Up to 20 people matching the search, with a phone (for texts) or an email (for emails). */
export async function searchInvitees(q: string, by: "phone" | "email"): Promise<Invitee[]> {
  await requireUser();
  const words = String(q ?? "").toLowerCase().replace(/[^\p{L}\p{N}@.+\-' ]/gu, " ").split(/\s+/).filter(Boolean).slice(0, 4);
  try {
    await crmGuard();
  } catch {
    return []; // no CRM here: people can still type numbers and addresses
  }
  const supabase = await createClient();
  const scope = await scopeFor("crm_contacts");
  let query = supabase.from("crm_contacts").select("id, first_name, last_name, company_name, role, email, phone, phones")
    .neq("status", "archived").order("first_name").limit(words.length ? 60 : 20);
  if (words[0]) {
    const w = words[0].replace(/[%,()]/g, "");
    const digits = w.replace(/\D/g, "");
    query = query.or([`first_name.ilike.%${w}%`, `last_name.ilike.%${w}%`, `company_name.ilike.%${w}%`, `email.ilike.%${w}%`, ...(digits.length >= 3 ? [`phone.ilike.%${digits}%`] : [])].join(","));
  }
  // With no search, start with people who have the main field set; a search also finds numbers kept in "phones".
  if (by === "email") query = query.not("email", "is", null);
  else if (!words.length) query = query.not("phone", "is", null);
  const { data } = await scope(query);
  return ((data ?? []) as Row[]).map((r) => {
    const phone = toPhone(r.phone ?? "") ?? (r.phones ?? []).map((p) => toPhone(p.number ?? "")).find(Boolean) ?? null;
    // Imported rows sometimes have a number or punctuation as the name: only letters count as a name.
    const named = (v: string | null | undefined) => (v && /\p{L}/u.test(v) ? v.trim() : "");
    const name = named([r.first_name, r.last_name].filter(Boolean).join(" ")) || named(r.company_name) || r.email || (phone ? prettyPhone(phone) : "Someone");
    return { id: r.id, name, company: named(r.company_name) || null, role: r.role, phone, email: r.email, real: name !== r.email && !/^\(\d/.test(name) };
  })
    .sort((a, b) => Number(b.real) - Number(a.real))
    .filter((p) => (by === "phone" ? p.phone : p.email))
    .filter((p) => words.every((w) => [p.name, p.company, p.email, p.phone].join(" ").toLowerCase().includes(w) || (w.replace(/\D/g, "").length >= 3 && (p.phone ?? "").includes(w.replace(/\D/g, "")))))
    .slice(0, 20)
    .map((p) => ({ id: p.id, name: p.name, company: p.company, role: p.role, phone: p.phone, email: p.email }));
}

/** Sends invitations to a meeting that's on or coming up, by text and/or email. */
export async function inviteToMeeting(meetingId: string, input: { emails: EmailGuest[]; texts: TextGuest[]; lineId?: string | null; timeZone: string }): Promise<Result<Delivered>> {
  if (!isUuid(meetingId)) return { ok: false, error: "Which meeting?" };
  const user = await requireUser();
  const supabase = await createClient();
  if (!(await videoAccess(supabase)).allowed) return { ok: false, error: "Video calls aren't open yet." };
  const clean = cleanGuests(input.emails ?? [], input.texts ?? []);
  if ("error" in clean) return { ok: false, error: clean.error };
  if (!clean.emails.length && !clean.texts.length) return { ok: false, error: "Add someone to invite." };
  const { data: m } = await supabase.from("video_meetings").select("id, title, status, join_code, scheduled_start, scheduled_end, dial_pin, contact_id").eq("id", meetingId).maybeSingle();
  if (!m) return { ok: false, error: "Meeting not found." };
  if (m.status !== "live" && m.status !== "scheduled") return { ok: false, error: "This meeting is over." };
  const [profile, dialNumber] = await Promise.all([getMyProfile(), dialInNumber()]);
  const r = await deliverInvites(supabase, m, {
    ...clean, lineId: input.lineId, timeZone: String(input.timeZone || "UTC"), host: profile.fullName || user.email.split("@")[0], hostEmail: user.email || null,
    dialIn: dialNumber && m.dial_pin ? { number: formatNumber(dialNumber), pin: m.dial_pin } : undefined, prefer: m.contact_id,
  });
  if ("error" in r) return { ok: false, error: r.error };
  revalidatePath(`/video/${meetingId}`);
  return { ok: true, data: r };
}

/** Lines this person can text invites from, for the schedule sheet. */
export async function inviteLines(): Promise<{ id: string; label: string; number: string }[]> {
  await requireUser();
  return textLines();
}
