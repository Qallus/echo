"use server";

import { revalidatePath } from "next/cache";
import { isUuid } from "@/lib/data";
import { createClient } from "@/lib/supabase/server";
import { cleanPlaybook, type Playbook, type PlaybookPart } from "./playbook";

// Saves one part of a business's playbook. RLS allows owners and admins only.
export async function savePlaybookPart(workspaceId: string, part: PlaybookPart, items: Playbook[PlaybookPart]): Promise<{ ok?: true; error?: string }> {
  if (!isUuid(workspaceId) || !["steps", "people", "products"].includes(part)) return { error: "Choose a business first." };
  const value = { [part]: cleanPlaybook({ [part]: items })[part] };
  const supabase = await createClient();
  const { data, error } = await supabase.from("live_agent_playbooks").update(value).eq("workspace_id", workspaceId).select("workspace_id");
  const failed = error ?? (data.length ? null : (await supabase.from("live_agent_playbooks").insert({ workspace_id: workspaceId, ...value })).error);
  if (failed) {
    console.error("[playbook]", failed.message);
    return { error: failed.code === "42501" ? "Only owners and admins can change the playbook." : "Couldn't save. Please try again." };
  }
  revalidatePath("/agents/playbook");
  revalidatePath("/agent-desk");
  return { ok: true };
}
