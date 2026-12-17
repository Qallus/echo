import { test } from "node:test";
import assert from "node:assert/strict";
import { mayEnter, quietUntil, renderText, ruleMatches, splitPath, stateZone, triggerMatches, waitMs, type RunContext } from "./rules.ts";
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
