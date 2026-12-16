import { notFound } from "next/navigation";
import { AdminPage } from "@/components/admin/admin-ui";
import { AiAgentsPanel } from "@/components/outbound/ai-agents-panel";
import { can } from "@/lib/admin/guard";
import { crmGuard, workspaceCrmReady } from "@/lib/crm/scope";

export const metadata = { title: "AI Voice Agents · Redial" };

// AI Voice Agents for the chosen Personal or Business workspace: the same
// list as Admin -> Communications -> AI Voice Agents.
export default async function Page() {
  if (!(await workspaceCrmReady())) notFound();
  const staff = await crmGuard("crm.view");
  return (
    <AdminPage title="AI Voice Agents" description="Your AI voice agents: inbound ones answer your line; outbound ones call your contacts for follow-ups, reminders and check-ins.">
      <AiAgentsPanel readOnly={!can(staff, "crm.manage")} />
    </AdminPage>
  );
}
