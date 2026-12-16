"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { adminAudit } from "@/lib/admin/audit";
import { crmGuard, scopeStamp } from "@/lib/crm/scope";
import { isUuid } from "@/lib/data";
import { isStaff } from "@/lib/billing/features";
import { createFlow } from "@/lib/flows/actions";
import { myLines } from "@/lib/redial/data";
import { VOICES } from "@/lib/redial/types";
import { createClient } from "@/lib/supabase/server";
import { jobLabel, OUTBOUND_JOBS, type OutboundJob } from "./types";

// Outbound AI Voice Agents: create, edit and delete; when and how fast it
// calls; launch, pause, resume and end. An agent starts as a draft. People
// are added in people-actions.ts; the dialer (dialer.ts) does the calling.

const voiceIds = VOICES.map((v) => v.id) as [string, ...string[]];
const jobIds = OUTBOUND_JOBS.map((j) => j.id) as [OutboundJob, ...OutboundJob[]];
const agentSchema = z.object({
  agent_name: z.string().trim().min(1, "Give your agent a name.").max(40, "Keep the name under 40 characters."),
  voice: z.enum(voiceIds),
  about: z.string().trim().max(2000, "Keep the personality under 2,000 characters."),
  line_id: z.string().refine(isUuid, "Pick the line it calls from."),
  job: z.enum(jobIds),
  /** An outbound script's id, or "new" to start one from the job's template. */
  flow_id: z.string().refine((v) => v === "new" || isUuid(v), "Pick a script."),
});
export type AgentInput = z.infer<typeof agentSchema>;

const refresh = (id?: string) => {
  revalidatePath("/ai-agents", "layout");
  revalidatePath("/admin/communications");
  if (id) revalidatePath(`/admin/ai-agents/${id}`);
};

/** Creates an agent (id null) or saves one. */
export async function saveOutboundAgent(id: string | null, input: AgentInput): Promise<{ id?: string; flowId?: string; error?: string }> {
  await crmGuard("crm.manage");
  const parsed = agentSchema.safeParse(input);
  if (!parsed.success) return { error: parsed.error.issues[0]?.message ?? "Check the details." };
  const a = parsed.data;
  if (id && !isUuid(id)) return { error: "Agent not found." };
  const supabase = await createClient();

  // Agents call from a line you own (its number is the caller ID).
  const line = (await myLines()).find((l) => l.id === a.line_id && l.access.owner);
  if (!line) return { error: "Pick one of your own Redial lines to call from." };

  let flowId = a.flow_id;
  if (flowId === "new") {
    const made = await createFlow(`${a.agent_name}: ${jobLabel(a.job)}`, a.job);
    if (!made.id) return { error: made.error ?? "Couldn't start the script." };
    flowId = made.id;
  } else {
    const { data: flow } = await supabase.from("call_flows").select("id, kind").eq("id", flowId).maybeSingle();
    if (flow?.kind !== "outbound") return { error: "Pick an outbound script." };
  }

  const row = {
    agent_name: a.agent_name, voice: a.voice, about: a.about || null, line_id: line.id, job: a.job, flow_id: flowId,
    name: `${a.agent_name}: ${jobLabel(a.job)}`.slice(0, 120), goal: jobLabel(a.job),
  };
  const created = !id;
  if (id) {
    const { data, error } = await supabase.from("outbound_campaigns").update(row).eq("id", id).select("id").maybeSingle();
    if (error || !data) return { error: "Couldn't save the agent." };
  } else {
    const { data, error } = await supabase.from("outbound_campaigns")
      .insert({ ...(await scopeStamp()), ...row, status: "draft", audience: {} }).select("id").single();
    if (error || !data) {
      console.error("[outbound] agent", error?.message);
      return { error: "Couldn't create the agent." };
    }
    id = data.id as string;
  }
  await adminAudit(supabase, created ? "outbound.agent.create" : "outbound.agent.update", { type: "outbound_campaign", id: id! }, { job: a.job, line: line.id, flow: flowId });
  refresh();
  return { id: id!, flowId };
}

/** Deletes a draft agent. Agents that have called anyone are ended instead (step 4c). */
export async function deleteOutboundAgent(id: string): Promise<{ ok?: string; error?: string }> {
  await crmGuard("crm.manage");
  if (!isUuid(id)) return { error: "Agent not found." };
  const supabase = await createClient();
  const { data: agent } = await supabase.from("outbound_campaigns").select("id, status, agent_name").eq("id", id).maybeSingle();
  if (!agent) return { error: "Agent not found." };
  if (agent.status !== "draft") return { error: "Only draft agents can be deleted." };
  const { error } = await supabase.from("outbound_campaigns").delete().eq("id", id);
  if (error) return { error: "Couldn't delete the agent." };
  await adminAudit(supabase, "outbound.agent.delete", { type: "outbound_campaign", id }, { name: agent.agent_name });
  refresh();
  return { ok: "Agent deleted." };
}

const scheduleSchema = z.object({
  call_days: z.array(z.number().int().min(0).max(6)).min(1, "Pick at least one day.").max(7),
  window_start: z.number().int().min(8, "Calls can start at 8 AM at the earliest.").max(19),
  window_end: z.number().int().min(9).max(20, "Calls must end by 8 PM, their time."),
  start_at: z.string().datetime({ offset: true }).nullable(),
  end_at: z.string().datetime({ offset: true }).nullable(),
  max_concurrent: z.number().int().min(1).max(5),
  max_per_hour: z.number().int().min(1).max(120),
  max_attempts: z.number().int().min(1).max(5),
  retry_hours: z.number().int().min(1).max(168),
  voicemail: z.enum(["message", "hang_up"]),
  voicemail_message: z.string().trim().max(600, "Keep the voicemail under 600 characters.").nullable(),
}).refine((v) => v.window_end > v.window_start, { message: "The end time must be after the start time." })
  .refine((v) => !v.start_at || !v.end_at || v.end_at > v.start_at, { message: "The end date must be after the start date." });
export type ScheduleInput = z.infer<typeof scheduleSchema>;

/** When and how fast the agent calls, and what it does on a voicemail. */
export async function saveAgentSchedule(id: string, input: ScheduleInput): Promise<{ ok?: string; error?: string }> {
  await crmGuard("crm.manage");
  if (!isUuid(id)) return { error: "Agent not found." };
  const parsed = scheduleSchema.safeParse(input);
  if (!parsed.success) return { error: parsed.error.issues[0]?.message ?? "Check the settings." };
  const v = parsed.data;
  const supabase = await createClient();
  const { data, error } = await supabase.from("outbound_campaigns").update({
    ...v, call_days: [...new Set(v.call_days)].sort(), voicemail_message: v.voicemail_message || null,
  }).eq("id", id).select("id, status, start_at").maybeSingle();
  if (error || !data) return { error: "Couldn't save the settings." };
  // A scheduled agent whose start time moved into the past starts now (and back).
  const future = data.start_at && new Date(data.start_at) > new Date();
  if (data.status === "scheduled" && !future) await supabase.from("outbound_campaigns").update({ status: "running" }).eq("id", id);
  if (data.status === "running" && future) await supabase.from("outbound_campaigns").update({ status: "scheduled" }).eq("id", id);
  await adminAudit(supabase, "outbound.agent.schedule", { type: "outbound_campaign", id }, { ...v, voicemail_message: undefined });
  refresh(id);
  return { ok: "Saved." };
}

export type AgentMove = "launch" | "pause" | "resume" | "end";

/** Launch (or resume), pause, or end an agent. */
export async function moveAgent(id: string, move: AgentMove): Promise<{ ok?: string; error?: string }> {
  await crmGuard("crm.manage");
  if (!isUuid(id) || !["launch", "pause", "resume", "end"].includes(move)) return { error: "Agent not found." };
  const supabase = await createClient();
  const { data: agent } = await supabase.from("outbound_campaigns")
    .select("id, status, agent_name, name, flow_id, line_id, start_at, end_at, audience").eq("id", id).maybeSingle();
  if (!agent || (agent.audience as { single?: boolean } | null)?.single) return { error: "Agent not found." };
  const name = agent.agent_name || agent.name;
  let status: string;

  if (move === "launch" || move === "resume") {
    if (!(move === "launch" ? ["draft"] : ["paused"]).includes(agent.status)) return { error: `${name} is ${agent.status} already.` };
    // While outbound calling is being tested, only Redial staff can start calls.
    if (!(await isStaff(supabase))) return { error: "Outbound AI calls are still being tested. They'll open to everyone soon." };
    const [{ data: flow }, lines, { count }] = await Promise.all([
      agent.flow_id ? supabase.from("call_flows").select("kind, published_version_id").eq("id", agent.flow_id).maybeSingle() : Promise.resolve({ data: null }),
      myLines(),
      supabase.from("outbound_targets").select("id", { count: "exact", head: true }).eq("campaign_id", id).eq("status", "queued"),
    ]);
    if (!flow || flow.kind !== "outbound" || !flow.published_version_id) return { error: "Publish the agent's script first (Script tab)." };
    if (!lines.some((l) => l.id === agent.line_id && l.access.owner)) return { error: "Pick one of your own lines for the agent to call from." };
    if (!count) return { error: "Add people for the agent to call first." };
    if (agent.end_at && new Date(agent.end_at) <= new Date()) return { error: "The end date has passed. Change it in Settings first." };
    status = agent.start_at && new Date(agent.start_at) > new Date() ? "scheduled" : "running";
  } else if (move === "pause") {
    if (!["running", "scheduled"].includes(agent.status)) return { error: `${name} isn't calling.` };
    status = "paused";
  } else {
    if (["completed", "canceled"].includes(agent.status)) return { error: `${name} has already ended.` };
    status = "canceled";
  }

  const { error } = await supabase.from("outbound_campaigns").update({ status }).eq("id", id);
  if (error) return { error: "Couldn't change the agent." };
  // Ending: nobody left waiting is called (anyone on a call now finishes it).
  if (move === "end") await supabase.from("outbound_targets").update({ status: "canceled", skip_reason: "The agent was ended." }).eq("campaign_id", id).eq("status", "queued");
  await adminAudit(supabase, `outbound.agent.${move}`, { type: "outbound_campaign", id }, { status });
  refresh(id);
  const said = { launch: status === "scheduled" ? `${name} starts calling at its start time.` : `${name} is calling. The first calls go out within a minute or two, in calling hours.`,
    resume: `${name} is calling again.`, pause: `${name} is paused. Calls in progress finish.`, end: `${name} has ended.` };
  return { ok: said[move] };
}
