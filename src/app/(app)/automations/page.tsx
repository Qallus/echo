import { AutomationList } from "@/components/automations/automation-list";
import { PageTitle } from "@/components/shell/page-title";
import { automationsAccess, myAutomations, pendingApprovals } from "@/lib/automations/data";

export const metadata = { title: "Automations · Redial" };

// Automations in the workspace picked for the CRM (staff preview for now).
export default async function AutomationsPage({ searchParams }: { searchParams: Promise<{ approvals?: string }> }) {
  const { workspaceId, workspaceName, base } = await automationsAccess();
  const [items, approvals, sp] = await Promise.all([myAutomations(workspaceId), pendingApprovals(workspaceId), searchParams]);
  return (
    <div className="w-full space-y-6 px-4 pt-4 pb-8 sm:px-6 lg:px-8 2xl:px-10">
      <PageTitle title="Automations">
        <p>Follow up automatically with texts, emails, AI calls, waits and CRM updates, all on one canvas. Build by dragging blocks, by describing it to AI, or in JSON.</p>
      </PageTitle>
      <AutomationList items={items} workspaceName={workspaceName} base={base} approvals={approvals} openApprovals={sp.approvals === "1"} />
    </div>
  );
}
