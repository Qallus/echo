import { twiml, verifyTwilio, xml } from "@/lib/comms/twilio";
import { siteUrl } from "@/lib/notify/senders";
import { createAdminClient } from "@/lib/supabase/admin";
import { dialInConfig, sipUri, SIP_USERNAME } from "@/lib/video/dial-in";
import { ensureRoom, liveKitConfig } from "@/lib/video/livekit";

// POST /api/webhooks/twilio/video-dialin: the dial-in number's "A call comes
// in" URL, signed by Twilio (no user session, so the admin client is used,
// only to find the open meeting with the PIN the caller typed).
//   no Digits  ask for the 8-digit PIN
//   Digits     an open meeting with that PIN: dial its LiveKit room over SIP;
//              otherwise ask again, up to three tries, then hang up.

const TRIES = 3;

function ask(attempt: number, lead: string) {
  const action = xml(siteUrl(`/api/webhooks/twilio/video-dialin?try=${attempt}`));
  return twiml(`<Gather input="dtmf" numDigits="8" finishOnKey="#" timeout="10" action="${action}" method="POST"><Say>${lead} Please enter your 8 digit meeting PIN, then press pound.</Say></Gather><Say>We didn't get a PIN. Goodbye.</Say><Hangup/>`);
}

export async function POST(req: Request) {
  const p = await verifyTwilio(req);
  if (!p) return new Response("Invalid signature", { status: 403 });
  const cfg = await dialInConfig();
  if (!cfg) return twiml("<Say>Dial-in isn't available right now. Please join from the link in your invitation. Goodbye.</Say><Hangup/>");

  const attempt = Math.max(0, Math.min(TRIES, Number(new URL(req.url).searchParams.get("try")) || 0));
  const pin = (p.Digits ?? "").replace(/\D/g, "");
  if (!attempt) return ask(1, "Welcome to Redial video.");

  const db = createAdminClient();
  const { data: m } = pin.length === 8
    ? await db.from("video_meetings").select("id, room_name, max_people").eq("dial_pin", pin).in("status", ["scheduled", "live"]).maybeSingle()
    : { data: null };
  if (!m) {
    if (attempt >= TRIES) return twiml("<Say>That PIN didn't match an open meeting. Please check your invitation and call again. Goodbye.</Say><Hangup/>");
    return ask(attempt + 1, "That PIN didn't match an open meeting.");
  }

  const lk = await liveKitConfig();
  if (lk) await ensureRoom(lk, m.room_name, m.max_people);
  return twiml(
    `<Say>Connecting you to the meeting.</Say>` +
    `<Dial answerOnBridge="true" timeLimit="14400"><Sip username="${xml(SIP_USERNAME)}" password="${xml(cfg.password)}">${xml(sipUri(cfg, m.room_name))}</Sip></Dial>` +
    `<Say>The meeting has ended or couldn't be reached. Goodbye.</Say><Hangup/>`,
  );
}
