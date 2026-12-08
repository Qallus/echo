import { AgentTabs } from "@/components/live-agents/agent-tabs";
import { MyAgentsList } from "@/components/live-agents/people-lists";
import { requireUser } from "@/lib/data";
import { myHiredAgents } from "@/lib/live-agents/my-agents";
import { PageTitle } from "@/components/shell/page-title";

export const metadata = { title: "My Live Agents · Redial" };

// The Live Agents your workspaces hired: who's working now, booked, offered
// or worked before. Message any of them from here.
export default async function MyLiveAgentsPage() {
  await requireUser();
  const rows = await myHiredAgents();
  return (
    <div className="w-full space-y-5 px-4 pt-4 pb-6 sm:px-6 lg:px-8 2xl:px-10">
      <PageTitle title="My Live Agents">
        <p>The people you&apos;ve hired to answer your calls. Message them, see where they are and when they start.</p>
      </PageTitle>
      <AgentTabs />
      <MyAgentsList rows={rows} />
    </div>
  );
}
