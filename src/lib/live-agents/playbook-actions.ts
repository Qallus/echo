"use server";

import { revalidatePath } from "next/cache";
import { isUuid } from "@/lib/data";
import { twilioRequest } from "@/lib/comms/twilio";
import { toE164 } from "@/lib/notify/senders";
import { redialUrl } from "@/lib/redial/twiml";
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

// A person's transfer number ("" removes it). US and Canada only.
export async function saveTransferNumber(workspaceId: string, personId: string, raw: string): Promise<{ ok?: true; number?: string; error?: string }> {
  if (!isUuid(workspaceId) || !personId || personId.length > 40) return { error: "Choose a person first." };
  const supabase = await createClient();
  const table = supabase.from("live_agent_playbook_numbers");
  let number = "";
  if (!raw.trim()) {
    const { error } = await table.delete().eq("workspace_id", workspaceId).eq("person_id", personId);
    if (error) return { error: "Couldn't remove the number. Please try again." };
  } else {
    number = toE164(raw) ?? "";
    if (!/^\+1[2-9]\d{2}[2-9]\d{6}$/.test(number) || /^\+1(900|976)/.test(number)) return { error: "Use a US or Canada phone number." };
    const { error } = await table.upsert({ workspace_id: workspaceId, person_id: personId, number }, { onConflict: "workspace_id,person_id" });
    if (error) return { error: "Couldn't save the number. Please try again." };
  }
  revalidatePath("/agents/playbook");
  revalidatePath("/agent-desk");
  return { ok: true, number };
}

// The agent sends the caller they're talking to on to one of the business's
// people. The database checks the agent is on that call right now.
export async function transferCall(session: string, personId: string, note: string): Promise<{ ok?: true; error?: string }> {
  if (!isUuid(session)) return { error: "You're not on a call." };
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("live_agent_transfer_start", { session, person: personId, note: note.slice(0, 200) });
  if (error) return { error: error.code === "22023" ? error.message : "Couldn't transfer this call." };
  const t = (data as { transfer_id: string; call_sid: string }[] | null)?.[0];
  if (!t) return { error: "Couldn't transfer this call." };
  const r = await twilioRequest(`/Calls/${t.call_sid}.json`, { Url: redialUrl("live-agent", "", `&t=${t.transfer_id}&step=start`), Method: "POST" });
  if (!r.ok) console.error("[live agent transfer]", r.status, r.data.message);
  return r.ok ? { ok: true } : { error: "The transfer didn't start. You're still on the call." };
}
