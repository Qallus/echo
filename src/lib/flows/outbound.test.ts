import { test } from "node:test";
import assert from "node:assert/strict";
import { validateFlow, flowKind } from "./schema.ts";
import { outboundStarter, starterFlow, sampleFlow } from "./blocks.ts";

const JOBS = ["follow_up", "reminder", "check_in", "re_engage"] as const;

test("every outbound starter tree is valid with no warnings", () => {
  for (const job of JOBS) {
    const { flow, issues } = validateFlow(outboundStarter("Acme", job));
    assert.ok(flow, job);
    assert.deepEqual(issues, [], job);
    assert.equal(flowKind(flow!), "outbound");
  }
});

test("inbound starters stay inbound and raise no kind errors", () => {
  const { flow, issues } = validateFlow(starterFlow("Acme"));
  assert.deepEqual(issues, []);
  assert.equal(flowKind(flow!), "inbound");
  // The sample only lacks people to ring (Sales, Support), set by the user.
  const sample = validateFlow(sampleFlow("Acme"));
  assert.equal(flowKind(sample.flow!), "inbound");
  assert.ok(sample.issues.every((i) => /Choose who to ring/.test(i.message)));
});

test("the disclosure must say AI and offer an opt-out", () => {
  const f = outboundStarter("Acme", "follow_up");
  f.nodes.find((n) => n.id === "disclosure")!.config = { text: "Hi, this is Ara calling for Acme." };
  const msgs = validateFlow(f).issues.map((i) => i.message).join(" | ");
  assert.match(msgs, /AI assistant/);
  assert.match(msgs, /stop these calls/);
});

test("answered must go straight to the disclosure", () => {
  const f = outboundStarter("Acme", "check_in");
  f.nodes.find((n) => n.id === "answered")!.next.answered = "assistant";
  assert.ok(validateFlow(f).issues.some((i) => /disclosure must come first/.test(i.message)));
});

test("inbound-only blocks are refused in outbound trees and vice versa", () => {
  const out = outboundStarter("Acme", "check_in");
  out.nodes.push({ id: "vm", type: "voicemail", label: "", pos: [0, 0], config: {}, next: {} });
  assert.ok(validateFlow(out).issues.some((i) => i.node === "vm" && /can't be used in an outbound/.test(i.message)));

  const inb = starterFlow("Acme");
  inb.nodes.push({ id: "o", type: "outcome", label: "", pos: [0, 0], config: { outcome: "booked" }, next: {} });
  assert.ok(validateFlow(inb).issues.some((i) => i.node === "o" && /can't be used in an inbound/.test(i.message)));
});

test("a voicemail left by the AI must say it's an AI", () => {
  const f = outboundStarter("Acme", "reminder");
  f.nodes.find((n) => n.id === "leave_voicemail")!.config = { text: "Call us back." };
  assert.ok(validateFlow(f).issues.some((i) => /from an AI assistant/.test(i.message)));
});
