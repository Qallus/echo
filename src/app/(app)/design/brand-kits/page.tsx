import { BrandKits } from "@/components/creative/brand-kits";
import { listBrandKits } from "@/lib/creative/data";

export const metadata = { title: "Design · Brand Kits · Redial" };

export default async function BrandKitsPage() {
  return <BrandKits kits={await listBrandKits()} />;
}
