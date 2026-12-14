import { AgentTabs } from "@/components/live-agents/agent-tabs";
import { AiAgentsOverview } from "@/components/redial/ai-agents-overview";
import { requireUser } from "@/lib/data";
import { callsBadge } from "@/lib/redial/data";
import { PageTitle } from "@/components/shell/page-title";

export const metadata = { title: "AI Agents · Redial" };

export default async function AiAgentsPage() {
  await requireUser();
  const line = (await callsBadge()) !== null;
  return (
    <div className="w-full space-y-6 px-4 pt-4 pb-6 sm:px-6 lg:px-8 2xl:px-10">
      <PageTitle title="AI Agents">
        <p>AI that works your phones with you: answering, routing and following up.</p>
      </PageTitle>
      <AgentTabs />
      <AiAgentsOverview line={line} />
    </div>
  );
}
