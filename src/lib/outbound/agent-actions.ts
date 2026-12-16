"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { adminAudit } from "@/lib/admin/audit";
import { crmGuard, scopeStamp } from "@/lib/crm/scope";
import { isUuid } from "@/lib/data";
import { createFlow } from "@/lib/flows/actions";
import { myLines } from "@/lib/redial/data";
import { VOICES } from "@/lib/redial/types";
import { createClient } from "@/lib/supabase/server";
import { jobLabel, OUTBOUND_JOBS, type OutboundJob } from "./types";

// Outbound AI Voice Agents: create, edit and delete. An agent starts as a
// draft; adding people and launching come next (steps 4b and 4c).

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

const refresh = () => { revalidatePath("/ai-agents"); revalidatePath("/admin/communications"); };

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
