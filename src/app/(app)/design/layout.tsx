import { AdminPage } from "@/components/admin/admin-ui";
import { DesignNav } from "@/components/creative/design-nav";
import { requireStaff } from "@/lib/admin/guard";

// Marketing -> Design: make ads, social posts, email and SMS images, landing
// heroes and print with AI. Staff only while it's built; a premium bolt-on later.
export default async function DesignLayout({ children }: { children: React.ReactNode }) {
  await requireStaff("crm.view");
  return (
    <AdminPage title="Design" description="Make ads, social posts and stories, email and SMS images, landing page heroes and print with AI. Start from a prompt, your voice, screenshots or an Echo recording, for Redial or for a business in your CRM.">
      <DesignNav />
      {children}
    </AdminPage>
  );
}
