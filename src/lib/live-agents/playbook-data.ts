import "server-only";
import { createClient } from "@/lib/supabase/server";
import { cleanPlaybook, EMPTY_PLAYBOOK, type Playbook } from "./playbook";

// Playbooks the signed-in person may see (RLS: the business's owners and
// admins, and Live Agents booked by it), by workspace. `ready` is false when
// they couldn't be read, so an editor never opens blank over saved work.
export async function playbooksFor(workspaces: string[]): Promise<{ ready: boolean; byWorkspace: Record<string, Playbook> }> {
  if (!workspaces.length) return { ready: true, byWorkspace: {} };
  const supabase = await createClient();
  const { data, error } = await supabase.from("live_agent_playbooks").select("workspace_id, steps, people, products").in("workspace_id", workspaces);
  const found = new Map((data ?? []).map((r) => [r.workspace_id as string, cleanPlaybook(r)]));
  return { ready: !error, byWorkspace: Object.fromEntries(workspaces.map((w) => [w, found.get(w) ?? EMPTY_PLAYBOOK])) };
}
