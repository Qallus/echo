import { test } from "node:test";
import assert from "node:assert/strict";
import { INVITE_CODE, inviteText, phonesIn, prettyPhone, toPhone } from "./text-invite.ts";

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
  const later = inviteText({ host: "Jeremy Waters", title: "Weekly sync", url: "https://redial.si/m/k7m2q9x4tp3w", when: "Fri, Dec 18, 9:00 AM MST" });
  assert.equal(later, "Jeremy Waters set up a video call with you (Weekly sync) for Fri, Dec 18, 9:00 AM MST. Your link: https://redial.si/m/k7m2q9x4tp3w Reply STOP to opt out.");
  const now = inviteText({ host: "Jeremy", title: "Video call", url: "https://redial.si/m/k7m2q9x4tp3w" });
  assert.equal(now, "Jeremy is starting a video call with you now. Your link: https://redial.si/m/k7m2q9x4tp3w Reply STOP to opt out.");
  assert.ok(INVITE_CODE.test("k7m2q9x4tp3w") && !INVITE_CODE.test("ed8-70cd-172") && !INVITE_CODE.test("k7m2q9x4tp3l"));
  assert.ok(later.length <= 320);
});
