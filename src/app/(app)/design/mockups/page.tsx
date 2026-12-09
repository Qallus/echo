import { Mockups } from "@/components/creative/mockups";
import { listMockupData } from "@/lib/creative/data";

export const metadata = { title: "Design · Mockups · Redial" };

export default async function MockupsPage({ searchParams }: { searchParams: Promise<{ d?: string }> }) {
  const [{ d }, { designs, assets }] = await Promise.all([searchParams, listMockupData()]);
  return <Mockups designs={designs} assets={assets} initial={d ?? null} />;
}
