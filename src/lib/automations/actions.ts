"use server";

import { revalidatePath } from "next/cache";
import { automationsAccess } from "./data";
import { createClient } from "@/lib/supabase/server";
import { STARTERS, starter, type StarterId } from "./build";
import { automationSchema, canPublish, validateAutomation } from "./schema";

// Automations edits, as the signed-in person (RLS decides who can edit).

type R<T = object> = T & { error?: string };

export async function createAutomation(name: string, from: StarterId = "blank"): Promise<R<{ id?: string }>> {
  const { workspaceId } = await automationsAccess();
  const clean = name.trim().slice(0, 80);
  if (!clean) return { error: "Give the automation a name." };
  if (!STARTERS.some((s) => s.id === from)) return { error: "Pick a starting point." };
  const supabase = await createClient();
  // The id is made here: reading the new row back would go through the select policy.
  const id = crypto.randomUUID();
  const { error } = await supabase.from("automations").insert({ id, workspace_id: workspaceId, name: clean, draft: starter(from, clean) });
  if (error) {
    console.error("[automations] create", error.message);
    return { error: "Couldn't create the automation." };
  }
  revalidatePath("/automations");
  return { id };
}

/** A copy of an automation (its draft), as a new draft. */
export async function duplicateAutomation(id: string): Promise<R<{ id?: string }>> {
  const { workspaceId } = await automationsAccess();
  const supabase = await createClient();
  const { data: a } = await supabase.from("automations").select("name, draft").eq("id", id).maybeSingle();
  if (!a) return { error: "That automation is gone, or you no longer have access." };
  const name = `${a.name} (copy)`.slice(0, 80);
  const copy = crypto.randomUUID();
  const { error } = await supabase.from("automations").insert({ id: copy, workspace_id: workspaceId, name, draft: { ...(a.draft as object), name } });
  if (error) return { error: "Couldn't copy the automation." };
  revalidatePath("/automations");
  return { id: copy };
}

// Saves the draft only if nobody else saved since `rev`. Drafts may have
// warnings and errors; they're checked when it's published.
export async function saveAutomationDraft(id: string, draft: unknown, rev: number): Promise<R<{ rev?: number; conflict?: boolean }>> {
  await automationsAccess();
  const parsed = automationSchema.safeParse(draft);
  if (!parsed.success) return { error: "That automation isn't in the right format." };
  const supabase = await createClient();
  const { data, error } = await supabase.from("automations")
    .update({ draft: parsed.data, name: parsed.data.name }).eq("id", id).eq("draft_rev", rev).select("draft_rev").maybeSingle();
  if (error) return { error: "Couldn't save the automation." };
  if (!data) {
    const { data: still } = await supabase.from("automations").select("id").eq("id", id).maybeSingle();
    return still ? { conflict: true } : { error: "This automation was deleted, or you no longer have access." };
  }
  return { rev: data.draft_rev };
}

export async function publishAutomation(id: string, note: string): Promise<R<{ version?: number }>> {
  await automationsAccess();
  const supabase = await createClient();
  const { data: a } = await supabase.from("automations").select("draft, workspace_id").eq("id", id).maybeSingle();
  if (!a) return { error: "This automation was deleted, or you no longer have access." };
  const { issues } = validateAutomation(a.draft, a.workspace_id ? "workspace" : "staff");
  if (!canPublish(issues)) return { error: `Fix ${issues.filter((i) => i.level === "error").length} problem(s) first (see Issues).` };
  const { data: version, error } = await supabase.rpc("automation_publish", { p_automation: id, p_note: note.trim().slice(0, 300) });
  if (error) return { error: "Couldn't publish." };
  revalidatePath(`/automations/${id}`);
  revalidatePath("/automations");
  return { version: version as number };
}

export async function setAutomationStatus(id: string, status: "live" | "paused"): Promise<R<{ ok?: string }>> {
  await automationsAccess();
  const supabase = await createClient();
  const { data, error } = await supabase.from("automations").update({ status }).eq("id", id).select("id").maybeSingle();
  if (error || !data) return { error: status === "live" ? "Publish it first." : "Couldn't pause it." };
  revalidatePath(`/automations/${id}`);
  revalidatePath("/automations");
  return { ok: status === "live" ? "Running again." : "Paused. Nobody new enters, and nobody moves on until you resume." };
}

export async function rollbackAutomation(id: string, version: number): Promise<R<{ ok?: string }>> {
  await automationsAccess();
  const supabase = await createClient();
  const { error } = await supabase.rpc("automation_rollback", { p_automation: id, p_version: version });
  if (error) return { error: "Couldn't roll back." };
  revalidatePath(`/automations/${id}`);
  return { ok: `Version ${version} is live again, and the draft matches it.` };
}

export async function deleteAutomation(id: string): Promise<R<{ ok?: string }>> {
  await automationsAccess();
  const supabase = await createClient();
  const { data, error } = await supabase.from("automations").delete().eq("id", id).select("id");
  if (error || !data?.length) return { error: "Only its maker or a workspace owner can delete it." };
  revalidatePath("/automations");
  return { ok: "Deleted." };
}
