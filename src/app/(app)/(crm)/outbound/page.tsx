import { notFound } from "next/navigation";
import Admin from "@/app/(admin)/admin/outbound/page";
import { workspaceCrmReady } from "@/lib/crm/scope";

export const metadata = { title: "Outbound · Redial" };

// The workspace's own Outbound page: the same page as Admin, scoped to the
// chosen Personal or Business workspace (lib/crm/scope.ts).
export default async function Page() {
  if (!(await workspaceCrmReady())) notFound();
  return <Admin />;
}
