import { crmScope } from "@/lib/crm/scope";
import { listConsents, listDoNotCall, listOutboundAgents, listOutboundScripts } from "@/lib/outbound/data";
import type { AgentLine } from "@/lib/outbound/types";
import { myLines } from "@/lib/redial/data";
import { AiAgentsView } from "./ai-agents-view";

// AI Voice Agents, loaded for the current CRM (Admin -> Communications, or
// the user's chosen workspace). The same list on both.
export async function AiAgentsPanel({ readOnly }: { readOnly: boolean }) {
  const [scope, agents, scripts, lines, consents, dnc] = await Promise.all([
    crmScope(), listOutboundAgents(), listOutboundScripts(), myLines(), listConsents(), listDoNotCall(),
  ]);
  const agentLines: AgentLine[] = lines.map((l) => ({
    id: l.id, label: l.label, number: l.number, assistant_name: l.assistant_name?.trim() || "", voice: l.voice, owner: l.access.owner,
  }));
  return (
    <AiAgentsView agents={agents} lines={agentLines} scripts={scripts} consents={consents} dnc={dnc} base={scope.base} readOnly={readOnly} />
  );
}
