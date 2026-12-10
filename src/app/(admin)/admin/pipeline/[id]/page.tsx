import { notFound } from "next/navigation";
import { OpportunityWorkspace } from "@/components/admin/crm/opportunity-workspace";
import { can } from "@/lib/admin/guard";
import { crmGuard as requireStaff } from "@/lib/crm/scope";
import { crmStaff, dealHistory, getContact, getDeal, getStageConfig, listActivities } from "@/lib/crm/data";
import { isStaff } from "@/lib/billing/features";
import { isUuid } from "@/lib/data";
import { createClient } from "@/lib/supabase/server";

export const metadata = { title: "Opportunity · Admin · Redial" };

export default async function OpportunityPage({ params }: { params: Promise<{ id: string }> }) {
  const staff = await requireStaff("crm.view");
  const { id } = await params;
  if (!isUuid(id)) notFound();
  const deal = await getDeal(id);
  if (!deal) notFound();
  const [contact, people, history, activities, stageConfig, canVideo] = await Promise.all([
    deal.contact_id ? getContact(deal.contact_id) : null, crmStaff(), dealHistory(id), listActivities({ dealIds: [id] }), getStageConfig(),
    createClient().then(isStaff), // video calls are staff-only while they're built
  ]);
  return (
    <OpportunityWorkspace deal={deal} contact={contact} staff={people} history={history} activities={activities}
      stageConfig={stageConfig} readOnly={!can(staff, "crm.manage")} canVideo={canVideo} />
  );
}
