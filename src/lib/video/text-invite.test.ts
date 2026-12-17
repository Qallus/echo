import { test } from "node:test";
import assert from "node:assert/strict";
import { inviteText, phonesIn, prettyPhone, toPhone } from "./text-invite.ts";

test("numbers people type become E.164", () => {
  assert.equal(toPhone("(602) 555-0100"), "+16025550100");
  assert.equal(toPhone("602.555.0100"), "+16025550100");
  assert.equal(toPhone("1 602 555 0100"), "+16025550100");
  assert.equal(toPhone("+44 20 7946 0958"), "+442079460958");
  assert.equal(toPhone("555-0100"), null); // too short
  assert.equal(toPhone("102 555 0100"), null); // US area codes don't start with 0 or 1
  assert.equal(toPhone("jeremy"), null);
});

test("a pasted list: each number once, and what couldn't be read", () => {
  const r = phonesIn("(602) 555-0100, 480-999-9906\n+16025550100; nope");
  assert.deepEqual(r.ok, ["+16025550100", "+14809999906"]);
  assert.deepEqual(r.bad, ["nope"]);
  assert.deepEqual(phonesIn("602 555 0100").ok, ["+16025550100"]); // single spaces stay inside one number
});

test("pretty US numbers", () => {
  assert.equal(prettyPhone("+16232739220"), "(623) 273-9220");
  assert.equal(prettyPhone("+442079460958"), "+442079460958");
});

test("the invitation names the host, the meeting, when, the link and STOP", () => {
  const later = inviteText({ host: "Jeremy Waters", title: "Weekly sync", url: "https://redial.si/m/abc?p=1&k=2", when: "Fri, Dec 18, 9:00 AM MST" });
  assert.equal(later, "Jeremy Waters invited you to a video call: Weekly sync, Fri, Dec 18, 9:00 AM MST. Join from your phone or computer, no app needed: https://redial.si/m/abc?p=1&k=2 Reply STOP to opt out.");
  const now = inviteText({ host: "Jeremy", title: "Video call", url: "https://redial.si/m/x" });
  assert.equal(now, "Jeremy invited you to join a video call now. Join from your phone or computer, no app needed: https://redial.si/m/x Reply STOP to opt out.");
  assert.ok(later.length <= 320);
});
