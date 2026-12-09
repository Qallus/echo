import { SoftwareLibrary } from "@/components/lead-gen/software-library";
import { can, requireStaff } from "@/lib/admin/guard";
import { listFingerprints, listResults } from "@/lib/lead-gen/data";

export const metadata = { title: "Lead Gen · Software · Redial" };

export default async function LeadGenSoftware() {
  const staff = await requireStaff("crm.view");
  const [prints, results] = await Promise.all([listFingerprints(), listResults()]);
  const counts: Record<string, number> = {};
  for (const r of results) for (const s of r.software) counts[s] = (counts[s] ?? 0) + 1;
  return <SoftwareLibrary prints={prints} counts={counts} readOnly={!can(staff, "crm.manage")} />;
}
