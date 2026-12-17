import { test } from "node:test";
import assert from "node:assert/strict";
import { abandonedEnd } from "./abandoned.ts";

const m = { started_at: "2026-12-16T20:00:00Z", created_at: "2026-12-16T20:00:00Z" };
const at = (s: string) => Date.parse(s);

test("recent activity leaves the meeting alone", () => {
  assert.equal(abandonedEnd(m, [{ joined_at: "2026-12-16T20:00:00Z", left_at: "2026-12-16T20:25:00Z" }], at("2026-12-16T20:30:00Z")), null);
  assert.equal(abandonedEnd(m, [], at("2026-12-16T20:05:00Z")), null);
});

test("nobody joined: ends when it started", () => {
  assert.equal(abandonedEnd(m, [], at("2026-12-16T21:00:00Z")), "2026-12-16T20:00:00.000Z");
});

test("ends when the last person left", () => {
  const people = [
    { joined_at: "2026-12-16T20:01:00Z", left_at: "2026-12-16T20:07:15Z" },
    { joined_at: "2026-12-16T20:02:00Z", left_at: "2026-12-16T20:05:00Z" },
  ];
  assert.equal(abandonedEnd(m, people, at("2026-12-16T21:00:00Z")), "2026-12-16T20:07:15.000Z");
});

test("a missed leave event doesn't stop it (latest activity counts)", () => {
  const people = [
    { joined_at: "2026-12-16T20:01:00Z", left_at: null },
    { joined_at: "2026-12-16T20:03:00Z", left_at: "2026-12-16T20:09:00Z" },
  ];
  assert.equal(abandonedEnd(m, people, at("2026-12-16T21:00:00Z")), "2026-12-16T20:09:00.000Z");
  assert.equal(abandonedEnd(m, [{ joined_at: "2026-12-16T20:04:00Z", left_at: null }], at("2026-12-16T21:00:00Z")), "2026-12-16T20:04:00.000Z");
});

test("never ends before it started", () => {
  assert.equal(abandonedEnd(m, [{ joined_at: "2026-12-16T19:50:00Z", left_at: "2026-12-16T19:55:00Z" }], at("2026-12-16T21:00:00Z")), "2026-12-16T20:00:00.000Z");
});
