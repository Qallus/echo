import Link from "next/link";
import { AdminPage } from "@/components/admin/admin-ui";
import { AutomationList } from "@/components/automations/automation-list";
import { automationsAccess, myAutomations, pendingApprovals } from "@/lib/automations/data";
import { secret } from "@/lib/secrets";

export const metadata = { title: "Automation · Admin · Redial" };

// Staff automations: the Automations canvas on Redial's own CRM (workspace_id
// null), with the staff-only triggers (waitlist, sign-up, purchase). Texts go
// from Redial's number and email as Redial. The old single-step rules and
// email automations were retired here (none were in use).
export default async function AutomationPage({ searchParams }: { searchParams: Promise<{ approvals?: string }> }) {
  const { workspaceId, base } = await automationsAccess();
  const [items, approvals, sp, cron] = await Promise.all([myAutomations(workspaceId), pendingApprovals(workspaceId), searchParams, secret("CRON_SECRET")]);
  return (
    <AdminPage title="Automation" description="Follow up with leads, sign-ups and customers in Redial's own CRM: texts, emails, waits, AI and CRM updates on one canvas.">
      {!cron && (
        <p className="rounded-xl border border-amber-500/40 bg-amber-500/10 p-3 text-sm">
          Waits and schedules need the scheduled job: add a Cron secret in <Link href="/admin/settings?tab=integrations" className="underline">Settings → Integrations</Link> and the Coolify scheduled task.
        </p>
      )}
      <AutomationList items={items} workspaceName="Redial's CRM" base={base} approvals={approvals} openApprovals={sp.approvals === "1"} />
    </AdminPage>
  );
}
