import "server-only";
import { createHash, randomBytes, randomInt } from "node:crypto";
import type { SupabaseClient } from "@supabase/supabase-js";
import { twilioSms } from "@/lib/comms/twilio";
import { siteUrl } from "@/lib/notify/senders";
import { myLines } from "@/lib/redial/data";
import { segmentsOf } from "@/lib/sms/pricing";
import { lineSmsUsage } from "@/lib/sms/server";
import { matchContacts } from "./crm";
import { sendInvite, whenText, type InviteMeeting } from "./invites";
import { inviteText, prettyPhone, toPhone } from "./text-invite";

// Sends a meeting's invitations, by email and by text. Every guest gets their
// own link (participant id + a key only they get), already let in, so they
// skip the waiting room. Runs as the signed-in person: RLS lets only whoever
// runs the meeting add guests, and texts go from a Redial line they may text
// from, with the same rules as the SMS page (STOP, texts left, message log).

export type EmailGuest = { email: string; contactId?: string | null; name?: string | null };
export type TextGuest = { phone: string; contactId?: string | null; name?: string | null };
export type Delivered = { emailed: number; texted: number; skipped: string[] };

export const MAX_INVITES = 20;
const CODE_CHARS = "23456789abcdefghjkmnpqrstuvwxyz";
/** A texted guest's key, short enough for a link carriers don't filter: redial.si/m/<code> (about 59 bits). */
const shortCode = () => Array.from({ length: 12 }, () => CODE_CHARS[randomInt(CODE_CHARS.length)]).join("");
const EMAIL = /^[^@\s]+@[^@\s]+\.[^@\s]+$/;

/** Lines this person can text invites from (owned, or shared with "send and read texts"). */
export async function textLines() {
  return (await myLines()).filter((l) => l.number && (l.access.owner || l.access.capabilities.includes("send_texts")))
    .map((l) => ({ id: l.id, label: l.label || "Redial line", number: l.number }));
}

/** Cleans the lists: valid, each once, at most MAX_INVITES in all. Returns an error to show, or the lists. */
export function cleanGuests(emails: EmailGuest[], texts: TextGuest[]): { error: string } | { emails: EmailGuest[]; texts: TextGuest[] } {
  const e = new Map<string, EmailGuest>();
  for (const g of emails ?? []) {
    const email = String(g?.email ?? "").trim().toLowerCase();
    if (!email) continue;
    if (!EMAIL.test(email) || email.length > 320) return { error: `"${email}" doesn't look like an email address.` };
    if (!e.has(email)) e.set(email, { email, contactId: g.contactId ?? null, name: g.name?.trim().slice(0, 120) || null });
  }
  const t = new Map<string, TextGuest>();
  for (const g of texts ?? []) {
    const phone = toPhone(String(g?.phone ?? ""));
    if (!phone) return { error: `"${g?.phone}" doesn't look like a phone number.` };
    if (!t.has(phone)) t.set(phone, { phone, contactId: g.contactId ?? null, name: g.name?.trim().slice(0, 120) || null });
  }
  if (e.size + t.size > MAX_INVITES) return { error: `Invite up to ${MAX_INVITES} people at a time.` };
  return { emails: [...e.values()], texts: [...t.values()] };
}

type Meeting = { id: string; title: string; join_code: string; scheduled_start: string | null; scheduled_end: string | null; status: string };

export async function deliverInvites(db: SupabaseClient, m: Meeting, o: {
  emails: EmailGuest[]; texts: TextGuest[]; lineId?: string | null; timeZone: string; host: string; hostEmail: string | null;
  dialIn?: InviteMeeting["dialIn"]; prefer?: string | null;
}): Promise<{ error: string } | Delivered> {
  const skipped: string[] = [];
  const now = m.status !== "scheduled" || !m.scheduled_start;

  // Texts need a line to send from, and enough texts left, before anything is saved.
  let line: { id: string; number: string } | null = null;
  let blocked = new Set<string>();
  if (o.texts.length) {
    const lines = await textLines();
    line = lines.find((l) => l.id === o.lineId) ?? lines[0] ?? null;
    if (!line) return { error: "Texting invites needs a Redial line you can text from. Send them by email, or copy the link." };
    const usage = await lineSmsUsage(db, line.id);
    const sample = inviteText({ host: o.host, title: m.title, url: siteUrl(`/m/${"0".repeat(12)}`), when: now ? null : "Tue, Dec 16, 2:00 PM MST" });
    const need = segmentsOf(sample) * o.texts.length;
    if (usage && usage.remaining < need) return { error: `That needs ${need} texts and ${usage.remaining} are left on this line. Buy a text pack, or send some invites by email.` };
    const { data: stopped } = await db.rpc("line_opt_outs", { p_line: line.id, p_numbers: o.texts.map((t) => t.phone) });
    blocked = new Set((stopped ?? []) as string[]);
  }
  const texts = o.texts.filter((t) => {
    if (!blocked.has(t.phone)) return true;
    skipped.push(`${t.name || prettyPhone(t.phone)} replied STOP to your texts`);
    return false;
  });

  // Contacts: what the picker sent if this person can see it (RLS), else matched by email.
  const ids = [...new Set([...o.emails, ...texts].map((g) => g.contactId).filter((id): id is string => Boolean(id)))];
  const { data: seen } = ids.length ? await db.from("crm_contacts").select("id").in("id", ids) : { data: [] as { id: string }[] };
  const visible = new Set((seen ?? []).map((c) => c.id));
  const byEmail = await matchContacts(db, o.emails.filter((g) => !g.contactId).map((g) => g.email), o.prefer ?? null);
  const contactOf = (g: EmailGuest | TextGuest) => (g.contactId && visible.has(g.contactId) ? g.contactId : "email" in g ? byEmail.get(g.email) ?? null : null);

  // One row per guest; inviting someone again gives them a fresh link.
  const { data: existing } = await db.from("video_participants").select("id, email, phone").eq("meeting_id", m.id).eq("role", "guest");
  const guests = [
    ...o.emails.map((g) => ({ g, key: randomBytes(24).toString("hex"), row: (existing ?? []).find((r) => r.email === g.email) })),
    ...texts.map((g) => ({ g, key: shortCode(), row: (existing ?? []).find((r) => r.phone === g.phone) })),
  ];
  const links = new Map<(typeof guests)[number], string>();
  for (const x of guests) {
    const hash = createHash("sha256").update(x.key).digest("hex");
    const name = x.g.name || ("email" in x.g ? x.g.email.split("@")[0] : prettyPhone(x.g.phone));
    const fields = { admitted: true, invited_at: new Date().toISOString(), guest_key_hash: hash, denied_at: null, contact_id: contactOf(x.g) };
    const { data: row, error } = x.row
      ? await db.from("video_participants").update(fields).eq("id", x.row.id).select("id").single()
      : await db.from("video_participants").insert({
        meeting_id: m.id, role: "guest", name: name.slice(0, 120), ...fields,
        ...("email" in x.g ? { email: x.g.email } : { phone: x.g.phone }),
      }).select("id").single();
    if (error || !row) {
      if (/row-level security|permission/i.test(error?.message ?? "")) return { error: "Only the host or a workspace admin can invite people to this meeting." };
      skipped.push(`${name}: couldn't save the invitation`);
      continue;
    }
    // Texts get the short link (it opens their own link); emails the full one.
    links.set(x, siteUrl("phone" in x.g ? `/m/${x.key}` : `/m/${m.join_code}?p=${row.id}&k=${x.key}`));
  }

  const start = m.scheduled_start ? new Date(m.scheduled_start) : new Date();
  const meeting: InviteMeeting = {
    id: m.id, title: m.title, start, end: m.scheduled_end ? new Date(m.scheduled_end) : new Date(start.getTime() + 30 * 60000),
    timeZone: o.timeZone, host: o.host, hostEmail: o.hostEmail, now, dialIn: o.dialIn,
  };
  let emailed = 0, texted = 0;
  await Promise.all([...links].filter(([x]) => "email" in x.g).map(async ([x, url]) => {
    const email = (x.g as EmailGuest).email;
    const r = await sendInvite(email, meeting, url);
    if (r.ok) emailed++; else { skipped.push(`${email}: the email didn't send`); console.error("[video] invite email failed:", r.error); }
  }));
  // Texts one at a time, like the SMS page (carrier pacing).
  for (const [x, url] of links) {
    if (!("phone" in x.g) || !line) continue;
    const g = x.g as TextGuest;
    const body = inviteText({ host: o.host, title: m.title, url, when: now ? null : whenText(start, o.timeZone) });
    const res = await twilioSms(g.phone, body, line.number);
    const row = {
      direction: "outbound", from_number: line.number, to_number: g.phone, body, line_id: line.id, contact_id: contactOf(g),
      status: res.ok ? res.status ?? "sent" : "failed", error: res.ok ? null : (res.error ?? "Not sent").slice(0, 500), twilio_sid: res.sid ?? null,
    };
    const ins = await db.from("phone_messages").insert({ ...row, segments: segmentsOf(body) });
    if (ins.error && /segments|schema cache/i.test(ins.error.message)) await db.from("phone_messages").insert(row);
    if (res.ok) texted++; else skipped.push(`${g.name || prettyPhone(g.phone)}: the text didn't send`);
  }
  return { emailed, texted, skipped };
}
