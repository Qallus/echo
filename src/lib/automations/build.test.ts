import { test } from "node:test";
import assert from "node:assert/strict";
import { addBlock, connectBlocks, removeBlock, starter, updateBlock } from "./build.ts";
import { validateAutomation } from "./schema.ts";

// Block edits used by the Redial connector. Run with: npm test

const base = () => {
  const a = starter("blank", "Test");
  const t = a.nodes[0];
  return { a, t };
};

test("add a block after another one's output, keeping what came next", () => {
  const { a, t } = base();
  const one = addBlock(a, "tag", { config: { tags: ["new"] }, after: { blockId: t.id, output: "next" } });
  const two = addBlock(one.automation, "wait", { after: { blockId: t.id, output: "next" } });
  const trig = two.automation.nodes.find((n) => n.id === t.id)!;
  assert.equal(trig.next.next, two.block.id);
  assert.equal(two.block.next.next, one.block.id);
  assert.deepEqual(one.block.config.tags, ["new"]);
  assert.ok(validateAutomation(two.automation).automation);
});

test("add refuses unknown blocks and outputs", () => {
  const { a, t } = base();
  assert.throws(() => addBlock(a, "tag", { after: { blockId: "nope", output: "next" } }), /No block "nope"/);
  assert.throws(() => addBlock(a, "tag", { after: { blockId: t.id, output: "sideways" } }), /no output "sideways"/);
  assert.throws(() => addBlock(a, "trigger.tag", { after: { blockId: t.id, output: "next" } }), /into a trigger/);
});

test("update merges settings, resets with null, and drops connections to outputs that went away", () => {
  const { a, t } = base();
  const sorted = addBlock(a, "ai_classify", { after: { blockId: t.id, output: "next" } });
  const end = addBlock(sorted.automation, "end");
  const linked = connectBlocks(end.automation, sorted.block.id, "not_now", end.block.id);
  const r = updateBlock(linked, sorted.block.id, "Sort it", { intents: [{ out: "yes", label: "Yes", hint: "" }] });
  assert.equal(r.block.label, "Sort it");
  assert.deepEqual(r.block.next, {});
  const reset = updateBlock(r.automation, sorted.block.id, undefined, { intents: null });
  assert.equal((reset.block.config.intents as unknown[]).length, 2);
});

test("connect and disconnect; nothing connects into a trigger", () => {
  const { a, t } = base();
  const x = addBlock(a, "tag");
  const linked = connectBlocks(x.automation, t.id, "next", x.block.id);
  assert.equal(linked.nodes.find((n) => n.id === t.id)!.next.next, x.block.id);
  const cut = connectBlocks(linked, t.id, "next");
  assert.equal(cut.nodes.find((n) => n.id === t.id)!.next.next, undefined);
  assert.throws(() => connectBlocks(linked, x.block.id, "next", t.id), /into a trigger/);
});

test("remove a block and the connections to it", () => {
  const { a, t } = base();
  const x = addBlock(a, "tag", { after: { blockId: t.id, output: "next" } });
  const gone = removeBlock(x.automation, x.block.id);
  assert.equal(gone.nodes.length, a.nodes.length);
  assert.equal(gone.nodes.find((n) => n.id === t.id)!.next.next, undefined);
  assert.throws(() => removeBlock(starter("blank", "One"), "nope"), /No block/);
});
