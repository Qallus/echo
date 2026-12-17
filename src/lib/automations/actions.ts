"use server";

import { revalidatePath } from "next/cache";
import { automationsAccess } from "./data";
import { createClient } from "@/lib/supabase/server";
import { STARTERS, starter, type StarterId } from "./build";
import { automationSchema } from "./schema";
import { BLOCKS } from "./blocks";
import { publishCallAutomation, publishProblem, republishCallTree, syncCallTree, testAs } from "./ops";
import { callKind } from "./call-blocks";
import { voiceToken } from "@/lib/comms/twilio";
import { makeTestTicket } from "@/lib/flows/test-call";
import { memberIdentity } from "@/lib/redial/live";
import { automationInsights, automationPeople, searchContacts, type AutomationInsights, type ContactHit, type EnrolledPerson } from "./data";
import type { TestLine } from "./engine";
import { getUser } from "@/lib/data";

// Automations edits, as the signed-in person (RLS decides who can edit).

type R<T = object> = T & { error?: string };

const isPhone = (draft: unknown) => {
  const p = automationSchema.safeParse(draft);
  return p.success && callKind(p.data.nodes) !== null;
};

/** Redial staff turned it off for review (automation_admin_disable): say so instead of a generic error. */
const turnedOff = (e: { message?: string } | null) => (e?.message?.startsWith("Redial turned this automation off") ? e.message : null);

export async function createAutomation(name: string, from: StarterId = "blank"): Promise<R<{ id?: string }>> {
  const { workspaceId, base } = await automationsAccess();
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
  revalidatePath(base);
  return { id };
}

/** A copy of an automation (its draft), as a new draft. */
export async function duplicateAutomation(id: string): Promise<R<{ id?: string }>> {
  const { workspaceId, base } = await automationsAccess();
  const supabase = await createClient();
  const { data: a } = await supabase.from("automations").select("name, draft").eq("id", id).maybeSingle();
  if (!a) return { error: "That automation is gone, or you no longer have access." };
  const name = `${a.name} (copy)`.slice(0, 80);
  const copy = crypto.randomUUID();
  const { error } = await supabase.from("automations").insert({ id: copy, workspace_id: workspaceId, name, draft: { ...(a.draft as object), name } });
  if (error) return { error: "Couldn't copy the automation." };
  revalidatePath(base);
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
  const { base } = await automationsAccess();
  const supabase = await createClient();
  const { data: a } = await supabase.from("automations").select("draft, workspace_id").eq("id", id).maybeSingle();
  if (!a) return { error: "This automation was deleted, or you no longer have access." };
  const problem = publishProblem(a.draft, a.workspace_id);
  if (problem) return { error: problem };
  if (isPhone(a.draft)) {
    const user = await getUser();
    if (!user) return { error: "Sign in again." };
    const r = await publishCallAutomation(supabase, user.id, id, note);
    revalidatePath(`${base}/${id}`);
    revalidatePath(base);
    return r;
  }
  const { data: version, error } = await supabase.rpc("automation_publish", { p_automation: id, p_note: note.trim().slice(0, 300) });
  if (error) return { error: turnedOff(error) ?? "Couldn't publish." };
  revalidatePath(`${base}/${id}`);
  revalidatePath(base);
  return { version: version as number };
}

export async function setAutomationStatus(id: string, status: "live" | "paused"): Promise<R<{ ok?: string }>> {
  const { base } = await automationsAccess();
  const supabase = await createClient();
  const { data: cur } = await supabase.from("automations").select("draft").eq("id", id).maybeSingle();
  const phone = Boolean(cur && isPhone(cur.draft));
  const { data, error } = await supabase.from("automations").update({ status }).eq("id", id).select("id").maybeSingle();
  if (error || !data) return { error: turnedOff(error) ?? (status === "live" ? "Publish it first." : "Couldn't pause it.") };
  revalidatePath(`${base}/${id}`);
  revalidatePath(base);
  if (phone) return { ok: status === "live" ? "Answering again on its lines and AI Voice Agents." : "Paused. Its lines answer with their usual screening and AI Voice Agents using it stop calling until you resume. Calls already going finish." };
  return { ok: status === "live" ? "Running again." : "Paused. Nobody new enters, and nobody moves on until you resume." };
}

export async function rollbackAutomation(id: string, version: number): Promise<R<{ ok?: string }>> {
  const { base } = await automationsAccess();
  const supabase = await createClient();
  const { data: cur } = await supabase.from("automations").select("draft, status, owner_id").eq("id", id).maybeSingle();
  // A phone call automation's call tree is published again from that version, for the same lines.
  const maker = cur && isPhone(cur.draft) ? await getUser() : null;
  if (cur && isPhone(cur.draft)) {
    if (!maker) return { error: "Sign in again." };
    if (cur.owner_id !== maker.id) return { error: "Only the automation's maker can roll back a phone call automation: it runs as their call tree." };
    if (cur.status === "paused") return { error: "Resume it first, or publish: a paused phone call automation stays off its lines." };
  }
  const { error } = await supabase.rpc("automation_rollback", { p_automation: id, p_version: version });
  if (error) return { error: turnedOff(error) ?? "Couldn't roll back." };
  if (maker) {
    const tree = await republishCallTree(supabase, maker.id, id, `Rolled back to version ${version}`);
    revalidatePath(`${base}/${id}`);
    if (tree.error && !tree.version) return { error: `The automation is back to version ${version}, but its call tree couldn't be published: ${tree.error}` };
  }
  revalidatePath(`${base}/${id}`);
  return { ok: `Version ${version} is live again, and the draft matches it.` };
}

export async function deleteAutomation(id: string): Promise<R<{ ok?: string }>> {
  const { base } = await automationsAccess();
  const supabase = await createClient();
  const { data, error } = await supabase.from("automations").delete().eq("id", id).select("id");
  if (error || !data?.length) return { error: "Only its maker or a workspace owner can delete it." };
  revalidatePath(base);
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

/** Insights for the editor's Insights sheet: the last 7, 30 or 90 days. */
export async function loadInsights(id: string, days: number): Promise<R<{ insights?: AutomationInsights }>> {
  await automationsAccess();
  const span = [7, 30, 90].includes(days) ? days : 30;
  const insights = await automationInsights(id, span);
  return insights ? { insights } : { error: "Couldn't load Insights. This automation may have been deleted." };
}

export async function findContacts(id: string, q: string): Promise<R<{ hits?: ContactHit[] }>> {
  await automationsAccess();
  const a = await workspaceOf(id);
  if (!a) return { error: "This automation was deleted, or you no longer have access." };
  return { hits: await searchContacts(a.workspace_id, q) };
}

export async function addPeople(id: string, contactIds: string[]): Promise<R<{ added?: number }>> {
  const { base } = await automationsAccess();
  const ids = [...new Set(contactIds)].slice(0, 500);
  if (!ids.length) return { error: "Choose at least one person." };
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("automation_enroll", { p_automation: id, p_contacts: ids });
  if (error) return { error: error.code === "22023" || error.code === "42501" ? error.message : "Couldn't add them." };
  revalidatePath(`${base}/${id}`);
  return { added: (data as number) ?? 0 };
}

export async function removePerson(id: string, enrollmentId: string): Promise<R<{ ok?: true }>> {
  const { base } = await automationsAccess();
  const supabase = await createClient();
  const { error } = await supabase.rpc("automation_exit", { p_enrollment: enrollmentId });
  if (error) return { error: error.code === "42501" ? error.message : "Couldn't remove them." };
  revalidatePath(`${base}/${id}`);
  return { ok: true };
}

/**
 * Run the draft on screen once, right now, as you: waits are skipped,
 * emails and texts come only to you, and CRM changes are described, not made.
 */
export async function testAutomation(id: string, draft: unknown, contactId: string | null): Promise<R<{ lines?: TestLine[] }>> {
  await automationsAccess();
  const user = await getUser();
  if (!user) return { error: "Sign in again." };
  return testAs(await createClient(), { id: user.id, email: user.email ?? null }, id, draft, contactId);
}

/** Approve or decline a waiting Approval (or an AI-written message, maybe edited first). */
export async function decideApproval(id: string, approve: boolean, body?: string, subject?: string): Promise<R<{ ok?: string }>> {
  const { base } = await automationsAccess();
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("automation_decide", { p_id: id, p_approve: approve, p_body: body ?? null, p_subject: subject ?? null });
  if (error) return { error: error.message };
  const msg: Record<string, string> = {
    approved: "Approved. It carries on in a moment.", declined: "Declined.", expired: "Too late: this one timed out.",
    missing: "That approval is gone.", not_allowed: "Only the person asked, or someone who can edit automations, can decide this.",
  };
  revalidatePath(base);
  return data === "approved" || data === "declined" ? { ok: msg[data] } : { error: msg[String(data)] ?? "Couldn't save that." };
}

// ---- Phone call automations (step 8a) ----

/** A browser test call of a phone call automation's saved draft (through its linked call tree). */
export async function phoneTestCall(id: string): Promise<R<{ token?: string; ticket?: string; flowId?: string }>> {
  await automationsAccess();
  const user = await getUser();
  if (!user) return { error: "Sign in again." };
  const supabase = await createClient();
  const sync = await syncCallTree(supabase, user.id, id);
  if (!sync.flowId) return { error: sync.error };
  const [token, ticket] = await Promise.all([voiceToken(memberIdentity(user.id), { incoming: false }), makeTestTicket(sync.flowId)]);
  if (!token || !ticket) return { error: "Test calls need the browser phone set up (Twilio API key and TwiML App in Admin → Settings → Integrations)." };
  return { token, ticket, flowId: sync.flowId };
}
