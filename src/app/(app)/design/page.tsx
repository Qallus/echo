import { CreativeLibrary } from "@/components/creative/library";
import { listCreatives } from "@/lib/creative/data";

export const metadata = { title: "Design · Library · Redial" };

export default async function DesignLibrary() {
  return <CreativeLibrary items={await listCreatives()} />;
}
