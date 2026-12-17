import "server-only";
import { notFound } from "next/navigation";
import { isStaff } from "@/lib/billing/features";
import { crmScope } from "@/lib/crm/scope";
import { STAGE_ORDER, STAGES } from "@/lib/crm/deals";
import { getUser, listMembers, listWorkspaces, requireUser } from "@/lib/data";
import { myLines } from "@/lib/redial/data";
import { createClient } from "@/lib/supabase/server";
import { BLOCKS, type Source } from "./blocks";

// Automations reads, as the signed-in person (RLS: members of the workspace;
// staff for staff automations). While Jeremy checks the builder it's staff
// only (automationsAccess); the workspace is the one picked for the CRM.

export type Option = { value: string; label: string };
export type Choices = Record<Source, Option[]>;

export type AutomationSummary = {
  id: string; name: string; description: string; status: "draft" | "live" | "paused"; mine: boolean;
  updatedAt: string; publishedVersion: number | null; blocks: number; triggers: string[]; channels: string[];
};
export type AutomationVersion = { version: number; note: string | null; publishedAt: string; current: boolean };
export type AutomationDraft = {
  id: string; name: string; draft: unknown; rev: number; updatedAt: string; status: "draft" | "live" | "paused";
  publishedVersion: number | null; published: unknown; versions: AutomationVersion[]; mine: boolean;
  workspace: { id: string | null; name: string };
};

/** The preview is for Redial staff until Jeremy opens it up. Returns the workspace in use. */
export async function automationsAccess(): Promise<{ workspaceId: string; workspaceName: string }> {
  await requireUser();
  const supabase = await createClient();
  if (!(await isStaff(supabase))) notFound();
  const scope = await crmScope();
  if (scope.staff) notFound();
  const ws = (await listWorkspaces()).find((w) => w.id === scope.workspaceId);
  return { workspaceId: scope.workspaceId, workspaceName: ws?.name ?? "Workspace" };
}

type Doc = { settings?: { description?: string }; nodes?: { type?: string }[] };
const CHANNEL_OF: Record<string, string> = { send_email: "Email", email_team: "Email", send_sms: "SMS", sms_team: "SMS", booking_link: "SMS", ai_call: "Voice", call_bridge: "Voice", send_to_tree: "Voice", video_meeting: "Video", ai_write: "AI", ai_classify: "AI", ai_summarize: "AI" };

export async function myAutomations(workspaceId: string): Promise<AutomationSummary[]> {
  const supabase = await createClient();
  const user = await getUser();
  const { data } = await supabase.from("automations")
    .select("id, name, status, owner_id, draft, draft_updated_at, published:automation_versions!automations_published_version_fk(version)")
    .eq("workspace_id", workspaceId).order("draft_updated_at", { ascending: false }).limit(300);
  return (data ?? []).map((a) => {
    const doc = (a.draft ?? {}) as Doc;
    const types = (doc.nodes ?? []).map((n) => n.type ?? "");
    return {
      id: a.id, name: a.name, description: doc.settings?.description ?? "", status: a.status as AutomationSummary["status"], mine: a.owner_id === user?.id,
      updatedAt: a.draft_updated_at, publishedVersion: (a.published as unknown as { version: number } | null)?.version ?? null, blocks: types.length,
      triggers: types.filter((t) => t.startsWith("trigger.")).map((t) => (BLOCKS as Record<string, { label: string }>)[t]?.label ?? t),
      channels: [...new Set(types.map((t) => CHANNEL_OF[t]).filter(Boolean))],
    };
  });
}

export async function automationForEditing(id: string): Promise<AutomationDraft | null> {
  const supabase = await createClient();
  const [{ data: a }, user] = await Promise.all([
    supabase.from("automations")
      .select("id, name, workspace_id, owner_id, status, draft, draft_rev, draft_updated_at, published_version_id, published:automation_versions!automations_published_version_fk(version, definition)")
      .eq("id", id).maybeSingle(),
    getUser(),
  ]);
  if (!a) return null;
  const { data: versions } = await supabase.from("automation_versions").select("id, version, note, published_at").eq("automation_id", id).order("version", { ascending: false }).limit(50);
  const published = a.published as unknown as { version: number; definition: unknown } | null;
  const ws = a.workspace_id ? (await listWorkspaces()).find((w) => w.id === a.workspace_id) : null;
  return {
    id: a.id, name: a.name, draft: a.draft, rev: a.draft_rev, updatedAt: a.draft_updated_at, status: a.status as AutomationDraft["status"],
    publishedVersion: published?.version ?? null, published: published?.definition ?? null, mine: a.owner_id === user?.id,
    versions: (versions ?? []).map((v) => ({ version: v.version, note: v.note, publishedAt: v.published_at, current: v.id === a.published_version_id })),
    workspace: { id: a.workspace_id, name: ws?.name ?? (a.workspace_id ? "Workspace" : "Redial (staff)") },
  };
}

/** What the block pickers can choose from, in this automation's workspace. */
export async function builderChoices(workspaceId: string, selfId: string): Promise<Choices> {
  const supabase = await createClient();
  const [lines, templates, agents, trees, members, plans, autos] = await Promise.all([
    myLines().catch(() => []),
    supabase.from("workspace_email_templates").select("id, name").eq("workspace_id", workspaceId).order("name").limit(200),
    supabase.from("outbound_campaigns").select("id, name, agent_name").eq("workspace_id", workspaceId).order("name").limit(200),
    supabase.from("call_flows").select("id, name").order("name").limit(200),
    listMembers(workspaceId).catch(() => []),
    supabase.from("plans").select("id, name").eq("workspace_id", workspaceId).eq("status", "active").order("name").limit(200),
    supabase.from("automations").select("id, name").eq("workspace_id", workspaceId).neq("id", selfId).order("name").limit(200),
  ]);
  return {
    line: lines.map((l) => ({ value: l.id, label: `${l.label} · ${l.number}` })),
    emailTemplate: (templates.data ?? []).map((t) => ({ value: t.id, label: t.name })),
    agent: (agents.data ?? []).map((g) => ({ value: g.id, label: g.agent_name ? `${g.agent_name} · ${g.name}` : g.name })),
    callTree: (trees.data ?? []).map((t) => ({ value: t.id, label: t.name })),
    member: members.map((m) => ({ value: m.id, label: m.fullName || m.email })),
    stage: STAGE_ORDER.map((s) => ({ value: s, label: STAGES[s].label })),
    plan: (plans.data ?? []).map((p) => ({ value: p.id, label: p.name })),
    automation: (autos.data ?? []).map((x) => ({ value: x.id, label: x.name })),
  };
}
