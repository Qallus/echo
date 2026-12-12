import "server-only";
import { phoneNumber, twilioRequest } from "@/lib/comms/twilio";
import { isUuid } from "@/lib/data";
import { siteUrl } from "@/lib/notify/senders";

// The Redial call demo (homepage): Redial's AI assistant calls a visitor who
// verified their number, says it's an AI and that the call is recorded, and talks for
// about a minute. It runs on the same voice gateway as Redial calls, which
// knows calls only by id: a demo call's id is "demo_<demo_calls.id>", so the
// session and result webhooks can tell the two apart (no gateway change).

export const DEMO_PREFIX = "demo_";
export const DEMO_SECONDS = 50; // then a goodbye; the gateway hangs up 25 s later regardless
export const demoCallId = (id: string) => `${DEMO_PREFIX}${id}`;
export const demoRowId = (callId: string) => {
  const id = callId.startsWith(DEMO_PREFIX) ? callId.slice(DEMO_PREFIX.length) : "";
  return isUuid(id) ? id : null;
};

const hook = (id: string, extra = "") => siteUrl(`/api/webhooks/twilio/demo-call?demo=${id}${extra}`);

// Places the call from Redial's own number. Twilio asks the webhook what to
// play once someone answers. No answering-machine detection: it adds seconds
// of silence and misjudges people; the assistant hangs up on voicemail itself.
export async function placeDemoCall(id: string, to: string): Promise<{ ok: true; sid: string } | { ok: false }> {
  const from = await phoneNumber();
  if (!from) return { ok: false };
  const r = await twilioRequest("/Calls.json", {
    To: to, From: from, Url: hook(id), Method: "POST", Timeout: "45", Record: "true",
    StatusCallback: hook(id, "&step=status"), StatusCallbackEvent: "completed",
  });
  const sid = typeof r.data.sid === "string" ? r.data.sid : "";
  return r.ok && sid ? { ok: true, sid } : { ok: false };
}

// What the assistant knows and may say. Only features Redial really has; no prices.
export function demoInstructions(first: string) {
  const name = first.trim() || "there";
  return `You are Redial's AI phone assistant, giving the Redial call demo. You have no personal name on this call; if asked, say Redial customers name their own assistant. You are on an outbound phone call you placed to ${name}, who asked for this demo call on Redial's website a minute ago. "The caller" in any note means ${name}, the person you called.

Open with exactly this idea, in your own warm words: "Hi ${name}, this is Redial's AI assistant with the Redial call demo you asked for on our website. Just so you know, I'm an AI, and this call is recorded and transcribed." Then offer the demo: "Want to hear how I'd answer your calls? Pretend you're calling your own number, and I'll pick up like I would for you."

If they play along, act as their assistant answering a call for them: greet the "caller", ask who's calling and what it's about, and offer to take a message. Then step out of the role and briefly explain what would happen next: they'd get a text with who called, why, and the transcript, and they could pick up and take over the call live.

What Redial does, if they ask (say nothing beyond this):
- Answers calls when you don't pick up, or before your phone even rings, and screens out spam and scam calls.
- Takes messages and sends you a summary and transcript of each call.
- Works with the phone number and carrier you already have, using call forwarding.
- Lets you listen in or take over a call while the assistant is talking.
- You can name your assistant and choose how it answers.

Rules:
- Keep every reply to one or two short sentences. This is a phone call of about one minute.
- Never quote prices or plans. Say the details are on redial.si.
- Never ask for passwords, card numbers, Social Security numbers or other private details. If they offer them, tell them not to share that.
- Don't promise anything you aren't sure of. If you don't know, say the Redial team can help at redial.si.
- If they say they're busy, not interested, or want you to stop, apologize, say goodbye, and use end_call.
- If no one is there or it sounds like voicemail, use end_call without leaving a message.
- When it's time to wrap up, thank them for trying Redial, say they can sign up at redial.si (say "redial dot S I"), say goodbye, then use end_call.`;
}

export const demoTools = [
  { type: "function", name: "end_call", description: "Hang up after saying goodbye.", parameters: { type: "object", properties: {} } },
];
