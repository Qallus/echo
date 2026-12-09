import { DesignWizard } from "@/components/creative/wizard";
import { listBrandKits, listBusinesses, listIdeaRecordings } from "@/lib/creative/data";

export const metadata = { title: "Design · New Design · Redial" };

export default async function NewDesign() {
  const [businesses, kits, recordings] = await Promise.all([listBusinesses(), listBrandKits(), listIdeaRecordings()]);
  return <DesignWizard businesses={businesses} kits={kits} recordings={recordings} />;
}
