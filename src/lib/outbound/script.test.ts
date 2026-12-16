import { test } from "node:test";
import assert from "node:assert/strict";
import { outboundStarter } from "../flows/blocks.ts";
import { emptyVars } from "../flows/eval.ts";
import { compileScript, realName, scriptInstructions, twoWay } from "./script.ts";

const vars = () => ({
  ...emptyVars({}, {}),
  contact: { first_name: "Dana", name: "Dana Ortiz" },
  campaign: { assistant: "Ara", business: "Acme Roofing", callback_number: "(602) 555-0100", appointment: "Thursday at 2pm" },
});

test("follow-up: disclosure rendered, booking found, paths carry outcomes", () => {
  const s = compileScript(outboundStarter("Acme", "follow_up"), vars());
  assert.equal(s.opening, "Hi, this is Ara with Acme Roofing. Is Dana available?");
  assert.match(s.disclosure, /^This is Ara, I'm an AI voice assistant with Acme Roofing\./);
  assert.ok(s.book);
  assert.equal(s.book!.booked.outcome, "booked");
  assert.equal(s.book!.noTime.outcome, "callback_requested");
  const by = Object.fromEntries(s.paths.map((p) => [p.id, p]));
  assert.equal(by.not_interested.outcome, "not_interested");
  assert.equal(by.done.outcome, "completed");
  assert.equal(by.noTime.outcome, "callback_requested");
  assert.equal(by.opted_out.outcome, "opted_out");
  assert.equal(by.book, undefined, "the booking intent is the book tool, not a path");
  assert.match(s.voicemail!.text, /AI assistant calling for Acme Roofing/);
  assert.equal(s.voicemail!.outcome, "voicemail");
});

test("reminder: confirm, reschedule (book) and cancel", () => {
  const s = compileScript(outboundStarter("Acme", "reminder"), vars());
  const by = Object.fromEntries(s.paths.map((p) => [p.id, p]));
  assert.equal(by.confirm.outcome, "confirmed");
  assert.equal(by.cancel.outcome, "canceled");
  assert.equal(s.book!.booked.outcome, "rescheduled");
  assert.match(s.task, /Thursday at 2pm/);
});

test("re-engage: call back later carries a one-week retry", () => {
  const s = compileScript(outboundStarter("Acme", "re_engage"), vars());
  const later = s.paths.find((p) => p.id === "later")!;
  assert.equal(later.retryHours, 168);
});

test("instructions open with the disclosure and list every path", () => {
  const s = compileScript(outboundStarter("Acme", "check_in"), vars());
  const text = scriptInstructions(s, { assistant: "Ara", business: "Acme Roofing", person: "Dana Ortiz" });
  assert.ok(text.includes(`"${s.disclosure}"`));
  for (const p of s.paths) assert.ok(text.includes(`- ${p.id}:`), p.id);
  assert.match(text, /path opted_out/);
});

test("placeholder names aren't used as names", () => {
  for (const x of ["Caller", "caller", "+16232739220", "Unknown", "", null, "  "]) assert.equal(realName(x), "", String(x));
  assert.equal(realName(" Dana "), "Dana");
  assert.equal(realName("O'Brien"), "O'Brien");
});

test("instructions: disclosure once, a speaking style, and the line's about and rules", () => {
  const s = compileScript(outboundStarter("Acme", "follow_up"), vars());
  const text = scriptInstructions(s, { assistant: "Ara", business: "Acme Roofing", person: "Dana Ortiz", about: "We fix roofs in Phoenix.", rules: "Speak English." });
  assert.equal(text.split(s.disclosure).length, 2, "disclosure appears exactly once");
  assert.match(text, /Never repeat it/);
  assert.match(text, /How you talk:/);
  assert.match(text, /We fix roofs in Phoenix\./);
  assert.match(text, /Speak English\.$/);
  assert.doesNotMatch(scriptInstructions(s, { assistant: "Ara", business: "Acme Roofing", person: "Dana" }), /About Acme Roofing/);
});

test("a conversation under way overrules a machine verdict; a greeting alone doesn't", () => {
  assert.equal(twoWay(["assistant", "caller", "assistant", "caller", "assistant"]), true); // the Dec 16 test call
  assert.equal(twoWay(["assistant", "caller"]), false); // a voicemail greeting
  assert.equal(twoWay(["assistant", "caller", "caller"]), false); // a long greeting in two parts
  assert.equal(twoWay(["assistant", "caller", "assistant"]), false);
  assert.equal(twoWay([]), false);
});

test("opening: asks who's speaking when there's no name, and someone else answering has a path", () => {
  const flow = outboundStarter("Acme", "follow_up");
  const s = compileScript(flow, { ...vars(), contact: { first_name: "there", name: "there" } });
  assert.equal(s.opening, "Hi, this is Ara with Acme Roofing. Who am I speaking with?");
  const unavailable = s.paths.find((p) => p.id === "unavailable");
  assert.equal(unavailable?.outcome, "callback_requested");
  const text = scriptInstructions(compileScript(flow, vars()), { assistant: "Ara", business: "Acme Roofing", person: "Dana Ortiz", interest: "a roof inspection" });
  assert.match(text, /first turn is only this/);
  assert.match(text, /Dana Ortiz isn't available/);
  assert.match(text, /a roof inspection/);
  // A tree saved before there was a first line still opens by asking for the person.
  const old = structuredClone(flow);
  const d = old.nodes.find((n) => n.type === "disclosure")!;
  delete (d.config as { opening?: string }).opening;
  assert.equal(compileScript(old, vars()).opening, "Hi, this is Ara with Acme Roofing. Is Dana available?");
});
