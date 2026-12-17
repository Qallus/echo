import { test } from "node:test";
import assert from "node:assert/strict";
import { dateText, durationText, meetingSpan, timeText } from "./times.ts";

test("durations read like people say them", () => {
  assert.equal(durationText(435), "7 min 15 sec");
  assert.equal(durationText(3725), "1 hr 2 min 5 sec");
  assert.equal(durationText(3600), "1 hr");
  assert.equal(durationText(45), "45 sec");
  assert.equal(durationText(0), "0 sec");
  assert.equal(durationText(null), "");
});

test("dates and times are formatted for the US", () => {
  assert.equal(dateText("2026-12-16T22:04:00Z", "America/Phoenix"), "12/16/2026");
  assert.equal(timeText("2026-12-16T22:04:00Z", "America/Phoenix"), "3:04 PM");
});

const base = { scheduled_start: null, scheduled_end: null, started_at: null, ended_at: null, created_at: "2026-12-16T21:00:00Z" };

test("past meetings use when they really ran", () => {
  const s = meetingSpan({ ...base, status: "ended", scheduled_start: "2026-12-16T21:00:00Z", started_at: "2026-12-16T22:04:00Z", ended_at: "2026-12-16T22:11:15Z" });
  assert.deepEqual(s, { start: "2026-12-16T22:04:00Z", end: "2026-12-16T22:11:15Z", seconds: 435, planned: false });
});

test("upcoming meetings use the scheduled times", () => {
  const s = meetingSpan({ ...base, status: "scheduled", scheduled_start: "2026-12-18T16:00:00Z", scheduled_end: "2026-12-18T16:30:00Z" });
  assert.deepEqual(s, { start: "2026-12-18T16:00:00Z", end: "2026-12-18T16:30:00Z", seconds: 1800, planned: true });
});

test("a live meeting has no end yet", () => {
  const s = meetingSpan({ ...base, status: "live", started_at: "2026-12-16T22:04:00Z" });
  assert.equal(s.end, null);
  assert.equal(s.seconds, null);
});
