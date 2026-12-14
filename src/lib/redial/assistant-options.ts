// The AI Call Assistant's Configuration and Speech choices (client + server).
// Each guardrail is a plain rule added to the assistant's instructions.

import type { Line } from "./types";

export const GUARDRAILS = [
  { id: "no_prices", label: "No prices or offers", rule: "Never quote prices, discounts or offers, and never agree to a deal. Say {owner} will follow up." },
  { id: "no_booking", label: "Don't book anything", rule: "Never book, move or promise appointments or visits. Take a message and say {owner} will confirm." },
  { id: "availability", label: "Keep my whereabouts private", rule: "Never say whether {owner} is home, at work, travelling or free, and never share when {owner} will be back." },
  { id: "no_advice", label: "No medical, legal or money advice", rule: "Never give medical, legal, tax or financial advice. Suggest the caller speak with a professional." },
  { id: "on_topic", label: "Stay on topic", rule: "Keep the call about why the caller is calling. Politely steer away from unrelated chat." },
  { id: "abuse", label: "End rude or abusive calls", rule: "If the caller is abusive, threatening or harassing, say you're ending the call, save the details and end the call." },
  { id: "no_surveys", label: "Decline surveys and polls", rule: "Politely decline surveys, polls, political calls and fundraising, then end the call." },
] as const;
export type GuardrailId = (typeof GUARDRAILS)[number]["id"];

export const LANGUAGES = [
  { id: "auto", label: "Match the caller (automatic)" }, { id: "en", label: "English" }, { id: "es", label: "Spanish" },
  { id: "fr", label: "French" }, { id: "de", label: "German" }, { id: "it", label: "Italian" }, { id: "pt", label: "Portuguese" },
  { id: "zh", label: "Chinese" }, { id: "ja", label: "Japanese" }, { id: "ko", label: "Korean" }, { id: "vi", label: "Vietnamese" },
  { id: "tl", label: "Tagalog" }, { id: "ar", label: "Arabic" }, { id: "hi", label: "Hindi" }, { id: "ru", label: "Russian" },
] as const;

export const PACES = [
  { id: "slower", label: "Slower", detail: "Calm and unhurried, with short pauses" },
  { id: "normal", label: "Normal", detail: "A natural, everyday pace" },
  { id: "faster", label: "Faster", detail: "Brisk and to the point" },
] as const;
export type Pace = (typeof PACES)[number]["id"];

export type Pronunciation = { word: string; say: string };

// Missed-call text back: who the text says it's from, the default wording,
// and the opt-out line every text ends with.
// (The line's label is for the owner, e.g. "Main Work Line", so it's not used.)
export function textBackFrom(company: string | null | undefined, ownerFirst: string) {
  return (company ?? "").trim() || ownerFirst || "us";
}
export function defaultTextBack(from: string) {
  return `Sorry we missed your call! This is ${from}. Reply here and we'll get back to you, or reply CALL for a call back.`;
}
export const TEXT_BACK_STOP = "Reply STOP to opt out.";
export function textBackBody(message: string | null | undefined, from: string) {
  const m = (message ?? "").trim() || defaultTextBack(from);
  return /\bSTOP\b/i.test(m) ? m : `${m} ${TEXT_BACK_STOP}`;
}

export type AssistantSettings = {
  assistant_name: string; voice: string; greeting: string; about: string; max_seconds: number;
  guardrails: string[]; own_rules: string; know_caller_number: boolean; interrupt_greeting: boolean;
  silence_followup: boolean; silence_checkin: string; silence_goodbye: string;
  language: string; speech_pace: string; keyterms: string; pronunciations: Pronunciation[];
  text_back: boolean; text_back_message: string;
};

// The assistant's own rules and speech preferences, as instruction text.
export function assistantRules(a: {
  guardrails?: string[] | null; own_rules?: string | null; language?: string | null; speech_pace?: string | null;
  keyterms?: string | null; pronunciations?: Pronunciation[] | null;
}, owner: string) {
  const lines: string[] = [];
  const rails = GUARDRAILS.filter((g) => a.guardrails?.includes(g.id)).map((g) => `- ${g.rule.replaceAll("{owner}", owner)}`);
  const own = a.own_rules?.trim();
  if (rails.length || own) lines.push(`${owner}'s rules for you (follow them, unless one would break the rules above):`, ...rails, ...(own ? [`- ${own.replace(/\s*\n+\s*/g, " ")}`] : []));
  const lang = LANGUAGES.find((l) => l.id === a.language);
  if (lang && lang.id !== "auto") lines.push(`Speak ${lang.label}. If the caller clearly speaks a different language, switch to theirs.`);
  else lines.push("Reply in the language the caller speaks.");
  if (a.speech_pace === "slower") lines.push("Speak a little more slowly than usual, with short pauses between sentences, so anyone can follow.");
  if (a.speech_pace === "faster") lines.push("Speak briskly and get to the point quickly.");
  const terms = (a.keyterms ?? "").split(/[\n,]+/).map((t) => t.trim()).filter(Boolean).slice(0, 50);
  if (terms.length) lines.push(`Names and words callers may say (listen for these and spell them this way in notes): ${terms.join(", ")}.`);
  const say = (a.pronunciations ?? []).filter((p) => p.word?.trim() && p.say?.trim()).slice(0, 30);
  if (say.length) lines.push(`Say these words this way: ${say.map((p) => `"${p.word.trim()}" as "${p.say.trim()}"`).join("; ")}.`);
  return lines.join("\n");
}

export function settingsFromLine(line: Line): AssistantSettings {
  return {
    assistant_name: line.assistant_name, voice: line.voice, greeting: line.greeting ?? "", about: line.about ?? "", max_seconds: line.max_seconds,
    guardrails: line.guardrails ?? [], own_rules: line.own_rules ?? "", know_caller_number: line.know_caller_number !== false,
    interrupt_greeting: line.interrupt_greeting !== false,
    silence_followup: line.silence_followup === true, silence_checkin: line.silence_checkin ?? "", silence_goodbye: line.silence_goodbye ?? "",
    language: line.language ?? "auto", speech_pace: line.speech_pace ?? "normal", keyterms: line.keyterms ?? "", pronunciations: line.pronunciations ?? [],
    text_back: line.text_back === true, text_back_message: line.text_back_message ?? "",
  };
}

// The sections of the Configuration and Speech tabs, and when each counts as
// done (the owner has filled it in). A tab is done when its required sections are.
export const ASSISTANT_SECTIONS = {
  configuration: [
    { id: "who", label: "Name and instructions", required: true },
    { id: "greeting", label: "Welcome message", required: false },
    { id: "rules", label: "Rules and tools", required: false },
    { id: "missed", label: "Missed calls", required: false },
  ],
  speech: [
    { id: "voice", label: "Voice", required: true },
    { id: "pacing", label: "Speed and silence", required: false },
    { id: "words", label: "Words and language", required: false },
  ],
} as const;
export type AssistantTab = keyof typeof ASSISTANT_SECTIONS;

export function sectionDone(id: string, s: AssistantSettings) {
  switch (id) {
    case "who": return Boolean(s.assistant_name.trim() && s.about.trim());
    case "greeting": return Boolean(s.greeting.trim());
    case "rules": return s.guardrails.length > 0 || Boolean(s.own_rules.trim());
    case "missed": return s.text_back;
    case "voice": return Boolean(s.voice);
    case "pacing": return s.speech_pace !== "normal" || s.silence_followup;
    case "words": return Boolean(s.keyterms.trim()) || s.language !== "auto" || s.pronunciations.some((p) => p.word.trim() && p.say.trim());
    default: return false;
  }
}
export function tabDone(tab: AssistantTab, s: AssistantSettings) {
  return ASSISTANT_SECTIONS[tab].every((x) => !x.required || sectionDone(x.id, s));
}
