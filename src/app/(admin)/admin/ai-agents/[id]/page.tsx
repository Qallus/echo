import { AdminPage } from "@/components/admin/admin-ui";
import { AgentDetailPanel } from "@/components/outbound/agent-detail-panel";
import { can, requireStaff } from "@/lib/admin/guard";

export const metadata = { title: "AI Voice Agent · Admin · Redial" };

// One outbound AI voice agent (from Communications -> AI Voice Agents).
export default async function Page({ params }: { params: Promise<{ id: string }> }) {
  const staff = await requireStaff("crm.view");
  const { id } = await params;
  return (
    <AdminPage title="AI Voice Agent">
      <AgentDetailPanel id={id} readOnly={!can(staff, "crm.manage")} />
    </AdminPage>
  );
}
