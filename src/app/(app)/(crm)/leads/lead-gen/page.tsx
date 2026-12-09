import { SearchesView } from "@/components/lead-gen/searches-view";
import { can, requireStaff } from "@/lib/admin/guard";
import { listFingerprints, listSearches } from "@/lib/lead-gen/data";
import { loadProspecting } from "@/lib/prospects/settings";
import { createClient } from "@/lib/supabase/server";

export const metadata = { title: "Lead Gen · Searches · Redial" };

export default async function LeadGenSearches({ searchParams }: { searchParams: Promise<{ new?: string }> }) {
  const staff = await requireStaff("crm.view");
  const [searches, prints, settings, { new: fresh }] = await Promise.all([listSearches(), listFingerprints(), createClient().then(loadProspecting), searchParams]);
  return <SearchesView searches={searches} prints={prints} pageCents={settings.placesPageCents} readOnly={!can(staff, "crm.manage")} startNew={fresh === "1"} />;
}
