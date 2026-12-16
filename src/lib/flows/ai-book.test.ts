import { test } from "node:test";
import assert from "node:assert/strict";
import { aiSlots, bookInstructions, bookTool, openSlots, zoned } from "./ai-book.ts";

const TZ = "America/Phoenix"; // UTC-7, no daylight saving
// Tuesday 15 Dec 2026, 8:00 in Phoenix.
const now = zoned("2026-12-15", "08:00", TZ);

test("open times skip notice, busy events and closed days", () => {
  const slots = openSlots({
    now, tz: TZ, hours: { tue: ["09:00", "11:00"], wed: ["09:00", "10:00"] }, minutes: 30, noticeHours: 2, daysAhead: 3,
    busy: [{ start: zoned("2026-12-15", "09:30", TZ).toISOString(), end: zoned("2026-12-15", "10:15", TZ).toISOString() }],
  });
  // 15 Dec is a Tuesday: 9:00 is before the 2-hour notice (10:00), 10:00 overlaps the event, 10:30 is open.
  assert.deepEqual(slots.map((s) => s.start), [
    zoned("2026-12-15", "10:30", TZ).toISOString(),
    zoned("2026-12-16", "09:00", TZ).toISOString(), zoned("2026-12-16", "09:30", TZ).toISOString(),
  ]);
  assert.equal(slots[0].id, "s0");
  assert.match(slots[0].label, /Tuesday, December 15 at 10:30/);
});

test("a few per day, and a cap overall", () => {
  const slots = openSlots({ now, tz: TZ, hours: { tue: ["00:00", "23:00"], wed: ["00:00", "23:00"] }, minutes: 30, noticeHours: 0, daysAhead: 7, busy: [], perDay: 2, max: 3 });
  assert.equal(slots.length, 3);
});

test("a day's offers span morning to afternoon, not just the first hours (Dec 16 call)", () => {
  const slots = openSlots({ now, tz: TZ, hours: { wed: ["09:00", "17:00"] }, minutes: 30, noticeHours: 0, daysAhead: 2, busy: [] });
  assert.deepEqual(slots.map((s) => s.start), ["09:00", "11:00", "13:00", "14:30", "16:30"].map((t) => zoned("2026-12-16", t, TZ).toISOString()));
});

test("slots round-trip through the run and become the tool's choices", () => {
  const slots = openSlots({ now, tz: TZ, hours: { wed: ["09:00", "10:00"] }, minutes: 60, noticeHours: 0, daysAhead: 2, busy: [] });
  const back = aiSlots({ ai_slots: JSON.stringify(slots) });
  assert.deepEqual(back, slots);
  assert.deepEqual(bookTool(back).parameters.properties.slot.enum, ["s0"]);
  assert.match(bookInstructions("an estimate visit", back, true), /book an estimate visit[\s\S]*s0: Wednesday[\s\S]*path noTime/);
  assert.deepEqual(aiSlots({ ai_slots: "not json" }), []);
});

test("the text confirmation fills in the booking", async () => {
  const { confirmationText } = await import("./ai-book.ts");
  assert.equal(confirmationText("You're booked: {what} on {when}, {name}.", { what: "an estimate visit", when: "Tuesday, December 15 at 10:30 AM", name: "Maria" }),
    "You're booked: an estimate visit on Tuesday, December 15 at 10:30 AM, Maria.");
  assert.ok(bookTool(openSlots({ now, tz: TZ, hours: { wed: ["09:00", "10:00"] }, minutes: 60, noticeHours: 0, daysAhead: 2, busy: [] }), true).parameters.properties.text_ok);
  assert.match(bookInstructions("a visit", [], false, true), /text confirmation/);
});

test("days off are skipped", () => {
  const slots = openSlots({ now, tz: TZ, hours: { tue: ["09:00", "11:00"], wed: ["09:00", "10:00"] }, minutes: 60, noticeHours: 0, daysAhead: 2, busy: [], daysOff: ["2026-12-15"] });
  assert.deepEqual(slots.map((s) => s.start), [zoned("2026-12-16", "09:00", TZ).toISOString()]);
});
