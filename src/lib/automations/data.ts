import "server-only";
import { notFound } from "next/navigation";
import { requireStaff } from "@/lib/admin/guard";
import { isStaff } from "@/lib/billing/features";
import { phoneNumber } from "@/lib/comms/twilio";
import { crmScope } from "@/lib/crm/scope";
import { STAGE_ORDER, STAGES } from "@/lib/crm/deals";
import { getUser, listMembers, listWorkspaces, requireUser } from "@/lib/data";
import { myLines } from "@/lib/redial/data";
import { createClient } from "@/lib/supabase/server";
import { BLOCKS, type Source } from "./blocks";
import { automationsBase, inWs } from "./scope";

// Automations reads, as the signed-in person (RLS: members of the workspace;
// staff for staff automations). While Jeremy checks the builder it's staff
// only (automationsAccess); the workspace is the one picked for the CRM.

export type Option = { value: string; label: string };
export type Choices = Record<Source, Option[]>;

export type AutomationSummary = {
  id: string; name: string; description: string; status: "draft" | "live" | "paused"; mine: boolean;
  updatedAt: string; publishedVersion: number | null; blocks: number; triggers: string[]; channels: string[];
  /** Why Redial staff turned it off (it can't go live until they lift it). */
  disabledReason: string | null;
};
export type AutomationVersion = { version: number; note: string | null; publishedAt: string; current: boolean };
export type AutomationDraft = {
  id: string; name: string; draft: unknown; rev: number; updatedAt: string; status: "draft" | "live" | "paused";
  publishedVersion: number | null; published: unknown; versions: AutomationVersion[]; mine: boolean;
  workspace: { id: string | null; name: string };
  disabledReason: string | null;
  /** A phone call automation's linked call tree (what answers calls), when the signed-in person can see it. */
  callFlowId: string | null;
};

export type AutomationsScope = { workspaceId: string | null; workspaceName: string; base: string };

/**
 * Whose automations: under /admin, Redial staff's own (workspace_id null, on
 * the staff CRM, with comms permissions); elsewhere the workspace picked for
 * the CRM. The workspace side is a staff preview until Jeremy opens it up.
 */
export async function automationsAccess(): Promise<AutomationsScope> {
  const scope = await crmScope();
  if (scope.staff) {
    await requireStaff("comms.view");
    return { workspaceId: null, workspaceName: "Redial (staff)", base: automationsBase(null) };
  }
  await requireUser();
  const supabase = await createClient();
  if (!(await isStaff(supabase))) notFound();
  const ws = (await listWorkspaces()).find((w) => w.id === scope.workspaceId);
  return { workspaceId: scope.workspaceId, workspaceName: ws?.name ?? "Workspace", base: automationsBase(scope.workspaceId) };
}

type Doc = { settings?: { description?: string }; nodes?: { type?: string }[] };
const CHANNEL_OF: Record<string, string> = { send_email: "Email", email_team: "Email", send_sms: "SMS", sms_team: "SMS", booking_link: "SMS", ai_call: "Voice", call_bridge: "Voice", send_to_tree: "Voice", video_meeting: "Video", ai_write: "AI", ai_classify: "AI", ai_summarize: "AI" };

export async function myAutomations(workspaceId: string | null): Promise<AutomationSummary[]> {
  const supabase = await createClient();
  const user = await getUser();
  const { data } = await inWs(supabase.from("automations")
    .select("id, name, status, owner_id, draft, draft_updated_at, disabled_at, disabled_reason, published:automation_versions!automations_published_version_fk(version)"), workspaceId).order("draft_updated_at", { ascending: false }).limit(300);
  return (data ?? []).map((a) => {
    const doc = (a.draft ?? {}) as Doc;
    const types = (doc.nodes ?? []).map((n) => n.type ?? "");
    return {
      id: a.id, name: a.name, description: doc.settings?.description ?? "", status: a.status as AutomationSummary["status"], mine: a.owner_id === user?.id,
      updatedAt: a.draft_updated_at, publishedVersion: (a.published as unknown as { version: number } | null)?.version ?? null, blocks: types.length,
      triggers: types.filter((t) => t.startsWith("trigger.")).map((t) => (BLOCKS as Record<string, { label: string }>)[t]?.label ?? t),
      channels: [...new Set(types.map((t) => CHANNEL_OF[t]).filter(Boolean))],
      disabledReason: a.disabled_at ? a.disabled_reason ?? "No reason given" : null,
    };
  });
}

export async function automationForEditing(id: string): Promise<AutomationDraft | null> {
  const supabase = await createClient();
  const [{ data: a }, user] = await Promise.all([
    supabase.from("automations")
      .select("id, name, workspace_id, owner_id, status, draft, draft_rev, draft_updated_at, published_version_id, disabled_at, disabled_reason, published:automation_versions!automations_published_version_fk(version, definition)")
      .eq("id", id).maybeSingle(),
    getUser(),
  ]);
  if (!a) return null;
  const [{ data: versions }, { data: tree }] = await Promise.all([
    supabase.from("automation_versions").select("id, version, note, published_at").eq("automation_id", id).order("version", { ascending: false }).limit(50),
    supabase.from("call_flows").select("id").eq("automation_id", id).maybeSingle(),
  ]);
  const published = a.published as unknown as { version: number; definition: unknown } | null;
  const ws = a.workspace_id ? (await listWorkspaces()).find((w) => w.id === a.workspace_id) : null;
  return {
    id: a.id, name: a.name, draft: a.draft, rev: a.draft_rev, updatedAt: a.draft_updated_at, status: a.status as AutomationDraft["status"],
    publishedVersion: published?.version ?? null, published: published?.definition ?? null, mine: a.owner_id === user?.id,
    versions: (versions ?? []).map((v) => ({ version: v.version, note: v.note, publishedAt: v.published_at, current: v.id === a.published_version_id })),
    workspace: { id: a.workspace_id, name: ws?.name ?? (a.workspace_id ? "Workspace" : "Redial (staff)") },
    disabledReason: a.disabled_at ? a.disabled_reason ?? "No reason given" : null,
    callFlowId: tree?.id ?? null,
  };
}

/** What the block pickers can choose from in a staff automation: Redial's number, staff templates, staff, staff Plans. */
async function staffChoices(selfId: string): Promise<Choices> {
  const supabase = await createClient();
  const [number, templates, staff, plans, autos] = await Promise.all([
    phoneNumber().catch(() => null),
    supabase.from("email_templates").select("id, name").eq("status", "active").order("name").limit(300),
    supabase.rpc("crm_staff"),
    supabase.from("plans").select("id, name").is("workspace_id", null).eq("status", "active").order("name").limit(200),
    supabase.from("automations").select("id, name").is("workspace_id", null).neq("id", selfId).order("name").limit(200),
  ]);
  return {
    line: [{ value: "platform", label: `Redial's number${number ? ` · ${number}` : ""}` }],
    emailTemplate: (templates.data ?? []).map((t) => ({ value: t.id, label: t.name })),
    agent: [], callTree: [],
    member: ((staff.data ?? []) as { user_id: string; name: string }[]).map((p) => ({ value: p.user_id, label: p.name })),
    stage: STAGE_ORDER.map((s) => ({ value: s, label: STAGES[s].label })),
    plan: (plans.data ?? []).map((p) => ({ value: p.id, label: p.name })),
    automation: (autos.data ?? []).map((x) => ({ value: x.id, label: x.name })),
  };
}

/** What the block pickers can choose from, in this automation's workspace (or staff's). */
export async function builderChoices(workspaceId: string | null, selfId: string): Promise<Choices> {
  if (!workspaceId) return staffChoices(selfId);
  const supabase = await createClient();
  const me = (await getUser())?.id ?? "";
  const [lines, templates, agents, trees, members, plans, autos] = await Promise.all([
    myLines().catch(() => []),
    supabase.from("workspace_email_templates").select("id, name").eq("workspace_id", workspaceId).order("name").limit(200),
    supabase.from("outbound_campaigns").select("id, name, agent_name").eq("workspace_id", workspaceId).order("name").limit(200),
    // Trees that answer calls (only your own can answer your lines).
    supabase.from("call_flows").select("id, name").eq("owner_id", me).eq("kind", "inbound").order("name").limit(200),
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

export type PersonStep = { at: string; node: string; label: string; status: string; detail: string | null };
export type EnrolledPerson = {
  id: string; contactId: string; name: string; status: "active" | "done" | "exited" | "failed";
  node: string | null; nodeLabel: string | null; enteredAt: string; wakeAt: string | null; exitReason: string | null;
  source: "trigger" | "manual"; steps: PersonStep[];
};

type StepRow = { enrollment_id: string; node: string; type: string; status: string; detail: string | null; created_at: string };

/** Who is in an automation (latest 200) and their recent steps, as the signed-in person. */
export async function automationPeople(automationId: string, labels: Record<string, string>): Promise<EnrolledPerson[]> {
  const supabase = await createClient();
  const { data } = await supabase.from("automation_enrollments")
    .select("id, contact_id, status, node, wake_at, entered_at, exit_reason, source, contact:crm_contacts(first_name, last_name, email, phone)")
    .eq("automation_id", automationId).order("entered_at", { ascending: false }).limit(200);
  const rows = data ?? [];
  const steps = new Map<string, PersonStep[]>();
  if (rows.length) {
    const { data: s } = await supabase.from("automation_steps").select("enrollment_id, node, type, status, detail, created_at")
      .in("enrollment_id", rows.map((r) => r.id)).order("id", { ascending: false }).limit(2000);
    for (const r of (s ?? []) as StepRow[]) {
      const list = steps.get(r.enrollment_id) ?? [];
      if (list.length < 40) list.push({ at: r.created_at, node: r.node, label: labels[r.node] ?? BLOCKS[r.type as keyof typeof BLOCKS]?.label ?? r.type, status: r.status, detail: r.detail });
      steps.set(r.enrollment_id, list);
    }
  }
  return rows.map((r) => {
    const c = r.contact as unknown as { first_name: string; last_name: string | null; email: string | null; phone: string | null } | null;
    const name = c ? [c.first_name, c.last_name].filter(Boolean).join(" ") || c.email || c.phone || "Unnamed" : "Removed contact";
    return {
      id: r.id, contactId: r.contact_id, name, status: r.status as EnrolledPerson["status"], node: r.node, nodeLabel: r.node ? labels[r.node] ?? null : null,
      enteredAt: r.entered_at, wakeAt: r.wake_at, exitReason: r.exit_reason, source: r.source as EnrolledPerson["source"],
      steps: (steps.get(r.id) ?? []).reverse(),
    };
  });
}

export type ContactHit = { id: string; name: string; detail: string };

/** Contacts and leads in the workspace matching a name, email or phone. */
export async function searchContacts(workspaceId: string | null, q: string): Promise<ContactHit[]> {
  const supabase = await createClient();
  const term = q.replace(/[,()%*\\]/g, " ").trim().slice(0, 60);
  let query = inWs(supabase.from("crm_contacts").select("id, first_name, last_name, email, phone, role"), workspaceId).order("first_name").limit(20);
  // Every word has to match a name, email, phone or company ("Ana Diaz" finds first + last).
  for (const word of term.split(/\s+/).filter(Boolean).slice(0, 4)) {
    query = query.or(["first_name", "last_name", "email", "phone", "company_name"].map((f) => `${f}.ilike.%${word}%`).join(","));
  }
  const { data } = await query;
  return (data ?? []).map((c) => ({
    id: c.id, name: [c.first_name, c.last_name].filter(Boolean).join(" ") || c.email || c.phone || "Unnamed",
    detail: [c.role === "lead" ? "Lead" : "Contact", c.email, c.phone].filter(Boolean).join(" · "),
  }));
}

export type PendingApproval = {
  id: string; automationName: string; contactId: string | null; contactUrl: string | null; contactName: string; message: string; mine: boolean;
  draft: { via: "sms" | "email"; subject: string; body: string } | null; createdAt: string; expiresAt: string;
};

/** Approvals waiting in this workspace's (or staff's) automations; "mine" marks the ones asking me. */
export async function pendingApprovals(workspaceId: string | null): Promise<PendingApproval[]> {
  const supabase = await createClient();
  const me = (await getUser())?.id ?? "";
  const { data } = await inWs(supabase.from("automation_approvals")
    .select("id, approver_id, message, draft, created_at, expires_at, contact_id, automation:automations(name), contact:crm_contacts(first_name, last_name, phone)")
    .eq("status", "pending").gt("expires_at", new Date().toISOString()), workspaceId).order("created_at").limit(100);
  return (data ?? []).map((r) => {
    const a = r.automation as unknown as { name: string } | null;
    const c = r.contact as unknown as { first_name: string | null; last_name: string | null; phone: string | null } | null;
    const d = r.draft as PendingApproval["draft"];
    return {
      id: r.id, automationName: a?.name ?? "Automation", contactId: r.contact_id, mine: r.approver_id === me,
      contactUrl: r.contact_id ? `${workspaceId ? "" : "/admin"}/contacts/${r.contact_id}` : null,
      contactName: [c?.first_name, c?.last_name].filter(Boolean).join(" ") || c?.phone || "A contact",
      message: r.message, draft: d ? { via: d.via, subject: d.subject ?? "", body: d.body ?? "" } : null, createdAt: r.created_at, expiresAt: r.expires_at,
    };
  });
}

// ---- Insights (step 7b) ----

export type InsightsNode = { node: string; type: string; done: number; skipped: number; failed: number };
export type AutomationInsights = {
  days: number; entered: number; active: number; done: number; exited: number; failed: number;
  daily: { day: string; n: number }[]; nodes: InsightsNode[]; here: Record<string, number>;
  reasons: { reason: string; status: "failed" | "exited"; n: number }[];
};

/** Counts for one automation over the last `days` (RLS: anyone who can see it). */
export async function automationInsights(automationId: string, days: number): Promise<AutomationInsights | null> {
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("automation_insights", { p_automation: automationId, p_days: days });
  if (error || !data) return null;
  const d = data as Omit<AutomationInsights, "days">;
  const n = (v: unknown) => Number(v) || 0;
  return {
    days, entered: n(d.entered), active: n(d.active), done: n(d.done), exited: n(d.exited), failed: n(d.failed),
    daily: d.daily.map((x) => ({ day: x.day, n: n(x.n) })),
    nodes: d.nodes.map((x) => ({ ...x, done: n(x.done), skipped: n(x.skipped), failed: n(x.failed) })),
    here: Object.fromEntries(Object.entries(d.here ?? {}).map(([k, v]) => [k, n(v)])),
    reasons: d.reasons.map((x) => ({ ...x, n: n(x.n) })),
  };
}

// ---- Every automation on Redial, for staff (step 7b) ----

export type AdminAutomationRow = {
  id: string; name: string; workspaceId: string | null; workspaceName: string; ownerEmail: string | null; ownerName: string | null;
  status: "draft" | "live" | "paused"; disabledAt: string | null; disabledReason: string | null; publishedVersion: number | null;
  updatedAt: string; entered: number; active: number; failed: number; sent: number; stepFailures: number; lastRun: string | null;
};

type AdminListRow = {
  id: string; name: string; workspace_id: string | null; workspace_name: string | null; owner_email: string | null; owner_name: string | null;
  status: string; disabled_at: string | null; disabled_reason: string | null; published_version: number | null; updated_at: string;
  entered: number; active: number; failed: number; sent: number; step_failures: number; last_run: string | null;
};

/** All automations, staff ones included, with 30-day counts (staff with workspaces.view). */
export async function adminAutomations(days = 30): Promise<AdminAutomationRow[]> {
  await requireStaff("workspaces.view");
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("automation_admin_list", { p_days: days });
  if (error) { console.error("[automations] admin list", error.message); return []; }
  return ((data ?? []) as AdminListRow[]).map((r) => ({
    id: r.id, name: r.name, workspaceId: r.workspace_id, workspaceName: r.workspace_id ? r.workspace_name ?? "Workspace" : "Redial (staff)",
    ownerEmail: r.owner_email, ownerName: r.owner_name, status: r.status as AdminAutomationRow["status"], disabledAt: r.disabled_at,
    disabledReason: r.disabled_reason, publishedVersion: r.published_version, updatedAt: r.updated_at,
    entered: Number(r.entered), active: Number(r.active), failed: Number(r.failed), sent: Number(r.sent), stepFailures: Number(r.step_failures), lastRun: r.last_run,
  }));
}

export type AdminAutomationDetail = {
  id: string; name: string; status: string; workspaceName: string; ownerEmail: string | null;
  disabledAt: string | null; disabledReason: string | null; disabledBy: string | null;
  version: number | null; publishedAt: string | null; live: unknown; draft: unknown;
  failures: { at: string; type: string; detail: string | null }[];
};

/** One automation for review: its live version, draft and recent failures. */
export async function adminAutomation(id: string): Promise<AdminAutomationDetail | null> {
  await requireStaff("workspaces.view");
  const supabase = await createClient();
  const { data, error } = await supabase.rpc("automation_admin_get", { p_automation: id });
  if (error || !data) return null;
  const d = data as Record<string, unknown>;
  return {
    id: String(d.id), name: String(d.name), status: String(d.status), workspaceName: d.workspace_id ? String(d.workspace_name ?? "Workspace") : "Redial (staff)",
    ownerEmail: (d.owner_email as string) ?? null, disabledAt: (d.disabled_at as string) ?? null, disabledReason: (d.disabled_reason as string) ?? null,
    disabledBy: (d.disabled_by as string) ?? null, version: (d.version as number) ?? null, publishedAt: (d.published_at as string) ?? null,
    live: d.live ?? null, draft: d.draft ?? null, failures: (d.failures as AdminAutomationDetail["failures"]) ?? [],
  };
}
