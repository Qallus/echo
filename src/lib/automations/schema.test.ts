import { test } from "node:test";
import assert from "node:assert/strict";
import { BLOCKS, BLOCK_TYPES, notRunning } from "./blocks.ts";
import { newBlock, starter, STARTERS } from "./build.ts";
import { canPublish, configSchema, defaultConfig, outputsOf, validateAutomation, type Automation } from "./schema.ts";

// Run with: npm test

const auto = (nodes: Automation["nodes"]): Automation => ({ schema: 1, name: "Test", settings: { description: "", timezone: "America/Phoenix", quietFrom: "21:00", quietTo: "08:00", reentry: "once", reentryDays: 30, dailyCap: 3, fromName: "" }, nodes });
const block = (id: string, type: keyof typeof BLOCKS, config: Record<string, unknown> = {}, next: Record<string, string> = {}) =>
  ({ id, type, label: "", pos: [0, 0] as [number, number], config: { ...defaultConfig(type), ...config }, next });

test("every block's defaults pass its own settings check, except fields people must fill in", () => {
  for (const t of BLOCK_TYPES) {
    // Phone call blocks use Call Tree's defaults (some, like who Connect rings, are left for people to choose).
    if (BLOCKS[t].callForm) continue;
    const r = configSchema(t).safeParse(defaultConfig(t));
    const required = BLOCKS[t].fields.some((f) => (f.kind === "pick" || f.kind === "text") && "required" in f && f.required && !("default" in f && f.default));
    if (!required) assert.ok(r.success, `${t}: ${r.success ? "" : r.error.issues[0]?.message}`);
  }
});

test("every starter is valid and publishable once its pickers are filled", () => {
  for (const s of STARTERS) {
    const a = starter(s.id, s.title);
    const { automation, issues } = validateAutomation(a);
    assert.ok(automation, s.id);
    const errors = issues.filter((i) => i.level === "error" && !/Choose|choose/.test(i.message));
    assert.deepEqual(errors, [], s.id);
  }
});

test("an automation needs a trigger, and nothing connects into one", () => {
  const none = validateAutomation(auto([block("w", "wait")]));
  assert.ok(none.issues.some((i) => /Add a trigger/.test(i.message)));
  const into = validateAutomation(auto([block("t", "trigger.manual", {}, { next: "w" }), block("w", "wait", {}, { next: "t" })]));
  assert.ok(into.issues.some((i) => /into a trigger/.test(i.message)));
});

test("split, A/B and AI paths become outputs", () => {
  const split = block("s", "split", { rules: [{ out: "vip", label: "VIP", field: "contact.tags", name: "", op: "contains", value: "vip" }] });
  assert.deepEqual(outputsOf(split), ["vip", "else"]);
  const ab = block("ab", "ab");
  assert.deepEqual(outputsOf(ab), ["a", "b"]);
  const bad = validateAutomation(auto([block("t", "trigger.manual", {}, { next: "ab" }), block("ab", "ab", { branches: [{ out: "a", label: "A", percent: 60 }, { out: "b", label: "B", percent: 60 }] })]));
  assert.ok(bad.issues.some((i) => /120%/.test(i.message)));
});

test("loops need a wait in them", () => {
  const spin = validateAutomation(auto([block("t", "trigger.manual", {}, { next: "a" }), block("a", "tag", {}, { next: "b" }), block("b", "add_note", { text: "x" }, { next: "a" })]));
  assert.ok(spin.issues.some((i) => /loop without a Wait/.test(i.message)));
  const ok = validateAutomation(auto([block("t", "trigger.manual", {}, { next: "a" }), block("a", "tag", {}, { next: "w" }), block("w", "wait", {}, { next: "a" })]));
  assert.ok(!ok.issues.some((i) => /loop/.test(i.message)));
});

test("staff-only triggers are refused in a workspace", () => {
  const a = auto([block("t", "trigger.signup", {}, { next: "e" }), block("e", "end")]);
  assert.ok(!canPublish(validateAutomation(a, "workspace").issues));
  assert.ok(canPublish(validateAutomation(a, "staff").issues));
});

test("staff automations can't use line, AI Voice Agent or calendar blocks yet", () => {
  const a = auto([block("t", "trigger.manual", {}, { next: "c" }), block("c", "create_event", { title: "Call back" }, { next: "e" }), block("e", "end")]);
  assert.ok(canPublish(validateAutomation(a, "workspace").issues));
  assert.ok(validateAutomation(a, "staff").issues.some((i) => i.node === "c" && /Admin automations/.test(i.message)));
});

test("send email needs a template or written words", () => {
  const empty = validateAutomation(auto([block("t", "trigger.manual", {}, { next: "m" }), block("m", "send_email")]));
  assert.ok(empty.issues.some((i) => /choose a template/.test(i.message)));
  const written = validateAutomation(auto([block("t", "trigger.manual", {}, { next: "m" }), block("m", "send_email", { subject: "Hi", body: "Hello" })]));
  assert.ok(canPublish(written.issues));
});

test("new block ids don't clash", () => {
  const a = newBlock("send_sms", []);
  const b = newBlock("send_sms", [a.id]);
  assert.notEqual(a.id, b.id);
  assert.match(newBlock("trigger.lead_created", []).id, /^lead_created_1$/);
});

test("settings left out read as plain fill-in messages, and bad links are still caught", () => {
  const sms = { id: "s", type: "send_sms" as const, label: "", pos: [0, 0] as [number, number], config: {}, next: { sent: "zzz" } };
  const { issues } = validateAutomation(auto([block("t", "trigger.manual", {}, { next: "s" }), sms]));
  assert.ok(issues.some((i) => /Choose from line/.test(i.message)), JSON.stringify(issues));
  assert.ok(!issues.some((i) => /expected string/.test(i.message)), JSON.stringify(issues));
  assert.ok(issues.some((i) => /doesn't exist/.test(i.message)), JSON.stringify(issues));
});

test("blocks and settings from later steps aren't running yet", () => {
  assert.equal(notRunning({ type: "wait_for", config: { event: "reply_text" } }), null);
  assert.equal(notRunning({ type: "wait_for", config: { event: "booking" } }), null);
  assert.equal(notRunning({ type: "wait_for", config: { event: "reply_email" } }), "Wait for an email reply");
  assert.equal(notRunning({ type: "wait_until", config: { mode: "time" } }), null);
  assert.equal(notRunning({ type: "wait_until", config: { mode: "before_booking" } }), "Wait until around a booking");
  assert.equal(notRunning({ type: "ab", config: {} }), null);
  assert.equal(notRunning({ type: "ai_call", config: {} }), null);
  assert.equal(notRunning({ type: "call_bridge", config: {} }), null);
  assert.equal(notRunning({ type: "send_to_tree", config: {} }), null);
  assert.equal(notRunning({ type: "booking_link", config: {} }), BLOCKS.booking_link.label);
});
