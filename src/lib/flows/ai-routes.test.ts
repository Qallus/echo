import { test } from "node:test";
import assert from "node:assert/strict";
import { aiCollect, aiRoutes, collectInstructions, collectTool, isPerson, routeInstructions, routeTool, transferInstructions, transferTool } from "./ai-routes.ts";

test("aiRoutes reads the AI block's connected paths", () => {
  assert.deepEqual(aiRoutes({ ai_routes: "intent_1|Wants a quote\nhandoff|Hand off to the next step" }), [
    { out: "intent_1", label: "Wants a quote" },
    { out: "handoff", label: "Hand off to the next step" },
  ]);
  assert.deepEqual(aiRoutes({}), []);
  assert.deepEqual(aiRoutes({ ai_routes: "" }), []);
});

test("aiRoutes keeps labels with a bar and drops bad ids", () => {
  assert.deepEqual(aiRoutes({ ai_routes: "intent_2|Sales | billing\nBad Id|x" }), [{ out: "intent_2", label: "Sales | billing" }]);
});

test("route_call only offers the connected paths", () => {
  const tool = routeTool([{ out: "intent_1", label: "Emergency" }, { out: "handoff", label: "" }]);
  assert.equal(tool.name, "route_call");
  assert.deepEqual(tool.parameters.properties.path.enum, ["intent_1", "handoff"]);
  assert.match(routeInstructions([{ out: "intent_1", label: "Emergency" }]), /intent_1: Emergency/);
});

test("aiCollect reads the fields and skips bad ones", () => {
  const fields = aiCollect({ ai_collect: JSON.stringify([{ key: "full_name", label: "Full name", required: true }, { key: "Bad", label: "x" }, { key: "unit", label: "Unit", required: false }]) });
  assert.deepEqual(fields, [{ key: "full_name", label: "Full name", required: true }, { key: "unit", label: "Unit", required: false }]);
  assert.deepEqual(aiCollect({ ai_collect: "not json" }), []);
  assert.deepEqual(aiCollect({}), []);
});

test("collect_details requires only the required fields", () => {
  const tool = collectTool([{ key: "full_name", label: "Full name", required: true }, { key: "unit", label: "Unit", required: false }]);
  assert.deepEqual(Object.keys(tool.parameters.properties), ["full_name", "unit"]);
  assert.deepEqual(tool.parameters.required, ["full_name"]);
  assert.match(collectInstructions([{ key: "unit", label: "Unit", required: false }], true), /Unit \(optional\)[\s\S]*path refused/);
  assert.doesNotMatch(collectInstructions([{ key: "unit", label: "Unit", required: true }], false), /refused/);
});

test("transfer_call offers the people and noMatch stays a route", () => {
  const all = aiRoutes({ ai_routes: "person_0|Mike, sales\nperson_1|Front desk\nnoMatch|Nobody on the list fits" });
  const people = all.filter(isPerson);
  assert.deepEqual(people.map((p) => p.out), ["person_0", "person_1"]);
  assert.deepEqual(all.filter((r) => !isPerson(r)).map((r) => r.out), ["noMatch"]);
  assert.deepEqual(transferTool(people).parameters.properties.person.enum, ["person_0", "person_1"]);
  assert.match(transferInstructions(people, true), /person_0: Mike, sales[\s\S]*path noMatch/);
  assert.match(transferInstructions(people, false), /take a message/);
});
