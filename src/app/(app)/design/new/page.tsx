import { DesignAllowance } from "@/components/creative/allowance";
import { DesignWizard } from "@/components/creative/wizard";
import { listBrandKits, listBusinesses, listIdeaRecordings } from "@/lib/creative/data";
import { designAccess } from "@/lib/creative/limits";
import { createClient } from "@/lib/supabase/server";

export const metadata = { title: "Design · New Design · Redial" };

export default async function NewDesign() {
  const [businesses, kits, recordings, access] = await Promise.all([listBusinesses(), listBrandKits(), listIdeaRecordings(), createClient().then(designAccess)]);
  return (
    <div className="space-y-4">
      <DesignAllowance access={access} />
      <DesignWizard businesses={businesses} kits={kits} recordings={recordings} />
    </div>
  );
}
