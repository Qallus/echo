// What Redial pays for a call, and what a plan earns. All amounts in cents.
// Twilio's own prices are used for phone time; the rest are worked out from
// these rates (Admin → Billing → Plan profit). Defaults are the US list prices read
// from twilio.com, x.ai and openai.com on 2026-12-03.

export type CostItem = { group: "phone" | "recording" | "ai" | "lookup"; label: string; detail?: string; cents: number; source: "billed" | "waiting" | "estimate" | "unpriced" };
export type CallRates = {
  inbound: number; outbound: number; sip: number; conference: number; stream: number; recording: number;
  voiceAi: number; lineLookup: number; callerName: number; number: number; transcript: number; summary: number;
};
export const DEFAULT_RATES: CallRates = {
  inbound: 0.85, outbound: 1.4, sip: 0.4, conference: 0.18, stream: 0.44, recording: 0.25,
  voiceAi: 8, lineLookup: 0.8, callerName: 1, number: 115, transcript: 0.6, summary: 2.7,
};
export const RATE_LABELS: Record<keyof CallRates, string> = {
  inbound: "Twilio: incoming call, per minute", outbound: "Twilio: outgoing or forwarded call, per minute", sip: "Twilio: desk phone or browser, per minute",
  conference: "Twilio: live call room, per person per minute", stream: "Twilio: audio to the AI assistant, per minute", recording: "Twilio: recording, per minute",
  voiceAi: "xAI: assistant's voice, per minute", lineLookup: "Twilio: phone type check, per call", callerName: "Twilio: caller name, per call",
  number: "Twilio: phone number, per month", transcript: "OpenAI: transcript, per minute", summary: "Claude: summary, per call",
};
export function parseRates(value: unknown): CallRates {
  const v = (value ?? {}) as Partial<CallRates>;
  return Object.fromEntries(Object.entries(DEFAULT_RATES).map(([k, d]) => {
    const x = v[k as keyof CallRates];
    return [k, typeof x === "number" && Number.isFinite(x) && x >= 0 && x <= 1000 ? x : d];
  })) as CallRates;
}
export const minutesUp = (seconds: number | null | undefined) => Math.ceil(Math.max(0, seconds ?? 0) / 60);
export const total = (items: CostItem[]) => items.reduce((n, i) => n + Number(i.cents), 0);
/** $0.0312 for small amounts, $12.40 for large ones. */
export const money = (cents: number) => `${cents < 0 ? "-" : ""}$${(Math.abs(cents) / 100).toFixed(Math.abs(cents) < 100 && cents !== 0 ? 4 : 2)}`;

/** A minute with the AI assistant: the call, the audio stream and the voice. */
export const screeningMinute = (r: CallRates) => r.inbound + r.stream + r.voiceAi;
/** A minute of an answered call that rings a cell, recorded and transcribed. */
export const talkMinute = (r: CallRates) => r.inbound + r.outbound + r.recording + r.transcript;

export type PlanUse = { screening: number; talk: number; calls: number; numbers: number };
/** What one customer on a plan costs and leaves in a month, card fees included. */
export function planProfit(priceCents: number, use: PlanUse, r: CallRates, card: { percent: number; fixed: number }) {
  const cost = use.screening * screeningMinute(r) + use.talk * talkMinute(r) + use.calls * r.summary + use.numbers * r.number;
  const fees = priceCents * (card.percent / 100) + card.fixed;
  return { cost, fees, profit: priceCents - cost - fees };
}

/** Staff only: call id → the cost items, for the call log's Cost. */
export type CallCosts = Record<string, CostItem[]>;

// What a customer pays beyond the plan is $0; the assistant's time uses
// screening minutes.
export function userCost(aiSeconds: number | null | undefined) {
  const n = minutesUp(aiSeconds);
  return n ? `${n} plan ${n === 1 ? "minute" : "minutes"}` : "Included";
}
