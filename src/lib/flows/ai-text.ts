import { render, type Vars } from "./eval.ts";

// Texts a call tree's AI step may send the caller mid-call: a sign-up link,
// an address, a price sheet. The owner writes each one in the block; the AI
// only chooses which (it never writes the text), and only when the caller
// asks for it or says yes. Sent to the number that called, at most a few per
// call, through the same path as the tree's text block (opt-outs, text limits).

export type AiText = { id: string; label: string; body: string };
export const TEXTS_PER_CALL = 3;

// The block's list, with {{variables}} filled in, ready for the run's vars.
export function aiTextsFrom(raw: unknown, vars: Vars): AiText[] {
  if (!Array.isArray(raw)) return [];
  return raw.slice(0, 5).flatMap((t, i) => {
    const label = String((t as { label?: unknown })?.label ?? "").trim().slice(0, 60);
    const body = render(String((t as { body?: unknown })?.body ?? ""), vars).trim().slice(0, 320);
    return label && body ? [{ id: `t${i}`, label, body }] : [];
  });
}

export function aiTexts(flowVars: Record<string, string>): AiText[] {
  try {
    const raw = JSON.parse(flowVars.ai_texts || "[]") as Partial<AiText>[];
    return raw.filter((t) => typeof t.id === "string" && /^t\d$/.test(t.id) && typeof t.label === "string" && typeof t.body === "string") as AiText[];
  } catch {
    return [];
  }
}

export function textTool(texts: AiText[]) {
  return {
    type: "function", name: "send_text",
    description: "Text the caller one of the prepared messages, to the number they're calling from. Only when they ask for it or say yes to it.",
    parameters: {
      type: "object",
      properties: { which: { type: "string", enum: texts.map((t) => t.id), description: "The prepared text to send." } },
      required: ["which"],
    },
  };
}

export function textInstructions(texts: AiText[]) {
  return `Texts you can send the caller (with send_text, to the number they're calling from):
${texts.map((t) => `- ${t.id}: ${t.label}`).join("\n")}
Offer one when it would help (for example when they ask for a link or an address), and send it only if they ask for it or say yes. You can't change what a text says or send anything else by text; if they want something that isn't listed, say someone will follow up. Tell them it's on its way once send_text says it was sent. Keep talking with them afterwards; sending a text doesn't end the call.`;
}
