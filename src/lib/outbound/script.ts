// An outbound call tree turned into one live AI conversation: what the AI
// says first (the disclosure), its job, the ways the call can end (each with
// an outcome and maybe a retry), the booking step if there is one, and the
// voicemail to leave. Pure, so `node --test` can load it.

import { render, type Vars } from "../flows/eval.ts";
import { OUTCOMES, type Flow, type FlowNode } from "../flows/schema.ts";

export type Outcome = (typeof OUTCOMES)[number] | "opted_out" | "no_answer" | "busy";
export type Ending = { outcome: Outcome | null; retryHours: number | null };
export type Path = Ending & { id: string; label: string };
export type Script = {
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
  { id: "wrong_number", label: "Wrong number, or this isn't the person you're calling", outcome: "wrong_number", retryHours: null },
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
  const disclosure = disclosureNode?.type === "disclosure" ? render(String((disclosureNode.config as { text?: string }).text ?? ""), vars).trim() : "";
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
  return { disclosure, task, paths, book, voicemail, maxMinutes };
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
- If they joke, be light back. If they're short on time, be quick and respectful.`;

// The assistant's instructions for the whole call.
export function scriptInstructions(s: Script, who: { assistant: string; business: string; person: string; bookNote?: string; about?: string; rules?: string }): string {
  const list = s.paths.map((p) => `- ${p.id}: ${p.label}`).join("\n");
  return `You are ${who.assistant}, an AI phone assistant calling on behalf of ${who.business}. You placed this call to ${who.person}. You are an AI: never say or suggest you're a person.

Your first turn is this opening, said once in a warm, natural voice:
"${s.disclosure}"
Say it only at the very start. Never repeat it or any part of it later, even if they talk over you or just say hello or their name; carry on from there.

${STYLE}

Your job on this call:
${s.task || "Have a short, friendly conversation and help with what they need."}${s.book ? `\n\n${who.bookNote ?? ""}` : ""}${who.about?.trim() ? `\n\nAbout ${who.business} (use this to answer questions; don't recite it):\n${who.about.trim()}` : ""}

Ending the call (each of these tools ends the call as soon as you use it, so say goodbye in the same reply, right before using it):
- If they ask not to be called again, ask to be taken off the list, or say "stop calling": apologize, tell them they won't get more calls like this, say goodbye, and use route_call with path opted_out. Do this the moment they ask; don't try to change their mind.
- If you reached the wrong person or number: apologize, say goodbye, and use route_call with path wrong_number.
- Otherwise, when the conversation is done: use save_call_details with a short summary, then say a warm goodbye and use route_call with the path that fits best:
${list}

Rules:
- Be friendly and never pushy. If they're busy, offer to call another time and end politely.
- Never ask for card numbers, bank details, passwords, Social Security numbers or verification codes. If they offer them, tell them not to share that.
- Don't promise anything you aren't sure of, and never quote prices or terms you weren't given. Say someone from ${who.business} will follow up.
- If someone asks to speak to a person, say someone from ${who.business} will call them back, and use the path for a callback if there is one, otherwise "done".
- If you hear an answering machine or voicemail greeting, stay silent.
- If they describe an emergency, tell them to hang up and call 911.${who.rules?.trim() ? `\n${who.rules.trim()}` : ""}`;
}
