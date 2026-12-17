import { test } from "node:test";
import assert from "node:assert/strict";
import { outboundStarter, sampleFlow, starterFlow } from "../flows/blocks.ts";
import { validateFlow } from "../flows/schema.ts";
import { BLOCKS } from "./blocks.ts";
import { callKind, callOutLabel, flowTypeOf, fromFlow, toFlow } from "./call-blocks.ts";
import { automationSchema, outputsOf, validateAutomation } from "./schema.ts";

// Phone call automations (step 8a): Call Tree flows in the automations builder.
// Run with: npm test

test("every Call Tree block is a phone call block, and maps back", () => {
  for (const f of ["trigger.call", "trigger.outbound", "say", "gather", "ai", "ai_book", "disclosure", "connect"] as const) {
    const t = f === "trigger.call" ? "trigger.incoming_call" : f === "trigger.outbound" ? "trigger.outbound_answered" : `call.${f}`;
    assert.ok(t in BLOCKS, t);
    assert.equal(flowTypeOf(t), f);
  }
  assert.equal(flowTypeOf("send_sms"), null);
  assert.equal(flowTypeOf("call.trigger.call"), null);
});

test("a Call Tree flow survives the trip through Automations unchanged", () => {
  for (const flow of [sampleFlow("Acme"), starterFlow("Acme"), outboundStarter("Acme", "reminder")]) {
    const a = automationSchema.parse(fromFlow(flow));
    const back = validateFlow(toFlow(a));
    assert.ok(back.flow, flow.name);
    assert.deepEqual(back.flow!.nodes, flow.nodes);
    assert.equal(back.flow!.start, flow.start);
    assert.deepEqual(back.flow!.settings, flow.settings);
  }
});

test("phone call automations are checked by Call Tree's rules", () => {
  const sample = automationSchema.parse(fromFlow(sampleFlow("Acme")));
  assert.equal(callKind(sample.nodes), "inbound");
  const { issues } = validateAutomation(sample);
  // Sales and Support in the sample still need someone to ring: errors worded for Automations.
  assert.ok(issues.some((i) => i.level === "error" && /Choose who to ring/.test(i.message)));
  assert.ok(!issues.some((i) => /call tree/.test(i.message)));
  const out = automationSchema.parse(fromFlow(outboundStarter("Acme", "reminder")));
  assert.equal(callKind(out.nodes), "outbound");
});

test("phone call blocks and other blocks don't mix", () => {
  const a = automationSchema.parse(fromFlow(starterFlow("Acme")));
  const mixed = { ...a, nodes: [...a.nodes, { id: "text", type: "send_sms" as const, label: "", pos: [0, 0] as [number, number], config: {}, next: {} }] };
  assert.ok(validateAutomation(mixed).issues.some((i) => i.node === "text" && /can't be used in a phone call automation/.test(i.message)));
  const plain = {
    ...a, nodes: [
      { id: "t", type: "trigger.manual" as const, label: "", pos: [0, 0] as [number, number], config: {}, next: { next: "s" } },
      { id: "s", type: "call.say" as const, label: "", pos: [0, 0] as [number, number], config: { prompt: { text: "Hi" }, loop: 1 }, next: {} },
    ],
  };
  assert.ok(validateAutomation(plain).issues.some((i) => i.node === "s" && /only works in a phone call automation/.test(i.message)));
  assert.ok(validateAutomation(a, "staff").issues.some((i) => /aren't available in Admin/.test(i.message)));
});

test("menu options become outputs with readable names", () => {
  const n = { type: "call.gather", config: { options: [{ out: "sales", key: "1", speech: ["sales"] }, { out: "support", key: "2" }] } };
  assert.deepEqual(outputsOf(n as never), ["sales", "support", "noInput", "noMatch"]);
  assert.equal(callOutLabel(n, "sales"), `Press 1 or "sales"`);
  assert.equal(callOutLabel(n, "noInput"), "No input");
});
