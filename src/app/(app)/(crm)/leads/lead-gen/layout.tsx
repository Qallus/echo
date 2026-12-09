import { AdminPage } from "@/components/admin/admin-ui";
import { LeadGenNav } from "@/components/lead-gen/lead-gen-nav";
import { requireStaff } from "@/lib/admin/guard";
import { createClient } from "@/lib/supabase/server";

// Leads -> Lead Gen: find businesses by the software their website uses.
// Staff only while it's being tested (it works on Redial's own CRM; see
// crmScope). Searches, New Leads and the Software library.
export default async function LeadGenLayout({ children }: { children: React.ReactNode }) {
  await requireStaff("crm.view");
  const db = await createClient();
  const { count } = await db.from("lead_gen_results").select("id", { count: "exact", head: true }).is("workspace_id", null).eq("status", "new").neq("software", "{}");
  return (
    <AdminPage title="Lead Gen" description="Find businesses by the software they use: a booking widget, an events platform or a scheduling link on their website. Search Google Maps by what they do and where, then every website is read for the tools you pick.">
      <LeadGenNav newCount={count ?? 0} />
      {children}
    </AdminPage>
  );
}
