import Link from "next/link";
import { notFound } from "next/navigation";
import { CreativeEditor } from "@/components/creative/editor";
import { Button } from "@/components/ui/button";
import { getCreative, getSendData, listBrandKits, listBusinesses } from "@/lib/creative/data";
import { isUuid } from "@/lib/data";

export const metadata = { title: "Design · Edit · Redial" };

export default async function EditDesign({ params }: { params: Promise<{ id: string }> }) {
  const { id } = await params;
  if (!isUuid(id)) notFound();
  // Businesses: for "Many businesses" (staff only; empty for everyone else).
  const [creative, kits, send, businesses] = await Promise.all([getCreative(id), listBrandKits(), getSendData(id), listBusinesses()]);
  if (!creative) notFound();
  if (!creative.versions.length) {
    return (
      <div className="space-y-3 rounded-xl border p-6 text-sm">
        <p>This design has no picture yet.</p>
        <Button render={<Link href="/design/new" />} nativeButton={false}>Start a new design</Button>
      </div>
    );
  }
  return <CreativeEditor key={creative.id} creative={creative} kits={kits} send={send} businesses={businesses} />;
}
