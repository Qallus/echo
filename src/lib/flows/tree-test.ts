import { isUuid } from "@/lib/data";

// A studio test call reaching an AI step talks with the real assistant
// (Plan: complex AI agents, step 6). The browser's call streams to the voice
// gateway under the id "treetest_<run id>": the session webhook builds that
// step from the test run, the result webhook stores the AI's choice on the
// run (vars.flow.ai_result), and the call tree's step webhook carries on.
// Nothing is saved to the line's calls or calendar.
export const TREE_TEST_PREFIX = "treetest_";
export const TREE_TEST_SECONDS = 180;
export const treeTestCallId = (runId: string) => `${TREE_TEST_PREFIX}${runId}`;
export const treeTestRunId = (callId: string) => {
  const id = callId.startsWith(TREE_TEST_PREFIX) ? callId.slice(TREE_TEST_PREFIX.length) : "";
  return isUuid(id) ? id : null;
};

// The details an AI step reported: lowercase keys, short plain text.
export function cleanCollected(raw: unknown): Record<string, string> | null {
  if (!raw || typeof raw !== "object") return null;
  const entries = Object.entries(raw).filter(([k, v]) => /^[a-z][a-z0-9_]{0,39}$/.test(k) && typeof v === "string" && v.trim()).slice(0, 12);
  return entries.length ? Object.fromEntries(entries.map(([k, v]) => [k, (v as string).trim().slice(0, 500)])) : null;
}
export const isRoute = (v: unknown): v is string => typeof v === "string" && /^[a-zA-Z][a-zA-Z0-9_]{0,39}$/.test(v);
