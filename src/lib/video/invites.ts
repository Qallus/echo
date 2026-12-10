import "server-only";
import { emailHtml, sendEmail } from "@/lib/notify/senders";

// Invitation and cancellation emails for scheduled video meetings, with a
// calendar file (.ics) so guests can add it to any calendar in one tap.

export type InviteMeeting = {
  id: string; title: string; start: Date; end: Date; timeZone: string; host: string; hostEmail: string | null; now?: boolean;
  // Phone dial-in, when it's set up: the number to show and the 8-digit PIN.
  dialIn?: { number: string; pin: string };
};

// "Or call +1 (602) 555-0100 and enter PIN 1234 5678 then #."
const phoneLine = (m: InviteMeeting) => (m.dialIn ? `No computer? Call ${m.dialIn.number} and enter PIN ${m.dialIn.pin.slice(0, 4)} ${m.dialIn.pin.slice(4)} then #.` : "");

/** "Tue, Dec 16, 2:00 PM MST" in the host's time zone (UTC if it's unknown). */
export function whenText(d: Date, timeZone: string) {
  const fmt = (tz: string) => new Intl.DateTimeFormat("en-US", { timeZone: tz, weekday: "short", month: "short", day: "numeric", hour: "numeric", minute: "2-digit", timeZoneName: "short" }).format(d);
  try { return fmt(timeZone); } catch { return fmt("UTC"); }
}

const minutes = (m: InviteMeeting) => Math.round((m.end.getTime() - m.start.getTime()) / 60000);
const icsDate = (d: Date) => d.toISOString().replace(/[-:]/g, "").replace(/\.\d{3}/, "");
const icsText = (s: string) => s.replace(/\\/g, "\\\\").replace(/;/g, "\\;").replace(/,/g, "\\,").replace(/\r?\n/g, "\\n");

function ics(m: InviteMeeting, url: string, canceled: boolean) {
  const lines = [
    "BEGIN:VCALENDAR", "VERSION:2.0", "PRODID:-//Redial//Video//EN", `METHOD:${canceled ? "CANCEL" : "PUBLISH"}`, "BEGIN:VEVENT",
    `UID:video-${m.id}@redial.si`, `DTSTAMP:${icsDate(new Date())}`, `DTSTART:${icsDate(m.start)}`, `DTEND:${icsDate(m.end)}`,
    `SUMMARY:${icsText(m.title)}`, `LOCATION:${icsText(url)}`, `URL:${url}`,
    `DESCRIPTION:${icsText(`Video meeting with ${m.host} on Redial. Join from your browser: ${url}${m.dialIn ? `\n${phoneLine(m)}` : ""}`)}`,
    `STATUS:${canceled ? "CANCELLED" : "CONFIRMED"}`, "END:VEVENT", "END:VCALENDAR",
  ];
  return Buffer.from(lines.join("\r\n")).toString("base64");
}

/** One invitation; url is that guest's own link (they skip the waiting room). */
export async function sendInvite(to: string, m: InviteMeeting, url: string) {
  if (m.now) {
    // A meeting starting right now: just the link, no calendar file.
    const title = `${m.host} is inviting you to a video call now`;
    const body = `${m.title}. Join from your browser: no app or account needed. This link is just for you.${m.dialIn ? ` ${phoneLine(m)}` : ""}`;
    const html = emailHtml({ title, body, url, cta: "Join now", footer: `Sent by Redial for ${m.host}. Reply to this email to reach them.` });
    return sendEmail(to, `Join now: ${m.title}`, html, [title, "", m.title, "", `Join: ${url}`, ...(m.dialIn ? [phoneLine(m)] : [])].join("\n"), {
      fromName: m.host, replyTo: m.hostEmail ?? undefined, idempotencyKey: `video-invite-${m.id}-${to}`,
    });
  }
  const when = `${whenText(m.start, m.timeZone)} (${minutes(m)} min)`;
  const title = `${m.host} invited you to a video meeting`;
  const body = `${m.title}, ${when}. Join from your browser: no app or account needed. This link is just for you.${m.dialIn ? ` ${phoneLine(m)}` : ""}`;
  const html = emailHtml({ title, body, url, cta: "Join the meeting", footer: `Sent by Redial for ${m.host}. Reply to this email to reach them.` });
  const text = [title, "", m.title, when, "", `Join: ${url}`, ...(m.dialIn ? [phoneLine(m)] : []), "", "No app or account needed. This link is just for you."].join("\n");
  return sendEmail(to, `Invitation: ${m.title} · ${when}`, html, text, {
    fromName: m.host, replyTo: m.hostEmail ?? undefined, idempotencyKey: `video-invite-${m.id}-${to}`,
    attachments: [{ filename: "invite.ics", content: ics(m, url, false), content_type: "text/calendar" }],
  });
}

export async function sendCancellation(to: string, m: InviteMeeting) {
  const when = whenText(m.start, m.timeZone);
  const title = `${m.host} canceled the video meeting`;
  const body = `${m.title}, ${when}, won't take place. The link no longer works.`;
  const html = emailHtml({ title, body, footer: `Sent by Redial for ${m.host}. Reply to this email to reach them.` });
  return sendEmail(to, `Canceled: ${m.title} · ${when}`, html, [title, "", body].join("\n"), {
    fromName: m.host, replyTo: m.hostEmail ?? undefined, idempotencyKey: `video-cancel-${m.id}-${to}`,
    attachments: [{ filename: "cancel.ics", content: ics(m, "https://redial.si", true), content_type: "text/calendar" }],
  });
}
