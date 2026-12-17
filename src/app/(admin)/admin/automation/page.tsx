import Link from "next/link";
import { AdminPage } from "@/components/admin/admin-ui";
import { AdminAllAutomations } from "@/components/automations/admin-all-automations";
import { AutomationList } from "@/components/automations/automation-list";
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs";
import { can, getStaff } from "@/lib/admin/guard";
import { adminAutomations, automationsAccess, myAutomations, pendingApprovals } from "@/lib/automations/data";
import { secret } from "@/lib/secrets";

export const metadata = { title: "Automation · Admin · Redial" };

// Two tabs:
// * Redial's CRM: the Automations canvas on Redial's own CRM (workspace_id
//   null), with the staff-only triggers (waitlist, sign-up, purchase). Texts go
//   from Redial's number and email as Redial. The old single-step rules and
//   email automations were retired here (none were in use).
// * All workspaces (workspaces.view): every automation on Redial with 30-day
//   numbers; workspaces.manage can turn one off for abuse.
export default async function AutomationPage({ searchParams }: { searchParams: Promise<{ approvals?: string; tab?: string }> }) {
  const { workspaceId, base } = await automationsAccess();
  const staff = await getStaff();
  const seeAll = can(staff, "workspaces.view");
  const [items, approvals, sp, cron, all] = await Promise.all([
    myAutomations(workspaceId), pendingApprovals(workspaceId), searchParams, secret("CRON_SECRET"), seeAll ? adminAutomations() : Promise.resolve([]),
  ]);
  const mine = <AutomationList items={items} workspaceName="Redial's CRM" base={base} approvals={approvals} openApprovals={sp.approvals === "1"} />;
  return (
    <AdminPage title="Automation" description="Follow up with leads, sign-ups and customers in Redial's own CRM, and keep an eye on every workspace's automations.">
      {!cron && (
        <p className="rounded-xl border border-amber-500/40 bg-amber-500/10 p-3 text-sm">
          Waits and schedules need the scheduled job: add a Cron secret in <Link href="/admin/settings?tab=integrations" className="underline">Settings → Integrations</Link> and the Coolify scheduled task.
        </p>
      )}
      {seeAll ? (
        <Tabs defaultValue={sp.tab === "all" ? "all" : "mine"}>
          <TabsList variant="line">
            <TabsTrigger value="mine">Redial&apos;s CRM</TabsTrigger>
            <TabsTrigger value="all">All workspaces</TabsTrigger>
          </TabsList>
          <TabsContent value="mine" className="pt-6">{mine}</TabsContent>
          <TabsContent value="all" className="pt-6"><AdminAllAutomations items={all} canManage={can(staff, "workspaces.manage")} /></TabsContent>
        </Tabs>
      ) : mine}
    </AdminPage>
  );
}
