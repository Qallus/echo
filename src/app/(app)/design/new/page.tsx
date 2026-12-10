import { DesignAllowance } from "@/components/creative/allowance";
import { DesignLocked } from "@/components/creative/locked";
import { DesignWizard } from "@/components/creative/wizard";
import { loadCatalog } from "@/lib/billing/catalog-server";
import { listBrandKits, listBusinesses, listIdeaRecordings } from "@/lib/creative/data";
import { designAccess } from "@/lib/creative/limits";
import { designScope } from "@/lib/creative/scope";
import { createClient } from "@/lib/supabase/server";

export const metadata = { title: "Design · New Design · Redial" };

export default async function NewDesign() {
  const [businesses, kits, recordings, access, scope] = await Promise.all([
    listBusinesses(), listBrandKits(), listIdeaRecordings(), createClient().then(designAccess), designScope(),
  ]);
  // Free trial used up (no designs or no pictures left) and no bolt-on yet.
  if (access.plan === "trial" && (access.designsLeft === 0 || access.picturesLeft === 0)) {
    const catalog = await loadCatalog();
    return <DesignLocked canBuy={catalog.some((p) => p.id === "design")} />;
  }
  return (
    <div className="space-y-4">
      <DesignAllowance access={access} />
      <DesignWizard businesses={businesses} kits={kits} recordings={recordings} staff={scope.staff} picturesLeft={access.picturesLeft} />
    </div>
  );
}
