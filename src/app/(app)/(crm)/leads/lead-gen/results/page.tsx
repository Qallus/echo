import { ResultsView } from "@/components/lead-gen/results-view";
import { can, requireStaff } from "@/lib/admin/guard";
import { listFingerprints, listResults, listSearches } from "@/lib/lead-gen/data";

export const metadata = { title: "Lead Gen · New Leads · Redial" };

export default async function LeadGenResults() {
  const staff = await requireStaff("crm.view");
  const [results, prints, searches] = await Promise.all([listResults(), listFingerprints(), listSearches()]);
  return <ResultsView results={results} prints={prints} searches={searches.map(({ id, name }) => ({ id, name }))} readOnly={!can(staff, "crm.manage")} canLookup={can(staff, "crm.manage") && can(staff, "prospects.run")} />;
}
