import { test } from "node:test";
import assert from "node:assert/strict";
import { aiCallPath, bridgePath, mayEnter, quietUntil, renderText, ruleMatches, splitPath, stateZone, triggerMatches, waitMs, type RunContext } from "./rules.ts";
import type { Rule } from "./schema.ts";

// Run with: npm test

const ctx = (over: Partial<RunContext["contact"]> = {}, deal: RunContext["deal"] = null): RunContext => ({
  contact: { id: "c1", first_name: "Ana", last_name: "Diaz", email: "ana@example.com", phone: "+16025550100", company_name: "Acme", tags: ["VIP", "roofing"], lead_status: "new", role: "lead", state: "AZ", source: "Website form", ...over },
  deal, ownerName: "Jo", businessName: "Bright Roofs", vars: {},
});
const rule = (field: string, op: string, value = "", out = "yes"): Rule => ({ out, label: "", field, name: "", op, value } as Rule);

test("merge fields fill in, and unknown ones go blank", () => {
  assert.equal(renderText("Hi {{contact.first_name}}, {{owner.name}} at {{business.name}} {{nope.x}}!", ctx()), "Hi Ana, Jo at Bright Roofs !");
  assert.equal(renderText("{{ contact.name }} / {{deal.stage}}", ctx({}, { id: "d", title: "Roof", stage: "closed_won", value_cents: 100 })), "Ana Diaz / Closed Won");
});

test("split rules: tags, text, numbers, empty", () => {
  assert.ok(ruleMatches(rule("contact.tags", "is", "vip"), ctx()));
  assert.ok(!ruleMatches(rule("contact.tags", "is", "gold"), ctx()));
  assert.ok(ruleMatches(rule("contact.source", "contains", "form"), ctx()));
  assert.ok(ruleMatches(rule("deal.amount", "gt", "500"), ctx({}, { id: "d", title: "x", stage: "proposal", value_cents: 90000 })));
  assert.ok(ruleMatches(rule("deal.amount", "is_empty"), ctx()));
  assert.equal(splitPath([rule("contact.state", "is", "ca", "west"), rule("contact.state", "is", "az", "home")], ctx()), "home");
  assert.equal(splitPath([rule("contact.state", "is", "ca", "west")], ctx()), "else");
});

test("triggers match their events", () => {
  assert.ok(triggerMatches({ type: "trigger.lead_created", config: { source: "any" } }, { kind: "lead_created", data: { source: "" } }));
  assert.ok(triggerMatches({ type: "trigger.lead_created", config: { source: "form" } }, { kind: "lead_created", data: { source: "Website form" } }));
  assert.ok(!triggerMatches({ type: "trigger.lead_created", config: { source: "call" } }, { kind: "lead_created", data: { source: "Website form" } }));
  assert.ok(triggerMatches({ type: "trigger.tag", config: { tag: "VIP", change: "added" } }, { kind: "tag_added", data: { tag: "vip" } }));
  assert.ok(!triggerMatches({ type: "trigger.tag", config: { tag: "vip", change: "removed" } }, { kind: "tag_added", data: { tag: "vip" } }));
  assert.ok(triggerMatches({ type: "trigger.deal_stage", config: { stage: "" } }, { kind: "deal_stage", data: { stage: "proposal" } }));
  assert.ok(!triggerMatches({ type: "trigger.deal_stage", config: { stage: "closed_won" } }, { kind: "deal_stage", data: { stage: "proposal" } }));
  assert.ok(!triggerMatches({ type: "trigger.manual", config: {} }, { kind: "lead_created", data: {} }));
});

test("re-entry: never twice at once; once, after days, always", () => {
  const now = Date.parse("2026-12-20T12:00:00Z");
  const past = [{ status: "done", entered_at: "2026-12-10T12:00:00Z" }];
  assert.ok(mayEnter({ reentry: "once", reentryDays: 30 }, [], now));
  assert.ok(!mayEnter({ reentry: "once", reentryDays: 30 }, past, now));
  assert.ok(!mayEnter({ reentry: "after_days", reentryDays: 30 }, past, now));
  assert.ok(mayEnter({ reentry: "after_days", reentryDays: 7 }, past, now));
  assert.ok(mayEnter({ reentry: "always", reentryDays: 0 }, past, now));
  assert.ok(!mayEnter({ reentry: "always", reentryDays: 0 }, [{ status: "active", entered_at: "2026-12-19T00:00:00Z" }], now));
});

test("waits and quiet hours in the contact's time zone", () => {
  assert.equal(waitMs(2, "hours"), 7_200_000);
  assert.equal(waitMs(0, "days"), 86_400_000);
  // 04:30 UTC is 21:30 in Phoenix: quiet until 08:00 Phoenix = 15:00 UTC.
  const late = new Date("2026-12-20T04:30:00Z");
  assert.equal(quietUntil(late, "America/Phoenix", "21:00", "08:00")?.toISOString(), "2026-12-20T15:00:00.000Z");
  // Same moment is 23:30 in New York (also quiet, until 13:00 UTC).
  assert.equal(quietUntil(late, "America/New_York", "21:00", "08:00")?.toISOString(), "2026-12-20T13:00:00.000Z");
  // Midday is fine.
  assert.equal(quietUntil(new Date("2026-12-20T19:00:00Z"), "America/Phoenix", "21:00", "08:00"), null);
  assert.equal(stateZone("az", "UTC"), "America/Phoenix");
  assert.equal(stateZone("New York", "UTC"), "America/New_York");
  assert.equal(stateZone("Ontario", "America/Phoenix"), "America/Phoenix");
});

test("message event triggers", () => {
  const text = (keyword: string, lineId = "") => ({ type: "trigger.text_received" as const, config: { keyword, lineId } });
  const ev = (body: string, line_id = "L1") => ({ kind: "text_received", data: { body, line_id } });
  assert.equal(triggerMatches(text(""), ev("hello")), true);
  assert.equal(triggerMatches(text("PRICING"), ev("pricing please")), true);
  assert.equal(triggerMatches(text("PRICING"), ev("Pricing!")), true);
  assert.equal(triggerMatches(text("PRICING"), ev("what is the pricing")), false);
  assert.equal(triggerMatches(text("", "L2"), ev("hi", "L1")), false);
  assert.equal(triggerMatches({ type: "trigger.email_engaged", config: { event: "opened" } }, { kind: "email_opened", data: {} }), true);
  assert.equal(triggerMatches({ type: "trigger.email_engaged", config: { event: "clicked" } }, { kind: "email_opened", data: {} }), false);
  assert.equal(triggerMatches({ type: "trigger.form", config: { form: "any" } }, { kind: "form_submitted", data: { form: "card" } }), true);
  assert.equal(triggerMatches({ type: "trigger.form", config: { form: "website" } }, { kind: "form_submitted", data: { form: "card" } }), false);
});

test("call, AI agent and meeting triggers", () => {
  const node = (type: string, config: Record<string, unknown> = {}) => ({ type: type as never, config });
  const call = (kind: string, data: Record<string, unknown> = {}) => ({ kind, data: { line_id: "L1", direction: "inbound", seconds: 45, ...data } });
  assert.equal(triggerMatches(node("trigger.missed_call"), call("call_missed")), true);
  assert.equal(triggerMatches(node("trigger.missed_call", { lineId: "L2" }), call("call_missed")), false);
  assert.equal(triggerMatches(node("trigger.voicemail", { lineId: "L1" }), call("voicemail")), true);
  assert.equal(triggerMatches(node("trigger.call_ended", { direction: "any", minSeconds: 30 }), call("call_answered")), true);
  assert.equal(triggerMatches(node("trigger.call_ended", { direction: "any", minSeconds: 30 }), call("call_ended")), false, "unanswered calls don't count");
  assert.equal(triggerMatches(node("trigger.call_ended", { direction: "any", minSeconds: 60 }), call("call_answered")), false);
  assert.equal(triggerMatches(node("trigger.call_ended", { direction: "outbound", minSeconds: 0 }), call("call_answered")), false);
  const ai = (outcome: string | null, status = "done") => ({ kind: "ai_outcome", data: { campaign_id: "A1", outcome, status } });
  assert.equal(triggerMatches(node("trigger.ai_outcome", { outcome: "any" }), ai("voicemail")), true);
  assert.equal(triggerMatches(node("trigger.ai_outcome", { agentId: "A2", outcome: "any" }), ai("voicemail")), false);
  assert.equal(triggerMatches(node("trigger.ai_outcome", { outcome: "interested" }), ai("qualified")), true);
  assert.equal(triggerMatches(node("trigger.ai_outcome", { outcome: "booked" }), ai("qualified")), false);
  assert.equal(triggerMatches(node("trigger.recording_ready"), { kind: "recording_ready", data: {} }), true);
  assert.equal(triggerMatches(node("trigger.meeting_ended"), { kind: "meeting_ended", data: {} }), true);
});

test("AI call results map to the block's paths", () => {
  assert.equal(aiCallPath("rescheduled"), "booked");
  assert.equal(aiCallPath("callback_requested"), "callback");
  assert.equal(aiCallPath("busy", "done"), "noAnswer");
  assert.equal(aiCallPath(null, "skipped"), "skipped");
  assert.equal(aiCallPath("wrong_number"), "skipped");
  assert.equal(aiCallPath("completed"), "talked");
});

test("a bridge call's status picks its path", () => {
  assert.equal(bridgePath("connected"), "connected");
  assert.equal(bridgePath("missed"), "noAnswer");
  assert.equal(bridgePath("failed"), "failed");
  assert.equal(bridgePath("ringing"), "failed");
});

test("AI results fill {{ai.*}} merge fields", () => {
  const c = { ...ctx(), vars: { "ai.summary": "Wants a quote.", "ai.message": "Hi Ana!", offer: "10%" } };
  assert.equal(renderText("{{ai.summary}} / {{ai.message}} / {{var.offer}} / {{ai.nope}}", c), "Wants a quote. / Hi Ana! / 10% / ");
});

test("staff triggers: waitlist, sign-up and the purchase event chosen", () => {
  assert.ok(triggerMatches({ type: "trigger.waitlist", config: {} }, { kind: "waitlist_joined", data: {} }));
  assert.ok(triggerMatches({ type: "trigger.signup", config: {} }, { kind: "signup", data: { email: "a@b.co" } }));
  assert.ok(!triggerMatches({ type: "trigger.signup", config: {} }, { kind: "lead_created", data: {} }));
  assert.ok(triggerMatches({ type: "trigger.purchase", config: { event: "paid" } }, { kind: "purchase", data: { event: "paid" } }));
  assert.ok(triggerMatches({ type: "trigger.purchase", config: { event: "canceled" } }, { kind: "purchase", data: { event: "canceled" } }));
  assert.ok(!triggerMatches({ type: "trigger.purchase", config: { event: "started" } }, { kind: "purchase", data: { event: "paid" } }));
});
