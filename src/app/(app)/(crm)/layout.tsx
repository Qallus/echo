import { headers } from "next/headers";
import { can, getStaff } from "@/lib/admin/guard";
import { listWorkspaces } from "@/lib/data";
import { crmScope, workspaceCrmReady } from "@/lib/crm/scope";
import { WorkspaceSwitch } from "./workspace-switch";

// Contacts, Leads, Prospects, Clients, Pipeline, Plans, Workspace docs and
// Business Cards for a Personal or Business workspace. The bar on top picks
// which workspace's records you're looking at.
export default async function CrmLayout({ children }: { children: React.ReactNode }) {
  if (!(await workspaceCrmReady())) return children;
  const [workspaces, scope, staff, path] = await Promise.all([listWorkspaces(), crmScope(), getStaff(), headers().then((h) => h.get("x-redial-path") ?? "")]);
  // Lead Gen sits beside the workspaces on Leads, for staff (testing first).
  const onLeads = path === "/leads" || path.startsWith("/leads/");
  const leadGen = onLeads && can(staff, "crm.view") ? { on: path.startsWith("/leads/lead-gen") } : undefined;
  return (
    <>
      {(workspaces.length > 1 || leadGen) && (
        <div className="px-4 pt-4 sm:px-6 lg:px-8 2xl:px-10">
          <WorkspaceSwitch current={scope.workspaceId ?? ""} leadGen={leadGen} workspaces={workspaces.map((w) => ({ id: w.id, name: w.isPersonal ? "Personal" : w.name, personal: w.isPersonal }))} />
        </div>
      )}
      {children}
    </>
  );
}
