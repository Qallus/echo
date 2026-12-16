import { notFound } from "next/navigation";
import { AdminPage } from "@/components/admin/admin-ui";
import { AgentDetailPanel } from "@/components/outbound/agent-detail-panel";
import { can } from "@/lib/admin/guard";
import { crmGuard, workspaceCrmReady } from "@/lib/crm/scope";

export const metadata = { title: "AI Voice Agent · Redial" };

// One outbound AI voice agent in the chosen workspace.
export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  if (!(await workspaceCrmReady())) notFound();
  const staff = await crmGuard("crm.view");
  const { id } = await params;
  return (
    <AdminPage title="AI Voice Agent">
      <AgentDetailPanel id={id} readOnly={!can(staff, "crm.manage")} />
    </AdminPage>
  );
}
