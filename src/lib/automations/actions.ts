"use server";

import { revalidatePath } from "next/cache";
import { automationsAccess } from "./data";
import { createClient } from "@/lib/supabase/server";
import { STARTERS, starter, type StarterId } from "./build";
import { automationSchema, canPublish, validateAutomation } from "./schema";
import { BLOCKS, notRunning } from "./blocks";
import { automationPeople, searchContacts, type ContactHit, type EnrolledPerson } from "./data";
import { testRun, type TestLine } from "./engine";
import type { Person } from "./run-blocks";
import { getMyProfile, getUser } from "@/lib/data";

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
  // Blocks marked Soon would stop people mid-flow, so they can't go live yet.
  const soon = [...new Set(automationSchema.parse(a.draft).nodes.map((n) => notRunning(n)).filter((x): x is string => Boolean(x)))];
  if (soon.length) return { error: `${soon.join(", ")} ${soon.length === 1 ? "isn't" : "aren't"} running yet. Change or remove ${soon.length === 1 ? "it" : "them"} to publish.` };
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

// ---- People and Test (Step 2) ----

async function workspaceOf(id: string) {
  const supabase = await createClient();
  const { data } = await supabase.from("automations").select("workspace_id, draft").eq("id", id).maybeSingle();
  return data;
}

const nodeLabels = (draft: unknown) => {
  const parsed = automationSchema.safeParse(draft);
  return Object.fromEntries((parsed.success ? parsed.data.nodes : []).map((n) => [n.id, n.label || BLOCKS[n.type].label]));
};

export async function loadPeople(id: string): Promise<R<{ people?: EnrolledPerson[] }>> {
  await automationsAccess();
  const a = await workspaceOf(id);
  if (!a) return { error: "This automation was deleted, or you no longer have access." };
  return { people: await automationPeople(id, nodeLabels(a.draft)) };
}

export async function findContacts(id: string, q: string): Promise<R<{ hits?: ContactHit[] }>> {
  await automationsAccess();
  const a = await workspaceOf(id);
  if (!a?.workspace_id) return { error: "This automation was deleted, or you no longer have access." };
  return { hits: await searchContacts(a.workspace_id, q) };
}

export async function addPeople(id: string, contactIds: string[]): Promise<R<{ added?: number }>> {
  await automationsAccess();
  const ids = [...new Set(contactIds)].slice(0, 500);
  if (!ids.length) return { error: "Choose at least one person." };
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("automation_enroll", { p_automation: id, p_contacts: ids });
  if (error) return { error: error.code === "22023" || error.code === "42501" ? error.message : "Couldn't add them." };
  revalidatePath(`/automations/${id}`);
  return { added: (data as number) ?? 0 };
}

export async function removePerson(id: string, enrollmentId: string): Promise<R<{ ok?: true }>> {
  await automationsAccess();
  const supabase = await createClient();
  const { error } = await supabase.rpc("automation_exit", { p_enrollment: enrollmentId });
  if (error) return { error: error.code === "42501" ? error.message : "Couldn't remove them." };
  revalidatePath(`/automations/${id}`);
  return { ok: true };
}

/**
 * Run the draft on screen once, right now, as you: waits are skipped,
 * emails and texts come only to you, and CRM changes are described, not made.
 */
export async function testAutomation(id: string, draft: unknown, contactId: string | null): Promise<R<{ lines?: TestLine[] }>> {
  await automationsAccess();
  const supabase = await createClient();
  const a = await workspaceOf(id);
  if (!a) return { error: "This automation was deleted, or you no longer have access." };
  if (!a.workspace_id) return { error: "Staff automations can't be tested yet." };
  const { automation, issues } = validateAutomation(draft, "workspace");
  if (!automation || !canPublish(issues)) return { error: `Fix ${issues.filter((i) => i.level === "error").length} problem(s) first (see Issues).` };

  const [user, profile] = await Promise.all([getUser(), getMyProfile()]);
  if (!user) return { error: "Sign in again." };
  const { data: channel } = await supabase.from("notification_channels").select("address").eq("user_id", user.id).eq("kind", "sms").not("verified_at", "is", null).limit(1).maybeSingle();
  const phone = channel?.address ?? profile.phone ?? null;
  const name = profile.fullName || user.email || "You";
  const tester = { id: user.id, name, email: user.email ?? null, phone };

  let person: Person;
  let dealId: string | null = null;
  if (contactId) {
    const { data: c } = await supabase.from("crm_contacts").select("id, first_name, last_name, email, phone, company_name, tags, lead_status, role, state, source, owner_id, workspace_id")
      .eq("id", contactId).eq("workspace_id", a.workspace_id).maybeSingle();
    if (!c) return { error: "That contact isn't in this workspace." };
    person = { ...(c as Person), tags: (c.tags as string[] | null) ?? [] };
    const { data: deal } = await supabase.from("crm_deals").select("id").eq("contact_id", contactId).eq("workspace_id", a.workspace_id).order("updated_at", { ascending: false }).limit(1).maybeSingle();
    dealId = deal?.id ?? null;
  } else {
    const [first, ...rest] = name.split(" ");
    person = {
      id: "test", first_name: first, last_name: rest.join(" ") || null, email: tester.email, phone, company_name: null, tags: [],
      lead_status: null, role: "lead", state: null, source: null, owner_id: user.id, workspace_id: a.workspace_id,
    };
  }
  return { lines: await testRun(supabase, { def: automation, ws: a.workspace_id, automationId: id, tester, person, dealId }) };
}

/** Approve or decline a waiting Approval (or an AI-written message, maybe edited first). */
export async function decideApproval(id: string, approve: boolean, body?: string, subject?: string): Promise<R<{ ok?: string }>> {
  await automationsAccess();
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("automation_decide", { p_id: id, p_approve: approve, p_body: body ?? null, p_subject: subject ?? null });
  if (error) return { error: error.message };
  const msg: Record<string, string> = {
    approved: "Approved. It carries on in a moment.", declined: "Declined.", expired: "Too late: this one timed out.",
    missing: "That approval is gone.", not_allowed: "Only the person asked, or someone who can edit automations, can decide this.",
  };
  revalidatePath("/automations");
  return data === "approved" || data === "declined" ? { ok: msg[data] } : { error: msg[String(data)] ?? "Couldn't save that." };
}
