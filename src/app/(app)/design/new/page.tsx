import { DesignWizard } from "@/components/creative/wizard";
import { listBrandKits, listBusinesses } from "@/lib/creative/data";

export const metadata = { title: "Design · New Design · Redial" };

export default async function NewDesign() {
  const [businesses, kits] = await Promise.all([listBusinesses(), listBrandKits()]);
  return <DesignWizard businesses={businesses} kits={kits} />;
}
