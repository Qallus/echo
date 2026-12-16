import { test } from "node:test";
import assert from "node:assert/strict";
import { emptyVars } from "./eval.ts";
import { aiTexts, aiTextsFrom, textInstructions, textTool } from "./ai-text.ts";

const vars = () => emptyVars({ from: "+16232739220", callerName: "", to: "+14809999906" }, { name: "Main", number: "+14809999906" });

test("the block's texts are filled in, numbered and survive the run's vars", () => {
  const raw = [
    { label: "Sign-up link", body: "Sign up free at https://redial.si. Call us at {{line.number}}. Reply STOP to opt out." },
    { label: "", body: "no name: dropped" },
    { label: "Empty", body: "  " },
    { label: "Address", body: "We're at 1 Main St." },
  ];
  const texts = aiTextsFrom(raw, vars());
  assert.deepEqual(texts.map((t) => [t.id, t.label]), [["t0", "Sign-up link"], ["t3", "Address"]]);
  assert.match(texts[0].body, /Call us at \+14809999906\./);
  assert.deepEqual(aiTexts({ ai_texts: JSON.stringify(texts) }), texts);
  assert.deepEqual(aiTexts({ ai_texts: "nope" }), []);
  assert.deepEqual(aiTexts({}), []);
});

test("the AI picks a text by id and is told it can't write its own", () => {
  const texts = aiTextsFrom([{ label: "Sign-up link", body: "https://redial.si" }], vars());
  assert.deepEqual(textTool(texts).parameters.properties.which.enum, ["t0"]);
  const note = textInstructions(texts);
  assert.match(note, /t0: Sign-up link/);
  assert.match(note, /can't change what a text says/);
  assert.doesNotMatch(note, /redial\.si/, "the AI sees the name, not the words");
});
