import { AdminPage } from "@/components/admin/admin-ui";
import { OutboundHome } from "@/components/outbound/outbound-home";
import { can } from "@/lib/admin/guard";
import { crmGuard, crmScope } from "@/lib/crm/scope";
import { listConsents, listDoNotCall } from "@/lib/outbound/data";

export const metadata = { title: "Outbound · Admin · Redial" };

// AI calls to the CRM's contacts. Step 1: who the AI may call (consent) and
// who it never will (do not call). Campaigns come next.
export default async function Outbound() {
  const staff = await crmGuard("crm.view");
  const [scope, consents, dnc] = await Promise.all([crmScope(), listConsents(), listDoNotCall()]);
  return (
    <AdminPage title="Outbound" description="Your AI assistant calls your contacts: follow-ups, reminders and check-ins. It only calls people who agreed, and always says it's an AI.">
      <OutboundHome base={scope.base} consents={consents} dnc={dnc} readOnly={!can(staff, "crm.manage")} />
    </AdminPage>
  );
}
