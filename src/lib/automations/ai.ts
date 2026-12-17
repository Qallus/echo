"use server";

import { createClient } from "@/lib/supabase/server";
import { automationsAccess } from "./data";
import { buildWithAi, type AiBuild } from "./ops";

// Build with AI: a plain-English request becomes an automation (or a change
// to one). The model writes JSON; it's checked with the builder's own schema
// and checks, laid out, and shown as a preview before anything is applied.
// The work itself is in ops.ts (shared with the Redial connector).

export type AiResult = AiBuild;

export async function buildAutomationWithAi(request: string, current: unknown): Promise<AiResult> {
  const { workspaceId } = await automationsAccess();
  return buildWithAi(await createClient(), request, current, undefined, workspaceId ? "workspace" : "staff");
}
