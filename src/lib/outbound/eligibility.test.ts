import { test } from "node:test";
import assert from "node:assert/strict";
import { eligibility, inWindow, stateTimezone, type EligibilityInput } from "./eligibility.ts";

// Tuesday 2026-12-15 18:00 UTC = 1pm New York, 10am Los Angeles, 11am Phoenix.
const NOON = new Date("2026-12-15T18:00:00Z");
const base: EligibilityInput = {
  job: "check_in", phone: "+16025550100", contact: { role: "contact" }, consents: [], timezone: "America/Phoenix", now: NOON,
};
const consent = (o: Partial<EligibilityInput["consents"][number]> = {}) =>
  ({ phone: "+16025550100", kind: "express", purpose: "both", source: "prior_consent", revoked_at: null, ...o }) as EligibilityInput["consents"][number];

test("no phone, do-not-call and STOP always block", () => {
  assert.deepEqual(eligibility({ ...base, phone: null }), { ok: false, reason: "no_phone", wait: false });
  assert.deepEqual(eligibility({ ...base, consents: [consent()], blocked: "do_not_call" }), { ok: false, reason: "do_not_call", wait: false });
  assert.deepEqual(eligibility({ ...base, consents: [consent()], blocked: "texted_stop" }), { ok: false, reason: "texted_stop", wait: false });
});

test("service calls: consent or an existing client", () => {
  assert.deepEqual(eligibility({ ...base, consents: [consent()] }), { ok: true, basis: "consent" });
  assert.deepEqual(eligibility({ ...base, contact: { role: "client" } }), { ok: true, basis: "existing_client" });
  assert.deepEqual(eligibility(base), { ok: false, reason: "no_consent", wait: false });
});

test("consent must be for this number and not revoked", () => {
  assert.equal(eligibility({ ...base, consents: [consent({ phone: "+16025550199" })] }).ok, false);
  assert.equal(eligibility({ ...base, consents: [consent({ revoked_at: "2026-12-01T00:00:00Z" })] }).ok, false);
});

test("sales calls need written consent", () => {
  const sales = { ...base, job: "follow_up" as const };
  assert.equal(eligibility({ ...sales, consents: [consent({ kind: "express" })] }).ok, false);
  assert.equal(eligibility({ ...sales, consents: [consent({ kind: "written", purpose: "informational" })] }).ok, false);
  assert.deepEqual(eligibility({ ...sales, consents: [consent({ kind: "written", purpose: "marketing" })] }), { ok: true, basis: "written_consent" });
  // Being a client isn't enough for sales calls.
  assert.equal(eligibility({ ...sales, contact: { role: "client" } }).ok, false);
});

test("business landlines: lookup or the user's own record, never over a mobile", () => {
  const biz = { ...base, job: "follow_up" as const, contact: { role: "prospect", company_name: "Taqueria X" } };
  assert.deepEqual(eligibility({ ...biz, lineType: "landline" }), { ok: true, basis: "business_landline" });
  assert.deepEqual(eligibility({ ...biz, lineType: null }), { ok: false, reason: "needs_lookup", wait: true });
  assert.deepEqual(eligibility({ ...biz, lineType: "mobile" }), { ok: false, reason: "mobile_no_consent", wait: false });
  assert.deepEqual(eligibility({ ...biz, consents: [consent({ source: "business_landline" })] }), { ok: true, basis: "business_landline" });
  assert.deepEqual(eligibility({ ...biz, lineType: "mobile", consents: [consent({ source: "business_landline" })] }), { ok: false, reason: "mobile_no_consent", wait: false });
  // A person (not a business) on a landline still needs consent.
  assert.deepEqual(eligibility({ ...biz, contact: { role: "prospect" }, lineType: "landline" }), { ok: false, reason: "no_consent", wait: false });
});

test("calling hours in the person's time zone", () => {
  const ok = { ...base, consents: [consent()] };
  assert.equal(eligibility({ ...ok, now: new Date("2026-12-15T15:00:00Z") }).ok, false); // 8am Phoenix
  assert.deepEqual(eligibility({ ...ok, now: new Date("2026-12-16T03:30:00Z") }), { ok: false, reason: "outside_hours", wait: true }); // 8:30pm Phoenix
  assert.equal(eligibility({ ...ok, now: new Date("2026-12-19T18:00:00Z") }).ok, false); // Saturday
  assert.equal(eligibility({ ...ok, window: { days: [6], start: 9, end: 20 }, now: new Date("2026-12-19T18:00:00Z") }).ok, true);
});

test("unknown time zone: calling hours on both coasts", () => {
  assert.equal(inWindow(new Date("2026-12-15T15:00:00Z"), null), false); // 10am NY, 7am LA
  assert.equal(inWindow(NOON, null), true); // 1pm NY, 10am LA
  assert.equal(inWindow(new Date("2026-12-16T00:30:00Z"), null), true); // 7:30pm NY, 4:30pm LA
  assert.equal(inWindow(new Date("2026-12-16T01:30:00Z"), null), false); // 8:30pm NY
});

test("state to time zone", () => {
  assert.equal(stateTimezone("AZ"), "America/Phoenix");
  assert.equal(stateTimezone("arizona"), "America/Phoenix");
  assert.equal(stateTimezone("New York"), "America/New_York");
  assert.equal(stateTimezone(""), null);
  assert.equal(stateTimezone("Ontario"), null);
});
