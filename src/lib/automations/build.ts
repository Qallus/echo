import { BLOCKS, isTrigger, type BlockType } from "./blocks.ts";
import { outboundStarter, sampleFlow } from "../flows/blocks.ts";
import { fromFlow } from "./call-blocks.ts";
import { AUTOMATION_SCHEMA, automationSchema, defaultConfig, outputsOf, settingsSchema, type Automation, type AutoNode } from "./schema.ts";

// Making blocks and automations: new block ids, the Tidy up layout, a blank
// automation and the starters. Pure (unit-tested).

export function newId(type: BlockType, taken: string[]): string {
  const base = type.replace(/^trigger\./, "").replace(/[^a-z0-9]+/g, "_").slice(0, 30) || "block";
  let i = 1;
  while (taken.includes(`${base}_${i}`)) i++;
  return `${base}_${i}`;
}

export function newBlock(type: BlockType, taken: string[], pos: [number, number] = [0, 0]): AutoNode {
  return { id: newId(type, taken), type, label: BLOCKS[type].label, pos, config: defaultConfig(type), next: {} };
}

/** Rows by depth from the triggers (Build with AI and Tidy up). When most
 *  blocks are new everything is laid out fresh; otherwise blocks that were
 *  already placed stay put and new ones go below. */
export function layout(next: Automation, current: Automation | null = null): Automation {
  const old = new Map((current?.nodes ?? []).map((n) => [n.id, n.pos]));
  const fresh = next.nodes.filter((n) => old.has(n.id)).length * 2 < next.nodes.length;
  const byId = new Map(next.nodes.map((n) => [n.id, n]));
  const depth = new Map<string, number>();
  const queue = next.nodes.filter((n) => isTrigger(n.type)).map((n) => { depth.set(n.id, 0); return n.id; });
  while (queue.length) {
    const id = queue.shift()!;
    for (const to of Object.values(byId.get(id)?.next ?? {})) if (!depth.has(to)) { depth.set(to, depth.get(id)! + 1); queue.push(to); }
  }
  const top = fresh ? 0 : Math.max(0, ...next.nodes.filter((n) => old.has(n.id)).map((n) => old.get(n.id)![1])) + 220;
  const rowSize = new Map<number, number>();
  for (const n of next.nodes) if (fresh || !old.has(n.id)) { const d = depth.get(n.id) ?? 99; rowSize.set(d, (rowSize.get(d) ?? 0) + 1); }
  const rows = [...rowSize.keys()].sort((x, y) => x - y);
  const placed = new Map<number, number>();
  return {
    ...next,
    nodes: next.nodes.map((n) => {
      if (!fresh && old.has(n.id)) return { ...n, pos: old.get(n.id)! };
      const d = depth.get(n.id) ?? 99;
      const i = placed.get(d) ?? 0;
      placed.set(d, i + 1);
      return { ...n, pos: [Math.round((i - ((rowSize.get(d) ?? 1) - 1) / 2) * 320), top + rows.indexOf(d) * 200] as [number, number] };
    }),
  };
}

// Starters ---------------------------------------------------------------------

type Spec = { id: string; type: BlockType; label?: string; config?: Record<string, unknown>; next?: Record<string, string> };

function make(name: string, specs: Spec[], description = ""): Automation {
  const nodes: AutoNode[] = specs.map((s) => ({
    id: s.id, type: s.type, label: s.label ?? BLOCKS[s.type].label, pos: [0, 0],
    config: { ...defaultConfig(s.type), ...(s.config ?? {}) }, next: s.next ?? {},
  }));
  return layout({ schema: AUTOMATION_SCHEMA, name, settings: settingsSchema.parse({ description }), nodes });
}

export type StarterId = "phone_menu" | "outbound_call" | "blank" | "speed_to_lead" | "booking_reminders" | "missed_call" | "no_show" | "meeting_recap" | "re_engage" | "review_request" | "onboarding" | "birthday" | "keyword";

export const STARTERS: readonly { id: StarterId; title: string; detail: string; channels: string }[] = [
  { id: "blank", title: "Blank", detail: "A trigger to build on.", channels: "" },
  { id: "speed_to_lead", title: "Speed to lead", detail: "Text a new lead right away, email the details, AI-call tomorrow if they haven't replied, and tell the owner.", channels: "SMS · Email · Voice" },
  { id: "booking_reminders", title: "Booking reminders", detail: "Email 24 hours before, text 2 hours before, and an AI call to confirm.", channels: "Email · SMS · Voice" },
  { id: "missed_call", title: "Missed-call text back", detail: "Text callers you missed with a booking link, and alert the owner.", channels: "SMS" },
  { id: "no_show", title: "No-show rebook", detail: "When someone misses a booking, text and email a link to pick a new time.", channels: "SMS · Email" },
  { id: "meeting_recap", title: "Meeting recap", detail: "After a video meeting, email the summary and add a follow-up task.", channels: "Email · CRM" },
  { id: "re_engage", title: "Re-engage cold leads", detail: "A weekly check-in text, then an email, then a note to the owner.", channels: "SMS · Email" },
  { id: "review_request", title: "Review request", detail: "When a deal is won, thank them and ask for a review a few days later.", channels: "Email · SMS" },
  { id: "onboarding", title: "New client onboarding", detail: "Welcome email, a kickoff meeting invite and a task for the team.", channels: "Email · Video · CRM" },
  { id: "birthday", title: "Birthday", detail: "A short birthday text from your line.", channels: "SMS" },
  { id: "phone_menu", title: "Phone menu", detail: "Answers a call: business hours, a greeting, press 1 for sales or 2 for support, your AI assistant and voicemail.", channels: "Phone call" },
  { id: "outbound_call", title: "Outbound AI call script", detail: "What your AI Voice Agent says when someone answers: the AI disclosure, the conversation, and a voicemail if no one picks up.", channels: "Phone call" },
  { id: "keyword", title: "Keyword text reply", detail: "Someone texts PRICING, they get the price sheet by email and a follow-up text.", channels: "SMS · Email" },
];

export function starter(id: StarterId, name: string): Automation {
  switch (id) {
    case "speed_to_lead": return make(name, [
      { id: "new_lead", type: "trigger.lead_created", next: { next: "text_now" } },
      { id: "text_now", type: "send_sms", label: "Text them now", config: { body: "Hi {{contact.first_name}}, thanks for reaching out to {{business.name}}! When's a good time for a quick call?", purpose: "transactional" }, next: { sent: "email_details" } },
      { id: "email_details", type: "send_email", label: "Email the details", config: { subject: "Thanks for your interest, {{contact.first_name}}", body: "Hi {{contact.first_name}},\n\nThanks for getting in touch. Here's a little more about how we can help. Just reply to this email and I'll get right back to you.\n\n{{owner.name}}", purpose: "transactional" }, next: { sent: "wait_reply" } },
      { id: "wait_reply", type: "wait_for", label: "Wait for a reply", config: { event: "reply_text", amount: 1, unit: "days" }, next: { happened: "tell_owner", timedOut: "ai_call" } },
      { id: "ai_call", type: "ai_call", label: "AI follow-up call", next: { booked: "tell_owner" } },
      { id: "tell_owner", type: "notify", label: "Tell the owner", config: { title: "{{contact.name}} is engaged", body: "They replied or booked. Take it from here." }, next: { next: "end" } },
      { id: "end", type: "end" },
    ], "Reach every new lead within a minute, across text, email and an AI call.");
    case "booking_reminders": return make(name, [
      { id: "before", type: "trigger.before_booking", label: "24 hours before", config: { amount: 24, unit: "hours" }, next: { next: "email_reminder" } },
      { id: "email_reminder", type: "send_email", label: "Email reminder", config: { subject: "See you {{booking.when}}", body: "Hi {{contact.first_name}},\n\nA reminder of your appointment {{booking.when}}. Need to change it? Reply to this email.", purpose: "transactional" }, next: { sent: "wait_2h" } },
      { id: "wait_2h", type: "wait_until", label: "2 hours before", config: { mode: "before_booking", amount: 2 }, next: { next: "text_reminder" } },
      { id: "text_reminder", type: "send_sms", label: "Text reminder", config: { body: "Hi {{contact.first_name}}, see you {{booking.when}}. Reply C to confirm or R to reschedule.", purpose: "transactional" }, next: { sent: "wait_confirm" } },
      { id: "wait_confirm", type: "wait_for", label: "Wait for a confirmation", config: { event: "reply_text", amount: 1, unit: "hours" }, next: { timedOut: "confirm_call" } },
      { id: "confirm_call", type: "ai_call", label: "AI confirmation call" },
    ], "Fewer no-shows: email, text and an AI confirmation call.");
    case "missed_call": return make(name, [
      { id: "missed", type: "trigger.missed_call", next: { next: "text_back" } },
      { id: "text_back", type: "send_sms", label: "Text them back", config: { body: "Sorry we missed your call! This is {{business.name}}. Reply here and we'll get right back to you.", purpose: "transactional" }, next: { sent: "alert" } },
      { id: "alert", type: "notify", label: "Alert the owner", config: { title: "Missed call from {{contact.name}}", body: "We texted them back." } },
    ]);
    case "no_show": return make(name, [
      { id: "no_show", type: "trigger.booking", label: "Marked no-show", config: { event: "no_show" }, next: { next: "text" } },
      { id: "text", type: "send_sms", label: "Text a new link", config: { body: "Hi {{contact.first_name}}, sorry we missed you! Pick a new time here: {{booking_link}}", purpose: "transactional" }, next: { sent: "wait" } },
      { id: "wait", type: "wait", config: { amount: 1, unit: "days" }, next: { next: "booked_yet" } },
      { id: "booked_yet", type: "split", label: "Booked again?", config: { rules: [{ out: "booked", label: "Booked again", field: "contact.tags", name: "", op: "contains", value: "booked" }] }, next: { else: "email" } },
      { id: "email", type: "send_email", label: "Email a new link", config: { subject: "Let's find a new time", body: "Hi {{contact.first_name}},\n\nWe'd still love to meet. Pick any time that works: {{booking_link}}", purpose: "transactional" } },
    ]);
    case "meeting_recap": return make(name, [
      { id: "ended", type: "trigger.meeting_ended", next: { next: "summary" } },
      { id: "summary", type: "ai_summarize", next: { next: "recap" } },
      { id: "recap", type: "send_email", label: "Email the recap", config: { subject: "Recap: our call today", body: "Hi {{contact.first_name}},\n\nThanks for your time today. Here's a quick recap:\n\n{{ai.summary}}\n\n{{owner.name}}", purpose: "transactional" }, next: { sent: "task" } },
      { id: "task", type: "create_task", label: "Follow-up task", config: { title: "Follow up with {{contact.name}}", dueInDays: 3 } },
    ]);
    case "re_engage": return make(name, [
      { id: "weekly", type: "trigger.schedule", label: "Every Tuesday", config: { every: "week", weekday: "tue", time: "10:00", who: "tag", tag: "cold" }, next: { next: "text" } },
      { id: "text", type: "send_sms", label: "Check-in text", config: { body: "Hi {{contact.first_name}}, it's {{owner.name}} with {{business.name}}. Still thinking about it? Happy to answer any questions." }, next: { sent: "wait" } },
      { id: "wait", type: "wait_for", config: { event: "reply_text", amount: 3, unit: "days" }, next: { happened: "warm", timedOut: "email" } },
      { id: "email", type: "send_email", label: "Check-in email", config: { subject: "Still interested, {{contact.first_name}}?", body: "Hi {{contact.first_name}},\n\nJust checking in. If now isn't the right time, no problem at all." }, next: { sent: "end" } },
      { id: "warm", type: "tag", label: "Untag cold", config: { action: "remove", tags: ["cold"] }, next: { next: "tell" } },
      { id: "tell", type: "notify", label: "Tell the owner", config: { title: "{{contact.name}} replied", body: "A cold lead is warm again." } },
      { id: "end", type: "end" },
    ]);
    case "review_request": return make(name, [
      { id: "won", type: "trigger.deal_stage", label: "Deal won", config: { stage: "closed_won" }, next: { next: "thanks" } },
      { id: "thanks", type: "send_email", label: "Thank-you email", config: { subject: "Thank you, {{contact.first_name}}!", body: "Hi {{contact.first_name}},\n\nThank you for choosing {{business.name}}. We're glad to have you.", purpose: "transactional" }, next: { sent: "wait" } },
      { id: "wait", type: "wait", config: { amount: 5, unit: "days" }, next: { next: "ask" } },
      { id: "ask", type: "send_sms", label: "Ask for a review", config: { body: "Hi {{contact.first_name}}, how did we do? A quick review would mean a lot to us." } },
    ]);
    case "onboarding": return make(name, [
      { id: "won", type: "trigger.deal_stage", label: "Deal won", config: { stage: "closed_won" }, next: { next: "welcome" } },
      { id: "welcome", type: "send_email", label: "Welcome email", config: { subject: "Welcome to {{business.name}}", body: "Hi {{contact.first_name}},\n\nWelcome aboard! Next up is a short kickoff call; your invite is on its way.", purpose: "transactional" }, next: { sent: "kickoff" } },
      { id: "kickoff", type: "video_meeting", label: "Kickoff meeting", config: { title: "Kickoff with {{contact.first_name}}", inDays: 2 }, next: { sent: "task" } },
      { id: "task", type: "create_task", label: "Prepare kickoff", config: { title: "Prepare kickoff for {{contact.name}}", dueInDays: 1 } },
    ]);
    case "birthday": return make(name, [
      { id: "bday", type: "trigger.date", config: { field: "birthday", daysBefore: 0 }, next: { next: "text" } },
      { id: "text", type: "send_sms", label: "Birthday text", config: { body: "Happy birthday, {{contact.first_name}}! From all of us at {{business.name}}." } },
    ]);
    case "keyword": return make(name, [
      { id: "pricing", type: "trigger.text_received", label: "Texted PRICING", config: { keyword: "PRICING" }, next: { next: "has_email" } },
      { id: "has_email", type: "split", label: "Have their email?", config: { rules: [{ out: "yes", label: "Has email", field: "contact.email", name: "", op: "is_set", value: "" }] }, next: { yes: "send_sheet", else: "ask_email" } },
      { id: "send_sheet", type: "send_email", label: "Email the price sheet", config: { subject: "Our pricing", body: "Hi {{contact.first_name}},\n\nHere's our current pricing. Any questions, just reply.", purpose: "transactional" }, next: { sent: "confirm" } },
      { id: "confirm", type: "send_sms", label: "Let them know", config: { body: "Sent! Check your email for our pricing.", purpose: "transactional" } },
      { id: "ask_email", type: "send_sms", label: "Ask for their email", config: { body: "Happy to send it! What's the best email for you?", purpose: "transactional" } },
    ]);
    // Phone call automations start from Call Tree's own starters.
    case "phone_menu": return automationSchema.parse(fromFlow(sampleFlow(name), "Answers calls with business hours, a phone menu, your AI assistant and voicemail."));
    case "outbound_call": return automationSchema.parse(fromFlow(outboundStarter(name, "follow_up"), "The script your AI Voice Agent follows on its calls."));
    default: return make(name, [{ id: "added", type: "trigger.manual" }]);
  }
}

// ---- Block edits (the Redial connector's automation_* tools) ----
// Each returns the changed automation, or throws an Error whose message is
// written for the person (the tools pass it on).

/** Add a block, optionally connected from another block's output (what that output pointed to follows the new block). */
export function addBlock(a: Automation, type: BlockType, opts: { label?: string; config?: Record<string, unknown>; after?: { blockId: string; output: string } } = {}): { automation: Automation; block: AutoNode } {
  const from = opts.after ? a.nodes.find((n) => n.id === opts.after!.blockId) : undefined;
  if (opts.after && !from) throw new Error(`No block "${opts.after.blockId}".`);
  if (from && !outputsOf(from).includes(opts.after!.output)) throw new Error(`"${from.id}" has no output "${opts.after!.output}". Its outputs: ${outputsOf(from).join(", ") || "none"}.`);
  const bottom = Math.max(0, ...a.nodes.map((n) => n.pos[1]));
  const block = newBlock(type, a.nodes.map((n) => n.id), from ? [from.pos[0], from.pos[1] + 140] : [0, bottom + 140]);
  block.config = { ...defaultConfig(type), ...(opts.config ?? {}) };
  if (opts.label) block.label = opts.label;
  const nodes = a.nodes.map((n) => {
    if (!from || n.id !== from.id) return n;
    const was = n.next[opts.after!.output];
    const first = outputsOf(block)[0];
    if (was && first && !isTrigger(type)) block.next = { [first]: was };
    return { ...n, next: { ...n.next, [opts.after!.output]: block.id } };
  });
  if (from && isTrigger(type)) throw new Error("Nothing can connect into a trigger.");
  return { automation: { ...a, nodes: [...nodes, block] }, block };
}

/** Change a block's label and settings (null resets a setting); outputs that no longer exist lose their connection. */
export function updateBlock(a: Automation, blockId: string, label?: string, config?: Record<string, unknown>): { automation: Automation; block: AutoNode } {
  const node = a.nodes.find((n) => n.id === blockId);
  if (!node) throw new Error(`No block "${blockId}".`);
  const defaults = defaultConfig(node.type);
  const merged: Record<string, unknown> = { ...node.config };
  for (const [k, v] of Object.entries(config ?? {})) merged[k] = v === null ? defaults[k] : v;
  const block: AutoNode = { ...node, label: label ?? node.label, config: merged };
  const outs = outputsOf(block);
  block.next = Object.fromEntries(Object.entries(node.next).filter(([o]) => outs.includes(o)));
  return { automation: { ...a, nodes: a.nodes.map((n) => (n.id === blockId ? block : n)) }, block };
}

/** Point an output at a block, or disconnect it (to undefined). */
export function connectBlocks(a: Automation, fromId: string, output: string, toId?: string): Automation {
  const from = a.nodes.find((n) => n.id === fromId);
  if (!from) throw new Error(`No block "${fromId}".`);
  if (!outputsOf(from).includes(output)) throw new Error(`"${fromId}" has no output "${output}". Its outputs: ${outputsOf(from).join(", ") || "none"}.`);
  const to = toId ? a.nodes.find((n) => n.id === toId) : undefined;
  if (toId && !to) throw new Error(`No block "${toId}".`);
  if (to && isTrigger(to.type)) throw new Error("Nothing can connect into a trigger.");
  const next = { ...from.next };
  if (to) next[output] = to.id; else delete next[output];
  return { ...a, nodes: a.nodes.map((n) => (n.id === fromId ? { ...n, next } : n)) };
}

/** Remove a block; outputs that pointed at it are disconnected. */
export function removeBlock(a: Automation, blockId: string): Automation {
  if (!a.nodes.some((n) => n.id === blockId)) throw new Error(`No block "${blockId}".`);
  if (a.nodes.length === 1) throw new Error("An automation needs at least one block.");
  return { ...a, nodes: a.nodes.filter((n) => n.id !== blockId).map((n) => ({ ...n, next: Object.fromEntries(Object.entries(n.next).filter(([, to]) => to !== blockId)) })) };
}
