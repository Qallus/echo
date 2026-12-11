// The homepage demo call: shared by the form and /api/demo-call.
// The exact consent text is saved with each request.
export const DEMO_CONSENT =
  "I agree to get one text with a code and one Redial call demo from Redial's AI assistant at this number. " +
  "The call is recorded and transcribed. Msg & data rates may apply.";

export type DemoStartResult = { id?: string; error?: string };
export type DemoVerifyResult = { ok?: boolean; error?: string };

// What the database's limits mean, in words for the visitor.
export const DEMO_ERRORS: Record<string, string> = {
  invalid: "Check your name, email and number.",
  not_us: "The demo call works with US numbers only.",
  called_today: "This number already had its demo call today. Try again tomorrow.",
  too_many_codes: "That's a lot of codes. Try again in an hour.",
  too_many_tries: "That's a lot of tries. Try again tomorrow.",
  busy: "The Redial call demo is busy today. Try again tomorrow.",
  wrong: "That code isn't right.",
  expired: "That code expired. Send a new one.",
  locked: "Too many tries. Send a new code.",
  not_found: "Start again with your number.",
};
