// An outbound call tree turned into one live AI conversation: what the AI
// says first (the disclosure), its job, the ways the call can end (each with
// an outcome and maybe a retry), the booking step if there is one, and the
// voicemail to leave. Pure, so `node --test` can load it.

import { render, type Vars } from "../flows/eval.ts";
import { OUTCOMES, type Flow, type FlowNode } from "../flows/schema.ts";
import { NAME_RULE, WEB_RULE } from "../redial/speech-rules.ts";

// The first line when we don't know who we're calling (or the tree has none).
const OPENING_NO_NAME = "Hi, this is {{campaign.assistant}} with {{campaign.business}}. Who am I speaking with?";
const OPENING_DEFAULT = "Hi, this is {{campaign.assistant}} with {{campaign.business}}. Is {{contact.first_name}} available?";

export type Outcome = (typeof OUTCOMES)[number] | "opted_out" | "no_answer" | "busy";
export type Ending = { outcome: Outcome | null; retryHours: number | null };
export type Path = Ending & { id: string; label: string };
export type Script = {
  opening: string;
  disclosure: string;
  task: string;
  paths: Path[];
  book: { node: FlowNode; booked: Ending; noTime: Ending } | null;
  voicemail: { text: string } & Ending | null;
  maxMinutes: number;
};

// Ways every outbound call can end, whatever the tree says.
export const BUILT_IN_PATHS: Path[] = [
  { id: "opted_out", label: "They asked not to be called again", outcome: "opted_out", retryHours: null },
  { id: "wrong_number", label: "Wrong number: the person you're calling doesn't have this number", outcome: "wrong_number", retryHours: null },
  { id: "unavailable", label: "Someone else answered and the person you're calling isn't available", outcome: "callback_requested", retryHours: 24 },
];

// Follows a path's "next" links to the end, picking up the outcome and retry.
function ending(byId: Map<string, FlowNode>, from: string | undefined): Ending {
  const out: Ending = { outcome: null, retryHours: null };
  const seen = new Set<string>();
  for (let id = from; id && !seen.has(id) && seen.size < 20; ) {
    seen.add(id);
    const n = byId.get(id);
    if (!n) break;
    const c = n.config as { outcome?: string; hours?: number };
    if (n.type === "outcome" && !out.outcome && (OUTCOMES as readonly string[]).includes(c.outcome ?? "")) out.outcome = c.outcome as Outcome;
    if (n.type === "retry" && out.retryHours == null) out.retryHours = Number(c.hours) || 24;
    id = n.next.next ?? Object.values(n.next)[0];
  }
  return out;
}

export function compileScript(flow: Flow, vars: Vars): Script {
  const byId = new Map(flow.nodes.map((n) => [n.id, n]));
  const start = byId.get(flow.start);
  const disclosureNode = byId.get(start?.next.answered ?? "");
  const dc = (disclosureNode?.type === "disclosure" ? disclosureNode.config : {}) as { text?: string; opening?: string };
  const disclosure = render(String(dc.text ?? ""), vars).trim();
  // No name to ask for: ask who's speaking instead of "Is there available?".
  const named = Boolean(vars.contact?.first_name && vars.contact.first_name !== "there");
  const opening = render(named ? (dc.opening?.trim() || OPENING_DEFAULT) : (dc.opening?.includes("contact.") || !dc.opening?.trim() ? OPENING_NO_NAME : dc.opening), vars).trim();
  const main = byId.get(disclosureNode?.next.next ?? "");

  let task = "";
  let maxMinutes = 5;
  const paths: Path[] = [];
  let book: Script["book"] = null;
  const bookFrom = (n: FlowNode) => ({ node: n, booked: ending(byId, n.next.booked), noTime: ending(byId, n.next.noTime) });

  if (main?.type === "ai") {
    const c = main.config as { instructions?: string; intents?: { out: string; label: string }[]; maxMinutes?: number };
    task = render(c.instructions ?? "", vars).trim();
    maxMinutes = Number(c.maxMinutes) || 5;
    for (const intent of c.intents ?? []) {
      const target = byId.get(main.next[intent.out] ?? "");
      if (target?.type === "ai_book") { book ??= bookFrom(target); continue; }
      paths.push({ id: intent.out, label: intent.label, ...ending(byId, main.next[intent.out]) });
    }
    paths.push({ id: "done", label: "The conversation is finished and nothing above fits", ...ending(byId, main.next.handoff) });
  } else if (main?.type === "ai_book") {
    book = bookFrom(main);
    task = render(String((main.config as { instructions?: string }).instructions ?? ""), vars).trim();
    maxMinutes = Number((main.config as { maxMinutes?: number }).maxMinutes) || 4;
    paths.push({ id: "done", label: "The conversation is finished", outcome: "completed", retryHours: null });
  } else {
    paths.push({ id: "done", label: "The conversation is finished", outcome: "completed", retryHours: null });
  }
  if (book) paths.push({ id: "noTime", label: "They want to book but none of the open times work", ...book.noTime });
  for (const p of BUILT_IN_PATHS) if (!paths.some((x) => x.id === p.id)) paths.push(p);

  // Answering machine: the path's message (if any) and outcome.
  let voicemail: Script["voicemail"] = null;
  const seen = new Set<string>();
  for (let id = start?.next.voicemail; id && !seen.has(id) && seen.size < 20; ) {
    seen.add(id);
    const n = byId.get(id);
    if (!n) break;
    if (n.type === "leave_voicemail") {
      voicemail = { text: render(String((n.config as { text?: string }).text ?? ""), vars).trim(), ...ending(byId, start?.next.voicemail) };
      break;
    }
    id = n.next.next ?? Object.values(n.next)[0];
  }
  return { opening, disclosure, task, paths, book, voicemail, maxMinutes };
}

// A back-and-forth: they spoke, the AI answered, and they spoke again.
export function twoWay(roles: string[]): boolean {
  let step = 0;
  for (const r of roles) {
    if (step === 0 && r === "caller") step = 1;
    else if (step === 1 && r === "assistant") step = 2;
    else if (step === 2 && r === "caller") return true;
  }
  return false;
}

// Words a voicemail greeting uses and a person answering the phone doesn't.
const GREETING = /leave (a|your|me a) (message|name)|leave a (brief|short|detailed) message|(not|n't) (available|here|able to (come to|take|answer))|(can't|cannot|unable to) (come to|take|answer|get to)|after the (tone|beep)|at the (tone|beep)|voice ?mail|mailbox|record your message|been forwarded|you('ve| have) reached|get back to you|return your call|is busy|press (one|1|pound)/i;

// The voicemail detector can rule "machine" while the AI is still mid-way
// through a long turn (the disclosure), before they've had a second chance to
// speak. A person who answered briefly, with none of a greeting's words, and
// whom the AI has already answered, is a person.
export function answeredLikeAPerson(turns: { role: string; text: string }[]): boolean {
  if (twoWay(turns.map((t) => t.role))) return true;
  const first = turns.findIndex((t) => t.role === "caller");
  if (first < 0 || !turns.slice(first + 1).some((t) => t.role === "assistant")) return false;
  const said = turns.filter((t) => t.role === "caller").map((t) => t.text).join(" ").trim();
  const words = said.split(/\s+/).filter(Boolean).length;
  return words > 0 && words <= 12 && !GREETING.test(said);
}

// CRM placeholders ("Caller", a phone number) aren't names to greet someone by.
const PLACEHOLDER = /^(caller|unknown|customer|contact|lead|n\/?a|none|test)$/i;
export function realName(part: string | null | undefined): string {
  const s = (part ?? "").trim();
  return !s || PLACEHOLDER.test(s) || /\d/.test(s) ? "" : s;
}

// How to sound like a person on the phone, not a form being read out.
const STYLE = `How you talk:
- Sound like a friendly, upbeat person from the office who's glad to help: relaxed, warm and easygoing. Use contractions and everyday words.
- Listen and react to what they actually said before moving on ("Oh, that makes sense", "Totally, missed calls are a pain"). Use their name now and then, not every line.
- Ask one question at a time, then let them talk. Keep replies short, usually a sentence or two, but don't sound clipped.
- Vary your wording; never repeat the same phrase twice in a call. Don't read lists out loud: pick the one or two things that matter.
- Never describe what you're doing behind the scenes ("saving that now", "checking the system", "that's not on my list"). If you need a moment, say something natural like "One sec."
- If they joke, be light back. If they're short on time, be quick and respectful.`;

// The assistant's instructions for the whole call.
export function scriptInstructions(s: Script, who: { assistant: string; business: string; person: string; bookNote?: string; about?: string; rules?: string; interest?: string; callback?: string }): string {
  const list = s.paths.map((p) => `- ${p.id}: ${p.label}`).join("\n");
  const named = who.person !== "this person";
  return `You are ${who.assistant}, an AI phone assistant calling on behalf of ${who.business}. You placed this call to ${who.person}. You are an AI: never say or suggest you're a person.

How the call starts, like a person would:
1. Your first turn is only this, then stop and wait for their answer: "${s.opening}"
2. ${named ? `Once you're speaking with ${who.person} (they say it's them, "speaking", "this is ${who.person.split(" ")[0]}", or similar)` : "Once they tell you who they are"}, your next turn starts with this disclosure, in a warm, natural voice, keeping every part of it: "${s.disclosure}" Then, in the same turn, say why you're calling.
3. Say the disclosure once. Never repeat it, or any part of it, later in the call.
4. If they ask who you are or whether you're a real person at any point, tell them straight away that you're an AI assistant.
5. ${NAME_RULE}${named ? `
6. If someone else answered and ${who.person} isn't available: say you're an AI assistant calling for ${who.business}, ask when would be a good time to reach ${who.person}${who.callback ? ` or offer the call-back number ${who.callback}` : ""}, and don't say why you're calling or share anything about ${who.person}. Then use save_call_details (include the better time if they gave one), say a friendly goodbye and use route_call with path unavailable.` : ""}

${STYLE}

Your job on this call:
${s.task || "Have a short, friendly conversation and help with what they need."}${who.interest?.trim() ? `\nWhat they were interested in: ${who.interest.trim()}. Mention it naturally when you say why you're calling.` : ""}${s.book ? `\n\n${who.bookNote ?? ""}` : ""}${who.about?.trim() ? `\n\nAbout ${who.business} (use this to answer questions; don't recite it):\n${who.about.trim()}` : ""}

Ending the call (each of these tools ends the call as soon as you use it, so say goodbye in the same reply, right before using it):
- If they ask not to be called again, ask to be taken off the list, or say "stop calling": apologize, tell them they won't get more calls like this, say goodbye, and use route_call with path opted_out. Do this the moment they ask; don't try to change their mind.
- If the person you're calling doesn't have this number at all: apologize, say goodbye, and use route_call with path wrong_number.
- Otherwise, once you've done what you called for, ask if there's anything else you can help with. When they're done: use save_call_details with a short summary, then say a warm goodbye and use route_call with the path that fits best:
${list}

Rules:
- Be friendly and never pushy. If they're busy, offer to call another time and end politely.
- Never ask for card numbers, bank details, passwords, Social Security numbers or verification codes. If they offer them, tell them not to share that.
- Don't promise anything you aren't sure of, and never quote prices or terms you weren't given. Say someone from ${who.business} will follow up.
- If someone asks to speak to a person, say someone from ${who.business} will call them back, and use the path for a callback if there is one, otherwise "done".
- If you hear an answering machine or voicemail greeting, stay silent.
- ${WEB_RULE}
- If they describe an emergency, tell them to hang up and call 911.${who.rules?.trim() ? `\n${who.rules.trim()}` : ""}`;
}
