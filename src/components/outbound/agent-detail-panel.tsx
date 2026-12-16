import { notFound } from "next/navigation";
import { crmScope } from "@/lib/crm/scope";
import { getOutboundAgent, listAgentCalls, listAgentPeople, listOutboundScripts } from "@/lib/outbound/data";
import type { AgentLine } from "@/lib/outbound/types";
import { myLines } from "@/lib/redial/data";
import { AgentDetail } from "./agent-detail";

// One AI voice agent's page, for the current CRM (Admin, or the user's workspace).
export async function AgentDetailPanel({ id, readOnly }: { id: string; readOnly: boolean }) {
  const agent = await getOutboundAgent(id);
  if (!agent) notFound();
  const [scope, people, calls, scripts, lines] = await Promise.all([
    crmScope(), listAgentPeople(agent), listAgentCalls(agent.id), listOutboundScripts(), myLines(),
  ]);
  const agentLines: AgentLine[] = lines.map((l) => ({
    id: l.id, label: l.label, number: l.number, assistant_name: l.assistant_name?.trim() || "", voice: l.voice, owner: l.access.owner,
  }));
  return <AgentDetail agent={agent} people={people} calls={calls} lines={agentLines} scripts={scripts} base={scope.base} readOnly={readOnly} />;
}
