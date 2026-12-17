import { test } from "node:test";
import assert from "node:assert/strict";
import { abPick, dateTarget, dayAt, goalReached, hhmm, isOpen, localParts, nextLocal, scheduleDue } from "./timing.ts";

const PHX = "America/Phoenix"; // UTC-7 all year
// Wednesday 2026-12-16, 21:48 in Phoenix.
const now = new Date("2026-12-17T04:48:00Z");

test("local parts and times of day", () => {
  assert.deepEqual(localParts(now, PHX), { year: 2026, month: 12, day: 16, weekday: 3, minutes: 21 * 60 + 48 });
  assert.equal(hhmm("09:30"), 570);
  assert.equal(hhmm("nonsense"), 540);
});

test("wait until a time of day or a weekday", () => {
  // 09:00 tomorrow morning in Phoenix = 16:00 UTC.
  assert.equal(nextLocal(now, PHX, "09:00").toISOString(), "2026-12-17T16:00:00.000Z");
  // 22:00 is still ahead today.
  assert.equal(nextLocal(now, PHX, "22:00").toISOString(), "2026-12-17T05:00:00.000Z");
  // Next Monday 09:00 (Dec 21).
  assert.equal(nextLocal(now, PHX, "09:00", "mon").toISOString(), "2026-12-21T16:00:00.000Z");
  // Wednesday 09:00 has passed today, so it's next week.
  assert.equal(nextLocal(now, PHX, "09:00", "wed").toISOString(), "2026-12-23T16:00:00.000Z");
});

test("business hours", () => {
  assert.equal(isOpen(now, PHX, "weekdays", "09:00", "17:00"), false); // 21:48
  assert.equal(isOpen(new Date("2026-12-16T17:00:00Z"), PHX, "weekdays", "09:00", "17:00"), true); // Wed 10:00
  assert.equal(isOpen(new Date("2026-12-19T17:00:00Z"), PHX, "weekdays", "09:00", "17:00"), false); // Sat
  assert.equal(isOpen(new Date("2026-12-19T17:00:00Z"), PHX, "mon_sat", "09:00", "17:00"), true);
  assert.equal(isOpen(now, PHX, "everyday", "20:00", "02:00"), true); // overnight
});

test("A/B split is stable per person and follows the percentages", () => {
  const branches = [{ out: "a", percent: 70 }, { out: "b", percent: 30 }];
  assert.equal(abPick("enrollment-1:ab", branches), abPick("enrollment-1:ab", branches));
  let a = 0;
  for (let i = 0; i < 2000; i++) if (abPick(`e${i}:ab`, branches) === "a") a++;
  assert.ok(a > 1250 && a < 1550, `about 70% went to A (${a / 20}%)`);
  assert.equal(abPick("x", []), undefined);
});

test("schedules run once per day, week or month after their time", () => {
  const wed10 = new Date("2026-12-16T17:00:00Z");
  assert.equal(scheduleDue(wed10, PHX, { every: "day", time: "09:00" }), "day:2026-12-16");
  assert.equal(scheduleDue(wed10, PHX, { every: "day", time: "11:00" }), null);
  assert.equal(scheduleDue(wed10, PHX, { every: "week", weekday: "wed", time: "09:00" }), "week:2026-12-16");
  assert.equal(scheduleDue(wed10, PHX, { every: "week", weekday: "mon", time: "09:00" }), null);
  assert.equal(scheduleDue(new Date("2027-01-01T17:00:00Z"), PHX, { every: "month", time: "09:00" }), "month:2027-01");
  assert.equal(scheduleDue(wed10, PHX, { every: "month", time: "09:00" }), null);
});

test("date field triggers look ahead by days before", () => {
  assert.equal(dateTarget(now, PHX, 0), "12-16");
  assert.equal(dateTarget(now, PHX, 16), "01-01");
});

test("goals", () => {
  assert.equal(goalReached({ event: "booked" }, { kind: "booking_created", data: {} }), true);
  assert.equal(goalReached({ event: "replied" }, { kind: "email_received", data: {} }), true);
  assert.equal(goalReached({ event: "deal_won" }, { kind: "deal_stage", data: { stage: "closed_won" } }), true);
  assert.equal(goalReached({ event: "deal_won" }, { kind: "deal_stage", data: { stage: "proposal" } }), false);
  assert.equal(goalReached({ event: "tag", tag: "VIP" }, { kind: "tag_added", data: { tag: "vip" } }), true);
  assert.equal(goalReached({ event: "tag", tag: "" }, { kind: "tag_added", data: { tag: "vip" } }), false);
});

test("a day and time ahead in a time zone", () => {
  const now = new Date("2026-12-17T15:52:00Z"); // 8:52 am in Phoenix
  assert.equal(dayAt(now, "America/Phoenix", 0, "10:00").toISOString(), "2026-12-17T17:00:00.000Z");
  assert.equal(dayAt(now, "America/Phoenix", 1, "10:00").toISOString(), "2026-12-18T17:00:00.000Z");
  assert.equal(dayAt(now, "America/Phoenix", 0, "08:00").toISOString(), "2026-12-17T15:00:00.000Z"); // earlier today: in the past
  assert.equal(dayAt(now, "America/New_York", 2, "09:30").toISOString(), "2026-12-19T14:30:00.000Z");
});
