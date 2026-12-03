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

// Who can take a transfer at each business (ids only; agents never see numbers).
export async function transferPeople(workspaces: string[]): Promise<Record<string, string[]>> {
  const supabase = await createClient();
  const all = await Promise.all(workspaces.map(async (ws) => [ws, ((await supabase.rpc("live_agent_transfer_people", { ws })).data ?? []) as string[]] as const));
  return Object.fromEntries(all);
}

// Transfer numbers, for the business's owners and admins (RLS).
export async function transferNumbers(workspaces: string[]): Promise<Record<string, Record<string, string>>> {
  const supabase = await createClient();
  const { data } = workspaces.length ? await supabase.from("live_agent_playbook_numbers").select("workspace_id, person_id, number").in("workspace_id", workspaces) : { data: [] };
  const out: Record<string, Record<string, string>> = {};
  for (const r of data ?? []) (out[r.workspace_id] ??= {})[r.person_id] = r.number;
  return out;
}
